// Local stub of the kerr-finder API for the blocking finder-check job (tracker 293), so a layout
// check never depends on the live dev search service. Serves GET /finder/v1/search (name filter on
// q, residences only when domain is exactly recovery_housing (the page's default sends all four types), org=<id> keeps listings with that organization) and /finder/v1/crisis with fixed fixtures, CORS open. Every listing carries organizations: [{id,name}] ([] when none), as
// kerr-finder 4b365c0 does (internal/catalog/catalog.go Org; internal/api/http.go parses org).
// Level of care (tracker 300/301, plan §2-§5, §9): level= keeps services stating that level (houses never
// come back under a setting or level unless the domain is housing-only); facets carry setting.matches, level
// and medicaid_level labels; near=lat,lng with radius_mi returns origin; q=php (mixed domains) and q=3.5 return
// interpreted. Every /finder/v1/search query string is logged: GET /finder/__requests lists them,
// DELETE /finder/__requests clears the log (scripts/finder-controls-check.mjs request waiter). A POST to
// /api/auth/magic-link/redeem (the emailed sign-in link, finder.js landing) is logged as "redeem=1&token=<token>"
// and answered 400 (expired), so no session is made.
//   node scripts/finder-stub-api.mjs [port]      (default 1314; pair with deploy/finder-stub.toml)
import { createServer } from 'node:http';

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

createServer((req, res) => {
  const u = new URL(req.url, 'http://stub');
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
  if (u.pathname === '/finder/v1/search') {
    requests.push(u.search.replace(/^\?/, ''));
    const r = search(u.searchParams);
    res.statusCode = r.status; res.end(JSON.stringify(r.body)); return;
  }
  if (u.pathname === '/finder/v1/crisis') { res.end(JSON.stringify({ lines: [] })); return; }
  res.statusCode = 404; res.end(JSON.stringify({ error: 'stub: no such route ' + u.pathname }));
}).listen(PORT, '127.0.0.1', () => console.log('finder stub API on 127.0.0.1:' + PORT));
