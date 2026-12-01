// Local stub of the kerr-finder API for the blocking finder-check job (tracker 293), so a layout
// check never depends on the live dev search service. Serves GET /finder/v1/search (name filter on
// q, residences only when domain is exactly recovery_housing (the page's default sends all four types), org=<id> keeps listings with that organization) and /finder/v1/crisis with fixed fixtures, CORS open. Every listing carries organizations: [{id,name}] ([] when none), as
// kerr-finder 4b365c0 does (internal/catalog/catalog.go Org; internal/api/http.go parses org).
// Level of care (tracker 300/301, plan §2-§5, §9): level= keeps services stating that level (houses never
// come back under a setting or level unless the domain is housing-only); facets carry setting.matches, level
// and medicaid_level labels; near=lat,lng with radius_mi returns origin; q=php (mixed domains) and q=3.5 return
// interpreted. Every /finder/v1/search query string is logged: GET /finder/__requests lists them,
// DELETE /finder/__requests clears the log (scripts/finder-controls-check.mjs request waiter). A POST to
// /api/auth/web/redeem (the emailed sign-in link, finder.js landing) or the old /api/auth/magic-link/redeem is logged as "redeem=1&token=<token>"
// (an unknown token is answered 400, expired, so no session is made).
//   node scripts/finder-stub-api.mjs [port]      (default 1314; pair with deploy/finder-stub.toml)
//
// Web sessions (Kerrigan tracker 274, P1; contract in docs/plans/274 plan of record): POST
// /api/auth/web/{redeem,refresh,logout} with the __Host-kerr_web httpOnly cookie, the rotation
// table (rows 1-6: rotate, 60 s grace served once, retired-hash reuse kills the session), the
// exact-Origin and JSON guards (403 / 415), and the legacy body-mode /api/auth/logout and
// /api/auth/refresh for the sessionStorage upgrade path. Access JWTs live ACCESS_TTL s (default 10).
// Bearer routes: /api/me, /finder/v1/me/shortlists, /finder/v1/me/residences/{id}.
// Control routes for scripts/finder-session-check.mjs (never in the real API):
//   POST /__stub/reset · POST /__stub/link?user=<id> -> {token} · POST /__stub/legacy?mode=ok|expired|dead|500|neterr
//   POST /__stub/flags {dropRefresh:n, delayRefreshMs, graceMs, logoutStatus} · GET /__stub/state
// Users: counselor, staff-mfa (MFA, ops.system_admin), pilot (pilot-named, MFA not enrolled):
// a link signs in every class alike, as Kerrigan's link redeem does.
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';

