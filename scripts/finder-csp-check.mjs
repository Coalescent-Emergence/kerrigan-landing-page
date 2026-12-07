// Script integrity and CSP check, site-wide (Kerrigan tracker 274, P3; plan
// docs/plans/274-finder-signin.md on branch plan/274-finder-signin).
//
// Build mode (default, `make csp-check`): builds the production config with drafts into public-csp/
// twice (HUGO_ENVIRONMENT=production, analytics on with a dummy PostHog key, --baseURL
// http://127.0.0.1:1316/), serves it on 127.0.0.1:1316 and checks every built .html.
// Live mode: `node scripts/finder-csp-check.mjs --live <url>...` checks the given pages as served.
//
// Both modes, in order:
//   1. Node has a global WebSocket (Node >= 22), needed for the WebDriver BiDi socket.
//   2. Positive control: scripts/fixtures/csp-violation.html, served with the site's CSP, must record
//      >= 1 securitypolicyviolation from its inline script. 0 -> "FAIL: control did not trip".
//   3. Per page: the CSP <meta> precedes the first <script> and names the API origin
//      (CSP_API_ORIGIN, default https://api.latentworx.com), https://us.i.posthog.com and
//      frame-src https://www.youtube-nocookie.com, with no child-src; 0 inline scripts by
//      script:not([src]):not([type="application/json"]):not([type="application/ld+json"]); PostHog
//      from a fingerprinted /js/vendor/ URL with integrity; 0 violations after load (a listener
//      installed with BiDi script.addPreloadScript, so it runs before the page's own scripts); on
//      /finder/ the map fires MapLibre's load event (style, tiles and the blob: worker all ran under
//      the CSP). A browser with no WebGL fails here: MapLibre cannot even start without it.
//   Build mode also: 0 inline scripts across every .html in public-csp/; the draft fixture
//   content/csp-fixture/ has one script tag per shortcode kind, carousel ids pc-1, pc-2 in both
//   builds, and 0 violations after the video facade is clicked.
// API calls from 127.0.0.1:1316 fail on CORS in build mode; that is not a CSP event.
// Needs geckodriver on GECKO (default http://127.0.0.1:4444), headless Firefox (MOZ_HEADLESS=1), and
// hugo on PATH for build mode. Exits 1 on any FAIL.
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, extname, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const GECKO = process.env.GECKO || 'http://127.0.0.1:4444';
const PORT = Number(process.env.CSP_PORT || 1316);
const API = process.env.CSP_API_ORIGIN || 'https://api.latentworx.com';
const POSTHOG = 'https://us.i.posthog.com';
const FRAME = 'frame-src https://www.youtube-nocookie.com';
const SETTLE = Number(process.env.CSP_SETTLE_MS || 2500);
const OUT = join(ROOT, 'public-csp');
const INLINE_SEL = 'script:not([src]):not([type="application/json"]):not([type="application/ld+json"])';

