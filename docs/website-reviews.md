# Customer reviews on business websites

Visitors to a published business website can rate the business and write a review without an account. A review waits
for the business to approve it; only approved reviews are ever public. The same Reviews section appears in every
website template and theme.

## Lifecycle

```
visitor submits ──► PENDING ──► APPROVED ◄──► HIDDEN
                       │            ▲
                       └──► REJECTED ┘ (a rejected review can still be approved later)
```

| From | A moderator can set |
|---|---|
| `PENDING` | `APPROVED`, `REJECTED` |
| `APPROVED` | `HIDDEN` |
| `HIDDEN` | `APPROVED` (shown as **Restore**) |
| `REJECTED` | `APPROVED` |

A review is never moved back to `PENDING`. **Delete** is separate and allowed in every status (it cannot be undone).
`HIDDEN` is the one status added to the suggested `PENDING | APPROVED | REJECTED`: it lets a business take an approved
review down and put it back without losing it. The rules live in `packages/shared/src/website-reviews.ts`
(`allowedReviewTransitions`) and are used by the API and the admin screen alike.

Approving, rejecting or hiding a review never needs a republish: reviews are read live. Only the *section* (on or off,
its position, heading and description) is part of the published website.

## Database: `website_reviews`

Model: `apps/api/src/modules/website-reviews/website-reviews.model.ts`.

| Field | Notes |
|---|---|
| `tenantId` | Business. Set by the server from the website the review was posted to. |
| `businessWebsiteId` | The website. Same. |
| `customerName` | 2–60 characters, plain text. The only personal data kept. |
| `rating` | Integer 1–5. |
| `review` | 3–1000 characters, plain text. |
| `status` | `PENDING` (default) · `APPROVED` · `REJECTED` · `HIDDEN`. |
| `approvedAt`, `approvedBy`, `rejectedAt`, `rejectedBy`, `hiddenAt`, `hiddenBy` | Who moderated and when (null until then). |
| `createdAt`, `updatedAt` | Timestamps. |

No IP address, e-mail, phone or user agent is stored with a review.

**Index (one, not unique):** `{ tenantId: 1, businessWebsiteId: 1, status: 1, createdAt: -1, _id: -1, rating: 1 }`
(`WEBSITE_REVIEWS_INDEX` in the model; default name `tenantId_1_businessWebsiteId_1_status_1_createdAt_-1__id_-1_rating_1`).
Every review query filters on the tenant and the website first, so one index serves all of them:

- the **public list** (status `APPROVED`, newest first). Its sort ends in `_id`, the tie-break that keeps the order stable
  when two reviews share a millisecond, so `_id` is part of the index: without it MongoDB reads every approved review and
  sorts them in memory to return one page;
- the **moderation list**, for one status, or for every status written as `status: { $in: [all four] }` (the same reviews),
  which MongoDB answers by merging one ordered index scan per status instead of sorting the whole business;
- the **duplicate check** and the **pending count**;
- the **counts and averages** (public and admin), because `rating` is the last key: they are answered from the index
  without reading a single review.

The queries are exported from the services (`approvedReviewsPage`, `approvedTotals`, `reviewListFilter`, `reviewListPage`,
`reviewSummaryGroups`, `duplicateReviewFilter`) and `website-reviews.query-plans.test.ts` asks MongoDB how each one runs, so
the index and the queries cannot drift apart unnoticed. Measured on a throwaway MongoDB with 3,000 reviews for the website
(750 per status) and 3,000 for another business, index keys and documents examined:

| Query | Before (`{tenantId, businessWebsiteId, status, createdAt}`) | Now |
|---|---|---|
| Public list, page 1 (6 reviews) | 750 keys, 750 documents, in-memory sort | **6 keys, 6 documents** |
| Public list, page 10 | 750 / 750, in-memory sort | **60 keys, 6 documents** |
| Moderation list, one status (10 rows) | 750 / 750, in-memory sort | **10 / 10** |
| Moderation list, every status (10 rows) | 3,000 / 3,000, in-memory sort | **13 keys, 10 documents** (merge of 4 scans) |
| Public count and rating sum | 750 keys, 750 documents | 750 keys, **0 documents** |
| Admin summary | 3,000 keys, 3,000 documents | 3,000 keys, **0 documents** |
| Duplicate check (last 24 hours) | 45 keys, 40 documents | 45 keys, 40 documents (unchanged) |

