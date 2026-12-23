# Historical booking import

Business owners and admins can bring past and upcoming bookings into BookMyBoxCricket from an Excel (`.xlsx`) or CSV file. Every row is checked against the business's facilities, customers and bookings before anything is saved, and rows are imported through the same booking and payment logic as bookings made in the app.

There is no undo. Correct an imported booking with the normal **cancel** and **refund** actions.

## Who can import

| Role | Import |
|---|---|
| Business Owner, Business Admin | Yes (`bookings.import`) |
| Facility Manager, Staff | No: the menu item is hidden, the pages redirect to Bookings, and the API answers `403` |
| Platform Super Admin | Only through a business membership with one of the roles above |

Every import endpoint requires a signed-in session (with the CSRF token on writes), an active membership in an active business, and `bookings.import`. The business comes only from the server-side session; a `tenantId` sent by the client is refused (`400`) or ignored, and imports, rows, facilities, customers and bookings of another business are never visible (`404`).

## Spreadsheet format

Download the Excel or CSV template from **Import Bookings**. One booking per row, header row first. Column headers are matched ignoring case, spaces and punctuation; any other header can be mapped by hand.

| Column | Required | Format | How it is used |
|---|---|---|---|
| Booking Date | Yes | `YYYY-MM-DD` (or an Excel date) | The date the booking starts. Past dates are allowed. |
| Ground Name | Yes | Text | Must match an **active** facility's name (case and extra spaces ignored). Unknown or inactive facilities reject the row; facilities are never created by an import. |
| Customer Name | Yes | Text | See customer matching below. |
| Mobile Number | No | 6–15 digits; `+` and country code outside India | Normalised like customer numbers (`+91 98765-43210` → `9876543210`). |
| Start Time, End Time | Yes | 24-hour `HH:mm` | In the business's timezone, on the hour or half hour, and a whole number of the business's [booking interval](./booking-interval.md) long (30 minutes by default). Misaligned rows are refused with the reason, never moved. An end at or before the start means the booking ends the next day. |
| Advance | No | Rupees, ≤ 2 decimals | Recorded as an **advance** payment, method **Other**. |
| Cash | No | Rupees | Recorded as a payment, method **Cash**. |
| Online | No | Rupees | Recorded as a payment, method **Other** (the real method is not known). |
| Notes | No | Text, ≤ 1000 characters | The booking's notes. |
| Price | No | Rupees | The booking price. **Blank: Advance + Cash + Online.** The three amounts must not add up to more than the price. |

Blank or zero amounts record no payment. A row with no amounts and no price is a ₹0 booking. Limits: 2 MB and 5,000 rows per file.

## Rules applied to each row

- **Status:** a booking whose end time has passed is imported as **completed**; one in the future or under way as **confirmed**.
- **Payment date:** the booking date for past bookings; the import date for future bookings. Payments are never dated in the future.
- **Customers:** with a mobile number, the customer holding that number (if the name differs, the existing customer is used and the row is flagged for review). Without a mobile number, the one **active** customer with exactly that name (spacing ignored, case counts). Otherwise a new customer is added. A number held by an **archived** customer rejects the row. A customer added by one row is reused by later rows of the same file.
- **Conflicts:** a row that overlaps a saved booking at the same facility, or an earlier row of the file at the same facility, is rejected. Of two overlapping rows, the first in the file is imported.
- **References:** imported bookings get the next `BK-` numbers like any booking. A row that fails gives its number back, so references have no gaps.

## Workflow

1. **Upload** the file. It is read and nothing is saved.
2. **Map columns.** Template headers are matched automatically.
3. **Review rows.** The API checks every row (`POST /booking-imports/check`) and shows what each will become: facility, existing or new customer, price, payments, status, and why a row will not import. Nothing is saved. A problems CSV can be downloaded.
4. **Confirm.** The browser uploads the file again with a one-off idempotency key (`POST /booking-imports`). The API re-reads and re-checks it and saves an import batch with one row record per spreadsheet row: ready rows **pending**, invalid rows **failed** with their reasons. No booking is created yet. Repeating the request with the same key returns the same batch (`200`); the same key with a different file or mapping is refused (`409`).
5. **Import.** The import page calls `POST /booking-imports/:id/process` repeatedly, showing progress, until no rows are pending. It can be paused and resumed.
6. **Results.** Imported, failed and pending counts; each row with its booking or failure reason; **Download failed rows (CSV)** gives the failed rows with their reasons and original cells, ready to fix and import again.

**Import History** (`/bookings/imports`) lists every import of the business with its counts and opens its results page. An import left unfinished (the page was closed) continues when its page is opened again.

## Processing guarantees

- Each request imports up to `BOOKING_IMPORT_BATCH_SIZE` rows (default 100), stopping early after `BOOKING_IMPORT_TIME_BUDGET_MS` (default 8 s) to stay within serverless time limits.
- **One row = one transaction.** A row's new customer, booking, payments, audit entries, row status and the batch counters commit together, or nothing is saved for that row. Bookings and payments go through `createBookingInSession` and `recordPaymentInSession` (`apps/api/src/modules/bookings/booking-transactions.ts`), the same code as bookings made in the app: tenant scoping, the facility booking lock, overlap checks, gap-free references, payment limits, booking totals and audit logging all apply.
- **One request at a time.** A request takes the batch's lease (60 s, renewed before each row); another request gets `409` and the page waits and retries. A lease left by a request that died expires and processing resumes from the rows still pending.
- **No duplicates.** A row is imported only while it is still pending, checked inside its transaction; bookings also have a unique `{tenantId, importBatchId, importRowNumber}` index. Import rows are unique per `{batchId, rowNumber}`, batches per `{tenantId, idempotencyKey}`. Re-importing a file under a new key fails every row already imported as a conflict.
- **Failures.** A row breaking a rule is marked failed with the reason and the others carry on. An unexpected error (such as losing the database) stops the request and leaves the row pending for the next request.
- **Audit log:** `booking_import.created`, `booking_import.completed`, and the usual `booking.created` (with `source: import`, the batch and row), `payment.recorded` and `customer.created` entries.

## API

| Endpoint | Purpose |
|---|---|
| `GET /booking-imports/templates/:format` | Template (`xlsx` or `csv`) |
| `POST /booking-imports/preview` | Read the file and suggest a mapping. Saves nothing |
| `POST /booking-imports/check` | Check rows against the business's data. Saves nothing |
| `POST /booking-imports` | Confirm: save the batch and its rows. Needs `Idempotency-Key` |
| `POST /booking-imports/:id/process` | Import the next pending rows |
| `GET /booking-imports` | History (`page`, `pageSize`) |
| `GET /booking-imports/:id` | One import with its counts |
| `GET /booking-imports/:id/rows` | Row results (`page`, `pageSize`, `status`) |
| `GET /booking-imports/:id/failed-rows.csv` | Failed rows as CSV |

Uploads send the file as the raw request body with `X-File-Name` (URI-encoded); check and confirm also send the column mapping as URI-encoded JSON in `X-Import-Mapping`. All endpoints need `bookings.import`.

## Database

The import adds the `booking_import_batches` and `booking_import_rows` collections, and the `importBatchId` / `importRowNumber` fields and index on `bookings`. Run `db:check-indexes` and then `db:indexes` against production after deploying this release (see [DEPLOYMENT.md](../DEPLOYMENT.md#database-setup-once-per-database)).