let failed = false;
const pass = (m) => console.log('PASS ' + m);
const fail = (m) => { failed = true; console.log('FAIL: ' + m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── 1. runtime ────────────────────────────────────────────
if (typeof WebSocket !== 'function') {
  console.log(`FAIL: no global WebSocket in Node ${process.version} (needs Node 22+)`);
  process.exit(1);
}
pass(`WebSocket (Node ${process.version})`);

const args = process.argv.slice(2);
const live = args[0] === '--live';
const liveUrls = live ? args.slice(1) : [];
if (live && !liveUrls.length) { console.error('usage: finder-csp-check.mjs [--live <url>...]'); process.exit(2); }

// ── static HTML parsing ───────────────────────────────────
function decode(s) {
  return s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}
function attrs(s) {
  const out = {};
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m;
  while ((m = re.exec(s))) out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  return out;
}
function tags(html, name) {
  const re = new RegExp(`<${name}\\b([^>]*)>`, 'gi');
  const out = [];
  let m;
  while ((m = re.exec(html))) out.push({ index: m.index, attrs: attrs(m[1]) });
  return out;
}
function cspMeta(html) {
  return tags(html, 'meta').find((t) => (t.attrs['http-equiv'] || '').toLowerCase() === 'content-security-policy') || null;
}
function isInline(t) {
  const type = (t.attrs.type || '').toLowerCase();
  return !('src' in t.attrs) && type !== 'application/json' && type !== 'application/ld+json';
}

// Static assertions on one page's HTML; returns the problems found.
function staticProblems(html) {
  const bad = [];
  const meta = cspMeta(html);
  const scripts = tags(html, 'script');
  if (!meta) { bad.push('no CSP <meta>'); } else {
    const c = meta.attrs.content || '';
    if (scripts.length && meta.index > scripts[0].index) bad.push('CSP <meta> after the first <script>');
    if (!c.includes(API)) bad.push(`CSP lacks ${API}`);
    if (!c.includes(POSTHOG)) bad.push(`CSP lacks ${POSTHOG}`);
    if (!c.includes(FRAME)) bad.push(`CSP lacks "${FRAME}"`);
    if (/child-src/.test(c)) bad.push('CSP has child-src');
  }
  const inline = scripts.filter(isInline).length;
  if (inline) bad.push(`${inline} inline script(s)`);
  const ph = scripts.find((t) => /\/js\/vendor\/posthog-[^/]*\.[0-9a-f]{64}\.js$/.test(t.attrs.src || ''));
  if (!ph) bad.push('no fingerprinted /js/vendor/posthog-*.js');
  else if (!/^sha(256|384|512)-/.test(ph.attrs.integrity || '')) bad.push('PostHog script has no integrity');
  return { bad, csp: meta ? meta.attrs.content : '', inline };
}

// ── build ─────────────────────────────────────────────────
function hugoBuild() {
  const r = spawnSync(process.env.HUGO || 'hugo', ['--gc', '--minify', '--buildDrafts', '--destination', OUT, '--baseURL', `http://127.0.0.1:${PORT}/`], {
    cwd: ROOT, encoding: 'utf8',
    env: { ...process.env, HUGO_ENVIRONMENT: 'production', HUGO_PARAMS_ANALYTICSENABLED: 'true', HUGO_PARAMS_POSTHOGKEY: 'phc_ci_dummy' },
  });
  if (r.status !== 0) { console.log(r.stdout, r.stderr); console.log('FAIL: hugo build into public-csp/ exited ' + r.status); process.exit(1); }
}
function htmlFiles(dir) {
  const out = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...htmlFiles(p)); else if (n.endsWith('.html')) out.push(p);
  }
  return out.sort();
}
const fixtureIds = (html) => [...html.matchAll(/<section\b[^>]*\bid="?(pc-[^"\s>]+)/g)].map((m) => m[1]);

// ── server: public-csp/ (build mode) plus the control page ─
let controlCsp = null;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.geojson': 'application/geo+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.xml': 'application/xml', '.txt': 'text/plain', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/__csp-control.html') {
    let html = readFileSync(join(ROOT, 'scripts/fixtures/csp-violation.html'), 'utf8');
    if (controlCsp) html = html.replace(/(<meta http-equiv="Content-Security-Policy" content=")[^"]*(")/, (_, a, b) => a + controlCsp.replace(/"/g, '&quot;') + b);
    res.writeHead(200, { 'content-type': TYPES['.html'] }); res.end(html); return;
  }
  if (live) { res.writeHead(404); res.end(); return; }
  let file = join(OUT, path);
  if (!file.startsWith(OUT)) { res.writeHead(403); res.end(); return; }
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
});

// ── WebDriver classic + BiDi ──────────────────────────────
async function wd(method, path, body) {
  const r = await fetch(GECKO + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (j.value && j.value.error) throw new Error(j.value.error + ': ' + j.value.message);
  return j.value;
}
function bidi(url) {
  const ws = new WebSocket(url);
  let seq = 0;
  const waiting = new Map();
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.type === 'error' ? w.reject(new Error(m.error + ': ' + m.message)) : w.resolve(m.result); }
  });
  const open = new Promise((ok, no) => { ws.addEventListener('open', ok); ws.addEventListener('error', () => no(new Error('BiDi socket failed: ' + url))); });
  return {
    open, close: () => ws.close(),
    send: (method, params) => new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); }),
  };
}

