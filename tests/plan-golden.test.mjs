// Locks the plan output in two layers.
// 1. golden/numbers.json: every date, workout type, mileage, rep count, distance,
//    pace and rest, hashed week by week. Made from the app as it was BEFORE any
//    feature work (commit b0a9a61). Nothing regenerates it: a difference means the
//    training itself changed, which feature or wording work must never do.
//    One entry was replaced on purpose: extra-own-paces-and-prs, when steady pace
//    stopped being typed in and began to follow the runner's threshold pace.
// 2. golden/<scenario>.json: the full output with its wording. After a deliberate
//    wording change: UPDATE_GOLDEN=1 npm run test:plan
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { serve, launch, open } from './helpers.mjs';

const BASE = { ev: '1600', ev2: '', dpw: '6', seedD: '3200', seedT: '11:20', spD: '400', spT: '57.5', vol: '32', peak: '45',
  start: '2027-01-04', maxSess: '0', lthr: '', hrmax: '', hrrest: '', hrcap: '', pSUB: '', pT: '', pI: '', pR: '', pUnit: 'mi',
  pr800: '', pr1600: '', pr3200: '', pr5000: '', tage: '1.0' };
const MEETS = [['Opener', '2027-01-30', 'C'], ['Invite', '2027-02-20', 'C'], ['Conference', '2027-03-20', 'B'], ['State', '2027-04-10', 'A']];
const NEEDS = { norwegian: { vol: '40', peak: '55' }, double: { vol: '55', peak: '70', dpw: '7' } };
const METHODS = ['daniels', 'norwegian', 'double', 'lydiard', 'tinman'];

const scenarios = {};
for (const ev of ['800', '1600', '3200', '5000']) for (const m of METHODS)
  scenarios[`${ev}-${m}`] = { method: m, fields: { ...BASE, ...NEEDS[m], ev } };
const extra = (name, method, fields, meets) => { scenarios[`extra-${name}`] = { method, meets, fields: { ...BASE, ...NEEDS[method], ...fields } }; };
extra('hr-full', 'daniels', { lthr: '178', hrmax: '200', hrrest: '48' });
extra('hr-lthr-only', 'tinman', { lthr: '178' });
extra('hr-override', 'daniels', { lthr: '178', hrmax: '200', hrrest: '48', hrcap: '150' });
extra('own-paces-and-prs', 'norwegian', { pSUB: '6:20', pT: '6:00', pI: '5:25', pR: '4:55', pr800: '2:08', pr1600: '4:50', pr3200: '10:40', pr5000: '18:30' });
extra('paces-per-400', 'daniels', { pUnit: '400', pT: '92', pR: '74' });
extra('time-cap-45', 'double', { maxSess: '45' });
extra('time-cap-60', 'daniels', { maxSess: '60', ev2: '800' });
extra('four-days', 'lydiard', { dpw: '4', tage: '1.5' });
extra('five-days', 'tinman', { dpw: '5', tage: '0.65', ev: '3200' });
extra('midweek-start', 'daniels', { start: '2027-01-07' });
extra('short-season', 'daniels', { start: '2027-03-01' });
extra('long-season', 'lydiard', { start: '2026-10-05' });
extra('friday-meet', 'daniels', {}, [['Friday Night', '2027-02-12', 'B'], ['State', '2027-04-10', 'A']]);
extra('no-a-meet', 'daniels', { seedD: '1600', seedT: '5:05', spD: '200', spT: '26.4', ev: '800' }, [['Dual', '2027-02-13', 'C'], ['League', '2027-03-13', 'B']]);

let server, browser, page;
before(async () => { server = await serve(); browser = await launch(); page = await open(browser, server.url); });
after(async () => { await browser?.close(); await server?.close(); });