The duplicate check was already bounded: the index is ordered by `createdAt` inside a status, so it reads only the last
day's reviews of the website, however many there are in total. (An earlier review note said it read every review; that came
from a measurement with a cutoff date years in the past, which matched everything.) The two summaries still visit one
index entry per review, so their cost grows with the number of reviews; reading only the index keeps that small, and a
business with tens of thousands of approved reviews would be the point at which to keep running totals instead.

The model is registered in `INDEXED_MODELS`, so `npm run db:check-indexes` reports it and `npm run db:indexes` creates it.
**Nothing creates it in production automatically**: production runs with `autoIndex` off, so it must be created by the
approved `db:indexes` run, **before the code is deployed** (see "Release" below and
[DEPLOYMENT.md](../DEPLOYMENT.md#customer-reviews-release-gate)). Without it everything still works, only slower once there
are many reviews.

## Permission

`website.reviews.manage`: view the review list and totals, approve, reject, hide, restore and delete. Owners and Admins
hold it, like the other `website.*` permissions; Facility Managers and Staff do not. It is one of the Website Builder
permissions, so when the platform switches the Website Builder off for a business it is withheld from every role and the
admin endpoints answer `403 WEBSITE_ACCESS_DISABLED`. Platform roles do not hold it (business routes need a business
session).

## API

All responses use the standard envelope. Errors: `400 VALIDATION_ERROR` (with field `details`), `404 NOT_FOUND`,
`409 CONFLICT`, `429 RATE_LIMITED` (with `Retry-After`).

### Public (no session, no CSRF)

| Endpoint | |
|---|---|
| `GET /public/websites/:slug/reviews?page=1&pageSize=6` | Approved reviews, newest first. `pageSize` ≤ 20. Data: `{ summary: { averageRating, totalReviews }, reviews: [{ customerName, rating, review, createdAt }] }`, plus pagination `meta`. `averageRating` has one decimal, or is `null` with no approved reviews. |
| `POST /public/websites/:slug/reviews` | Body `{ customerName, rating, review }` (plus the hidden `extraNotes` honeypot field, always empty from the form). Answers `201 { message }` with the thank-you text. The review is stored as `PENDING`. |
| `GET` / `POST /public/site/reviews` | The same two calls for the website of the request's own host (`boundarybox.bookmybox.in`); the host picks the website. |

**Business hostnames.** A business website on its own hostname calls the API on its own origin, and the site-host guard
lets that host reach exactly four paths: `/public/site`, **`/public/site/reviews`** (list and submit), `/health` and
`/csp-report`. The slug routes above, every moderation route and everything else answer `404` there, and
`/public/site/reviews` itself answers `404` on the admin domain, on the root domain and while no root domain is configured
(`PUBLIC_SITE_ROOT_DOMAIN` unset: hostname websites are off). The list is `Cache-Control: private` with
`Vary: Host, X-Forwarded-Host`, so no shared cache serves one business's reviews on another's host. The submission limits
below apply to it exactly as to the slug route, keyed on the host instead of the slug. All of this is covered by
`website-reviews.test.ts` ("a business website on its own hostname"). The current production address is
`/sites/:slug` on `bookmyboxcricket.vercel.app`; hostname websites are off there.

The website must be `PUBLISHED`, its business active and its **published page must have the Reviews section switched
on**; otherwise both calls answer `404`, exactly like an unknown address. The request body is strict: a `status`,
`tenantId`, `businessWebsiteId` or date is refused. The response is checked against `publicWebsiteReviewsSchema`, so
status, moderation fields and ids can never leave the server. Reading is `Cache-Control: public, max-age=0,
must-revalidate`.

### Business admin (session + CSRF on writes, `website.reviews.manage`, active tenant, Website Builder access on)

| Endpoint | |
|---|---|
| `GET /business/website/reviews?page&pageSize&status&search` | The business's reviews, newest first. `pageSize` ≤ 50. `search` matches name or text (literal, not a pattern). |
| `GET /business/website/reviews/summary` | `{ approved, pending, rejected, hidden, averageRating, distribution: { "1".."5" } }`; average and distribution count approved reviews. |
| `PATCH /business/website/reviews/:id/status` | `{ status: "APPROVED" \| "REJECTED" \| "HIDDEN" }`. `409` for a move the lifecycle does not allow, or if someone else changed the review first. |
| `DELETE /business/website/reviews/:id` | Deletes the review. |

The tenant comes only from the session. A review is always loaded by `_id` **and** `tenantId`, so another business's
review is `404`. Moderation is recorded in the audit log (`website.review_approved`, `_rejected`, `_hidden`,
`_deleted`, target type `website_review`) with the status change, never the review text.

## Website Builder

**Website → Homepage sections** lists **Customer reviews** with the other sections: switch it on or off and move it up or
down. A **Customer reviews** card sets the heading (default *What Our Customers Say*) and an optional description. The
choice is saved in the draft (`sections` entry `REVIEWS`, and `reviews: { heading, description }`) and frozen into the
published page when the business publishes. It starts **off**, and websites published before this feature are unchanged
until their business turns it on and publishes (a draft saved earlier reads with empty reviews settings and is not
reported as "unpublished changes"). In the admin preview the section shows its design only; it asks the server for
nothing and shows no made-up reviews.

**How it is stored.** The draft and the published snapshot always *read* with the review settings (the schemas fill in
the defaults), but they are *written* with them only for a business that uses reviews: the section is on, or it has a
heading or description of its own (`websiteUsesReviews`, `toStoredWebsiteConfig` and `toStoredPublishedContent` in
`packages/shared/src/websites.ts`). A business that never used them is stored exactly as before this feature, so the
release before it can still read that website, which is what keeps a rollback cheap (see "Rolling back"). A switched-off
section keeps its place and text once the business has used them; it goes back to the old form only when the business
removes both. A website that has not used reviews does not remember where its switched-off section sat: the editor puts
it back in its default place (after Testimonials), where a new website has it.

## Public website

One component draws the section for every design: `apps/web/src/features/public-site/reviews/ReviewsSection.tsx`
(data, states, pagination) with `ReviewFormDialog.tsx` (the "Write a Review" form, a modal built on the app's `Dialog`)
and `StarRating.tsx`. Only its look differs per template: `review-styles.ts` holds one class set per template, built on
the template's own `--site-*` variables, so brand colours apply. The three original themes use their existing class
tokens. A template needs no code of its own for reviews: `TemplateSite.tsx` draws the section wherever the business put
it. The page shows loading, error (with retry), empty ("No reviews yet…") and success states, and "Show more reviews"
loads further pages. Review text is rendered as text only.

**The form is keyboard and screen-reader friendly.** Each message is tied to its field (`aria-invalid`,
`aria-describedby`; the star group is a `radiogroup` with the same). After a failed attempt, locally or from the server,
focus moves to the first field with a problem (the first star for the rating) and a live region, spoken and not shown
(`aria-live="assertive"`), reads how many fields need attention and what is wrong with each. While a review is being sent
the live region says so, the form is marked busy, and the dialog **cannot be closed**: Escape is ignored (the shared
`Dialog` has an opt-in `locked` mode for this), the Cancel button is disabled, and a browser that closes the dialog anyway
(Chrome does after a second Escape with no interaction in between) has it shown again. The thank-you or the error is
therefore always seen. After sending, focus moves to **Close**; after a failure that is not a field's, to the Submit button.
Tests: `ReviewsSection.test.tsx` ("accessibility" and "closing while a review is being sent") and `Dialog.test.tsx`.

## Security

- **Moderation by default**: new reviews are `PENDING`; the public API cannot return anything else.
- **No client-supplied identity**: tenant and website come from the public address; strict bodies refuse extras.
- **Validation**: Zod on the server (the form uses the same schema). Names 2–60 and reviews 3–1000 characters, whole
  rating 1–5, control characters removed, HTML-looking text refused, at most one link per review.
- **Rate limits** (stored in MongoDB, so they hold across serverless instances; platform-wide settings in
  `review-submit-rate-limit.ts`): on top of the public API's 120 requests a minute per address, submissions are limited
  to 10 an hour per address per website, 30 an hour per address overall and 100 an hour per website. They are counted
  after validation, so a mistyped form costs nothing.
- **Inbox cap**: a website holds at most 200 `PENDING` reviews; beyond that, new ones are refused (`429`) until some are
  moderated.
- **Honeypot**: a hidden field people never fill; if it is filled the API answers as if the review was accepted and
  stores nothing.
- **Repeats**: the same name and text sent again within 24 hours is stored once.
- **Not claimed**: without a visitor identity (an account, a verified booking or e-mail) duplicate or fake reviews cannot
  be prevented completely, and several customers on one network share an address limit. Moderation is the real control.
- **CAPTCHA**: none exists in the project and none was added (it would need a provider and a key). The honeypot, limits
  and moderation are in place; a CAPTCHA check fits in `POST` handling right after validation in
  `website-reviews.controller.ts`.
- **XSS**: React escapes review text; the API refuses markup; nothing is rendered as HTML.
- **No admin data in public responses**; admin responses carry no moderator ids.

## Rolling back

**The problem.** The release before Customer reviews validates a website's draft and its published snapshot with strict
schemas that know neither the `reviews` setting nor the `REVIEWS` section, so it refuses any stored document that has
either: the Website Builder page fails to load (`400`) and a published website answers `404`. Nothing else about the
feature affects it: it never reads `website_reviews`; the new index is harmless to it; review moderation entries in the audit
log are business-scoped, which its platform activity list excludes, and it does not validate actions when reading.

**What was tested** (not just read): the release before reviews (`develop` at `8f497e1`, exported with `git archive` into a
scratch folder with its **own** old copy of `@bookmyboxcricket/shared`) was run as a second API against the same
throwaway in-memory MongoDB as this branch. Six businesses were created and used on the two releases, and the previous
release was probed (Website Builder page, preview, public page; after the downgrade also save and publish) at each stage:

| Business | Before any cleanup: previous release |
|---|---|
| Created, saved and published by the previous release | works |
| Opened the Website Builder on this release (draft auto-created) | works |
| Saved and published on this release, reviews left off | works (page and public site) |
| Reviews on, published, two approved reviews | **page `400`, public site `404`** |
| Reviews on in the draft only | **page `400`** |
| Reviews on and published, then switched off in the draft | page works, **public site `404`** (the live copy still has the section) |

Before the write-minimal storage described above, the first three rows broke too (page `400`, public site `404` for every
website opened or saved on this release); that was measured on the same setup and is why storage was changed. The last three
rows are what the tool below is for.

**Can a rollback keep the reviews section? No.** The previous release cannot parse it, so for as long as it runs the
section has to be **off** for those websites: the live page loses the section (the website itself stays up), and the
business cannot configure it. What is kept: every review (`website_reviews` is never touched, the previous release just
ignores it), the draft's review settings and the section's place (in the backup file), and the audit history. After rolling
forward the tool puts the settings back; a business that was republished in between must publish once more to show its
reviews again.

### The procedure

Nothing here runs automatically, and **none of it has been run against production**. Every step against a real database
needs explicit approval, `--expect <host/database>` so a wrong connection string is refused, and a person at the keyboard.
Run it from a trusted machine, with this repository checked out at the reviews release (the tool is not part of the
deployed application; it does not matter which release is live).

```powershell
$env:MONGODB_URI = '<connection string for the target>'     # remove it afterwards
$t = 'npm run db:website-reviews-compat -w @bookmyboxcricket/api --'
```

**Before rolling the application back (the reviews release is still live):**

1. **Confirm a usable Atlas backup** (see the production launch checklist, section 4). The tool does not replace one.
2. **See who is affected** (read-only): `& $t check --confirm --expect <host>/<database>`. It lists the websites the previous
   release cannot read, and which part (draft, live content, live source configuration), and the number of stored
   reviews. If it says every website is readable, skip to step 6.
3. **Export the backup** (reads only the database): `& $t export --confirm --expect <host>/<database> --out <file>`. Keep the
   file **outside the repository** and private: it holds website content, and the repository is public (the repo's
   `.gitignore` also excludes the usual names). It refuses to overwrite a file, writes a checksum, and reads the file back.
4. **Dry run**: `& $t downgrade --confirm --expect <host>/<database> --backup <file>`. It prints what it would change, per
   website, and changes nothing.
5. **Approval, then apply**: `& $t downgrade --confirm --expect <host>/<database> --backup <file> --apply`. It removes only the
   review settings and the section from those three parts (nothing else in them, and not `updatedAt`). It refuses unless
   the backup holds every website it is about to change exactly as it is now (a stale backup means export again), it skips,
   and reports, any website edited while it ran, and it ends by counting what is still unreadable.
6. **The gate**: `& $t check --confirm --expect <host>/<database> --require-compatible` must exit `0`.
7. **Now roll the application back** (Vercel: promote the last good deployment, or revert the release merge).
8. Check the previous release: sign in, open **Website**, open a published website.

**Rolling forward again:**

9. Deploy the reviews release.
10. `& $t restore --confirm --expect <host>/<database> --backup <file>` (dry run), then the same with `--apply`. It puts back
    the review settings and the section **in its place**, onto whatever the websites hold now, so edits made on the previous
    release are kept; a setting that is already there is not overwritten; the live copy is put back only if the website was
    **not published again** since the backup (otherwise it says so, and the business publishes once more).
11. Check **Website** and the public page of a business that used reviews; the stored reviews appear unchanged.

**If the application was rolled back first**, without steps 2 to 6: the businesses that use reviews fail on the previous
release until you run steps 2 to 6 (the tool works whatever release is live), and the others are unaffected.

### What it will not do

It never changes `website_reviews`, users, businesses, bookings, audit logs or indexes; never runs by itself (a deploy, the
application and a rollback never call it); never writes without `--apply`; refuses without `--confirm` and
`--expect`, inside Vercel, against a different database from the backup's, or with a backup that was altered
(checksum); and it will not overwrite an existing backup file. It does not write an audit entry (the database changes are
the backup file and the printed log, keep both). A preview deployment of the previous release that shares the production
database meets the same problem as a rollback and needs the same steps.

### Verified results

On the throwaway database, with the previous release's real code: after `downgrade --apply` the previous release read **and
saved and published** every one of the six businesses (all `200`), the gate printed `0 cannot be read`, and the two stored
reviews were still there. Rolled forward again with no edits in between, `restore` returned every document **byte for byte**
(no difference in value or in key order). With edits and republishing on the previous release in between (a changed tagline,
a published page), `restore` kept those edits, put the draft's review settings and section back, left the newer live copies
alone and said which businesses need to publish again. The tool's own tests (`website-reviews-compat.test.ts` in `scripts/`
and in `modules/websites/`) cover refusals, dry runs, stale backups, concurrent edits, idempotence and exact restoration; two
mutation checks (dropping the key-order step, dropping the edit guard) made them fail as they should.

### Limits

- Reviews cannot be shown while the previous release is live; that is inherent, not a gap in the tool. Keeping the section
  visible across a rollback would need a release that tolerates it deployed *before* the reviews release.
- Businesses that turn reviews on *after* the downgrade, on the reviews release, need the procedure again before another
  rollback. `check --require-compatible` is the gate every time.
- The harness that ran the previous release against the throwaway database lives outside the repository. To repeat it:
  `git archive` the previous release into a scratch folder, give it its own `node_modules` (junctions to this repository's)
  with its own built copy of `packages/shared`, and run its `create-app` on another port against the same throwaway MongoDB.

## Release

This feature changes the database in two ways: one new collection with one non-unique index (`website_reviews`, above), and
nothing else (no existing document is migrated or changed). It also has one API change visible to old data: the public
website response gains a `reviews` object (published pages written earlier read as `{ heading: null, description: null }`).

**Code deployment and index creation are two separate approved actions, in this order:** verify the Atlas backup and restore
readiness; run the read-only `db:check-indexes` (production, already at PR #37's 48, should show exactly this one index as
missing); create it with the approved `db:indexes`; verify **all 49** with `db:check-indexes --require-complete`; **only then**
the separately approved deployment (merging `develop` → `main`). The full commands, expected output and stop conditions
are in [DEPLOYMENT.md, "Customer Reviews Release Gate"](../DEPLOYMENT.md#customer-reviews-release-gate). The declared total
is **49**: PR #37's 48 plus this index, counted separately from the PR #37 gate (`AFTER_PR37` in
`apps/api/src/config/website-release-gate.test.ts`, which also checks that the later index is still declared).

## Testing

```bash
npm test -w @bookmyboxcricket/shared                      # schemas, lifecycle, permission
npm test -w @bookmyboxcricket/api -- website-reviews      # API: public, admin, tenant, hostnames, rate limit, stored form, query plans, rollback tool
npm test -w @bookmyboxcricket/web -- reviews              # public section + form (accessibility, Escape while sending), admin page
```

The API suite includes the query-plan tests (`website-reviews.query-plans.test.ts`, on the real in-memory database and the real
index), the stored-form tests (what the API writes to the database for businesses that do and do not use reviews) and the
rollback tool's tests (`scripts/website-reviews-compat.test.ts`).

Browser checks (not part of CI; the project has no Playwright dependency) follow the screenshot workflow in
[website-templates.md](./website-templates.md#screenshots): `npm install --no-save playwright@1`, start the app against a
**throwaway** database, publish a website with the section on, then walk each template at desktop, tablet and phone
widths, submit a review, approve it in **Reviews**, and reload the public page.
