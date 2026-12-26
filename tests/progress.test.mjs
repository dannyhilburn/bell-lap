import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, open, buildSeason, noSideScroll, shot, PHONE, DESKTOP } from './helpers.mjs';

let server, browser;
before(async () => { server = await serve(); browser = await launch(); });
after(async () => { await browser?.close(); await server?.close(); });

for (const [size, viewport] of [['phone', PHONE], ['desktop', DESKTOP]]) test(`check off a workout signed out, ${size}`, async () => {
  const page = await open(browser, server.url, { viewport });
  assert.equal(await page.locator('#today .card').count(), 0, 'no Today card before a season exists');
  await buildSeason(page);
  assert.equal(await page.textContent('#seasonPct'), '0%');
  assert.match(await page.textContent('#today'), /Today · Wed, Jan 6/);
  await page.locator('#weeks tr').first().click();
  const cards = page.locator('#days .day');
  await cards.nth(0).locator('.ck').click();
  assert.equal(await page.locator('#s3').isVisible(), true, 'ticking a card does not open the workout');
  assert.equal(await cards.nth(0).locator('.ck').getAttribute('aria-pressed'), 'true');
  assert.equal(await cards.nth(4).locator('.ck').count(), 0, 'rest days cannot be ticked');
  await cards.nth(1).click();
  await page.locator('#wdone .ck').click();
  assert.ok(await noSideScroll(page));
  await shot(page, `workout-${size}`);
  await page.locator('#n3').click(); await page.evaluate(() => openWeek(0));
  assert.match(await cards.nth(1).textContent(), /✓ Done/);
  assert.ok(await noSideScroll(page));
  await shot(page, `week-${size}`);
  await page.locator('#n2').click();
  assert.match(await page.textContent('#progress'), /2 of \d+ sessions done/);
  assert.match(await page.textContent('#weeks tr:first-child'), /2\/6 ✓/);
  assert.ok(await noSideScroll(page));
  await shot(page, `season-${size}`);

  await page.reload();
  assert.match(await page.textContent('#progress'), /2 of \d+ sessions done/, 'survives a refresh');
  assert.equal(await page.locator('#s1').isVisible(), true, 'still opens on Setup');
  assert.equal(await page.locator('#n2').isEnabled(), true);
  await page.locator('#today .ck').click();
  assert.match(await page.textContent('#progress'), /3 of/);
  await page.locator('#today .ck').click();
  assert.match(await page.textContent('#progress'), /2 of/, 'can be un-ticked');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('rebuilding with a new race time keeps the ticks', async () => {
  const page = await open(browser, server.url);
  await buildSeason(page);
  await page.locator('#today .ck').click();
  await page.locator('#n1').click();
  await buildSeason(page, { fields: { seedT: '11:05' } });
  assert.match(await page.textContent('#progress'), /1 of/);
  await page.context().close();
});

test('works when the browser blocks storage and when Firebase cannot load', async () => {
  const page = await open(browser, server.url, { visit: false, cloud: false });
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }));
  await page.goto(server.url);
  await buildSeason(page);
  assert.match(await page.textContent('#toast'), /blocking storage/);
  await page.locator('#today .ck').click();
  assert.match(await page.textContent('#progress'), /1 of/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('two open tabs do not wipe each other', async () => {
  const a = await open(browser, server.url); await buildSeason(a);
  const b = await open(browser, server.url, { context: a.context() });
  await b.evaluate(() => toggleDone('2027-01-05'));
  await a.evaluate(() => toggleDone('2027-01-06'));
  await b.reload();
  assert.match(await b.textContent('#progress'), /2 of/);
  await a.context().close();
});

test('every day has its own date, labels match, and races land on the real meet date', async () => {
  const page = await open(browser, server.url);
  for (const start of ['2027-01-04', '2027-01-07', '2027-01-09', '2027-01-10']) {
    await page.evaluate(() => go(1));
    await buildSeason(page, { fields: { start }, meets: [{ nm: 'Friday Night', dt: '2027-02-12', ty: 'B' }, { nm: 'State', dt: '2027-04-10', ty: 'A' }] });
    const r = await page.evaluate(() => seasonDays().map(x => ({ date: x.date, label: x.day.d, real: fromIso(x.date).toLocaleDateString('en-US', { weekday: 'short' }), type: x.day.type, moved: !!x.moved })));
    assert.equal(new Set(r.map(x => x.date)).size, r.length);
    assert.equal(r[0].date, start); assert.equal(r.length % 7, 0);
    assert.ok(r.every((x, i) => !i || x.date > r[i - 1].date));
    assert.ok(r.every(x => x.moved || x.label === x.real));
    assert.deepEqual(r.filter(x => x.type === 'race').map(x => x.date), ['2027-02-12', '2027-04-10']);
  }
  await page.context().close();
});

test('Today card before the season, on a rest day, and after it', async () => {
  for (const [now, want] of [['2027-01-01T15:00:00Z', /Your season starts Mon, Jan 4/], ['2027-01-08T15:00:00Z', /Rest day.*Next/], ['2027-06-01T15:00:00Z', /Season complete/]]) {
    const page = await open(browser, server.url, { now });
    await buildSeason(page);
    assert.match(await page.textContent('#today'), want);
    await page.context().close();
  }
});

test('a meet name cannot run as code', async () => {
  const page = await open(browser, server.url);
  await buildSeason(page, { meets: [{ nm: '"><img src=x onerror=window.pwned=1>', dt: '2027-01-09', ty: 'C' }, { nm: 'State', dt: '2027-04-10', ty: 'A' }] });
  await page.evaluate(() => { openWeek(0); openWorkout(5); });
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => window.pwned), undefined);
  await page.context().close();
});
