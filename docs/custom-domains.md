# Business website hostnames

Each business website can be given its own hostname: one name directly under the platform's root domain, such as `boundarybox.bookmybox.in`. The website stays reachable at `/sites/<slug>` on the admin domain as well.

## Current status

- **Production runs on Vercel's default domain, `https://bookmyboxcricket.vercel.app`.** It stays the admin app, and business websites are served at **`https://bookmyboxcricket.vercel.app/sites/<slug>`**.
- **Hostname-based websites are disabled.** `PUBLIC_SITE_ROOT_DOMAIN` is not set, so no host is treated as a business website and the platform cannot assign hostnames. The application support is built and tested, and switches on only when the variable is set.
- **No custom domain is owned or configured.** `bookmybox.in` in this document is only an example; it is not purchased. None of the DNS or Vercel steps below have been done, and none should be without approval.
- `vercel.app`, and any name under it, is refused as the root domain. The next section explains why.

## Why the default vercel.app domain cannot host business subdomains

The application refuses `PUBLIC_SITE_ROOT_DOMAIN=vercel.app` and `PUBLIC_SITE_ROOT_DOMAIN=bookmyboxcricket.vercel.app`: the API does not start, and the web build fails, with a clear message. Reasons:

- **`vercel.app` is shared by every Vercel customer.** Each project gets names directly under it, such as `bookmyboxcricket.vercel.app`. With `vercel.app` as the root, the platform's own deployment would look like a business website named `bookmyboxcricket`. The admin app would be replaced by a "website not available" page, and sign-in and the admin API would be blocked.
- **No subdomains under the project's name.** To my knowledge, Vercel does not let a project add a wildcard such as `*.bookmyboxcricket.vercel.app`, or nested names such as `boundarybox.bookmyboxcricket.vercel.app`, and the DNS of `vercel.app` cannot be edited. Wildcard business subdomains need a domain the platform owns and controls. Check this against Vercel's current documentation before relying on it.
- **Separate `*.vercel.app` names per business are not supported.** Each business could get its own alias, such as `boundarybox-bookmybox.vercel.app`. But those names:
  - sit at the same level as the platform's, not under a common root;
  - are first-come across all of Vercel, unbranded, and added by hand for each business.

  The current rule (one name under one root domain) cannot serve them. Supporting them would be a different routing design (an approved list of individual hosts), which has not been approved or built.
- **Preview deployments** use other `vercel.app` names, protected by Vercel Authentication. Hostname websites do not apply to them; `/sites/<slug>` works there as on production.
- **Branding and search:** until a custom domain exists, business websites appear under the platform's address (`/sites/<slug>`), not their own name.

To enable hostname websites later:
1. Buy a domain.
2. Choose option A or B below.
3. Set `PUBLIC_SITE_ROOT_DOMAIN` and redeploy.

Each step needs approval. `bookmyboxcricket.vercel.app` keeps working throughout, because it is never under the new root.

## How it works

1. A Platform Admin assigns a hostname on **Platform → Websites → (website) → Hostname**. The API accepts only `<name>.<root domain>`:
   - not the root domain itself;
   - not a reserved name: `www`, `api`, `admin`, `app` and the rest of `RESERVED_WEBSITE_SLUGS` in `packages/shared/src/websites.ts`;
   - no deeper subdomains (`a.b.bookmybox.in`) and no external domains (`sixers.in`);
   - the name follows the website-address rules: 3–40 characters, lowercase letters, digits and single hyphens.

   Hostnames are unique, enforced by the API and by a unique database index. Saving one only records it.
