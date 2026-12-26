// Typed-in paces, and the order of the training paces.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, open, buildSeason, noSideScroll, shot, PHONE } from './helpers.mjs';
let server, browser;
before(async () => { server = await serve(); browser = await launch(); });
after(async () => { await browser?.close(); await server?.close(); });

const RUNNER = { seedD: '5000', seedT: '21:26', lthr: '165', hrmax: '181', hrrest: '45', hrcap: '140', pT: '7:45', pI: '7:00', pR: '6:45' };
const cards = page => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#paces .p')].map(c => [c.querySelector('.k').firstChild.textContent.trim(), parseT(c.querySelector('.v').textContent.replace('/mi', ''))])));

test('a slower threshold pace slows easy pace, and easy shows the middle of its range', async () => {
  for (const viewport of [PHONE, undefined]) {
    const page = await open(browser, server.url, { viewport });
    assert.equal(await page.locator('#pSUB').isVisible(), false);
    await buildSeason(page, { fields: { ...RUNNER, pT: '' } }); const before = await cards(page);
    await page.evaluate(() => go(1)); await buildSeason(page, { fields: RUNNER }); const now = await cards(page);
    assert.ok(now.Easy > before.Easy + 15, `${before.Easy} to ${now.Easy}`); assert.equal(now.Threshold, 465);
    assert.deepEqual(Object.keys(now), ['Easy', 'Threshold', 'Hard interval', 'Speed']);
    const { fast, slow, share } = await page.evaluate(() => { const h = PLAN.weeks[0].hr; return { fast: secFor(h.vFast, 1609.344), slow: secFor(h.vSlow, 1609.344), share: h.pct }; });
    assert.ok(fast < now.Easy && now.Easy < slow && Math.abs(now.Easy - (fast + slow) / 2) < 5); assert.ok(share > .59 && share < .74);
    assert.match(await page.textContent('#paces'), /Middle of \d+:\d\d–\d+:\d\d/);
    assert.ok(await noSideScroll(page)); await page.locator('#paces').scrollIntoViewIfNeeded(); await shot(page, `paces-${viewport ? 'phone' : 'desktop'}`);
    assert.deepEqual(page.errors, []); await page.context().close();
  }
});

test('the Setup preview reacts to the threshold pace and matches the season', async () => {
  const page = await open(browser, server.url);
  await buildSeason(page, { fields: RUNNER });
  const band = await page.evaluate(() => `${perMi(PLAN.weeks[0].hr.vFast)} – ${perMi(PLAN.weeks[0].hr.vSlow)}/mi`);
  await page.evaluate(() => go(1)); await page.fill('#pT', ''); await page.fill('#pT', RUNNER.pT); assert.ok((await page.textContent('#hrpreview')).includes(band));
  await page.fill('#pT', ''); assert.ok(!(await page.textContent('#hrpreview')).includes(band));
  await page.context().close();
});

test('paces stay in order for every method, with or without heart rate and typed paces', async () => {
  const page = await open(browser, server.url);
  const bad = await page.evaluate(() => {
    const set = o => Object.entries(o).forEach(([k, v]) => { document.getElementById(k).value = v; }), out = []; let n = 0;
    const own = [{ pT: '', pI: '' }, { pT: '7:45', pI: '7:00' }, { pT: '9:30', pI: '' }, { pT: '6:40', pI: '6:30' }, { pT: '', pI: '7:05' }, { pT: '8:00', pI: '7:58' }];
    for (const m of ['daniels', 'norwegian', 'double', 'lydiard', 'tinman']) for (const p of own) for (const hr of [['', '', ''], ['165', '181', '45'], ['165', '', '']]) {
      set({ seedD: '5000', seedT: '21:26', vol: '55', peak: '60', pR: '', pSUB: '5:00', ...p, lthr: hr[0], hrmax: hr[1], hrrest: hr[2] }); method = m; build({ quiet: true });
      for (const w of PLAN.weeks) { n++;
        const v = [easyV(w.V, w.hr, S.adj), ...['SUB', 'T', 'CV', 'I'].map(k => zoneV(w.V, k, S.adj))].slice(0, p.pT === '9:30' ? 4 : 5);
        if (v.some((x, i) => i && !(x > v[i - 1]))) out.push([m, p, hr, v.map(x => perMi(x))]);
      }
    }
    return { out: out.slice(0, 5), n };
  });
  assert.deepEqual(bad.out, []); assert.ok(bad.n > 500);
  await page.context().close();
});

test('steady and fast steady show only for the methods that use them', async () => {
  const page = await open(browser, server.url);
  for (const m of ['daniels', 'norwegian', 'double', 'lydiard', 'tinman']) {
    await page.evaluate(() => go(1)); await buildSeason(page, { method: m, fields: { vol: '55', peak: '60' } });
    const [tags, names] = await page.evaluate(() => [PLAN.weeks.flatMap((w, i) => buildWeek(i)).flatMap(d => !d.sess ? [] : d.sess.double ? [d.sess.am, d.sess.pm] : [d.sess]).flatMap(s => s.sets.map(x => x.label)), document.getElementById('paces').textContent]);
    assert.equal(names.includes('Steady'), tags.includes('steady pace'), m); assert.equal(names.includes('Fast steady'), tags.includes('fast steady pace'), m);
  }
  await page.context().close();
});
