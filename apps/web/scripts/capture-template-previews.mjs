/**
 * Captures the template gallery screenshots (public/templates/<id>-desktop.jpg and -mobile.jpg) from the REAL
 * renderer, using the development-only showcase (`/__templates/<ID>`) and sample content.
 *
 * Re-run after changing a template:
 *   1. npm run dev -w @bookmyboxcricket/web           (serves the showcase on http://localhost:5173)
 *   2. npm install --no-save playwright@1 && npx playwright install chromium
 *   3. node apps/web/scripts/capture-template-previews.mjs
 *      (set BASE=http://localhost:<port> for another port; PLAYWRIGHT_CHROMIUM=<path> to use a local Chromium)
 *
 * Playwright is not a project dependency: install it without saving (step 2) only when regenerating screenshots.
 */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://localhost:5173';
const OUT = process.env.OUT ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'templates');
const IDS = [
  'ARENA_PRO',
  'ELITE_CLUB',
  'CRICKET_ZONE',
  'PLAY_SPACE',
  'SPORTS_HUB',
  'URBAN_ARENA',
  'VICTORY_GROUND',
  'PRIME_SPORTS',
  'BOX_ARENA',
  'ACTIVE_CLUB',
  'MODERN_SPORTS',
  'PREMIUM_SPORTS',
  'CLASSIC_SPORTS',
];
/** Desktop shots show the top of the page; the gallery card scrolls through them on hover. */
const DESKTOP_MAX_HEIGHT = 3600;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {});

async function open(id, viewport, deviceScaleFactor) {
  const page = await browser.newPage({ viewport, deviceScaleFactor });
  await page.goto(`${BASE}/__templates/${id}`, { waitUntil: 'networkidle' });
  // Load every lazy image before capturing.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(300);
  return page;
}

// ONLY=ARENA_PRO,ELITE_CLUB captures a subset.
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;
for (const id of IDS.filter((entry) => !only || only.has(entry))) {
  const file = id.toLowerCase().replace(/_/g, '-');
  const desktop = await open(id, { width: 1440, height: 900 }, 0.5);
  const height = await desktop.evaluate(() => document.documentElement.scrollHeight);
  await desktop.screenshot({
    path: join(OUT, `${file}-desktop.jpg`),
    type: 'jpeg',
    quality: 70,
    fullPage: true,
    clip: { x: 0, y: 0, width: 1440, height: Math.min(height, DESKTOP_MAX_HEIGHT) },
  });
  await desktop.close();

  const mobile = await open(id, { width: 390, height: 844 }, 1);
  await mobile.screenshot({ path: join(OUT, `${file}-mobile.jpg`), type: 'jpeg', quality: 72 });
  await mobile.close();
  console.log(`captured ${file}`);
}
await browser.close();
