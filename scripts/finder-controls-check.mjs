// Browser check: on the finder page the map-style buttons (.finder-basemaps button) and the
// "Search this map area" button (#finder-area) lie fully inside the window and are the topmost
// element at their centre, at desktop, tablet and phone sizes. Desktop is judged without scrolling
// the page; tablet and phone after scrollIntoView of .finder-mapwrap (the map sits below the
// search form there); there it also asserts #finder-area sits in the upper third of #finder-map.
// Desktop also asserts .finder-signup is inside the window and that neither the document nor
// body has anything left to scroll. Each line prints the crisis strip's state (forced or as loaded).
// Phone: Firefox will not make a window narrower than ~500px, so 390x844 is
// requested and the real innerWidth is printed. Desktop 1280x720 runs twice, with #finder-crisis forced hidden and forced shown.
// Hover: at 1440x900 and the phone case a WebDriver pointer is moved onto the centre of #finder-area;
// its rect must be unchanged (within 0.5px) 400ms later, and its ::after shimmer must be animating
// (computed animation-name not none). The button used to slide right under the pointer because
// the design system's hover transform replaced the centring transform.
// Clear buttons: at 1440x900 and the phone case, text is typed into the program-name and town boxes
// (real key events); each box's clear button (aria-label "Clear program name" / "Clear town") must
// then be visible and inside the window, and a click must empty that box only, leave focus in it
// and hide the button again.
// Every case also asserts the sign-in email field (#finder-signin-email) is rendered, inside the window, has a placeholder
// and a 3:1 border (tracker 294).
// Every case also asserts the Type of care group holds an input with value recovery_housing.
// House search: with Recovery housing selected and "atlantic" typed into the program-name box (Enter),
// at least one result card must render containing "Atlantic Outreach Group", and the privacy note
// (#finder-house-note) must be visible; the note must be hidden again for Any type of care.
// Live search: with no Enter, a type-of-care click and typed names change the results, an older delayed answer never overwrites a newer one,
// focus stays in the box, #finder-status is aria-live polite, and Enter still searches.
// Tablet (800x1000, 900x800, 1000x700) and desktop (incl. 1280x600) also assert the search bar controls (name box, town box,
// Filters, Search), and that the results list and the map end inside the window with nothing left to scroll; desktop 1440x900
// closes the results panel and asserts the Results toggle is still on screen and clickable.
// Filters drawer: at 1440x900 and 390x844 its header (title, live count, close) is inside the window and topmost, and "Show N results" equals the page's "Showing N of" after the click.
// If #finder-error is visible when a probe runs, the case fails naming the banner and its text.
// Setting and level of care (tracker 300/301): level labels; housing-only hides and clears setting, level and
// length (form, URL, request), Clear all and an organization link show them again; Length of stay under the
// residential and hospital inpatient levels; the house note's three states and the q-alias cue; compare reads
// setting.matches and level labels; town + distance sends near/radius_mi; town alone keeps "x mi" on rows; old
// URLs (setting=otp, setting=intensive_outpatient, a box with a town, housing-only with setting/level) restore
// as today's controls; "Search this map area" sends the box alone. Requests are read from the stub API's log
// (FINDER_STUB_URL, default http://127.0.0.1:1314, GET/DELETE /finder/__requests): with no log those cases print
// "not applicable: no stub", and fail under --require-stub. The area click needs a WebGL map (the maplibre canvas
// holding a WebGL context): without one it
// prints "not applicable: no map", and fails under --require-map.
// Needs geckodriver on GECKO (default http://127.0.0.1:4444) and the page URL as argv[2]:
//   geckodriver --port 4444 & node scripts/finder-controls-check.mjs http://127.0.0.1:1313/finder/ [--require-stub] [--require-map]
// Memory: each result line ends with the job cgroup's memory.current and memory.peak (cgroup v2), when readable,
// so a CI log shows how close the browser gets to the runner's limit.
import { readFileSync, readdirSync } from 'node:fs';
const cg = (f) => { try { return Math.round(Number(readFileSync('/sys/fs/cgroup/' + f, 'utf8').trim()) / 1048576); } catch { return null; } };
const stat = () => { try { const s = Object.fromEntries(readFileSync('/sys/fs/cgroup/memory.stat', 'utf8').trim().split('\n').map((l) => l.split(' '))); return ` anon ${Math.round(s.anon / 1048576)} file ${Math.round(s.file / 1048576)} shmem ${Math.round(s.shmem / 1048576)}`; } catch { return ''; } };
// Resident memory per process name (MiB), largest first: shows which Firefox process holds the memory.
const procs = () => { const by = {}; for (const p of readdirSync('/proc').filter((d) => /^\d+$/.test(d))) { try { const s = readFileSync(`/proc/${p}/status`, 'utf8'); const n = /^Name:\s+(.*)$/m.exec(s)[1]; const r = /^VmRSS:\s+(\d+)/m.exec(s); if (r) by[n] = (by[n] || 0) + Number(r[1]); } catch {} } return Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n, k]) => `${n} ${Math.round(k / 1024)}`).join(', '); };
const memNote = () => { const c = cg('memory.current'); return c == null ? '' : ` [mem ${c}MiB, peak ${cg('memory.peak') ?? '?'}MiB;${stat()}; rss ${procs()}]`; };
const log = (s) => console.log(s + (/^RESULT /.test(s) ? '' : memNote()));
const GECKO = process.env.GECKO || 'http://127.0.0.1:4444';
const STUB = (process.env.FINDER_STUB_URL || 'http://127.0.0.1:1314').replace(/\/+$/, '');
const url = process.argv[2];
const FLAGS = process.argv.slice(3);
const REQUIRE_STUB = FLAGS.includes('--require-stub');
const REQUIRE_MAP = FLAGS.includes('--require-map');
if (!url) { console.error('usage: finder-controls-check.mjs <finder url> [--require-stub] [--require-map]'); process.exit(2); }