// Runs in every new document before its own scripts: records CSP violations, Worker URLs and
// whether MapLibre's map fired "load".
const PRELOAD = `() => {
  window.__cspv = [];
  window.addEventListener('securitypolicyviolation', (e) => {
    window.__cspv.push({ directive: e.effectiveDirective || e.violatedDirective, blocked: String(e.blockedURI || ''), sample: String(e.sample || '').slice(0, 80), source: String(e.sourceFile || ''), line: e.lineNumber });
  }, true);
  window.__workers = [];
  const W = window.Worker;
  if (W) { const P = function (u, o) { window.__workers.push(String(u).slice(0, 60)); return new W(u, o); }; P.prototype = W.prototype; window.Worker = P; }
  let ml;
  Object.defineProperty(window, 'maplibregl', { configurable: true, enumerable: true, get() { return ml; }, set(v) {
    ml = v;
    try {
      const M = v && v.Map;
      if (typeof M !== 'function') return;
      const Wrapped = class extends M { constructor(...a) { super(...a); window.__map = { loaded: false, errors: [] };
        this.on('load', () => { window.__map.loaded = true; });
        this.on('error', (ev) => { window.__map.errors.push(String((ev && ev.error && ev.error.message) || ev)); }); } };
      try { v.Map = Wrapped; } catch (e) { /* frozen namespace */ }
      if (v.Map !== Wrapped) ml = Object.assign({}, v, { Map: Wrapped });
    } catch (e) { window.__mapHookError = String(e); }
  } });
}`;

const PROBE = `return {
  cspv: window.__cspv || null,
  inline: document.querySelectorAll(${JSON.stringify(INLINE_SEL)}).length,
  inlineRan: document.body && document.body.getAttribute('data-inline-ran'),
  map: window.__map || null, mapHookError: window.__mapHookError || null, workers: window.__workers || [],
  webgl: (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } })(),
  mapNote: (() => { const n = document.getElementById('finder-map-note'); return n && !n.hidden ? n.textContent : ''; })(),
};`;

async function probe(sid) { return wd('POST', `/session/${sid}/execute/sync`, { script: PROBE, args: [] }); }
const fmtV = (v) => v.map((x) => `${x.directive} ${x.blocked}${x.sample ? ' "' + x.sample + '"' : ''}${x.source ? ' @' + x.source + ':' + x.line : ''}`).join(' | ');

// Loads one page; returns problems from the browser side.
async function browserCheck(sid, url, opts = {}) {
  const bad = [];
  await wd('POST', `/session/${sid}/url`, { url });
  await sleep(SETTLE);
  let r = await probe(sid);
  let mapLine = '';
  if (opts.finder) {
    for (let i = 0; i < 40 && !(r.map && r.map.loaded); i++) { await sleep(500); r = await probe(sid); }
    if (r.map && r.map.loaded) mapLine = `map rendered (MapLibre load event; workers ${r.workers.filter((w) => w.startsWith('blob:')).length} blob:)`;
    // Without WebGL MapLibre throws in its constructor, before any style, tile or worker request,
    // so nothing about connect-src or worker-src can be shown: that is a failure of the test
    // browser, reported as such (CI gives Firefox an Xvfb display for Mesa GL; finder-check.yml).
    else if (!r.webgl) bad.push(`map: this browser has no WebGL, so the map cannot be checked (give it a GL display; note "${r.mapNote}")`);
    else bad.push(`map did not fire load (${JSON.stringify(r.map)}, hook error ${r.mapHookError}, note "${r.mapNote}")`);
  }
  if (!r.cspv) bad.push('violation listener missing (preload script did not run)');
  else if (r.cspv.length) bad.push(`${r.cspv.length} CSP violation(s): ${fmtV(r.cspv)}`);
  if (r.inline) bad.push(`${r.inline} inline script(s) in the DOM after load`);
  if (opts.after) bad.push(...(await opts.after(r)));
  return { bad, mapLine };
}

// ── run ───────────────────────────────────────────────────
let pages = []; // { label, url, html }
let builtFiles = [];
if (!live) {
  const fixture = join(OUT, 'csp-fixture', 'index.html');
  const runs = [];
  for (let i = 0; i < 2; i++) { hugoBuild(); runs.push(existsSync(fixture) ? fixtureIds(readFileSync(fixture, 'utf8')) : []); }
  if (runs.every((ids) => JSON.stringify(ids) === '["pc-1","pc-2"]')) pass('csp-fixture carousel ids pc-1, pc-2 in two consecutive builds');
  else fail(`csp-fixture carousel ids per build: ${JSON.stringify(runs)} (want ["pc-1","pc-2"] twice)`);
  builtFiles = htmlFiles(OUT);
  for (const f of builtFiles) {
    const rel = relative(OUT, f).split(sep).join('/');
    const path = '/' + rel.replace(/(^|\/)index\.html$/, '$1');
    pages.push({ label: path, url: `http://127.0.0.1:${PORT}${path}`, html: readFileSync(f, 'utf8') });
  }
  let totalInline = 0;
  for (const p of pages) totalInline += staticProblems(p.html).inline;
  if (totalInline === 0) pass(`0 inline scripts by ${INLINE_SEL} across all ${pages.length} .html files in public-csp/`);
  else fail(`${totalInline} inline scripts across public-csp/`);
  controlCsp = cspMeta(pages.find((p) => p.label === '/').html).attrs.content;
} else {
  for (const u of liveUrls) {
    const r = await fetch(u, { headers: { 'cache-control': 'no-cache' } });
    pages.push({ label: u, url: u, html: await r.text(), status: r.status });
  }
  const withCsp = pages.find((p) => cspMeta(p.html));
  controlCsp = withCsp ? cspMeta(withCsp.html).attrs.content : null;
}