2. A visitor opens `https://boundarybox.bookmybox.in`. Vercel serves the same web app as on every other domain of the project.
3. The web app sees that it is on a business hostname and renders only the public website. It has no admin routes, sign-in, service worker or install prompt on that host, whatever the path.
4. The web app calls `GET /api/v1/public/site` on its own host. The API reads the host (`X-Forwarded-Host` behind Vercel's proxy, otherwise `Host`), looks up the website with exactly that hostname, and returns its **published snapshot**. If the website is unknown, unpublished or suspended, or its business is suspended, the API returns the same 404, which the page shows as "This website is not available".
5. On a business hostname the API answers exactly four paths: `/api/v1/public/site` (the website), `/api/v1/public/site/reviews` (**GET** the approved customer reviews, **POST** a new one: visitors can leave a review without an account, and it waits for the business to approve it; see [website-reviews.md](./website-reviews.md)), `/api/v1/health` and `/api/v1/csp-report`. Everything else (sign-in, admin, moderation of reviews, platform and slug lookups, including `/public/websites/<slug>/reviews`) returns 404 there. `/public/site/reviews` also returns 404 on the admin domain, on the root domain itself and while no root domain is configured. Like the website, the review list is `Cache-Control: private` with `Vary: Host, X-Forwarded-Host`, and review submissions are rate limited per client address and host.

### Security notes

- **No tenant id from the client.** The host only selects which *published* website is shown, and that data is public anyway. A forged `Host` or `X-Forwarded-Host` on a direct API call can only fetch another public website. It can never reach drafts, private data or a session.
- **Sessions stay on the admin domain.** The session cookie is host-only (no `Domain` attribute), so it is never sent to business hostnames. Sign-in is also blocked on those hosts.
- **Caching.** `/public/site` returns `Cache-Control: private, max-age=0, must-revalidate` and `Vary: Host, X-Forwarded-Host`, so no shared cache can serve one business's website on another's hostname.
- **No CORS changes.** Each business hostname calls the API on its own origin through the existing `/api/v1/*` rewrite, so `CORS_ORIGINS` stays as it is.

## Environment variable

| Name | Where | Value |
|---|---|---|
| `PUBLIC_SITE_ROOT_DOMAIN` | Vercel project (Production; Preview only if wanted), both services | The root domain, e.g. `bookmybox.in`: a bare domain with no scheme, port or path. |

- The **web build** bakes it into the bundle (`vite.config.ts`), and the **API** reads it at runtime. After setting or changing it, **redeploy** so both pick it up.
- It is not a secret. The API refuses to start if the value is invalid.
- Unset: no host is treated as a business hostname, and the platform cannot assign hostnames (removing one still works).
- `TRUST_PROXY` must stay `true` on Vercel (the default there), so the API reads the visitor's host from Vercel's `X-Forwarded-Host`.

## Vercel and DNS setup (manual; needs account access and your approval)

Nothing in `vercel.json` needs to change: its rewrites already apply to every domain of the project (`/api/v1/*` goes to the API, everything else to the web app).

### Option A: wildcard domain (recommended: every new hostname works at once)

Vercel issues a wildcard certificate only when the domain uses **Vercel's nameservers**. This changes who hosts DNS for the whole domain, so plan it with whoever manages `bookmybox.in`, including its email (MX) records.

1. In Vercel, open the project, then **Settings → Domains → Add**, and enter `*.bookmybox.in`. Vercel will ask you to move the domain to its nameservers.
2. At the domain registrar, set the nameservers to the ones Vercel shows (typically `ns1.vercel-dns.com` and `ns2.vercel-dns.com`).
3. In **Vercel → Domains → bookmybox.in → DNS records**, recreate every existing record first: MX, TXT (SPF, DKIM, DMARC, verification) and any others. Otherwise email and other services stop working when the nameservers switch.
4. Keep the admin app on its own host. For example, add `app.bookmybox.in` (or the apex `bookmybox.in`) as a domain of the same project. `app`, `admin`, `www` and `api` are reserved, so they can never become business hostnames.
5. Wait until Vercel shows the wildcard domain as **Valid Configuration** with a certificate issued.
6. Set `PUBLIC_SITE_ROOT_DOMAIN=bookmybox.in` and redeploy.

### Option B: one subdomain at a time (no nameserver change)

If moving the nameservers is not acceptable:

1. For each business, add `boundarybox.bookmybox.in` as a domain of the project in **Settings → Domains**.
2. At the current DNS provider, add a `CNAME` record from `boundarybox` to `cname.vercel-dns.com` (or the exact target Vercel shows).
3. Vercel issues a certificate for that single hostname.
4. Set `PUBLIC_SITE_ROOT_DOMAIN=bookmybox.in` once and redeploy.

The cost is a manual DNS and Vercel step for every new hostname, before it works.

### HTTPS

- Vercel provides and renews certificates automatically: a wildcard certificate with option A, one per hostname with option B. A hostname works over HTTPS only after its certificate is issued.
- Vercel redirects HTTP to HTTPS.
- There is no app-side certificate handling, and no external custom domains (e.g. `www.sixersarena.in`) yet. The API rejects them.

### Verify after setup

1. On the platform, assign `boundarybox.bookmybox.in` to a **published** website.
2. Open `https://boundarybox.bookmybox.in`. It should show that website, with its title in the tab.
3. Open `https://boundarybox.bookmybox.in/login`. It should still show the website, not the sign-in page.
4. Run `curl -s -o /dev/null -w '%{http_code}\n' https://boundarybox.bookmybox.in/api/v1/auth/me`. It should print `404`.
5. Open `https://unknown-name.bookmybox.in`. It should show "This website is not available". (With option B, an unconfigured name has no DNS record, so it does not resolve at all.)
6. The admin domain should work as before, including `/sites/<slug>`.

## Local testing

Browsers resolve every `*.localhost` name to this machine, and Vite allows `.localhost` hosts. So no hosts-file edits are needed.

1. Use a **local** database (see the seed script `npm run db:seed:demo-websites -w @bookmyboxcricket/api`, which refuses anything but localhost). Never point local testing at production.
2. Start both apps with the root set to `localhost`, for example in your local `.env`:

   ```
   PUBLIC_SITE_ROOT_DOMAIN=localhost
   ```

   then run `npm run dev`.
3. Sign in at `http://localhost:5173` as a Platform Admin. Assign `boundarybox.localhost` to a published website (Platform → Websites → website → Hostname).
4. Open `http://boundarybox.localhost:5173`. The Vite proxy keeps the original `Host`, so the API resolves it the same way it would `boundarybox.bookmybox.in`.
5. Without a browser, call the API with a custom `Host` header:

   ```bash
   curl -H "Host: boundarybox.localhost" http://localhost:4000/api/v1/public/site      # 200 + the website
   curl -H "Host: unknown.localhost"     http://localhost:4000/api/v1/public/site      # 404
   curl -H "Host: boundarybox.localhost" http://localhost:4000/api/v1/auth/me          # 404 (blocked on site hosts)
   ```

`localhost` is accepted as a root domain for development only; a production root must be a real domain.
