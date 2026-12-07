// Headless check that a finder sign-in lasts and ends on the server (Kerrigan tracker 274, P1).
// Plan of record: docs/plans in the landing repo, branch plan/274-finder-signin (Test plan, Browser).
//
// Stub mode (default; `make session-check`): the site built with deploy/finder-stub.toml served on
// FINDER_BASE_URL (default http://127.0.0.1:1313) and scripts/finder-stub-api.mjs on STUB_URL
// (default http://127.0.0.1:1314, 10 s access tokens). Each case prints PASS <name> or FAIL: <what>.
// Exit 0 when every case passes, 1 otherwise.
//
// Target mode: node scripts/finder-session-check.mjs --target https://landing.jhax.dev [--link <url|token>]
//   On a page that still keeps tokens in sessionStorage (before this fix) it puts a sign-in where that
//   page keeps it, opens a second tab and prints "FAIL: new tab signed out" (exit 1): the issue's repro.
//   On a page with web sessions it needs a real emailed link (--link, the agent inbox or the owner) and
//   exits 2 without one; with it: redeem, new tab, restart, sign-out (exit 0/1).
//
// Needs geckodriver on GECKO (default http://127.0.0.1:4444). Firefox always runs headless, on a
// persistent -profile per case group so a "restart" keeps cookies and localStorage.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const GECKO = process.env.GECKO || 'http://127.0.0.1:4444';
const argv = process.argv.slice(2);
const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const TARGET = arg('--target');
const LINK = arg('--link');
const BASE = (TARGET || process.env.FINDER_BASE_URL || 'http://127.0.0.1:1313').replace(/\/+$/, '');
const STUB = (process.env.STUB_URL || 'http://127.0.0.1:1314').replace(/\/+$/, '');
const FINDER = BASE + '/finder/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = false;
function report(name, ok, failText, detail) {
  if (ok) console.log('PASS ' + name);
  else { failed = true; console.log('FAIL: ' + (failText || name) + (detail ? '  ' + JSON.stringify(detail) : '')); }
  return ok;
}

