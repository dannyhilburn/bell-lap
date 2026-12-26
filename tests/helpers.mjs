// Shared test plumbing: a static file server, a browser, and local copies of
// the Firebase SDK files that the live page loads from Google's CDN.
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

export const ROOT = process.env.BELLLAP_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SDK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../node_modules/firebase');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.css': 'text/css', '.svg': 'image/svg+xml' };

export async function serve(root = ROOT) {
  const server = http.createServer(async (req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(root, rel.endsWith('/') ? rel + 'index.html' : rel);
    try {
      if (!file.startsWith(root)) throw new Error('outside root');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end('not found'); }
  });
  await new Promise(r => server.listen(0, 'localhost', r));
  return { url: `http://localhost:${server.address().port}/`, close: () => new Promise(r => { server.closeAllConnections(); server.close(r); }) };
}

export const PHONE = { width: 390, height: 844 };
export const DESKTOP = { width: 1280, height: 900 };
export const NOW = '2027-01-06T15:00:00Z';   // a Wednesday

// CHROME_PATH lets the tests use a browser that is already installed.
export const launch = () => chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });

/* A fresh browser profile. `config` replaces js/config.js values; `cloud:false`
   blocks the Firebase SDK, which is what a school network filter looks like. */
export async function open(browser, url, { viewport = DESKTOP, config, cloud = true, now = NOW, timezone = 'America/New_York', context, visit = true } = {}) {
  const ctx = context || await browser.newContext({ viewport, timezoneId: timezone, locale: 'en-US', acceptDownloads: true, hasTouch: viewport.width < 600 });
  const page = await ctx.newPage();
  page.errors = []; page.dialogs = []; page.outside = [];
  page.on('pageerror', e => page.errors.push(String(e)));
  page.on('dialog', d => { page.dialogs.push(d.message()); page.dismissNext ? d.dismiss() : d.accept(); });
  if (now) await page.clock.setFixedTime(new Date(now));
  await page.route(u => !['localhost', '127.0.0.1'].includes(u.hostname) && /^https?:$/.test(u.protocol), async route => {
    const u = new URL(route.request().url());
    const m = u.hostname === 'www.gstatic.com' && u.pathname.match(/^\/firebasejs\/[\d.]+\/(firebase-[a-z]+\.js)$/);
    if (m && cloud) return route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: await readFile(path.join(SDK, m[1])) });
    if (!m) page.outside.push(u.hostname);
    return route.abort();
  });
  if (config) await page.route('**/js/config.js', async route => {
    const src = await readFile(path.join(ROOT, 'js/config.js'), 'utf8');
    return route.fulfill({ contentType: 'text/javascript', body: `${src}\nObject.assign(window.BELLLAP_CONFIG, ${JSON.stringify(config)});` });
  });
  if (visit) await page.goto(url);
  return page;
}

export const noSideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

export const shot = async (page, name) => {
  await mkdir(path.join(ROOT, 'test-output'), { recursive: true });
  await page.screenshot({ path: path.join(ROOT, 'test-output', name + '.png') });
};
/* Set Setup fields and meets, then press the real Build button. */
export async function buildSeason(page, { fields = {}, meets, method } = {}) {
  await page.evaluate(({ fields, m, k }) => {
    for (const [id, v] of Object.entries({ start: '2027-01-04', ...fields })) document.getElementById(id).value = v;
    meets = m; if (k) method = k; drawMeets(); drawMethods();
  }, { fields, k: method, m: meets || [{ nm: 'Invite', dt: '2027-02-20', ty: 'C' }, { nm: 'State', dt: '2027-04-10', ty: 'A' }] });
  await page.locator('#s1 button.btn:has-text("Build my season")').click();
}
