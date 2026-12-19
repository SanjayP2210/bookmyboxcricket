# BookMyBox: roadmap of remaining work

Based on the 2026-12-19 audit (`PROJECT_STATUS.md`, `PROJECT_TECHNICAL_DEBT.md`). It covers only work that is **not yet done**. The phase numbers follow the requested grouping, not the build order; the recommended order is in `PROJECT_AUDIT_SUMMARY.md`.

**Status:** this is a proposal. Nothing here is approved.

- Tasks marked **[Decision]** need a business decision from the owner before work starts (CLAUDE.md: "ask before any major business decision").
- Tasks that would change an approved rule (in `booking-import-decisions` / `booking-interval-rule`) say so.

**Key:**

- **Priority:** P0 = blocker before paying customers; P1 = next; P2 = later; P3 = optional.
- **Complexity:** S ≈ ≤1 day, M ≈ 2–5 days, L ≈ 1–3 weeks.

---

## Phase 1: Complete Super Admin

| ID | Feature | Description | Depends on | Pri | Size | Acceptance criteria |
|---|---|---|---|---|---|---|
| SA-01 | Audit log viewer | A platform audit log API: paginated, filtered by action, actor, business and date range, newest first, using the existing indexes. Replaces the "Coming soon" page. | — | P1 | M | `GET /platform/audit-logs` behind a new `platform.audit.read` permission, with a Zod query. The page has loading, empty, error and success states, plus filters and paging. Tests cover the permission and that business-scoped entries are handled per the decided rule. |
| SA-02 | Business detail: overview | Show per-business counts (facilities, members, bookings this month) on the business page, without exposing customer data. | — | P2 | S | Figures come from the API; "—" when empty. No customer PII shown. The permission is tested. |
| SA-03 | Platform analytics | Platform-wide growth figures: businesses created, active businesses, bookings per day. **[Decision]**: which metrics, and whether Super Admin may see business totals. | SA-02 | P2 | M | Agreed metrics only. Tenant data aggregated, never listed. The chart follows the dataviz rules. |
| SA-04 | Platform settings | A place for platform-wide config, such as the default timezone for new businesses and support contact details. **[Decision]**: which settings. | — | P3 | S | Settings are stored in the database, edited with an audit entry, and nothing is hard-coded. |
| SA-05 | Business timezone change rule | Define and enforce what changing a business's timezone does to existing bookings. **[Decision]** | — | P2 | S | The rule is documented and tested; existing bookings' UTC times never change silently. |
| SA-06 | Custom roles | Editable roles and permissions per business or platform. **[Decision]**: needed at all for R1? The current fixed roles are approved. | — | P3 | L | Only if approved. A data model plus a migration that maps the fixed roles. Permission tests for every route still pass. |

## Phase 2: Complete Business Admin

| ID | Feature | Description | Depends on | Pri | Size | Acceptance criteria |
|---|---|---|---|---|---|---|
| BA-01 | Settings permission fix | Add `requirePermission` to `GET /business-settings` (TD-01). | — | P1 | S | The route has an explicit permission that every member role holds. A test covers it. |
| BA-02 | Operating hours | Per-business opening hours by weekday (optionally per facility), in the business timezone. **[Decision]**: per business or per facility; closed days; whether hours block bookings or only warn. | — | P1 | M | Stored per tenant, with a settings UI. The calendar greys out closed time. The API enforces the agreed rule on create and reschedule. Imports follow the agreed rule. Tests in `booking-time` and the API. |
| BA-03 | Ground utilisation report | Booked versus available hours per facility. Replaces the "Coming soon" card. | BA-02 | P2 | M | Uses operating hours. CSV export. Correct across days in the business timezone. Tested. |
| BA-04 | Booking rules / policies | Per-business booking rules such as minimum notice, cancellation window and refund guidance. **[Decision]**: the rules themselves. Today cancellation is manual and policy-free (approved). | — | P2 | M | Rules are stored per tenant, enforced on the API, shown in the UI and tested. No hard-coded values. |
| BA-05 | Pricing rules (rate cards) | Price suggestion by facility, day and time, optionally per customer. **[Decision]**: changes the approved v1 rule "manual price per booking". | BA-02 | P2 | L | The price is computed in paise in `packages/shared`. A manual override stays possible (and is audited). Tests cover overlapping rules and boundaries. |
| BA-06 | Business profile settings | Business name, address and contact shown in the app (and later on the public site). **[Decision]**: who may edit the name, Owner or Super Admin only. | — | P2 | S | Fields stored per tenant, editing permission enforced, audited. |
| BA-07 | Staff management in the business app | Owners and Admins invite or disable members of their own business. **[Decision]**: changes the approved R1 rule "members managed by Super Admin only". Depends on email for invites. | INF-04 | P2 | M | Reuses the membership service and policy (at least one active owner, no self-demotion). Tenant-scoped. Audited. Tests per role. |
| BA-08 | Own profile edit | Let a user edit their own name. Email changes stay with the admin unless decided otherwise. | — | P3 | S | `PATCH /auth/me`, Zod-validated, audited. Email unchanged. |
| BA-09 | Notifications settings | A settings row for booking confirmations and reminders. | INF-04, INF-05 | P3 | M | Opt-in per business; templates have no hard-coded business data. |
| BA-10 | Web test gaps | Page tests for Forgot/Reset password, Schedule, platform user and business create/detail, Platform dashboard, and the Outstanding-dues and Customers reports (TD-42). | — | P2 | M | Each page's loading, empty, error and success states are covered. |
| BA-11 | Remove unused component | Delete `UnavailableAction` and its test, or start using it (TD-60). | — | P3 | S | Build, typecheck and tests green. |

