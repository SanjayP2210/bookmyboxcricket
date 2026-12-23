# Deploying BookMyBoxCricket to Vercel

One Vercel project deploys both apps as [services](https://vercel.com/docs/services). The root [`vercel.json`](./vercel.json) is the only Vercel configuration in the repository. Before a launch, work through [docs/production-readiness.md](./docs/production-readiness.md).

| Service | Root | Framework | Public path | What it serves |
|---|---|---|---|---|
| `api` | `apps/api` | Express | `/api/v1/*` | `src/index.ts` as one Vercel Function |
| `web` | `apps/web` | Vite | every other path | Static SPA from `apps/web/dist`, with route fallback to `index.html` |

- **One domain.** The web app calls the API same-origin at `/api/v1`. No API URL and no CORS setup are needed.
- **Paths are not rewritten.** `/api/v1/health` reaches Express as `/api/v1/health`, where the v1 router is mounted.
- **No bindings.** No service calls another server-side.
- **Builds.** Each service installs at the repo root (`npm ci`, npm workspaces) and builds `packages/shared` first. Node.js is pinned to `22.x` by `engines` in each app's `package.json`.
- **API build.** The `api` build command only type-checks `apps/api`; it must **not** run `tsc` to emit `apps/api/dist`. Vercel bundles `src/index.ts` itself as ESM (from `"type": "module"`). If a build leaves `dist/`, `build/` or `output/` in `apps/api`, Vercel deploys that folder instead, without its `package.json`. The function then crashes with `Cannot use import statement outside a module`.
- **Web routing and headers** (SPA fallback, asset caching, security headers) are set on the `web` service. Once a request is routed into a service, Vercel does not fall back to the other one.

## Project settings

The Vercel project `bookmyboxcricket` (GitHub `SanjayP2210/bookmyboxcricket`, production branch `main`) is the target. The project was renamed from BookYourBox to BookMyBoxCricket; the GitHub repository, Vercel project and production domain now use the new name. Check these settings in the dashboard before the first deployment:

- **Root Directory:** `.` (the repository root, where `vercel.json` is).
- **Framework Preset:** **Services**. Each service sets its own framework in `vercel.json`. A project-wide preset such as Vite builds the repo root as one app and fails with `No Output Directory named "dist" found`.
- **Build, Output and Install overrides:** leave them empty. Each service sets its own in `vercel.json`.
- **Node.js Version:** the project shows `26.x`. The apps pin `22.x` in `engines`. Set the dashboard to `22.x` so the two agree.

### Environment variables

Project variables are available to both services' builds. The web bundle only ever receives `VITE_`-prefixed variables, so the API's secrets never reach the browser.

Set these for Production, and for Preview if preview deployments should work:

| Name | Value |
|---|---|
| `MONGODB_URI` | The Atlas connection string. Required for sign-in and every data feature. |
| `PUBLIC_SITE_ROOT_DOMAIN` | **Leave unset** on the current `bookmyboxcricket.vercel.app` deployment: business websites are then served at `/sites/<slug>`. Set it only after a custom domain is owned and configured (e.g. `bookmybox.in` for `boundarybox.bookmybox.in`). It is read by both the web build and the API, so redeploy after changing it. `vercel.app` and names under it are refused. See [docs/custom-domains.md](./docs/custom-domains.md). |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Optional: business website image uploads. Set **all three or none** (the API refuses to start with only some). Without them uploads are disabled and the Website page says so. The secret stays on the server. See [docs/production-readiness.md](./docs/production-readiness.md#3-cloudinary-readiness) and [docs/cloudinary-media.md](./docs/cloudinary-media.md). |
| `ASSET_ENVIRONMENT` | Optional: `local`, `test`, `preview` or `production`, the asset folder tree (`bookmybox/<environment>/<website>/<images\|videos>`). On Vercel it follows `VERCEL_ENV` (production, preview). Outside Vercel a production server must set it. Never from a request. |
| `CLOUDINARY_FOLDER_MODE` | Optional: `dynamic` (default) or `fixed`, to match the Cloudinary account's folder mode. |
| `ALLOW_MISSING_DATABASE` | Only for a UI preview with no database: `true`. Sign-in is then unavailable (the API answers `503 SERVICE_UNAVAILABLE`). Remove it once `MONGODB_URI` is set. |

Do **not** set these:

- `NODE_ENV`: the API treats any Vercel deployment as production, and setting it would make the build install skip dev dependencies.
- `VITE_API_BASE_URL`: the web build fails on any value other than `/api/v1`.
- `CORS_ORIGINS`: not needed (see below).
- `TRUST_PROXY`: already `true` on Vercel, whose edge is the single proxy in front of the function.
- `BOOTSTRAP_ADMIN_*`: the bootstrap command runs from your machine, never on Vercel.
- `JWT_SECRET`: not used. Sign-in uses server-side sessions, which need no signing secret. The API ignores it, so delete it if an earlier setup added it.

The API refuses to start with a missing or invalid production variable. The function log lists every problem.

## Database setup (once per database)

Production builds no MongoDB indexes automatically, and there is no default account. After creating the Atlas database (and allowing the machine you run this from in Atlas **Network Access**), run these from a trusted machine with a checkout of this repository. Build the shared package first (`npm run build -w @bookmyboxcricket/shared`).

**1. Give the shell the connection string without showing it or saving it.** Do not type `$env:MONGODB_URI = "…"` as a command: PowerShell keeps typed commands in a history file, password included. Use a hidden prompt, for this window only:

```powershell
$secure = Read-Host -Prompt 'MongoDB connection string (hidden)' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $env:MONGODB_URI = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr); $secure.Dispose() }

# Check its shape without printing it (no username or password is shown):
$u = [Uri]$env:MONGODB_URI
[pscustomobject]@{ Scheme = $u.Scheme; Host = $u.Host; Database = $u.AbsolutePath.Trim('/'); HasCredentials = [bool]$u.UserInfo } | Format-List
```

The string **must name the database** (`…mongodb.net/<database>`). If it does not, the commands below refuse. Always set it explicitly: if the variable is unset, the commands fall back to the root `.env` file, which may point somewhere else.

**2. Look first (read-only), then create:**

```powershell
npm run db:check-indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database>   # read-only: what exists, what is missing, what is in the way
npm run db:indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database>         # creates only the missing indexes, one at a time
Remove-Item Env:MONGODB_URI
```

- **`--expect <host>/<database>`** is **required**. Copy the host and the database name from Atlas (for example `cluster0.abc12.mongodb.net/mydatabase`; never a connection string, and never credentials). The command resolves the host and database from `MONGODB_URI`, and **stops before connecting** unless they match exactly (the host's letter case is ignored, the database name's is not). A missing, empty, malformed or repeated `--expect` also stops it, before connecting: it can never be skipped. Both forms work: `--expect value` and `--expect=value`.
- **`Target:`** is printed first, as `Target: <host>/<database>`. The database is the one the connection will really use: it is passed to the driver by name and checked after connecting, so the driver's silent default (`test`) can never be used. A string with no database name, an unreadable string, or a malformed multi-host string is **refused**. A well-formed multi-host string (`mongodb://h1:27017,h2:27017/<database>`) shows every host. Credentials are never printed, and error messages never repeat any part of the string.
- **`db:check-indexes`** changes nothing: it connects without letting Mongoose build an index or a collection. It reports each declared index as PRESENT, MISSING, CONFLICT or BUILDING (a build the server is still running, which a plain listing cannot tell from a finished index), and counts data that would stop a missing unique index from being built. It exits 1 on a conflict, duplicate data or a running build; a MISSING index alone still exits 0, because it can be created. Add **`--require-complete`** to use it as a release gate: it then exits 0 only when every declared index is PRESENT, and prints `Release gate met: all <n> declared indexes are present.` (or `Release gate NOT met: …`). The flag changes only the verdict; the command still reads only.
- **`db:indexes`** prints the same report, **refuses to create anything** if an index conflicts or duplicate data would block a unique index, and otherwise creates exactly the missing indexes **one at a time**, printing `Creating <collection>.<index> ...` and then `Created <collection>.<index>` (or `FAILED …` / `TIMED OUT …`), and ends with a summary: `<n> already present, <n> created now, <n> missing`. If one build fails it **stops there**, keeps what it already built (there is no rollback and nothing is ever dropped), and lists what was created, what failed and what was not attempted. Fix the cause, run `db:check-indexes`, and run it again: it creates only what is still missing. **Build timeout:** `db:indexes` waits at most `--timeout-seconds <n>` for each index (default 600, 1 to 86400). When that passes it **stops waiting and stops the run**; it does **not** cancel the build on the server and drops nothing, and the database may still be building the index. It prints `TIMED OUT <collection>.<index> …` and exits 1. Before running again, check whether that build is still running ("Inspecting an index build" in [docs/production-launch-checklist.md](docs/production-launch-checklist.md)); while it is, both commands show it as BUILDING and `db:indexes` refuses. Both commands refuse without `--confirm` and refuse inside Vercel. (Pass the flags with the workspace form shown: the root `npm run db:indexes` shortcut chains two npm scripts and does not forward them.)
- **A remote database is never indexed implicitly.** Mongoose builds indexes by itself only on a local database outside production, so starting `npm run dev` or running a script with a remote `MONGODB_URI` in `.env` creates nothing there.

**3. The first Platform Super Admin (once):** `npm run bootstrap:super-admin`. It prints `Target database: <host>/<database>` (the database it will really use; it refuses a string that names none) and asks for confirmation, then asks for the name, email and password. It refuses if a Super Admin already exists. It **never creates indexes**: it first checks, read-only, that the `users` collection has its unique indexes (email, and the single bootstrap admin) and refuses, naming the command above, if it does not. So on a new database run `db:indexes` first. Everyone else is then created from **User Management** in the app.

Run `db:check-indexes` and then `db:indexes` again whenever a release adds indexes. The booking import release adds the `booking_import_batches` and `booking_import_rows` collections and an import index on `bookings` (see [docs/booking-import.md](./docs/booking-import.md)). The payments and dashboard release adds listing indexes on `payments` and `bookings` (see [docs/payments-dashboard.md](./docs/payments-dashboard.md)).

**The website builder release (PR #37) has a mandatory release gate:** its indexes must be created and verified in production **before** it is deployed. Follow [Website Builder Release Gate – PR #37](#website-builder-release-gate--pr-37) below.

**The customer reviews release has one too:** one more index, created and verified **before** the code is deployed. The code declares **49** indexes in total (PR #37's 48 plus that one). Follow [Customer Reviews Release Gate](#customer-reviews-release-gate) below; creating the index and deploying the code are two separate approvals.


### Payments "largest first" index

Sorting the payments list by amount reads the index `{ tenantId: 1, amountPaise: -1, receivedAt: -1, _id: -1 }` (name `tenantId_1_amountPaise_-1_receivedAt_-1__id_-1`). It replaces the older `{ tenantId, amountPaise, receivedAt }` index, which is a prefix of it. A dedicated script rolls it out without running the full `db:indexes`:

1. Check what exists (read-only, in mongosh): `db.payments.getIndexes().map(i => i.name)`.
2. If the index is missing, run it off-peak from a trusted machine, with `MONGODB_URI` pointing at production:
   ```powershell
   npm run db:index:payments -w @bookmyboxcricket/api -- --confirm
   ```
3. It refuses without `--confirm`, inside a Vercel deployment, or with no `MONGODB_URI`. It prints the target host and database (never the credentials), skips if the index exists, creates only this index, and never drops or changes another.
4. Verify: `db.payments.find({tenantId: <id>}).sort({amountPaise:-1, receivedAt:-1, _id:-1}).limit(20).explain("executionStats")` shows an `IXSCAN` on that index and no `SORT` stage.
5. Optional, later and only after confirming it is unused: drop the old prefix index `tenantId_1_amountPaise_-1_receivedAt_-1` by hand. The script never does this. Check usage first with `db.payments.aggregate([{ $indexStats: {} }])`.

If every Super Admin is ever locked out (for example, all disabled), recovery is a manual database operation: there is deliberately no HTTP route that can create or restore a Super Admin.

## Website Builder Release Gate – PR #37

> **PR #37 must not be deployed until its required MongoDB indexes are verified in production.**

PR #37 (public website builder, template gallery and contact actions) is merged into `develop`. Production is the Vercel project's `main` branch, which Vercel builds and deploys by itself on every merge. **Merging the `develop` → `main` release pull request is therefore the deployment.** Pass this gate completely before that merge. PR #38 (Website Builder access control) ships in the same release and adds no index.

### Why the indexes are a prerequisite

The Website Builder's duplicate protection is its unique indexes, and production never builds indexes by itself:

| Write | What the code does | Without the unique index |
|---|---|---|
| First visit to the Website page (`getOrCreateWebsite`) | Inserts a draft and relies on the `tenantId` index to make concurrent first requests lose and re-read the winner. | Two or more websites for one business. |
| Website address change | Checks that the slug is free, then writes. | Two businesses can take one address at the same moment. |
| Platform hostname change | Checks that the hostname is free, then writes. | Two websites with one hostname. |
| Image registration | Inserts and relies on the `cloudinaryPublicId` index to reject a second registration. | One image registered twice. |

Creating the indexes **before** the deploy matters for a second reason: the two collections are then empty and cannot hold duplicates. Once duplicates exist, `db:indexes` refuses to build the index, and the data has to be cleaned by hand first.

**Fail-closed backstop (in the code).** If the release is ever deployed without them, each of the four writes above answers `503 SERVICE_UNAVAILABLE` ("The Website Builder is not available yet…") and writes nothing, while any unique website index is missing or differs from its declaration. It logs the event `website.unique_indexes_missing`. Reads and existing websites are not affected. This is in `apps/api/src/modules/websites/website-index-guard.ts`. It prevents duplicates; it does **not** replace this gate, because until the indexes exist no business can use the Website Builder.

### Required indexes

The code declares **49** indexes on 17 collections (`apps/api/src/config/indexes.ts`). **41** were already declared on `main`. PR #37 added these **7** (bringing the total to 48), and the customer reviews release added one more, `website_reviews` (see the [Customer Reviews Release Gate](#customer-reviews-release-gate)). The numbers in steps 4 to 9 below are for a database that has **none** of the 8 yet, so `--require-complete` ends at **49**. A production database that already holds PR #37's 7 indexes (48 present) is missing only the reviews index: use the Customer Reviews Release Gate for it. PR #37's 7:

| Collection | Index name | Key | Options | Protects |
|---|---|---|---|---|
| `business_websites` | `tenantId_1` | `{ tenantId: 1 }` | **unique** | One website per business. |
| `business_websites` | `slug_1` | `{ slug: 1 }` | **unique** | One website per address. |
| `business_websites` | `hostname_1` | `{ hostname: 1 }` | **unique**, partial `{ hostname: { $type: "string" } }` | One website per hostname; websites without one never collide. |
| `business_websites` | `status_1_updatedAt_-1` | `{ status: 1, updatedAt: -1 }` | | Platform website list. |
| `website_media` | `cloudinaryPublicId_1` | `{ cloudinaryPublicId: 1 }` | **unique** | One record per uploaded image. |
| `website_media` | `tenantId_1_businessWebsiteId_1_type_1_displayOrder_1` | `{ tenantId: 1, businessWebsiteId: 1, type: 1, displayOrder: 1 }` | | Gallery listing. |
| `audit_logs` | `action_1_createdAt_-1` | `{ action: 1, createdAt: -1 }` | | Platform website history. |

`business_websites` and `website_media` are new collections. `audit_logs` already exists; its new index is not unique. This list and the counts are checked against the code by `apps/api/src/config/website-release-gate.test.ts`, which runs in CI; the reviews index is listed there separately (`AFTER_PR37`), and the test checks that it is still declared. If a later change adds an index, that test fails until this section is updated.

### Known risk: Preview deployments and the production database

The environment variables above may be set for **Preview** as well as Production. If the Preview `MONGODB_URI` points at the **production** database, every preview deployment of `develop` (which already contains PR #37) runs the Website Builder against production **before** this gate has passed and **without** its indexes. Previews built before this change have no fail-closed backstop either. *This has not been checked: Vercel settings cannot be seen from the repository.* Before step 3, look in Vercel → Settings → Environment Variables (read only; change nothing without approval):

- **Preview `MONGODB_URI` absent, or a different database:** no action.
- **Preview uses the production database:** treat any website data already there as unexpected. Step 5 checks for it. Then decide separately, with approval, whether previews should keep that access.

### Approval checkpoints

Nothing in this gate has been run against production. Each checkpoint needs your explicit approval, recorded with who approved it and when.

| # | Approve | Changes production? |
|---|---|---|
| G1 | Connecting to the production database to run the **read-only** check (steps 2 to 5) | No. It reads index lists and counts duplicates. |
| G2 | **Creating** the missing indexes (step 7) | Yes, additive only: creates indexes, never drops or changes one. |
| G3 | **Deploying**: merging the `develop` → `main` release PR (step 10) | Yes: releases the code. |

### Deployment sequence

Run steps 2 to 9 in **one** PowerShell window, from a trusted machine with a checkout of the release commit (`develop` at the commit that will be merged). The checked `db:check-indexes` and `db:indexes` commands only exist from this release on. First run `npm ci` and `npm run build -w @bookmyboxcricket/shared`.

**1. Verify that a backup is available.** In Atlas, open the cluster, then **Backup**. There must be a snapshot with status *Completed* from the last 24 hours, or take an on-demand snapshot now. Shared tiers (M0/M2/M5) have limited or no snapshots. On those, make the independent export in [production-launch-checklist.md §4.1](./docs/production-launch-checklist.md#41-production-backup-checklist-before-the-release) instead. Write down the snapshot or export time. *Stop if no usable backup exists.*

**2. Verify the production cluster and database name.** In Atlas, note the cluster host (for example `cluster0.abc12.mongodb.net`). In Vercel, find the database name in the path of the Production `MONGODB_URI` (open it in Settings; never paste it anywhere). Then give this window the connection string through a hidden prompt. Never type `$env:MONGODB_URI = "…"`, because PowerShell saves typed commands, password included, in its history file:

```powershell
$secure = Read-Host -Prompt 'MongoDB connection string (hidden)' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $env:MONGODB_URI = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr); $secure.Dispose() }

# Check its shape without printing it (no username or password is shown):
$u = [Uri]$env:MONGODB_URI
[pscustomobject]@{ Scheme = $u.Scheme; Host = $u.Host; Database = $u.AbsolutePath.Trim('/'); HasCredentials = [bool]$u.UserInfo } | Format-List
```

`Host` and `Database` must be the ones you noted. *Stop if they differ, or if `Database` is empty.* Use them as `<host>/<database>` below.

**3. Run the read-only check (approval G1).**

```powershell
npm run db:check-indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database>
$LASTEXITCODE
```

The first two lines must be:

```
[db] Target: <host>/<database> (read-only check)
[db] The target matches --expect.
```

A `Refused:` line means nothing was read. Fix the cause it names. Never remove `--expect` to get past it.

**4. Review every line of the report.** Each index is `PRESENT`, `MISSING`, `CONFLICT` or `BUILDING`. The last line is `[db] <n> present, <m> missing, <c> in conflict, <d> blocked by duplicate data.` For a production database that is up to date with `main` (and has neither PR #37's indexes nor the reviews index), expect:

```
[db] 41 present, 8 missing, 0 in conflict, 0 blocked by duplicate data.
```

and exit code `0`. *Stop if* any line is `CONFLICT` or `BUILDING`, if any line mentions duplicate data, if a `WARNING` says build status is unknown (then check Atlas **Real Time → Operations** first; see [checklist §2.8](./docs/production-launch-checklist.md#28-inspecting-an-index-build)), or if the exit code is not `0`.

**5. Confirm that the missing indexes are exactly the expected ones.** Every `MISSING` line must name one of the 8 expected indexes (the 7 in the table above, and `website_reviews.tenantId_1_businessWebsiteId_1_status_1_createdAt_-1__id_-1_rating_1`), and nothing else:

- **Another index is MISSING** (one an earlier release declared): *stop and investigate.* An earlier release's `db:indexes` was skipped or failed. Find out which and why before going on; `db:indexes` would create it too.
- **Some of the 8 already show PRESENT**: possible if a process once built indexes on connect (see [checklist §2.2](./docs/production-launch-checklist.md#22-what-could-go-wrong-and-what-was-checked)), and the normal case for a database that finished PR #37's gate earlier (only the reviews index is then missing; use the [Customer Reviews Release Gate](#customer-reviews-release-gate)). The tool has already compared their options; PRESENT means identical. Note it, and expect fewer than 8 to be created.
- **`business_websites` or `website_media` already hold documents**: *stop and investigate.* PR #37 code has then already written to this database, for example through a preview deployment that uses the production `MONGODB_URI`. Check read-only in `mongosh`: `db.business_websites.estimatedDocumentCount()` and `db.website_media.estimatedDocumentCount()` must both be `0`, or the collections must not exist.

Save the full output of steps 3 to 5 (it contains no credentials).

**6. Obtain explicit approval for index creation (G2).** Show the approver the saved report, the `Target:` line and the backup time from step 1.

**7. Create the missing indexes.** Run this off-peak:

```powershell
npm run db:indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database> --timeout-seconds 600
$LASTEXITCODE
```

Expected: the same `Target:` lines, the report, then `[db] Creating 8 missing index(es) one at a time; 41 already present.` For each index there is a `[db] Creating <collection>.<index> ...` line and then a `[db] Created <collection>.<index>` line, ending with:

```
[db] Summary: 41 already present, 8 created now, 0 missing.
[db] Indexes are in place.
```

and exit code `0`. It never drops or changes an index, and it creates **nothing** if any index conflicts, any build is running or duplicate data blocks a unique index. *Stop if* you see `Refused:`, `FAILED` or `TIMED OUT`, or a non-zero exit code. Then follow [checklist §2.5](./docs/production-launch-checklist.md#25-create-the-missing-indexes-needs-your-approval-a1) and [§2.8](./docs/production-launch-checklist.md#28-inspecting-an-index-build) before running anything again. A re-run creates only what is still missing.

**8. Run the check again, as the release gate.**

```powershell
npm run db:check-indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database> --require-complete
$LASTEXITCODE
```

`--require-complete` makes the exit code the gate: `0` only when **every** declared index is PRESENT. A missing, building or conflicting index exits `1`.

**9. Confirm zero missing and zero conflicts.** The output must end with:

```
[db] 49 present, 0 missing, 0 in conflict, 0 blocked by duplicate data.
[db] Release gate met: all 49 declared indexes are present.
```

and `$LASTEXITCODE` must be `0`. Any other result, including `Release gate NOT met`, means **do not deploy**. Then clear the variable and close the window:

```powershell
Remove-Item Env:MONGODB_URI
```

**10. Only then approve the deployment (G3).** Merge the `develop` → `main` release PR. Vercel deploys `main`. Afterwards, run the [post-deployment checks](./docs/production-launch-checklist.md#8-post-deployment-verification): I1 to I6 and W1 (opening **Website** creates a draft and does not answer 503).

### Stop conditions

Do not go on to the next step, and never deploy, while any of these is true:

- No usable backup (step 1), or the backup time is unknown.
- The `Target:` line is not the intended production host and database, or any command prints `Refused:`.
- Any `CONFLICT`, `BUILDING`, duplicate data, or build-status `WARNING` that has not been resolved.
- A `MISSING` index that is not one of the 8 expected in step 5, or website data already present before the release (step 5).
- It is unknown whether the Vercel Preview `MONGODB_URI` points at the production database (see "Known risk" above).
- `db:indexes` reports `FAILED` or `TIMED OUT`, or any step exits non-zero.
- The step 8 check does not print `Release gate met` with exit code `0`.
- Any approval (G1, G2, G3) has not been given.

**Do not deploy while a required unique index is missing or still building.** The backstop would refuse website writes, and the Website Builder would not work for anyone.

### Why this gate is manual (CI/CD)

GitHub Actions (`.github/workflows/ci.yml`) runs typecheck, tests and build on every pull request and push to `develop` and `main`. It has no secrets and uses a throwaway in-memory MongoDB, and it must stay that way:

- A CI job that checked production would need a production connection string stored as a GitHub secret. It would also need Atlas Network Access opened to GitHub's runner address ranges, which is effectively the whole internet.
- Vercel deploys `main` through its own Git integration, not through GitHub Actions, so a failing CI job does not stop a Vercel deployment.

So CI verifies only the code side, and says so: PR #37's 7 indexes (and the reviews index) are declared with the right options, `INDEXED_MODELS` includes the new models, the tooling refuses conflicts and duplicates, the backstop works, and this section names the right indexes and commands. **CI does not verify production.** A protected deployment step (a manually triggered GitHub workflow in an Environment with required reviewers and a read-only database user, or Vercel deployment checks) is possible later. It would need Atlas, GitHub and Vercel changes, and so a separate decision. Until then this manual gate is mandatory.

### Rollback

If PR #37 causes a production problem:

1. **Revert the application only.** In Vercel → Deployments, promote the last good production deployment (instant rollback). Or open a pull request that reverts the release merge on `main`.
2. **Keep** the new indexes, the `business_websites` and `website_media` collections and every new field. Do **not** drop indexes, delete website or image records, or restore a backup over production. Nothing in this repository does any of these automatically.
3. If data was damaged, restore into a **separate** database and compare first ([checklist §4.3](./docs/production-launch-checklist.md#43-restore-rehearsal-against-a-separate-database-never-production)).
4. To deploy forward again, nothing needs to happen to the database. Run the step 8 check once more, then merge.

**Why keeping the indexes is safe for the older version.** The previous release (`main`) has no website models, so it never reads or writes `business_websites` or `website_media`, and their unique indexes cannot reject anything it does. The only index on an existing collection, `audit_logs.action_1_createdAt_-1`, is not unique: it cannot reject a write, and it costs a little extra work per audit insert. Dropping the indexes would gain nothing, and it would remove the duplicate protection for the next forward deploy.

**Compatibility concerns (checked by reading the previous code, not by running it against a copy of production):**

- **No unsafe change was found.** The release changes no existing field, removes nothing and changes no existing index.
- New optional `Business` fields from PR #38 (`websiteAccessEnabled`, `websiteAccessUpdatedAt`, `websiteAccessUpdatedBy`) are ignored by the old code. It never replaces whole documents (no `replaceOne`), so it keeps them.
- Audit entries with the new website actions (and the new `website` / `website_media` target types) are read by the old code without validation. The old platform "recent activity" list shows them without a label. This is cosmetic.
- During a rollback, published business websites (`/sites/<slug>`) are unavailable, because the old app has no such page, and shared links show its 404 page. They come back unchanged on the next forward deploy. Uploaded images stay in Cloudinary.
- Ownership transfers made with the new release (PR #37) changed `memberships` documents in the existing format. They stay valid for the old code and are **not** undone by a rollback.
- A future release that renames or removes a field, or changes a unique index, is not covered by this reasoning. It needs its own written plan.
- **The customer reviews release is not covered by the points above.** It changes what is stored in `business_websites`, and the previous release refuses a website that uses reviews. Its rollback has its own tool and procedure, tested against the previous release's real code: [Customer Reviews Release Gate](#customer-reviews-release-gate), "Rolling back this release".

## Customer Reviews Release Gate

> **The customer reviews release must not be deployed until its one MongoDB index has been created and verified in production.** Creating the index and deploying the code are **two separate approvals**, in this order.

The release ([docs/website-reviews.md](./docs/website-reviews.md)) adds one collection, `website_reviews`, with one non-unique index. It migrates and changes no existing document. Production is the Vercel project's `main` branch, which Vercel deploys by itself on every merge, so **merging the `develop` → `main` release pull request is the deployment**. `db:indexes` is a different thing, a database operation that nothing in the deployment runs (production has `autoIndex` off).

| | Index creation | Code deployment |
|---|---|---|
| What it is | `npm run db:indexes`: creates the index (and, with it, the empty `website_reviews` collection) | Merging `develop` → `main`; Vercel builds and releases the application |
| What it changes | One new, non-unique index on a new, empty collection. Nothing is dropped or modified. | The application code and the web app |
| Approval | **R2** | **R3** |
| When | **First**, after the read-only check | **Last**, only once the gate below is met |
| Undo | Not needed: the previous release ignores the collection and the index | Promote the previous deployment (see "Rolling back this release") |

**Why the index comes first.** The code works without it (no rule depends on it), but then every review query reads the whole collection, and an index is built instantly on an empty collection and not once reviews exist. It is also what this repository's gate means: `db:check-indexes --require-complete` exits `1` until **every** index the code declares, now **49**, is present, and a deployment must not go ahead on a failing gate. The index:

| Collection | Index name | Key | Options |
|---|---|---|---|
| `website_reviews` | `tenantId_1_businessWebsiteId_1_status_1_createdAt_-1__id_-1_rating_1` | `{ tenantId: 1, businessWebsiteId: 1, status: 1, createdAt: -1, _id: -1, rating: 1 }` | not unique, not partial |

It is declared in `apps/api/src/modules/website-reviews/website-reviews.model.ts`, counted apart from PR #37's 48 by `apps/api/src/config/website-release-gate.test.ts` (which fails if the index goes missing from the code), and its fit to the queries is checked by `website-reviews.query-plans.test.ts`.

### Approval checkpoints

Nothing in this gate has been run against production.

| # | Approve | Changes production? |
|---|---|---|
| R1 | Connecting to the production database to run the **read-only** checks (steps 2 and 4) | No. It reads index lists and counts. |
| R2 | **Creating** the missing index (step 3) | Yes, additive only. |
| R3 | **Deploying**: merging the `develop` → `main` release PR (step 5) | Yes: releases the code. |

### Sequence

This is for a production database that already holds PR #37's indexes (48 present). A database without them follows the PR #37 sequence above, which then creates all 8 and ends at 49. Use one PowerShell window, from a trusted machine with a checkout of the release commit, after `npm ci` and `npm run build -w @bookmyboxcricket/shared`. Give it the connection string through the hidden prompt in "Database setup", check `Host` and `Database`, and use them as `<host>/<database>`.

**1. Verify Atlas backup and restore readiness.** Atlas → **Backup**: a *Completed* snapshot from the last 24 hours (or take one now; on shared tiers use the independent export in [checklist §4.1](./docs/production-launch-checklist.md#41-production-backup-checklist-before-the-release)), and know how a restore is done ([checklist §4.2 and §4.3](./docs/production-launch-checklist.md#42-backup-verification-checklist)). Write down the backup time. *Stop if there is no usable backup.*

**2. Run the read-only index check (approval R1).**

```powershell
npm run db:check-indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database>
$LASTEXITCODE
```

Expected: the `Target:` and `matches --expect` lines, exactly one `MISSING` line,

```
[db] MISSING  website_reviews.tenantId_1_businessWebsiteId_1_status_1_createdAt_-1__id_-1_rating_1
[db] 48 present, 1 missing, 0 in conflict, 0 blocked by duplicate data.
```

and exit code `0`. *Stop if* any other index is `MISSING`, `CONFLICT` or `BUILDING`, if the `Target:` is not the intended production database, or if the counts differ. In `mongosh`, `db.website_reviews.estimatedDocumentCount()` must be `0` (or the collection must not exist): a review can only be there if this release's code has already run against this database, for example from a preview deployment that uses the production `MONGODB_URI`.

**3. Create the missing index (approval R2).** Off-peak:

```powershell
npm run db:indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database> --timeout-seconds 600
$LASTEXITCODE
```

Expected: `[db] Creating 1 missing index(es) one at a time; 48 already present.`, then `Creating website_reviews.<index> ...` and `Created website_reviews.<index>`, ending

```
[db] Summary: 48 already present, 1 created now, 0 missing.
[db] Indexes are in place.
```

and exit code `0`. It never drops or changes an index. *Stop if* you see `Refused:`, `FAILED` or `TIMED OUT`, or a non-zero exit code, and follow [checklist §2.5](./docs/production-launch-checklist.md#25-create-the-missing-indexes-needs-your-approval-a1) and [§2.8](./docs/production-launch-checklist.md#28-inspecting-an-index-build). Building on an empty collection takes moments.

**4. Verify all 49 indexes (the gate).**

```powershell
npm run db:check-indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database> --require-complete
$LASTEXITCODE
```

The output must end with

```
[db] 49 present, 0 missing, 0 in conflict, 0 blocked by duplicate data.
[db] Release gate met: all 49 declared indexes are present.
```

and `$LASTEXITCODE` must be `0`. Anything else, including `Release gate NOT met`, means **do not deploy**. Then `Remove-Item Env:MONGODB_URI`.

**5. Only then approve the deployment (R3), as a separate decision.** Merge the `develop` → `main` release PR. Vercel deploys `main`. Afterwards run the [post-deployment checks](./docs/production-launch-checklist.md#8-post-deployment-verification), and check that nothing changed for existing websites: **Website → Homepage sections** shows Customer reviews **off**, and every published website looks as before (the section starts off, so no business gains it by itself). Do not submit test reviews on production without approval.

### Stop conditions

- No usable backup, or the backup time is unknown.
- The `Target:` is not the intended production host and database, or any command prints `Refused:`.
- Any other index `MISSING`, or any `CONFLICT`, `BUILDING` or duplicate data.
- `db:indexes` reports `FAILED` or `TIMED OUT`, or any step exits non-zero.
- The step 4 check does not print `Release gate met: all 49` with exit code `0`.
- Approval R1, R2 or R3 has not been given. **Approval of the index is not approval to deploy**, and the reverse.

### Rolling back this release

Roll the application back as usual (promote the last good deployment). **Keep** the index, the `website_reviews` collection and every review. The previous release never reads that collection, and the index cannot reject anything it does.

The one thing a rollback does not handle by itself: **the previous release cannot read a website that uses reviews** (its Website Builder page fails and its public page answers `404`). The application therefore stores review settings only for a business that uses them, so every other website is unaffected, and for the others there is a tool, `npm run db:website-reviews-compat -w @bookmyboxcricket/api`, that you run **before** rolling back: `check`, `export` (a backup file), `downgrade` (dry run, then `--apply`), then the gate `check --require-compatible`; after rolling forward, `restore`. It never runs by itself, never touches the reviews, needs `--confirm` and `--expect <host>/<database>`, and has **not been run against production**: each use needs its own approval. A rollback cannot keep the section visible: the previous release cannot show it, so it is switched off for those websites meanwhile and comes back on `restore`. The whole procedure, what was tested against the previous release's real code (and the results), and its limits are in [docs/website-reviews.md, "Rolling back"](./docs/website-reviews.md#rolling-back). A preview deployment of the previous release that shares the production database has the same issue.

The same is true of **Website videos**: the previous release cannot read a website that uses a video section, and `npm run db:website-videos-compat -w @bookmyboxcricket/api` is the twin tool (same commands, same safeguards: `check`, `export`, `downgrade` dry run then `--apply`, the gate, `restore`; it never runs by itself and never removes video settings without a matching backup). It was verified against the previous release's real application on a disposable database, and has **not been run against production**. See [docs/website-videos.md, "Rolling back"](./docs/website-videos.md#rolling-back). To go back past both features, run both tools.

## CORS: adding trusted origins later

In production the API grants **no** cross-origin access by default. The admin app is same-origin, so it needs none. Same-origin requests, including POST/PUT/DELETE that send an `Origin` header, are never rejected.

When another origin must call the API from a browser (for example a public booking site on its own domain):

1. Add the origin to the `CORS_ORIGINS` environment variable in Vercel. Use the exact form `scheme://host[:port]`, with no path and no trailing slash. Comma-separate several, for example `https://book.example.com,https://www.example.com`.
2. Redeploy. Variable changes only apply to new deployments.

The API refuses to start if any entry is not a valid origin. Credentialed requests (`credentials: true`) are allowed only from listed origins. Native mobile apps don't send browser CORS requests and don't need an entry.

## Local check

- `npm run dev` is the everyday workflow. The Vite dev server proxies `/api` to the API.
- `vercel dev --local` at the repo root runs both services behind the production routing. **On Windows** it needs permission to create symlinks: turn on **Developer Mode** (Settings → System → For developers) or run the terminal as administrator. Otherwise it fails with `EPERM: operation not permitted, symlink`.

## Verify after deploying

The verified public production URL is **https://bookmyboxcricket.vercel.app/** (`<project-host>` below). The other production domain, `bookmyboxcricket-sanjayp2210s-projects.vercel.app`, and the per-deployment URLs are protected by Vercel Authentication: they answer `302` and need a Vercel login.

- `https://<project-host>/api/v1/health` returns `{"success":true,"data":{"status":"degraded","environment":"production","database":"not_configured",...}}` while no database is configured, and `"status":"ok"` with `"database":"connected"` once one is. `"disconnected"` means the API tried and could not reach Atlas: check Network Access and the function log. The first request to a new instance waits for the connection.
- `https://<project-host>/api/v1/unknown` returns the JSON `NOT_FOUND` envelope (status 404), not the SPA.
- `https://<project-host>/api/v1/auth/me` returns `401 UNAUTHORIZED` when signed out (or `503 SERVICE_UNAVAILABLE` while no database is configured).
- Open `/platform` directly while signed out: it redirects to `/login`. Sign in as the Super Admin: you land on `/platform`, and the session cookie (DevTools → Application → Cookies) is `__Host-byb_session`, `HttpOnly`, `Secure`, `SameSite=Strict`. A first successful sign-in also confirms the Argon2 native module loaded in the function; a `500` on sign-in means it did not (check the function log).
- Open every web route directly (not only through in-app navigation): `/login`, `/forgot-password`, `/platform`, `/platform/users`, `/`, `/bookings`, `/schedule`, `/customers`, `/facilities`, `/payments`, `/reports`, `/settings`, plus an unknown path for the 404 page.
- Browser DevTools: the `health` request goes to `/api/v1/health` on the same host with status 200 and no CORS error, and the console is clean. The header badge reads "API online · Database not configured".

## Known limitations

- Without `MONGODB_URI` nobody can sign in, so every page past `/login` is unreachable.
- No email delivery: password setup and reset links are issued by an administrator.
- Vercel Deployment Protection (Vercel Authentication) requires a Vercel login for preview URLs, per-deployment URLs and `bookmyboxcricket-sanjayp2210s-projects.vercel.app`. Only `https://bookmyboxcricket.vercel.app/` is public.
- Business websites are served at `/sites/<slug>` only; hostname-based websites are off (see [docs/custom-domains.md](./docs/custom-domains.md)).
- No monitoring, error tracking or backup procedure is configured yet. See the readiness checklist in [docs/production-readiness.md](./docs/production-readiness.md).