await new Promise((ok) => server.listen(PORT, '127.0.0.1', ok));
const sess = await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'firefox', webSocketUrl: true, 'moz:firefoxOptions': { args: ['-headless'], prefs: { 'webgl.force-enabled': true } } } } });
const sid = sess.sessionId;
let socket;
try {
  if (!sess.capabilities.webSocketUrl) throw new Error('geckodriver returned no webSocketUrl (BiDi unavailable)');
  socket = bidi(sess.capabilities.webSocketUrl);
  await socket.open;
  await socket.send('script.addPreloadScript', { functionDeclaration: PRELOAD });
  await wd('POST', `/session/${sid}/window/rect`, { width: 1280, height: 900 });

  // 2. positive control
  {
    await wd('POST', `/session/${sid}/url`, { url: `http://127.0.0.1:${PORT}/__csp-control.html` });
    await sleep(500);
    const r = await probe(sid);
    const n = r.cspv ? r.cspv.length : 0;
    if (n >= 1 && !r.inlineRan) pass(`control tripped (${n} violation(s): ${fmtV(r.cspv)}; CSP ${controlCsp ? 'of the site under test' : 'fixture default, site has none'})`);
    else { console.log('FAIL: control did not trip' + (r.inlineRan ? ' (inline script ran)' : '')); process.exitCode = 1; throw new Error('control'); }
  }

  // 3. per page
  for (const p of pages) {
    if (p.status && p.status !== 200) { fail(`${p.label}: HTTP ${p.status}`); continue; }
    const st = staticProblems(p.html);
    const isFinder = /\/finder\/$/.test(new URL(p.url).pathname);
    const isFixture = p.label === '/csp-fixture/';
    const after = isFixture ? async () => {
      const bad = [];
      const n = (re) => tags(p.html, 'script').filter((t) => re.test(t.attrs.src || '')).length;
      if (n(/\/js\/video-facade\./) !== 1) bad.push(`video-facade script tags: ${n(/\/js\/video-facade\./)}, want 1`);
      if (n(/\/js\/product-carousel\./) !== 1) bad.push(`product-carousel script tags: ${n(/\/js\/product-carousel\./)}, want 1`);
      const el = await wd('POST', `/session/${sid}/element`, { using: 'css selector', value: '.video-facade' });
      await wd('POST', `/session/${sid}/element/${Object.values(el)[0]}/click`, {});
      await sleep(2000);
      const r = await probe(sid);
      const src = await wd('POST', `/session/${sid}/execute/sync`, { script: 'const f = document.querySelector("iframe.video-frame"); return f ? f.src : null;', args: [] });
      if (!src || !src.startsWith('https://www.youtube-nocookie.com/embed/')) bad.push(`video facade click made no youtube-nocookie iframe (${src})`);
      if (r.cspv.length) bad.push(`after the video click ${r.cspv.length} violation(s): ${fmtV(r.cspv)}`);
      return bad;
    } : null;
    const br = await browserCheck(sid, p.url, { finder: isFinder, after });
    const bad = [...st.bad, ...br.bad];
    if (bad.length) fail(`${p.label}: ${bad.join('; ')}`);
    else pass(`${p.label}: CSP <meta> before the first script with ${API}, ${POSTHOG}, ${FRAME}, no child-src; 0 inline scripts; PostHog from /js/vendor/ with SRI; 0 violations` +
      (br.mapLine ? '; ' + br.mapLine : '') + (isFixture ? '; one script tag per shortcode kind; 0 violations after the video facade click' : ''));
  }
} catch (e) {
  if (e.message !== 'control') { console.log('FAIL: ' + e.message); }
  failed = true;
} finally {
  if (socket) socket.close();
  await wd('DELETE', `/session/${sid}`).catch(() => {});
  server.close();
}
console.log(failed ? 'RESULT FAIL' : 'RESULT PASS');
process.exit(failed ? 1 : 0);
