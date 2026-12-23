# Production readiness and launch preparation

Written at the end of the website-builder work (Stage 10, 2026-12-22) and **updated by the final review the same day**, which also produced three companion documents: [production-launch-checklist.md](./production-launch-checklist.md) (the step-by-step launch and verification procedure, with the database, backup and restore procedures), [monitoring-and-alerting.md](./monitoring-and-alerting.md) and [security-headers-and-csp.md](./security-headers-and-csp.md). It describes what was checked in the code and tests, what still needs configuration, and what is not yet covered.

**What the final review changed:** `db:indexes` is now guarded and a read-only `db:check-indexes` exists; Mongoose no longer builds indexes on a remote database by itself; the two Cloudinary endpoints are rate limited; `/health/live` and `/health/ready` exist; logs are structured and no longer contain query strings; a CSP report collector exists and a report-only policy was verified; public websites no longer download the admin app or install its service worker; Cloudinary images are delivered resized; canonical links, structured data and a `robots.txt` were added.

**Scope of the evidence.** Everything marked "verified" was checked in the code, in automated tests, or in a local browser against a throwaway database. **Nothing here was verified against the real Vercel project, Atlas cluster or Cloudinary account.** Statements about those services are from general knowledge of them and are marked *(check in the dashboard)*.

Current setup: production at `https://bookmyboxcricket.vercel.app`, business websites at `/sites/<slug>`, `PUBLIC_SITE_ROOT_DOMAIN` unset (hostname websites off). No custom domain is planned. See [custom-domains.md](./custom-domains.md).

## 1. Readiness summary

