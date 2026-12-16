# BookMyBox PWA: delivery report

16 December 2026 · Branch `feature/business-admin-pwa` · Local commits only, not pushed, merged or deployed

## Summary

Business Admin can now be installed as an app and used comfortably on a phone. The code is complete and passes its tests and checks in desktop Chrome. **It is not ready for release yet.** Three things must happen first: testing on real phones, checking a Vercel deployment, and deciding on the open security and data-accuracy items.

No API, database, permission or session rule was changed. Super Admin keeps its pages and navigation; it shares the connection safeguards and the offline and update notices.

## What was delivered

| Commit | Content |
|---|---|
| `d78d578` | Safety: changes are never queued or blindly repeated, and data is dropped when the account changes |
| `d66b14a` | Mobile navigation: bottom tabs, More page, business profile |
| `2f479e1` | Step 3: mobile dashboard, bookings, customers and payments |
| `e136e28` | Step 4: manifest, icons, safe caching, offline handling, update notices |
| `c701070` | Install experience for Android, desktop and iPhone, and the "Remember me" hint |

- **Manifest and icons:** name BookMyBox, standalone display, navy `#0B2348` theme, white background, start address `/`. Icons are cut from the approved logo: 192 and 512 px, maskable versions of both, and an Apple icon.
- **Caching:** the service worker stores 102 files of the build (about 1.4 MB): scripts, styles, the page shell and brand images. Nothing else.
- **Offline:** a banner with "Try again". The app still opens without a connection, but shows no account data. Nothing can be saved, and nothing is queued for later.
- **Updates:** a notice with a Refresh button. Only the tab where it is pressed reloads. The notice waits while a new booking or an import is being entered, and Refresh is disabled while a change is being saved.

## Installing

**Android and desktop (Chrome, Edge and other Chromium browsers).** An Install button appears on the More page (phones, tablets) or in the account menu (desktop), only while the browser allows installation. It opens the browser's own dialog. The app says "Installed" only after the browser confirms it. If the user declines, the browser decides when it can be offered again.

**iPhone and iPad.** Websites cannot start an installation there. The More page (the account menu on large iPads) opens a short guide instead: open in Safari, tap Share, choose Add to Home Screen, tap Add. It never opens by itself.

Every business role sees the offer. It does not appear in the Super Admin area or inside the installed app. Because both areas share one site, the browser's own menu may still offer installation to a Super Admin.

## Signing in

Session behaviour is unchanged; only an explanation was added to the sign-in page.

| "Remember me" | Session ends |
|---|---|
| Off (default) | When the browser or app closes, and always 12 hours after signing in. Some browsers restore sessions when reopened |
| On | 30 days after signing in |

Installing the app does not keep anyone signed in, and the installed app says so. Users who close it often and leave the box off should expect to sign in again.

## Test results

| Check | Result |
|---|---|
| Automated tests | 682 of 682 passed (API 246, web 276, shared 160), API tests run with a 30-second limit |
| Type checks | Passed |
| Production build | Passed |

### Verified in desktop Chrome

The app ran locally against a throwaway database. Phone and iPhone checks used Chrome's device simulation, not real devices.

- **Layouts** at 360, 390, 768, 1024 and 1280 px: no sideways page scrolling on 18 business pages.
- **Booking, customer and payment work** on a 360 px screen, including refused overpayment and double booking.
- **Stored files:** no API response, customer, business or session data.
- **Offline:** a booking was refused and never sent later; the app reopened with no account data.
- **Accounts:** switching account, signing out and expired sessions left no private data on screen or in storage.
- **Updates:** a new version did not reload another tab with a half-entered booking.
- **Installing:** Chrome sent its real install event and the button appeared. Accepting, declining and confirming were simulated. No real installation was completed.

### Not verified yet

**Real devices**

- [ ] Android Chrome: install, open from the home screen, check icon and name
- [ ] iPhone Safari: follow the guide (Apple moves the Share button between iOS versions), then check icon, name and the space around the bottom tabs
- [ ] On both: sign in, create a booking, record a payment, turn the connection off and on, close and reopen

**Deployed site (Vercel)**

- [ ] `/sw.js` and `/manifest.webmanifest` load with the right content type, and `/sw.js` is not cached for long
- [ ] Installation works over HTTPS
- [ ] The update notice appears after a second deployment
- [ ] The live database is connected. The public health check reported it as disconnected on the morning of 16 December 2026

`vercel.json` was not changed and should work as it is, but only a deployment can confirm that.

## Security

**Decisions**

- API reads are network only. Writes bypass the service worker completely, so nothing can queue, repeat or lose them there.
- Account data is kept in memory only. The session stays in an HttpOnly cookie that scripts cannot read.
- When the server does not confirm a booking or payment, the app says so and reloads the data before it can be entered again.

**Security and release readiness**

Three items are still open: one about the accuracy of payment records when a connection fails, one about data shown on a device that is offline, and one about extra browser protection for the web app. The first needs an API and database change, and the third a hosting configuration change. None is fixed on this branch.

Each must be fixed, or knowingly accepted by the project owner, before release. The payment item should be decided first. The details are kept privately and are available from the project owner.

## Follow-up items

**API tests sometimes exceed their 5-second limit.** On the development computer, full runs intermittently fail with 1 to 12 API tests timing out, and not always the same ones. The API code is unchanged on this branch. One affected test takes 1.4 seconds alone, and all 246 pass with a 30-second limit, which points to load rather than faulty logic. One failed run was not recorded in detail. Suggested fix: raise `testTimeout` for the API tests. Until then, run `npm test -w @bookmyboxcricket/api -- --testTimeout=30000`.

**Four moderate npm warnings.** All come from one chain of build tools: `vite-plugin-pwa` → `workbox-build` → `glob` → `minimatch`. They run only while building, on the project's own file patterns, and are not in the shipped app. Production dependencies have no known vulnerabilities. npm's proposed fix downgrades `vite-plugin-pwa` and `workbox-build`, so it was not applied. Recheck when `workbox-build` updates `glob`.

**Smaller items**

- The Preview banner still says reports are not live. Its removal is stashed and will conflict slightly with this branch.
- Facilities, imports and most report tables still scroll sideways inside their own box on phones.
- iPhones may zoom into the sign-in fields, because that page is shared with Super Admin and was left as it was.

## Trying it locally

The service worker exists only in production builds.

1. Run `npm run build`.
2. Start the API with `npm start`.
3. In a second terminal, run `npm run preview -w @bookmyboxcricket/web` and open the address it prints.
