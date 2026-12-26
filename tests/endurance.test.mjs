import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import ICAL from 'ical.js';
import { serve, launch, open, buildSeason, noSideScroll, shot, PHONE, DESKTOP } from './helpers.mjs';

let server, browser;
before(async () => { server = await serve(); browser = await launch(); });
after(async () => { await browser?.close(); await server?.close(); });
const fill = (page, fields, rs) => page.evaluate(({ fields, rs }) => { setMode('endurance'); for (const [k, v] of Object.entries({ eStart: '2027-01-04', ...fields })) document.getElementById(k).value = v; races = rs; drawRaces(); }, { fields, rs });
const press = page => page.locator('#s1 button.btn:has-text("Build my season")').click();
const G = (dt, ds = 'marathon') => ({ nm: 'Goal', dt, ds, ty: 'A' });

test('every distance, mileage, day count and long-run day follows the rules', async () => {
  const page = await open(browser, server.url);
  const res = await page.evaluate(() => {
    const bad = []; let n = 0;
    setMode('endurance'); const set = (k, v) => { document.getElementById(k).value = v; };
    set('eSeedD', 'half'); set('eSeedT', '1:50:00');
    for (const race of Object.keys(RACES)) for (const [vol, peak, long] of [[12, 18, 4], [25, 40, 9], [45, 65, 16], [70, 90, 22]]) for (const dpw of [4, 5, 6, 7]) for (const day of [5, 6]) for (const [start, goal] of [['2027-01-04', '2027-05-01'], ['2027-01-07', '2027-05-02'], ['2027-01-04', '2027-02-15'], ['2027-01-04', '2027-10-20']]) {
      set('eRace', race); set('eVol', vol); set('ePeak', peak); set('eLong', long); set('eDpw', dpw); set('eDay', day); set('eStart', start);
      races = [{ nm: 'Goal', dt: goal, ds: race, ty: 'A' }, { nm: 'Tune', dt: '2027-01-30', ds: '10k', ty: 'B' }];
      const id = [race, vol, dpw, day, goal].join('/'), fail = m => bad.push(id + ': ' + m); n++;
      if (build({ quiet: true }) !== true) { fail('did not build'); continue; }
      const all = seasonDays(), goalDay = all.filter(x => x.day.goal), longs = [long];
      if (goalDay.length !== 1 || goalDay[0].date !== goal) fail('goal race not on its date');
      if (all.some(x => x.date > goal && x.day.type !== 'rest') || all.some(x => x.date < start && x.day.type !== 'rest')) fail('running outside the plan');
      const i = all.indexOf(goalDay[0]); if (all[i - 1].day.type === 'q' || all[i - 1].day.type === 'long') fail('hard day before goal race');
      if (all.filter(x => x.day.type === 'race').length !== 2) fail('tune-up missing');
      PLAN.weeks.forEach((w, k) => {
        const run = w.days.filter(d => d.type !== 'rest'), l = w.days.find(d => d.type === 'long'), last = k === PLAN.nw - 1;
        if (run.length > dpw) fail(`week ${k + 1} has ${run.length} runs`);
        if (run.some(d => !(d.mi > 0) || !d.title || !d.sub)) fail(`week ${k + 1} has an empty day`);
        if (w.days.filter(d => d.type === 'q').length > 2) fail('too many workouts');
        if (l && l.mi > Math.max(3, Math.max(...longs.slice(-4)) * 1.1 + .01)) fail(`week ${k + 1} long run jumps to ${l.mi}`);
        if (l && l.mi > RACES[race].long) fail('long run over the cap');
        if (l && l.mi > PLAN.longest) fail('longest wrong');
        if (!last && w.vol.mi > peak + 1) fail(`week ${k + 1} is ${w.vol.mi} mi against a ceiling of ${peak}`);
        if (/NaN|undefined|Infinity/.test(JSON.stringify(w.days))) fail('broken text');
        longs.push(Math.max(l ? l.mi : 0, ...w.days.filter(d => d.type === 'race').map(d => d.mi)));
      });
      if (/NaN|undefined|Infinity/.test(document.getElementById('s2').textContent)) fail('broken season text');
    }
    return { n, bad: bad.filter((b, i) => i % Math.ceil(bad.length / 12) === 0), count: bad.length };
  });
  assert.deepEqual(res, { n: 6 * 4 * 4 * 2 * 4, bad: [], count: 0 });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

for (const [size, viewport] of [['phone', PHONE], ['desktop', DESKTOP]]) test(`marathon plan from form to workout, export and refresh, ${size}`, async () => {
  const page = await open(browser, server.url, { viewport });
  assert.equal(await page.locator('#eRace').isVisible(), false, 'Standard is the default');
  await page.locator('#mode-endurance').click();
  assert.equal(await page.locator('#ev').isVisible(), false); assert.equal(await page.locator('#methods').isVisible(), false);
  assert.ok(await noSideScroll(page)); await shot(page, `endurance-setup-${size}`);
  await fill(page, { eSeedT: '1:44:00', eGoal: '3:30:00', eVol: '40', ePeak: '55', eLong: '14' }, [G('2027-05-02'), { nm: 'Spring Half', dt: '2027-04-04', ds: 'half', ty: 'C' }]);
  await press(page);
  assert.match(await page.textContent('#s2sub'), /Endurance Mode · Marathon · 5 days\/week/);
  assert.match(await page.textContent('#hrbox'), /goal is ahead of your current fitness/);
  assert.ok(await noSideScroll(page)); await shot(page, `endurance-season-${size}`);
  await page.locator('#today .ck').click(); assert.match(await page.textContent('#progress'), /1 of/);
  const fast = await page.evaluate(() => seasonDays().filter(x => x.day.title === 'Long run, fast finish').map(x => x.wi)); assert.ok(fast.length >= 2);
  await page.evaluate(i => openWeek(i), fast[0]); assert.ok(await noSideScroll(page)); await shot(page, `endurance-week-${size}`);
  await page.locator('#days .day', { hasText: 'fast finish' }).click();
  assert.match(await page.textContent('#wbody'), /at race pace.*carbs/s); await page.locator('#wdone .ck').click();
  assert.ok(await noSideScroll(page)); await shot(page, `endurance-long-${size}`);
  await page.evaluate(() => { openWeek(0); openWorkout(1); }); assert.match(await page.textContent('#wbody'), /Main set/);
  await page.evaluate(() => { openWeek(PLAN.nw - 1); openWorkout(6); }); assert.match(await page.textContent('#wbody'), /First 5 miles/); await shot(page, `endurance-race-${size}`);
  const last = await page.locator('#wbody .rst').last().textContent(); assert.match(last, /^3:(30:00|29:59|30:01)$/, 'splits add up to the goal');
  await page.reload();
  assert.match(await page.textContent('#progress'), /2 of/); assert.equal(await page.locator('#eRace').isVisible(), true); assert.equal(await page.inputValue('#eGoal'), '3:30:00');
  const ics = await page.evaluate(() => icsText(new Date())); assert.ok(new ICAL.Component(ICAL.parse(ics)).getAllSubcomponents('vevent').some(e => /Goal · Marathon/.test(e.getFirstPropertyValue('summary'))));
  assert.match(await page.evaluate(() => weekText(0)), /Long run, \d/);
  assert.deepEqual(page.errors, []); await page.context().close();
});

test('switching modes keeps both plans, their ticks and the track output', async () => {
  const page = await open(browser, server.url);
  await buildSeason(page); const before = await page.evaluate(() => weekText(0)); await page.locator('#today .ck').click();
  await page.locator('#n1').click(); await page.locator('#mode-endurance').click(); await press(page);
  assert.match(await page.textContent('#progress'), /0 of/, 'track ticks do not count toward the marathon');
  await page.locator('#n1').click(); await page.locator('#mode-track').click(); await press(page);
  assert.match(await page.textContent('#progress'), /1 of/);
  assert.equal((await page.evaluate(() => weekText(0))).replace('✓ ', ''), before);
  assert.equal(await page.textContent('#thA'), 'Fitness score'); await page.context().close();
});

test('a track season saves exactly the fields it did before Endurance Mode', async () => {
  const page = await open(browser, server.url);
  const keys = await page.evaluate(() => Object.keys(collectSettings()));
  assert.ok(!keys.some(k => k === 'mode' || k === 'races' || /^e[A-Z]/.test(k))); await page.context().close();
});

test('bad input gets a clear message, not a broken plan', async () => {
  const page = await open(browser, server.url);
  for (const [f, r, want] of [[{ eSeedT: '1:45' }, [G('2027-05-02')], /recent race time/], [{ eGoal: '3:30' }, [G('2027-05-02')], /goal time/], [{ eVol: '' }, [G('2027-05-02')], /miles you run/], [{}, [G('')], /start date/], [{}, [G('2027-01-20')], /between 4 weeks/]]) {
    await fill(page, { eSeedT: '1:50:00', eGoal: '', eVol: '30', ...f }, r); await press(page);
    assert.match(page.dialogs.at(-1), want); assert.equal(await page.locator('#s1').isVisible(), true);
  }
  await page.evaluate(() => { window.pwned = 0; }); await fill(page, { eVol: '30' }, [{ nm: '<img src=x onerror=pwned=1>', dt: '2027-05-02', ds: 'marathon', ty: 'A' }, { nm: '<img src=x onerror=pwned=1>', dt: '2027-03-07', ds: '10k', ty: 'B' }, { nm: '<img src=x onerror=pwned=1>', dt: '2028-03-07', ds: '10k', ty: 'B' }]);
  await press(page); await page.evaluate(() => { PLAN.weeks.forEach((_, i) => openWeek(i)); openWorkout(6); printSeason; }); await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => window.pwned), 0); await page.context().close();
});
