# Website templates

Business websites are drawn by one renderer in one of several **templates**. A template controls presentation only;
the business's content (name, about, contact, facilities, photos, booking link, sections, SEO) is stored separately
and never changes when the template does.

## Where things live

| Part | Path |
|---|---|
| Template ids, labels, catalogue (name, description, categories, sports, screenshots, supported sections, features, `isActive`) | `packages/shared/src/website-templates.ts`, ids in `packages/shared/src/websites.ts` |
| Renderer registry (theme variables + layout + components per template) | `apps/web/src/features/public-site/templates/registry.ts` |
| One file per template | `apps/web/src/features/public-site/templates/<template>.tsx` |
| Page frame shared by every template (landmarks, anchors, brand colours, sample marks) | `apps/web/src/features/public-site/templates/TemplateSite.tsx` |
| Behaviour helpers shared by templates (links, menus, anchors, real counts) | `apps/web/src/features/public-site/templates/kit.tsx` |
| Original three themes (unchanged renderer) | `apps/web/src/features/public-site/SiteShell.tsx`, `sections.tsx`, `themes.ts` |
| Gallery, preview page, confirmation | `apps/web/src/features/website/templates/` |
| API: switch the draft's template | `PUT /api/v1/business/website/template` (`website.manage`) |

## Video sections

`VIDEO_SHOWCASE` and `VIDEO_GALLERY` are shared sections like Customer reviews: one component each (`VideoSections.tsx`), dressed per template from `video-styles.ts`, listed in every template's supported sections and drawn by `TemplateSite` (and by the original themes' renderer). Template files do not draw them. See [website-videos.md](./website-videos.md).

## How a template is stored

The draft's existing `theme` field holds the template id, and the published snapshot freezes it. No migration was
needed: `MODERN_SPORTS`, `PREMIUM_SPORTS` and `CLASSIC_SPORTS` remain valid ids and keep their original renderer, so
existing drafts and live websites look exactly as before until the business picks a new template and publishes.
New websites start with `ARENA_PRO`.

`PUT /business/website/template` writes only `draft.theme` for the session's business (strict body: `{ template }`,
no tenant id accepted). It never touches the published snapshot; visitors see the new design after the business
publishes. Content of sections a template does not show stays saved and returns with a template that shows it.

## Renderer rules every template follows

- Read content from `ctx` (built once in `TemplateSite.tsx`). `ctx.site` already drops the facilities, photos and
  reasons of sections the business switched off, so a hero or card never shows data from a hidden section.
- Brand colours replace `--site-primary` and `--site-secondary`. Text on those fills uses `--site-on-primary` /
  `--site-on-secondary`; accent text on the page background uses `--site-primary-text`, which falls back to the
  design's own accent colour when a brand colour would not be readable there.
- Inside the site, breakpoints are container queries (`@3xl:`…), never viewport ones, and nothing is `position: fixed`,
  so the admin preview frame shows the real tablet and phone layouts.
- `lib/cn` only joins classes: never rely on a later class overriding a conflicting one.
- Declare in `sampleUses` any data a region shows beyond its own (a hero listing facility names, a footer with contact
  details), so previews mark every region that shows placeholder content.

## Adding a template

1. Add the id to `WEBSITE_TEMPLATE_IDS` and a label to `WEBSITE_THEME_LABELS`, then a catalogue entry in
   `WEBSITE_TEMPLATES` (categories, features, supported sections).
2. Write `apps/web/src/features/public-site/templates/<template>.tsx` exporting a `SiteTemplate`, and register it in
   `registry.ts`. Give every layout region a variant name no other template uses (a test enforces this).
3. Regenerate the screenshots (below) and run the tests.

Never rename or remove an id: saved drafts and live snapshots reference it. To retire a template, set `isActive: false`:
it disappears from the gallery but keeps rendering for websites that use it.

## Customer reviews section

`REVIEWS` is a section like the others in the business's section list (off by default, ordered and titled in the
builder), but it is **not** drawn by each template: one shared component
(`public-site/reviews/ReviewsSection.tsx`) draws it in every design, and `reviews/review-styles.ts` gives each template its
own class set (heading type, card, button, star colour) on top of the template's `--site-*` variables. A new template
needs an entry there (the type check fails without one) and nothing else. The section's settings are stored only for a business that uses it, and an editor that finds the section missing from a draft puts it back, switched off, after Testimonials (its place on a new website), not at the bottom. See [website-reviews.md](./website-reviews.md).

## Previews and sample content

The template preview renders the real renderer with the business's saved draft. Missing content is filled with
placeholders (`sample-content.ts`) that are marked "Sample content · not saved" on the page and are never sent to the
API. Sample illustrations live in `apps/web/public/templates/samples/`.

## Screenshots

Gallery screenshots in `apps/web/public/templates/` are captured from the real renderer through the
development-only showcase route `/__templates/<ID>` (not included in production builds):

```bash
npm run dev -w @bookmyboxcricket/web
npm install --no-save playwright@1 && npx playwright install chromium
node apps/web/scripts/capture-template-previews.mjs
```
