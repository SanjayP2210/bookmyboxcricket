# Cloudinary media: folders, upload policy, delivery profiles

How website images (and the groundwork for videos) are stored, verified and delivered. Everything here is implemented in code and covered by tests unless it is marked **not verified live**: this work was built and tested without uploading to a real Cloudinary account.

## Architecture

| Piece | Where |
|---|---|
| Policy, folder layout, delivery profiles and URL builders (pure, shared by API and web) | `packages/shared/src/media.ts` |
| The one Cloudinary client: credentials, signing, Admin API fetch, delete | `apps/api/src/modules/websites/cloudinary.client.ts` |
| Folder utility `getWebsiteMediaFolder({ environment, websiteSlug, mediaType })` | `apps/api/src/modules/websites/media-folders.ts` |
| Upload specs (signed fields, incoming transformation) and asset verification | `apps/api/src/modules/websites/media-policy.ts` |
| Sign, register, duplicate check, delete | `apps/api/src/modules/websites/website-media.service.ts` |
| Browser upload, fingerprint, timeout | `apps/web/src/features/website/cloudinary-upload.ts`, `use-website.ts` |
| Public image and video components | `apps/web/src/features/public-site/SafeImage.tsx`, `LazyVideo.tsx` |

No Cloudinary SDK is installed or needed: signing is a SHA-1 and verification is one Admin API call. There is one client and one configuration (`getCloudinaryConfig`). The API secret never leaves `cloudinary.client.ts` and is never in a response.

## Folder structure

New uploads go to `bookmybox/<environment>/<website slug>/<images|videos>`, for example `bookmybox/production/boundarybox/images`.

- **Environment** comes from `ASSET_ENVIRONMENT` (`local`, `test`, `preview`, `production`). If unset: Vercel's `VERCEL_ENV` decides (production, preview, development→local); outside Vercel `NODE_ENV` development→`local` and test→`test`. A production-mode server that is not on Vercel and has no `ASSET_ENVIRONMENT` has **no** environment, and uploads are refused with a 503. It never falls back to production. The value is read once from server configuration; no request can influence it.
- **Website** is the slug of the signed-in business's own website (`ensureWebsite(tenant)`), validated as a canonical slug (lowercase letters, digits, single hyphens, not reserved). A slug with a slash, dot, space, capital letter or `..` is refused.
- **Kind** is fixed by the endpoint. The request schema rejects `folder`, `environment`, `tags`, `transformation` and `websiteSlug` (strict objects).
- **Folder mode.** Cloudinary accounts are either *dynamic* (current default) or *fixed* (legacy). In dynamic mode the legacy `folder` parameter is deprecated; the API sends `asset_folder` (Media Library location) and `public_id_prefix` (public id path). In fixed mode it sends `folder`. Set `CLOUDINARY_FOLDER_MODE` (default `dynamic`). The local account was checked read-only and is in dynamic mode (its assets carry `asset_folder`). **Not verified live:** that `asset_folder` + `public_id_prefix` produce the expected public id on upload. Registration fails closed if they do not (the public id must start with the folder). Run one smoke upload on the local account before enabling production.
- **Root folder.** New uploads go inside the existing `bookmybox` folder, next to the old `bookmybox/websites/<business id>` folders. No environment is called `websites`, so the two never overlap. A few local test uploads made before this change sit under a top-level `assets/` folder; their records keep their public ids and keep rendering.
- **Existing assets are untouched.** Images already uploaded under `bookmybox/websites/<tenantId>/` keep their public ids and records, keep rendering, and the registration check still accepts that folder.
- Cloudinary reserves `/images/` and `/videos/` path elements in some contexts; the layout uses them as the last folder level as specified. If Cloudinary ever refuses that on an account, uploads fail at registration with a clear error rather than writing elsewhere. **Not verified live.**

## Upload flow