// ── WebDriver ─────────────────────────────────────────────
async function wd(method, path, body) {
  const r = await fetch(GECKO + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (j.value && j.value.error) throw new Error(j.value.error + ': ' + j.value.message);
  return j.value;
}
const profiles = [];
function newProfile() { const d = mkdtempSync(join(tmpdir(), 'finder-session-')); profiles.push(d); return d; }
async function open(profile) {
  const caps = { browserName: 'firefox', 'moz:firefoxOptions': { args: ['-headless', '-profile', profile] } };
  for (let i = 0; ; i++) {
    try {
      const sid = (await wd('POST', '/session', { capabilities: { alwaysMatch: caps } })).sessionId;
      await wd('POST', `/session/${sid}/window/rect`, { width: 1280, height: 900 });
      return sid;
    } catch (e) { if (i >= 5) throw e; await sleep(1500); } // the last Firefox may still hold the profile lock
  }
}
const quit = async (sid) => { await wd('DELETE', `/session/${sid}`).catch(() => {}); await sleep(1500); };
const go = (sid, url) => wd('POST', `/session/${sid}/url`, { url });
const reload = (sid) => wd('POST', `/session/${sid}/refresh`, {});
const exec = (sid, script, args = []) => wd('POST', `/session/${sid}/execute/sync`, { script, args });
async function newTab(sid) {
  const h = (await wd('POST', `/session/${sid}/window/new`, { type: 'tab' })).handle;
  await wd('POST', `/session/${sid}/window`, { handle: h });
  return h;
}
const toTab = (sid, h) => wd('POST', `/session/${sid}/window`, { handle: h });
const tabNow = (sid) => wd('GET', `/session/${sid}/window`);
// Close every tab but the current one.
async function solo(sid) {
  const keep = await tabNow(sid);
  for (const h of await wd('GET', `/session/${sid}/window/handles`)) {
    if (h === keep) continue;
    await toTab(sid, h); await wd('DELETE', `/session/${sid}/window`);
  }
  await toTab(sid, keep);
}
async function click(sid, css) {
  const e = Object.values(await wd('POST', `/session/${sid}/element`, { using: 'css selector', value: css }))[0];
  await wd('POST', `/session/${sid}/element/${e}/click`, {});
}

const PROBE = `
  function shown(id) { var e = document.getElementById(id); return !!e && !e.hidden && e.getClientRects().length > 0; }
  var vals = [], ls = null, ss = null;
  try { ls = window.localStorage; for (var i = 0; i < ls.length; i++) vals.push(ls.getItem(ls.key(i))); } catch (e) {}
  try { ss = window.sessionStorage; for (var j = 0; j < ss.length; j++) vals.push(ss.getItem(ss.key(j))); } catch (e) {}
  var app = document.getElementById('finder-signin-app');
  return {
    signedin: shown('finder-signedin'), signin: shown('finder-signin'),
    hint: ls && ls.getItem('kerr.web.hint'), stored: ss && ss.getItem('finder.session'),
    tries: ls && ls.getItem('kerr.web.oldtries'), notice: ls && ls.getItem('kerr.web.upgrade_notice'),
    msg: (document.getElementById('finder-signin-msg') || {}).textContent || '',
    appLine: shown('finder-signin-app') ? app.textContent : '',
    tokenInStorage: vals.some(function (v) { return /eyJ/.test(v || ''); }),
    hash: location.hash, ready: document.readyState
  };`;
const probe = (sid) => exec(sid, PROBE);
async function until(sid, ok, ms = 10000) {
  let r; const end = Date.now() + ms;
  do { r = await probe(sid).catch(() => ({})); if (ok(r)) return r; await sleep(250); } while (Date.now() < end);
  return r;
}
const signedIn = (r) => r.signedin && !r.signin;
const signedOut = (r) => r.signin && !r.signedin;

// ── stub control ──────────────────────────────────────────
async function stub(path, body) {
  const r = await fetch(STUB + '/__stub/' + path, { method: body === undefined && path === 'state' ? 'GET' : 'POST', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return r.json();
}
const link = async (user = 'counselor') => (await stub('link?user=' + user, {})).token;
const flags = (f) => stub('flags', f);
const state = () => stub('state');
const since = async (t, path) => (await state()).log.filter((e) => e.at >= t && (!path || e.path === path));
async function redeem(sid, user) {
  const tok = await link(user);
  await go(sid, 'about:blank');
  await go(sid, FINDER + '#t=' + encodeURIComponent(tok));
  return until(sid, signedIn);
}
async function reloadPage(sid) { await go(sid, 'about:blank'); await go(sid, FINDER); }

// ── stub mode ─────────────────────────────────────────────
async function stubMode() {
  await stub('reset', {});
  const NORMAL = { dropRefresh: 0, delayRefreshMs: 0, graceMs: 60000, logoutStatus: 0 };

  // Group 1: one counselor profile.
  let prof = newProfile();
  let sid = await open(prof);
  try {
    let t0 = Date.now();
    await go(sid, FINDER);
    await sleep(1500);
    await exec(sid, "window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange'));");
    await sleep(1000);
    let r = await probe(sid);
    report('anonymous: 0 refresh calls', signedOut(r) && (await since(t0, '/api/auth/web/refresh')).length === 0, 'anonymous page called /api/auth/web/refresh', r);
    report('app line shown', signedOut(r) && /^Signed in to the Kerrigan app\? The finder signs in separately/.test(r.appLine), 'app line missing', r.appLine);

    t0 = Date.now();
    r = await redeem(sid);
    const red = await since(t0, '/api/auth/web/redeem');
    report('redeem', signedIn(r) && r.hint === '1' && r.hash === '' && !r.tokenInStorage && !r.stored && red.length === 1 && red[0].status === 200,
      'redeem did not sign in (or left a token in storage or the URL)', { r, red });

    t0 = Date.now();
    await newTab(sid);
    await go(sid, FINDER);
    r = await until(sid, signedIn);
    const ref = await since(t0, '/api/auth/web/refresh');
    report('__Host- cookie accepted', ref.some((e) => e.cookie === 1 && e.status === 200), 'refresh carried no __Host-kerr_web cookie', ref);
    report('new tab', signedIn(r), 'new tab signed out', r);

    await quit(sid);
    sid = await open(prof);
    await go(sid, FINDER);
    r = await until(sid, signedIn);
    report('restart', signedIn(r) && !r.tokenInStorage, 'restart signed out', r);

    // The access token lives 10 s on the stub; the page renews at 6 s and stays signed in.
    t0 = Date.now();
    await sleep(13000);
    r = await probe(sid);
    const renewals = (await since(t0, '/api/auth/web/refresh')).filter((e) => e.status === 200);
    const me = (await since(t0)).filter((e) => e.path.startsWith('/finder/v1/me/'));
    report('access expiry', signedIn(r) && renewals.length >= 1, 'no renewal before the access token expired', { r, renewals: renewals.length, me });

    // Two tabs load while each renewal takes 3 s: Web Locks keep it to one at a time.
    await solo(sid);
    await flags({ ...NORMAL, delayRefreshMs: 3000 });
    await go(sid, 'about:blank');
    const tx = await tabNow(sid);
    await go(sid, FINDER);
    const ty = await newTab(sid);
    await go(sid, FINDER);
    const ry = await until(sid, signedIn, 20000);
    await toTab(sid, tx);
    const rx = await until(sid, signedIn, 20000);
    let s = await state();
    report('two tabs at once', signedIn(rx) && signedIn(ry) && s.maxInflight === 1 && s.sessions.length === 1, 'two tabs did not both stay signed in with one renewal at a time', { rx, ry, maxInflight: s.maxInflight, sessions: s.sessions.length });
    await toTab(sid, ty); await solo(sid);

    // A renewal whose answer is lost: the retry presents the old cookie inside the grace window.
    await flags({ ...NORMAL, dropRefresh: 1 });
    t0 = Date.now();
    await reloadPage(sid);
    r = await until(sid, signedIn, 15000);
    let log = await since(t0, '/api/auth/web/refresh');
    report('dropped refresh', signedIn(r) && log.some((e) => e.dropped) && log.some((e) => e.row === 3), 'lost renewal answer signed the page out', { r, log });

    // Two lost answers: the grace is served once, the next old cookie ends the session.
    await flags({ ...NORMAL, dropRefresh: 2 });
    t0 = Date.now();
    await reloadPage(sid);
    await sleep(500);
    r = await until(sid, (x) => signedOut(x) && x.hint === null, 20000);
    s = await state();
    log = await since(t0, '/api/auth/web/refresh');
    report('two drops sign out', signedOut(r) && r.hint === null && s.sessions.length === 0 && log.filter((e) => e.dropped).length === 2 && log.some((e) => e.row === 4),
      'two lost answers did not sign out', { r, sessions: s.sessions.length, log });

    // One lost answer, retried after the (shortened) grace window: signed out.
    await flags(NORMAL);
    r = await redeem(sid);
    await flags({ ...NORMAL, dropRefresh: 1, graceMs: 1000 });
    t0 = Date.now();
    await reloadPage(sid);
    await sleep(500);
    r = await until(sid, (x) => signedOut(x) && x.hint === null, 15000);
    log = await since(t0, '/api/auth/web/refresh');
    report('late retry signs out', signedOut(r) && r.hint === null && (await state()).sessions.length === 0 && log.some((e) => e.dropped) && log.some((e) => e.row === 4), 'retry after the grace window kept the session', { r, log });
    await flags(NORMAL);

    // Tab A open and signed out; tab B redeems; A flips without a reload.
    await go(sid, FINDER);
    r = await until(sid, signedOut);
    const ta = await tabNow(sid);
    const tb = await newTab(sid);
    r = await redeem(sid);
    await toTab(sid, ta);
    r = await until(sid, signedIn);
    report('open signed-out tab flips', signedIn(r), 'open signed-out tab stayed signed out after another tab signed in', r);

    // Sign out in B: the server session goes, B and A sign out.
    await toTab(sid, tb);
    s = await state();
    const lastAccess = s.sessions[0] && s.sessions[0].lastAccess;
    t0 = Date.now();
    await click(sid, '#finder-signout');
    r = await until(sid, signedOut);
    log = await since(t0, '/api/auth/web/logout');
    s = await state();
    report('sign-out revokes', signedOut(r) && r.hint === null && log.length === 1 && log[0].cookie === 1 && log[0].status === 204 && s.sessions.length === 0, 'sign-out did not end the server session', { r, log, sessions: s.sessions.length });
    const api = await fetch(STUB + '/finder/v1/me/shortlists', { headers: { Authorization: 'Bearer ' + lastAccess } });
    report('finder API 401 within 60 s', !!lastAccess && api.status === 401, 'finder API still accepts the signed-out access token', { status: api.status });
    await toTab(sid, ta);
    r = await until(sid, signedOut);
    report('other tab signed out', signedOut(r), 'other tab stayed signed in after sign-out', r);
    await solo(sid);

    // The server refuses the sign-out: the page says so and stays signed in.
    r = await redeem(sid);
    await flags({ ...NORMAL, logoutStatus: 500 });
    await click(sid, '#finder-signout');
    r = await until(sid, (x) => /Sign-out did not reach the server/.test(x.msg));
    report('sign-out failure shown', /Sign-out did not reach the server\. Retry/.test(r.msg) && signedIn(r) && r.hint === '1', 'failed sign-out not shown', r);
    await flags(NORMAL);

    // A renewal in flight when the counselor signs out: its late answer is discarded.
    await flags({ ...NORMAL, delayRefreshMs: 4000 });
    t0 = Date.now();
    for (let i = 0; i < 40 && !(await since(t0, '/api/auth/web/refresh')).length; i++) await sleep(250);
    const inflight = (await since(t0, '/api/auth/web/refresh')).length;
    await click(sid, '#finder-signout');
    await sleep(5000);
    r = await probe(sid);
    report('late refresh discarded', inflight > 0 && signedOut(r) && r.hint === null, 'a renewal answering after sign-out signed the page back in', { inflight, r });
    await flags(NORMAL);
  } finally { await quit(sid); }

  // Every account class signs in by link and keeps it: new tab and restart.
  for (const [user, name] of [['staff-mfa', 'staff MFA link: new tab, restart'], ['pilot', 'pilot unenrolled link: new tab, restart']]) {
    prof = newProfile();
    sid = await open(prof);
    try {
      const a = await redeem(sid, user);
      await newTab(sid); await go(sid, FINDER);
      const b = await until(sid, signedIn);
      await quit(sid);
      sid = await open(prof);
      await go(sid, FINDER);
      const c = await until(sid, signedIn);
      report(name, signedIn(a) && signedIn(b) && signedIn(c), name.split(':')[0] + ' signed out', { a: signedIn(a), b: signedIn(b), c: signedIn(c) });
    } finally { await quit(sid); }
  }

  // Pre-274 tokens in sessionStorage: revoked on the server, then dropped; the counselor is told once.
  prof = newProfile();
  sid = await open(prof);
  try {
    await go(sid, FINDER);
    await until(sid, (x) => x.ready === 'complete');
    async function plant(mode) {
      const l = await stub('legacy?mode=' + mode, {});
      await exec(sid, "sessionStorage.setItem('finder.session', JSON.stringify({ access: arguments[0], refresh: arguments[1] }));", [l.access, l.refresh]);
      return l;
    }
    const alive = async (id) => (await state()).legacy.find((x) => x.id === id).alive;
    const NOTICE = /We changed how the finder keeps you signed in\. Please sign in once more\./;

    await plant('500');
    const seen = [];
    let r;
    for (let i = 1; i <= 5; i++) {
      await reload(sid);
      r = await until(sid, (x) => x.ready === 'complete' && (x.tries === String(i) || (i === 5 && x.stored === null)), 8000);
      seen.push({ tries: r.tries, stored: !!r.stored, notice: NOTICE.test(r.msg) });
    }
    report('old token: 500 retried, deleted after 5, told once',
      seen.slice(0, 4).every((x, i) => x.tries === String(i + 1) && x.stored) && seen[4].stored === false && seen[4].tries === null &&
      seen.filter((x) => x.notice).length === 1 && seen[0].notice, 'old token not retried 5 times, dropped and told once', seen);

    let l = await plant('ok');
    let t0 = Date.now();
    await reload(sid);
    r = await until(sid, (x) => x.ready === 'complete' && x.stored === null);
    let log = (await since(t0)).filter((e) => e.path.startsWith('/api/auth/'));
    report('old token: 204', r.stored === null && !(await alive(l.id)) && log.length === 1 && log[0].status === 204, 'old token not revoked', { r, log });
    report('upgrade notice once', !NOTICE.test(r.msg) && r.notice === '1', 'upgrade notice shown twice', r.msg);

    l = await plant('expired');
    t0 = Date.now();
    await reload(sid);
    r = await until(sid, (x) => x.ready === 'complete' && x.stored === null);
    log = (await since(t0)).filter((e) => e.path.startsWith('/api/auth/')).map((e) => e.path + ' ' + e.status);
    report('old token: 401 then refresh+logout', r.stored === null && !(await alive(l.id)) && log.join(',') === '/api/auth/logout 401,/api/auth/refresh 200,/api/auth/logout 204', 'expired old token not refreshed and revoked', { r, log });

    l = await plant('dead');
    t0 = Date.now();
    await reload(sid);
    r = await until(sid, (x) => x.ready === 'complete' && x.stored === null);
    log = (await since(t0)).filter((e) => e.path.startsWith('/api/auth/')).map((e) => e.path + ' ' + e.status);
    report('old token: both 401', r.stored === null && log.join(',') === '/api/auth/logout 401,/api/auth/refresh 401', 'dead old token not dropped', { r, log });

    l = await plant('neterr');
    await reload(sid);
    r = await until(sid, (x) => x.ready === 'complete' && x.tries === '1');
    report('old token: network error kept', !!r.stored && r.tries === '1' && (await alive(l.id)), 'old token dropped on a network error', r);
  } finally { await quit(sid); }
}

// ── target mode ───────────────────────────────────────────
async function targetMode() {
  const html = await (await fetch(FINDER)).text();
  const m = /src="?([^"\s>]*\/js\/finder(?:\.min)?\.[^"\s>]*js)/.exec(html);
  if (!m) { console.log('FAIL: no finder script on ' + FINDER); return 1; }
  const js = await (await fetch(new URL(m[1], FINDER))).text();
  const web = js.includes('/api/auth/web/redeem');
  console.log('target ' + FINDER + ' script ' + m[1] + ' (' + (web ? 'web sessions' : 'sessionStorage tokens') + ')');
  const prof = newProfile();
  let sid = await open(prof);
  try {
    if (!web) {
      // The issue's repro: a sign-in where this page keeps it, then a second tab on the same page.
      // No request carries the planted value: the page is not reloaded in tab A.
      await go(sid, FINDER);
      await until(sid, (x) => x.ready === 'complete');
      await exec(sid, "sessionStorage.setItem('finder.session', JSON.stringify({ access: 'session-check', refresh: 'session-check' }));");
      const a = await probe(sid);
      console.log('tab A ' + JSON.stringify({ stored: a.stored }));
      await newTab(sid);
      await go(sid, FINDER);
      const b = await until(sid, (x) => x.ready === 'complete');
      console.log('tab B ' + JSON.stringify({ signedin: b.signedin ? 'shown' : 'hidden', signin: b.signin ? 'shown' : 'hidden', stored: b.stored }));
      report('new tab', !!a.stored && signedIn(b) && !!b.stored, 'new tab signed out');
      return failed ? 1 : 0;
    }
    if (!LINK) { console.log('SKIP: this page keeps web sessions; a live check needs a real emailed link: --link <url|token>'); return 2; }
    const url = /^https?:/.test(LINK) ? LINK : FINDER + '#t=' + encodeURIComponent(LINK);
    await go(sid, url);
    let r = await until(sid, signedIn, 15000);
    report('redeem', signedIn(r) && r.hint === '1' && r.hash === '' && !r.tokenInStorage, 'link did not sign in', r);
    await newTab(sid); await go(sid, FINDER);
    r = await until(sid, signedIn, 15000);
    report('new tab', signedIn(r), 'new tab signed out', r);
    await quit(sid);
    sid = await open(prof);
    await go(sid, FINDER);
    r = await until(sid, signedIn, 15000);
    report('restart', signedIn(r), 'restart signed out', r);
    await click(sid, '#finder-signout');
    r = await until(sid, signedOut, 15000);
    report('sign-out', signedOut(r) && r.hint === null, 'sign-out did not complete', r);
    // The cookie the server just revoked must not sign a fresh tab back in.
    await exec(sid, "localStorage.setItem('kerr.web.hint', '1');");
    await newTab(sid); await go(sid, FINDER);
    await sleep(3000);
    r = await until(sid, (x) => signedOut(x) && x.hint === null, 15000);
    report('sign-out revokes', signedOut(r) && r.hint === null, 'the revoked cookie still renews', r);
    return failed ? 1 : 0;
  } finally { await quit(sid); }
}

let code;
try {
  if (TARGET) code = await targetMode();
  else { await stubMode(); code = failed ? 1 : 0; }
} catch (e) { console.log('FAIL: ' + e.message); code = 1; }
for (const d of profiles) rmSync(d, { recursive: true, force: true });
console.log(code === 0 ? 'RESULT PASS' : code === 2 ? 'RESULT SKIP' : 'RESULT FAIL');
process.exit(code);
