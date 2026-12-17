# Backfill of `bookings.balancePaise`

Fills the derived `balancePaise` on bookings written before the field existed. Nothing reads the field yet (the dues and
dashboard readers switch to it in a later stage), so until then this is invisible to users.

## What it does, and never does

- Writes **only** `balancePaise`, **only** where it is absent (or null). An existing value is never overwritten.
- The database computes the value inside the update from that booking's own current `pricePaise`, `paidPaise`,
  `refundedPaise` and `status` (0 when cancelled, otherwise `max(0, price − (paid − refunded))`), the same expression the
  live payment, refund, void, price and cancel writers use. A payment landing mid-run therefore cannot leave a stale value.
- Never touches `paidPaise`, `refundedPaise`, `pricePaise`, status, `updatedAt`, payment records or any index.
- **Pre-check per business:** the read-only reconciliation (see [booking-reconciliation.md](./booking-reconciliation.md))
  runs first. A business with **any** discrepancy (totals differ from the ledger, an invalid value, a wrong existing
  balance, a dangling payment record) is **skipped entirely** and reported. The ledger is the source of truth and a
  person must investigate; nothing is corrected automatically.
- **Dry run is the default.** Writing needs `--apply` and `--expect-database <name>`, which must equal the database in
  `MONGODB_URI`, or it refuses before connecting.
- `--tenant <24-hex-id>` is required (or, deliberately, `--all-tenants`; never combined, never the default).
- Connects with `autoIndex: false` and `autoCreate: false`: connecting cannot create a collection or index.
- Idempotent and resumable: only bookings still without a balance are selected, in batches (default 200, pause 50 ms),
  ordered by the unique `(tenantId, reference)` index. A rerun does the remainder. `--resume-after BK-000120` is available.
- After applying, each batch is re-read and checked against the shared `bookingBalancePaise`, and the business is
  reconciled again. Output holds ids, counts and paise only (no customer data); `--out` writes the full JSON report.

Exit code: `0` done, `2` done but needs attention (a business skipped, a failed batch, a failed check), `1` failed or refused.

## Order of rollout (important)

1. **Deploy the Stage 2 writers first** (the code that sets `balancePaise` on every create, payment, refund, void, price
   change and cancel) and make sure no old instance is still serving. Otherwise an old-code payment would change
   `paidPaise` without updating a balance that was already backfilled, leaving it stale.
2. Reconcile every business **read-only** (read-only user; `--all-tenants` on purpose, or one business at a time).
   Investigate every mismatch by hand before going on. One business (4 bookings) has been reconciled so far: clean.
3. Dry-run the backfill (read-only user is enough) and read the counts.
4. Apply, one business first, then the rest, with a **temporary database user that can write to that one database only**,
   removed afterwards. Use the read-only user for everything else.
5. Validate (below), then switch readers in a later, separately approved stage.

Estimated size: unknown for production as a whole (only the one reconciled business, 4 bookings, is known). The dry run
reports the exact number of bookings that would be written per business. Each write is a small indexed batch update, so
expect time proportional to the booking count with the default pauses (about 4 batches per second at most).

## Commands

Set `MONGODB_URI` privately for the shell (never in chat, files or arguments), then, from `apps/api`:

```powershell
# dry run for one business (read-only user)
npx tsx src/scripts/backfill-balances.ts --confirm --tenant <businessId> --out "$env:USERPROFILE\private\backfill-dry-<businessId>.json"

# apply for that business (write-capable temporary user), naming the database you mean
npx tsx src/scripts/backfill-balances.ts --confirm --tenant <businessId> --apply --expect-database <databaseName> --out "$env:USERPROFILE\private\backfill-<businessId>.json"

Remove-Item Env:MONGODB_URI
```

`npm run db:backfill:balance -w @bookmyboxcricket/api -- ...` is the same script; on some Windows setups npm drops the
`--` flags (the script then refuses safely), in which case run it through `npx tsx` as above. Check the `Target:`, `Mode:`
and `Scope:` lines it prints before anything is written; it prints the host and database, never the credentials.

## Validation (read-only, mongosh)

Replace the id. All should return 0 after a successful run:

```js
const t = ObjectId("<businessId>");
// bookings still without a balance
db.bookings.countDocuments({ tenantId: t, $or: [{ balancePaise: { $exists: false } }, { balancePaise: null }] })
// bookings whose stored balance differs from what their own fields give
db.bookings.countDocuments({ tenantId: t, $expr: { $ne: ["$balancePaise",
  { $cond: [{ $eq: ["$status", "cancelled"] }, 0, { $max: [0, { $subtract: ["$pricePaise", { $subtract: ["$paidPaise", "$refundedPaise"] }] }] }] }] } })
```

Then run the reconciliation again for the business: `mismatched` and `ledger records with issues` must be 0 and
`balance not yet backfilled` must be 0. Compare the outstanding-dues total the app shows before and after: it must not move.

## Recovery

- The change is additive and unused by readers until a later stage, so the safe default is to leave it.
- A failed batch is recorded (first and last reference, message with credentials removed) and the run continues; rerun to
  finish. Nothing is half-written within a booking (each update is atomic per document).
- To undo for one business (a write, to be done only with approval and the temporary write user):
  `db.bookings.updateMany({ tenantId: ObjectId("<id>") }, { $unset: { balancePaise: "" } })`. The live writers set it
  again on the next change to each booking, and the backfill can be rerun. Once readers use the field, roll back by
  switching the readers back first.

## Risks

- **Old code running after the backfill** leaves stale balances (see order of rollout). Confirm the deployment is complete.
- **A write-capable user** exists for the apply step: make it temporary, scoped to one database, and delete it afterwards.
- **Load:** small batches with pauses; raise `--pause-ms` or lower `--batch-size` if the cluster is busy.
- **A skipped business** means real data disagreement: investigate, fix through the normal app flows (void or record a
  correction), re-reconcile, then re-run. Never edit totals by hand.
- Bookings changed by a person between the pre-check and the write are still handled correctly: the value is derived from
  the fields at write time, and a balance already set by a live write is left alone.