1. The browser fingerprints the file (images and videos up to 64 MB) (SHA-256) and asks `POST /business/website/media/check-duplicate`. If the same file is already in this business's library for that type, it is reused and nothing is uploaded.
2. `POST /business/website/media/upload-signature` (Website Builder `website.manage`, rate limited, `no-store`) returns the signed fields as `params`. The browser sends exactly those fields plus `file`, `api_key`, `timestamp`, `signature` straight to Cloudinary. Large files never pass through Express.
3. `POST /business/website/media` registers it. The API asks Cloudinary for the asset (resource type `image`) and checks: the public id is in this website's images folder for this environment (or the legacy business folder); an asset in the website folder carries the signed `bmb-tenant-<tenantId>` tag; resource type, format and size are within policy; the URL is `https://res.cloudinary.com`. Anything else is a 403/400, and an over-limit or wrong-format asset is deleted from Cloudinary.

Interrupted uploads leave no record. A browser upload that never finishes is abandoned after 3 minutes. Nothing retries automatically. An upload that reached Cloudinary but was never registered (closed tab) is an **orphan**: harmless but it uses storage. The existing monthly orphan check in the launch checklist covers it; list `bookmybox/<environment>/<slug>/images/` and compare with `website_media`. Automated orphan cleanup is not implemented.

## Image upload policy (storage)

Only an **incoming transformation** (applied before Cloudinary stores the file) reduces stored bytes. `f_auto`/`q_auto` in a delivery URL do not.

| Upload | Incoming transformation | Why |
|---|---|---|
| Gallery or hero, JPEG, 400 KB or more | `c_limit,h_2560,w_2560/q_auto:good` | Photographs: limit the size (never enlarged) and compress perceptually. |
| Gallery or hero, PNG, WebP, AVIF, small JPEG, or type not reported | `c_limit,h_2560,w_2560` | PNG may be transparent, a logo or text, and `q_auto` on PNG is not documented to preserve it. WebP and AVIF are already web codecs. Small JPEGs are already lean. |
| Logo, favicon (any type) | `c_limit,h_1024,w_1024` | Must stay crisp: limited, never re-compressed. |

