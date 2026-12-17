# Booking money reconciliation (read-only)

Compares every booking's stored money fields with its payment ledger and reports what disagrees. **It only reads.** It
never updates, inserts or deletes, creates no index or collection, and corrects nothing: each finding needs a person.

## What it checks

The ledger (payment records with `status: valid`) is the source of truth. Per booking it works out:

```
ledgerPaid      = Σ amountPaise  (valid, kind = payment)
ledgerRefunded  = Σ amountPaise  (valid, kind = refund)
expectedBalance = bookingBalancePaise({ pricePaise, ledgerPaid, ledgerRefunded, status })
                = 0 when cancelled, otherwise max(0, price − (ledgerPaid − ledgerRefunded))
```

Completed and no-show bookings owe their balance, like confirmed ones. Voided records never count.

| Issue | Meaning |
|---|---|
| `paid_total_mismatch` / `refunded_total_mismatch` | Stored `paidPaise` / `refundedPaise` differ from the ledger sums |
| `balance_mismatch` | Stored `balancePaise` differs from `expectedBalance` (a cancelled booking with a balance shows here) |
| `invalid_money_field` | A price, paid, refunded or balance value is missing (except balance), negative, fractional or not a number |
| `invalid_status` | The booking's status is not one the app knows |
| `negative_net_paid` | The ledger holds more valid refunds than valid payments |
| `overpaid` | An active (not cancelled) booking's ledger net exceeds its price |
| `balance_missing` | **Not a fault**: written before `balancePaise` existed, not backfilled yet. Counted separately; the booking still counts as consistent |

Ledger records are checked too: `invalid_kind`, `invalid_status`, `invalid_amount` (not a whole number of paise ≥ 1),
`booking_missing` (no such booking in the business) and `booking_in_other_tenant`.

A booking is **consistent** when it has no issue other than `balance_missing`; otherwise **mismatched**. Because the app
reads a booking and its ledger a moment apart, anything suspicious is read a second time and reported only if it is still
wrong. Exit code: `0` nothing to investigate, `2` discrepancies found, `1` the run failed or was refused.

## What it reports (and does not)

Ids (tenant, booking, payment), issue codes, status, and paise amounts (stored versus ledger versus expected). It
selects no names, phone numbers, emails, notes or credentials, so none can appear. The console shows ids and codes only;
amounts are in the JSON file (`--out`), which should still be kept private. Counts are always complete; `--max-details`
(default 1000) only limits how many findings are listed.

## Running it later against production

Do this only with explicit approval. Nothing here has been run against a real database.

1. **Use a read-only database user.** In Atlas create a user with the built-in `read` role on the production database
   only, and use its connection string. Then even a bug cannot write.
2. **Run from a trusted machine** (never in a Vercel deployment; the script refuses there). Off-peak is kinder to the
   cluster, though it only reads, in batches of 500 by indexed keys.
3. Set the address for this shell only, so it is not left behind:
   ```powershell
   $env:MONGODB_URI = "mongodb+srv://<read-only-user>:<password>@<cluster>/<db>"
   ```
   The root `.env` is used only when the variable is not already set. Whichever is used, check the target line the script prints.
4. Run one business (its 24-hexadecimal-character id). The business is required: the command never defaults to
   every business, and refuses a missing or malformed id before connecting:
   ```powershell
   npm run db:reconcile:bookings -w @bookmyboxcricket/api -- --confirm --tenant <businessId> --out "$env:USERPROFILE\private\reconcile-<businessId>.json"
   Remove-Item Env:MONGODB_URI
   ```
   To check every business on purpose, use `--all-tenants` instead of `--tenant` (the two cannot be combined). Without
   `--confirm` it refuses before connecting. It prints the host, database and scope (never the credentials) so you can
   check the target before anything is read. It connects with index and collection creation switched off.
5. Use an absolute `--out` path outside the repository (a relative path would land inside it), keep the report private,
   and delete it when done.
6. Read the summary. `mismatched: 0` and `ledger records with issues: 0` means the stored totals match the ledger and
   a backfill of `balancePaise` is safe to plan. Anything else: **investigate each booking by hand** (open the booking and
   its payment records) and decide with the business which side is right. Never correct records in bulk or automatically.
   Re-run after any manual fix; the run is repeatable and changes nothing.

## Limits

- Ledger records are paged by `(createdAt, _id)`; a record with no `createdAt` (the app always sets it) would be missed.
- It reads from the primary; it does not use a secondary, whose lag could show false mismatches.
- On a live system a payment landing between the two reads is handled by the second look above; anything still moving
  at the very moment of the second read could rarely be reported once: run again to confirm.
