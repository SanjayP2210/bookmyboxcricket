# Production launch checklist

The step-by-step procedure for putting the website-builder release (and everything on this branch) into production on `https://bookmyboxcricket.vercel.app`. It is a checklist to work through **after** the code has been reviewed and merged. It is not something the assistant ran: **nothing here has been done against production.**

**Release gate.** The website builder (PR #37) must not be deployed until its MongoDB indexes are verified in production. The mandatory sequence, with approvals and stop conditions, is [Website Builder Release Gate – PR #37](../DEPLOYMENT.md#website-builder-release-gate--pr-37). Section 2 below gives the background and the failure handling it refers to.

Companion documents: [production-readiness.md](./production-readiness.md) (what was reviewed and found), [monitoring-and-alerting.md](./monitoring-and-alerting.md), [security-headers-and-csp.md](./security-headers-and-csp.md), [DEPLOYMENT.md](../DEPLOYMENT.md) (Vercel project settings), [custom-domains.md](./custom-domains.md).

**Status words used throughout this document set**

| Word | Meaning |
|---|---|
| **Implemented** | The code or document exists in the repository. |
| **Verified locally** | Tested here: automated tests, or a browser against a throwaway local database. Not proof for production. |
| **Requires production configuration** | Needs a setting in Vercel, Atlas, Cloudinary or another service. |
| **Requires manual verification** | Can only be confirmed by a person looking at the real service. |
| **Not implemented** | Not built. |
| **Blocked** | Waiting on something outside the code (an account, a decision, a purchase). |

## 1. Approvals needed first

Each of these changes something outside the repository. None has been done.

| # | Action | Why it needs approval |
|---|---|---|
| A1 | Run the read-only check, then `db:indexes`, against the production Atlas database ([release gate](../DEPLOYMENT.md#website-builder-release-gate--pr-37) approvals G1 and G2) | Connects to production; creates indexes there. |
| A2 | Add Cloudinary variables in Vercel and redeploy | Changes production configuration; enables uploads to a real account. |
| A3 | Add the `Content-Security-Policy-Report-Only` header in `vercel.json` | Changes production response headers. |
| A4 | Set up uptime monitoring, error tracking and alerts | External accounts and possibly cost. |
| A5 | Turn on or change Atlas backups | Atlas settings and possibly a tier change (cost). |
| A6 | Merge, deploy, promote | Releases the code. |
| A7 | Remove the duplicate Vercel project (see section 6) | Vercel settings. |

## 2. Database safety and indexes

### 2.1 Which indexes this release needs

`config/indexes.ts` declares **49** indexes across 17 collections (verified locally: the declared and the created indexes match exactly). Production runs with Mongoose `autoIndex` off, so none is built unless someone runs `db:indexes`. The Website Builder release (PR #37) brought the total to 48; the customer reviews release added the 49th, `website_reviews.tenantId_1_businessWebsiteId_1_status_1_createdAt_-1__id_-1_rating_1`, which has its own gate: [DEPLOYMENT.md, Customer Reviews Release Gate](../DEPLOYMENT.md#customer-reviews-release-gate). Creating the index and deploying the code are separate approvals, the index first. A database that already holds PR #37's indexes is missing only that one. The ones **new in the Website Builder release** are:

| Collection | Index (name) | Options | Why |
|---|---|---|---|
| `business_websites` (new) | `tenantId_1` | **unique** | One website per business. |
| `business_websites` | `slug_1` | **unique** | One website per address. |
| `business_websites` | `hostname_1` | **unique, partial** `{ hostname: { $type: "string" } }` | One website per hostname; many websites may have no hostname. |
| `business_websites` | `status_1_updatedAt_-1` | | Platform website list. |
| `website_media` (new) | `cloudinaryPublicId_1` | **unique** | An image cannot be registered twice. |
| `website_media` | `tenantId_1_businessWebsiteId_1_type_1_displayOrder_1` | | Gallery listing. |
| `audit_logs` (existing) | `action_1_createdAt_-1` | | Platform website history. |

All other indexes already exist in production if earlier releases followed [DEPLOYMENT.md](../DEPLOYMENT.md). Running `db:indexes` creates only what is missing.

### 2.2 What could go wrong, and what was checked

| Risk | Assessment |
|---|---|
| **Duplicate data blocks a unique index.** | `business_websites` and `website_media` are new in this release, so on a production database that never ran this branch they do not exist and cannot hold duplicates. The check below still proves it. Of the existing collections, only `audit_logs` gets a new index, and it is not unique. |
| **A same-name index with different options already exists.** | MongoDB refuses to create it. The tools detect this beforehand (CONFLICT) and create **nothing**. Verified locally. |
| **The tool targets the wrong database.** | Both commands resolve the host and the database from `MONGODB_URI`, **refuse if it names no database** (they never fall back to the driver's default, `test`) or cannot be read, print `Target: <host>/<database>` (never credentials), pass that database to the driver by name and check which one it opened, and stop before connecting if it differs from `--expect <host>/<database>`, which is **required** (without it they refuse). They need `--confirm`. They read `MONGODB_URI` from the environment, **or from the root `.env` if the variable is not set**: always set it explicitly, and use `--expect`. |
| **Indexes were already built by accident.** | Until this release, any process using `connectDatabase()` with `NODE_ENV` other than `production` told Mongoose to build every declared index on connect. If anyone ran `npm run dev` or a script from a machine whose `.env` holds the Atlas address, the new indexes may **already exist** there. That is harmless: the check will say PRESENT. From this release a remote database is never indexed implicitly. |
| **Index build load.** | Builds are online on MongoDB 4.2+ (short locks at start and end). The new collections are empty. The `audit_logs` index scales with that collection's size: check `db.audit_logs.estimatedDocumentCount()` first, and run off-peak. *(Check in Atlas for the tier's limits.)* |
| **Existing data is changed.** | No. `createIndex` only adds an index. Verified locally: the check creates no database and no collection. |

### 2.3 Confirm you are pointing at the intended database (without exposing credentials)

1. In the Atlas dashboard, open the cluster and note its **host name** (for example `cluster0.abc12.mongodb.net`) and the **database name** your production deployment uses. In Vercel, the variable `MONGODB_URI` holds the same database name in its path (open it in Settings; do not paste it anywhere).
2. Open a fresh PowerShell window and give it the connection string through a **hidden prompt**. Do not type `$env:MONGODB_URI = "…"` as a command: PowerShell saves typed commands, password included, in a history file.
   ```powershell
   $secure = Read-Host -Prompt 'MongoDB connection string (hidden)' -AsSecureString
   $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
   try { $env:MONGODB_URI = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
   finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr); $secure.Dispose() }

   # Check its shape without printing it (no username or password is shown):
   $u = [Uri]$env:MONGODB_URI
   [pscustomobject]@{ Scheme = $u.Scheme; Host = $u.Host; Database = $u.AbsolutePath.Trim('/'); HasCredentials = [bool]$u.UserInfo } | Format-List
   ```
   The `Host` and `Database` shown must be the ones from step 1. **The string must name the database**: `Database` empty means the commands will refuse (they never fall back to the driver's default, `test`). Never print the variable itself (`$env:MONGODB_URI`, `Get-ChildItem Env:`, `Write-Host`), and do not screen-share.
3. Use a database user with the narrowest rights that work (the check needs read; creating indexes needs `createIndex`, usually `readWrite`), and an Atlas Network Access entry for your current address only (remove it afterwards).
4. Pass **`--expect <host>/<database>`**, copied from step 1, to both commands below. They resolve the host and database from `MONGODB_URI` and **stop before connecting** if they differ from what you expect. `--expect` is mandatory: without it (or with an empty, malformed or repeated one) they refuse before connecting.
5. When done, `Remove-Item Env:MONGODB_URI` and close the window. Do not save the string in a file, a chat or a screenshot.

### 2.4 Read-only checks (safe to run first; they change nothing)

```powershell
cd "<repository>"
npm run build -w @bookmyboxcricket/shared
npm run db:check-indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database>
$LASTEXITCODE
```

The first two lines of output must be exactly (with your own host and database):

```
[db] Target: <host>/<database> (read-only check)
[db] The target matches --expect.
```

If the first line is a `Refused:` line instead, nothing was read: it says why (no `--expect`, no database name, unreadable string, or "points at X, but --expect says Y"). Fix the cause, never remove `--expect` to get past it.

Expected next, on a production database that never ran this branch: the report, whose last line is `<n> present, <m> missing, 0 in conflict, 0 blocked by duplicate data`, with exactly the seven indexes above (the whole of `business_websites` and `website_media`, plus `audit_logs.action_1_createdAt_-1`) shown as MISSING, and exit code 0. **Proceed only if conflicts = 0 and blocked = 0 and the MISSING list is what you expect.** Any other MISSING index, or documents already in `business_websites` / `website_media`, is a stop condition: see step 5 of the [release gate](../DEPLOYMENT.md#website-builder-release-gate--pr-37).

Optional second opinion in `mongosh` (read-only). All four should return nothing:

```js
// run against the same database
db.business_websites.aggregate([{ $group: { _id: "$tenantId", n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }])
db.business_websites.aggregate([{ $group: { _id: "$slug", n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }])
db.business_websites.aggregate([{ $match: { hostname: { $type: "string" } } }, { $group: { _id: "$hostname", n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }])
db.website_media.aggregate([{ $group: { _id: "$cloudinaryPublicId", n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }])
// what exists (a missing collection returns an error or empty list: that is expected before this release)
db.getCollectionNames()
db.business_websites.getIndexes()
db.audit_logs.getIndexes()
db.audit_logs.estimatedDocumentCount()
```

### 2.5 Create the missing indexes (needs your approval, A1)

Only after: a backup exists (section 4), the check shows no conflicts or duplicates and the expected MISSING list, and the `Target:` line is right. Do it off-peak and **before deploying the release**, so the uniqueness guarantees exist from the first request.

```powershell
npm run db:indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database> --timeout-seconds 600
$LASTEXITCODE
```

`--timeout-seconds` is optional (default 600; 1 to 86400): the longest this command waits for **each** index. Output, in order: the same `Target:` and `matches --expect` lines; `Per-index build timeout: 600 s. After that this command stops waiting; it does not cancel anything on the server.`; the report (every index as PRESENT, MISSING or CONFLICT, and the totals); then, if it is safe, `[db] Creating 7 missing index(es) one at a time; 41 already present.` and for each index `[db] Creating <collection>.<index> ...` followed by `[db] Created <collection>.<index>`; and finally

```
[db] Summary: 41 already present, 7 created now, 0 missing.
[db] Indexes are in place.
```

with exit code 0. Running it again prints `Summary: 49 already present, 0 created now, 0 missing.` and `Every index is already in place. Nothing to do.`

If it prints `Refused:`, nothing was changed. **If a build fails partway** it stops at that index and prints `FAILED <collection>.<index>: <reason>`, then which indexes were created before the failure (they stay in place), which failed, which were not attempted, and a summary such as `Summary: 41 already present, 3 created now, 1 failed, 3 not attempted; 4 still missing.`, with exit code 1. Nothing is rolled back or dropped. Fix the cause (for example Atlas health or Network Access), run the check, then run `db:indexes` again: it creates only what is still missing.

**If an index takes longer than the timeout** it prints `TIMED OUT <collection>.<index> after <n> s. This command stopped waiting: it did not cancel the build and did not drop anything, and the database may still be building the index.`, lists what was created before, what timed out and what was not attempted, `Summary: … 1 timed out …`, and exits 1. **That is not a failure of the index, and it is not a cancelled build.** The server may well finish it. Do not re-run straight away: follow 2.8 first. While a build is running, `db:check-indexes` prints `BUILDING <collection>.<index>` (exit 1) and `db:indexes` refuses and creates nothing; once it has finished the index shows as PRESENT and a re-run creates only what is still missing.

### 2.6 Verify afterwards

1. `npm run db:check-indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database> --require-complete` now ends with `49 present, 0 missing, 0 in conflict, 0 blocked by duplicate data.` and `Release gate met: all 49 declared indexes are present.`, and exits 0. Without `--require-complete` a missing index would still exit 0. *(The total is 49 for the code on `develop`: 48 through the Website Builder release plus the reviews index; it changes when a release adds indexes.)*
2. In `mongosh`: `db.business_websites.getIndexes()` shows `hostname_1` with `unique: true` and `partialFilterExpression: { hostname: { $type: "string" } }`, and `tenantId_1` and `slug_1` with `unique: true`.
3. In the app (after deploy): creating a second website for the same business, or assigning a hostname that exists, is refused (covered by automated tests; do not test on real businesses).
4. Unset `MONGODB_URI` in the PowerShell window.

### 2.7 Rollback limits

| Situation | What happens |
|---|---|
| A unique index cannot be built (duplicates) | MongoDB aborts that build; nothing partial is left. The tool never gets this far: it refuses first and creates **nothing**, not even the harmless indexes. Fix the data, then run again. |
| You want the indexes gone | **Not part of any rollback: keep them.** Dropping one removes the duplicate protection, and the release's fail-closed backstop would then refuse website writes (503). Nothing in this repository drops an index. If it is ever truly needed, it is a separate, approved manual operation in `mongosh` (`db.<collection>.dropIndex("<name>")`); no data is affected. |
| The code is rolled back to an older release | The older code ignores the new collections and indexes. Safe; keep them (reasoning under "Rollback" in the [release gate](../DEPLOYMENT.md#website-builder-release-gate--pr-37)). |
| A unique index later rejects a write | That is its job. The API turns the error into a clean "already exists" or "already taken" answer (409), covered by tests. |
| Dropping a unique index after the app relied on it | Possible but removes the race protection described above; recreate it with `db:indexes`, which first checks that no duplicates appeared meanwhile. |

### 2.8 Inspecting an index build

Use this after a `TIMED OUT` line, after an interrupted `db:indexes` (closed window, lost network), or whenever `db:check-indexes` shows `BUILDING`. Nothing here changes anything.

1. **Ask the tool:** `npm run db:check-indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database>`. An index the server is still building is `BUILDING` (exit 1). Once it is gone the index is `PRESENT` (finished) or `MISSING` (the build failed or was aborted). The tool learns this from `$collStats`; if the server refuses that question it prints a `WARNING` and cannot tell, so use step 2 or 3.
2. **Atlas:** open the cluster, then **Real Time** and the **Operations** (current operations) view. A running build shows as an index-build / `createIndexes` operation on the collection. *(Menu names change; the UI was not available to check while writing this.)*
3. **mongosh** (read-only; enter the connection string at the prompt, never on the command line):

```js
// running index builds, any collection
db.currentOp({ $or: [{ "command.createIndexes": { $exists: true } }, { msg: /^Index Build/ }] })
// the builds on one collection, by name (empty when none is running)
db.audit_logs.aggregate([{ $collStats: { storageStats: {} } }]).toArray()[0].storageStats.indexBuilds
```

`db.<collection>.getIndexes()` is **not** enough: a build in progress is listed exactly like a finished index.

**What was verified, and where.** Tested only on a disposable local MongoDB **7.0.16** (a 2.5 to 3 million document collection, builds of about 20 seconds), never on Atlas, which runs a newer version:

| Situation | Result on 7.0.16 |
|---|---|
| The client stops waiting (this tool's timeout), connection still open | The build **keeps running** and finishes. |
| The client process exits or is killed | The build **keeps running** and finishes. |
| The same index is requested again during a build | The second request **waits for the same build** and returns when it is done; no duplicate. |
| A server-side `maxTimeMS` on the build | The server **aborts** the build (error 50) and leaves no index. This tool deliberately does not use it: it would throw away a slow but healthy build. |
| `$collStats` on a collection that does not exist | Error 26; the tool treats that as "no builds". |

Treat Atlas as probably the same, but confirm with steps 2 and 3 before relying on it. Whether the Atlas database user may run `$collStats` is **not verified**; if it may not, the tool prints the `WARNING` above and you use step 2.

**Before retrying:** wait until no build is listed, run `db:check-indexes`, and only then `db:indexes` again (add a larger `--timeout-seconds` for a big collection). It creates only what is still missing. Never drop an index to "clear" a build; nothing in this repository does that automatically.

## 3. Environment variables (Vercel, Production)

Values are never shown here or in logs. *(All of this requires a person in the Vercel dashboard: Requires manual verification.)*

| Name | Status | Notes |
|---|---|---|
| `MONGODB_URI` | **Required** | Atlas connection string. The API refuses to start in production without it. |
| `CLOUDINARY_CLOUD_NAME` | Optional (all three or none) | Needed for image uploads. |
| `CLOUDINARY_API_KEY` | Optional (all three or none) | Same. |
| `CLOUDINARY_API_SECRET` | Optional (all three or none) | Server only. Never prefix with `VITE_`. |
| `PUBLIC_SITE_ROOT_DOMAIN` | **Intentionally unset** | Keeps hostname websites off. `vercel.app` is refused if set. |
| `CORS_ORIGINS` | **Intentionally unset** | Same-origin deployment; no cross-origin callers. |
| `TRUST_PROXY` | **Intentionally unset** | Already `true` on Vercel. |
| `NODE_ENV` | **Intentionally unset** | The API treats Vercel as production; setting it breaks the build's dev dependencies. |
| `VITE_API_BASE_URL` | **Intentionally unset** | The web build fails on anything but `/api/v1`. |
| `ALLOW_MISSING_DATABASE` | **Intentionally unset** | Preview-only escape hatch. |
| `BOOKING_IMPORT_BATCH_SIZE`, `BOOKING_IMPORT_TIME_BUDGET_MS` | Optional | Defaults (100 rows, 8 s) are fine. |
| `BOOTSTRAP_ADMIN_*`, `JWT_SECRET` | **Intentionally unset** | Not used on Vercel. |

Check: no secret appears in any variable whose name starts with `VITE_` (none is used for secrets). The built frontend was searched for the real secret values and found clean (Verified locally).

## 4. Backup, restore and database safety

*Atlas backup features depend on the cluster tier, which cannot be seen from the repository. Everything in this section marked (Atlas) Requires manual verification.*

### 4.1 Production backup checklist (before the release)

- [ ] (Atlas) Cluster tier noted: ________. Shared tiers (M0/M2/M5) have limited or no snapshot backups; dedicated tiers (M10+) offer Cloud Backup and point-in-time recovery.
- [ ] (Atlas) Automatic snapshots are **on**; schedule and retention noted: ________.
- [ ] (Atlas) The most recent snapshot is dated within the last 24 hours, or a manual snapshot was taken just before the release.
- [ ] An **independent** export exists, taken from a trusted machine with a read-only database user. Set `$env:MONGODB_URI` to that user's connection string with the hidden prompt in 2.3 (never type it into a command: the shell history keeps it), then:
  ```powershell
  mongodump --uri $env:MONGODB_URI --out "D:\backups\bookmybox-2026-MM-DD" --gzip
  Remove-Item Env:MONGODB_URI
  ```
  Stored encrypted, outside the repository. Never commit it; never paste the connection string anywhere.
- [ ] `sessions`, `rate_limits` and `password_tokens` may be excluded: they are disposable, and restoring them would revive old sessions and reset links.

### 4.2 Backup verification checklist

- [ ] The dump folder exists, one `.bson.gz` and `.metadata.json.gz` per collection, with plausible sizes (not 0 bytes).
- [ ] Document counts match the source: for each of `businesses`, `users`, `memberships`, `facilities`, `customers`, `bookings`, `payments`, `audit_logs`, compare `db.<name>.estimatedDocumentCount()` in production with the restored copy (section 4.3).
- [ ] A restore into a scratch database has been done at least once, and the app was started against it (4.3).
- [ ] The Atlas snapshot appears as **Completed** (Atlas).

### 4.3 Restore rehearsal (against a separate database, never production)

The point: prove a backup works before it is needed. Use a **scratch** Atlas cluster (a free one is enough) or a local MongoDB, never the production cluster.

1. Restore into the scratch database. Set `$env:MONGODB_URI` to the **scratch** connection string with the hidden prompt in 2.3, and check with its shape check that `Host` is not the production cluster:
   ```powershell
   mongorestore --uri $env:MONGODB_URI --gzip --drop `
     --nsExclude "<db>.sessions" --nsExclude "<db>.rate_limits" --nsExclude "<db>.password_tokens" `
     "D:\backups\bookmybox-2026-MM-DD"
   ```
2. In the same window (`$env:MONGODB_URI` still points at the scratch database), confirm the indexes: `npm run db:check-indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database>` (everything PRESENT, or run `db:indexes` against the scratch database).
3. Compare counts for the collections in 4.2 with production.
4. Start the app locally against it and open the dashboard, a customer, a booking and the payments list: the numbers match production's.
5. Record the date, the time it took and any problem. Delete the scratch database.

### 4.4 Pre-deployment database safety checklist

- [ ] Backup taken and verified (4.1, 4.2).
- [ ] `db:check-indexes` run against the intended database; `Target:` line confirmed; 0 conflicts, 0 duplicates (2.4).
- [ ] `db:indexes` run with approval (2.5) and re-checked with `--require-complete` (2.6): `Release gate met`, exit 0.
- [ ] No other process is writing a migration or bulk change at the same time.
- [ ] You know how to roll back (section 9).

### 4.5 Can the application be rolled back safely after a deployment?

Yes for the database, with one cosmetic caveat. Every schema change in this release is **additive** (new collections, optional fields with defaults, new indexes), so the previous release runs against the new data unchanged: it ignores what it does not know. *Verified by reading the previous code; not by running it against a copy of production.* The one visible effect: once the new release has written website or ownership-transfer entries to the audit log, the **previous** release's platform dashboard "recent activity" list shows those entries with a missing action label (it has no text for the new action names). Nothing breaks; it is cosmetic and disappears when the new release is restored. The full list of compatibility notes is under "Rollback" in the [release gate](../DEPLOYMENT.md#website-builder-release-gate--pr-37).

## 5. Cloudinary: manual verification (after approval A2)

Do this with a **test business**, never a real customer's.

- [ ] Variables set in Vercel (all three), redeployed.
- [ ] Website page, Gallery tab: the "uploads are not set up" warning is gone.
- [ ] Upload a small JPG: progress shows, the image appears, alt text can be edited. In the Cloudinary console it sits under `bookmybox/production/<website slug>/images/` (check `ASSET_ENVIRONMENT`/`VERCEL_ENV` first: a wrong environment would show here) and carries the tag `bmb-tenant-<business id>`.
- [ ] Upload a file over 10 MB: refused with a clear message (browser check first; the server also refuses and deletes it).
- [ ] Upload a `.gif` or `.svg` (renamed to `.jpg` too): refused.
- [ ] Reorder two images; delete one: it disappears and is removed from Cloudinary (unless the live site still uses it, in which case it is kept until the next publish).
- [ ] Publish; open the public page; images load (check the Network tab shows `res.cloudinary.com/.../f_auto,q_auto,c_limit,w_...`). If those requests fail but the original loads, the account restricts transformations: see Known limits in [production-readiness.md](./production-readiness.md#3-cloudinary-readiness).
- [ ] The upload limits (60 signatures and 60 registrations per person per ten minutes) are covered by automated tests: do not try to reach them in production.
- [ ] After the test, list the `bookmybox/production/` and `bookmybox/websites/` folders in Cloudinary and delete any leftover test assets.
- [ ] Orphan check (do monthly at first): compare the public ids in the Cloudinary folder with `db.website_media.distinct("cloudinaryPublicId")`; delete assets that no record references and are more than a day old.

## 6. Vercel configuration: manual checks

`vercel.json` was reviewed and needs no change. These live in the dashboard (Requires manual verification):

- [ ] **Duplicate project.** The performance audit found a second Vercel project, `bookmyboxcricket-cej3`, that also builds this repository. If it still exists, decide whether to remove it (A7): it consumes build minutes and could confuse alerts.
- [ ] Production branch is `main`; the project's Root Directory is `.`; Framework Preset is **Services**; no build overrides (see [DEPLOYMENT.md](../DEPLOYMENT.md)).
- [ ] **Plan and terms.** Note which Vercel plan the project is on. Vercel's free ("Hobby") plan is intended for personal, non-commercial use *(check the current terms)*; a product with paying customers normally needs a paid plan. Per the project's standing decision, **do not buy or change a plan without approval**: this item is to decide, not to act.
- [ ] Node.js version is `22.x` (the apps pin it).
- [ ] The function region is Mumbai (`bom1`, set in `vercel.json`), near the Atlas cluster (AWS Mumbai per the audit).
- [ ] Deployment Protection: only `bookmyboxcricket.vercel.app` is public; previews and per-deployment URLs require a Vercel login. That is intended.
- [ ] Notifications for failed deployments are on (A4).
- [ ] The environment variables match section 3.

## 7. Deploy (after approval A6)

1. All of section 2 and 4 done; approvals recorded. **The [release gate](../DEPLOYMENT.md#website-builder-release-gate--pr-37) has passed**: `db:check-indexes --require-complete` printed `Release gate met` with exit code 0. If not, stop here.
2. Merge the `develop` → `main` release pull request through the normal process (approval G3). Vercel builds and deploys `main`: the merge is the deployment.
3. Watch the build. It type-checks the API and builds the web app; either failing stops the release.
4. When it is ready, run section 8 immediately.

## 8. Post-deployment verification

Do it on `https://bookmyboxcricket.vercel.app` with test accounts and two **test** businesses (call them A and B). Tick each row; any "No" means stop and consider rolling back.

### 8.1 Infrastructure

| # | Check | Expected |
|---|---|---|
| I1 | Open `/api/v1/health/live` | `200`, `"status":"ok"`. |
| I2 | Open `/api/v1/health/ready` | `200`, `"status":"ok"`, `"database":"connected"`. (`503` means the database is unreachable: check Atlas Network Access and the variable.) |
| I3 | Open `/api/v1/health` | `200`, `"status":"ok"`, `"database":"connected"`, `"environment":"production"`. |
| I4 | Open `/api/v1/public/site` | `404` (hostname websites are off). |
| I5 | Open `/api/v1/does-not-exist` | `404` JSON `NOT_FOUND`, not the web page. |
| I6 | Run `db:check-indexes` (2.6) | All present, 0 conflicts. |
| I7 | Response headers on `/` (browser dev tools or `curl -I`) | `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`; and if A3 was approved, `Content-Security-Policy-Report-Only`. |
| I8 | `/robots.txt` | The plain-text file, not the app. *(Static files should win over the SPA rewrite: confirm.)* |
| I9 | Each response has `X-Request-Id` | Yes; two requests have different ids. |
| I10 | Vercel → Logs: look for errors in the last 10 minutes | None, other than expected 401s. Log lines are one JSON object each. |
| I11 | Monitoring (after A4): trip a test alert | The alert arrives within the expected time. |
| I12 | Error reporting (after A4): cause a test error | It appears in the error tracker. |
| I13 | Cloudinary (after A2): section 5 | All ticked. |
| I14 | Backups: Atlas shows a completed snapshot (Atlas) | Yes. |
| I15 | Open the app on a phone; install prompt / service worker | The admin app works; a business website (`/sites/<slug>`) installs **no** service worker (dev tools → Application: none). |

### 8.2 Authentication and access

| # | Check | Expected |
|---|---|---|
| A1 | Super Admin signs in | Lands on `/platform`. Cookie `__Host-byb_session` is `HttpOnly`, `Secure`, `SameSite=Strict`. |
| A2 | Business Admin (A) signs in | Lands on the business dashboard with only business A's name. |
| A3 | A user in several businesses | Must choose one; never auto-picked. |
| A4 | Staff user opens `/business/website` and `/payments` | Redirected away; the API answers `403` if called directly. |
| A5 | Facility Manager opens the Website page | Redirected; `403` from the API. |
| A6 | Business Admin opens `/platform` | Redirected; the platform API answers `403`. |
| A7 | Wrong password five times in a row | Sixth attempt answers `429` with a wait time. |
| A8 | CSRF: send a state-changing request without the `X-CSRF-Token` header (for example a `POST` copied from the browser with the header removed) | `403`; with the header it succeeds. |
| A9 | Sign out | Cookie cleared; `/api/v1/auth/me` answers `401`; Back does not reveal data. |
| A10 | Session length | Without "Remember me" the session ends within 12 hours or when the browser closes. |
| A11 | Tenant isolation: signed in as a user of A, request a booking or customer id that belongs to B (`/api/v1/bookings/<B's id>`) | `404`. Business A's lists never show B's rows. |

### 8.3 Business operations (in test business A)

| # | Check | Expected |
|---|---|---|
| B1 | Create, edit and deactivate a facility | Works; an inactive facility cannot be chosen for a new booking. |
| B2 | Create a customer with a mobile number; create another with the same number | Second refused ("already exists"). |
| B3 | Create a booking; create another that overlaps in time on the same facility | Second refused with `BOOKING_CONFLICT` (409). Back-to-back is allowed. |
| B4 | Record an advance and a balance payment | Booking shows Paid; amounts are exact rupees and paise. |
| B5 | Try an overpayment | Refused. |
| B6 | Refund part of a payment; void a payment (as Owner/Admin/Facility Manager) | Allowed; Staff cannot (`403`). Totals update; voided payments are excluded from totals. |
| B7 | Cancel a booking | Reason recorded; no new payments; "Net retained" shown. |
| B8 | Reports: collections, bookings, dues, customers | Numbers agree with the payments you recorded. |
| B9 | Export a report as CSV; open in Excel | Downloads; a customer named `=1+1` appears as text, not a formula. |
| B10 | Import a small booking file (Owner/Admin) | Preview, then import; failed rows downloadable. |

### 8.4 Website builder (test business A)

| # | Check | Expected |
|---|---|---|
| W1 | Owner opens **Website** | A draft is created (status Draft); address comes from the business name. |
| W2 | Edit tagline, About, contact details; leave and return | Unsaved-changes prompt appears; after saving, values persist. |
| W3 | Preview, desktop and mobile | Shows the saved draft; a banner says it is not published. |
| W4 | Publish with About or contact empty | Refused with a list of what is missing. |
| W5 | Fill them and publish | Status Published; `/sites/<slug>` shows the site in a private window and on a phone. |
| W6 | Edit the draft after publishing | The public site does not change until republished. |
| W7 | Switch theme (Modern, Premium, Classic); publish | Each renders; navigation works on mobile. |
| W8 | Gallery: upload, caption, reorder, delete (section 5) | As described there. |
| W9 | Public page source (dev tools → Elements, after load) | Title, description, `og:` tags, `<link rel="canonical">` and a JSON-LD block carry the business's own details. |
| W10 | Unpublish | `/sites/<slug>` shows "This website is not available". |
| W11 | Contact links | `tel:`, WhatsApp, `mailto:` and the map open the right things; the booking button appears only when a link is set. |
| W12 | Platform admin → **Websites** | Lists A and B; search and status filter work. |
| W13 | Suspend A's website with a reason | Public page unavailable; the business sees "suspended" and cannot publish. |
| W14 | Restore | Returns to its earlier status; the same published version is served. |
| W15 | Assign a hostname | Refused with "Website hostnames are not set up on this server yet." (the feature is off). |
| W16 | Ownership transfer, **test business only** | Needs a reason and a ticked confirmation; the new owner has owner rights; the previous owner sees "No business access"; the history page lists it. |
| W17 | Platform **Website activity** | Lists publish, suspend, restore and transfer events with who and why, and no IP addresses. |
| W18 | Network tab on a public page | JavaScript about 100 KB compressed; no calls to `/auth/`; no service worker. |
| W19 | `/sites/does-not-exist` | The same "not available" page, with a matching tab title. |

## 9. Rollback

1. In Vercel → Deployments, promote or redeploy the last good production deployment *(check the exact control for your plan)*. This changes only the code.
2. The database needs no rollback (section 4.5). **Keep** the new indexes, collections and fields; do not drop indexes or delete website or image records.
3. If data was damaged: do **not** restore over production. Restore into a new database (4.3), compare, and then copy back what is needed or switch `MONGODB_URI` to it.
4. Record what happened, and what check would have caught it.

## 10. What still blocks a launch

| Item | Status |
|---|---|
| A1 indexes run and verified ([release gate](../DEPLOYMENT.md#website-builder-release-gate--pr-37)) | Requires your approval; not done. **Blocks the deploy.** |
| Atlas tier, snapshots and retention known; a restore rehearsed | Requires manual verification; not done. |
| Cloudinary credentials and the section 5 test | Requires production configuration; not done. |
| Uptime monitoring, error tracking, alert routing | Not implemented (recommendations in [monitoring-and-alerting.md](./monitoring-and-alerting.md)). |
| CSP in report-only mode, observed for a period, then enforced | Requires production configuration (A3); [security-headers-and-csp.md](./security-headers-and-csp.md). |
| Section 8 walked through on production | Requires manual verification. |
| Duplicate Vercel project | Requires manual verification. |
| Vercel plan suitable for commercial use | Requires manual verification; a decision for you (cost). |
| Social-media link previews for business websites | Not implemented; limited (see [production-readiness.md](./production-readiness.md#8-website-readiness)). |
| Email delivery for password links | Not implemented (an administrator passes links on). |
