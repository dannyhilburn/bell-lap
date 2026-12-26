import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import ICAL from 'ical.js';
import { serve, launch, open, buildSeason, noSideScroll, shot, PHONE, DESKTOP } from './helpers.mjs';

let server, browser;
before(async () => { server = await serve(); browser = await launch(); });
after(async () => { await browser?.close(); await server?.close(); });
const download = async (page, click) => {
  const [d] = await Promise.all([page.waitForEvent('download'), click()]);
  return { name: d.suggestedFilename(), text: await readFile(await d.path(), 'utf8') };
};

for (const [size, viewport] of [['phone', PHONE], ['desktop', DESKTOP]]) {
  test(`calendar file, ${size}`, async () => {
    const page = await open(browser, server.url, { viewport });
    await buildSeason(page, { meets: [{ nm: 'Relays, Night; "Fast" café 🏃', dt: '2027-02-12', ty: 'B' }, { nm: 'State', dt: '2027-04-10', ty: 'A' }] });
    const f = await download(page, () => page.locator('text=Calendar file').click());
    assert.match(f.name, /^bell-lap-2027-01-06\.ics$/);
    assert.ok(f.text.split('\r\n').every(l => Buffer.byteLength(l) <= 75), 'lines folded at 75 bytes');
    assert.ok(!/[^\r]\n/.test(f.text));
    const events = new ICAL.Component(ICAL.parse(f.text)).getAllSubcomponents('vevent').map(e => new ICAL.Event(e));
    const planned = await page.evaluate(() => seasonDays().filter(isPlanned).map(x => ({ date: x.date, title: x.day.title, mi: x.day.mi })));
    assert.equal(events.length, planned.length);
    events.forEach((e, i) => { assert.equal(e.startDate.toString(), planned[i].date); assert.ok(e.startDate.isDate); assert.equal(e.duration.toSeconds(), 86400); assert.equal(e.summary, `${planned[i].title} (${planned[i].mi} mi)`); });
    assert.equal(new Set(events.map(e => e.uid)).size, events.length);
    assert.ok(events.some(e => e.summary.startsWith('Relays, Night; "Fast" café 🏃')));
    assert.ok(await noSideScroll(page));
    await page.locator('.acts').first().scrollIntoViewIfNeeded(); await shot(page, `export-${size}`);
    await page.context().close();
  });

  test(`back up, lose everything, restore, undo, ${size}`, async () => {
    const page = await open(browser, server.url, { viewport });
    await buildSeason(page, { fields: { vol: '28' } });
    await page.locator('#today .ck').click();
    const f = await download(page, () => page.locator('text=Back up').click());
    const file = { name: f.name, mimeType: 'application/json', buffer: Buffer.from(f.text) };

    const fresh = await open(browser, server.url, { viewport });
    await fresh.locator('#s1 input[type=file]').setInputFiles(file);
    await fresh.waitForSelector('#s2:not(.hide)');
    assert.match(await fresh.textContent('#progress'), /1 of/);
    assert.equal(await fresh.inputValue('#vol'), '28');
    await fresh.reload(); assert.match(await fresh.textContent('#progress'), /1 of/);
    await fresh.context().close();

    await page.evaluate(() => { toggleDone('2027-01-06'); toggleDone('2027-01-04'); toggleDone('2027-01-05'); });
    await page.locator('#s2 input[type=file]').setInputFiles(file);
    await page.waitForFunction(() => /1 of/.test(document.getElementById('progress').textContent));
    assert.match(page.dialogs.at(-1), /Replace the season/);
    assert.equal(await page.evaluate(() => isDone('2027-01-06') && !isDone('2027-01-04')), true);
    await page.locator('#toast button').click();
    assert.equal(await page.evaluate(() => !isDone('2027-01-06') && isDone('2027-01-04') && isDone('2027-01-05')), true, 'undo');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
}

test('bad backups change nothing', async () => {
  const page = await open(browser, server.url);
  await buildSeason(page); await page.locator('#today .ck').click();
  const saved = () => page.evaluate(() => localStorage.getItem('bellLap.v1.anon'));
  const was = await saved();
  for (const text of ['not json', '[]', 'null', '{"app":"other"}', '{"app":"bell-lap","kind":"backup","version":1}', '{"app":"bell-lap","kind":"backup","version":9,"season":{"t":1,"settings":{"start":"2027-01-04"}}}']) {
    assert.equal(await page.evaluate(t => restoreText(t), text), false, text);
    assert.equal(await saved(), was);
  }
  const ticks = () => page.evaluate(() => progressOf(seasonDays()).done);
  await page.evaluate(() => restoreText('{"app":"bell-lap","kind":"backup","version":1,"season":{"t":1,"settings":{"start":"2027-01-04","seedT":"","meets":[]}}}'));
  assert.equal(await ticks(), 1, 'a backup that cannot build a plan is rolled back');
  await page.evaluate(() => { window.pwned = 0; restoreText(JSON.stringify({ app: 'bell-lap', kind: 'backup', version: 1, season: { t: 1, settings: { ...collectSettings(), ev: '<b>', meets: [{ nm: '<img src=x onerror=pwned=1>', dt: '2027-04-10', ty: 'A' }] } } })); openWeek(13); });
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => window.pwned), 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('print view holds the whole season and leaves the screen alone', async () => {
  const page = await open(browser, server.url, { now: null, visit: false });
  await page.addInitScript(() => { window.print = () => { window.printed = true; }; });
  await page.goto(server.url);
  await buildSeason(page);
  await page.locator('text=Print or PDF').click();
  assert.equal(await page.evaluate(() => window.printed), true);
  const pdf = await page.pdf({ format: 'Letter', margin: { top: '12mm', bottom: '12mm', left: '12mm', right: '12mm' } });
  await writeFile(new URL('../test-output/season.pdf', import.meta.url), pdf);
  assert.equal(await page.locator('#printView tr').count(), 15 * 7);
  assert.equal(await page.locator('#s2').isVisible(), true);
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  assert.equal(await page.evaluate(() => document.body.classList.contains('printing')), false);
  await page.context().close();
});

test('share a week as text', async () => {
  const page = await open(browser, server.url);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await buildSeason(page); await page.locator('#today .ck').click();
  await page.evaluate(() => openWeek(0));
  await page.locator('text=Share this week').click();
  await page.waitForSelector('#toast:not(.hide)');
  const t = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(t.split('\n').length, 8);
  assert.match(t, /✓ Wed, Jan 6: Easy run/); assert.match(t, /Thu, Jan 7: Threshold intro, \d+ mi\. 3 x 1 mi in/); assert.match(t, /Fri, Jan 8: Rest/);
  await page.context().close();
});
