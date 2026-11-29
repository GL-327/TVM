// Renders the Apps tiles as sharp PNGs from the same artwork and CSS the Windows/React app uses.
// Each tile is 568 x 310 (twice the 284 x 155 base, so it stays sharp at 1080p and under the 2x / 2.8x tile scale).
// Needs Playwright's Chromium (apps/ui installs it). Run: node apps/roku/scripts/make-app-tiles.mjs
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..', '..', '..');
const out = join(here, '..', 'images', 'apps');

function findPlaywright() {
  const store = join(repo, 'node_modules', '.pnpm');
  const dir = readdirSync(store).find((name) => name.startsWith('playwright-core@'));
  if (!dir) throw new Error('playwright-core not found; run pnpm install');
  return createRequire(import.meta.url)(join(store, dir, 'node_modules', 'playwright-core'));
}

const APPS = [
  ['tvm-stream', '#2f6bff', '/apps/tvm.png'],
  ['netflix', '#e50914', '/apps/netflix.svg'],
  ['prime', '#00a8e1', '/apps/marks/prime.svg'],
  ['max', '#002be7', '/apps/marks/max.svg'],
  ['appletv', '#141414', '/apps/marks/appletv.svg'],
  ['disney', '#113c8c', '/apps/marks/disney.svg'],
  ['hulu', '#1ce783', '/apps/marks/hulu.svg'],
  ['peacock', '#000000', '/apps/marks/peacock.svg'],
  ['youtube', '#ffffff', '/apps/youtube.svg'],
  ['freevee', '#111111', '/apps/marks/freevee.svg'],
  ['iplayer', '#ffffff', '/apps/marks/iplayer.svg'],
  ['paramount', '#ffffff', '/apps/marks/paramount.svg'],
  ['tubi', '#fa382f', '/apps/marks/tubi.svg'],
  ['pluto', '#000000', '/apps/marks/pluto.svg'],
  ['starz', '#ffffff', '/apps/marks/starz.svg'],
  ['fox', '#ffffff', '/apps/marks/fox.svg'],
];

const W = 568;
const H = 310;
const ui = join(repo, 'apps', 'ui');
const css = (p) => `<link rel="stylesheet" href="${pathToFileURL(p).href}">`;

const { chromium } = findPlaywright();
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'tvm-tiles-'));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
for (const [id, accent, icon] of APPS) {
  const src = pathToFileURL(join(ui, 'public', icon.replace(/^\//, ''))).href;
  const html = `<!doctype html><html><head><meta charset="utf-8">
    ${css(join(repo, 'packages', 'design', 'src', 'tokens.css'))}${css(join(ui, 'src', 'app.css'))}${css(join(ui, 'src', 'components', 'BrandMark.css'))}
    <style>html,body{margin:0;background:#000;overflow:hidden;font-size:${(W / 142.4).toFixed(3)}px}
    .app-card,.app-card__art{width:${W}px!important;height:${H}px!important;border-radius:0!important;box-shadow:none!important;margin:0}</style></head>
    <body><span class="app-card app-card--grid app-card--${id}"><span class="app-card__art" style="background:${accent}">
    <img class="app-card__icon" src="${src}" alt=""></span></span></body></html>`;
  const htmlFile = join(tmp, `${id}.html`);
  writeFileSync(htmlFile, html);
  await page.goto(pathToFileURL(htmlFile).href, { waitUntil: 'load' });
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
  const file = join(out, `${id}.png`);
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: W, height: H } });
  console.log('wrote', file);
}
await browser.close();
rmSync(tmp, { recursive: true, force: true });
if (!existsSync(out)) process.exit(1);
