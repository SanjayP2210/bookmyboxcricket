# Website videos: Video showcase and Video gallery

A business uploads videos from its own computer and shows them on its public website in two homepage sections: a **Video showcase** (one featured video) and a **Video gallery** (a responsive grid, in the business's order). There are no YouTube or Vimeo links. It builds on the Cloudinary folder, signing, policy and delivery code described in [cloudinary-media.md](./cloudinary-media.md); nothing from that code was duplicated.

## What a business sees

Website Builder, **Videos** tab (and the two sections in **Homepage sections**):

- **Video library**: upload (MP4 or WebM, up to 100 MB, 5 minutes, 1920x1080), a card per video with the same lazy player visitors get, title, description, duration, size, resolution, where it is used, delete. Library changes save immediately, like the image gallery.
- **Video showcase**: on/off, heading, description, one chosen video.
- **Video gallery**: on/off, heading, description, up to 12 chosen videos with ordering.
- Changing a video's title or description after publishing shows "unpublished changes" on the website until it is published again (the live page keeps the old text meanwhile). Library edits refresh that state at once.
- Showcase and gallery settings are part of the **draft**: saved with *Save changes*, visible to visitors only after *Publish*. A switched-on section with nothing chosen is flagged in the builder and is left out of the published page.

Both sections start **off** for every website, so no existing website gains a section it did not choose.

## Architecture

| Layer | What | Where |
|---|---|---|
| Shared contracts | `VIDEO` media type, `mediaResourceType`, video limits, `videos` configuration, `PublicWebsiteVideo`, the stored form | `packages/shared/src/websites.ts`, `media.ts` |
| Policy, folder, signing, verification (reused) | `buildVideoUploadSpec`, `verifyVideoAsset`, `getWebsiteMediaFolder`, `createUploadSignature`, `fetchCloudinaryAsset(…, 'video')` | `apps/api/src/modules/websites/media-policy.ts`, `media-folders.ts`, `cloudinary.client.ts` |
| Upload, register, delete | `website-media.service.ts`, generalised from images | same module |
| Draft validation, preview and publish | `websites.service.ts` (`validateReferences`), `website-snapshot.ts`, `website-publishing.service.ts` | same module |
| Admin UI | `VideosSection.tsx`, `use-website.ts`, `cloudinary-upload.ts` | `apps/web/src/features/website/` |
| Public rendering | `VideoSections.tsx` (the two sections), `LazyVideo.tsx` (the player), `video-styles.ts` | `apps/web/src/features/public-site/` |

### Media model

Videos are records in the existing `website_media` collection with `type: 'VIDEO'`. Image records are unchanged. New optional field: `durationSeconds` (null for images and for records that predate it). No new collection, no index change. `type` decides the Cloudinary resource type (`mediaResourceType`). The image limit (40) counts images only; videos have their own limit (12).

A video's **title** is stored in `altText` and its **description** in `caption` (the existing edit endpoint and limits, 150 and 200 characters). A new upload starts with its file name as the title.

### Configuration (draft) and snapshot

```
config.videos = {
  showcase: { heading, description, videoId },        // one video id or null
  gallery:  { heading, description, videoIds: [...] } // up to 12, in order, no duplicates
}
config.sections: VIDEO_SHOWCASE and VIDEO_GALLERY (after GALLERY by default, off)
```

Publishing freezes the selection into the snapshot: `content.videos.showcase.video` and `content.videos.gallery.items`, each `{ url, title, description, durationSeconds }`. Rules, applied by the same builder for a publish and a preview:

- Only videos the draft chooses, in a section that is switched on. A video of an off section is not in the public content at all.
- A section with nothing chosen is left out of `sections`.
- Every chosen video must be this business's own, of type VIDEO, not archived, on `res.cloudinary.com` (looked up with the tenant and website). Anything else blocks publishing with a field error.
- The snapshot's `mediaIds` include the chosen videos, so a video the live site shows cannot be deleted from under it. Deleting one the live site uses archives it until a later publish drops it, then it is deleted from Cloudinary as a **video**.
- The public response has no public id, business id, size or Cloudinary account information.

### Stored form and old data

Like Customer reviews, the `videos` settings and the two sections are written to the database **only for a business that uses them** (a section on, or anything chosen, titled or described). A website that never used video is stored exactly as before, so the previous release still reads it. Old drafts and snapshots without video fields read with both sections empty and off. No migration, no bulk update, no index.

## APIs

All under `/api/v1/business/website/media`, `website.manage` (`website.view` to list), session and CSRF, rate limited, `no-store`:

| Endpoint | Video behaviour |
|---|---|
| `GET /media` | Lists images and videos of the session's business and website. |
| `POST /media/upload-signature` `{ type: 'VIDEO', contentType?, sizeBytes? }` | Signed fields for `bookmybox/<env>/<slug>/videos`, resource type `video`, the business tag, `mp4,webm`, no incoming transformation. The hints only select the policy and are validated (video types, at most 100 MB). 409 when the library holds 12 videos. |
| `POST /media/check-duplicate` | Same file (SHA-256 and size) already in this business's videos: reuse it. Videos over 64 MB are not fingerprinted in the browser and skip this check. |
| `POST /media` `{ type: 'VIDEO', publicId, altText, caption, sourceSha256?, sourceBytes? }` | Registers after verification (below). |
| `PATCH /media/:id`, `DELETE /media/:id` | Title and description; delete (refused while the draft chooses the video; archived while the live site uses it). |

The draft is saved with the existing `PUT /business/website` (`config.videos`, `config.sections`); the public page reads `GET /api/v1/public/websites/:slug` (and the hostname equivalent).

## Upload flow

1. The browser checks type and size, and (advisory only) reads the file header for length and resolution to spare a long upload that would be refused. Unreadable files go ahead.
2. Fingerprint and duplicate check. A duplicate is reused and nothing is uploaded.
3. The API signs. The browser uploads **directly to Cloudinary** (never through Express), with a timeout that grows with the file (3 to 20 minutes) and a progress bar. One video at a time; the button is disabled while uploading; nothing is retried automatically.
4. The API registers it: the public id must start with this website's `videos` folder for this environment and the asset must carry the signed business tag (403 otherwise); Cloudinary is asked for the asset **as a video** with media metadata, and the API checks resource type, format (MP4 or WebM), size (100 MB), **duration (5 minutes, from Cloudinary)** and **resolution (1920x1080, either orientation)** on what Cloudinary stored. A video over a limit is deleted from Cloudinary; one whose duration Cloudinary did not report is refused. The browser's own figures are never used: the request schema accepts no duration, size or resolution.

Interrupted uploads leave no record; an asset uploaded but never registered is an orphan (see the orphan check in the launch checklist).

## Public rendering

- `VideoShowcaseSection` and `VideoGallerySection` are single shared components. Each template supplies only a **style** derived from its own review style (`video-styles.ts`): section spacing and background, heading, intro, card frame. All 13 designs (3 original themes, 10 templates) draw them in their own look. They are not drawn by the template files, so no template has its own video logic.
- Placement follows the business's section order. Anchors: `#featured-video` and `#videos`, both in the page menu.
- `LazyVideo`: a 16:9 box with a poster (a frame from the video, `so_1,q_auto,c_fill,ar_16:9`, 480 px in cards and 1280 px for the showcase, lazy) and a play button. **The video file is not requested until the visitor presses play**, there is no autoplay, a loading indicator shows while it starts, a failure shows "This video could not be played" with a retry, only one video of a page streams at a time, and the box keeps its size throughout. The showcase plays the `high-quality` profile, gallery cards the `standard` profile (`f_auto:video,q_auto,c_limit,w_1280`), requested **without the file extension** so Cloudinary can choose the container and codec the visitor's browser supports (an explicit `.mp4` or `.webm` would force that format). If the derived video cannot be played, the player tries the stored file once before reporting a failure.
- Gallery columns follow the width of the container: 1, 2 (from 42 rem) and 3 (from 64 rem), so the admin preview shows the real phone and tablet layouts.
- Template previews and the template gallery never show video: there is no sample video, because a placeholder video would be a fabricated claim.

## Security

- Tenant and website come from the session; the folder, environment, tag and transformation are the server's. The request schemas reject `folder`, `environment`, `tags`, `transformation`, `tenantId`, `websiteSlug` and any duration or size claim.
- A registered video must be in this website's videos folder, carry this business's signed tag, be a Cloudinary `video` resource, and meet the policy as stored.
- Every read and write is scoped by `tenantId` and `businessWebsiteId`. Another business's video id in a draft is a validation error, and is also refused at publish if forced into the stored draft.
- Website Builder access control applies to every endpoint; Staff cannot sign, register, edit or delete.
- Visitors can only reach what the snapshot holds: the page links only selected, published videos. Website media is **public media**, not private media: see [Public website media versus private media](./cloudinary-media.md#public-website-media-versus-private-media). A video that was never selected, or was unpublished, is not linked from any page and not in any response, but anyone who already has its URL can fetch it until it is deleted from Cloudinary (deleting asks the CDN to stop serving it too). Do not upload anything that must stay private.

## Limits and costs

- 12 videos per website, 12 in the gallery; 100 MB, 5 minutes, 1920x1080 each (the Free plan's per-video limit is 100 MB).
- Videos are stored as uploaded (no incoming transformation: see cloudinary-media.md). Each profile a visitor plays creates one derived video on first play (a transformation, then cached); posters are derived JPEGs. Both are created lazily, only for videos that are actually viewed. No exact cost is claimed.
- **Not verified against a live Cloudinary account:** the `asset_folder` + `public_id_prefix` upload, the `so_` poster URL, `f_auto:video` delivery, and the asset tag in the Admin API response. The browser QA used a local, generated WebM and intercepted Cloudinary requests; no real upload was made. Do one smoke upload on a local account before enabling this in production.

## Rolling back

A website that never used video is stored exactly as before and is read by the previous release, so a rollback needs nothing for it. A website that uses video (a video section on, or anything chosen, titled or described) has a draft and snapshot the previous release's strict schemas refuse: its admin page fails to load and its public page answers 404. `npm run db:website-videos-compat -w @bookmyboxcricket/api` makes those websites readable, and puts them back afterwards. It is the Customer reviews tool's twin: both are built on one engine (`scripts/website-compat-tool.ts`, rules in `modules/websites/website-feature-compat.ts`).

**It never runs by itself**: a deploy, a rollback and the application never call it, and it never removes video configuration without an explicit `--apply` backed by a backup that still matches the database. Every command needs `--confirm` and `--expect <host>/<database>` (it stops unless the connection string points exactly there) and refuses to run inside a Vercel deployment. **It has not been run against production**; each use there needs its own approval.

| Step | Command | Changes data? |
|---|---|---|
| 1. Check | `check --confirm --expect <host/db>` (add `--require-compatible` for the gate) | No. Lists the websites the previous release cannot read (draft, live content, live source) and counts video records. |
| 2. Back up | `export … --out <file>` | No. Writes those websites exactly as stored; refuses to overwrite; reads the file back and records a checksum. |
| 3. Dry run | `downgrade … --backup <file>` | No. Says what it would remove from each website. |
| 4. Apply | `downgrade … --backup <file> --apply` | Yes, only the video settings and the two video sections, only in the parts that have them, only if the website was not edited since it was read. Refuses if the backup is missing, altered, from another tool or database, or no longer matches. |
| 5. Gate | `check --require-compatible` | No. Exit 0 only when every website is readable. Then roll the application back. |
| 6. Forward again | `restore … --backup <file>` (dry run), then `--apply` | Yes. Puts the settings and sections back onto whatever the website holds now: edits made on the previous release are kept, and the live copy is restored only if it was not published again in between. |

It never touches `website_media`, the Cloudinary assets, the reviews, users, businesses, bookings or any index. To go back past both videos and Customer reviews, run both tools; each only touches its own settings, in either order.

**While rolled back**, the video sections are switched off for those websites (the previous release cannot show them) and the chosen videos are not shown; the video records and files stay. The previous release lists a video among the media records and counts it toward its 40-image limit, ignores it in the gallery, and, if it deletes an archived media record, would ask Cloudinary to delete it as an *image*, which fails harmlessly and leaves that one video file orphaned. After `restore`, publish again to show the videos.

**What was verified, and how.** `apps/api/src/scripts/website-videos-compat.previous-release.test.ts` builds the *actual previous release* (the API and shared sources of a git ref, extracted with `git archive` and bundled), starts its real Express application in a separate process against a disposable in-memory MongoDB, and walks the procedure: the previous release refuses the video website (admin and public, not 200) while reading a website without video; check, export, dry run (the database is byte-for-byte unchanged), apply, the gate; the previous release then reads, edits and publishes the website; restore; this release has the video configuration back, keeps the edit, and publishes the videos again. Run it with `PREVIOUS_RELEASE_REF=develop npm run test:previous-release -w @bookmyboxcricket/api` (it is skipped without the variable). The command-level behaviour (refusals, backups, concurrent edits, idempotence, restore rules) has its own tests in `website-videos-compat.test.ts`, and the shared rules in `website-videos-compat.test.ts` next to the module. Result when this was written: all pass.

## Content Security Policy

A CSP, if enabled, needs `media-src 'self' blob: https://res.cloudinary.com` for the player (see [security-headers-and-csp.md](./security-headers-and-csp.md)); without it, `default-src 'self'` blocks videos.
