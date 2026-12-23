# BookMyBox: technical debt

Audit date: 2026-12-19, of `origin/develop` `52c2cef` (same tree as `main`). This was a read-only audit; nothing here has been fixed. Severity: **High** (fix before onboarding paying customers), **Medium**, **Low**.

## 1. Bugs and rule violations

| ID | Severity | Item | Where |
|---|---|---|---|
| TD-01 | Low | `GET /business-settings` has no `requirePermission`, so any active member can read it. This breaks the CLAUDE.md rule "authorization on every route". The data (interval, first slot, timezone) is low-sensitivity. | `apps/api/src/modules/business-settings/business-settings.routes.ts:16` |
| TD-02 | Low | `vite.config.ts` imports `./pwa.config` without a file extension. Vite warns this breaks under the future native config loader. | `apps/web/vite.config.ts:7` |
| TD-03 | Low | The main web chunk is 503 kB minified (154 kB gzip), over Vite's warning limit. | `npm run build` output |

No functional bugs were found. Every test passes (see `PROJECT_STATUS.md` §9).

## 2. Incomplete integrations

| ID | Severity | Item |
|---|---|---|
| TD-10 | High | **No email delivery.** Forgot-password only records the request (`modules/auth/auth.controller.ts:44-51`). Admins copy password links out of the UI by hand. |
| TD-11 | Medium | No payment gateway; payments are recorded manually (the approved v1 rule). Required for the customer website. |
| TD-12 | Medium | No SMS or WhatsApp notifications. The Settings page has a "Notifications: Not configured" row. |
| TD-13 | Medium | Stored-balance rollout not finished in production. The writers, readers, reconciliation and backfill are all merged, but nothing shows the production reconciliation and backfill (`db:reconcile:bookings`, `db:backfill:balance`) have run. As of 2026-12-17, 4/4 bookings lacked `balancePaise`. Readers fall back to computing the balance, so the numbers are correct; only the speed benefit is missing. |
| TD-14 | Medium | The payments largest-first index was missing in production on 2026-12-17 (`db:index:payments` not run). The payments page sorts in memory. |

## 3. Security concerns

| ID | Severity | Item | Where |
|---|---|---|---|
| TD-20 | Medium | The per-email login limit (5 per 15 min) lets anyone lock a known account out for 15 minutes. | `modules/rate-limits/*`, `modules/auth/auth.service.ts` |
| TD-21 | Low | Requests with no `req.ip` share one `:ip:unknown` rate-limit bucket. | rate-limit keys |
| TD-22 | Medium | Failed logins, lockouts, business switches and CSV exports of customer and money data are not audited. | `recordAudit` call sites |
| TD-23 | Low | No idle session timeout or rolling renewal. Sessions last a fixed 12 h, or 30 days with "remember me". | `modules/auth/auth.config.ts` |
| TD-24 | Medium | No error tracking or alerting, so a production failure is only visible in Vercel function logs. | `middleware/error-handler.ts` |
| TD-25 | Medium | **The repo is public.** The untracked `docs/production-performance-audit.md` describes production infrastructure and index gaps, and these audit files list security weaknesses. Review them before committing anything. | `docs/` |
| TD-26 | ~~Low~~ **Resolved 2026-12-22** | `sync-indexes` (`npm run db:indexes`) now resolves and prints its target host and database (refusing a string with no database name), stops unless it matches a mandatory `--expect <host>/<database>`, bounds each index build with `--timeout-seconds` (default 600; a timeout stops waiting, never cancels or drops), refuses while a build is still running, needs `--confirm`, refuses on conflicts or duplicate data, creates one index at a time with progress, and never drops an index; `db:check-indexes` is the read-only check. Mongoose no longer builds indexes on a remote database by itself, and `bootstrap:super-admin` no longer creates indexes. | `apps/api/src/scripts/sync-indexes.ts` |

Checked and found sound:

- tenant isolation on every request-reachable query
- server-side session with a hashed token, `__Host-` cookie and per-session CSRF
- argon2id passwords
- single-use, 60-minute reset tokens kept in the URL fragment
- sessions revoked on disable, email change and password change
- the PWA never caches `/api/*`

## 4. Performance bottlenecks