async function wd(method, path, body) {
  const r = await fetch(GECKO + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (j.value && j.value.error) throw new Error(j.value.error + ': ' + j.value.message);
  return j.value;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// An API failure shows #finder-error over the controls. Name it, so the failure reads as "the API
// was down" and not as a layout defect ("covered at its centre").
const BANNER = `const e = document.getElementById('finder-error'); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? e.textContent.trim() : null;`;
const bannerMsg = async () => { const t = await wd('POST', `/session/${sid}/execute/sync`, { script: BANNER, args: [] }); return t ? `error banner #finder-error is showing (not a layout defect; the search API did not answer): "${t}"` : null; };
const find0 = async (css) => Object.values(await wd('POST', `/session/${sid}/element`, { using: 'css selector', value: css }))[0];

const PROBE = `
  const [scroll, crisis, phone, fit, desk] = arguments;
  const cEl = document.getElementById('finder-crisis');
  if (cEl && crisis === 'show') cEl.hidden = false;
  if (cEl && crisis === 'hide') cEl.hidden = true;
  if (phone) { const t = document.querySelector('[data-view=map]'); if (t) t.click(); }
  const area = document.getElementById('finder-area');
  if (area) area.hidden = false;
  if (scroll) { const m = document.querySelector('.finder-mapwrap'); if (m) m.scrollIntoView({ block: 'start' }); }
  const W = window.innerWidth, H = window.innerHeight;
  const els = [...document.querySelectorAll('.finder-basemaps button')];
  if (area) els.push(area);
  const named = new Map();
  if (fit) {
    // Search bar controls (name box, town box, Filters, Search) are on screen without scrolling at desktop and tablet.
    for (const [n, css] of [['bar:name', '.finder-filters input[name=q]'], ['bar:town', '.finder-filters input[name=town]'], ['bar:filters', '#finder-drawer-open'], ['bar:search', '.finder-filters .f-bar-actions button[type=submit]']]) {
      const e = document.querySelector(css); if (e) { named.set(e, n); } else { named.set({ missing: n }, n); }
    }
  }
  if (desk) { const t = document.getElementById('finder-results-toggle'); named.set(t || { missing: 'results-toggle' }, 'results-toggle'); }
  const missing = [];
  for (const [e, n] of named) { if (e.missing) missing.push(n); else els.push(e); }
  const nameOf = (el) => named.get(el) || (el.id ? '#' + el.id : 'basemap:' + el.textContent.trim().slice(0, 12));
  // Results list and map must end inside the window (tablet and desktop).
  const boxes = [];
  if (fit) for (const [n, e] of [['list', document.getElementById('finder-list')], ['map', document.getElementById('finder-map')]]) {
    const r = e.getBoundingClientRect();
    boxes.push({ name: n, y: Math.round(r.y), b: Math.round(r.bottom), x: Math.round(r.x), r: Math.round(r.right), inside: r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= W && r.bottom <= H });
  }
  const de = document.documentElement, bo = document.body;
  const sg = document.querySelector('.finder-signup'), sr = sg && sg.getBoundingClientRect();
  const map = document.getElementById('finder-map').getBoundingClientRect();
  const ar = area && area.getBoundingClientRect();
  const cs = cEl && getComputedStyle(cEl), crect = cEl && cEl.getBoundingClientRect();
  const out = { W, H, crisisBox: cEl ? { display: cs.display, h: Math.round(crect.height) } : null, wide: { body: document.body.scrollWidth, doc: de.scrollWidth, widest: [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > W + 0.5 && e.getBoundingClientRect().width > 0).slice(0, 4).map((e) => (e.tagName + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') + ' right ' + Math.round(e.getBoundingClientRect().right))) }, missing, boxes, scrollY: Math.round(window.scrollY), items: [],
    crisis: !cEl ? 'absent' : cEl.hidden ? 'hidden' : 'shown',
    maxScroll: { doc: de.scrollHeight - de.clientHeight, body: bo.scrollHeight - bo.clientHeight },
    signup: sr ? { y: Math.round(sr.y), b: Math.round(sr.bottom), inside: sr.top >= 0 && sr.bottom <= H && sr.left >= 0 && sr.right <= W } : null,
    anchor: ar ? { inMap: ar.left >= map.left && ar.right <= map.right && ar.top >= map.top && ar.bottom <= map.bottom, upperThird: ar.top - map.top <= map.height / 3, top: Math.round(ar.top - map.top), mapH: Math.round(map.height) } : null };
  for (const el of els) {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    out.items.push({
      name: nameOf(el),
      x: Math.round(r.x), y: Math.round(r.y), r: Math.round(r.right), b: Math.round(r.bottom),
      shown: r.width > 0 && r.height > 0,
      inside: r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= W && r.bottom <= H,
      top: !!hit && (hit === el || el.contains(hit)),
    });
  }
  return out;`;

const cases = [
  { name: 'desktop 1280x720', w: 1280, h: 720, desktop: true },
  { name: 'desktop 1280x720', w: 1280, h: 720, desktop: true, crisis: 'hide' },
  { name: 'desktop 1280x720', w: 1280, h: 720, desktop: true, crisis: 'show' },
  { name: 'desktop 1280x600', w: 1280, h: 600, desktop: true, crisis: 'hide' },
  { name: 'desktop 1280x600', w: 1280, h: 600, desktop: true, crisis: 'show' },
  { name: 'desktop 1440x900', w: 1440, h: 900, desktop: true, hover: true, clear: true, toggle: true },
  { name: 'desktop 1920x1080', w: 1920, h: 1080, desktop: true },
  { name: 'tablet 800x1000', w: 800, h: 1000, tablet: true, session: true },
  { name: 'tablet 900x800', w: 900, h: 800, tablet: true },
  { name: 'tablet 1000x700', w: 1000, h: 700, tablet: true },
  { name: 'phone 390x844', w: 390, h: 844, scroll: true, phone: true, crisis: 'hide' },
  { name: 'phone 390x844', w: 390, h: 844, scroll: true, phone: true, crisis: 'show' },
  { name: 'narrow 500x844', w: 500, h: 844, scroll: true, phone: true },
  { name: 'phone 390x844', w: 390, h: 844, scroll: true, phone: true, hover: true, clear: true },
];

const SIGNIN_PROBE = `
  const e = document.getElementById('finder-signin-email');
  if (!e) return null;
  const lum = (c) => { const m = c.match(/[\\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
  let page = 'rgb(0, 0, 0)';
  for (let n = e; n; n = n.parentElement) { const b = getComputedStyle(n).backgroundColor; if (!/rgba\\(.*, 0\\)|transparent/.test(b)) { page = b; break; } }
  const cs = getComputedStyle(e), r = e.getBoundingClientRect();
  const a = lum(cs.borderTopColor), b2 = lum(page);
  return { shown: cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0, display: cs.display, w: r.width, h: r.height, x: r.left, r: r.right,
    placeholder: e.getAttribute('placeholder') || '', contrast: (Math.max(a, b2) + 0.05) / (Math.min(a, b2) + 0.05) };
`;

// One Firefox session per group of checks, and WebGL only where a check needs the map. With one session for
// the whole run and a software-GL map (llvmpipe, under Xvfb since tracker 274 P3) on every one of ~45 page
// loads, the job's memory sat at the small runner's 1280Mi limit and was OOM-killed (runs 3243, 3252; per-case
// memory logged in run 3277). WebGL costs ~230MiB per open page (content plus parent process). Only "Search
// this map area" needs a live map (CI runs it with --require-map, so it cannot pass as "not applicable").
// newSession() ends the current session (Firefox exits and frees everything) and starts a new one. The prefs
// also drop back-forward cached pages and the spare pre-launched content process, which this check never uses.
const firefox = (webgl) => ({ args: ['-headless'], prefs: { 'webgl.disabled': !webgl, 'browser.sessionhistory.max_total_viewers': 0, 'dom.ipc.processPrelaunch.enabled': false } });
let sid = null;
const newSession = async (w, h, { webgl = false } = {}) => {
  if (sid) await wd('DELETE', `/session/${sid}`).catch(() => {});
  sid = null;
  sid = (await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'firefox', 'moz:firefoxOptions': firefox(webgl) } } })).sessionId;
  if (w) await wd('POST', `/session/${sid}/window/rect`, { width: w, height: h });
};
await newSession();
let failed = false;
try {
  for (const c of cases) {
    if (c.session) await newSession();
    await wd('POST', `/session/${sid}/window/rect`, { width: c.w, height: c.h });
    await wd('POST', `/session/${sid}/url`, { url });
    await sleep(4000);
    const res = await wd('POST', `/session/${sid}/execute/sync`, { script: PROBE, args: [!!c.scroll, c.crisis || null, !!c.phone, !!(c.desktop || c.tablet), !!c.desktop] });
    const bad = [];
    const banner = await bannerMsg();
    if (banner) bad.push(banner);
    if (!res.items.some((i) => i.name === '#finder-area')) bad.push('#finder-area missing');
    if (!res.items.some((i) => i.name.startsWith('basemap:'))) bad.push('no basemap buttons');
    for (const i of res.items) {
      if (!i.shown) bad.push(`${i.name} not rendered`);
      else if (!i.inside) bad.push(`${i.name} rect ${i.x},${i.y}..${i.r},${i.b} outside ${res.W}x${res.H}`);
      else if (!i.top) bad.push(`${i.name} covered at its centre`);
    }
    const hasHousing = await wd('POST', `/session/${sid}/execute/sync`, { script: `return !!document.querySelector('[aria-label="Type of care"] input[value="recovery_housing"]');`, args: [] });
    if (!hasHousing) bad.push('Type of care has no recovery_housing input');
    // Sign-in email field (tracker 294): rendered, inside the window, labelled by a placeholder, and its border
    // reads against the page (WCAG 1.4.11, 3:1). It once rendered as an empty black box.
    const si = await wd('POST', `/session/${sid}/execute/sync`, { script: SIGNIN_PROBE, args: [] });
    if (!si) bad.push('#finder-signin-email missing');
    else {
      if (!si.shown) bad.push(`#finder-signin-email not rendered (display ${si.display}, ${si.w}x${si.h})`);
      else if (si.x < 0 || si.r > res.W) bad.push(`#finder-signin-email rect ${si.x}..${si.r} outside window width ${res.W}`);
      if (!si.placeholder) bad.push('#finder-signin-email has no placeholder');
      if (si.contrast < 3) bad.push(`#finder-signin-email border contrast ${si.contrast.toFixed(2)}:1 against the page, needs 3:1 (looks like an empty box)`);
    }
    if (res.wide.body > res.W || res.wide.doc > res.W) bad.push(`sideways overflow: body.scrollWidth ${res.wide.body}, documentElement.scrollWidth ${res.wide.doc}, window ${res.W} (${res.wide.widest.join('; ')})`);
    if (c.crisis && !res.crisisBox) bad.push('#finder-crisis missing');
    else if (c.crisis === 'hide' && (res.crisisBox.display !== 'none' || res.crisisBox.h !== 0)) bad.push(`crisis strip hidden but display ${res.crisisBox.display}, height ${res.crisisBox.h}`);
    else if (c.crisis === 'show' && (res.crisisBox.display === 'none' || res.crisisBox.h <= 0)) bad.push(`crisis strip shown but display ${res.crisisBox.display}, height ${res.crisisBox.h}`);
    for (const m of res.missing) bad.push(`${m} missing`);
    for (const b of res.boxes) if (!b.inside) bad.push(`${b.name} rect ${b.x},${b.y}..${b.r},${b.b} outside ${res.W}x${res.H}`);
    if (!c.scroll && res.scrollY !== 0) bad.push(`page scrolled to ${res.scrollY}`);
    if (c.desktop || c.tablet) {
      if (!res.signup) bad.push('.finder-signup missing');
      else if (!res.signup.inside) bad.push(`.finder-signup ${res.signup.y}..${res.signup.b} outside ${res.W}x${res.H}`);
      if (res.maxScroll.doc > 0 || res.maxScroll.body > 0) bad.push(`leftover scroll doc ${res.maxScroll.doc} body ${res.maxScroll.body}`);
    } else if (!res.anchor || !res.anchor.inMap || !res.anchor.upperThird) {
      bad.push(`#finder-area not in the upper third of #finder-map (${res.anchor ? `top ${res.anchor.top} of ${res.anchor.mapH}, inMap ${res.anchor.inMap}` : 'missing'})`);
    }
    if (c.toggle) {
      // Results closed: the toggle slides to the left edge and must still be on screen and clickable.
      const TG = `const t = document.getElementById('finder-results-toggle'); const r = t.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return { x: Math.round(r.x), r: Math.round(r.right), y: Math.round(r.y), b: Math.round(r.bottom), open: document.querySelector('.finder-stage').dataset.results,
          inside: r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, top: !!hit && (hit === t || t.contains(hit)) };`;
      const tgEl = await find0('#finder-results-toggle');
      await wd('POST', `/session/${sid}/element/${tgEl}/click`, {});
      await sleep(600);
      const tg = await wd('POST', `/session/${sid}/execute/sync`, { script: TG, args: [] });
      if (tg.open !== 'closed') bad.push(`results toggle click left data-results=${tg.open}`);
      else if (!tg.inside) bad.push(`results toggle (closed) rect ${tg.x},${tg.y}..${tg.r},${tg.b} outside the window`);
      else if (!tg.top) bad.push('results toggle (closed) covered at its centre');
      await wd('POST', `/session/${sid}/element/${tgEl}/click`, {});
      await sleep(400);
    }
    if (c.hover) {
      const RECT = `const a = document.getElementById('finder-area'); const r = a.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height, anim: getComputedStyle(a, '::after').animationName, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches };`;
      const move = (x, y) => wd('POST', `/session/${sid}/actions`, { actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: [{ type: 'pointerMove', duration: 0, origin: 'viewport', x: Math.round(x), y: Math.round(y) }] }] });
      await move(2, 2);
      await sleep(400);
      const before = await wd('POST', `/session/${sid}/execute/sync`, { script: RECT, args: [] });
      await move(before.x + before.w / 2, before.y + before.h / 2);
      await sleep(400);
      const after = await wd('POST', `/session/${sid}/execute/sync`, { script: RECT, args: [] });
      const d = Math.max(...['x', 'y', 'w', 'h'].map((k) => Math.abs(after[k] - before[k])));
      if (d > 0.5) bad.push(`#finder-area moved/resized on hover by ${d.toFixed(1)}px (${before.x},${before.y} -> ${after.x},${after.y})`);
      if (!after.reduced && after.anim === 'none') bad.push('no shimmer animation running on hover');
      c.hoverNote = `, hover delta ${d.toFixed(1)}px, shimmer ${after.anim}`;
      await move(2, 2);
    }
    if (c.clear) {
      const boxes = [['q', 'Clear program name', 'brightview'], ['town', 'Clear town', 'Roanoke']];
      const find = async (css) => Object.values(await wd('POST', `/session/${sid}/element`, { using: 'css selector', value: css }))[0];
      const STATE = `const [n, lab] = arguments; const i = document.querySelector('[name=' + n + ']'), b = document.querySelector('button[aria-label="' + lab + '"]');
        const r = b ? b.getBoundingClientRect() : null, ir = i.getBoundingClientRect();
        return { val: i.value, focus: document.activeElement === i, btn: !!b, shown: !!r && r.width > 0 && r.height > 0,
          inside: !!r && r.width > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
          size: r ? Math.round(Math.min(r.width, r.height)) : 0, inInput: !!r && r.left >= ir.left && r.right <= ir.right && r.top >= ir.top && r.bottom <= ir.bottom,
          other: [...document.querySelectorAll('input[name=q],input[name=town]')].filter((x) => x !== i).map((x) => x.value) };`;
      const note = [];
      for (const [name, label, text] of boxes) {
        const other = boxes.find((b) => b[0] !== name);
        await wd('POST', `/session/${sid}/execute/sync`, { script: `const b = document.querySelector('[name=' + arguments[0] + ']'); b.scrollIntoView({ block: 'center' }); return 1;`, args: [name] });
        const el = await find(`[name=${name}]`);
        await wd('POST', `/session/${sid}/element/${el}/clear`, {});
        const before = await wd('POST', `/session/${sid}/execute/sync`, { script: STATE, args: [name, label] });
        if (before.btn && before.shown) bad.push(`${label} visible while the box is empty`);
        await wd('POST', `/session/${sid}/element/${el}/value`, { text });
        if (other) await wd('POST', `/session/${sid}/execute/sync`, { script: `const o = document.querySelector('[name=' + arguments[0] + ']'); o.value = 'keep'; o.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[name=' + arguments[1] + ']').focus(); return 1;`, args: [other[0], name] });
        const typed = await wd('POST', `/session/${sid}/execute/sync`, { script: STATE, args: [name, label] });
        if (!typed.btn) bad.push(`no button "${label}"`);
        else if (!typed.shown) bad.push(`${label} not visible with text typed`);
        else if (!typed.inside) bad.push(`${label} outside the window`);
        else if (!typed.inInput) bad.push(`${label} not inside its box`);
        if (typed.btn && typed.size < (res.W < 768 ? 44 : 32)) bad.push(`${label} hit area ${typed.size}px`);
        if (typed.btn) {
          const bt = await find(`button[aria-label="${label}"]`);
          await wd('POST', `/session/${sid}/element/${bt}/click`, {});
          const after = await wd('POST', `/session/${sid}/execute/sync`, { script: STATE, args: [name, label] });
          if (after.val !== '') bad.push(`${label}: box still holds "${after.val}"`);
          if (!after.focus) bad.push(`${label}: focus not back in the box`);
          if (after.shown) bad.push(`${label} still visible after clearing`);
          if (!after.other.every((v) => v === 'keep')) bad.push(`${label} changed the other box (${after.other.join('|')})`);
          note.push(`${name}: ${typed.size}px`);
        }
        if (other) await wd('POST', `/session/${sid}/execute/sync`, { script: `const o = document.querySelector('[name=' + arguments[0] + ']'); o.value = ''; o.dispatchEvent(new Event('input', { bubbles: true })); return 1;`, args: [other[0]] });
      }
      c.hoverNote = (c.hoverNote || '') + `, clear buttons ${note.join(' ')}`;
    }
    if (bad.length) failed = true;
    log(`${bad.length ? 'FAIL' : 'PASS'} ${c.name} (crisis ${res.crisis} ${res.crisisBox ? res.crisisBox.display + '/' + res.crisisBox.h + 'px' : ''}, innerWidth ${res.W}x${res.H}${c.desktop || c.tablet ? `, signup ${res.signup && res.signup.y}..${res.signup && res.signup.b}, max scroll doc ${res.maxScroll.doc} body ${res.maxScroll.body}` : ''}${c.scroll ? ', after scrollIntoView' : ''}${c.hoverNote || ''})${bad.length ? ': ' + bad.join('; ') : ''}`);
  }
  await newSession();
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    // Filters drawer (tracker 296): with it open, its header (title, live count, close button) lies inside the window and is the
    // topmost element at its centre (the site nav must not cover it), and "Show N results" counts what the page then lists.
    const bad = [];
    await wd('POST', `/session/${sid}/window/rect`, { width: w, height: h });
    await wd('POST', `/session/${sid}/url`, { url });
    await sleep(4000);
    const exec = (script, args = []) => wd('POST', `/session/${sid}/execute/sync`, { script, args });
    await (async () => { const o = await find0('#finder-drawer-open'); await wd('POST', `/session/${sid}/element/${o}/click`, {}); })();
    await sleep(1500);
    const HEAD = `const out = [];
      for (const [n, css] of [['title', '#finder-drawer-title'], ['live count', '#finder-live'], ['close button', '#finder-drawer-close']]) {
        const e = document.querySelector(css); const r = e.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        out.push({ n, shown: r.width > 0 && r.height > 0, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, top: !!hit && (hit === e || e.contains(hit) || hit.contains(e)), y: Math.round(r.y), hit: hit ? hit.tagName + (hit.className ? '.' + String(hit.className).split(' ')[0] : '') : 'none' });
      }
      const nav = document.querySelector('.site-nav'); const nr = nav && nav.getBoundingClientRect();
      return { out, navB: nr ? Math.round(nr.bottom) : null, live: document.getElementById('finder-live').textContent, show: document.getElementById('finder-show').textContent };`;
    const hd = await exec(HEAD);
    for (const i of hd.out) {
      if (!i.shown) bad.push(`drawer ${i.n} not rendered`);
      else if (!i.inside) bad.push(`drawer ${i.n} outside ${w}x${h}`);
      else if (!i.top) bad.push(`drawer ${i.n} covered at its centre by ${i.hit} (site nav bottom ${hd.navB}px, ${i.n} at y ${i.y}px)`);
    }
    let show = hd.show;
    for (let t = 0; t < 40 && !/^Show \d+ result/.test(show); t++) { await sleep(250); show = (await exec(HEAD)).show; }
    const m = /^Show (\d+) result/.exec(show);
    if (!m) bad.push(`Show button reads "${show}", no result count`);
    else {
      await wd('POST', `/session/${sid}/element/${await find0('#finder-show')}/click`, {});
      let st = '';
      for (let t = 0; t < 40; t++) { await sleep(250); st = await exec(`return document.getElementById('finder-status').textContent;`); const mm = /^Showing (\d+) of/.exec(st); if (mm) break; }
      const mm = /^Showing (\d+) of/.exec(st);
      if (!mm) bad.push(`page status after Show click is "${st}"`);
      else if (mm[1] !== m[1]) bad.push(`Show button said ${m[1]} but the page says "${st}"`);
    }
    if (bad.length) failed = true;
    log(`${bad.length ? 'FAIL' : 'PASS'} filters drawer ${w}x${h} (nav bottom ${hd.navB}px, header y ${hd.out.map((i) => i.y).join('/')}px, button "${show}")${bad.length ? ': ' + bad.join('; ') : ''}`);
  }
  {
    const bad = [];
    await newSession(1440, 900);
    await wd('POST', `/session/${sid}/url`, { url });
    await sleep(4000);
    const find = async (css) => Object.values(await wd('POST', `/session/${sid}/element`, { using: 'css selector', value: css }))[0];
    const NOTE = `const n = document.getElementById('finder-house-note'); if (!n) return 'absent'; const r = n.getBoundingClientRect(); return n.hidden || r.width === 0 || r.height === 0 ? 'hidden' : 'shown';`;
    await wd('POST', `/session/${sid}/execute/sync`, { script: `const i = document.querySelector('[aria-label="Type of care"] input[value="recovery_housing"]'); i.click(); return 1;`, args: [] });
    const q = await find('[name=q]');
    await wd('POST', `/session/${sid}/element/${q}/clear`, {});
    await wd('POST', `/session/${sid}/element/${q}/value`, { text: 'atlantic\uE007' });
    let cards = { n: 0, hit: 0 };
    // The search service is a network call (dev API); give a slow answer two more tries before calling it failed.
    for (let t = 0; t < 60 && !cards.hit; t++) {
      if (t > 0 && t % 20 === 0 && !cards.n) await wd('POST', `/session/${sid}/element/${q}/value`, { text: '\uE007' });
      await sleep(500);
      cards = await wd('POST', `/session/${sid}/execute/sync`, { script: `const li = [...document.querySelectorAll('#finder-full .finder-item, #finder-partial .finder-item')]; return { n: li.length, hit: li.filter((x) => x.textContent.includes('Atlantic Outreach Group')).length };`, args: [] });
    }
    { const b = await bannerMsg(); if (b) bad.push(b); }
    if (!cards.n) bad.push('no result cards rendered');
    else if (!cards.hit) bad.push(`${cards.n} cards, none contain "Atlantic Outreach Group"`);
    const shown = await wd('POST', `/session/${sid}/execute/sync`, { script: NOTE, args: [] });
    if (shown !== 'shown') bad.push(`privacy note ${shown} with Recovery housing selected`);
    await wd('POST', `/session/${sid}/execute/sync`, { script: `document.querySelector('[aria-label="Type of care"] input[name=domain][value=""]').click(); return 1;`, args: [] });
    const other = await wd('POST', `/session/${sid}/execute/sync`, { script: NOTE, args: [] });
    if (other === 'shown') bad.push('privacy note still shown for Any type of care');
    if (bad.length) failed = true;
    log(`${bad.length ? 'FAIL' : 'PASS'} house search "atlantic" (cards ${cards.n}, with operator ${cards.hit}, note ${shown}, note for Any ${other})${bad.length ? ': ' + bad.join('; ') : ''}`);
  }
  {
    // Live search (tracker 292): results change as the counselor types, with no Enter and no Search button.
    const bad = [];
    await newSession(1440, 900);
    await wd('POST', `/session/${sid}/url`, { url });
    await sleep(4000);
    const find = async (css) => Object.values(await wd('POST', `/session/${sid}/element`, { using: 'css selector', value: css }))[0];
    const exec = (script, args = []) => wd('POST', `/session/${sid}/execute/sync`, { script, args });
    const SNAP = `const li = [...document.querySelectorAll('#finder-full .finder-item, #finder-partial .finder-item')];
      const a = document.activeElement;
      return { n: li.length, atlantic: li.filter((x) => x.textContent.includes('Atlantic Outreach Group')).length,
        status: document.getElementById('finder-status').textContent, focusQ: !!a && a.getAttribute('name') === 'q',
        live: document.getElementById('finder-status').getAttribute('aria-live') };`;
    const until = async (pred, ms = 20000) => { let s; for (let t = 0; t < ms / 250; t++) { s = await exec(SNAP); if (pred(s)) return s; await sleep(250); } return s; };
    // Filter change: Recovery housing is a type-of-care click; results must follow with no other action.
    await exec(`document.querySelector('[aria-label="Type of care"] input[value="recovery_housing"]').click(); return 1;`);
    const housed = await until((s) => s.atlantic > 0);
    { const b = await bannerMsg(); if (b) bad.push(b); }
    if (!housed.atlantic) bad.push('type-of-care change did not update the results (no Atlantic Outreach Group card)');
    const q = await find('[name=q]');
    await wd('POST', `/session/${sid}/element/${q}/click`, {});
    // Typing without Enter: a name that matches nothing empties the list.
    await wd('POST', `/session/${sid}/element/${q}/value`, { text: 'zzqqxx' });
    const none = await until((s) => s.n === 0 && /No programs match/.test(s.status));
    if (none.n !== 0 || !/No programs match/.test(none.status)) bad.push(`typing "zzqqxx" with no Enter left ${none.n} cards, status "${none.status}"`);
    if (!none.focusQ) bad.push('focus left the program-name box when results updated');
    if (none.live !== 'polite') bad.push(`results count line aria-live is "${none.live}", not polite`);
    // Stale guard: hold back the answer to the "zzqqxx" search, type a newer one, then let the old answer land.
    await exec(`window.__real = window.__real || window.fetch; window.__calls = 0;
      window.fetch = function (u, o) { const p = window.__real(u, o); window.__calls++; return /[?&]q=zzqqxx/.test(String(u)) ? p.then((r) => new Promise((ok) => setTimeout(() => ok(r), 4000))) : p; }; return 1;`);
    await wd('POST', `/session/${sid}/element/${q}/clear`, {});
    await wd('POST', `/session/${sid}/element/${q}/value`, { text: 'zzqqxx' });
    await sleep(900);
    await wd('POST', `/session/${sid}/element/${q}/clear`, {});
    await wd('POST', `/session/${sid}/element/${q}/value`, { text: 'atlantic' });
    const fresh = await until((s) => s.atlantic > 0);
    if (!fresh.atlantic) bad.push('typing "atlantic" with no Enter rendered no Atlantic Outreach Group card');
    await sleep(5000);
    const later = await exec(SNAP);
    const calls = await exec('return window.__calls;');
    if (!later.atlantic || /No programs match/.test(later.status)) bad.push(`older "zzqqxx" answer overwrote the newer search (cards ${later.n}, status "${later.status}")`);
    await exec(`window.fetch = window.__real; return 1;`);
    // Enter still searches at once.
    await wd('POST', `/session/${sid}/element/${q}/clear`, {});
    await wd('POST', `/session/${sid}/element/${q}/value`, { text: 'zzqqxx' });
    const entered = await until((s) => s.n === 0 && /No programs match/.test(s.status));
    if (entered.n !== 0) bad.push('Enter no longer searches');
    if (bad.length) failed = true;
    log(`${bad.length ? 'FAIL' : 'PASS'} live search (type of care -> ${housed.atlantic} Atlantic card(s), typed "zzqqxx" -> ${none.n} cards "${none.status}", focus kept ${none.focusQ}, newer "atlantic" -> ${fresh.atlantic}, still ${later.atlantic} after the delayed old answer, ${calls} search calls, Enter -> ${entered.n} cards)${bad.length ? ': ' + bad.join('; ') : ''}`);
  }

  // ── setting and level of care (tracker 300/301) ──────────────────────────────
  {
    const exec = (script, args = []) => wd('POST', `/session/${sid}/execute/sync`, { script, args });
    const ALL = 'addiction,mental_health,crisis,recovery_housing';
    const LEVELS = [['outpatient', 'Outpatient (1.0)'], ['iop', 'Intensive outpatient (2.1)'], ['php', 'Partial hospitalization (2.5)'],
      ['residential', 'Residential (3.x; exact level not yet published)'], ['hospital_inpatient', 'Hospital inpatient (4.0)'],
      ['otp', 'Opioid treatment program'], ['crisis', '23-hour crisis stabilization'], ['act', 'Assertive community treatment']];
    const CUE = 'Recovery housing is not shown when a setting or level is chosen.';
    const asObj = (qs) => Object.fromEntries(new URLSearchParams(qs));
    const show = (o) => JSON.stringify(o);
    let stub = false;
    try { const r = await fetch(STUB + '/finder/__requests'); stub = r.ok && Array.isArray(await r.json()); } catch { stub = false; }
    const clearLog = async () => { if (stub) await fetch(STUB + '/finder/__requests', { method: 'DELETE' }); };
    // A request matches when its params (limit and offset aside) are exactly the keys of want: a string value
    // must be equal, a RegExp must match. Only limit=200 requests count: the town lookup (limit=100) is ignored.
    const matches = (got, want) => {
      const keys = Object.keys(got).filter((k) => k !== 'limit' && k !== 'offset');
      if (keys.length !== Object.keys(want).length) return false;
      return keys.every((k) => k in want && (want[k] instanceof RegExp ? want[k].test(got[k]) : want[k] === got[k]));
    };
    const fmt = (want) => JSON.stringify(want, (k, v) => (v instanceof RegExp ? String(v) : v));
    const reqBad = async (bad, want, ms = 15000) => {
      let seen = [];
      for (let t = 0; t < ms / 250; t++) {
        seen = (await (await fetch(STUB + '/finder/__requests')).json()).map(asObj).filter((o) => o.limit === '200');
        if (seen.some((o) => matches(o, want))) return;
        await sleep(250);
      }
      bad.push(`no search request ${fmt(want)}; saw ${seen.map(show).join(' ') || 'none'}`);
    };
    const urlParams = async () => asObj(await exec('return location.search;'));
    const urlIs = async (bad, want) => { const got = await urlParams(); if (show(Object.entries(got).sort()) !== show(Object.entries(want).sort())) bad.push(`URL params ${show(got)}, want exactly ${show(want)}`); };
    const load = async (query) => { await clearLog(); await wd('POST', `/session/${sid}/url`, { url: url + (query ? '?' + query : '') }); await sleep(3000); };
    const click = (css) => exec(`const e = document.querySelector(arguments[0]); if (!e) return false; e.click(); return true;`, [css]);
    const CARE_STATE = `const g = (n) => document.querySelector('[data-care-group="' + n + '"]');
      const li = document.querySelector('input[name=length]'); const len = li ? li.closest('[data-showif]') : null;
      return { setting: g('setting') ? !g('setting').hidden : null, level: g('level') ? !g('level').hidden : null,
        checked: [...document.querySelectorAll('input[name=setting]:checked, input[name=level]:checked, input[name=length]:checked')].map((i) => i.name + '=' + i.value),
        length: len ? !len.hidden : null, any: !!document.querySelector('input[name=domain][value=""]:checked') };`;
    const NOTE2 = `const n = document.getElementById('finder-house-note'); const r = n.getBoundingClientRect();
      return { shown: !n.hidden && r.width > 0 && r.height > 0, text: n.textContent.trim() };`;
    const report = (name, bad, extra = '') => { if (bad.length) failed = true; log(`${bad.length ? 'FAIL' : 'PASS'} ${name}${extra ? ' (' + extra + ')' : ''}${bad.length ? ': ' + bad.join('; ') : ''}`); };
    const na = (name, why, required) => { if (required) { failed = true; log(`FAIL ${name}: ${why} (required)`); } else log(`not applicable: ${why} (${name})`); };
    await newSession(1440, 900);

    { // Level labels: name and number, in the Go vocabulary's order; Residential carries the 3.x note.
      const bad = [];
      await load('');
      const got = await exec(`return [...document.querySelectorAll('[data-care-group=level] input[name=level]')].map((i) => [i.value, i.closest('label').textContent.trim()]);`);
      if (show(got) !== show(LEVELS)) bad.push(`level inputs ${show(got)}, want ${show(LEVELS)}`);
      const old = await exec(`return [...document.querySelectorAll('input[name=setting]')].map((i) => i.value);`);
      if (show(old) !== show(['outpatient', 'residential', 'hospital_inpatient'])) bad.push(`setting inputs ${show(old)}, want outpatient, residential, hospital_inpatient`);
      report('level of care labels', bad, `${got.length} levels`);
    }
    if (!stub) na('3.5 note', 'no stub', REQUIRE_STUB);
    else { // q=3.5 reads as Residential: the API's interpreted label and note are shown.
      const bad = [];
      await load('q=3.5');
      await reqBad(bad, { q: '3.5', domain: ALL });
      let it = null;
      for (let t = 0; t < 20; t++) { it = await exec(`const e = document.getElementById('finder-interpreted'); return e && !e.hidden ? e.textContent : null;`); if (it) break; await sleep(250); }
      if (!it) bad.push('#finder-interpreted not shown for q=3.5');
      else {
        if (!it.includes('Residential (3.x; exact level not yet published)')) bad.push(`interpreted line "${it}" lacks the Residential label`);
        if (!/3\.1, 3\.3, 3\.5 or 3\.7/.test(it)) bad.push(`interpreted line "${it}" lacks the stub's 3.x note`);
      }
      report('3.5 note', bad, it || '');
    }
    if (!stub) na('housing-only clears setting, level and length', 'no stub', REQUIRE_STUB);
    else {
      const bad = [];
      await load('level=residential&length=short_term');
      const before = await exec(CARE_STATE);
      if (!before.length || !before.checked.includes('length=short_term') || !before.checked.includes('level=residential')) bad.push(`restore of level=residential&length=short_term: ${show(before)}`);
      await clearLog();
      await click('input[name=domain][value=recovery_housing]');
      await sleep(400);
      const after = await exec(CARE_STATE);
      if (after.setting !== false || after.level !== false) bad.push(`housing-only left setting ${after.setting ? 'shown' : 'hidden'}, level ${after.level ? 'shown' : 'hidden'}`);
      if (after.checked.length) bad.push(`housing-only left ${after.checked.join(', ')} checked`);
      if (after.length) bad.push('Length of stay still shown under housing-only');
      await reqBad(bad, { domain: 'recovery_housing' });
      const u = await urlParams();
      for (const k of ['setting', 'level', 'length']) if (k in u) bad.push(`URL still carries ${k}=${u[k]}`);
      await click('#finder-drawer button[type=reset]');
      await sleep(800);
      const reset = await exec(CARE_STATE);
      if (!reset.setting || !reset.level || !reset.any) bad.push(`after Clear all: setting ${reset.setting}, level ${reset.level}, Any checked ${reset.any}`);
      report('housing-only clears setting, level and length', bad, `then Clear all: setting ${reset.setting ? 'shown' : 'hidden'}, level ${reset.level ? 'shown' : 'hidden'}`);
    }
    if (!stub) na('organization link after housing-only', 'no stub', REQUIRE_STUB);
    else {
      const bad = [];
      await load('domain=recovery_housing');
      let n = 0;
      for (let t = 0; t < 40 && !n; t++) { n = await exec(`return document.querySelectorAll('.finder-item button.finder-org').length;`); if (!n) await sleep(250); }
      if (!n) bad.push('no organization button on housing results');
      else {
        await click('.finder-item button.finder-org');
        await sleep(800);
        const st = await exec(CARE_STATE);
        const u = await urlParams();
        if (!u.org) bad.push(`organization click left URL ${show(u)}`);
        if (!st.setting || !st.level) bad.push(`after the organization link: setting ${st.setting}, level ${st.level}`);
        if (st.checked.length) bad.push(`after the organization link ${st.checked.join(', ')} checked`);
      }
      report('organization link after housing-only shows setting and level, empty', bad);
    }
    { // Length of stay shows for the residential and hospital inpatient levels and hides when they clear.
      const bad = [];
      await load('');
      const len = async () => (await exec(CARE_STATE)).length;
      for (const v of ['residential', 'hospital_inpatient']) {
        await click(`input[name=level][value=${v}]`); await sleep(200);
        if (!(await len())) bad.push(`Length of stay hidden with level=${v}`);
        await click(`input[name=level][value=${v}]`); await sleep(200);
        if (await len()) bad.push(`Length of stay still shown after level=${v} cleared`);
      }
      report('Length of stay under residential and hospital inpatient levels', bad);
    }
    { // House note: hidden on Any; privacy text on housing-only; cue under Any + level; cue for a q alias.
      const bad = [];
      await load('');
      const any = await exec(NOTE2);
      if (any.shown) bad.push(`note shown on Any with no filter: "${any.text}"`);
      await click('input[name=domain][value=recovery_housing]'); await sleep(300);
      const housing = await exec(NOTE2);
      if (!housing.shown || !/privacy/.test(housing.text)) bad.push(`housing-only note ${housing.shown ? 'shown' : 'hidden'}: "${housing.text}"`);
      await click('input[name=domain][value=""]'); await sleep(300);
      await click('input[name=level][value=php]'); await sleep(300);
      const cue = await exec(NOTE2);
      if (!cue.shown || cue.text !== CUE) bad.push(`Any + level=php note ${cue.shown ? 'shown' : 'hidden'}: "${cue.text}"`);
      await click('input[name=level][value=php]'); await sleep(1500);
      const off = await exec(NOTE2);
      if (off.shown) bad.push(`note still shown after level=php cleared: "${off.text}"`);
      let alias = { shown: false, text: '' };
      if (!stub) na('house note for q=php', 'no stub', REQUIRE_STUB);
      else {
        await load('q=php');
        for (let t = 0; t < 40 && !alias.shown; t++) { alias = await exec(NOTE2); if (!alias.shown) await sleep(250); }
        if (!alias.shown || alias.text !== CUE) bad.push(`Any + q=php (stub interpreted) note ${alias.shown ? 'shown' : 'hidden'}: "${alias.text}"`);
      }
      report('house note states', bad, `Any ${any.shown ? 'shown' : 'hidden'}, housing ${housing.shown ? 'shown' : 'hidden'}, level=php ${cue.shown ? 'shown' : 'hidden'}, cleared ${off.shown ? 'shown' : 'hidden'}, q=php ${alias.shown ? 'shown' : 'hidden'}`);
    }
    await newSession(1440, 900);
    if (!stub) na('card tags lead with the matched setting or level', 'no stub', REQUIRE_STUB);
    else { // A card's two tags lead with what was searched for: a program stating four settings shows Residential under setting=residential.
      const bad = [];
      const notes = [];
      for (const [query, want] of [['setting=residential', 'Residential'], ['level=residential', 'Residential'], ['level=php', 'Day treatment or partial hospitalization'], ['q=3.5', 'Residential'], ['q=php', 'Day treatment or partial hospitalization']]) {
        await load(query);
        let cards = [];
        for (let t = 0; t < 40; t++) {
          cards = await exec(`return [...document.querySelectorAll('#finder-full .finder-item, #finder-partial .finder-item')].map((li) => ({ id: li.getAttribute('data-id'), tags: [...li.querySelectorAll('.finder-tag')].map((x) => x.textContent) }));`);
          if (cards.some((c) => c.id === 's4')) break;
          await sleep(250);
        }
        const four = cards.find((c) => c.id === 's4');
        if (!four) { bad.push(`${query}: the four-level stub program is not listed`); continue; }
        const off = cards.filter((c) => !c.tags.includes(want));
        if (off.length) bad.push(`${query}: ${off.length} of ${cards.length} cards lack the "${want}" tag (${off.map((c) => c.id + ' [' + c.tags.join(', ') + ']').join('; ')})`);
        if (cards.some((c) => c.tags.some((x) => /asam\d?:|·/.test(x)))) bad.push(`${query}: a tag shows a raw code or a level source line`);
        notes.push(`${query} -> s4 [${four.tags.join(', ')}]`);
      }
      report('card tags lead with the matched setting or level', bad, notes.join('; '));
    }
    if (!stub) na('compare reads setting.matches and level labels', 'no stub', REQUIRE_STUB);
    else {
      const bad = [];
      await load('');
      let ok = false;
      for (let t = 0; t < 40 && !ok; t++) { ok = await click('#finder-r-s1 .finder-cmp input'); if (!ok) await sleep(250); }
      if (!ok) bad.push('no compare box on the IOP-only stub program (Ashburn Clinic)');
      else {
        await sleep(300);
        await click('#finder-compare-open');
        await sleep(500);
        const cmp = await exec(`const b = document.getElementById('finder-compare-body');
          const row = (name) => [...b.querySelectorAll('tr')].find((tr) => tr.querySelector('th') && tr.querySelector('th').textContent.trim() === name);
          const op = row('Outpatient'), iop = row('Intensive outpatient'), lv = row('Level of care');
          return { outpatient: op ? op.querySelector('.finder-st').className : null, iop: iop ? iop.querySelector('.finder-st').className : null,
            level: lv ? lv.querySelector('td').textContent : null, text: b.textContent };`);
        if (!cmp.outpatient || !/st-y/.test(cmp.outpatient)) bad.push(`compare Outpatient for an IOP-only program is ${cmp.outpatient}, want st-y`);
        if (!cmp.iop || !/st-y/.test(cmp.iop)) bad.push(`compare Intensive outpatient is ${cmp.iop}, want st-y`);
        if (cmp.level !== 'Intensive outpatient (2.1)') bad.push(`compare Level of care "${cmp.level}", want the API label`);
        if (/asam3:|asam4:/i.test(cmp.text)) bad.push('compare shows a raw medicaid_level code');
        if (!cmp.text.includes('ASAM 2.1 Intensive outpatient')) bad.push('compare lacks the medicaid_level label');
        await exec(`const d = document.getElementById('finder-compare-dialog'); if (d.open) d.close(); return 1;`);
      }
      report('compare reads setting.matches and level labels', bad);
    }
    if (!stub) na('town and distance requests', 'no stub', REQUIRE_STUB);
    else {
      const bad = [];
      await load('town=Richmond&miles=10');
      await reqBad(bad, { domain: ALL, near: /^-?\d+\.\d+,-?\d+\.\d+$/, radius_mi: '10' });
      let nearRows = { n: 0, mi: 0, heads: [] };
      for (let t = 0; t < 40 && !(nearRows.n && nearRows.n === nearRows.mi); t++) {
        nearRows = await exec(`const li = [...document.querySelectorAll('#finder-full > li, #finder-partial > li')]; return { n: li.length, mi: li.filter((x) => /\\d+(\\.\\d)?\\u00a0mi/.test(x.textContent)).length, heads: li.filter((x) => x.classList.contains('finder-group') && !/\\d+(\\.\\d)?\\u00a0mi/.test(x.textContent)).map((x) => x.querySelector('.finder-group-head').textContent.trim()) };`);
        if (!(nearRows.n && nearRows.n === nearRows.mi)) await sleep(250);
      }
      if (nearRows.mi !== nearRows.n) bad.push(`town + 10 miles: ${nearRows.mi} of ${nearRows.n} rows show "x mi"${nearRows.heads.length ? ' (groups without: ' + nearRows.heads.join(' | ') + ')' : ''}`);
      await load('town=Richmond');
      await reqBad(bad, { domain: ALL, town: 'Richmond' });
      // A row is a top-level result: one program, or a group of programs at one address (its header carries the distance).
      let rows = { n: 0, mi: 0 };
      for (let t = 0; t < 40 && !(rows.n && rows.n === rows.mi); t++) {
        rows = await exec(`const li = [...document.querySelectorAll('#finder-full > li, #finder-partial > li')]; return { n: li.length, mi: li.filter((x) => /\\d+(\\.\\d)?\\u00a0mi/.test(x.textContent)).length };`);
        if (!(rows.n && rows.n === rows.mi)) await sleep(250);
      }
      if (!rows.n) bad.push('town=Richmond rendered no rows');
      const groups = await exec(`return [...document.querySelectorAll('#finder-full > li.finder-group, #finder-partial > li.finder-group')].map((g) => ({ head: g.querySelector('.finder-group-head').textContent, mi: /\\d+(\\.\\d)?\\u00a0mi/.test(g.querySelector('.finder-group-head').textContent) }));`);
      if (!groups.length) bad.push('no address group rendered (stub James River Clinic)');
      for (const g of groups) if (!g.mi) bad.push(`group header "${g.head.trim()}" shows no distance`);
      else if (rows.mi !== rows.n) bad.push(`town=Richmond with Anywhere: ${rows.mi} of ${rows.n} rows show "x mi"`);
      report('town + 10 miles sends near/radius_mi; town alone sends town and shows miles', bad, `${rows.mi}/${rows.n} rows with miles`);
    }
    await newSession(1440, 900);
    if (!stub) na('old URLs restore as today\'s controls', 'no stub', REQUIRE_STUB);
    else {
      const BOX = '-77.60000,37.40000,-77.30000,37.70000';
      const restore = [
        ['bbox + town + miles', `bbox=${BOX}&town=Richmond&miles=10`, { bbox: BOX }, { domain: ALL, bbox: BOX }],
        ['setting=otp', 'setting=otp', { level: 'otp' }, { domain: ALL, level: 'otp' }, 'otp'],
        ['setting=intensive_outpatient', 'setting=intensive_outpatient', { level: 'iop' }, { domain: ALL, level: 'iop' }, 'iop'],
        ['setting=otp,residential', 'setting=otp,residential', { setting: 'otp,residential' }, { domain: ALL, setting: 'otp,residential' }],
        ['housing-only with setting and level', 'domain=recovery_housing&setting=residential&level=php', { domain: 'recovery_housing' }, { domain: 'recovery_housing' }],
      ];
      for (const [name, query, wantUrl, wantReq, level] of restore) {
        const bad = [];
        await load(query);
        await reqBad(bad, wantReq);
        await urlIs(bad, wantUrl);
        if (level) {
          const st = await exec(`return { checked: [...document.querySelectorAll('input[name=level]:checked')].map((i) => i.value), count: document.getElementById('finder-filter-count').textContent, countShown: !document.getElementById('finder-filter-count').hidden };`);
          if (show(st.checked) !== show([level])) bad.push(`level checked ${show(st.checked)}, want [${level}]`);
          if (st.count !== '1' || !st.countShown) bad.push(`filter count badge "${st.count}" (${st.countShown ? 'shown' : 'hidden'}), want 1`);
        }
        report(`restore ${name}`, bad);
      }
    }
    if (!stub) na('emailed sign-in link survives the old-URL rewrite', 'no stub', REQUIRE_STUB);
    else { // An emailed link (#t=<token>) on an old URL: the token is redeemed before the URL is rewritten, and the
      // fragment does not stay in the address bar.
      const bad = [];
      await load('setting=otp#t=testtoken');
      let redeemed = [];
      for (let t = 0; t < 40 && !redeemed.length; t++) {
        redeemed = (await (await fetch(STUB + '/finder/__requests')).json()).map(asObj).filter((o) => o.redeem === '1');
        if (!redeemed.length) await sleep(250);
      }
      if (!redeemed.length) bad.push('no POST /api/auth/magic-link/redeem reached the stub');
      else if (!redeemed.some((o) => o.token === 'testtoken')) bad.push(`redeem sent token ${show(redeemed.map((o) => o.token))}, want "testtoken"`);
      await urlIs(bad, { level: 'otp' });
      const hash = await exec('return location.hash;');
      if (hash) bad.push(`URL still carries the fragment "${hash}"`);
      report('emailed sign-in link survives the old-URL rewrite', bad, `redeem tokens ${show(redeemed.map((o) => o.token))}, hash "${hash}"`);
    }
    { // "Search this map area": the box replaces the town and the distance in the URL and the request.
      await newSession(1440, 900, { webgl: true });
      await load('town=Richmond&miles=10');
      // maplibre adds its canvas even when WebGL is refused (CI's headless Firefox), and the map then never
      // starts: a map is present only when that canvas holds a WebGL context (getContext returns the one in use).
      const hasMap = await exec(`const a = document.getElementById('finder-area'); if (a) a.hidden = false;
        const c = document.querySelector('#finder-map canvas.maplibregl-canvas'); if (!c) return false;
        try { return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }`);
      if (!hasMap) na('Search this map area', 'no map', REQUIRE_MAP);
      else if (!stub) na('Search this map area', 'no stub', REQUIRE_STUB);
      else {
        const bad = [];
        await sleep(1500);
        await clearLog();
        await exec(`const a = document.getElementById('finder-area'); a.hidden = false; return 1;`);
        await wd('POST', `/session/${sid}/element/${await find0('#finder-area')}/click`, {});
        await reqBad(bad, { domain: ALL, bbox: /^-?\d+\.\d{5},-?\d+\.\d{5},-?\d+\.\d{5},-?\d+\.\d{5}$/ });
        const u = await urlParams();
        if ('town' in u || 'miles' in u || !u.bbox) bad.push(`URL after the area click ${show(u)}, want bbox and no town or miles`);
        report('Search this map area sends the box alone', bad);
      }
    }
  }
} finally {
  await wd('DELETE', `/session/${sid}`).catch(() => {});
}
log(failed ? 'RESULT FAIL' : 'RESULT PASS');
process.exit(failed ? 1 : 0);
