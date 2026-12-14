# Deploying BookYourBox to Vercel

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

The Vercel project `bookyourbox` (GitHub `SanjayP2210/bookyourbox`, production branch `main`) is the target. Check these settings in the dashboard before the first deployment:

- **Root Directory:** `.` (the repository root, where `vercel.json` is).
- **Framework Preset:** **Services**. Each service sets its own framework in `vercel.json`. A project-wide preset such as Vite builds the repo root as one app and fails with `No Output Directory named "dist" found`.
- **Build, Output and Install overrides:** leave them empty. Each service sets its own in `vercel.json`.
- **Node.js Version:** the project shows `26.x`. The apps pin `22.x` in `engines`. Set the dashboard to `22.x` so the two agree.

### Environment variables

Project variables are available to both services' builds. The web bundle only ever receives `VITE_`-prefixed variables, so the API's secrets never reach the browser.

Set these for Production, and for Preview if preview deployments should work:

| Name | Value |
|---|---|
| `JWT_SECRET` | 64+ random hex characters. Generate locally with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Never reuse the dev value. |
| `ALLOW_MISSING_DATABASE` | `true`, only until MongoDB Atlas is connected. Remove it when `MONGODB_URI` is set. |
| `MONGODB_URI` | Leave unset until Atlas is ready (Phase 3). |

Do **not** set these:

- `NODE_ENV`: the API treats any Vercel deployment as production, and setting it would make the build install skip dev dependencies.
- `VITE_API_BASE_URL`: the web build fails on any value other than `/api/v1`.
- `CORS_ORIGINS`: not needed (see below).

The API refuses to start with a missing or invalid production variable. The function log lists every problem.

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

The verified public production URL is **https://bookyourbox-lilac.vercel.app** (`<project-host>` below). The other production domain, `bookyourbox-sanjayp2210s-projects.vercel.app`, and the per-deployment URLs are protected by Vercel Authentication: they answer `302` and need a Vercel login.

- `https://<project-host>/api/v1/health` returns `{"success":true,"data":{"status":"degraded","environment":"production","database":"not_configured",...}}` until a database is connected.
- `https://<project-host>/api/v1/unknown` returns the JSON `NOT_FOUND` envelope (status 404), not the SPA.
- Open every web route directly (not only through in-app navigation): `/`, `/bookings`, `/schedule`, `/customers`, `/facilities`, `/payments`, `/reports`, `/settings`, plus an unknown path for the 404 page.
- Browser DevTools: the `health` request goes to `/api/v1/health` on the same host with status 200 and no CORS error, and the console is clean. The header badge reads "API online · Database not configured".

## Known limitations of the preview deployment

- No database, authentication or data features yet. A banner on every page says so.
- Vercel Deployment Protection (Vercel Authentication) requires a Vercel login for preview URLs, per-deployment URLs and `bookyourbox-sanjayp2210s-projects.vercel.app`. Only `https://bookyourbox-lilac.vercel.app` is public.
