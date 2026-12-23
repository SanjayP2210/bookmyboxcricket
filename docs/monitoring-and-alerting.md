# Monitoring, logging and alerting

What BookMyBox reports about its own health today, what to connect to it, and what is still missing. Status words are defined in [production-launch-checklist.md](./production-launch-checklist.md#status-words-used-throughout-this-document-set).

**Nothing external is connected.** No monitoring account, alert or error-tracking service was created or configured. Prices and plan limits of third-party services below are from general knowledge and change often: **check each service's current pricing and terms** before choosing.

## 1. Summary

| Area | Status |
|---|---|
| Liveness and readiness endpoints | **Implemented**, **verified locally** (automated tests). |
| Structured JSON logging with request ids | **Implemented**, **verified locally**. |
| No personal data in error logs (query strings removed) | **Implemented**, **verified locally**. |
| CSP violation collector | **Implemented**, **verified locally** (real browser, local). |
| Uptime monitor | **Not implemented**. Requires an account (approval A4). |
| API error tracking and alerting | **Not implemented**. |
| Frontend (browser) error reporting | **Not implemented**. |
| Database monitoring and alerts | **Requires manual verification** (Atlas settings). |
| Vercel deployment notifications | **Requires manual verification**. |
| Alert routing (who is told, how) | **Not implemented**. |

## 2. Health endpoints

| URL | Touches the database | Answers | Use it for |
|---|---|---|---|
| `GET /api/v1/health/live` | No | Always `200` `{"status":"ok", ...}` | "Is the process answering?" A platform restart check. Never fails because of the database. |
| `GET /api/v1/health/ready` | Yes: a real `ping`, 3 s limit | `200` `"status":"ok","database":"connected"`; **`503`** `SERVICE_UNAVAILABLE` if the database does not answer | **Uptime monitors and alerts.** The status code alone is enough. |
| `GET /api/v1/health` | Waits for a connection attempt | **Always `200`**, with `"status":"ok"` or `"degraded"` and the database state | The app's own header status badge. **Do not alert on its status code.** |

**Why `/health` still returns 200 when degraded.** The web app's connection indicator treats any `200` from `/health` as "the API is reachable". If it returned `503` during a database outage, every user would be shown "offline" although the API is up and could explain the problem. So `/health` keeps its behaviour, and monitors use `/health/ready`. (If you must monitor `/health`, check for the text `"status":"ok"`.)

All three need no sign-in, are marked `no-store`, and return no business data. *(Verified locally. On production: Requires manual verification after deploy; see checklist I1 to I3.)*

## 3. Logs

### Format

Every server log line from the API's error path is **one JSON object**, so Vercel's log search (and any log drain) can filter by field:

```json
{"level":"error","time":"2026-12-22T10:18:03.538Z","event":"api.request_failed","requestId":"a95d5081-…","vercelId":"bom1::…","method":"GET","path":"/api/v1/customers","status":500,"code":"INTERNAL_ERROR","userId":"…","tenantId":"…","error":{"name":"MongoServerError","message":"…","stack":"…"}}
```

Every API response carries `X-Request-Id`; the same value is in the log lines for that request. A user who reports a problem can send the id from the response header (or the time and page), and the log line is found by searching the id.

### Events

| `event` | Level | When | Notes |
|---|---|---|---|
| `api.request_failed` | error | A request ended in a 5xx | Includes the error; no stack for deliberate errors such as "database unreachable". |
| `api.rate_limited` | warn | A request was answered `429` | A burst of these on `/auth/login` is the sign of password guessing. |
| `db.connection_failed` | error | The API could not reach the database | Check Atlas Network Access, cluster status and the connection string. |
| `csp.violation` | warn | A browser reported a Content-Security-Policy violation | Only once a CSP header is set. See [security-headers-and-csp.md](./security-headers-and-csp.md). |

Other messages (start-up, database connect and disconnect) are still plain text.

### What is never logged

Request bodies, headers and cookies; passwords, tokens and connection strings; **query strings** (the customer, user and booking lists put search terms such as phone numbers and email addresses there: this was a real leak in the previous error handler, now fixed and tested); IP addresses. Ids (user, business, request) and the path are logged. Error messages from the database driver can occasionally contain a value from the failing query, so treat logs as confidential.

### Finding things in Vercel

Dashboard → the project → **Logs**. Filter by text such as `api.request_failed`, a `requestId`, a path, or `level`. Vercel keeps runtime logs only for a limited time that depends on the plan *(check yours: it can be as short as an hour on the free plan)*. If incidents will be investigated days later, send logs to a log service (section 5).

## 4. What to alert on

| # | Alert | Condition | Severity | First step |
|---|---|---|---|---|
| 1 | API not ready | `/api/v1/health/ready` is not `200` for 2 checks in a row (2 to 6 minutes) | **Critical**, tell someone now | Atlas: cluster up? Network Access? Then Vercel: latest deployment. |
| 2 | Site unreachable | The home page or `/api/v1/health/live` fails from outside | **Critical** | Vercel status; the latest deployment; DNS is not involved on `vercel.app`. |
| 3 | A published website is down | `/sites/<a known slug>` is not `200` | High | Check that it is still published; `api/v1/public/websites/<slug>`. |
| 4 | Error burst | Many `api.request_failed` lines in 10 minutes (for example 5 or more) | High | Open one: the `error.message` and `path`. |
| 5 | Sign-in abuse | Many `api.rate_limited` on `/auth/login` in 10 minutes | Medium | Likely guessing; the limits already hold. Look for one address. |
| 6 | Failed deployment | A production build fails | High | Vercel build log. |
| 7 | Database health | Atlas: connections near the limit, CPU high, replication lag, disk, a primary election | High | Atlas alerts (free); scale or investigate. |
| 8 | Backup failure | Atlas: a snapshot fails or is overdue | High | Atlas → Backup. |
| 9 | Certificates | (Only with a custom domain) expiry within 14 days | Medium | Not applicable on `vercel.app`. |
| 10 | CSP violation spike | Sudden rise in `csp.violation` after a deploy (once a CSP is on) | Low to medium | The new code loads something the policy does not allow. |

Decide, before launch, **who** receives each alert and **how** (email, phone call, chat), and who covers when the first person is away.

## 5. Services to consider

Choose one tool per row. Free plans are usually enough for a first launch; their terms may restrict commercial use, so read them. *(Prices, limits and plan names: check the vendor's current page.)*

| Need | Options | Free or paid |
|---|---|---|
| **Uptime and keyword checks** (alerts 1 to 3) | **Better Stack** (Uptime), **UptimeRobot**, **Pingdom**, **Checkly** | Better Stack and UptimeRobot have free tiers with a handful of monitors and a few minutes' check interval; phone-call alerts and faster checks are typically paid. UptimeRobot's free plan has been restricted to non-commercial use: read its current terms. |
| **API and browser error tracking** (alert 4) | **Sentry** (JavaScript and Node SDKs), **Highlight**, **Better Stack Errors** | Sentry has a free single-developer plan with a monthly event limit; teams and higher limits are paid. Needs a new dependency in both apps and scrubbing of sensitive fields: a decision for you. |
| **Log retention and search** | Vercel Logs (built in), a **log drain** to **Axiom**, **Better Stack Logs** or **Datadog** | Vercel's built-in retention is short, and drains are typically on paid Vercel plans *(check)*. Axiom and Better Stack have free tiers. |
| **Database** (alerts 7, 8) | **Atlas alerts** (built in), **Atlas Performance Advisor / Query Profiler** | Alerts are free. Performance Advisor and Profiler need dedicated tiers (M10 and up) *(check)*. |
| **Deployments** (alert 6) | **Vercel notifications** (email, Slack, webhook) | Built in; check what your plan includes. |
| **Web performance** | **Vercel Speed Insights / Web Analytics** | Limited free allowance *(check)*. Optional. |
| **Cron-style jobs** (none today) | **Healthchecks.io** | For a future scheduled orphan-image cleanup or backup job. |

**A reasonable minimum for launch:** one uptime monitor on `/api/v1/health/ready` (keyword or status check) plus the home page and one published site, Atlas alerts on, Vercel failure notifications on, and a Sentry-class error tracker for the API and browser. Everything else can follow.

## 6. Hosting terms

Vercel's free ("Hobby") plan is intended for personal, non-commercial use *(check the current terms)*. A product with paying customers normally needs a paid plan. This has not been checked against your account; it is listed as a launch item. See also the hosting note in the project's memory: **do not buy or change a plan without approval**.

## 7. What a browser error looks like today

Nothing is reported. A crash in a visitor's or user's browser shows the app's error page (`RouteErrorPage`) and leaves no trace on the server. To fix this, add an error tracker (section 5) or, for a minimal version, an endpoint like the CSP collector that logs a few scrubbed fields. Neither is implemented.

## 8. Quick runbook

| Symptom | Likely cause | Look at |
|---|---|---|
| `/health/ready` is `503` | Database unreachable | Atlas cluster state and Network Access; `db.connection_failed` log lines |
| `/health/live` fails | The function is not running or the deploy is broken | Vercel → Deployments, build and function logs |
| Users see "Something went wrong" on one page | A 5xx on one endpoint | Log lines with that `path`; the user's `X-Request-Id` |
| Many "Too many attempts" complaints | A user hit the sign-in limit, or someone is guessing | `api.rate_limited` lines; the limits are in `auth.config.ts` |
| Images fail on public sites | Cloudinary or transformations | The browser Network tab; [production-readiness.md](./production-readiness.md#3-cloudinary-readiness) |