Limits: 10 MB per file (the Cloudinary **Free plan's** per-image limit; the brief suggested 15 MB, which the Free plan would refuse), JPEG, PNG, WebP, AVIF. Orientation is applied by Cloudinary by default. Not used: `f_auto` (Cloudinary advises against it in incoming transformations), `fl_force_strip` and `fl_strip_profile` (can shift colours of wide-gamut photos; every delivered derivative has metadata stripped anyway). The browser sends the file's type and size only to choose between these policies; a wrong value costs the uploader extra stored bytes, nothing more.

**Not verified live:** the exact stored size after the incoming transformation. Measure it with one upload on the local account (compare `bytes` in the Media Library with the original).

## Image delivery

`packages/shared/src/media.ts` defines four profiles over one width ladder (160, 320, 480, 800, 1280, 1920):

| Profile | Widths in `srcset` | Quality | Used for display widths up to |
|---|---|---|---|
| `thumbnail` | 160, 320, 480 | `q_auto:best` | 200 px (logos, small thumbs) |
| `card` | 320, 480, 800 | `q_auto` | 520 px (gallery cards) |
| `content` | 480, 800, 1280 | `q_auto` | 1000 px |
| `hero` | 800, 1280, 1920 | `q_auto` | wider |

URLs are `.../image/upload/f_auto,q_auto,c_limit,w_<width>/<rest>` (`c_limit` never enlarges). `SafeImage` picks the profile from its `maxWidth`, so no template has its own transformation: all 10 templates and the 3 original themes share it. A URL that already has a transformation or is not a plain Cloudinary upload is used as it is (no double optimisation). If the optimised request fails, the original is tried, then a placeholder. The stored `secureUrl` and public id are never changed. Hero images load eagerly with `fetchpriority=high`; everything else is lazy. Layouts use fixed aspect-ratio boxes, so images do not shift the page. Admin previews (gallery cards, pickers) use the same profiles.

Each distinct URL is one Cloudinary derived transformation, created on first request and cached on the CDN. Before this change a call site's own `2 × maxWidth` produced 18 distinct widths across the templates (counted from the `maxWidth` values in the template sources); now an image has at most 6.

## Videos

Videos are a complete feature: see [website-videos.md](./website-videos.md) for the upload flow, registration, the two homepage sections and the public player. This is the storage and delivery policy it uses:

- Policy (`VIDEO_UPLOAD_POLICY`): MP4 or WebM, 100 MB (the Free plan's per-video limit), 5 minutes, at most 1920x1080 (either orientation).
- `buildVideoUploadSpec`: signs an upload to `bookmybox/<environment>/<slug>/videos` with the business tag, resource type `video`, and **no incoming transformation**. Re-encoding a video on upload is synchronous work whose limits Cloudinary does not document for this case and that cannot be tested without a live upload, so the limits are enforced after upload by `verifyVideoAsset` (an over-limit video is deleted; one whose duration Cloudinary does not report is refused). The stored original is kept as uploaded. This trades storage for safety: videos are the largest storage cost, and a later task may add async eager transcoding.
- Delivery (`videoDeliveryUrl`): `standard` = `f_auto:video,q_auto,c_limit,w_1280`, `high-quality` = `f_auto:video,q_auto:best,c_limit,w_1920`. These create derived videos (billed as a transformation once per profile, cached) and do not shrink the stored original.
- Poster (`videoPosterUrl`): a frame from the video itself, `so_1,q_auto,c_fill,ar_16:9,w_800/<public id>.jpg`. No separate stored asset. **Not verified live:** the poster URL form is Cloudinary's documented video-to-image pattern but was not requested against an account.
- `LazyVideo` (public-site): poster + play button, the video file is not requested until the visitor presses play, no autoplay, one video streams at a time, stable 16:9 box, loading and error (with retry) states. Used by the Video showcase and Video gallery sections in every template.
- Registration reads a video's duration with `?media_metadata=true` (checked read-only against the local account: the plain resource details do not include it).

## Duplicate uploads

The browser reports the SHA-256 and size of the file when it registers an image; they are stored on the record (`sourceSha256`, `sourceBytes`, both optional). Before uploading, the same fingerprint is looked up inside the same tenant, website and media type, and a match is reused. It is a hint, not proof: the server never sees the bytes of a direct upload, and a client could report a false fingerprint, which only affects its own library. Never matched by file name, never across businesses, never against archived images. Deleting is unchanged: an image used by the draft is refused, and one the live site uses is archived until a later publish drops it. Images registered before this change have no fingerprint and are not matched.

## Public website media versus private media

Everything uploaded through the Website Builder (images and videos) is **public media**: uploaded as Cloudinary's default `upload` delivery type, served from `https://res.cloudinary.com/<cloud>/<image|video>/upload/…` with no sign-in, cookie or signature. That is the point of it (a business is publishing it on its public website), and it has consequences:

- **A URL is unlisted, not secret.** The file name part of a public id is random (Cloudinary generates it), so a file cannot be guessed, but the folder part (`bookmybox/<environment>/<website>/<images|videos>`) is predictable. Anyone who has a URL, from a page, a shared link or a browser cache, can fetch the file for as long as it exists.
- **What is protected is listing and registering.** Without the API secret nobody can list a business's media: the Admin API needs it, and the public "list by tag" JSON (`/<type>/list/<tag>.json`) is switched off on the account checked (401 for both images and videos, read-only check). The library endpoints need a session, the Website Builder permission and the tenant; the public website API returns only what was selected and published, as stored in the snapshot, and nothing about files that were not selected.
- **Not linked is not private.** A video or image that was uploaded but never selected, or was unpublished, is absent from every page and response, but its URL still works for anyone who has it until the file is deleted. Deleting from the library deletes the Cloudinary file (a file the live website still shows is kept, archived, until a publish drops it) and asks the CDN to stop serving it (`invalidate`); Cloudinary documents that cached copies can otherwise remain for up to 30 days.
- **Do not upload anything private** to website media: customer data, identity documents, invoices, internal footage. Nothing in the product marks media as private.

Private media (for example footage only staff may watch) would be a different feature: uploaded with Cloudinary's `authenticated` delivery type into its own folder and delivered through short-lived signed URLs issued by an authenticated API, never mixed with website media and never in a published snapshot. It is not implemented, and no website media becomes private by being left out of a page.

## Review against the existing account

Checked read-only against the account in the local `.env` (Admin API and one public request; nothing uploaded, changed or deleted):

| Point | Finding |
|---|---|
| Folder mode | Dynamic (assets carry `asset_folder`): the code sends `asset_folder` and `public_id_prefix`, as Cloudinary documents for dynamic mode. Not yet seen to work on a real upload. |
| Plan | Free: 10 MB per image, 100 MB per video, 25 MP per image (Cloudinary's plan comparison). The code's limits match. |
| Delivery transformations | The account serves unsigned transformations: derived versions of the app's own images already exist, including this release's `q_auto:best,c_limit,w_160` and the `f_auto,q_auto,c_limit,w_<n>` widths. So strict transformations are not on for images. The same setting covers videos, but no video derived version was observed. |
| Video metadata | Plain resource details of a video omit `duration`; `?media_metadata=true` returns it (verified on a sample video). Registration asks for it. |
| Tags | Resources without tags have no `tags` key (the client reads that as none). A tagged resource was not available to check: if the Admin API never returned tags, registration of new uploads would be refused (403), failing closed. |
| Resource list by tag | Off (401). |
| Upload presets | None: uploads are signed per request. |
| Videos on the account | Four 20–40 MB samples, 1080p and 4K. A 4K upload is refused by this release's 1920x1080 limit, by design. |
| Video delivery | `f_auto:video` on the public id **without** an extension (an explicit extension would force that format) and `q_auto`; the player falls back to the stored file. Not yet requested against the account. |
| Poster | `so_1,q_auto,c_fill,ar_16:9,w_<n>/<public id>.jpg`. The offset is fixed at one second; a video shorter than that may yield a blank or last frame. Not yet requested against the account. |

Still unverified until one real upload and one playback on the local account: the upload parameters, the tag round-trip, `f_auto:video` and the poster URL. A transformation of each kind will be created then (a few of the account's 25 monthly credits).

## Compatibility

New fields are optional (`sourceSha256`, `sourceBytes`); no index was added, so no release gate or index step is needed. No existing record, public id or published snapshot is modified, and no migration runs. The signature response changed shape (`params` replaces `folder` and `allowedFormats`); the web app and API deploy together, and a browser tab left open across the deploy must be reloaded before uploading.

If existing images are ever moved to the new folders, that needs its own plan: a dry run listing every `website_media` record and its public id, a MongoDB backup, Cloudinary rename with `overwrite=false` and `invalidate=true`, an update of `cloudinaryPublicId` and `secureUrl` per record only after each rename succeeds, a rollback that renames back from the saved list, and a re-publish check because snapshots reference record ids, not public ids. Not implemented.

## Configuration

| Variable | Purpose |
|---|---|
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | As before: all three or none. |
| `ASSET_ENVIRONMENT` | Optional on Vercel (follows `VERCEL_ENV`) and locally. Required for a production server outside Vercel. One of `local`, `test`, `preview`, `production`. |
| `CLOUDINARY_FOLDER_MODE` | `dynamic` (default) or `fixed`. Match the account: Media Library, Settings. |

Tests ignore all of these (`apps/api/vitest.config.ts`) and run in the `test` environment.

## Cost and plan notes

- The account checked (read-only, local `.env`) is on the **Free** plan. Free allows 10 MB per image, 100 MB per video and 25 megapixels per image (from Cloudinary's plan comparison; check your own plan). The 2560 px limit keeps new uploads well under the megapixel limit, but a 25 MP phone photo is still accepted by Cloudinary before it is limited.
- Incoming transformations count as a transformation per upload. Derived images and videos count once per unique URL, then are served from the CDN. Whether derived assets also count toward storage is not confirmed in the documentation read.
- No cost saving is claimed: no usage data before and after exists. Storage and download reductions are measured per asset where stated in the implementation report.