const PORT = Number(process.argv[2] || 1314);
const FPS = { id: 'org-mcd-6bdda43a-029f-46fb-a67f-d655e6edc8ad', name: 'Family Preservation Services' };
// An intensive-outpatient-only program as the API reports it: setting.matches carries containment
// (outpatient contains intensive outpatient), and levels come with labels, never only codes.
const IOP_ONLY = {
  setting: { value: ['intensive_outpatient'], labels: ['Intensive outpatient'], matches: ['outpatient', 'intensive_outpatient'] },
  level: { value: ['iop'], labels: ['Intensive outpatient (2.1)'], basis: ['dmas-mes'] },
  medicaid_level: { value: ['asam3:2.1'], labels: ['ASAM 2.1 Intensive outpatient'], basis: ['dmas-mes'] },
};
// A program stating four settings and levels, as the dev API reports Avenues Recovery Center at Norfolk
// (kerr-finder 37a48a6): residential is last in list order, so a card that keeps the first two tags hides it.
const FOUR_LEVELS = {
  setting: { value: ['outpatient', 'intensive_outpatient', 'day_treatment', 'residential'],
    labels: ['Outpatient', 'Intensive outpatient', 'Day treatment or partial hospitalization', 'Residential'],
    matches: ['outpatient', 'intensive_outpatient', 'day_treatment', 'residential'] },
  level: { value: ['outpatient', 'iop', 'php', 'residential'],
    labels: ['Outpatient · FindTreatment setting: Outpatient', 'Intensive outpatient · FindTreatment setting: Intensive outpatient treatment',
      'Partial hospitalization · FindTreatment setting: Outpatient day treatment or partial hospitalization', 'Residential · FindTreatment setting: Residential/24-hour residential'],
    basis: ['findtreatment_setting', 'findtreatment_setting', 'findtreatment_setting', 'findtreatment_setting'] },
};
const OUTPATIENT = { setting: { value: ['outpatient'], labels: ['Outpatient'], matches: ['outpatient'] }, level: { value: ['outpatient'], labels: ['Outpatient · FindTreatment setting: Outpatient'] } };
const rec = (id, name, extra) => ({ id, kind: 'service', match: 'full', name, town: 'Ashburn', type_label: 'Outpatient', lat: 39.04, lng: -77.49, facets: {}, checked: {}, organizations: [], ...extra });
export const FIXTURES = [
  rec('s1', 'Ashburn Clinic', { organizations: [FPS], facets: IOP_ONLY }),
  rec('s2', 'Roanoke Valley Counseling', { town: 'Roanoke', lat: 37.27, lng: -79.94, organizations: [FPS] }),
  rec('s3', 'Brightview Treatment', { match: 'partial', town: 'Richmond', lat: 37.54, lng: -77.44, organizations: [{ id: 'org-mcd-stub-brightview', name: 'Brightview Health' }] }),
  rec('s4', 'Tidewater Four Levels', { town: 'Norfolk', lat: 36.86, lng: -76.28, facets: FOUR_LEVELS }),
  // Two programs at one address: the page shows them as one group (finder.js groupKey: name, street, zip).
  rec('g1', 'James River Clinic', { town: 'Richmond', street: '10 Main St', zip: '23219', lat: 37.54, lng: -77.43, type_label: 'Outpatient', facets: OUTPATIENT }),
  rec('g2', 'James River Clinic', { town: 'Richmond', street: '10 Main St', zip: '23219', lat: 37.54, lng: -77.43, type_label: 'Intensive outpatient', facets: IOP_ONLY }),
  rec('res-1', 'Atlantic House', { kind: 'residence', type_label: 'Recovery housing', operator: 'Atlantic Outreach Group', town: 'Norfolk', lat: 36.85, lng: -76.29, organizations: [{ id: 'org-op-stub-atlantic', name: 'Atlantic Outreach Group' }] }),
  rec('res-2', 'Harbor Home', { kind: 'residence', type_label: 'Recovery housing', operator: 'Harbor Recovery', town: 'Hampton', lat: 37.03, lng: -76.35, organizations: [{ id: 'org-op-stub-harbor', name: 'Harbor Recovery' }] }),
];

const LEVEL_LABELS = { php: 'Partial hospitalization (2.5)', residential: 'Residential (3.x; exact level not yet published)' };
// q aliases the stub knows (the API's list is plan §9); housing-only never reads them.
const ALIASES = {
  php: { filter: 'level', value: 'php', label: LEVEL_LABELS.php },
  '3.5': { filter: 'level', value: 'residential', label: LEVEL_LABELS.residential, note: 'Programs do not yet publish which residential level (3.1, 3.3, 3.5 or 3.7) they offer, so every residential program is shown.' },
};
const LEVELS = ['outpatient', 'iop', 'php', 'residential', 'hospital_inpatient', 'otp', 'crisis', 'act'];
const list = (v) => (v || '').split(',').filter(Boolean);

