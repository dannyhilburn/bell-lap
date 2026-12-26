// Variety may only change how a session is split up. These run every method and event.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, open, buildSeason } from './helpers.mjs';

let server, browser, page;
before(async () => { server = await serve(); browser = await launch(); page = await open(browser, server.url); });
after(async () => { await browser?.close(); await server?.close(); });
const NEEDS = { norwegian: ['40', '55'], double: ['55', '70'], daniels: ['32', '45'], lydiard: ['32', '45'], tinman: ['32', '45'] };

const plans = (method, ev, extra = {}) => page.evaluate(({ method: m, ev, vol, peak, extra }) => {
  for (const [id, v] of Object.entries({ ev, vol, peak, dpw: '6', seedD: '3200', seedT: '11:20', maxSess: '0', start: '2027-01-04', ...extra })) document.getElementById(id).value = v;
  method = m; meets = [{ nm: 'State', dt: '2027-04-24', ty: 'A' }]; drawMeets(); drawMethods();
  const run = mix => { mixWorkouts = mix; build(); return PLAN.weeks.map((w, i) => ({ taper: !!w.vol.taper, miles: buildWeek(i).reduce((a, d) => a + (d.mi || 0), 0), types: buildWeek(i).map(d => d.type).join(),
    sess: buildWeek(i).flatMap(d => !d.sess ? [] : d.sess.double ? [d.sess.am, d.sess.pm] : [d.sess]).map(s => ({ name: s.name, tag: s.tag, m: setMetres(s.sets), sec: setSecs(s.sets),
      v: s.sets.map(r => r.dist / r.tgt), split: s.sets.map(r => `${r.n}x${r.dist}`).join('+'), shape: s.sets.map(r => r.dist).join('-'), kind: splitKind(s.sets[0]) + s.sets.length, reps: s.sets.map(r => [r.dist, r.tgt, r.rest]) })) })); };
  const out = { base: run(false), mixed: run(true) }; mixWorkouts = true; return out;
}, { method, ev, vol: NEEDS[method][0], peak: NEEDS[method][1], extra });

for (const method of Object.keys(NEEDS)) test(`variety keeps the training the same: ${method}`, async () => {
  for (const ev of ['800', '1600', '3200', '5000']) for (const seedT of ['9:40', '11:20', '15:30']) {
    const { base, mixed } = await plans(method, ev, { seedT });
    mixed.forEach((w, i) => {
      const b = base[i], at = `${method} ${ev} ${seedT} week ${i + 1}`;
      assert.equal(w.miles, b.miles, `${at} miles`); assert.equal(w.types, b.types, `${at} days`); assert.equal(w.sess.length, b.sess.length, at);
      if (w.taper) assert.deepEqual(w, b, `${at} taper`);
      w.sess.forEach((s, k) => {
        const o = b.sess[k], what = `${at} ${o.split} became ${s.split}`;
        assert.equal(s.tag, o.tag, what);
        assert.ok(s.m >= o.m * .9 - 1 && s.m <= o.m * 1.08 + 1, what);
        assert.ok(s.sec <= o.sec * 1.1 + 1, `${what} takes too long`);
        assert.ok(s.v.every(v => o.v.some(x => Math.abs(x - v) < 1e-6)), `${what} changed pace`);
      });
    });
  }
});

test('the same workout does not come back two weeks running', async () => {
  const left = [];
  for (const method of Object.keys(NEEDS)) for (const ev of ['800', '1600', '3200', '5000']) {
    const { mixed } = await plans(method, ev);
    mixed.slice(1).forEach((w, i) => w.taper || w.sess.forEach(s => { if (s.name !== 'Time trial' && mixed[i].sess.some(p => p.name === s.name && p.shape === s.shape)) left.push(`${method} ${ev} week ${i + 2} ${s.name} ${s.split}`); }));
  }
  assert.deepEqual(left, []);
});

test('a session time limit still holds', async () => {
  for (const method of Object.keys(NEEDS)) {
    const { base, mixed } = await plans(method, '1600', { maxSess: '60' });
    mixed.forEach((w, i) => w.sess.forEach((s, k) => assert.ok(s.sec <= base[i].sess[k].sec * 1.1 + 1)));
    const over = await page.evaluate(() => PLAN.weeks.flatMap((w, i) => { const b = baseSessions(w); return PLAN.mixed[i].filter((s, k) => setSecs(s.sets) > Math.max(b.capSec, setSecs(b.sess[k].sets)) + 1).map(s => s.name); }));
    assert.deepEqual(over, [], method);
  }
});

test('easy heart rate works on its own and changes no pace', async () => {
  await page.reload();
  const read = () => page.evaluate(() => PLAN.weeks.map((w, i) => buildWeek(i).filter(d => d.type === 'easy' || d.type === 'long').map(d => [d.sub, d.detail])));
  await buildSeason(page); const before = await read();
  await page.evaluate(() => go(1)); await page.fill('#hrcap', '141'); assert.match(await page.locator('#hrpreview').innerText(), /under 141 bpm/);
  await page.locator('#s1 button.btn:has-text("Build my season")').click(); const now = await read();
  assert.deepEqual(now.flat().map(x => x[0]), before.flat().map(x => x[0]));
  assert.ok(now.flat().every(x => x[1] === 'Stay under 141 bpm'));
});

test('Setup shows the matching race and an estimate for each pace', async () => {
  await page.evaluate(() => go(1)); await page.fill('#seedT', '11:20');
  assert.equal(await page.getAttribute('#pT', 'placeholder'), 'estimate 6:19');
  await page.selectOption('#pUnit', '400'); assert.match(await page.getAttribute('#pR', 'placeholder'), /estimate 1:20|estimate 1:21/);
  assert.match(await page.locator('#s1').innerText(), /Between your 10K and half marathon race pace/);
  assert.deepEqual(page.errors, []);
});
