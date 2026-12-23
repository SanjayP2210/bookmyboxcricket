# BookMyBoxCricket

Multi-tenant box cricket ground management and booking SaaS. This repository contains the business admin web app, the REST API and shared packages.

> Status: sign-in, the platform Super Admin dashboard and platform user management are live. The business admin screens (bookings, customers, payments, reports) are a preview with no data yet.

## Tech stack

- **Web** (`apps/web`): React 19, TypeScript, Vite, Tailwind CSS v4, React Router, TanStack Query, React Hook Form + Zod, Lucide, Recharts
- **API** (`apps/api`): Node.js, Express 5, TypeScript (ESM), MongoDB Atlas + Mongoose, Zod, Argon2id password hashing, server-side sessions in HttpOnly cookies
- **Shared** (`packages/shared`): API response types, money (integer paise) utilities, sport config
- **Tooling**: npm workspaces, Vitest, concurrently

## Prerequisites

- Node.js **22.12+** (22.22+ or 24 LTS recommended)
- npm 10+
- A MongoDB Atlas cluster (required to sign in; without one the sign-in pages report that sign-in is unavailable)

## Setup

```bash
npm install
cp .env.example .env     # then fill in values (see below)
npm run dev
```

`npm run dev` builds `packages/shared`, then runs the shared watcher, the API and the web app together.

| App | URL |
|---|---|
| Admin web app | http://localhost:5173 |
| API | http://localhost:4000/api/v1 |
| Health check | http://localhost:4000/api/v1/health |

In development the web app proxies `/api` to the API, so no CORS setup is needed locally.

### Create the first Platform Super Admin

There is no public sign-up and no default account. Create the first Super Admin once, from a terminal, against the database in `MONGODB_URI`:

```bash
npm run bootstrap:super-admin
```

The command shows the target database (host and name only), asks you to confirm, then prompts for the full name, email and password (at least 12 characters; typed without echo, entered twice). It creates the database indexes first. It refuses to run if a Super Admin already exists, so it cannot create a second one by accident, and it is not reachable over HTTP.

To run it without prompts (e.g. a terminal that cannot hide input), set `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` for that one command, then clear them from your shell history and environment.

Then sign in at http://localhost:5173/login. You land on the platform dashboard (`/platform`), where **User Management → Create user** adds more people. New users get no password from you: the app shows a one-time link (valid for 60 minutes, single use) for you to send them privately, and they set their own password with it. Use **Generate reset link** on a user's page when someone is locked out.

## Environment variables

A single `.env` at the repository root serves both apps. See `.env.example`.

| Variable | App | Required | Notes |
|---|---|---|---|
| `NODE_ENV` | api | no | Defaults to `development`. Set it in the hosting environment, **not** in `.env` (Vite would apply it to the web build) |
| `PORT` | api | no | Default `4000`; the web dev proxy targets it |
| `MONGODB_URI` | api | production | Atlas connection string. Without it the API runs in dev with `database: not_configured` |
| `TRUST_PROXY` | api | no | `true` only behind exactly one trusted proxy that sets `X-Forwarded-For` (the client IP drives login rate limits). Defaults to `true` on Vercel, `false` elsewhere |
| `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD` | api (CLI) | no | Only for a non-interactive `npm run bootstrap:super-admin`. Never put them in `.env` or the hosting environment |
| `ALLOW_MISSING_DATABASE` | api | no | `true` lets production run without `MONGODB_URI` (UI preview only) |
| `BOOKING_IMPORT_BATCH_SIZE` | api | no | Most spreadsheet rows one import request processes. Default `100` (1–500) |
| `BOOKING_IMPORT_TIME_BUDGET_MS` | api | no | An import request stops starting new rows after this long. Default `8000` |
| `CORS_ORIGINS` | api | no | Extra cross-origin callers, comma-separated, no trailing slash. Default: `http://localhost:5173` in dev, none in production |
| `VITE_API_BASE_URL` | web | no | Default `/api/v1` (same origin). Leave unset on Vercel. Exposed to the browser: no secrets |

## Scripts (run from the repo root)

