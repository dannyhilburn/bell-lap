import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import { serve, launch, open, noSideScroll, shot, ROOT, PHONE, DESKTOP } from './helpers.mjs';
let server, browser;
before(async () => { server = await serve(); browser = await launch(); });
after(async () => { await browser?.close(); await server?.close(); });

for (const [size, viewport] of [['phone', PHONE], ['desktop', DESKTOP]]) test(`user guide opens, links work, pictures load, ${size}`, async () => {
  const page = await open(browser, server.url, { viewport });
  await page.locator('#s1 a[href="guide.html"]').click(); await page.waitForURL('**/guide.html');
  const r = await page.evaluate(async () => { const im = [...document.images]; im.forEach(i => { i.loading = 'eager'; }); await Promise.all(im.map(i => i.decode())); return { n: im.length, links: [...document.querySelectorAll('.toc a')].every(a => document.querySelector(a.getAttribute('href'))) }; });
  assert.deepEqual(r, { n: 4, links: true }); assert.ok(await noSideScroll(page)); await shot(page, `guide-${size}`);
  await page.locator('.top').click(); await page.waitForSelector('#s1'); await page.context().close();
});
test('home screen manifest and icons exist', async () => {
  const m = JSON.parse(await readFile(ROOT + '/manifest.webmanifest', 'utf8')); for (const i of m.icons) await access(`${ROOT}/${i.src}`);
});
test('both flags ship off and nothing secret is in the files', async () => {
  const cfg = await readFile(ROOT + '/js/config.js', 'utf8');
  assert.match(cfg, /microsoftSignIn: false/); assert.match(cfg, /enabled: false, clientId: '', functionUrl: ''/); assert.match(cfg, /emulators: null/);
  for (const f of ['index.html', 'guide.html', 'strava-worker/worker.js', 'firebase.json', ...(await readdir(ROOT + '/js')).map(f => 'js/' + f)])
    assert.ok(!/client_secret['"]?\s*[:=]\s*['"][^'"]+|BEGIN [A-Z ]*PRIVATE KEY|refresh_token['"]?\s*[:=]\s*['"][^'"]+/i.test(await readFile(`${ROOT}/${f}`, 'utf8')), f);
});