export function search(params) {
  const q = (params.get('q') || '').trim().toLowerCase();
  const domain = params.get('domain') || '';
  const housingOnly = domain === 'recovery_housing';
  const levels = list(params.get('level'));
  const bad = levels.find((l) => !LEVELS.includes(l));
  if (bad) return { status: 400, body: { error: `unknown level "${bad}"` } };
  let rows = FIXTURES;
  if (housingOnly) rows = rows.filter((r) => r.kind === 'residence');
  const interpreted = !housingOnly && ALIASES[q] ? ALIASES[q] : null;
  if (interpreted) levels.push(interpreted.value);
  else if (q) rows = rows.filter((r) => [r.name, r.operator || '', r.town].some((s) => s.toLowerCase().includes(q)));
  if (!housingOnly && (levels.length || params.get('setting'))) rows = rows.filter((r) => r.kind !== 'residence');
  const settings = list(params.get('setting'));
  if (!housingOnly && settings.length) rows = rows.filter((r) => ((r.facets.setting && r.facets.setting.matches) || []).some((v) => settings.includes(v)));
  if (!housingOnly && levels.length) rows = rows.filter((r) => ((r.facets.level && r.facets.level.value) || []).some((l) => levels.includes(l)));
  const org = (params.get('org') || '').split(',').filter(Boolean);
  if (org.length) rows = rows.filter((r) => r.organizations.some((o) => org.includes(o.id)));
  const out = { total: rows.length, results: rows };
  const near = list(params.get('near')).map(Number);
  if (near.length === 2 && near.every(Number.isFinite)) out.origin = { lat: near[0], lng: near[1] };
  if (interpreted) out.interpreted = interpreted;
  return { status: 200, body: out };
}

const requests = []; // query strings of /finder/v1/search, in order

const WEB_ORIGINS = (process.env.WEB_SESSION_ORIGINS || 'http://127.0.0.1:1313').split(',').map((x) => x.trim()).filter(Boolean);
const ACCESS_TTL = Number(process.env.ACCESS_TTL || 10); // s; Kerrigan prod is 900
const REFRESH_TTL = 604800; // s, REFRESH_TOKEN_DURATION
const COOKIE = '__Host-kerr_web';
const USERS = {
  counselor: { email: 'counselor@stub.example', role: 'therapist' },
  'staff-mfa': { email: 'staff@stub.example', role: 'admin', mfa: true, roles: ['ops.system_admin'] },
  pilot: { email: 'pilot@stub.example', role: 'therapist', pilot: true, mfa: false },
};
const sha = (t) => createHash('sha256').update(t).digest('hex');
const rnd = () => randomBytes(24).toString('base64url');
const now = () => Date.now();

let st;
function reset() {
  st = {
    links: new Map(), // token -> { user, used }
    sessions: new Map(), // id -> { user, hash, prev, prevUntil, graceUsed, graceNext, retired: Set, expires, lastAccess }
    access: new Map(), // jwt -> { sid, exp } (legacy sessions use sid 'legacy:<id>')
    legacy: new Map(), // id -> { mode, refresh, alive }
    flags: { dropRefresh: 0, delayRefreshMs: 0, graceMs: 60000, logoutStatus: 0 },
    log: [], inflight: 0, maxInflight: 0,
  };
}
reset();

