# BookMyBox: audit summary

Audit date: 2026-12-19. It covers `origin/develop` `52c2cef`, whose tree is the same as production `main` (`7db2081`, PR #32). Details are in `PROJECT_STATUS.md`, `PROJECT_ROADMAP.md` and `PROJECT_TECHNICAL_DEBT.md`.

## 1. Overall status

- **Business Admin (Release 1 core): complete and tested.** Built so far:
  - facilities, customers, the booking calendar with back-to-back slots, booking details
  - cancel, reschedule, status changes
  - payments, refunds and voids with a ledger and overpayment guards
  - historical import, daily schedule
  - dashboard (desktop and mobile), four reports with CSV export
  - the installable PWA
- **Business configuration: mostly missing.** Only the booking interval and first slot time can be set. Operating hours, booking policies, pricing rules, business profile and notifications show "Not configured".
- **Super Admin: core complete.** Users, businesses and memberships are done. Audit logs (backend only), the roles page (read-only), analytics, subscriptions and platform settings are missing.
- **Customer website, customer apps, subscriptions, extra sports: not started.**
- **Quality:**
  - Typecheck and build pass.
  - 848 tests pass (shared 164, API 336, web 348).
  - Tenant isolation, permissions, money and concurrency are well covered by HTTP integration tests.
  - There is no CI and there are no end-to-end tests.
- **Production:**
  - Live at `bookmyboxcricket.vercel.app`. Health OK and database connected; the API function runs in Mumbai (`bom1`), observed 2026-12-19.
  - The stored-balance backfill and the payments index were **not done** as of 2026-12-17, with no later evidence.
  - No email, payment gateway or monitoring.

## 2. Most important remaining work

1. Finish the production data rollout: reconcile, backfill `balancePaise`, create and verify indexes.
2. CI on every PR.
3. Transactional email, so password resets no longer depend on Super Admin.
4. Error tracking and an uptime alert.
5. Operating hours. They unlock the utilisation report, sensible calendars and, later, the public site.
6. The audit log viewer for Super Admin.

## 3. Critical blockers

| Blocker | Blocks |
|---|---|
| No email provider (decision needed) | self-service password reset, staff invites, customer accounts |
| No CI | safe merging as the team or the scope grows |
| No monitoring | knowing that production is broken before a customer says so |
| Operating hours, pricing and policy rules not modelled (decisions needed) | utilisation, automatic pricing, the customer website |
| No payment gateway (decision needed) | online booking and advance payment on the customer website |
| Production backfill and index not confirmed | the stored-balance speed gain; not correctness, because readers fall back |

## 4. Recommended next 5 tasks

| # | Task | Why now |
|---|---|---|
| 1 | **INF-03: CI pipeline** (S) | Cheap. Protects everything after it. Needs no secrets. |
| 2 | **INF-01 + INF-02: finish the balance rollout and verify production indexes** (S, needs approval and a temporary write user) | Closes the open performance work from PRs #27 and #29. |
| 3 | **INF-05: error tracking and uptime alert** (S, tool decision) | Production has no visibility today. |
| 4 | **INF-04: transactional email** (M, provider and domain decision) | Removes manual password-link handling. Needed for invites and customers. |
| 5 | **BA-02: operating hours** (M, rule decision) | The foundation for utilisation, pricing and the public site. |

Next in line: SA-01 (audit log viewer), BA-01 (settings permission fix, S), INF-08 (auth hardening), INF-06 (post-move performance baseline) and INF-10 (docs refresh).

## 5. Recommended development sequence

1. **Stabilise production:** INF-03 → INF-01/02 → INF-05 → INF-06 → INF-10 → BA-01.
2. **Close the Release 1 gaps:** INF-04 → INF-08 → SA-01 → BA-02 → BA-03 → BA-06 → BA-10.
3. **Commercial readiness:** INF-07 (domain) → BA-04 (policies) → BA-05 (pricing) → SUB-01.
4. **Customer website:** CW-01 → CW-02 → CW-03/04 → CW-05 → CW-06 → CW-07 → CW-08/09/10.
5. **Later:** mobile apps (MA-*), billing (SUB-02…05), extra sports (SP-*).

Every [Decision] task in the roadmap needs the owner's answer before work starts.

## 6. Verification performed in this audit

| Check | Result |
|---|---|
| `npm run typecheck` | Passed (exit 0) |
| `npm test` | Passed. Shared 12 files / 164 tests; API 28 / 336; web 45 / 348. The API tests use in-memory MongoDB with `MONGODB_URI` forced empty. |
| `npm run build` | Passed (exit 0). Warnings: a 503 kB main chunk, and the `pwa.config` import has no extension. |
| Production | One read-only `GET /api/v1/health` returned 200, `database: connected`, `X-Vercel-Id: bom1::bom1::…`. No database connection or script was run. |
| Git / GitHub | No open PRs. Every local and remote branch is merged into `origin/develop`, and `origin/main` has the same tree. |

**Not verified:**

- whether the production backfill has run
- production indexes
- Vercel preview function region (only the build status is known)
- real-device PWA behaviour
- authenticated production latency