## Phase 3: Production performance and infrastructure

| ID | Feature | Description | Depends on | Pri | Size | Acceptance criteria |
|---|---|---|---|---|---|---|
| INF-01 | Finish the stored-balance rollout | In production, with approval and a temporary write user: reconcile every business, dry-run the backfill, apply one business, then all, then validate (`docs/booking-balance-backfill.md`). | — | P0 | S | Reconciliation reports 0 mismatches. "Balance not yet backfilled" = 0. The dues total is unchanged before and after. The results are written to a doc, without secrets. |
| INF-02 | Create and verify production indexes | Run `db:index:payments` (and check `db:indexes` against declared indexes), then record `listIndexes` output per collection. | — | P0 | S | Every index declared in the models exists in production, including `PAYMENTS_LARGEST_FIRST_INDEX`. Evidence is recorded. |
| INF-03 | CI pipeline | GitHub Actions on PRs to `develop` and `main`: `npm ci`, typecheck, test (in-memory Mongo) and build. Branch protection requires it. | — | P0 | S | A PR cannot merge with a red check. No secrets are needed; the job never connects to Atlas. |
| INF-04 | Transactional email | A provider for password reset and invites. Forgot-password then sends a link instead of asking the admin. **[Decision]**: which provider; sender domain. | INF-07 | P0 | M | The secret lives only in an env var. The reset email carries a single-use link. No account enumeration. Audited. Tests use a fake transport. |
| INF-05 | Error tracking and alerting | Structured logs and error tracking for the API and web, plus an uptime check on `/api/v1/health`. **[Decision]**: which tool, and cost. | — | P1 | S | Unhandled errors reach the tool with no PII, tokens or passwords. An alert fires when health fails. |
| INF-06 | Post-move performance baseline | Re-measure production after bom1, INF-01 and INF-02, using read-only timings, plus a local `npm run perf` baseline committed as a doc. | INF-01, INF-02 | P1 | S | Each number is labelled measured or estimated, with the command and sample size. Compared with the 2026-12-17 figures. |
| INF-07 | Custom domain | Point the product domain at Vercel (TLS managed by Vercel). **[Decision]**: the domain name; a hosting plan change needs approval. | — | P1 | S | HTTPS only, and the `__Host-` cookie works. `CORS_ORIGINS` is unchanged (same origin). |
| INF-08 | Auth hardening | Fix the login lockout DoS (TD-20) and the unknown-IP bucket (TD-21). Audit failed logins, switches and exports (TD-22). Decide on an idle timeout (TD-23). | — | P1 | M | Tests show that failed logins from other IPs cannot lock the real user out beyond the agreed rule. The new audit actions are listed in `shared/platform.ts`. |
| INF-09 | Reduce per-request round trips | Load the session and user/membership in fewer round trips, and cut the login path (TD-30). | INF-06 | P2 | M | The benchmark shows fewer DB commands per request. Auth and tenant tests unchanged. |
| INF-10 | Docs refresh | Update `DEPLOYMENT.md` (bom1, banner removed, health example), the PWA report, the balance docs and `.env.example` (TD-61 to TD-64). | INF-01 | P1 | S | Docs match the code; no secret values. |
| INF-11 | Bundle split | Split the 503 kB main chunk (TD-03) and fix the `pwa.config` import extension (TD-02). | — | P3 | S | No build warnings. The PWA precache still works. |
| INF-12 | E2E smoke tests | Playwright smoke test: login → create booking → payment → dues report, against a local in-memory stack. | INF-03 | P2 | M | Runs in CI and never against production. |
| INF-13 | PWA real-device check | Install and use on one Android (Chrome) and one iOS (Safari) device; tick off the PWA report checklist. | — | P2 | S | A checklist with device, OS and browser versions, and screenshots, in docs. |

## Phase 4: Customer booking website

All of Phase 4 needs decisions first: whether customers self-book, payment-at-booking rules, cancellation and refund policy, and which businesses are listed.

