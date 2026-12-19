# BookMyBox: project status

Audit date: 2026-12-19. Audited code: `origin/develop` at `52c2cef`. Its tree is identical to `origin/main` (`7db2081`, release PR #32). This was a read-only audit: no source, configuration or data was changed.

**Evidence labels**

- **[Code]** read in the source.
- **[Test]** proven by a test run on 2026-12-19.
- **[Git/GH]** from git or the GitHub CLI.
- **[Prod]** observed on production. The only production observation was one read-only `GET /api/v1/health` on 2026-12-19.
- **[Doc]** stated in a repo document but not verified independently.
- **[Unverified]** could not be checked.

---

## 1. Overview

BookMyBox (the repo, packages and URL still say BookMyBoxCricket) is a multi-tenant SaaS for box-cricket ground operators. Release 1 is the **Business Admin web app**, plus a **Super Admin** area for running the platform. There is no customer-facing booking site and no native app yet.

**Overall:**

- The Release 1 business core is built and tested: facilities, customers, bookings, payments, refunds, voids, import, schedule, dashboard and reports.
- The configuration and SaaS layers are mostly missing: operating hours, pricing rules, booking policies, subscriptions, audit-log UI, notifications and email.

## 2. Actual architecture

The repo is an npm-workspaces monorepo. Node 22 is pinned in `apps/*/package.json` and the root requires >=22.12.

| Part | Tech | Notes |
|---|---|---|
| `packages/shared` | TS and Zod, compiled to `dist` | Shared by both apps: roles and permissions (`auth.ts`), money in paise (`money.ts`), slot and timezone maths (`booking-time.ts`), business settings, bookings, payments, reports, the import pipeline (`booking-import/*`), phone normalisation, and sports (labels only). |
| `apps/api` | Express 5, Mongoose 9, Zod 4, argon2 | A REST API under `/api/v1` (`apps/api/src/routes/index.ts`). Each `modules/<domain>/` folder holds routes, controller, service and model. |
| `apps/web` | React 19, Vite 8, Tailwind 4, React Router 7, TanStack Query, RHF+Zod, Recharts, vite-plugin-pwa | Admin SPA. All server calls go through `lib/api-client.ts`; the only direct `fetch` is in that file. |

How the parts communicate:

- **Browser → API:** the browser calls the API on the same origin (`/api/v1`). `vercel.json` routes `/api/v1/*` to the `api` service and everything else to the `web` service.
- **Session:**
  - It is server-side, held in an `HttpOnly`, `SameSite=Strict` cookie. In production that cookie is `Secure` with the `__Host-` prefix.
  - Each session has its own CSRF token, which must be sent in the `X-CSRF-Token` header on every write.
  - Code: `apps/api/src/middleware/authenticate.ts` and `modules/auth/session-cookie.ts`. [Code]
- **Tenancy:**
  - `requireAuth` → `requireTenant` (`middleware/tenant.ts`) sets the active business from the session. It is never taken from the request.
  - The user switches business with `POST /auth/active-business`. Only the user's own active memberships in active businesses can be chosen.
  - Every tenant query filters on `tenantId`. The review found no request-reachable query without it. [Code]
- **Authorization:**
  - `requirePermission('<perm>')` checks every route except one: `GET /business-settings`, which any active member can read (see the technical debt file).
  - Permissions come from fixed role maps in `packages/shared/src/auth.ts`. [Code]
- **Data:** MongoDB Atlas. Booking and payment writes run in transactions (`utils/transaction.ts`), so a replica set is required. [Code]
- **Deployment:**
  - One Vercel project with two services (`vercel.json`), `regions: ["bom1"]`.
  - Builds are triggered by Vercel's Git integration. There is no GitHub Actions CI. [Code/GH]

### API surface (all under `/api/v1`)

| Router | Routes | Guard |
|---|---|---|
| `/health` | `GET /` | public |
| `/auth` | `POST /login`, `/logout`, `/active-business`, `/forgot-password`, `/reset-password`, `/change-password`; `GET /me` | session where needed |
| `/platform` | `GET /dashboard`; `/users` (list, create, get, patch, status, password-link); `/businesses` (list, create, get, patch, status, members list/add/patch) | `platform.*` |
| `/business-settings` | `GET /` (any member), `PATCH /` (`settings.manage`) | tenant |
| `/facilities` | list, create, get, patch, status | `facilities.read/manage` |
| `/customers` | list, create, get, patch, status | `customers.read/create/manage` |
| `/bookings` | list, `GET /schedule`, create, get, patch, reschedule, status, cancel, payments, refunds, `payments/:id/void` | `bookings.*`, `payments.record/refund` |
| `/payments` | `GET /` | `payments.read` |
| `/dashboard` | `GET /` | `bookings.read` (money figures need `payments.read`) |
| `/reports` | collections, bookings, outstanding-dues, customers (each with summary/export) | `reports.read` |
| `/booking-imports` | templates, preview, check, list, create, get, rows, `failed-rows.csv`, process | `bookings.import` |

## 3. Super Admin status

| Feature | Status | Evidence |
|---|---|---|
| Authentication | **COMPLETE** | Login, logout, change password and reset by link [Code/Test]. **No email:** forgot-password only records the request. The admin hands out a link from `POST /platform/users/:id/password-link`. |
| Dashboard | **PARTIALLY_IMPLEMENTED** | `GET /platform/dashboard`: business count, user counts, 5 recent users, 10 recent audit entries. No analytics, no per-business figures. |
| User management | **COMPLETE** | List, search, filter, create, edit, disable, reactivate and password link. Self-change rules are in `users.policy.ts` [Code/Test]. No delete; this looks intentional. |
| Business / tenant management | **COMPLETE** | Create (name and timezone), edit, suspend with a reason, reactivate [Code/Test]. |
| Membership management | **COMPLETE** | Add a member (creating the user if needed), change role, disable or restore. Every business keeps at least one active owner [Code/Test]. |
| Roles and permissions | **PARTIALLY_IMPLEMENTED** | A read-only page renders the fixed role maps from `shared/auth.ts` (`features/platform/PlaceholderPages.tsx` `RolesPage`). No custom roles. |
| Facility management (platform) | **MISSING** | Facilities are managed only inside a business. |
| Subscription management | **MISSING** | No plan, billing or invoice code anywhere. |
| Platform analytics | **MISSING** | — |
| Audit logs | **BACKEND_ONLY** | `recordAudit` covers auth, users, businesses, memberships, facilities, customers, bookings, payments and imports. There is no list or search API, and the page shows "Coming soon" (`PlaceholderPages.tsx` `AuditLogsPage`). |
| Platform settings | **MISSING** | — |

## 4. Business Admin status

| Module | Status | Notes |
|---|---|---|
| Authentication / business switcher | **COMPLETE** | Several memberships are supported. The user must choose and nothing is picked for them (`features/auth/BusinessSwitcher.tsx`, `RequireBusiness.tsx`). |
| Dashboard | **COMPLETE** | Desktop: period picker, stat cards, revenue trend. Mobile: ongoing and upcoming bookings, quick actions. Staff see counts without money figures [Code/Test]. |
| Customers | **COMPLETE** | List, search, add (Staff may quick-add), edit, archive or reactivate, booking history. Mobile numbers are normalised and unique per business. |
| Facilities | **COMPLETE (basic)** | Create, edit, activate or deactivate. Fields: name and sport only (`features/facilities/FacilitiesPage.tsx`). |
| Bookings: list | **COMPLETE** | Filters, search and pagination kept in the URL; defaults to today onwards. |
| Bookings: create (calendar) | **COMPLETE per the approved v1 rules** | Back-to-back slots from the business interval and first-slot time. The **price is typed by hand**, which is the approved v1 rule; there is no pricing engine. An optional advance can be recorded. |
| Booking details | **COMPLETE** | Reschedule, edit price and notes, mark completed, no-show or back to confirmed, cancel with a reason. Payment, refund and void controls are gated by permission. |
| Cancellation | **COMPLETE** | Reason, user and time are recorded. Cancellation is final, keeps existing payments and shows nothing as outstanding afterwards [Code/Test]. **No cancellation or refund policy engine** (none was asked for in v1). |
| Booking import | **COMPLETE** | Upload (CSV/XLSX), map, check, confirm (with an idempotency key), process in chunks. Failed rows download as CSV. Import history and detail pages. Owner/Admin only. No undo (by decision). |
| Daily schedule | **COMPLETE (read-only)** | `GET /bookings/schedule` plus a day navigator. |
| Payments | **COMPLETE** | Recorded on the booking. The list has filters; voided payments are shown but excluded from totals; overpayment is blocked [Code/Test]. |
| Refunds | **COMPLETE** | Manual refunds; excess refunds blocked; Facility Manager and above. |
| Payment voids | **COMPLETE** | Need a reason; Facility Manager and above. |
| Reports | **COMPLETE** (4 reports) | Collections, bookings, outstanding dues and customers, with CSV export. A fifth card, **Ground utilisation, is a PLACEHOLDER** ("Coming soon"; it needs operating hours). |
| Business settings | **PARTIALLY_IMPLEMENTED** | Booking interval and first slot time work (`BookingConfigurationCard`). Six rows only show "Not configured": Business profile, Operating hours, Booking rules, Pricing, Users & roles, Notifications (`features/settings/SettingsPage.tsx`). Timezone can only be set by Super Admin. |
| Pricing | **MISSING (deferred by decision)** | v1 uses a manual price per booking. No rate cards and no customer-specific pricing (approved 2026-12-15). |
| Operating hours | **MISSING** | Not modelled. |
| Staff management (in business app) | **MISSING (by decision for R1)** | Only Super Admin manages members in Release 1. |
| Role / permission management | **MISSING** | Roles are fixed in code. |
| Profile and password | **PARTIALLY_IMPLEMENTED** | Change password works. Name and email cannot be edited by the user. |

Cross-cutting web quality:

- Pages use `PageLoader`, `EmptyState`, `ErrorState` and `DataTable`, and handle loading, empty, error and success.
- No fabricated numbers were found.
- Zero `any`, `@ts-ignore` or non-null `!` in `apps/web/src`, `apps/api/src` and `packages/shared/src`. This was a grep, so a rare case could be missed. [Code]

## 5. Customer booking website

**MISSING.** There are no public routes, no customer accounts, no public availability endpoints and no payment gateway.

These parts can be reused:

- slot maths and timezone handling: `packages/shared/src/booking-time.ts`
- booking creation with overlap protection: `apps/api/src/modules/bookings/booking-transactions.ts` (`lockFacility`, `assertSlotFree`, `createBookingInSession`)
- the schedule query (`GET /bookings/schedule`, currently tenant-auth only)
- money helpers
- the customer model, matched on normalised mobile
- calendar and slot UI: `apps/web/src/features/bookings/calendar/*`

## 6. Mobile and PWA

| Item | Status | Evidence |
|---|---|---|
| Business Admin PWA | **COMPLETE in code, merged** | `apps/web/pwa.config.ts`. Merged in PR #17 and released to `main` [Git/GH]. |
| Manifest and icons | **COMPLETE** | Standalone, theme `#0B2348`. Four icons in `apps/web/public/brand/` (192, 512 and maskable), plus apple-touch-icon. |
| Service worker | **COMPLETE** | `registerType: 'prompt'`. Only the app shell is precached. GET `/api/*` is **NetworkOnly**, so no authenticated response is cached. The navigation fallback excludes `/api/`. The query cache is cleared on account switch (`lib/query-client.ts`). |
| Install experience | **COMPLETE** | `features/install/InstallCard.tsx` and `IosInstallGuide.tsx`. |
| Offline handling | **PARTIALLY_IMPLEMENTED** | An offline banner with retry, and an update prompt (`features/system/*`). No offline data, by design. |
| Mobile navigation / responsive | **COMPLETE** | `components/layout/BottomNav.tsx` plus a More page. Mobile card layouts across pages (PR #20). |
| Android / iOS real-device check | **NEEDS_VERIFICATION** | `docs/pwa-delivery-report.md` leaves the device checks unticked. |
| Native customer apps | **MISSING** | — |

## 7. Backend and database

- **Overlap protection: COMPLETE.**
  - A per-facility lock (`$inc bookingLock`) inside a transaction, followed by an overlap query.
  - Used by create, reschedule and import.
  - Parallel-create and reschedule races are covered by `bookings.test.ts`. [Code/Test]
- **Payment ledger: COMPLETE.**
  - Payments, refunds and voids are separate `Payment` records.
  - The booking stores `paidPaise`, `refundedPaise` and `balancePaise`, updated in the same atomic update.
- **Money: COMPLETE.** Integer paise end to end; import converts rupees to paise with an epsilon check (`shared/booking-import/values.ts`).
- **Indexes:** every tenant model has compound indexes led by `tenantId`.
  - Production runs with `autoIndex` off.
  - Indexes are created by `npm run db:indexes` (`config/indexes.ts`) and the narrow `db:index:payments` script.

### Stored balance (`balancePaise`) rollout

| # | Question | Answer |
|---|---|---|
| 1 | Is `balancePaise` written by the booking financial writers? | **Yes** [Code/Test]. `booking-transactions.ts:127` (one atomic update for payment, refund and void), `:195` (create), `bookings.service.ts:263,376` (price edit, cancel/status). Merged in PR #27; released in PR #30. |
| 2 | Reconciliation implemented? | **Yes**, read-only [Code/Test]. `modules/bookings/booking-reconciliation.ts`, `scripts/reconcile-bookings.ts`, `npm run db:reconcile:bookings -w @bookmyboxcricket/api`. |
| 3 | Backfill scripts implemented? | **Yes** [Code/Test]. `modules/bookings/booking-balance-backfill.ts`, `scripts/backfill-balances.ts`. Dry run by default; `--apply` needs `--confirm`, a tenant and `--expect-database`. Writes only an absent field. |
| 4 | Production backfill completed? | **No evidence it has run.** The untracked `docs/production-performance-audit.md` (2026-12-17) measured "4 of 4 bookings lack the field". The docs disagree: `docs/booking-balance-backfill.md:34` says one business was reconciled, while `docs/booking-reconciliation.md:45` says nothing has been run against a real database. [Doc/Unverified] |
| 5 | Do the dues and dashboard readers use the stored balance? | **Yes, with a fallback** [Code/Test]. `READ_BALANCE_EXPR = $ifNull['$balancePaise', computed]` in `payment-expressions.ts:25`, used by `dashboard.service.ts` and `reports/reports.dues.ts` (PR #29). Results stay correct before the backfill; the speed benefit needs it. |
| 6 | Production indexes verified? | **No.** The 2026-12-17 audit found that the payments largest-first index (`PAYMENTS_LARGEST_FIRST_INDEX`) **did not exist** in production. Nothing shows it was created afterwards. [Doc/Unverified] |
| 7 | Post-change performance benchmarks? | **No.** The harness exists (`apps/api/src/perf`, `npm run perf -w @bookmyboxcricket/api`; local in-memory only, with production guards) but no results are committed. The production audit predates the bom1 move, so no post-bom1 latency measurement exists. |

## 8. Integrations and infrastructure

| Item | Status |
|---|---|
| Vercel | `vercel.json`: services `api` (express) and `web` (vite), same-origin rewrites, security headers, `regions: ["bom1"]`. |
| Mumbai region | **Added:** PR #31 merged into `develop` and released in PR #32 on 2026-12-17 [Git/GH]. PR #31's Vercel **preview build succeeded**, but nothing shows the preview's function region was checked [Unverified]. **Production** answered `GET /api/v1/health` on 2026-12-19 with `X-Vercel-Id: bom1::bom1::…` and `database: connected`, so the function now runs in Mumbai [Prod]. |
| MongoDB | Atlas. The 2026-12-17 audit puts it in AWS `ap-south-1` [Doc]. Connection retry was added in PR #18. |
| Env vars (names only) | `MONGODB_URI` (required in production), `ALLOW_MISSING_DATABASE`, `NODE_ENV`, `PORT`, `TRUST_PROXY`, `CORS_ORIGINS`, `BOOKING_IMPORT_BATCH_SIZE`, `BOOKING_IMPORT_TIME_BUDGET_MS`, `VITE_API_BASE_URL` (must be `/api/v1` on Vercel), `BOOTSTRAP_ADMIN_*` (CLI only). `.env.example` lacks the `BOOKING_IMPORT_*` and `BOOTSTRAP_*` names. |
| CI/CD | **None in GitHub Actions** (no `.github/`). Only the Vercel Git integration checks run. |
| Logging / monitoring | `console.*` only, through `error-handler.ts`. No structured logging, error tracking, uptime checks or alerts. |
| Domain / SSL | Only `bookmyboxcricket.vercel.app`; Vercel-managed TLS. No custom domain configured in the repo. |
| Payment gateway | **MISSING.** |
| Email / SMS / WhatsApp | **MISSING.** No provider code or dependency. |

## 9. Testing status (actual results, 2026-12-19, on this tree)

| Command | Result |
|---|---|
| `npm run typecheck` | **Passed** (exit 0) for shared, api and web |
| `npm test`: shared | **12 files, 164 tests passed** (2.4 s) |
| `npm test`: api | **28 files, 336 tests passed** (81.8 s). In-memory MongoDB replica set; `MONGODB_URI` is forced empty by `apps/api/vitest.config.ts`. |
| `npm test`: web | **45 files, 348 tests passed** (107.6 s, jsdom) |
| `npm run build` | **Passed** (exit 0) for shared, api and web. Two web warnings: the main `index` chunk is 503 kB (over Vite's 500 kB warning), and `vite.config.ts` imports `./pwa.config` without an extension. PWA precache: 105 entries, 1414 KiB. |

Coverage by area, read from the test files. These are not coverage percentages; no coverage tool is configured.

- **API HTTP integration tests** (19 files) cover:
  - tenant isolation for bookings, customers, facilities, payments, reports, dashboard, import and settings
  - per-role permissions
  - payments, refunds and voids, including overpayment and over-refund races
  - booking overlap and concurrent creates and reschedules
  - import
  - reports and stored-balance dues
  - reconciliation and backfill
- **Shared unit tests** cover money, booking time, import and permissions.
- **Missing:**
  - end-to-end tests (no Playwright or Cypress)
  - CI
  - coverage reports
  - web page tests for Forgot/Reset password, Schedule, User create/detail, Business create, Platform dashboard, and the Outstanding-dues and Customers report pages

## 10. Production status

- `main` = `develop` (tree), released through PR #32 on 2026-12-17 [Git/GH].
- Production health: OK, database connected, API region `bom1` (2026-12-19) [Prod].
- Production data size: 4 bookings, 1 business (2026-12-17 audit) [Doc]. No paying customers [memory of the 2026-12-15 hosting decision].
- Production backfill and the payments index have not been confirmed (see §7).

## 11. Known technical debt

See `docs/PROJECT_TECHNICAL_DEBT.md`.
