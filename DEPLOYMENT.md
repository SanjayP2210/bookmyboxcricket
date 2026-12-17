# Deploying BookMyBoxCricket to Vercel

One Vercel project deploys both apps as [services](https://vercel.com/docs/services). The root [`vercel.json`](./vercel.json) is the only Vercel configuration in the repository.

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

Production builds no MongoDB indexes automatically, and there is no default account. After creating the Atlas database (and allowing Vercel to reach it in Atlas **Network Access**), run these once from a trusted machine with a checkout of this repository. Point `MONGODB_URI` at the production database for these commands only:

```powershell
$env:MONGODB_URI = "mongodb+srv://<user>:<password>@<cluster>/<db>"   # PowerShell
npm run db:indexes                # unique email, session/link expiry (TTL) and listing indexes
npm run bootstrap:super-admin     # the first Platform Super Admin
Remove-Item Env:MONGODB_URI
```

The bootstrap command prints the target host and database and asks for confirmation before prompting for the name, email and password. It refuses if a Super Admin already exists. Everyone else is then created from **User Management** in the app. Run `npm run db:indexes` again whenever a release adds indexes; it only creates missing ones. The booking import release adds the `booking_import_batches` and `booking_import_rows` collections and an import index on `bookings` (see [docs/booking-import.md](./docs/booking-import.md)). The payments and dashboard release adds listing indexes on `payments` and `bookings` (see [docs/payments-dashboard.md](./docs/payments-dashboard.md)).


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

## Known limitations of the preview deployment

- Without `MONGODB_URI` nobody can sign in, so every page past `/login` is unreachable.
- The business admin screens (`/`, bookings, customers, ...) are a preview with no data. A banner on those pages says so.
- No email delivery: password setup and reset links are issued by an administrator.
- Vercel Deployment Protection (Vercel Authentication) requires a Vercel login for preview URLs, per-deployment URLs and `bookmyboxcricket-sanjayp2210s-projects.vercel.app`. Only `https://bookmyboxcricket.vercel.app/` is public.