function mintAccess(sid, user) {
  const iat = Math.floor(now() / 1000);
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = b({ alg: 'none', typ: 'JWT' }) + '.' + b({ sub: user, session_id: sid, iat, exp: iat + ACCESS_TTL }) + '.' + rnd();
  st.access.set(jwt, { sid, exp: (iat + ACCESS_TTL) * 1000 });
  const s = st.sessions.get(sid);
  if (s) s.lastAccess = jwt;
  return jwt;
}
// The session a bearer token belongs to, if it is unexpired and the session still exists.
function bearer(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  const a = m && st.access.get(m[1]);
  if (!a || a.exp <= now()) return null;
  if (a.sid.startsWith('legacy:')) { const l = st.legacy.get(a.sid.slice(7)); return l && l.alive ? { sid: a.sid, legacy: l } : null; }
  const s = st.sessions.get(a.sid);
  return s ? { sid: a.sid, s } : null;
}
function cookies(req) {
  return (req.headers.cookie || '').split(';').map((c) => c.trim()).filter((c) => c.startsWith(COOKIE + '=')).map((c) => c.slice(COOKIE.length + 1));
}
const setCookie = (res, tok) => res.setHeader('Set-Cookie', `${COOKIE}=${tok}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${REFRESH_TTL}`);
const clearCookie = (res) => res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
function findByHash(h) {
  for (const [id, s] of st.sessions) {
    if (s.hash === h) return { id, s, row: 'current' };
    if (s.prev === h) return { id, s, row: 'prev' };
  }
  for (const [id, s] of st.sessions) if (s.retired.has(h)) return { id, s, row: 'retired' };
  return null;
}
function newSession(user) {
  const id = randomBytes(8).toString('hex');
  const tok = rnd();
  st.sessions.set(id, { user, hash: sha(tok), prev: null, prevUntil: 0, graceUsed: false, graceNext: null, retired: new Set(), expires: now() + REFRESH_TTL * 1000, lastAccess: null });
  return { id, tok };
}
function body(req) {
  return new Promise((ok) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch { ok(null); } }); });
}
const send = (res, code, obj) => { res.statusCode = code; if (obj === undefined) res.end(); else res.end(JSON.stringify(obj)); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// /api/auth/web/*: exact Origin, JSON only, credentialed CORS for the allowed origin.
function webGuard(req, res) {
  const origin = req.headers.origin || '';
  if (WEB_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'accept, content-type');
    res.setHeader('Access-Control-Allow-Methods', 'POST');
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') { send(res, 204); return false; }
  if (!WEB_ORIGINS.includes(origin)) { send(res, 403, { error: { code: 'forbidden_origin' } }); return false; }
  if (!/^application\/json\b/.test(req.headers['content-type'] || '')) { send(res, 415, { error: { code: 'unsupported_media_type' } }); return false; }
  return true;
}

async function web(route, req, res, entry) {
  const cs = cookies(req);
  entry.cookie = cs.length;
  if (cs.length > 1) { // duplicate cookies: every presented session goes
    cs.forEach((c) => { const f = findByHash(sha(c)); if (f) st.sessions.delete(f.id); });
    clearCookie(res);
    if (route !== 'redeem') return send(res, 401, { error: { code: 'unauthorized' } });
  }
  const b = await body(req);
  if (route === 'redeem') {
    requests.push(new URLSearchParams({ redeem: '1', token: String((b && b.token) || '') }).toString()); // controls-check reads it
    const l = b && st.links.get(b.token);
    if (!l || l.used) return send(res, 400, { error: { code: 'invalid_or_expired_token' } });
    l.used = true;
    const { id, tok } = newSession(l.user);
    cs.forEach((c) => { const f = findByHash(sha(c)); if (f) st.sessions.delete(f.id); }); // incoming session, after the mint
    setCookie(res, tok);
    return send(res, 200, { access_token: mintAccess(id, l.user), email: USERS[l.user].email, role: USERS[l.user].role });
  }
  if (route === 'logout') {
    if (st.flags.logoutStatus) return send(res, st.flags.logoutStatus, { error: { message: 'stub failure' } });
    const f = cs.length === 1 ? findByHash(sha(cs[0])) : null;
    clearCookie(res);
    if (!f) return send(res, 401, { error: { code: 'unauthorized' } });
    st.sessions.delete(f.id);
    return send(res, 204);
  }
  // refresh: the rotation table.
  st.inflight++; st.maxInflight = Math.max(st.maxInflight, st.inflight);
  try {
    const h = cs.length === 1 ? sha(cs[0]) : null;
    const f = h && findByHash(h);
    let out;
    if (!f) out = [401]; // row 6
    else if (f.row === 'retired') { st.sessions.delete(f.id); out = [401]; entry.row = 5; } // row 5: reuse kills the session
    else if (f.row === 'current') {
      if (f.s.expires <= now()) { st.sessions.delete(f.id); out = [401]; entry.row = 2; } else {
        if (f.s.prev) f.s.retired.add(f.s.prev);
        const next = rnd();
        Object.assign(f.s, { prev: f.s.hash, prevUntil: now() + st.flags.graceMs, graceUsed: false, graceNext: next, hash: sha(next), expires: now() + REFRESH_TTL * 1000 });
        out = [200, next, mintAccess(f.id, f.s.user)]; entry.row = 1;
      }
    } else if (f.s.prevUntil > now() && !f.s.graceUsed && f.s.graceNext) { // row 3: same B once
      const next = f.s.graceNext;
      Object.assign(f.s, { graceUsed: true, graceNext: null });
      out = [200, next, mintAccess(f.id, f.s.user)]; entry.row = 3;
    } else { st.sessions.delete(f.id); out = [401]; entry.row = 4; }
    if (st.flags.delayRefreshMs) await sleep(st.flags.delayRefreshMs);
    // A lost answer: the session has rotated but the page never sees B. A 502 (what the proxy answers
    // when the backend connection drops) rather than a reset socket: Firefox re-sends a POST whose
    // reused connection resets before any byte, within 1 ms, which would hide the page's own retry.
    if (st.flags.dropRefresh > 0) { st.flags.dropRefresh--; entry.dropped = true; return send(res, 502, { error: 'stub: answer lost' }); }
    if (out[0] !== 200) return send(res, 401, { error: { code: 'unauthorized' } });
    setCookie(res, out[1]);
    return send(res, 200, { access_token: out[2], email: USERS[f.s.user].email, role: USERS[f.s.user].role });
  } finally { st.inflight--; }
}

// Body-mode (pre-274) tokens for the sessionStorage upgrade path.
function legacyIssue(mode) {
  const id = randomBytes(6).toString('hex');
  const refresh = rnd();
  st.legacy.set(id, { mode, refresh, alive: true });
  const iat = Math.floor(now() / 1000);
  const exp = mode === 'ok' || mode === '500' || mode === 'neterr' ? iat + 600 : iat - 1;
  const access = 'legacy.' + Buffer.from(JSON.stringify({ iat, exp })).toString('base64url') + '.' + rnd();
  st.access.set(access, { sid: 'legacy:' + id, exp: exp * 1000 });
  if (mode === 'dead') st.legacy.get(id).refresh = null; // refresh token already gone server-side
  return { id, access, refresh };
}

createServer(async (req, res) => {
  const u = new URL(req.url, 'http://stub');
  const entry = { at: now(), method: req.method, path: u.pathname };
  if (!u.pathname.startsWith('/__stub/') && req.method !== 'OPTIONS') st.log.push(entry);
  res.setHeader('content-type', 'application/json');
  const web_ = /^\/api\/auth\/web\/(redeem|refresh|logout)$/.exec(u.pathname);
  if (web_) {
    if (!webGuard(req, res)) { entry.status = res.statusCode; return; }
    await web(web_[1], req, res, entry);
    entry.status = res.statusCode;
    return;
  }
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'authorization, accept, content-type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('content-type', 'application/json');
  if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }
  if (u.pathname === '/finder/__requests') {
    if (req.method === 'DELETE') requests.length = 0;
    res.end(JSON.stringify(requests)); return;
  }
  if (u.pathname === '/api/auth/magic-link/redeem' && req.method === 'POST') {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      let token = '';
      try { token = String(JSON.parse(raw).token || ''); } catch { token = ''; }
      requests.push(new URLSearchParams({ redeem: '1', token }).toString());
      res.statusCode = 400; res.end(JSON.stringify({ error: 'stub: link expired' }));
    });
    return;
  }
  if (u.pathname.startsWith('/__stub/')) {
    const c = u.pathname.slice(8);
    if (c === 'reset') { reset(); return send(res, 200, { ok: true }); }
    if (c === 'link') { const user = u.searchParams.get('user') || 'counselor'; if (!USERS[user]) return send(res, 400, {}); const t = rnd(); st.links.set(t, { user, used: false }); return send(res, 200, { token: t }); }
    if (c === 'legacy') return send(res, 200, legacyIssue(u.searchParams.get('mode') || 'ok'));
    if (c === 'flags') { Object.assign(st.flags, await body(req)); st.maxInflight = st.inflight; return send(res, 200, st.flags); }
    if (c === 'state') {
      return send(res, 200, {
        flags: st.flags, maxInflight: st.maxInflight, log: st.log,
        sessions: [...st.sessions.entries()].map(([id, s]) => ({ id, user: s.user, graceUsed: s.graceUsed, retired: s.retired.size, lastAccess: s.lastAccess })),
        legacy: [...st.legacy.entries()].map(([id, l]) => ({ id, mode: l.mode, alive: l.alive })),
      });
    }
    return send(res, 404, {});
  }
  if (u.pathname === '/api/auth/logout' && req.method === 'POST') {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    const a = m && st.access.get(m[1]);
    const l = a && a.sid.startsWith('legacy:') ? st.legacy.get(a.sid.slice(7)) : null;
    if (l && l.mode === 'neterr') { entry.status = 'dropped'; req.socket.destroy(); return; }
    if (l && l.mode === '500') { entry.status = 500; return send(res, 500, { error: { message: 'stub failure' } }); }
    const b = bearer(req);
    if (!b) { entry.status = 401; return send(res, 401, { error: { message: 'unauthorized' } }); }
    if (b.legacy) b.legacy.alive = false; else st.sessions.delete(b.sid);
    entry.status = 204; return send(res, 204);
  }
  if (u.pathname === '/api/auth/refresh' && req.method === 'POST') { // body mode, legacy sessions only
    const b = await body(req);
    for (const [id, l] of st.legacy) {
      if (l.alive && l.refresh && b && l.refresh === b.refresh_token) {
        l.refresh = rnd();
        const iat = Math.floor(now() / 1000);
        const access = 'legacy.' + Buffer.from(JSON.stringify({ iat, exp: iat + 600 })).toString('base64url') + '.' + rnd();
        st.access.set(access, { sid: 'legacy:' + id, exp: (iat + 600) * 1000 });
        entry.status = 200; return send(res, 200, { access_token: access, refresh_token: l.refresh });
      }
    }
    entry.status = 401; return send(res, 401, { error: { message: 'invalid refresh token' } });
  }
  if (u.pathname === '/api/me' || u.pathname.startsWith('/finder/v1/me/')) {
    const b = bearer(req);
    entry.auth = !!b;
    if (!b || b.legacy) { entry.status = 401; return send(res, 401, { error: 'unauthorized' }); }
    entry.status = 200;
    if (u.pathname === '/api/me') return send(res, 200, { email: USERS[b.s.user].email, role: USERS[b.s.user].role });
    if (u.pathname === '/finder/v1/me/shortlists') return send(res, 200, { account: b.s.user, shortlists: [] });
    const r = /^\/finder\/v1\/me\/residences\/(.+)$/.exec(u.pathname);
    if (r) return send(res, 200, { house_number: '12', street: 'Stub Street', town: 'Norfolk', zip: '23510' });
  }
  if (u.pathname === '/finder/v1/search') {
    requests.push(u.search.replace(/^\?/, ''));
    const r = search(u.searchParams);
    res.statusCode = r.status; res.end(JSON.stringify(r.body)); return;
  }
  if (u.pathname === '/finder/v1/crisis') { res.end(JSON.stringify({ lines: [] })); return; }
  res.statusCode = 404; res.end(JSON.stringify({ error: 'stub: no such route ' + u.pathname }));
}).listen(PORT, '127.0.0.1', () => console.log('finder stub API on 127.0.0.1:' + PORT));
