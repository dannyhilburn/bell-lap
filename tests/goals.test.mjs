import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, open, buildSeason, noSideScroll, shot, PHONE, DESKTOP } from './helpers.mjs';
let server, browser;
before(async () => { server = await serve(); browser = await launch(); });
after(async () => { await browser?.close(); await server?.close(); });

test('a 5K XC time is read as 5000 m, and 8000 m still works', async () => {
  const page = await open(browser, server.url);
  const label = (await page.locator('#seedD option').allTextContents());
  assert.deepEqual(label, ['1600m', '3200m', '5000m / 5K XC', '8000m / 8K XC']);
  await page.selectOption('#seedD', { label: '5000m / 5K XC' }); await page.fill('#seedT', '19:00'); await buildSeason(page);
  assert.equal(await page.evaluate(() => PLAN.V0.toFixed(1)), '52.9'); assert.match(await page.textContent('#vdotline'), /5000m in 19:00/);
  await buildSeasonAgain(page, '8000', '31:30'); assert.match(await page.textContent('#vdotline'), /8000m in 31:30/);
  await page.context().close();
});
const buildSeasonAgain = async (page, d, t) => { await page.locator('#n1').click(); await buildSeason(page, { fields: { seedD: d, seedT: t } }); };

for (const [size, viewport] of [['phone', PHONE], ['desktop', DESKTOP]]) test(`set goals while building, see them, keep them, ${size}`, async () => {
  const page = await open(browser, server.url, { viewport });
  assert.equal(await page.locator('#goal2').isDisabled(), true);
  await page.selectOption('#ev2', '800'); await page.fill('#goal1', '5:10'); await page.fill('#goal2', '2:10');
  assert.match(await page.textContent('#goal1Label'), /1600m/); assert.match(await page.textContent('#goal1Hint'), /1:18 per 400.*7\.\d s faster/);
  await page.locator('#goal1').scrollIntoViewIfNeeded(); assert.ok(await noSideScroll(page)); await shot(page, `goals-setup-${size}`);
  await buildSeason(page);
  assert.match(await page.textContent('#goalbox'), /5:10.*On track.*2:10.*Long-term/s);
  assert.ok(await noSideScroll(page)); await page.locator('#goalbox').scrollIntoViewIfNeeded(); await shot(page, `goals-season-${size}`);
  await page.evaluate(() => { openWeek(13); openWorkout(5); });
  assert.match(await page.textContent('#wgoal'), /Your goal: 5:10.*At 1600m5:10/s); await page.locator('#wgoal').scrollIntoViewIfNeeded(); assert.ok(await noSideScroll(page)); await shot(page, `goals-race-${size}`);
  await page.evaluate(() => { openWeek(0); openWorkout(1); }); assert.equal(await page.textContent('#wgoal'), '');
  await page.reload(); assert.equal(await page.inputValue('#goal1'), '5:10'); assert.match(await page.textContent('#goalbox'), /5:10/);
  assert.deepEqual(page.errors, []); await page.context().close();
});

test('a goal never changes the workouts, and blank goals leave saved seasons as they were', async () => {
  const page = await open(browser, server.url), plan = () => page.evaluate(() => JSON.stringify([PLAN.weeks.map((w, i) => buildWeek(i))]));
  await buildSeason(page); const was = await plan(); assert.ok(!('goal1' in await page.evaluate(() => collectSettings()))); assert.equal(await page.textContent('#goalbox'), '');
  await buildSeason_(page, '4:20'); assert.equal(await plan(), was);
  await page.evaluate(() => { const d = collectSettings(); delete d.goal1; applySettings(d); }); assert.equal(await page.inputValue('#goal1'), '');
  await page.context().close();
});
const buildSeason_ = async (page, goal) => { await page.locator('#n1').click(); await buildSeason(page, { fields: { goal1: goal } }); };

test('verdicts and bad goals', async () => {
  const page = await open(browser, server.url);
  for (const [g, want] of [['5:30', /Ready now/], ['5:08', /On track/], ['5:03', /Stretch/], ['4:30', /Long-term/]]) { await page.evaluate(() => go(1)); await buildSeason(page, { fields: { goal1: g } }); assert.match(await page.textContent('#goalbox'), want, g); }
  for (const g of ['abc', '0:30', '450:00']) { await page.evaluate(() => go(1)); await buildSeason(page, { fields: { goal1: g } }); assert.match(page.dialogs.at(-1), /Check your 1600m goal/); assert.equal(await page.locator('#s1').isVisible(), true); }
  await page.context().close();
});

test('endurance goal gets a live check', async () => {
  const page = await open(browser, server.url); await page.locator('#mode-endurance').click(); await page.fill('#eSeedT', '1:44:00');
  for (const [g, want] of [['3:50:00', /8:46 per mile.*supports this/], ['3:36:00', /good day/], ['3:15:00', /Faster than/], ['3:30', /Enter a time/], ['', /Blank uses/]]) { await page.fill('#eGoal', g); assert.match(await page.textContent('#eGoalHint'), want); }
  await page.context().close();
});

test('the recent race is the first thing Setup asks for, in both modes', async () => {
  const page = await open(browser, server.url);
  const first = () => page.evaluate(() => [...document.querySelectorAll('#setup select, #setup input, .card select, .card input')].find(e => e.offsetParent).id);
  assert.equal(await first(), 'seedD');
  await page.click('#mode-endurance'); assert.equal(await first(), 'eSeedD');
  await page.context().close();
});