| ID | Severity | Item |
|---|---|---|
| TD-30 | Medium | Every authenticated request makes 2 sequential database round trips (session, then user/membership) before its own query; login makes about 7 (2026-12-17 audit). This matters less now that the function and Atlas are both in Mumbai, but it has not been re-measured. |
| TD-31 | Medium | No benchmark after the bom1 move, index or backfill. The `apps/api/src/perf` harness exists but has no committed baseline. |
| TD-32 | Low | The front end loads in a waterfall: `/auth/me`, then the route chunk, then the page data. |
| TD-33 | Low | Test runtime: the API takes 82 s and web 108 s. jsdom is created 45 times; Vitest suggests `pool: 'vmThreads'`. |

## 5. Missing tests

| ID | Severity | Item |
|---|---|---|
| TD-40 | High | **No CI.** There is no `.github/workflows`; typecheck, test and build run only locally. Vercel only checks that the app builds. |
| TD-41 | Medium | No end-to-end tests (no Playwright or Cypress) for login → booking → payment → report. |
| TD-42 | Low | Web pages without tests: Forgot/Reset password, Schedule, User create/detail, Business create, Platform dashboard, and the Outstanding-dues and Customers report pages. Platform users and businesses have only responsive-render tests. |
| TD-43 | Low | No coverage reporting is configured. |
| TD-44 | Low | `docs/pwa-delivery-report.md` asked for an API `testTimeout`; none is set. |

## 6. Architectural risks

| ID | Severity | Item |
|---|---|---|
| TD-50 | Medium | **Per-tenant configuration is thin.** No operating hours, pricing rules, booking or cancellation policies, or taxes. CLAUDE.md rule 4 means these must become tenant settings before utilisation, automatic pricing or a public booking site can exist. |
| TD-51 | Medium | **Multi-sport readiness:** `packages/shared/src/sports.ts` holds only labels, with no per-sport behaviour config (CLAUDE.md rule 9). It is fine for one sport, but the config shape is needed before a second one. |
| TD-52 | Low | **Overlap safety** relies on the per-facility lock and a transaction, with no database-level constraint. It is correct and tested under concurrency, but every new write path must call `lockFacility` and `assertSlotFree`. |
| TD-53 | Low | **Roles are fixed in code** (`shared/auth.ts`). Custom roles or per-business permission edits would need a data model. |
| TD-54 | Medium | **No public API surface.** Customer-facing endpoints need a separate auth model (customer accounts versus staff sessions) and abuse protection. |
| TD-55 | Low | **The timezone** can only be changed by Super Admin. Changing it on a business that has bookings needs a defined rule. |

## 7. Code duplication

No significant duplication found. The import pipeline reuses the booking and payment services (`createBookingInSession`), and the readers share `payment-expressions.ts`.

## 8. Deprecated, unused or stale items

| ID | Item |
|---|---|
| TD-60 | `apps/web/src/components/ui/UnavailableAction.tsx` is used only by its own test. |
| TD-61 | **`docs/pwa-delivery-report.md` is stale.** It says the work is local and not merged; it is merged and released. It also mentions a preview banner that no longer exists. |
| TD-62 | **`DEPLOYMENT.md` is stale.** It doesn't mention `regions: ["bom1"]`, still describes a preview "no data" banner (removed in PR #20), and its `/health` example shows `not_configured`. |
| TD-63 | **The balance docs are stale or contradictory.** `docs/booking-balance-backfill.md` says "nothing reads the field yet", but PR #29 switched readers. `docs/booking-reconciliation.md:45` ("nothing run against a real database") contradicts `booking-balance-backfill.md:34` ("one business reconciled"). |
| TD-64 | `.env.example` lacks `BOOKING_IMPORT_BATCH_SIZE`, `BOOKING_IMPORT_TIME_BUDGET_MS` and `BOOTSTRAP_ADMIN_*`. |
| TD-65 | **Git housekeeping:** 23 local feature/fix/perf branches are fully merged into `develop` but not deleted. Local `develop` is 13 commits behind `origin/develop` and local `main` 50 behind. Two old stashes remain: "WIP before PWA" (16 Dec) and "WIP booking interval" (15 Dec). Both appear superseded by merged work but have not been checked line by line. |
| TD-66 | The product is named in three ways: BookMyBox (brand), BookMyBoxCricket (repo, packages, URL, API texts) and BookYourBox (folder name). Renaming is a separate decision. |
