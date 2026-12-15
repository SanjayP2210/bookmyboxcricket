# Reports

**Reports** gives business owners, admins and facility managers four read-only reports: **Collections**, **Bookings**, **Outstanding dues** and **Customers**. Each one exports to CSV. **Ground utilisation** is listed as *Coming soon*, because it needs operating hours, which are not configured yet.

Reports change nothing. Payments, refunds, voids and status changes are still recorded on the booking, under the same rules as before.

## Who sees what

| Role | Reports |
|---|---|
| Business Owner, Business Admin, Facility Manager | Yes (`reports.read`) |
| Staff | No. The **Reports** menu item is hidden, every report URL redirects to the Dashboard, and the API answers `403 FORBIDDEN` |
| Platform Super Admin | Only through a business membership with one of the roles above |

Every request needs a signed-in session and an active membership in an active business. The business comes only from the server-side session. A `tenantId` sent by the client is ignored, every query filters on the session's business, and a facility id from another business matches nothing.

## Shared rules

- **Dates** are local dates (`YYYY-MM-DD`) in the business's timezone. A range includes both ends and is at most 366 days.
- **Periods** on the pages: **Today**, **Last 7 days**, **This month** (the default), **Last 30 days** or a **custom range**, as on the Dashboard. The chosen filters stay in the URL.
- **Money** is integer paise in the API. CSV files show rupees with two decimals (e.g. `1500.50`; a refund-only day is `-200.00`).
- **Voided** payment records never count in any total.
- **Balances** use the same calculation as the booking's own page and the Dashboard (`summarizePayments` / `BALANCE_EXPR`): price minus net paid, never below zero. A cancelled booking owes nothing. A no-show still owes its full price.

## Collections

`GET /api/v1/reports/collections?from&to[&facilityId]`

Valid payments and refunds by the **date the money changed hands**, not the booking's date.

| Figure | Definition |
|---|---|
| Received | Valid payments received in the period |
| Refunded | Valid refunds paid out in the period |
| Net collected | Received minus refunded |
| By day | Every day of the period |
| By facility | A record counts for its booking's facility. Only facilities with money in or out are listed, highest net first |
| By payment method | Cash, UPI, Card, Bank transfer, Other |

The figures match the Dashboard's **Collections** for the same period.

## Bookings

`GET /api/v1/reports/bookings?from&to[&facilityId]`

Bookings by their **start date** in the business's timezone.

| Figure | Definition |
|---|---|
| Total bookings | Bookings starting in the period, any status (as on the Dashboard) |
| By status | Confirmed, completed, no-show and cancelled, each with the price of its bookings |
| Booked value | The price of bookings that are not cancelled |
| By facility | Bookings that are not cancelled, with their booked value |
| By weekday | Bookings that are not cancelled, by local start day (ISO: 1 = Monday … 7 = Sunday) |
| By starting hour | Bookings that are not cancelled, by local start hour (0–23), to show peak times |

Cancelled bookings are left out of booked value and of the facility, weekday and hour breakdowns, because they neither hold the slot nor are owed.

## Outstanding dues

| Endpoint | Returns |
|---|---|
| `GET /api/v1/reports/outstanding-dues/summary[?facilityId]` | Started and upcoming totals, and ageing of the started ones |
| `GET /api/v1/reports/outstanding-dues` | One page of bookings that owe something |

These figures are **as of now** and take no date range. A booking is listed while it is not cancelled and its balance is above zero.

- **Started bookings**: the start time has been reached. Their total is the Dashboard's **Outstanding dues**.
- **Upcoming bookings**: not started yet. Their total is the Dashboard's **Upcoming collections**.
- **Ageing** (started bookings only): calendar days from the booking's local start date to today. The buckets are **0–7 days**, **8–30 days**, **31–90 days** and **More than 90 days**.

| List query | Values | Default |
|---|---|---|
| `scope` | `started`, `upcoming` | `started` |
| `ageing` | `0_7`, `8_30`, `31_90`, `over_90` (only with `scope=started`) | Any |
| `facilityId` | A facility of the business | All |
| `sortBy`, `sortOrder` | `startAt` or `balance`; `asc` or `desc` | `startAt`, `asc` (oldest first) |
| `page`, `pageSize` | `pageSize` ≤ 100 | 1, 20 |

Each row has the booking reference (linking to the booking), customer, mobile, facility, booking date and start time, total amount, amount paid (net of refunds), balance, days outstanding and ageing bucket.

## Customers

| Endpoint | Returns |
|---|---|
| `GET /api/v1/reports/customers/summary?from&to` | Unique and returning customers, and the top 5 by amount paid and by bookings |
| `GET /api/v1/reports/customers?from&to` | One page of customers |

| Figure | Definition |
|---|---|
| Bookings | A customer's bookings that are not cancelled and start in the period |
| Amount paid | Their valid payments minus valid refunds **received in the period** (by date received, as in Collections). It can be negative if they were only refunded |
| Unique customers | Customers with at least one booking in the period |
| Returning customers | Customers with more than one booking in the period |
| Last booking | The local start date of their latest booking in the period. It is empty for a customer who only paid in the period, e.g. settling an older balance |

The list takes `sortBy` (`paid`, `bookings` or `lastBooking`; default `paid`), `sortOrder` (default `desc`), `page` and `pageSize` (≤ 100).

## CSV exports

| Endpoint | Rows |
|---|---|
| `GET /reports/collections/export?from&to[&facilityId]&groupBy=day\|facility\|method` | One row per group, then a **Total** row |
| `GET /reports/bookings/export?from&to[&facilityId]&groupBy=status\|facility\|weekday\|hour` | One row per group |
| `GET /reports/outstanding-dues/export?scope[&ageing][&facilityId][&sortBy&sortOrder]` | Every matching booking, not one page |
| `GET /reports/customers/export?from&to[&sortBy&sortOrder]` | Every customer in the period, not one page |

Files are UTF-8 with a byte-order mark, so Excel opens them correctly, and are sent as an attachment with a descriptive name (e.g. `collections-by-day-2026-12-01-to-2026-12-15.csv`). Text cells such as customer and facility names are neutralised against spreadsheet formula injection, as in import error reports. Numbers are written as plain numbers. An export of more than 10,000 rows is refused with `400`, asking for narrower filters.

## Indexes

None added. The reports use the existing indexes:

- `payments { tenantId, receivedAt, … }`, for collections and customer payments by date received
- `bookings { tenantId, startAt, _id }`, for bookings and customer bookings by start date
- `bookings { tenantId, facilityId, status, startAt }`, for facility-filtered bookings

Outstanding dues scan the business's bookings that are not cancelled, as the Dashboard already does.

## Not included

- Ground utilisation, until operating hours are configured.
- PDF or Excel exports (CSV only).