// mix: false shows the plan underneath, before js/variety.js splits the workouts
async function capture({ method: m, fields, meets: ms = MEETS }, mix = true) {
  return page.evaluate(async ({ m, fields, ms, mix }) => {
    mixWorkouts = mix;
    for (const [id, v] of Object.entries(fields)) document.getElementById(id).value = v;
    method = m; meets = ms.map(([nm, dt, ty]) => ({ nm, dt, ty })); drawMeets(); drawMethods(); drawHR();
    build();
    const r = v => typeof v === 'number' ? +v.toFixed(6) : v;
    const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
    const text = el => el.textContent.replace(/\s+/g, ' ').trim();
    const html = async id => sha(document.getElementById(id).innerHTML);
    const sess = s => s.double ? { am: sess(s.am), pm: sess(s.pm), note: s.note }
      : { name: s.name, tag: s.tag, note: s.note, sets: s.sets.map(x => [x.n, x.dist, r(x.tgt), x.rest, x.label, x.tag, x.prog].join('|')) };
    const out = {
      headline: [text(s2h), text(s2sub), text(document.getElementById('kpis')), text(vdotline)],
      season: { V0: r(PLAN.V0), Vend: r(PLAN.Vend), gain: r(PLAN.gain), nw: PLAN.nw, est800: r(PLAN.est800), ASR: r(PLAN.ASR) },
      html: { paces: await html('paces'), hrbox: await html('hrbox'), asrbox: await html('asrbox'), phasebar: await html('phasebar') },
      weekRows: [...document.querySelectorAll('#weeks tr')].map(text), weeks: [] };
    for (let i = 0; i < PLAN.nw; i++) {
      const w = PLAN.weeks[i]; openWeek(i);
      const wk = { from: w.ws.toDateString(), to: w.we.toDateString(), phase: w.phase.name, step: w.step, V: r(w.V),
        mi: w.vol.mi, down: !!w.vol.down, taper: !!w.vol.taper, meet: w.meet ? `${w.meet.nm} ${w.meet.dt} ${w.meet.ty}` : null,
        goal: Object.fromEntries(['800', '1600', '3200', '5000'].map(e => [e, r(weekGoal(e, i).t)])),
        warn: await html('weekwarn'),
        cards: [...document.querySelectorAll('#days .day')].map(c => ['.tt', '.dd', '.mi'].flatMap(q => [...c.querySelectorAll(q)].map(text)).join(' / ')),
        days: [] };
      const days = WEEK;
      for (let j = 0; j < 7; j++) {
        const d = days[j], row = [d.d, d.type, d.title, d.sub, d.detail, d.mi].join(' | ');
        const day = { row }; if (d.sess) day.sess = sess(d.sess);
        if (d.type === 'q' || d.type === 'race') { openWorkout(j); day.page = await sha(['s4h', 's4sub', 'wkpis', 'wbody'].map(id => document.getElementById(id).innerHTML).join('')); }
        wk.days.push(day);
      }
      out.weeks.push(wk);
    }
    return out;
  }, { m, fields, ms, mix });
}

// Everything in a plan except its wording: one short hash per week.
export function numbersOnly(plan) {
  const digits = s => (s.match(/\d+(?:[:.]\d+)*/g) || []).join(' ');
  const sess = s => s.am ? [sess(s.am), sess(s.pm)] : [s.tag, s.sets.map(x => { const [n, dist, tgt, rest, , tag] = x.split('|'); return [n, dist, tgt, rest, tag]; })];
  const hash = v => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 12);
  return { season: plan.season, weeks: plan.weeks.map(w => hash([w.from, w.to, w.step, w.V, w.mi, w.down, w.taper, w.meet, w.goal,
    w.days.map(d => { const [day, type, , sub, detail, mi] = d.row.split(' | '); return [day, type, digits(sub), digits(detail.replace(/(\/| per )400/g, '')), mi, d.sess ? sess(d.sess) : 0]; })])) };
}
const NUMBERS = JSON.parse(await readFile(new URL('./golden/numbers.json', import.meta.url), 'utf8'));

for (const [name, sc] of Object.entries(scenarios)) test(`plan output unchanged: ${name}`, async () => {
  const file = new URL(`./golden/${name}.json`, import.meta.url);
  const got = await capture(sc);
  assert.deepEqual(numbersOnly(await capture(sc, false)), NUMBERS[name], 'the training itself changed');
  if (process.env.UPDATE_GOLDEN) return writeFile(file, JSON.stringify(got, null, 1) + '\n');
  assert.deepEqual(got, JSON.parse(await readFile(file, 'utf8')));
});

test('no script errors while building every plan', () => assert.deepEqual(page.errors, []));
