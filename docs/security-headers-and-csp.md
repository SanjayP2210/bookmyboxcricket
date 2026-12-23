# Security headers and Content-Security-Policy

What the app sends today, what to add, a Content-Security-Policy (CSP) that was tried against the real screens, and how to roll it out without breaking anything. Status words are defined in [production-launch-checklist.md](./production-launch-checklist.md#status-words-used-throughout-this-document-set).

**Nothing here was applied to production.** `vercel.json` was not changed. The header values are ready to paste once you approve (A3 in the launch checklist).

## 1. Summary

| Item | Status |
|---|---|
| Report collector `POST /api/v1/csp-report` | **Implemented**, **verified locally** (automated tests and a real browser). |
| CSP policy for the web app (report-only) | **Implemented** as text in this document; **verified locally**: 0 violations across 42 screens and steps in Chromium on a production build. |
| `eval` removed from the web app (Zod fast path) | **Implemented**, **verified locally** (a CSP found it; a mutation check proved the fix). |
| `Content-Security-Policy-Report-Only` header on production | **Requires production configuration** (edit `vercel.json`, deploy). |
| Enforcing CSP | **Not implemented**: only after a period of clean reports. |
| `Permissions-Policy` | **Not implemented** (recommended; value below). |
| Real Cloudinary upload under the policy | **Requires manual verification** (never run; uploads go to `api.cloudinary.com`). |
| Safari and Firefox behaviour | **Requires manual verification**. Only Chromium was tested. |

## 2. What production sends today

Observed on 2026-12-22 with two read-only requests to the public URL (no change made):

| Header | Web pages (`/`) | API (`/api/v1/*`, set by Helmet) |
|---|---|---|
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` (added by Vercel) | `max-age=31536000; includeSubDomains` |
| `X-Content-Type-Options` | `nosniff` | `nosniff` |
| `X-Frame-Options` | `DENY` | `SAMEORIGIN` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | `no-referrer` |
| `Content-Security-Policy` | **none** | strict (`default-src 'self'`, `frame-ancestors 'self'`, …) |
| `Permissions-Policy` | **none** | none |
| `Cross-Origin-Opener-Policy` | none | `same-origin` |
| `Cross-Origin-Resource-Policy` | none | `same-origin` |

So the API is already well covered. The gap is the **web pages**: no CSP and no Permissions-Policy. (The API's responses are JSON, so a page-level CSP does not apply to them anyway.)

## 3. Evaluation, header by header

| Header | Recommendation | Notes |
|---|---|---|
| **Content-Security-Policy** | Add, **report-only first**, enforce later (sections 4 to 6). | The biggest missing protection: it limits what a script-injection bug could do. The app has no `dangerouslySetInnerHTML` or `eval`; the policy is a second layer. |
| **X-Content-Type-Options** | Keep (`nosniff`). | Already set. |
| **Referrer-Policy** | Keep (`strict-origin-when-cross-origin`). | Already set. Public pages also set `referrerPolicy="no-referrer"` on images. |
| **Strict-Transport-Security** | Keep what Vercel sends. Do not add your own. | Vercel already sends a two-year policy with `preload`. Submitting a domain to the browser preload list is a separate, hard-to-reverse decision; not needed. |
| **Frame protection** | Keep `X-Frame-Options: DENY`; add CSP `frame-ancestors 'none'` **when the policy is enforced**. | `frame-ancestors` is ignored in a report-only policy, so it is not in the report-only value below. Nothing in the app embeds or is embedded. |
| **Permissions-Policy** | Add: `camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()` | The app uses none of these (checked: it uses only the clipboard, a service-worker message and blob downloads). Clipboard is left alone because the "copy link" button needs it. |
| **Cross-Origin-Opener-Policy** | Optional: `same-origin` | The app opens no popups and uses no pop-up sign-in. **Not tested**; low value for a first step. |
| **Cross-Origin-Embedder-Policy** | **Do not add.** | It would block Cloudinary images unless Cloudinary sends the matching headers. |
| **Cross-Origin-Resource-Policy** | Not needed for pages. | The API already sends `same-origin`. |
| **X-XSS-Protection** | Do not add. | Obsolete; can cause problems in old browsers. |

## 4. The policy

Report-only value for the **web** service (one line when pasted; shown wrapped here):

```
default-src 'self';
script-src 'self';
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob: https://res.cloudinary.com;
media-src 'self' blob: https://res.cloudinary.com;
font-src 'self' data:;
connect-src 'self' https://api.cloudinary.com;
manifest-src 'self';
worker-src 'self';
object-src 'none';
base-uri 'self';
form-action 'self';
report-uri /api/v1/csp-report
```

| Directive | Why |
|---|---|
| `default-src 'self'` | Everything not listed below must come from the app's own origin. |
| `script-src 'self'` | The built page has one module script and **no inline script**. No `'unsafe-inline'` and **no `'unsafe-eval'`**. |
| `style-src 'self' 'unsafe-inline'` | The CSS is one file, but React `style=` attributes and the chart library write inline styles, which this directive governs. Removing `'unsafe-inline'` would need nonces or hashes for every one: not worth the risk now. Inline *styles* are a much smaller risk than inline scripts. |
| `img-src … https://res.cloudinary.com` | Business images are served from Cloudinary. `data:` and `blob:` cover small embedded images and previews. |
| `media-src 'self' blob: https://res.cloudinary.com` | Business videos are played from Cloudinary (`<video>`). Without it `default-src 'self'` blocks them; `blob:` covers the local preview the browser makes to read a video's length before upload. |
| `font-src 'self' data:` | The app ships no web fonts today; `data:` is a harmless allowance for embedded ones. |
| `connect-src 'self' https://api.cloudinary.com` | API calls are same-origin. The browser uploads images **directly** to `api.cloudinary.com`. |
| `manifest-src`, `worker-src 'self'` | The installable app's manifest and its service worker (`/sw.js`). |
| `object-src 'none'`, `base-uri 'self'`, `form-action 'self'` | Standard hardening. The app uses no plugins, no `<base>` and only same-origin forms. |
| `report-uri /api/v1/csp-report` | Where browsers send violations (section 5). |

**Why `report-uri` and not `report-to`.** Chromium uses `report-to` (the newer Reporting API) in preference to `report-uri` when both are present, and in testing here those reports did **not** arrive from a headless browser within 100 seconds, while `report-uri` arrived in 3 seconds. Firefox and Safari use `report-uri`. `report-uri` is older but is delivered by every major browser and is the one that was verified. (`report-to` can be added later with a `Reporting-Endpoints` header if it is ever needed.)

### What was found while testing it

| Finding | Action |
|---|---|
| The first run reported **`script-src` blocked `eval`** on every public website page: 70 reports. The cause was Zod, which compiles faster parsers with `new Function`. Under an enforced policy it would have fallen back silently but reported a violation on every public page view. | **Fixed** in the app: Zod is configured without code generation (`apps/web/src/lib/zod-config.ts`). A mutation check showed 3 `new Function` calls per parse without the setting and 0 with it, and a test guards it. **The policy was not loosened.** |
| After the fix: **0 violations** across 42 screens and steps (see below). | None needed. |

The walk-through ran a production build behind a local server that sent the header above, in Chromium: the three public themes, the not-found page, the mobile menu; sign-in and forgot-password; as a business owner the dashboard, bookings, schedule, customers, facilities, payments, reports (with two CSV downloads), settings, profile, all seven website-editor tabs, the preview, and the publish dialog; as a Super Admin the platform pages, the website list and detail, the history page and the suspend dialog; the service worker registered and cached its files.

## 5. Collecting and reviewing reports

**The collector (implemented).** `POST /api/v1/csp-report` accepts the two formats browsers send (`application/csp-report` and `application/reports+json`), needs no sign-in, accepts at most 16 KB, allows 60 requests per minute per address, and always answers `204` with an empty body. For each violation it writes one log line:

```json
{"level":"warn","time":"…","event":"csp.violation","requestId":"…","documentUri":"https://bookmyboxcricket.vercel.app/sites/boundarybox","blockedUri":"https://evil.example.com/pixel.png","directive":"img-src","disposition":"report","sourceFile":null,"lineNumber":null}
```

URLs lose their query string and fragment (they can hold tokens or search terms): verified with a page opened at `?utm_source=…&secret=…` and an image URL with `?token=…`: none appeared in the log.

**Reviewing.** Vercel → project → **Logs** → search `csp.violation`. Group by `directive` and `blockedUri`. Ignore reports whose `blockedUri` is a browser-extension scheme (`chrome-extension`, `moz-extension`, `safari-web-extension`) or whose `documentUri` is a Vercel preview or the Vercel toolbar (`vercel.live`): they come from extensions and preview tooling, not the app. Vercel keeps logs briefly *(check your plan)*; if you cannot review within that time, send logs to a log service ([monitoring-and-alerting.md](./monitoring-and-alerting.md)).

**Limits.** The collector only logs; it stores nothing and sends nothing on. A noisy page can send several reports per view; the rate limit protects the database.

## 6. Rollout plan

1. **Deploy the code** that contains the collector and the Zod fix (they are harmless without a header).
2. **Add the header** (needs approval A3). In `vercel.json`, in the `web` service's `headers`, in the block whose `source` is `"/(.*)"`, add two entries next to the existing three:
   ```json
   { "key": "Content-Security-Policy-Report-Only", "value": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://res.cloudinary.com; media-src 'self' blob: https://res.cloudinary.com; font-src 'self' data:; connect-src 'self' https://api.cloudinary.com; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; report-uri /api/v1/csp-report" },
   { "key": "Permissions-Policy", "value": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" }
   ```
   Deploy. A report-only policy **cannot block anything**: the worst case is noise in the logs.
3. **Exercise the app on production**: the checklist in [production-launch-checklist.md](./production-launch-checklist.md#8-post-deployment-verification), including **a real image upload** (the one path not tested here) and the service worker. Open the site on at least one phone, in Safari and in Firefox.
4. **Watch for one to two weeks** of normal use. Expected result: no `csp.violation` lines other than extension noise.
5. **Fix or allow** whatever real violation appears. Allow a source only if you understand and want it.
6. **Enforce**: rename the header `Content-Security-Policy`, add `frame-ancestors 'none'` and (optionally) `upgrade-insecure-requests`, deploy, and keep the collector running for a while.
7. **Roll back if anything breaks**: remove the header and deploy, or promote the previous deployment. The header is the only thing involved.

## 7. Known limits and risks

- **Vercel preview deployments** inject the Vercel toolbar (scripts from `vercel.live`). On previews a report-only policy will report them; ignore or add that host for previews only. Production does not load it.
- **Browser extensions** inject scripts and styles and are reported as violations. They are noise.
- **Business-supplied links** (`https://` map, social and booking links) are ordinary links, not loaded resources, so they are not affected by the policy.
- **A future custom domain** needs no change here (policies use `'self'`), but the report endpoint `report-uri` is relative, so it stays on the same host.
- **`'unsafe-inline'` for styles** is a known, accepted weakness. Tightening it needs nonces or hashes, which Vercel's static hosting makes awkward; not planned.
- **Cloudinary transformations** (`f_auto,q_auto,w_…`) are on the same `res.cloudinary.com` host, so the policy needs nothing extra.
