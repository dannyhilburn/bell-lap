// The real page, the real Firebase SDK, and local emulators. No live project is touched.
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, Timestamp } from 'firebase/firestore';
import { serve, launch, open, buildSeason, shot, PHONE, DESKTOP } from '../helpers.mjs';

const RULES = await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8');
const setup = rules => initializeTestEnvironment({ projectId: 'bell-lap-a44c7', firestore: { host: '127.0.0.1', port: 8080, rules } });
const config = { emulators: { auth: 'http://127.0.0.1:9099', firestore: ['127.0.0.1', 8080] } };
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const D0 = iso(0), D1 = iso(1), D2 = iso(2), D3 = iso(3);
const meets = [{ nm: 'State', dt: iso(90), ty: 'A' }];
let server, browser, env;
before(async () => { server = await serve(); browser = await launch(); env = await setup(RULES); });
after(async () => { await browser?.close(); await server?.close(); await env?.cleanup(); });
beforeEach(() => env.clearFirestore());

const visit = (o = {}) => open(browser, server.url, { now: null, config, timezone: undefined, ...o });
const signIn = async (page, who) => {
  await page.waitForSelector('#authWidget button');
  return page.evaluate(async who => {
    const A = await import('https://www.gstatic.com/firebasejs/12.18.0/firebase-auth.js');
    const r = await A.signInWithCredential(A.getAuth(), A.GoogleAuthProvider.credential(JSON.stringify({ sub: who, email: who + '@example.com', email_verified: true, name: who })));
    return r.user.uid;
  }, who);
};
const cloud = async uid => { let d; await env.withSecurityRulesDisabled(async c => { d = (await getDoc(doc(c.firestore(), 'athletes', uid))).data(); }); return d; };
const until = async (f, what) => { for (let i = 0; i < 80; i++) { const v = await f(); if (v) return v; await new Promise(r => setTimeout(r, 100)); } throw new Error('timed out: ' + what); };
const build = (page, vol = '32') => buildSeason(page, { fields: { start: D0, vol }, meets });
const tick = (page, ...d) => page.evaluate(d => d.forEach(x => toggleDone(x)), d);
const ticks = page => page.evaluate(() => Object.keys(BLStore.state.checks).filter(k => BLStore.state.checks[k].d).sort());
const owner = (page, uid) => page.waitForFunction(u => BLStore.owner === u, uid);
let n = 0; const person = () => `runner${Date.now()}${n++}`;

for (const [size, viewport] of [['phone', PHONE], ['desktop', DESKTOP]]) test(`signed-out progress joins a new account, follows to another device, ${size}`, async () => {
  const who = person(), a = await visit({ viewport });
  await build(a, '29'); await tick(a, D0, D1);
  const uid = await signIn(a, who);
  await until(async () => (await cloud(uid))?.checks?.[D1], 'first save');
  const saved = await cloud(uid);
  assert.deepEqual(Object.keys(saved).sort(), ['checks', 'others', 'settings', 'settingsT', 'updatedAt']);
  assert.ok(!JSON.stringify(saved).includes('example.com') && !JSON.stringify(saved).includes(who), 'no name or email in Firestore');
  assert.equal(await a.evaluate(() => localStorage.getItem('bellLap.v1.anon')), null);
  await shot(a, `signed-in-${size}`);

  const b = await visit({ viewport }); await signIn(b, who); await owner(b, uid);
  await b.waitForFunction(() => PLAN && document.getElementById('vol').value === '29');
  assert.deepEqual(await ticks(b), [D0, D1]);
  await tick(b, D0, D2);                                     // un-tick one, tick another
  await until(async () => (await cloud(uid)).checks[D2], 'second device save');
  await a.reload(); await a.waitForFunction(d => BLStore.state.checks[d], D2);
  assert.deepEqual(await ticks(a), [D1, D2]);
  assert.deepEqual(a.errors.concat(b.errors), []);
  await a.context().close(); await b.context().close();
});

test('signed-out work meets an account that already has a season: nothing is lost', async () => {
  const who = person(), a = await visit(); await build(a, '30'); await tick(a, D0); const uid = await signIn(a, who);
  await until(async () => (await cloud(uid))?.checks?.[D0], 'save'); await a.context().close();
  const b = await visit(); await build(b, '44'); await tick(b, D1); await signIn(b, who); await owner(b, uid);
  assert.equal(await b.inputValue('#vol'), '30', 'account season stays in use');
  assert.deepEqual(await ticks(b), [D0, D1]);
  await b.locator('#n2').click();
  await b.locator('#others button').click();
  assert.equal(await b.inputValue('#vol'), '44');
  await until(async () => (await cloud(uid)).settings.vol === '44', 'switch saved');
  assert.match(await b.textContent('#others'), /also have a saved/);
  await b.context().close();
});

