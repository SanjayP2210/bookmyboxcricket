# Payments list and business dashboard

The **Payments** page lists every payment, advance and refund across a business's bookings. The **Dashboard** shows the business's bookings and money at a glance. Both are read-only: payments, refunds and voids are still recorded on the booking, under the same money rules (no overpayment, no refunding more than was paid, no new payments on a cancelled booking, records voided with a reason and never deleted).

## Who sees what

| Role | Payments page | Dashboard booking counts and recent bookings | Dashboard money figures and payment activity |
|---|---|---|---|
| Business Owner, Business Admin, Facility Manager | Yes (`payments.read`) | Yes | Yes |
| Staff | No: the menu item is hidden, the page redirects to the Dashboard, and the API answers `403` | Yes (`bookings.read`) | No: the API returns `money: null` and `recentPayments: null` |
| Platform Super Admin | Only through a business membership with one of the roles above | | |

Every request needs a signed-in session and an active membership in an active business. The business comes only from the server-side session; a `tenantId` sent by the client is ignored, and every query filters on the session's business.

## Payments page

`GET /api/v1/payments` (needs `payments.read`)

| Query | Values | Default |
|---|---|---|
| `from`, `to` | Local dates `YYYY-MM-DD` (business timezone), inclusive, on the date the money changed hands | No bounds |
| `method` | `cash`, `upi`, `card`, `bank_transfer`, `other` | All |
| `type` | `advance`, `payment` (a payment that is not an advance), `refund` | All |
| `status` | `valid`, `voided` | Both: voided records are listed with a **Voided** badge |
| `search` | A booking reference, or a customer's name or mobile number | — |
| `sortBy`, `sortOrder` | `receivedAt` or `amount`; `asc` or `desc` | `receivedAt`, `desc` |
| `page`, `pageSize` | `pageSize` ≤ 100 | 1, 20 |

Each row is a `PaymentListItemDto`: the payment record (type, method, amount, date received, status, void details) with its booking (reference, status), customer and facility. The reference links to the booking, where payments are recorded, refunded and voided.

## Dashboard

`GET /api/v1/dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD` (needs `bookings.read`; a range of at most 366 days)

The page offers **Today**, **Last 7 days**, **This month** (the default), **Last 30 days** and a **custom range**. All of them are worked out from today's date in the business's timezone.

| Figure | Definition |
|---|---|
| Today's bookings | Bookings starting today, not counting cancelled ones |
| Bookings | Bookings starting in the period, any status |
| Cancelled bookings | Of those, the cancelled ones |
| Collections | Valid payments received in the period minus valid refunds paid out in it (both also shown separately) |
| Outstanding dues | As of now, whatever the period: the balances of bookings that are not cancelled and have already started |
| Upcoming collections | As of now: the balances of bookings that have not started yet |
| Daily collections | Net collections per day of the period |
| Recent bookings | The 5 most recently created bookings |
| Recent payment activity | The 5 most recently recorded payments and refunds, voided ones included and marked |

Voided records never count in any total. A booking's balance is the same as on its own page (`summarizePayments`): price minus net paid, never below zero. A cancelled booking owes nothing, and a no-show still owes its full price. Ground utilisation is not shown until operating hours exist.

## Indexes

This release adds indexes. Run `db:check-indexes` and then `db:indexes` after deploying (the commands and their `--confirm` flag are in [DEPLOYMENT.md](../DEPLOYMENT.md#database-setup-once-per-database)), because production does not build them automatically:

- `payments`: `{ tenantId, receivedAt, createdAt, _id }` (list by date), `{ tenantId, amountPaise, receivedAt }` (list by amount), `{ tenantId, createdAt, _id }` (recent activity)
- `bookings`: `{ tenantId, createdAt, _id }` (recent bookings)

The older `payments` index `tenantId_1_receivedAt_-1` is now covered by the first of these. It can be dropped by hand once the new index exists. Nothing breaks if it stays.
