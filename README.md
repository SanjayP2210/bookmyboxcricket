# BookYourBox

Multi-tenant box cricket ground management and booking SaaS. This repository contains the business admin web app, the REST API and shared packages.

> Status: foundation only. The UI shell, routing, API foundation and health check are in place. Booking, payment and authentication logic are not implemented yet.

## Tech stack

- **Web** (`apps/web`): React 19, TypeScript, Vite, Tailwind CSS v4, React Router, TanStack Query, React Hook Form + Zod, Lucide, Recharts
- **API** (`apps/api`): Node.js, Express 5, TypeScript (ESM), MongoDB Atlas + Mongoose, Zod, JWT (planned)
- **Shared** (`packages/shared`): API response types, money (integer paise) utilities, sport config
- **Tooling**: npm workspaces, Vitest, concurrently

## Prerequisites

- Node.js **22.12+** (22.22+ or 24 LTS recommended)
- npm 10+
- A MongoDB Atlas cluster (optional for local UI work; required for data features)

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

## Environment variables

A single `.env` at the repository root serves both apps. See `.env.example`.

| Variable | App | Required | Notes |
|---|---|---|---|
| `NODE_ENV` | api | no | Defaults to `development`. Set it in the hosting environment, **not** in `.env` (Vite would apply it to the web build) |
| `PORT` | api | no | Default `4000`; the web dev proxy targets it |
| `MONGODB_URI` | api | production | Atlas connection string. Without it the API runs in dev with `database: not_configured` |
| `JWT_SECRET` | api | production | ≥ 32 random characters |
| `ALLOW_MISSING_DATABASE` | api | no | `true` lets production run without `MONGODB_URI` (UI preview only) |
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

## Project structure

```
apps/
  api/src/
    config/        env validation (zod), MongoDB connection
    middleware/    error handler, 404 handler
    modules/       one folder per domain (health/ so far)
    routes/        v1 router mounting module routers
    utils/         AppError, sendSuccess
    create-app.ts  Express app factory
    index.ts       Vercel serverless entrypoint (default-exports the app)
    server.ts      bootstrap + graceful shutdown
  web/src/
    app/           App, router
    components/    ui/ primitives, layout/ (sidebar, header), charts/
    features/      dashboard, bookings, schedule, customers, facilities,
                   payments, reports, settings, system (API health), errors
    lib/           api client, query client, utils
packages/
  shared/src/      api.ts (response envelope), money.ts (paise), sports.ts
```

## Deployment

The web app and the API deploy as two services of one Vercel project, on one domain, configured by the root [`vercel.json`](./vercel.json). See [`DEPLOYMENT.md`](./DEPLOYMENT.md).

## API conventions

- Base path: `/api/v1`
- Success: `{ "success": true, "data": ..., "meta"?: {...} }`
- Error: `{ "success": false, "error": { "code": "NOT_FOUND", "message": "...", "details"?: [...] } }`
- Money values are **integer paise**.

See [`CLAUDE.md`](./CLAUDE.md) for architecture rules and conventions.
