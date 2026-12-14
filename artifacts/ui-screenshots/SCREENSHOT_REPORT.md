# BookYourBox: UI Screenshot Audit (re-run after fixes)

- **Date:** 2026-12-14
- **Build:** local dev server (`npm run dev`): web on `:5173`, API on `:4000`. The production build was also checked with `vite preview` on `:4173`.
- **Backend state:** API online, `MONGODB_URI` not set, so the database shows "not configured".
- **Tooling:** Playwright 1.66 (Chromium, headless), one browser session. The viewport was resized from 1440 × 1000 (desktop) to 390 × 844 (mobile).
- **Method:** pages were reached by clicking real sidebar links; on mobile, through the drawer. The 404 page was opened by URL because no link points to it. Each page was considered ready after network idle, the `<h1>`, the API status check finishing, fonts loading and a 400 ms settle.
- **Scope:** no business data created; disabled actions not forced. All earlier screenshots were deleted and regenerated.

**Total screenshots: 35** (9 desktop, 10 mobile, 16 components). All 35 files exist with the dimensions listed below.

---

## 1. Routes and navigation

| Route | Page | `<h1>` | Header title | Active nav | Desktop | Mobile |
|---|---|---|---|---|---|---|
| `/` | Dashboard | Dashboard | Dashboard | Dashboard | ✅ | ✅ |
| `/schedule` | Daily Schedule | Daily Schedule | Daily Schedule | Daily Schedule | ✅ | ✅ |
| `/bookings` | Bookings | Bookings | Bookings | Bookings | ✅ | ✅ |
| `/customers` | Customers | Customers | Customers | Customers | ✅ | ✅ |
| `/facilities` | Facilities | Facilities | Facilities | Facilities | ✅ | ✅ |
| `/payments` | Payments | Payments | Payments | Payments | ✅ | ✅ |
| `/reports` | Reports | Reports | Reports | Reports | ✅ | ✅ |
| `/settings` | Settings | Settings | Settings | Settings | ✅ | ✅ |
| `*` | 404 | Page not found | Page not found | — | ✅ | ✅ |

- **Link check:** I collected every `href` found on any page (8 unique: the 8 routes above, reached from the sidebar, dashboard checklist, empty-state links and the 404 "Back to dashboard" link). All 8 resolve to their page; none lands on 404.
- **Interactions checked:** schedule "Next day" (title changes to the next date and "Today" becomes enabled), sidebar hover, search focus, mobile drawer open and close.

## 2. Screenshots

### Desktop (1440 wide, full page): `desktop/`
| File | Size |
|---|---|
| `desktop/dashboard.png` | 1440×1168 |
| `desktop/daily-schedule.png` | 1440×1000 |
| `desktop/bookings.png` | 1440×1000 |
| `desktop/customers.png` | 1440×1000 |
| `desktop/facilities.png` | 1440×1000 |
| `desktop/payments.png` | 1440×1000 |
| `desktop/reports.png` | 1440×1000 |
| `desktop/settings.png` | 1440×1000 |
| `desktop/not-found.png` | 1440×1000 |

### Mobile (390 wide, full page): `mobile/`
| File | Size |
|---|---|
| `mobile/mobile-navigation-drawer-open.png` | 390×844 |
| `mobile/mobile-dashboard.png` | 390×1921 |
| `mobile/mobile-daily-schedule.png` | 390×844 |
| `mobile/mobile-bookings.png` | 390×844 |
| `mobile/mobile-customers.png` | 390×844 |
| `mobile/mobile-facilities.png` | 390×844 |
| `mobile/mobile-payments.png` | 390×875 |
| `mobile/mobile-reports.png` | 390×966 |
| `mobile/mobile-settings.png` | 390×883 |
| `mobile/mobile-not-found.png` | 390×844 |