| Area | Status | Notes |
|---|---|---|
| Application code and tests | **READY** | Typecheck, shared, web and API tests and the production build pass. |
| Environment validation | **READY** | The API refuses to start on a bad production configuration. Details in section 2. |
| Authentication, sessions, CSRF | **READY** | Section 4. |
| Tenant isolation and permissions | **READY** | Automated route inventory added (section 4). |
| Business websites (`/sites/<slug>`) | **READY** | Three themes, publish, unpublish, suspend, snapshots tested locally in a browser. Hostname sites are off. |
| Cloudinary image uploads | **NEEDS CONFIGURATION** | Code is ready and tested with mocks. It needs the three variables in Vercel. Never tested against a real account. |
| Database indexes | **NEEDS CONFIGURATION (release gate)** | This release adds 7 indexes that production does not create by itself. **It must not be deployed until they are verified in production:** [Website Builder Release Gate – PR #37](../DEPLOYMENT.md#website-builder-release-gate--pr-37) (needs your approval). The tooling and the fail-closed backstop are **verified locally**. |
| Database backup and restore | **NEEDS MANUAL VERIFICATION** | Procedures, checklists and a restore rehearsal are documented ([launch checklist](./production-launch-checklist.md#4-backup-restore-and-database-safety)). The Atlas tier, snapshots and retention are unverified: they cannot be seen from the repository. |
| Monitoring and alerting | **NEEDS CONFIGURATION** | Health endpoints (`/health/live`, `/health/ready`) and structured logs are implemented and verified locally. No monitor, error tracker or alert is connected. [monitoring-and-alerting.md](./monitoring-and-alerting.md). |
| Security headers (CSP, HSTS) | **NEEDS CONFIGURATION** | HSTS and basic headers are in place. A report-only CSP and a collector are implemented and verified locally (0 violations over 42 screens); the header is not yet in `vercel.json`. [security-headers-and-csp.md](./security-headers-and-csp.md). |
| Real production verification | **NOT TESTED** | Nothing was deployed or tested on the live domain in this stage. |
| Custom domain / hostname websites | **NOT TESTED** | Disabled by design. No domain is owned. |
| Email delivery | **BLOCKED (not built)** | Password links are issued by an administrator. No email service exists. |

## 2. Environment variables

The API validates its environment at startup (`apps/api/src/config/env.ts`) and the function log lists every problem.

### Set in Vercel (Production)

| Name | Required | Value / notes |
|---|---|---|
| `MONGODB_URI` | Yes | Atlas connection string. Without it the API refuses to start in production, unless `ALLOW_MISSING_DATABASE=true`. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | For image uploads | **All three or none.** Half-set values stop the API from starting. With none, uploads are disabled and the Website page says so. The secret is used only on the server. |

### Leave unset in Vercel

| Name | Why |
|---|---|
| `PUBLIC_SITE_ROOT_DOMAIN` | Keeps hostname websites off. `vercel.app` is refused if set. |
| `NODE_ENV` | The API already treats a Vercel deployment as production. Setting it makes the build skip dev dependencies. |
| `TRUST_PROXY` | Already `true` on Vercel (one trusted proxy: the Vercel edge). |
| `CORS_ORIGINS` | The admin app and API share one origin. Production allows no cross-origin callers by default. |
| `VITE_API_BASE_URL` | The web build fails on anything but `/api/v1`. |
| `ALLOW_MISSING_DATABASE` | A preview-only escape hatch. |
| `BOOTSTRAP_ADMIN_*`, `JWT_SECRET` | Not used on Vercel. |

### Verified

- **No secrets in the browser.** The only `VITE_` variables read by the frontend are `VITE_API_BASE_URL` and `VITE_PUBLIC_SITE_ROOT_DOMAIN`. The built frontend (124 files) was searched for the actual values of `MONGODB_URI`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` from the local `.env`, and for those variable names: no matches.
- **Secrets are not committed.** `.env` and `.vercel` are git-ignored, and no `.env`, `.pem` or `.key` file is tracked.
- **Session cookie.** In production it is `__Host-byb_session`: `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, no `Domain`. Sessions are stored server-side with hashed tokens and a TTL index, and are revoked on password change, reset and user disabling.
- **Proxy and client IP.** `trust proxy` is 1 when `TRUST_PROXY` is set. Rate limits and audit logs read the client IP from it.
- **CORS.** `credentials: true` only for listed origins; none in production.
- **Test isolation (fixed this stage).** See section 4, finding S1.

## 3. Cloudinary readiness

**How uploads work (verified in code and tests).**
1. The API signs an upload for the caller's own website folder, `bookmybox/<environment>/<website slug>/images` (images uploaded before this change stay in `bookmybox/websites/<tenantId>`). The signature covers the folder fields, `allowed_formats=jpg,jpeg,png,webp,avif`, a business tag and an incoming size limit; see [cloudinary-media.md](./cloudinary-media.md). Cloudinary rejects any parameter that is not signed, so a client cannot add a `public_id`, change the folder, or overwrite another asset.
2. The browser uploads straight to Cloudinary and sends back only the `public_id`.
3. The API registers the image only if the id starts with the caller's folder, then asks Cloudinary for the asset. Type, format, size and URL come from Cloudinary, never from the client. It rejects non-image types, formats outside the list, files over 10 MB (and deletes them), and in the website folder an asset without the business's signed tag, and any URL not on `https://res.cloudinary.com`.
4. Registered images are tenant-scoped records. Deleting one removes the record and (best effort) the Cloudinary asset. An image used by the live website is archived until a later publish no longer uses it.
5. Public pages accept images only from `res.cloudinary.com`. They request them **resized and compressed** (`f_auto,q_auto,c_limit,w_<width>` for a `srcset` of a few fixed widths from the shared profiles, built in the browser; the stored address is unchanged). If that request fails, for example because the account restricts unsigned transformations, the original is tried, and then a placeholder. Each distinct size of an image counts as one Cloudinary transformation *(check your plan's allowance)*.

**Limits to know about.**
- The 5 MB limit is enforced after upload. Cloudinary's signed uploads cannot cap size by themselves, so an oversized file exists briefly (and is deleted on registration). An upload that is never registered stays in Cloudinary. Cloudinary's own account limit applies *(check in the dashboard)*.
- The sign and register endpoints require `website.manage` (Owner and Admin) and are now **rate limited**: 60 requests per person per ten minutes and 200 per business per hour, each endpoint counted separately (tested). Verification uses Cloudinary's Admin API, which is rate limited *(check your plan)*. The caps bound how many unregistered uploads one business can leave behind.
- Deleting an image's Cloudinary asset is best effort. An orphaned asset is harmless but uses storage.

**Testing without touching production.**
- The API tests mock the Cloudinary client and **never see real credentials** (fixed this stage: previously the test run loaded the local `.env`, and a publish test could send signed requests to the real account).
- For a real integration test, use a **separate Cloudinary account** (or a separate product environment) and put its keys only in a local `.env`. Do not reuse production keys locally: your local `.env` currently has all three variables set, so local development uploads to whatever account they belong to.
- Browser QA in Stage 8 ran with Cloudinary disabled and with image records inserted directly into a local database. Real uploads were never tested.

**Manual setup.** Create the Cloudinary account or environment, copy the cloud name, API key and API secret into Vercel, redeploy, then upload one image as a test business and confirm it appears and can be deleted.

## 4. Security review

Reviewed in code, with tests where noted. "Fixed" means changed in this stage.

| Area | Result |
|---|---|
| Authentication | Argon2id passwords; per-IP and per-email rate limits on login (5 per email, 30 per IP per 15 min), forgot-password and reset; change-password limited per user. Password check runs even for unknown emails. Reset and setup tokens are hashed, single-use and expire. |
| Sessions and CSRF | Server-side sessions; every state-changing request needs the session's CSRF token. Disabled users' sessions are revoked. |
| Authorization | **Automated inventory** (`apps/api/src/routes/route-guards.test.ts`, added this stage) reads the real router and fails if any route is public without being on a short allow-list, a signed-in route has no permission, a business route lacks tenant scoping, a platform route is tenant-scoped, or a data-changing route is reachable without a session. |
| Tenant isolation | Every business module filters on the session's `tenantId` (list filters start from it; load-by-id matches it). A scan of all business modules found one unscoped query, in a read-only reconciliation script (not an API path). Cross-tenant tests exist for bookings, payments, customers, websites, media and ownership transfer. |
| Platform admin | Separate platform permissions; platform roles give no business data access. Ownership transfer needs its own permission, a reason and a confirmation, runs in one transaction, and is audited (rollback tested). |
| Bookings and payments | Business rules enforced server-side, amounts in integer paise, refunds and voids restricted by permission. Covered by earlier phases' tests. |
| Website publishing | Published snapshots are frozen and served without reading the draft; suspended and unpublished sites return the same 404 as unknown ones; publish checks are the same for business and platform. |
| Public API | Rate limited (120 per minute per IP, counted for every request, found or not). `Cache-Control: public, max-age=0, must-revalidate` for slug pages, `private` plus `Vary: Host` for host pages. The response shape is a strict allow-list; no tenant or user ids. |
| Hostnames and request host | Hostname sites need an explicit root domain; the host only selects a published website; a business hostname reaches nothing else. Tested with forged hosts. |
| File uploads | Image uploads: section 3. Booking import: 2 MB and 5,000-row limits, zip-bomb guards on spreadsheets (32 MB per part, 64 MB total), formula-safe CSV output. |
| Output encoding | No `dangerouslySetInnerHTML`, `eval` or `innerHTML` in the frontend. Business-written text is rendered as text. Links must be `https`, colours must match `#rrggbb`, phone numbers a strict pattern. |
| Audit logging | Security-relevant changes are recorded with actor, business, IP and user agent; the platform's website history shows an allow-listed subset only. |
| Error handling | Central handler; unexpected errors return a generic message and are logged on the server. |

### Findings and fixes

| ID | Finding | Severity | Status |
|---|---|---|---|
| S1 | **API tests loaded the real `.env`**, including Cloudinary credentials. A publish test deletes unused images through the Cloudinary client, so a normal test run could send signed requests to the real account (with made-up ids, so no real asset was at risk). | Medium | **Fixed.** The Vitest config now blanks `CLOUDINARY_*` as well as `MONGODB_URI`. A test fails if a real credential ever reaches the suite. |
| S2 | **Hostname lookup was not using its index.** The unique hostname index is partial (`$type: string`), and MongoDB does not use a partial index for a plain equality. Measured locally: one lookup examined 5,000 of 5,000 documents. When hostname sites are enabled, every public page view would scan all published websites. Dormant now (the feature is off). | Low (dormant), would grow with sites | **Fixed.** A shared `hostnameIs()` filter states the type; the lookup now examines 1 key. A test asserts it. |
| S3 | No automated guarantee that new routes are authenticated. | Preventive | **Added** the route inventory test. |
| S4 | **`db:indexes` had no confirmation and printed no target** (known as TD-26), and any process using the shared connection with `NODE_ENV` other than `production` made Mongoose build every declared index on connect. A laptop with an Atlas address in `.env` could therefore create indexes there just by starting the server. | Medium (production changes by accident) | **Fixed, then hardened in a follow-up.** Both commands need `--confirm`, refuse inside Vercel, and resolve and print the host **and the database actually used** (a string with no database name, an unreadable string or a malformed multi-host string is refused; the database is passed to the driver by name and verified). A **mandatory** `--expect <host>/<database>` stops them, before connecting, unless that is the target; a missing, empty, malformed or repeated value is refused. `db:indexes` waits at most `--timeout-seconds` (default 600) per index and, on a timeout, reports it honestly (it did not cancel the build) and stops; `BUILDING` indexes are detected and block creation. `db:indexes` refuses on conflicts or duplicate data, creates one index at a time with progress, reports exactly what was created if a build fails, and never drops an index. Mongoose builds indexes by itself only on a local database. Tested. |
| S4b | **`npm run bootstrap:super-admin` also created every missing index** (it called `ensureIndexes()` before checking whether a Super Admin exists), outside the guarded flow. | Medium (production changes by accident) | **Fixed.** Bootstrap never creates an index and prints the real `Target database: <host>/<database>` (refusing a string with no database). It checks, read-only, that the `users` unique indexes exist and refuses, naming the command to run, if not (on a new database run `db:indexes` first). Tested, including that a successful bootstrap creates no index anywhere. |
| S5 | **Server error logs contained query strings**, which carry search terms such as customer phone numbers and email addresses. | Medium (personal data in logs) | **Fixed.** Only the path and ids are logged, as one JSON line. Tested. |
| S6 | **A strict CSP found `eval` on every public page** (Zod's parser compiler). | Low (a violation, not an exploit) | **Fixed** by turning the compiler off (`z.config({ jitless: true })`); the policy was not loosened. |
| S7 | Image signing and registration had no endpoint-level rate limit. | Low | **Fixed.** 60 per person per ten minutes, 200 per business per hour, separately for each endpoint. Tested. |

### Not fixed, recommended

- **Content-Security-Policy and Permissions-Policy are not yet sent by the web app.** Production already sends HSTS (added by Vercel), `nosniff`, `X-Frame-Options: DENY` and a Referrer-Policy (observed with two read-only requests). A report-only CSP, a Permissions-Policy and the report collector were prepared and tested; adding the header needs a `vercel.json` change and a deploy. See [security-headers-and-csp.md](./security-headers-and-csp.md).
- **Rate limits are stored in MongoDB**, so every public page view costs one extra database write. Acceptable now; revisit at scale (section 6).

## 5. Database readiness

### Indexes

Production runs with Mongoose `autoIndex` **off**, and (since the final review) so does any **remote** database from any machine. Indexes are created only by `npm run db:indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database>`, which creates missing indexes, never drops or replaces one, and refuses to create anything if an index conflicts or duplicate data would block a unique index. `npm run db:check-indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database>` is its read-only counterpart. With `--require-complete` it exits 0 only when every declared index is present.

**This release must not be deployed until its 7 new indexes (unique website `tenantId`, `slug` and `hostname`, unique image id, and three listing indexes) are created and verified in production.** The required index list, exact commands, expected output, approvals, stop conditions and rollback are in one place: [Website Builder Release Gate – PR #37](../DEPLOYMENT.md#website-builder-release-gate--pr-37). If the release were deployed early anyway, the website writes that depend on a unique index answer 503 and write nothing until the indexes exist (fail-closed), so no duplicates can be created, but the Website Builder does not work. The background on each risk and the failure handling of the tools are in the [launch checklist](./production-launch-checklist.md#2-database-safety-and-indexes). **Nothing was run against production. Running it needs your explicit approval.**

Query review: every tenant list is covered by a `tenantId`-prefixed index (bookings, payments, customers, facilities, imports, media). Public lookups use unique indexes (slug; hostname, after fix S2). Platform lists (businesses, websites, audit history) are small and use simple indexes or scans. The performance audit ([production-performance-audit.md](./production-performance-audit.md)) covers the slower endpoints.

### Backup and restore

No backup procedure existed in the repository. Recommended, to be confirmed against your Atlas plan *(check in the dashboard)*:

1. **Know what Atlas gives you.** Free and shared tiers have limited or no automatic backups; dedicated tiers offer Cloud Backup snapshots and point-in-time recovery. Before real customer data goes in, turn on automatic snapshots (or move to a tier that has them), and note the retention period.
2. **Independent copy.** Regularly export with `mongodump`, from a trusted machine, to encrypted storage you control. Give the window the read-only user's connection string through the hidden prompt in [DEPLOYMENT.md](../DEPLOYMENT.md#database-setup-once-per-database) (step 1 there; it sets `$env:MONGODB_URI` without it entering the shell history), then:
   ```powershell
   mongodump --uri $env:MONGODB_URI --out ./backup-YYYY-MM-DD --gzip
   Remove-Item Env:MONGODB_URI
   ```
   Never type a connection string into a command: the shell history keeps it, password included. Use a database user with read-only access for this. Never commit the output or the connection string.
3. **What matters.** Back up everything except `sessions`, `rate_limits` and `password_tokens`, which are disposable (restoring them would revive old sessions). The business data lives in `businesses`, `memberships`, `users`, `facilities`, `customers`, `bookings`, `payments`, `counters`, `booking_import_*`, `business_websites`, `website_media` and `audit_logs`.
4. **Restore, never over the live database.** Restore into a **new** database or cluster first. Set `$env:MONGODB_URI` to the **new** cluster's connection string through the same hidden prompt, check with the shape check there that its `Host` is not production, then:
   ```powershell
   mongorestore --uri $env:MONGODB_URI --gzip --drop `
     --nsExclude "<db>.sessions" --nsExclude "<db>.rate_limits" --nsExclude "<db>.password_tokens" `
     ./backup-YYYY-MM-DD
   ```
   then run `db:check-indexes` (and, if needed, `db:indexes`) against it, check counts against the source, and only then point `MONGODB_URI` at it (Vercel variable change and redeploy) or copy selected collections back. The full rehearsal procedure is in the [launch checklist](./production-launch-checklist.md#43-restore-rehearsal-against-a-separate-database-never-production).
5. **Practise it.** Do one test restore into a scratch cluster before launch and again every few months. A backup that has never been restored is unproven.
6. **Images.** Cloudinary holds the image files, MongoDB holds only references. A database restore does not restore deleted images. Use Cloudinary's own backup option if needed *(check in the dashboard)*.

### Migrations and rollback

There is no migration framework. Schema changes so far have been **additive**: new collections, new optional fields with defaults, new indexes. That is why rolling the code back is safe.

Release procedure:
1. Take a backup (section above).
2. If the release adds indexes: run `db:check-indexes`, then `db:indexes`, then `db:check-indexes --require-complete` against production, **before** deploying (additive and idempotent). For the website builder release this is the [Website Builder Release Gate – PR #37](../DEPLOYMENT.md#website-builder-release-gate--pr-37).
3. Deploy (only after step 2 passed).
4. Verify (section 7).

Rollback: promote the previous Vercel deployment (section 7). New fields and indexes can stay; the old code ignores them (the reasoning and the compatibility notes for this release are under "Rollback" in the [release gate](../DEPLOYMENT.md#website-builder-release-gate--pr-37)). The website builder's new fields (for example the suspension fields on `business_websites`) are optional and read with defaults, so older records and older code both work. A change that is not additive (renaming or removing a field, changing a unique index) must have its own written plan, a backup first, and a separate approval.

## 6. Reliability and monitoring

### What exists
- `GET /api/v1/health/live` (process up, never touches the database) and `GET /api/v1/health/ready` (database answers a real ping, otherwise **503**) are the endpoints for monitors. `GET /api/v1/health` is unchanged and still answers 200 when degraded, because the app's own status badge treats any 200 as "reachable"; do not alert on its status code. Details in [monitoring-and-alerting.md](./monitoring-and-alerting.md).
- A central error handler returns a generic message and logs server errors and rate-limit hits as one structured JSON line with a request id (`X-Request-Id` on every response), the path **without its query string**, and ids. Vercel keeps function logs for a limited time *(check retention for your plan)*.
- The web app has route-level error pages and offline/connection indicators.

### Gaps
- No uptime monitoring, error tracking or alerting.
- No database alerts configured.
- No frontend error reporting: a crash in a visitor's browser is invisible.

### Recommended (none of this has been set up)
1. **Uptime monitor** (any external service) on `https://bookmyboxcricket.vercel.app/api/v1/health/ready` (status `200`), every 1–5 minutes, alerting email or phone. Add a second check on a published `/sites/<slug>` page.
2. **Error tracking** (for example Sentry) for the API and the browser, with sensitive fields scrubbed. This is a dependency and needs your decision.
3. **Atlas alerts**: connections near the limit, replication/primary changes, disk, slow queries. Atlas has these built in *(check in the dashboard)*.
4. **Vercel**: enable notifications for failed deployments and function errors *(check in the dashboard)*; consider a log drain if retention is too short.
5. **Capacity watch.** Each public page view does one rate-limit write plus one lookup. Watch database load as sites grow; a CDN-cacheable public response would remove most of it.

### Performance and build size
- **Fixed in the final review.** A page load at `/sites/<slug>` now starts a lightweight website app: no admin router, session code, **service worker or install prompt**. Measured locally, brotli, cold cache: a public site visit went from 646 KB (138 KB of JavaScript plus **497 KB in 119 background requests** from the admin service worker, which cached 118 files on the visitor's phone) to **113 KB**, with JavaScript at 101 KB. The admin entry bundle fell from 504 KB to 310 KB raw (plus a 150 KB admin chunk loaded in parallel), and the build's chunk-size warning is gone; the admin sign-in page loads about 5 KB more and one request later. The charts (387 KB) remain a separate lazy chunk.
- Public pages request Cloudinary images resized and compressed (section 3). With the demo images used in testing the first image fell from 107 KB to 41 KB; photos uploaded by businesses (up to 5 MB) gain far more.
- **What is in the bundles** (from source maps, source size before minifying): the shared entry holds `react-dom` (620 KB), `zod` (362 KB), `react` and the shared package. Public pages need Zod: it checks the API response against a strict schema before anything is shown, which is worth keeping. The admin chunk holds `react-router` (369 KB) and the app's own code. The charts chunk holds `recharts` and its dependencies (874 KB) and loads only on the dashboard and reports. No audit for unused dependencies was done. No vendor-chunk configuration was added: a new chunking scheme is a build-wide change that is easy to get wrong, and it was not needed to fix the problems found.
- **Caching** (reviewed, unchanged): `/assets/*` are fingerprinted and `immutable` for a year; `index.html` and the API revalidate on every load (`must-revalidate`, with an ETag). Public website data is deliberately **not** cached by Vercel's edge, so an unpublish or suspension takes effect at once. Caching it for even 30 to 60 seconds (`s-maxage`) would remove most database load from public traffic, at the price of that delay: a product decision, not made here.
- **Still open:** the admin sign-in page loads about 5 KB more than before and starts the main app one request later (the main chunk is fetched after the small entry); the service worker removes this on repeat visits. Images carry no width and height attributes, so a layout can shift slightly while they load (the gallery frames use a fixed 4:3 shape). Not measured.
- Other findings (page-load waterfall, sequential round trips) are in [production-performance-audit.md](./production-performance-audit.md).

## 7. Vercel deployment readiness

`vercel.json` was reviewed and **needs no change**. It defines the `api` (Express, region `bom1`) and `web` (Vite) services, routes `/api/v1/*` to the API and everything else to the web app, and sets caching and basic security headers. It works unchanged for `bookmyboxcricket.vercel.app`.

### Before deploying
- [ ] Back up the database (section 5).
- [ ] **Pass the [Website Builder Release Gate – PR #37](../DEPLOYMENT.md#website-builder-release-gate--pr-37)**: backup, read-only check, approved `db:indexes`, and `db:check-indexes --require-complete` printing `Release gate met`. Do not merge to `main` before.
- [ ] Set `CLOUDINARY_*` in Vercel if uploads are wanted (all three).
- [ ] Confirm `PUBLIC_SITE_ROOT_DOMAIN`, `NODE_ENV`, `CORS_ORIGINS`, `VITE_API_BASE_URL` are **not** set.
- [ ] Atlas Network Access allows Vercel; the Atlas region is close to `bom1` (Mumbai).
- [ ] Merge the feature branch through the normal pull request process (not done here).

### Build and deploy
Vercel builds from `main`: shared package, then the API type-check, then the web build. Locally the same checks are `npm run typecheck`, `npm test` and `npm run build`.

### Verify after deploying
The existing list in [DEPLOYMENT.md](../DEPLOYMENT.md#verify-after-deploying) applies. Add:
1. `/api/v1/health` shows `"status":"ok"` and `"database":"connected"`.
2. `/api/v1/public/site` returns `404` (hostname sites are off).
3. As a Platform Admin: Websites page loads; as an Owner: Website page loads, save a draft, preview it, publish a business, open `/sites/<slug>` in a private window and on a phone, unpublish, confirm it returns "not available".
4. Upload one image (if Cloudinary is configured) and delete it.
5. Response headers on `/` include the expected security headers.
6. Check the function log for errors.

### Rollback
In the Vercel dashboard, open **Deployments**, choose the last good production deployment and promote or redeploy it *(check the exact option for your plan)*. This changes only the code. Database changes in this release are additive, so no data rollback is needed. If data was damaged, restore from backup into a new database (section 5), never over the live one.

## 8. Website readiness

Checked locally in Chromium during Stage 8, and again by tests in Stage 9 and this stage:
- **Themes.** Modern, Premium and Classic render correctly at desktop, tablet and mobile widths, with no horizontal scrolling and correct section order.
- **Routing.** `/sites/<slug>` works on the app domain; unknown, unpublished, suspended, reserved and malformed addresses all show the same "not available" page with a matching tab title.
- **Lifecycle.** Publish, unpublish, suspend and restore behave as specified; drafts never affect the live site; a restored site serves the same snapshot.
- **Images.** Logo, hero, gallery and favicon appear; failed images fall back; all images have alt text.
- **Hostname sites** are disabled: with no root domain configured, `/api/v1/public/site` returns 404 for every host, no hostname can be assigned, and `bookmyboxcricket.vercel.app` stays the admin app (tested).

**SEO and social limits.** The app is a single-page application. Title, description, Open Graph tags and favicon are set in the browser, so crawlers and link-preview bots that do not run JavaScript see the default page ("BookMyBox Admin"), not the business's details. Google runs JavaScript and will usually index the page, but WhatsApp, Facebook and similar previews will not show a business's image or description. Fixing this needs server-side rendering or pre-rendered pages for `/sites/<slug>`, which is a separate design decision. **Added in the final review:** a canonical link, schema.org structured data (JSON-LD) and `og:url` set to the canonical address, all in the browser and so helping search engines that run JavaScript (Google does) but not link-preview bots; and a `robots.txt` that keeps the admin routes out of search engines while allowing `/sites/`. There is still no `sitemap.xml`. The options and the recommendation are in section 8.1.

### 8.1 SEO and social sharing: options

**What exists now (Implemented, verified locally).** For every public website the browser sets, after the page loads: the title, description, Open Graph and Twitter tags, a canonical link, `og:url` as the canonical address, schema.org `SportsActivityLocation` data (name, address, phone, email, map and social links, images; only fields the business filled in), and the business's favicon. A `robots.txt` allows `/sites/` and keeps the admin routes out of crawlers *(confirm it is served after deploying: checklist I8)*. Nothing is marked `noindex`.

**The limit that matters.** All of this is added by JavaScript. A crawler that does not run JavaScript sees only the app's default page: the title "BookMyBox Admin" and a generic description, with no image. Google and Bing do run JavaScript, usually, so search indexing mostly works, with a delay. **WhatsApp, Facebook, Telegram, LinkedIn, Slack and iMessage do not**, so a business that shares its website link on WhatsApp (likely the main way it will be shared) shows a generic "BookMyBox Admin" card, not its own name and photo. The business favicon likewise appears only after the page loads. There is no `sitemap.xml`, so discovery depends on links.

| Option | What it gives | Cost and risk |
|---|---|---|
| **1. Keep it client-side** (today) | Search engines that run JavaScript; correct tab title and favicon for visitors. | Nothing more to build. Link previews stay generic. |
| **2. Prerender at build time** | Correct static HTML per page. | **Does not fit**: websites are published at run time by businesses, not at build time. Every publish would need a rebuild. Not recommended. |
| **3. Server-render only the `<head>`** (recommended when previews matter) | Crawlers and link-preview bots get the business's own title, description, image, canonical link and structured data in the HTML; the page body stays as it is. A `sitemap.xml` can be served the same way. | Needs a **Vercel routing change** (send `/sites/*` to the API service through a rewrite in `vercel.json`), a small route that fetches the published snapshot and inserts the tags into the app's `index.html`, cache headers, and tests. Estimated a few days; low risk to existing features. **Not built: it changes the routing architecture and needs your approval.** |
| **4. Full server-side rendering** (a framework migration, for example Next.js) | Everything server-rendered. | Large: new build and routing for the whole app, weeks of work and regression risk. Not justified for this problem. |

**Recommendation:** keep option 1 for the first launch, which is enough for search indexing and verified to work. Before business websites are promoted, build option 3: it is the smallest change that makes WhatsApp and Facebook previews correct. Do not do option 4.

When option 3 is built, set the `og:image` to a 1200×630 JPEG (Cloudinary: `c_fill,w_1200,h_630,f_jpg`), because Facebook and WhatsApp do not read WebP or AVIF.

## 9. Remaining manual steps and approvals

1. Approve and pass the [Website Builder Release Gate – PR #37](../DEPLOYMENT.md#website-builder-release-gate--pr-37) against Atlas **before** the deploy (never with or after it).
2. Verify Atlas backups; do a test restore.
3. Add Cloudinary credentials in Vercel (and a separate account for local testing).
4. Set up an uptime monitor with a keyword check, plus error tracking and alerts.
5. Add the report-only CSP header (approval A3), watch the reports, then enforce ([security-headers-and-csp.md](./security-headers-and-csp.md)).
6. Review and merge the branch through the normal pull request process, then deploy.
7. Walk through the post-deploy checks on the real domain.

## 10. Known risks

- **Untested on the real platform.** All results here are local. The first real deploy may show configuration differences.
- **Indexes are manual.** They are created only by an approved `db:indexes` run; the [release gate](../DEPLOYMENT.md#website-builder-release-gate--pr-37) makes that a precondition of the deploy, but nothing outside the procedure enforces the order (CI cannot see production). If it is skipped, the Website Builder fails closed (503 on the writes that need a unique index) instead of creating duplicates, so the cost is an unusable feature, not bad data. The post-deploy check I6 also catches it.
- **No monitoring is connected.** The endpoints and logs are ready for it, but an outage or error spike would currently be noticed by users first.
- **Single database, no restore rehearsal.** Recovery time is unknown.
- **No email.** Password setup and reset links are passed on by an administrator.
- **Social previews and SEO** for business websites are limited (section 8).
