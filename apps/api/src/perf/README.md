# API performance benchmark

A repeatable benchmark for the REST API. It never touches a real database.

## Safety

- Runs against a throwaway **in-memory MongoDB replica set** (`mongodb-memory-server`), started and stopped by the script.
- `env-guard.ts` blanks `MONGODB_URI` before any application module loads (the root `.env` cannot re-set it), and
  `assertSafeToRun` refuses to start in production/Vercel, with a configured database address, or against a non-loopback host.
- Seed users are synthetic (`*@bench.test`, `*@noise.test`) with a fixed throwaway password; nothing is read from or sent to
  any external service. Result files hold timings and synthetic response bodies only, no secrets.
- Excluded from the production build (`tsconfig.build.json`) and run only by hand (`npm run perf`).

## Run

```bash
# from the repository root
npm run build -w @bookmyboxcricket/shared
npm run perf -w @bookmyboxcricket/api -- --label before --out ../../perf-results/before.json --bodies ../../perf-results/bodies-before
# change code, then:
npm run perf -w @bookmyboxcricket/api -- --label after --out ../../perf-results/after.json --bodies ../../perf-results/bodies-after
npm run perf -w @bookmyboxcricket/api -- --compare ../../perf-results/before.json ../../perf-results/after.json
```

Options: `--legacy-balances` (seed bookings without the stored balance), `--scale small|default` (default: 4 businesses, 25k bookings in the main one), `--samples N` (100), `--rtt-ms N`
(simulate a remote database round trip with a delay proxy), `--concurrency`/`--concurrent-requests`, `--only <id fragment>`,
`--skip-profile|--skip-concurrency|--skip-writes`, `--anchor YYYY-MM-DD`. Keep result files outside version control.

## What it reports

- Sequential p50/p95/p99, response bytes, DB commands per request and the longest chain of sequential commands.
- MongoDB profiler pass: documents/keys examined versus returned, collection scans and in-memory sorts.
- Concurrent load (p50/p95/p99, requests per second), the mobile dashboard's parallel calls, and the write paths.
- A 94-case permission and tenant-isolation matrix (statuses must match between runs; isolation cases are asserted), a
  money-consistency check after the writes, and a hash of every response so an optimisation can be proven to change no answer
  (timestamps written by the login benchmark and random CSRF tokens legitimately differ between runs).

The load generator shares the API process and the database is in memory on the same machine, so use the numbers to compare
runs, not as absolute production latency.
