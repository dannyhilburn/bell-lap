import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/progress-data.js';
const D = globalThis.BLData;
const set = (vol, t) => ({ t, settings: { start: '2027-01-04', vol, meets: [] } });
const st = o => ({ ...D.empty(), ...o });

test('same person: latest action wins for each date', () => {
  const a = st({ checks: { '2027-01-04': { d: 1, t: 10 }, '2027-01-05': { d: 1, t: 10 } } });
  const b = st({ checks: { '2027-01-04': { d: 0, t: 20 }, '2027-01-06': { d: 1, t: 5 } } });
  const m = D.mergeSame(a, b);
  assert.deepEqual(m.checks, { '2027-01-04': { d: 0, t: 20 }, '2027-01-05': { d: 1, t: 10 }, '2027-01-06': { d: 1, t: 5 } });
  assert.ok(D.same(m, D.mergeSame(b, a)), 'order does not matter');
  assert.ok(D.same(m, D.mergeSame(m, b)), 'merging twice changes nothing');
});
test('signed-out progress never removes a tick or replaces the account season', () => {
  const acct = st({ season: set('40', 5), checks: { '2027-01-04': { d: 1, t: 10 }, '2027-01-05': { d: 0, t: 30 } } });
  const anon = st({ season: set('20', 99), checks: { '2027-01-04': { d: 0, t: 99 }, '2027-01-05': { d: 1, t: 20 }, '2027-01-06': { d: 1, t: 1 } } });
  const m = D.mergeSignedOut(acct, anon);
  assert.deepEqual(Object.values(m.checks).map(c => c.d), [1, 1, 1]);
  assert.equal(m.season.settings.vol, '40'); assert.equal(m.others[0].settings.vol, '20');
  assert.ok(m.checks['2027-01-05'].t > 30, 'so it also wins the next sync');
  assert.equal(D.mergeSignedOut(D.empty(), anon).season.settings.vol, '20');
});
test('untrusted data is cleaned', () => {
  const c = D.cleanState({ season: { t: 'x', settings: { start: '2027-01-04', ev: '800', nested: { a: 1 }, '__proto__x': '1', meets: [{ nm: 'x'.repeat(500), dt: 'bad', ty: 'Z', extra: 1 }, 7] } },
    checks: { '2027-01-04': { d: 5, t: -1, note: 'private' }, nope: { d: 1 } }, others: 'x' });
  assert.deepEqual(c, { v: 1, season: { t: 0, settings: { start: '2027-01-04', ev: '800', meets: [{ nm: 'x'.repeat(80), dt: '', ty: 'B' }] } }, others: [], checks: { '2027-01-04': { d: 1, t: 0 } } });
  assert.deepEqual(D.cleanState('junk'), D.empty()); assert.deepEqual(D.cleanState(null), D.empty());
});