### Components: `components/`
| File | Size | Shows |
|---|---|---|
| `components/app-shell-sidebar-and-header.png` | 1440×1000 | Full shell |
| `components/sidebar.png` | 256×1000 | Sidebar, Dashboard active |
| `components/sidebar-hover-state.png` | 256×1000 | "Bookings" hovered |
| `components/header.png` | 1184×64 | Desktop header |
| `components/api-status-badge.png` | 228×25 | Desktop badge (full label) |
| `components/mobile-header-status-badge.png` | 390×64 | Mobile header: "DB not configured" |
| `components/system-status-card.png` | 358×198 | Natural height (no stretch) |
| `components/kpi-stat-cards.png` | 1120×142 | KPI tiles |
| `components/revenue-chart-empty-state.png` | 739×405 | Chart empty state |
| `components/get-started-checklist.png` | 358×365 | Checklist |
| `components/data-table-empty-state.png` | 1120×246 | Table, desktop (no scroll cue) |
| `components/mobile-table-scroll-cue.png` | 358×295 | Table, mobile: edge fade and "Scroll sideways…" |
| `components/search-input-focused.png` | 1120×36 | Focus ring |
| `components/page-header-with-unavailable-action.png` | 1120×56 | Disabled action with visible reason |
| `components/schedule-date-navigator.png` | 1120×375 | Date and controls aligned |
| `components/schedule-date-navigator-next-day.png` | 1120×375 | After "Next day" |

## 3. Responsive behaviour (390 × 844)

| Check | Result |
|---|---|
| Horizontal page overflow | None on any page (only the table scroll areas overflow, by design) |
| KPI tiles | 2 × 2 grid; mobile dashboard height down from 2217 px to 1921 px |
| Table overflow cue | Shown on Bookings, Customers and Payments; hidden on desktop where all columns fit |
| Status badge | "DB not configured" visible on mobile |
| Disabled actions | Reason text visible under each button and linked to it for screen readers (`aria-describedby`) |
| Drawer | Modal dialog; focus moves to the close button; Tab stays inside; Escape closes it; focus returns to the menu button; page scroll locked; page behind is `inert`; closed drawer is `inert`; tapping a link navigates and closes it |

The drawer and layout checks are 24 assertions in a separate Playwright script. All 24 pass.

## 4. Console and network

| Type | Dev (`:5173`) | Production preview (`:4173`) |
|---|---|---|
| Console errors / warnings | 0 | 0 |
| Uncaught page errors | 0 | 0 |
| HTTP ≥ 400 responses | 0 | 0 |
| Aborted `/api/v1/health` requests | 1 per full page load | **0** |

The aborted requests come from React StrictMode's development-only double mount, which cancels the first health query; the retry succeeds. They don't occur in the production build, so this is not a defect.

**Vite dependency cache (`EBUSY`) on Windows:** fixed. From a cold start (cache cleared), Vite now optimizes dependencies once at startup. It no longer re-optimizes mid-session or forces reloads, and no `EBUSY` occurred while every route was loaded. Before the fix there were 3 optimization passes and 2 forced reloads.

## 5. Status of earlier findings

| ID | Issue | Status |
|---|---|---|
| V1 / R4 | Schedule header misaligned | ✅ Fixed (0 px centre offset) |
| V2 | System status card stretched | ✅ Fixed (198 px vs 405 px neighbour) |
| V3 | Tall empty Revenue / Today's schedule cards | Unchanged (chart height is reserved for data) |
| V4 | 404 lacked `<h1>` / header title | ✅ Fixed |
| V5 | Disabled-button reason only in tooltip | ✅ Fixed |
| R1 | No table scroll cue | ✅ Fixed |
| R2 | Mobile badge hid DB state | ✅ Fixed |
| R3 | KPI tiles single column | ✅ Fixed |
| R5 | Drawer not modal | ✅ Fixed |
| — | Sidebar landmark label on the wrong element | ✅ Fixed |

## 6. Remaining issues

- **Missing pages:** Customer Pricing, Operating Hours, Blocked Slots, Staff & Permissions, Sports Management, Audit Logs and Profile & Security still don't exist. They are out of scope for a visual audit.
- **V3:** the empty dashboard cards are still tall. This is a design choice, not a defect.
- **Screenshot artefact:** in `desktop/dashboard.png` (taller than the viewport) the fixed sidebar stops at 1000 px. In a browser it always fills the screen.
- **No dropdowns or modals** exist besides the mobile drawer, so none were captured.
- **API-offline state** was not captured; it would require stopping the API.