| ID | Feature | Description | Depends on | Pri | Size | Acceptance criteria |
|---|---|---|---|---|---|---|
| CW-01 | Public site app and API boundary | A new `apps/site` (or a route group) and a public `/api/v1/public/*` router with its own rate limits. No staff session is accepted there. | INF-03, INF-07 | P1 | M | Public routes expose only listed businesses and published data. Tenant is resolved from a business slug, never from a trusted header. |
| CW-02 | Customer accounts | Customer sign-up and sign-in (likely mobile OTP). **[Decision]**: OTP or password; how a customer links to per-business customer records (matched on normalised mobile). | INF-04 or SMS | P1 | L | A separate customer session type. Never grants staff permissions. Tested. |
| CW-03 | Ground listing and search | List businesses and facilities with search and filters (area, sport, time). **[Decision]**: what is public (address, photos, prices). | CW-01, BA-06 | P1 | M | Only published data shown. Paginated. Empty and error states. |
| CW-04 | Ground details and availability calendar | Public availability from the existing slot maths and schedule query, inside operating hours. | BA-02, CW-01 | P1 | M | Free and busy only; never other customers' names. Uses the business interval and first-slot time. |
| CW-05 | Slot selection and price calculation | Pick one or more consecutive slots and see the price. | BA-05, CW-04 | P1 | M | The price is computed on the server in paise and matches the admin app. |
| CW-06 | Online booking creation | Create a booking through `createBookingInSession` (lock and overlap check), with a pending-payment hold if decided. | CW-02, CW-05 | P1 | L | No double bookings under concurrency (tested). Holds expire. Audited. |
| CW-07 | Payment gateway: advance and full payment | Online payment with a verified webhook that records a `Payment` through the existing ledger. **[Decision]**: which gateway, advance %, fees. | CW-06 | P1 | L | The webhook signature is verified and idempotent. Amounts in paise. Refunds go through the gateway and are recorded. No card data stored. |
| CW-08 | Confirmation and My bookings | A confirmation screen and message, and a customer booking list with details. | CW-06, BA-09 | P2 | M | A customer sees only their own bookings, per business. |
| CW-09 | Customer cancellation | Self-cancel within policy, with any refund. | BA-04, CW-07 | P2 | M | The policy is enforced on the server. A refund is recorded or initiated per policy. |
| CW-10 | Customer profile | Edit name and contact details; delete account. **[Decision]**: data retention. | CW-02 | P3 | S | Per the retention decision. Audited. |

## Phase 5: Customer mobile applications

| ID | Feature | Description | Depends on | Pri | Size | Acceptance criteria |
|---|---|---|---|---|---|---|
| MA-01 | Mobile app strategy | Choose between a PWA-first customer site and native or React Native apps. **[Decision]** | CW-01…CW-08 | P2 | S | A written decision with cost and store requirements. |
| MA-02 | Customer app (Android/iOS) | An app on the public API: listing, availability, booking, payment, my bookings. | MA-01, Phase 4 | P3 | L | Uses only public and customer APIs. Store builds pass review. |
| MA-03 | Push notifications | Booking confirmations and reminders. | MA-02, BA-09 | P3 | M | Opt-in. No PII in payloads. |

## Phase 6: SaaS subscriptions and commercial features

| ID | Feature | Description | Depends on | Pri | Size | Acceptance criteria |
|---|---|---|---|---|---|---|
| SUB-01 | Plans and subscriptions model | Plans, limits (facilities, staff) and the subscription state per business. **[Decision]**: plans, prices, trial, what happens when one expires. | SA-04 | P2 | M | Stored in the database. Limits enforced on the API. Super Admin can assign a plan. Audited. |
| SUB-02 | Subscription billing | Recurring billing through a gateway, with invoices and GST. **[Decision]**: gateway, tax handling. | SUB-01, INF-04 | P3 | L | Webhooks verified. Invoices in paise with tax config per settings. No hard-coded rates. |
| SUB-03 | Suspension on non-payment | Link the subscription state to the existing business suspension. **[Decision]** | SUB-01 | P3 | S | Suspending blocks business access (existing behaviour) with a clear message. Reactivation tested. |
| SUB-04 | Business tax settings | GST number and tax rates for booking receipts. **[Decision]** | BA-06 | P3 | M | Rates per tenant, computed in paise, tested. |
| SUB-05 | Receipts | A booking or payment receipt (PDF or share link). | SUB-04 | P3 | M | Totals match the ledger. Voided payments excluded. |

## Phase 7: Additional sports support

| ID | Feature | Description | Depends on | Pri | Size | Acceptance criteria |
|---|---|---|---|---|---|---|
| SP-01 | Sport configuration model | Extend `packages/shared/src/sports.ts` into per-sport config (allowed intervals, capacity, labels) used by the API and web instead of conditionals. | — | P3 | M | No `if (sport === …)` in app code. Existing box-cricket behaviour unchanged (tests). |
| SP-02 | Enable a second sport | Add a sport (e.g. pickleball or football turf) via config, with the facility form and calendar honouring it. **[Decision]**: which sport and its rules. | SP-01 | P3 | M | Facilities of both sports coexist. Overlap and pricing tests for the new sport. |
| SP-03 | Sport filters | Sport filters in admin lists, reports and the public site. | SP-02 | P3 | S | Filters are tenant-scoped and tested. |
