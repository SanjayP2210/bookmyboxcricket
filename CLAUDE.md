# BookMyBoxCricket: Rules for Claude

Multi-tenant SaaS for box cricket ground operators: grounds/facilities, customers and customer-specific pricing, bookings, schedules, payments and reports. Release 1 is the business admin web app, box cricket only. Planned later: a public booking site, Android/iOS apps and more sports. Design for those, but don't build them yet.

## Architecture (always follow)

npm workspaces monorepo:

| Path | Purpose |
|---|---|
| `apps/web` | Admin SPA: React 19 + TS + Vite, Tailwind v4, React Router, TanStack Query, RHF + Zod, Lucide, Recharts |
| `apps/api` | REST API: Express 5 + TS (ESM), Mongoose → MongoDB Atlas, server-side sessions (HttpOnly cookie), Argon2id, Zod |
| `packages/shared` | Framework-free types, constants, pure utils (API envelope, money, sports). Compiled to `dist`; no React/Express/Mongoose imports |

**API** (`apps/api/src`): `config/` (zod-validated env, db), `middleware/`, `utils/`, `routes/index.ts` (mounts module routers under `/api/v1`), `modules/<domain>/` containing `<domain>.routes.ts`, `.controller.ts`, `.service.ts`, `.model.ts`, `.schemas.ts`, `.test.ts`.
- Controllers stay thin: parse input → call service → `sendSuccess()`. Business logic lives in services.
- Responses always use the shared envelope: `{ success: true, data, meta? }` / `{ success: false, error: { code, message, details? } }`.
- Throw `AppError` (or let Zod/Mongoose errors bubble). Only `middleware/error-handler.ts` sends error responses.
- Relative imports use `.js` extensions (NodeNext ESM).
- **Auth**: protect routes with `requireAuth` (session cookie + CSRF check on writes), then `requirePermission('<permission>')`; read the caller with `getAuth(req)` (`middleware/authenticate.ts`). Roles and permissions live in `packages/shared/src/auth.ts`; privilege rules (no self role/email change, no self-disable) in `modules/users/users.policy.ts`. Platform roles sit on the user; business roles will come from per-business memberships and never grant platform access.
- Record security-relevant changes with `recordAudit()`. Never log or return passwords, hashes or tokens; return users only through `toUserDto`/`toAuthUser`.

**Web** (`apps/web/src`): `app/` (router, providers), `components/ui` (generic primitives), `components/layout`, `components/charts`, `features/<domain>/` (pages, hooks, domain components), `lib/` (api client, query client, utils). Import via the `@/` alias.
- All server calls go through `lib/api-client.ts` (`apiRequest`) inside TanStack Query hooks in the feature folder.
- Every data view handles **loading, empty, error and success** states (`PageLoader`, `EmptyState`, `ErrorState`, `DataTable`).
- Never show fabricated numbers or sample data in the UI; show "—" or an empty state.

**Shared contracts**: types and Zod schemas used by both apps go in `packages/shared`. Run `npm run build -w @bookmyboxcricket/shared` (or `npm run dev`) after changing it.

## Non-negotiable rules

1. **Strict TypeScript.** No `any`, no `@ts-ignore`. Use `unknown` and narrow it. Avoid non-null `!`.
2. **Tenant isolation.** Never trust a tenant/business ID from the request body, query, params or headers. Take tenant context only from the verified server-side session (`req.auth`, set by `requireAuth`). Every tenant-owned model has an indexed `tenantId`, and every query and update filters on it. Load-by-id must also match `tenantId`.
3. **Backend permissions.** Enforce authorization on the API for every route. Frontend checks are UX only.
4. **No hardcoded business config.** Grounds, pricing, operating hours, slot durations, booking/cancellation/refund policies, taxes and timezones come from per-tenant data or settings, never from constants.
5. **Money is integer paise.** Store, compute and transfer amounts as integer paise (`Paise`). Use `packages/shared/src/money.ts` helpers. Convert to rupees only for display or input. Never use float rupees in logic or the DB.
6. **Validate all API input with Zod** (body, query, params) at the controller boundary. Validate env at startup (`config/env.ts`).
7. **Secrets only in environment variables.** Never commit `.env`. Only `VITE_`-prefixed vars reach the browser; never put secrets in them.
8. **Dates/times**: store as UTC `Date`. Interpret slots in the tenant's configured timezone (not yet modelled; ask before assuming).
9. **Multi-sport ready**: sport-specific behaviour is driven by config keyed on `Sport` (`packages/shared/src/sports.ts`), not scattered `if (sport === ...)`.
10. **Tests for critical business logic** (pricing, money, slot availability/overlaps, tenant scoping, permissions) using Vitest, colocated as `*.test.ts`.

## Working style

- Inspect the existing code before editing. Reuse existing components and utilities before creating new ones.
- Keep code modular, small and domain-organised. No speculative abstractions, no unnecessary dependencies.
- **Ask before any major business decision** (pricing models, booking/cancellation/refund rules, payment gateway, auth/session strategy, roles, data retention). Never invent credentials or policies.
- Before finishing, run `npm run typecheck`, `npm test` and `npm run build`, and fix the failures.
- Keep summaries and explanations concise.

## Commands

```bash
npm run dev        # shared (watch) + api :4000 + web :5173
npm run typecheck  # all workspaces
npm test           # vitest in all workspaces
npm run build      # shared → api → web
```
