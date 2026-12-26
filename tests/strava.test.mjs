// Every Strava reply here is made up, including the consent page.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { serve, launch, open, buildSeason, noSideScroll, shot, PHONE, DESKTOP } from './helpers.mjs';
import { handle } from '../strava-worker/worker.js';

const SITE = 'https://dannyhilburn.github.io';
const env = { STRAVA_CLIENT_ID: '1', STRAVA_CLIENT_SECRET: 'top-secret', SESSION_KEY: 'k'.repeat(40), ALLOWED_ORIGIN: SITE };
const act = (date, miles, sport_type = 'Run') => ({ id: 9, name: 'Morning Run', sport_type, start_date_local: date + 'T06:30:00Z', distance: miles * 1609.344, map: { summary_polyline: 'secret-place' }, average_heartrate: 150 });

function mockStrava(over = {}) {
  const calls = [];
  const f = async (url, o = {}) => {
    calls.push({ url: String(url), body: String(o.body || ''), auth: o.headers?.authorization });
    const j = (x, status = 200) => new Response(JSON.stringify(x), { status });
    if (url.endsWith('/oauth/token')) return over.token || j({ access_token: 'acc' + calls.length, refresh_token: 'ref' + calls.length, expires_at: over.expires ?? Date.now() / 1000 + 21600, athlete: { firstname: 'Amy' } });
    if (url.endsWith('/oauth/revoke')) return new Response(null, { status: 200 });
    return over.activities?.status ? over.activities : j(over.activities || []);
  };
  return Object.assign(f, { calls });
}
const post = (path, body, o = {}) => new Request('https://fn.example' + path, { method: 'POST', headers: { origin: SITE, ...o.headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const connect = async s => (await (await handle(post('/exchange', { code: 'abc' }), env, s)).json()).session;
const now = Math.floor(Date.now() / 1000), span = { after: now - 86400, before: now };

test('worker: connect, read runs, disconnect, and never leak secrets or extra data', async () => {
  const s = mockStrava({ activities: [act('2027-01-04', 5), act('2027-01-05', 20, 'Ride'), act('2027-01-05', 3, 'TrailRun')] });
  const session = await connect(s);
  const r = await handle(post('/runs', { session, ...span }), env, s), text = await r.text(), d = JSON.parse(text);
  assert.deepEqual(d.runs, [{ date: '2027-01-04', metres: 8047 }, { date: '2027-01-05', metres: 4828 }]);
  for (const x of ['top-secret', 'acc1', 'ref1', 'secret-place', 'Amy', 'Morning Run']) assert.ok(!text.includes(x) && !session.includes(x) && !atob(session).includes(x), x);
  assert.equal(s.calls[1].auth, 'Bearer acc1');
  assert.deepEqual(await (await handle(post('/disconnect', { session }), env, s)).json(), { ok: true });
  assert.equal(s.calls[2].auth, 'Basic ' + btoa('1:top-secret')); assert.match(s.calls[2].body, /token=ref1/);
});
test('worker: refreshes an expired token and hands back a new session', async () => {
  const s = mockStrava({ expires: 1 }), session = await connect(s);
  const d = await (await handle(post('/runs', { session, ...span }), env, s)).json();
  assert.match(s.calls[1].body, /grant_type=refresh_token&refresh_token=ref1/); assert.equal(s.calls[2].auth, 'Bearer acc2'); assert.notEqual(d.session, session);
});
test('worker: refuses what it should', async () => {
  const s = mockStrava(), session = await connect(s), code = async (req, e = env, m = s) => (await handle(req, e, m)).status;
  assert.equal(await code(post('/runs', { session, ...span }, { headers: { origin: 'https://evil.example' } })), 403);
  assert.equal(await code(post('/runs', { session: session.slice(0, -4) + 'AAAA', ...span })), 401);
  assert.equal(await code(post('/runs', { session: 5, ...span })), 401);
  assert.equal(await code(post('/runs', { session, ...span }), { ...env, SESSION_KEY: 'z'.repeat(40) }), 401);
  assert.equal(await code(post('/runs', { session, after: 0, before: now })), 400);
  assert.equal(await code(post('/exchange', { code: 'a&grant_type=x' })), 400);
  assert.equal(await code(post('/exchange', 'nope')), 400); assert.equal(await code(post('/exchange', 'null')), 400);
  assert.equal(await code(post('/exchange', 'x'.repeat(9000))), 413);
  assert.equal(await code(post('/what', {})), 404);
  assert.equal(await code(post('/exchange', { code: 'a' }), { ...env, STRAVA_CLIENT_SECRET: '' }), 500);
  assert.equal(await code(new Request('https://fn.example/runs', { method: 'OPTIONS', headers: { origin: SITE } })), 204);
  for (const [st, want] of [[429, 429], [401, 401], [500, 502]]) assert.equal(await code(post('/runs', { session, ...span }), env, mockStrava({ activities: new Response('acc1', { status: st }) })), want);
});

let server, browser, fn, runs = [], mode = {};
before(async () => {
  server = await serve(); browser = await launch();
  const strava = async (u, o) => mode.status && !u.includes('/oauth/') ? new Response('', { status: mode.status }) : mockStrava({ activities: runs })(u, o);
  fn = http.createServer(async (q, res) => {
    let body = ''; for await (const c of q) body += c;
    const r = await handle(new Request('http://localhost' + q.url, { method: q.method, headers: q.headers, ...(q.method === 'POST' ? { body } : {}) }), { ...env, ALLOWED_ORIGIN: server.url.slice(0, -1) }, strava);
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(await r.text());
  });
  await new Promise(r => fn.listen(0, 'localhost', r));
});
after(async () => { await browser?.close(); await server?.close(); fn?.closeAllConnections(); fn?.close(); });
const config = () => ({ strava: { enabled: true, clientId: '1', functionUrl: `http://localhost:${fn.address().port}/` } });
const consent = (page, answer) => page.route('https://www.strava.com/oauth/authorize*', route => {
  const u = new URL(route.request().url()), p = u.searchParams; page.asked = Object.fromEntries(p);
  const back = new URL(p.get('redirect_uri')); Object.entries(answer(p)).forEach(([k, v]) => back.searchParams.set(k, v));
  return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(String(back))})</script>` });
});

test('flag off: no Strava anywhere on the page', async () => {
  const p = await open(browser, server.url); await buildSeason(p);
  assert.equal(await p.locator('#strava').innerHTML(), ''); assert.ok(!(await p.locator('body').innerText()).includes('Strava'));
  await p.context().close();
});

for (const [size, viewport] of [['phone', PHONE], ['desktop', DESKTOP]]) test(`connect, match runs to workouts, disconnect, ${size}`, async () => {
  mode = {};
  // Mon plan 5 mi: two runs add up. Tue: too short. Wed: un-ticked by hand. Fri: rest day. Sat: a ride.
  runs = [act('2027-01-04', 2.5), act('2027-01-04', 2), act('2027-01-05', 1), act('2027-01-06', 5), act('2027-01-08', 4), act('2027-01-09', 30, 'Ride')];
  const p = await open(browser, server.url, { viewport, config: config(), now: '2027-01-10T15:00:00Z' });
  await consent(p, q => ({ state: q.get('state'), code: 'abc', scope: 'read,activity:read' }));
  await buildSeason(p); await p.evaluate(() => { toggleDone('2027-01-06'); toggleDone('2027-01-06'); });
  await p.locator('#stOn').click(); await p.waitForSelector('#stOff');
  assert.equal(p.asked.scope, 'activity:read'); assert.equal(p.url(), server.url, 'code removed from the address bar');
  await p.waitForFunction(() => /1 of/.test(document.getElementById('progress').textContent));
  assert.deepEqual(await p.evaluate(() => Object.entries(BLStore.state.checks).filter(([, c]) => c.d).map(([k, c]) => k + c.s)), ['2027-01-04strava']);
  assert.match(await p.textContent('#strava'), /Tue, Jan 5 \(1\.0 of 4 mi\)/);
  assert.ok(!(await p.evaluate(() => JSON.stringify(localStorage))).match(/top-secret|acc\d|ref\d/));
  await p.locator('#strava').scrollIntoViewIfNeeded(); assert.ok(await noSideScroll(p)); await shot(p, `strava-${size}`);
  await p.locator('#stOff').click(); await p.waitForSelector('#stOn');
  assert.equal(await p.evaluate(() => localStorage.getItem('bellLap.v1.strava')), null);
  assert.match(await p.textContent('#progress'), /1 of/, 'ticks stay after disconnecting');
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

test('declined, forged, or missing permission: nothing is connected', async () => {
  for (const answer of [q => ({ state: q.get('state'), error: 'access_denied' }), () => ({ state: 'forged', code: 'abc', scope: 'activity:read' }), q => ({ state: q.get('state'), code: 'abc', scope: 'read' })]) {
    const p = await open(browser, server.url, { config: config() }); await consent(p, answer); await buildSeason(p);
    await p.locator('#stOn').click(); await p.waitForFunction(() => /not connected/.test(document.getElementById('toast').textContent));
    assert.equal(await p.locator('#stOff').count(), 0); await p.context().close();
  }
});
test('Strava busy keeps the connection, revoked access asks to reconnect', async () => {
  const p = await open(browser, server.url, { config: config() }); await consent(p, q => ({ state: q.get('state'), code: 'abc', scope: 'activity:read' })); await buildSeason(p);
  mode = { status: 429 }; await p.locator('#stOn').click(); await p.waitForFunction(() => /busy/.test(document.getElementById('toast').textContent));
  assert.equal(await p.locator('#stOff').count(), 1);
  mode = { status: 401 }; await p.locator('#stSync').click(); await p.waitForSelector('#stOn');
  mode = {}; await p.context().close();
});
