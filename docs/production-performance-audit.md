# BookMyBox production performance audit

Date: 2026-12-17 · Scope: read-only audit, no code, config, data or index was changed · Production: `https://bookmyboxcricket.vercel.app`

**How to read this report.** Every number is tagged:

- **[M]** measured by me today (command and sample count given).
- **[D]** derived from the code or from a read-only database inspection (a count, a plan, a chain length).
- **[E]** estimate or projection. It is built from [M] and [D] values, not measured end to end. No percentage improvements are given anywhere.

---

## 1. Executive summary

**The main bottleneck is geography, not code.**

| Component | Where it runs | Evidence |
|---|---|---|
| Browser / edge | Mumbai (`bom1`) | `X-Vercel-Id: bom1::…` [M] |
| **API function** | **US East (`iad1`)** | `X-Vercel-Id: bom1::iad1::…` on `/api/v1/health` [M] |
| **MongoDB Atlas** | **AWS `AP_SOUTH_1` (Mumbai)** | `hello` replica-set tags: `provider: AWS, region: AP_SOUTH_1`, 3 members [M] |

`vercel.json` has no `regions` setting, so the function uses Vercel's default region (`iad1`). The cluster is in Mumbai. Every database round trip goes from Virginia to Mumbai and back.

The earlier performance PRs (#26, #27, #29) reduced work inside the API. The database is nearly empty, so that work was never the cost:

- Production holds **4 bookings, 4 payments, 3 customers, 2 facilities and 1 business** [M].
- Every explained query ran in **0–1 ms** on the server, with no collection scan [M].
- The earlier benchmark used an in-memory database on one machine. Its README says its numbers "compare runs, not absolute production latency". It could not have seen this.

**What the user feels:**

- An API call that touches no database, `GET /api/v1/health`, takes **321–435 ms** to first byte (6 runs). The static page takes **113–167 ms** (5 runs) [M]. The extra ~200 ms is the Mumbai ↔ Virginia hop.
- Every authenticated request needs **2 sequential database round trips** before its own query. A typical list page needs **4–5**, and Login needs **7** [D].
- Each of those round trips crosses the same Mumbai ↔ Virginia distance. The measured ~200 ms edge-to-function hop is a good proxy for it [E].
- The page-load critical path adds a front-end waterfall: `/auth/me` first, then the page's code chunk, then the page's data.

**Confirmed secondary findings:**

1. The intended payments largest-first index **does not exist** in the database I inspected. That page sorts in memory today.
2. The `balancePaise` backfill **has not run**: 4 of 4 bookings lack the field.
3. Neither of these costs anything measurable on 4-row collections. Both become real as data grows.

**Not measured, because no access was available:**

- Browser timings (LCP, INP, CLS) and the browser's own Network panel.
- Vercel function duration, cold-start rate and memory.
- Atlas Performance Advisor and slow-query logs.
- Authenticated endpoint timings.

Section 11 says how to collect each.

---

## 2. Production deployment verification

| Check | Result |
|---|---|
| Latest merged perf work | PR #26, #27 and #29 merged into `develop`. Release PR **#30** merged into `main` at 2026-12-17 12:12:54Z. `main` = `1a62a2b` [M, `gh`] |
| Vercel build of `main` | Commit status "Vercel – bookmyboxcricket": pending 12:12:57Z → **success 12:13:53Z** [M] |
| Is the new API running? | **Very probably.** `main` built successfully and production reports a freshly started instance (`uptimeSeconds` 210 at 12:50 and 672 at 12:58). The commit SHA is not exposed by the API or the page, so this cannot be proven from outside. The database's index-usage counters are consistent with the new code, but I cannot prove that either (§6). |
| Source vs `main` | My working branch has **no diff** against `origin/main` in any file [M, `git diff --stat`]. |
| Production entry bundle | `index-C3ECntPg.js`, 503,504 B. A local build of the same source gives `index-B5w1Xn9o.js`, 503,468 B. The CSS hash is identical (`index-Bg-kiLVT.css`). A 36 B difference with identical source points to build-environment differences, not different code [M]. |
| **Mismatch found: duplicate Vercel project** | A second Vercel project, **`bookmyboxcricket-cej3`**, also builds this repository and reports success on every commit [M]. Only `bookmyboxcricket` serves the public domain. The second project doubles builds and may hold its own env vars, region or database settings. Check whether it is still needed. |
| Configuration | `vercel.json`: `services` (api + web), **no `regions`, no function memory or duration settings** [D]. `NODE_ENV` is treated as production on Vercel [D]. The health payload confirms `environment: production` and `database: connected` [M]. |
| `DEPLOYMENT.md` vs reality | It says Node on Vercel was `26.x` in the dashboard while the apps pin `22.x`. I could not check the dashboard. |

---

## 3. Frontend findings

Evidence is the existing build output (`apps/web/dist`, built from identical source) and source analysis. **No browser session was available, so there are no LCP, INP or CLS numbers.**

| # | Finding | Evidence | Class |
|---|---|---|---|
| F1 | **Page-load waterfall.** `RequireAuth` renders nothing but a loader until `/auth/me` returns. Only then does the layout render, which starts downloading the lazy page chunk. The page's own `useQuery` only starts after that chunk runs. So a first load is: HTML → entry JS → `/auth/me` → page chunk → page data (→ chart chunk on the dashboard). Each API leg pays the cross-ocean cost. | `RequireAuth.tsx`, `router.tsx`, hooks inside lazy pages [D] | **Confirmed (structure).** Timing is [E]. |
| F2 | **Entry bundle** is 503,504 B raw and **158,133 B on the wire (brotli)**. It is loaded on every route, login included. | Production asset fetch [M] | Likely minor next to F1 |
| F3 | **Chart chunk** `CartesianChart` is 394,412 B raw (110,845 B gzip) and loads on the dashboard and reports. It is a third sequential step after data. | `dist/assets` [M] | Likely |
| F4 | Static assets are fine: brotli, `immutable, max-age=31536000` for `/assets/*`, `index.html` revalidated (458 B). | Headers [M] | No issue |
| F5 | Route-level code splitting is in place; 60+ chunks. | `dist/assets` [M] | No issue |
| F6 | The service worker precaches every JS/CSS asset (~1.5 MB raw). On a first visit this competes for bandwidth with the first page load. | `pwa.config.ts` `globPatterns` [D] | Needs measurement (first-visit network) |
| F7 | **`/health` polled every 30 s** from the header badge on every page, one function invocation each (~330 ms). It touches no database. Background tabs pause it. | `use-api-health.ts`, `Header.tsx` [D] | Low impact; slightly wasteful |
| F8 | **Session refetched on every tab focus** (`refetchOnWindowFocus: 'always'`). `/auth/me` costs ~4 sequential database round trips (§5), so each tab switch fires a ~1 s background request. It does not block the UI. | `use-session.ts` [D] | Likely minor |
| F9 | Failed requests retry twice (default backoff), so a failing endpoint can look hung for several seconds. | `query-client.ts` [D] | Low |
| F10 | List pages request 20 rows by default (max 100). No large tables. `keepPreviousData` is used on lists. No `React.memo` anywhere, and no evidence it is needed. | Source [D] | Needs React Profiler measurement before any change |
| F11 | Duplicate requests: none found at the hook level. Each page issues 1–2 queries (`bookings`+`facilities`, `schedule`+`facilities`, `dues`+`dues summary`). They run in parallel. | Source [D] | No issue |
| F12 | `index.html` is an empty shell (`<div id="root">`), so the screen is blank until the entry JS executes. | `dist/index.html` [M] | Likely contributes to perceived slowness |

---

## 4. Browser network findings

**Not collected.** No browser session or HAR was available, and signed-in pages need credentials I do not have and must not use. What I could measure without credentials is in §7.

Calls per page, from source (every authenticated one also pays the §5 auth cost):

| Page | Requests on load (besides `/auth/me` and `/health`) |
|---|---|
| Login | `POST /auth/login` |
| Dashboard | `GET /dashboard` (fans out to 4 sub-queries) |
| Booking list | `GET /bookings`, `GET /facilities` |
| Booking details | `GET /bookings/:id` |
| Customer list | `GET /customers` |
| Payment list | `GET /payments` |
| Outstanding dues | `GET /reports/outstanding-dues`, `…/summary` |
| Daily schedule | `GET /bookings/schedule`, `GET /facilities` |
| Reports (collections) | `GET /reports/collections` |

---

## 5. API findings

### 5.1 Sequential database round trips per request [D]

Counted from the code. Reads in the same `Promise.all` count once, because they overlap.

- **Auth, on every protected route:** `findActiveSession` (round trip 1), then `User` + `Membership` + `Business` in parallel (round trip 2). That is **2**.
- **`requireDatabase`:** 0 when connected.

| Endpoint | Chain | Round trips |
|---|---|---|
| `/auth/me` | auth 2 + `listAccessibleBusinesses` (memberships → businesses) 2 | **4** |
| `/dashboard` | auth 2 + recent bookings (find → refs) 2 | **4** |
| `/bookings` (no search) | auth 2 + (count ∥ find) 1 + refs 1 | **4** (5 with search) |
| `/bookings/:id` | auth 2 + booking 1 + payments → users 2 | **5** |
| `/bookings/schedule` | auth 2 + find 1 + refs 1 | **4** |
| `/payments` | auth 2 + (count ∥ find) 1 + refs (users ∥ customers ∥ bookings → facilities) 2 | **5** |
| `/reports/outstanding-dues` | auth 2 + aggregate 1 + refs 1 | **4** |
| `/reports/collections` | auth 2 + aggregate 1 + facility names 1 | **4** |
| `POST /auth/login` | rate limit 1 + user lookup 1 + (reset ∥ businesses→memberships) 2 + tenant 1 + create session 1 + final writes 1, plus Argon2id CPU | **7** |
| Writes (booking create, payment) | run in transactions; many round trips | Needs measurement |

### 5.2 What the round trips cost [E]

The edge-to-function hop was measured at roughly **200 ms**. The function-to-Atlas leg crosses the same distance (Virginia ↔ Mumbai), so I use ~200 ms per round trip as the working estimate. I did not measure it from inside Vercel.

| Request | Round trips | Projected database wait | Plus measured no-DB baseline of ~330 ms |
|---|---|---|---|
| `/auth/me`, `/dashboard`, `/bookings`, schedule, dues, collections | 4 | ≈ 0.8 s | ≈ 1.1–1.2 s |
| `/bookings/:id`, `/payments` | 5 | ≈ 1.0 s | ≈ 1.3–1.4 s |
| Login | 7 | ≈ 1.4 s + Argon2 | ≈ 1.8 s + Argon2 |

A cold page load chains `/auth/me` → page data. On the numbers above that is **~2.5–3 s of server latency** before the data appears, excluding downloads and rendering [E].

### 5.3 Other API findings

| # | Finding | Evidence | Class |
|---|---|---|---|
| A1 | The per-request auth re-validation is correct for security but costs 2 round trips. The three reads in round trip 2 could be one aggregate with `$lookup`, keeping immediate revocation. | `auth.service.ts`, `memberships.service.ts` [D] | Confirmed cost; benefit is [E] |
| A2 | **Cold start**: first request after idle must resolve SRV, open TLS, authenticate (SCRAM) and discover the topology across the same distance, while `requireDatabase` waits for it. | `database.ts`, `index.ts` [D] | Needs measurement. My probe could not force a cold start (the instance stayed alive 672 s). |
| A3 | No `compression()` middleware. Vercel compresses at the edge, but I could not confirm it for large API bodies (needs an authenticated response). Payloads are small. | `create-app.ts` [D] | Needs measurement |
| A4 | Mongoose uses the default pool (`maxPoolSize` 100). Each Vercel instance can open many connections. On a shared Atlas tier this could hit the connection cap under load. | `database.ts` [D] | Needs the Atlas tier (§6) |
| A5 | Query shapes themselves are good: one batched lookup per collection (no N+1, no `populate` fan-out), bounded schedule scan, counts parallel with finds. | `booking-refs.ts`, services [D] | No issue |
| A6 | `$expr`-based filters (booking `paymentStatus`) and anchored-less regex search cannot use indexes. Fine at 4 rows. | `bookings.service.ts` [D] | Scale risk |

---

## 6. MongoDB findings (read-only inspection)

**What I ran.** One Node script using the MongoDB driver with the connection string from the local `.env`. It issued only `hello`, `buildInfo`, `ping`, `listCollections`, `listIndexes`, `$indexStats`, `$collStats`, counts and `explain('executionStats')`. Nothing was written, and the connection string, hosts and customer data were never printed.

**Caveat.** I cannot see Vercel's environment variables, so I cannot prove this URI is the one production uses. Supporting evidence that it is the live database: `sessions.tokenHash` has 714 index lookups and `memberships` 715, consistent with ~714 authenticated requests, and the index set matches the `DEPLOYMENT.md` setup. Confirm the Vercel `MONGODB_URI` points to the same cluster.

| Item | Result [M] |
|---|---|
| Cluster | AWS `AP_SOUTH_1`, 3-member replica set, MongoDB 8.0.40. Tier not visible; check in Atlas (M0/M2/M5 are shared and throttled). |
| Latency from my machine to Atlas | `ping` 22–28 ms (5 runs). **This is not the Vercel path.** |
| Collection sizes | bookings 4, payments 4, customers 3, facilities 2, businesses 1, memberships 1, sessions 1, users 2, audit_logs 57. All under 2 KB of data. |
| Stray collection | an empty `user` (singular) collection. Harmless; probably created by a script or typo. |
| Query plans | **No COLLSCAN.** Every explained query used an index, with docs examined ≈ docs returned and 0–1 ms server time (bookings list, schedule, dashboard recent bookings, dues match, payments by date, recent payments, 30-day collections). |
| **Payments largest-first index** | **Missing.** The code's index `tenantId_1_amountPaise_-1_receivedAt_-1__id_-1` is absent. The older `tenantId_1_amountPaise_-1_receivedAt_-1` exists, but it cannot serve the `…, _id: -1` sort. Explain shows **`SORT` (in-memory) over `IXSCAN(tenantId_1_receivedAt_-1)`**. |
| **`balancePaise` backfill** | **Not run.** 4 of 4 bookings have no `balancePaise`. Dues and dashboard therefore take the fallback branch (`balancePaise: null` + `$expr` from the totals) that the stored-balance PR was meant to retire. |
| Index state | Both old and new payments date indexes exist. `tenantId_1_receivedAt_-1` shows 107 lookups, the new `tenantId_1_receivedAt_-1_createdAt_-1__id_-1` shows 0. I cannot tell whether that is old code running, or index stats that reset after the new index was built. Treat the deployed-code question as unproven here. |
| No index covers `balancePaise` | There is no index containing `balancePaise`, so even after the backfill the dues query reads every booking of the tenant (`tenantId_1_reference_1` prefix scan). Fine at 4 rows; a scale risk. |
| Slow-query log / Performance Advisor | **Not accessible.** |

Because every query is sub-millisecond at this size, **database execution is not the current bottleneck. Database distance is.** The index and backfill gaps are real but are scale problems, not today's problem.

---

## 7. Vercel findings

Only what is observable from outside:

| Item | Result [M] |
|---|---|
| Function region | **`iad1`**, edge `bom1` (`X-Vercel-Id: bom1::iad1::…`) |
| Static (edge) TTFB, `/` | 113, 119, 131, 143, 167 ms |
| API TTFB, `/api/v1/health` (no DB query, warm) | 321, 324, 331, 351, 358, 435 ms |
| API TTFB, `/api/v1/auth/me` without cookie (401, no DB) | 315, 334, 336 ms |
| Static compression and caching | Brotli on JS/CSS/`sw.js`. `immutable` year-long cache on `/assets/*`. |
| Instance lifetime | Same instance alive for at least 672 s on sparse traffic. Cold-start rate unknown. |
| Function duration, memory, error rate, timeouts, request volume | **Not available** (no Vercel CLI login or API access here) |

The health probe takes ~200 ms longer than a static page and does no work. That is the edge → `iad1` → edge cost, and it recurs on every API call.

---

## 8. Slowest endpoints

Measured values are only the no-database ones. **Ranking for authenticated endpoints is derived from round-trip counts, not measured.**

| Rank | Endpoint | Basis |
|---|---|---|
| 1 | `POST /auth/login` | 7 round trips + Argon2id [D] |
| 2 | `GET /bookings/:id`, `GET /payments` | 5 round trips [D] |
| 3 | `/auth/me`, `/dashboard`, `/bookings`, schedule, dues, collections | 4 round trips [D] |
| – | `/health` | 321–435 ms measured, no DB |

---

## 9. Confirmed root causes and priority table

| # | Issue | Affects | Evidence | Estimated impact | Priority | Class |
|---|---|---|---|---|---|---|
| 1 | API function in `iad1`, database in Mumbai | **Every API call** | `X-Vercel-Id`, Atlas `hello` tags, `vercel.json` has no `regions` | ~200 ms per database round trip; 4–7 per request | **P0** | **Confirmed** |
| 2 | 2 sequential auth round trips on every request | All protected routes | Code | ~2 of the 4–5 round trips | P1 | Confirmed (cost [E]) |
| 3 | Load waterfall: auth → chunk → data → chart | First load of every page | Code and build | One extra API leg per page load | P1 | Confirmed (structure), timing [E] |
| 4 | `/auth/me` costs 4 round trips and refetches on every tab focus | Whole app | Code | ~1 s background request per focus | P2 | Likely |
| 5 | Login: 7 round trips + Argon2 | Login | Code | ~1.8 s + CPU | P2 | Likely; Argon2 time needs measurement |
| 6 | Payments largest-first index missing | Payments list sorted by amount | Index list and explain | None at 4 rows; in-memory sort at scale | P2 (scale) | Confirmed |
| 7 | `balancePaise` backfill not run, no index on it | Dues, dashboard | `missing 4/4` | None now; full tenant scan at scale | P2 (scale) | Confirmed |
| 8 | Cold start across the ocean | First request after idle | Code | Several round trips plus Argon2 load | P2 | Needs measurement |
| 9 | Duplicate Vercel project `bookmyboxcricket-cej3` | Builds, config drift | GitHub statuses | Unknown | P3 | Needs checking |
| 10 | `/health` polling every 30 s per tab | All pages | Code | One 330 ms invocation per poll | P3 | Confirmed, low |
| 11 | Entry bundle 158 KB (br), 394 KB chart chunk | First load | Build | Needs measurement | P3 | Likely minor |
| 12 | Connection pool defaults, shared-tier limits | Under concurrency | Code | Unknown | P3 | Needs Atlas tier |

### Detail per finding

**1. Region mismatch (confirmed).**
- *Why slow:* each database call travels Virginia → Mumbai → Virginia.
- *Where:* between the Vercel function and Atlas, on every query of every request.
- *Evidence:* the three [M] items in §1; the 200 ms measured gap between static and no-DB API responses.
- *Solution:* run the API function in `bom1`, next to Atlas, by setting the function region in `vercel.json`. Moving Atlas to the US would hurt users in India, so it is not recommended.
- *Expected benefit:* removes the cross-ocean cost from every round trip. Size [E] until re-measured.
- *Risk:* low. A region setting can depend on the Vercel plan. Changing or buying a plan needs your explicit approval (your standing hosting decision).
- *Verify:* `X-Vercel-Id` shows `bom1::bom1::…`; `/health` TTFB approaches the static ~115–165 ms plus a few ms; compare authenticated TTFBs before and after.

**2. Auth round trips.**
- *Why slow:* session lookup, then user + membership + business.
- *Solution:* one aggregate from `sessions` with `$lookup` to `users`, `memberships`, `businesses`, still evaluated on every request so revocation stays immediate.
- *Benefit:* one round trip fewer on every call [D]. Smaller once #1 is fixed.
- *Risk:* medium; security-critical path, needs its tenant-isolation and permission tests.
- *Verify:* round-trip count per request (the existing benchmark reports it); authenticated TTFB.

**3. Waterfall.**
- *Why slow:* routes render only after the session is known, and data hooks live inside lazy chunks.
- *Solution:* preload the likely page chunks (`import()` on idle or on login success) and start the first query without waiting for the chunk; or render the shell optimistically from a cached session.
- *Benefit:* removes one or two serial legs from first load [D].
- *Risk:* low to medium; auth-gating behaviour must not change.
- *Verify:* HAR waterfall and LCP, before and after.

**4–5. Session refetch and login.**
- Reduce the focus refetch to a stale-aware check, and fold `listAccessibleBusinesses` into the auth aggregate (#2).
- For login, merge the independent steps. Measure Argon2 time in production before touching its parameters (a security setting).

**6–7. Index and backfill.**
- The index and backfill tooling already exists (`db:index:payments`, `db:backfill:balance`, `db:reconcile:bookings`).
- Both are production writes and need your approval. Run reconcile first (it is the verification step), then backfill.
- Add an index that serves the `balancePaise` match before data grows.
- *Verify:* explain shows `IXSCAN` with no `SORT`; `missingBalancePaise` = 0.

**8. Cold start.**
- Measure it first (§11). Options afterwards: warm the pool, or lower the connect cost, which moving the function to `bom1` already shrinks.

**9–12.** Check the duplicate Vercel project; slow or pause the health poll; profile the bundle with a visualizer; set `maxPoolSize` deliberately once the Atlas tier is known.

---

## 10. Prioritized optimization roadmap

1. **P0: Put the API function in the same region as Atlas** (`bom1`). Re-measure before doing anything else, because it changes the size of every other item.
2. **P1: Remove the front-end waterfall** (chunk preloading, earlier data fetch) and **cut auth to one round trip**.
3. **P2: Run the approved database housekeeping:** reconcile → backfill → index, with your approval for each production write. Slim down `/auth/me` and login.
4. **P2: Measure cold starts and Argon2 time** in production.
5. **P3: Housekeeping:** duplicate Vercel project, health polling, bundle analysis, connection pool size.

I did not fix anything.

---

## 11. Missing evidence and how to collect it

| Missing | How to collect |
|---|---|
| Browser metrics (LCP, INP, CLS, DCL, load) | Chrome DevTools → Lighthouse (mobile, throttled) on `/login` and, signed in, `/`. Or DevTools → Performance. |
| Request waterfall, sizes, TTFB per endpoint | DevTools → Network → "Disable cache" → reload each page → **Export HAR** (remove cookies and customer data before sharing). Check `content-encoding` on `/api/v1/dashboard`. |
| Vercel function duration, cold starts, memory, errors, region | Vercel dashboard → project → **Observability / Logs / Functions** (duration p50/p95, cold-start share, memory). Add **Speed Insights** to see real-user LCP/INP. |
| Cold-start time | After 15+ minutes idle, time one `GET /api/v1/health` (it waits for the database connection, so it includes it). Repeat a few times across the day. |
| Atlas tier and limits | Atlas → cluster → configuration. Shared tiers (M0/M2/M5) have throttled CPU and connection caps. |
| Slow queries and index suggestions | Atlas → **Performance Advisor** and **Query Profiler** (M10+), or **Real-Time** panel on lower tiers. |
| Vercel's `MONGODB_URI` target | Project settings → Environment Variables: confirm host and database match the cluster inspected here. Do not paste the value anywhere. |
| Production code version | The API does not expose a commit SHA. Deployments tab → production deployment → commit. Consider showing the build SHA in `/health` later. |

**Measurements to repeat after each fix:**

- `X-Vercel-Id` region.
- `/health` TTFB (10 runs).
- Authenticated TTFB for `/auth/me`, `/dashboard`, `/bookings`, `/payments`, `/reports/outstanding-dues` (10 runs each).
- Database round-trip count per request.
- First-load HAR and LCP for `/login` and `/`.
- Atlas explain for payments largest-first (`IXSCAN`, no `SORT`).
- `balancePaise` missing count.
