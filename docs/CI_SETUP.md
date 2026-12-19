# Continuous integration (GitHub Actions)

The workflow is [`.github/workflows/ci.yml`](../.github/workflows/ci.yml). It checks that every change headed for `develop` or `main` installs, typechecks, passes the full test suite and builds.

It **only validates code**:

- It does not deploy. Vercel deploys through its own Git integration, unchanged.
- It uses no secrets.
- It never connects to a real database.

## When it runs

| Event | Branches |
|---|---|
| Pull request opened, updated or reopened | targeting `develop` or `main` |
| Push | `develop`, `main` (including merges) |
| Manual | **Actions → CI → Run workflow** (`workflow_dispatch`), on any branch |

A newer push to the same pull request or branch cancels the run still in progress for the older commit.

## Environment

- **Runner:** `ubuntu-latest`, 30-minute limit.
- **Node.js:** `22.x`, the latest Node 22 release.
  - `apps/api` and `apps/web` declare `"node": "22.x"`.
  - The root declares `>=22.12.0`.
  - Vercel builds take Node 22 from the same `engines` field (see `DEPLOYMENT.md`).
- **Permissions:** `contents: read` only. Checkout does not keep the token (`persist-credentials: false`).
- **Actions:** only official GitHub actions, each pinned to a release commit SHA (version in a comment):
  - `actions/checkout` v7.0.1
  - `actions/setup-node` v7.2.0
  - `actions/cache` v6.1.0

## Steps

| Step | Command | What it does |
|---|---|---|
| Install dependencies | `npm ci` | Clean install from the root `package-lock.json`; npm's download cache is keyed on that lockfile. |
| Typecheck | `npm run typecheck` | Builds `packages/shared`, then `tsc --noEmit` in shared, api and web. |
| Download the MongoDB test binary | `MongoBinary.getPath()` in `apps/api` | Fetches the pinned MongoDB binary once (or takes it from the cache), so the parallel test files don't race to download it. |
| Test | `npm test` | Builds shared, then `vitest run` in shared, api and web. This is the full suite; nothing is skipped. |
| Build | `npm run build` | Production build of shared, then api, then web (the web build includes its own typecheck and the PWA service worker). |

Install, typecheck, test and build are the root scripts in `package.json`. The only command the workflow defines itself is the binary download, which prepares the tests and checks nothing.

## Database safety

- **The API tests** start a throwaway MongoDB with `mongodb-memory-server` (`apps/api/src/test/helpers.ts`, plus the script tests), using a one-node replica set because bookings use transactions.
- **`apps/api/vitest.config.ts`** sets `MONGODB_URI` to an empty string for every test, so no test can reach a real cluster.
- **The MongoDB binary** is downloaded by its own step before the tests. Its version is pinned in `apps/api/package.json` (`config.mongodbMemoryServer.version`). It is stored in `MONGOMS_DOWNLOAD_DIR` and cached between runs.
  - Without that step, several test files start at once and race to download it, failing with `UnableToUnlockLockfileError`.
- **No `.env` file exists in CI**, and the workflow sets no database variables. `config/env.ts` loads `.env` only if it exists.

## Reading a failed run

1. Open the pull request and find **CI / Typecheck, test and build** in the checks list. Select **Details**. You can also go to the repository's **Actions** tab → **CI** and pick the run.
2. The failed step is marked with a red cross: Install dependencies, Typecheck, Test or Build. Expand it to see the log.
3. Reproduce it locally from the repository root with the same command:
   - `npm ci`
   - `npm run typecheck`
   - `npm test`
   - `npm run build`

   Node 22 is required.
4. Vitest prints each failing test with its file. To run one workspace, use `npm test -w @bookmyboxcricket/api` (or `/web`, `/shared`).

## Re-running

- On the run page, use **Re-run jobs → Re-run failed jobs**, or **Re-run all jobs**. Use this for a flaky download or runner problem.
- To re-run with code changes, push a new commit to the branch; the pull request starts a fresh run.
- To run it on demand, use **Actions → CI → Run workflow** and choose the branch.
- With the GitHub CLI: `gh run list --workflow ci.yml`, then `gh run rerun <run-id> --failed`.

## Adding checks later

- **A new command:**
  1. Add it as a root `package.json` script first, so CI and developers run the same thing.
  2. Add a named step after the related one, e.g. `- name: Lint` / `run: npm run lint`.
- **Independent or slow checks** (end-to-end tests, for example) belong in a separate job in the same file. That way they run in parallel and report on their own.
- **Keep the safety rules:**
  - `permissions: contents: read` unless a step truly needs more.
  - No production secrets or database URIs.
  - No deployment steps.
  - Pin any new action to a full commit SHA.
- **Requiring CI before merging:** set this up in branch protection (Settings → Branches) for `develop` and `main`, with **CI / Typecheck, test and build** as a required check. Do this only after the workflow has run green on GitHub. It is intentionally not configured yet.