test('an account saved by the live version loads and keeps working', async () => {
  const who = person(), p = await visit(); const uid = await signIn(p, who); await owner(p, uid);
  const settings = await p.evaluate(([start, meets]) => ({ ...collectSettings(), start, vol: '37', meets }), [D0, meets]);
  await p.context().close();
  await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'athletes', uid), { settings, updatedAt: Timestamp.now() }));
  const q = await visit(); await signIn(q, who); await owner(q, uid);
  await q.waitForFunction(() => document.getElementById('vol').value === '37' && PLAN);
  await tick(q, D0);
  const d = await until(async () => { const d = await cloud(uid); return d.checks?.[D0] && d; }, 'save');
  assert.deepEqual(d.settings, settings, 'settings keep the shape the live version reads');
  await q.context().close();
});

test('sign out clears a shared computer, and the next person starts clean', async () => {
  const p = await visit(); await build(p); await tick(p, D0); const uid = await signIn(p, person()); await owner(p, uid);
  await tick(p, D1);
  await p.locator('text=Sign out').click(); await owner(p, 'anon');
  assert.ok((await cloud(uid)).checks[D1], 'the last tick was saved on the way out');
  assert.deepEqual(await p.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('bellLap'))), []);
  assert.deepEqual(await ticks(p), []);
  assert.equal(await p.evaluate(() => !!PLAN), true, 'the plan on screen stays, as it does today');
  const other = await signIn(p, person()); await owner(p, other);
  assert.deepEqual(await ticks(p), []);
  await p.context().close();
});

test('an Endurance Mode plan follows the athlete to another device', async () => {
  const who = person(), a = await visit();
  await a.evaluate(([s, g]) => { setMode('endurance'); document.getElementById('eStart').value = s; document.getElementById('eRace').value = '50k'; races = [{ nm: 'Trail 50', dt: g, ds: '50k', ty: 'A' }]; build(); }, [D0, iso(120)]);
  const day = await a.evaluate(() => seasonDays().find(isPlanned).date); await tick(a, day);
  const uid = await signIn(a, who); await until(async () => (await cloud(uid))?.checks?.['E' + day], 'save'); await a.context().close();
  const b = await visit(); await signIn(b, who); await owner(b, uid); await b.waitForFunction(() => PLAN && S.mode === 'endurance');
  assert.match(await b.textContent('#s2h'), /Trail 50/); assert.match(await b.textContent('#progress'), /1 of/);
  await b.context().close();
});

test('offline ticks are kept and sync later', async () => {
  const p = await visit(); await build(p); const uid = await signIn(p, person());
  await until(async () => (await cloud(uid))?.settings, 'save');
  await p.context().setOffline(true); await tick(p, D3);
  await p.waitForTimeout(1500); assert.ok(!(await cloud(uid)).checks[D3]);
  await p.context().setOffline(false);
  await until(async () => (await cloud(uid)).checks[D3], 'catch-up');
  await p.context().close();
});

test('stricter live rules: setup still saves, ticks stay in the browser', async () => {
  const strict = await setup(`rules_version='2'; service cloud.firestore { match /databases/{d}/documents { match /athletes/{u} { allow read: if request.auth.uid==u; allow write: if request.auth.uid==u && request.resource.data.keys().hasOnly(['settings','updatedAt']); } } }`);
  try {
    const p = await visit(); await build(p, '33'); await tick(p, D0); const uid = await signIn(p, person());
    await until(async () => (await cloud(uid))?.settings?.vol === '33', 'fallback save');
    assert.deepEqual(await ticks(p), [D0]);
    await p.context().close();
  } finally { await strict.cleanup(); env = await setup(RULES); }
});

test('Microsoft button appears only when its flag is on', async () => {
  const off = await visit(); await off.waitForSelector('#authWidget button');
  assert.equal(await off.locator('#authWidget button').count(), 1); await off.context().close();
  const on = await visit({ config: { ...config, microsoftSignIn: true } });
  const ms = on.locator('text=Sign in with Microsoft'); await ms.waitFor(); await shot(on, 'microsoft-flag-on');
  await on.context().close();
});
