/* Bell Lap's only server code: a Cloudflare Worker that talks to Strava.
   NOT DEPLOYED. SETUP.md has the steps.

   It exists because Strava's client secret must never reach the page. It stores
   nothing. The athlete's Strava tokens are encrypted here and handed back to
   their own browser, which cannot read them, and are only opened again here.

   Settings (Worker > Settings > Variables and Secrets):
     STRAVA_CLIENT_ID       text
     STRAVA_CLIENT_SECRET   secret
     SESSION_KEY            secret, 32+ random characters
     ALLOWED_ORIGIN         text, https://dannyhilburn.github.io
     STRAVA_API             text, optional, default https://www.strava.com/api/v3

   POST /exchange    {code}                    -> {session}
   POST /runs        {session, after, before}  -> {session, runs:[{date, metres}]}
   POST /disconnect  {session}                 -> {ok:true}                        */

const OAUTH = 'https://www.strava.com/oauth';
const RUNS = ['Run', 'TrailRun', 'VirtualRun'];
const MAX_SPAN = 90 * 86400;

export default { fetch: (request, env) => handle(request, env, (...a) => fetch(...a)) };

class Fail extends Error { constructor(status, code) { super(code); this.status = status; } }

export async function handle(request, env, http) {
  const origin = request.headers.get('origin');
  const cors = { 'access-control-allow-origin': env.ALLOWED_ORIGIN, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'origin' };
  const reply = (status, body) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' } });
  try {
    for (const k of ['STRAVA_CLIENT_ID', 'STRAVA_CLIENT_SECRET', 'SESSION_KEY', 'ALLOWED_ORIGIN']) if (!env[k]) throw new Fail(500, 'not_set_up');
    if (env.SESSION_KEY.length < 32) throw new Fail(500, 'not_set_up');
    if (origin !== env.ALLOWED_ORIGIN) return new Response(null, { status: 403 });
    if (request.method === 'OPTIONS') return reply(204, null);
    if (request.method !== 'POST') throw new Fail(405, 'post_only');
    const raw = await request.text();
    if (raw.length > 8000) throw new Fail(413, 'too_big');
    let body; try { body = JSON.parse(raw) || {}; } catch { throw new Fail(400, 'bad_request'); }
    const path = new URL(request.url).pathname;
    if (path === '/exchange') return reply(200, await exchange(body, env, http));
    if (path === '/runs') return reply(200, await runs(body, env, http));
    if (path === '/disconnect') return reply(200, await disconnect(body, env, http));
    throw new Fail(404, 'not_found');
  } catch (e) {
    // never echo Strava's reply or an internal message: either could carry a token
    return reply(e instanceof Fail ? e.status : 502, { error: e instanceof Fail ? e.message : 'strava_unavailable' });
  }
}

async function token(params, env, http) {
  const r = await http(`${OAUTH}/token`, { method: 'POST', body: new URLSearchParams({ client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET, ...params }) });
  if (r.status === 429) throw new Fail(429, 'busy');
  if (r.status === 400 || r.status === 401) throw new Fail(401, 'reconnect');
  if (!r.ok) throw new Fail(502, 'strava_unavailable');
  const t = await r.json();
  return { access: t.access_token, refresh: t.refresh_token, expires: t.expires_at };
}

async function exchange({ code }, env, http) {
  if (typeof code !== 'string' || !/^[\w-]{1,200}$/.test(code)) throw new Fail(400, 'bad_request');
  return { session: await seal(await token({ grant_type: 'authorization_code', code }, env, http), env) };
}

async function runs({ session, after, before }, env, http) {
  let t = await unseal(session, env);
  if (!Number.isInteger(after) || !Number.isInteger(before) || before <= after || before - after > MAX_SPAN) throw new Fail(400, 'bad_request');
  if (t.expires < Date.now() / 1000 + 300) t = await token({ grant_type: 'refresh_token', refresh_token: t.refresh }, env, http);
  const r = await http(`${env.STRAVA_API || 'https://www.strava.com/api/v3'}/athlete/activities?${new URLSearchParams({ after, before, per_page: 200 })}`, { headers: { authorization: `Bearer ${t.access}` } });
  if (r.status === 429) throw new Fail(429, 'busy');
  if (r.status === 401 || r.status === 403) throw new Fail(401, 'reconnect');
  if (!r.ok) throw new Fail(502, 'strava_unavailable');
  // pass on only what matching needs: no names, maps, heart rate or ids
  const list = (await r.json()).filter(a => RUNS.includes(a.sport_type || a.type) && typeof a.start_date_local === 'string' && a.distance > 0)
    .map(a => ({ date: a.start_date_local.slice(0, 10), metres: Math.round(a.distance) }));
  return { session: await seal(t, env), runs: list };
}

async function disconnect({ session }, env, http) {
  const t = await unseal(session, env);
  const r = await http(`${OAUTH}/revoke`, { method: 'POST', headers: { authorization: 'Basic ' + btoa(`${env.STRAVA_CLIENT_ID}:${env.STRAVA_CLIENT_SECRET}`) }, body: new URLSearchParams({ token: t.refresh, token_type_hint: 'refresh_token' }) });
  if (!r.ok) throw new Fail(502, 'strava_unavailable');
  return { ok: true };
}

/* ---- AES-GCM sealing ---- */
const key = async env => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode(env.SESSION_KEY)), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function seal(t, env) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(env), new TextEncoder().encode(JSON.stringify(t))));
  return btoa(String.fromCharCode(...iv, ...data));
}
async function unseal(session, env) {
  try {
    const b = Uint8Array.from(atob(session), c => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await key(env), b.slice(12))));
  } catch { throw new Fail(401, 'reconnect'); }
}