| Command | Description |
|---|---|
| `npm run dev` | Run shared + API + web in watch mode |
| `npm run typecheck` | Type-check all workspaces |
| `npm test` | Run Vitest suites |
| `npm run build` | Production build: shared → api (`apps/api/dist`) → web (`apps/web/dist`) |
| `npm start` | Start the built API |
| `npm run bootstrap:super-admin` | One-time: create the first Platform Super Admin (see above) |
| `npm run db:check-indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database>` | Read-only: compare the declared indexes with a database and look for data that would block a unique index (see [DEPLOYMENT.md](./DEPLOYMENT.md#database-setup-once-per-database)) |
| `npm run db:indexes -w @bookmyboxcricket/api -- --confirm --expect <host>/<database>` | Create the missing MongoDB indexes. Resolves and prints its target (the string must name a database), requires `--expect` and stops unless it matches, needs `--confirm`, creates one index at a time, waits at most `--timeout-seconds` (default 600) per index without cancelling anything, and never drops one. Production does not build them automatically |
| `npm run db:reconcile:bookings -w @bookmyboxcricket/api -- --confirm --tenant <id>` | Read-only check of booking totals against the payment ledger (see [docs/booking-reconciliation.md](./docs/booking-reconciliation.md)) |
| `npx tsx src/scripts/backfill-balances.ts --confirm --tenant <id>` (in `apps/api`) | One-time backfill of bookings' `balancePaise`; dry run unless `--apply` (see [docs/booking-balance-backfill.md](./docs/booking-balance-backfill.md)) |
| `npm run db:index:payments -w @bookmyboxcricket/api -- --confirm` | Create only the payments "largest first" index (see [DEPLOYMENT.md](./DEPLOYMENT.md#payments-largest-first-index)) |

## Project structure

```
apps/
  api/src/
    config/        env validation (zod), MongoDB connection
    middleware/    error handler, 404, requireAuth / requirePermission (+ CSRF), requireDatabase
    modules/       one folder per domain: auth, users, sessions, password-tokens,
                   audit-logs, rate-limits, platform (dashboard), health,
                   facilities, customers, bookings, payments, dashboard,
                   booking-imports, reports
    routes/        v1 router mounting module routers
    scripts/       CLI: bootstrap-super-admin, sync-indexes
    utils/         AppError, sendSuccess, password hashing, tokens
    create-app.ts  Express app factory
    index.ts       Vercel serverless entrypoint (default-exports the app)
    server.ts      bootstrap + graceful shutdown
  web/src/
    app/           App, router
    components/    ui/ primitives, layout/ (sidebar, header), charts/
    features/      auth (sign-in pages, session hooks, route guard),
                   platform (dashboard, users, profile, placeholders),
                   dashboard, bookings, schedule, customers, facilities,
                   payments, reports, settings, system (API health), errors
    lib/           api client, query client, utils
packages/
  shared/src/      api.ts (response envelope), auth.ts (roles, permissions, auth schemas),
                   users.ts (user schemas + DTOs), platform.ts (dashboard, audit),
                   money.ts (paise), sports.ts, bookings.ts, payments.ts,
                   dashboard.ts, reports.ts (report queries + DTOs)
```

## Deployment

The web app and the API deploy as two services of one Vercel project, on one domain, configured by the root [`vercel.json`](./vercel.json). See [`DEPLOYMENT.md`](./DEPLOYMENT.md).

## Installable app (PWA)

The web app can be installed as BookMyBox. Its manifest and caching rules are in `apps/web/pwa.config.ts`.

- The service worker stores only the build's own files (JS, CSS, page shell, brand images). API responses are never stored, and writes never pass through it. Do not add a caching rule for `/api/`.
- Offline, the app opens and says so. Nothing can be saved, and nothing is queued for later.
- A new version waits until the user presses Refresh. Only that tab reloads.
- Installing is offered in the business app only: on the More page (phones, tablets) and in the account menu (desktop), when the browser allows it. iPhones and iPads get a guide instead, as websites cannot ask there.
- The service worker exists only in builds. To try it: `npm run build`, then `npm run preview -w @bookmyboxcricket/web` with the API running.

## API conventions

- Base path: `/api/v1`
- Success: `{ "success": true, "data": ..., "meta"?: {...} }`
- Error: `{ "success": false, "error": { "code": "NOT_FOUND", "message": "...", "details"?: [...] } }`
- Money values are **integer paise**.

## Authentication and access

- **Sessions.** Signing in creates a server-side session in MongoDB. The browser gets a random token in an `HttpOnly`, `SameSite=Strict` cookie (`Secure` and `__Host-` prefixed in production); only its SHA-256 hash is stored. Without "Remember me" the cookie ends with the browser session and the server forgets it after 12 hours; with it, after 30 days. Nothing auth-related is kept in `localStorage`.
- **CSRF.** Every state-changing request from a signed-in browser must send the session's token in `X-CSRF-Token`. The app keeps it in memory and gets it from `/auth/me` or the login response.
- **Passwords.** Argon2id (19 MiB, 2 iterations). Hashes are never selected by default and never returned. Admins never see or set passwords: they issue one-time links whose token sits in the URL fragment, so it never reaches server logs.
- **Rate limits** (stored in MongoDB, so they hold across serverless instances): sign-in 5 attempts per email and 30 per IP per 15 minutes; also on forgot/reset/change password.
- **Disabling** a user ends all their sessions and voids their links immediately. Nothing is deleted; reactivation restores access.
- **Roles.** `PLATFORM_SUPER_ADMIN` is the only platform role so far. Permissions come from the role on the server (`packages/shared/src/auth.ts`). Business roles (`BUSINESS_OWNER`, `BUSINESS_ADMIN`, `FACILITY_MANAGER`, `STAFF`) are reserved for per-business memberships, which arrive with the Businesses module and never grant platform access.
- **Audit log.** Sign-ins, sign-outs, password events and every user change are recorded with the actor, target, IP and user agent.

| Endpoint | Access |
|---|---|
| `POST /auth/login`, `POST /auth/forgot-password`, `POST /auth/reset-password` | public (rate-limited) |
| `GET /auth/me`, `POST /auth/logout`, `POST /auth/change-password` | signed in |
| `GET /platform/dashboard` | `platform.dashboard.read` |
| `GET /platform/users`, `GET /platform/users/:id` | `platform.users.read` |
| `POST /platform/users`, `PATCH /platform/users/:id`, `PATCH /platform/users/:id/status`, `POST /platform/users/:id/password-link` | `platform.users.manage` |

`GET /platform/users` takes `page`, `pageSize` (≤ 100), `search` (name or email), `role`, `status`, `sortBy` (`fullName`, `email`, `createdAt`, `lastLoginAt`) and `sortOrder`.

**Forgot password:** no email provider is configured yet. `/forgot-password` records the request in the activity feed and tells the user to ask their administrator, who issues a reset link. Adding email delivery needs a provider choice.

## Booking slots

Each business chooses one booking interval for all its grounds (30 minutes by default; 1 h, 1 h 30, 2 h, 2 h 30 or 3 h) and when the day's first slot starts (00:00 by default) under **Settings → Booking Configuration**. Owners and Admins can change them (`PATCH /business-settings`, `settings.manage`). Slots are back to back, each one interval long, and a booking takes one slot or several in a row. New bookings and reschedules follow them; existing bookings never change. See [docs/booking-interval.md](./docs/booking-interval.md).

## Booking import

Business owners and admins import past and upcoming bookings from Excel or CSV under **Import Bookings**. See [docs/booking-import.md](./docs/booking-import.md) for the spreadsheet format, the rules applied to each row, permissions and how processing works.

## Payments and dashboard

**Payments** lists every payment, advance and refund across a business's bookings, with filters, search, sorting and paging (`GET /payments`, needs `payments.read`: Owner, Admin, Facility Manager). The **Dashboard** shows booking counts, collections, outstanding dues, upcoming collections and recent activity for a chosen period (`GET /dashboard`). Staff see the booking figures only. See [docs/payments-dashboard.md](./docs/payments-dashboard.md) for the definitions and the indexes this release adds.

## Customer reviews

Visitors to a published website can leave a star rating and a written review without an account. Reviews are stored as `PENDING`; Owners and Admins (`website.reviews.manage`) approve, reject, hide or delete them under **Reviews**, and only approved ones appear on the website, live, without republishing. The section is one shared component in every template and is switched on, ordered and titled in the Website Builder. See [docs/website-reviews.md](./docs/website-reviews.md) for the lifecycle, endpoints, the `website_reviews` collection and its index, security measures and tests. **Releasing it:** the index is created and verified (49 in total) before the code is deployed, as two separate approvals ([DEPLOYMENT.md](./DEPLOYMENT.md#customer-reviews-release-gate)). **Rolling back:** the previous release cannot read a website that uses reviews, so there is a backup, downgrade and restore tool (`npm run db:website-reviews-compat -w @bookmyboxcricket/api`), tested against the previous release's code and never run automatically ([Rolling back](./docs/website-reviews.md#rolling-back)).

## Reports

**Reports** has four read-only reports, each with a date range (or "as of now" for dues), filters and a CSV export: **Collections** (by date received, by day, facility and method), **Bookings** (by start date, by status, facility, weekday and starting hour, with booked value), **Outstanding dues** (started and upcoming balances, with ageing, linking to each booking) and **Customers** (unique, returning, and top customers by amount paid and bookings). They are served under `GET /reports/...` and need `reports.read`: Owner, Admin and Facility Manager, not Staff. Ground utilisation stays *Coming soon* until operating hours exist. No indexes are added. See [docs/reports.md](./docs/reports.md) for the definitions and endpoints.

See [`CLAUDE.md`](./CLAUDE.md) for architecture rules and conventions.
