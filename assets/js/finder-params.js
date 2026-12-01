/* Search parameters the finder sends and keeps in its URL (Kerrigan tracker 300, 301).
   No DOM. Each builder takes a params object ({name: 'comma,joined'}) and returns a new one;
   the input is never changed. finder.js calls these before it writes the form, the URL and the request.
   normaliseParams(p)        old URLs into today's controls (restore on load)
   areaParams(p, wsen)       "Search this map area": the box replaces the town and the distance
   nearParams(p, centre, mi) a distance from a town: centre and radius replace the town and any box */
(function (root) {
  'use strict';

  var HOUSING_ONLY = 'recovery_housing';
  // Length of stay belongs to these settings and levels only (finder.html data-showif on Length of stay).
  var STAY = ['residential', 'hospital_inpatient'];
  // Settings that became levels: one level input on the page stands for each.
  var SETTING_TO_LEVEL = { otp: 'otp', intensive_outpatient: 'iop' };

  function copy(p) {
    var out = {};
    Object.keys(p || {}).forEach(function (k) { out[k] = p[k]; });
    return out;
  }

  function list(v) { return v ? String(v).split(',').filter(Boolean) : []; }

  function addTo(p, name, value) {
    var vals = list(p[name]);
    if (vals.indexOf(value) === -1) vals.push(value);
    p[name] = vals.join(',');
  }

  function normaliseParams(p) {
    var out = copy(p);
    // A single-valued setting=otp or setting=intensive_outpatient is the level of care with that name.
    // A multi-valued setting is left as it is: the API still accepts both settings.
    var st = list(out.setting);
    if (st.length === 1 && SETTING_TO_LEVEL[st[0]]) {
      delete out.setting;
      addTo(out, 'level', SETTING_TO_LEVEL[st[0]]);
    }
    // An old area URL: the box wins; no town and no distance are sent with it.
    if (out.bbox) { delete out.town; delete out.miles; }
    // Setting and level apply to treatment programs, never to recovery housing.
    if (out.domain === HOUSING_ONLY) { delete out.setting; delete out.level; }
    // Length of stay only under a residential or hospital inpatient setting or level.
    if (out.length) {
      var care = list(out.setting).concat(list(out.level));
      if (!care.some(function (v) { return STAY.indexOf(v) !== -1; })) delete out.length;
    }
    return out;
  }

  function fixed(x) { return Number(x).toFixed(5); }

  // wsen = [west, south, east, north]
  function areaParams(p, wsen) {
    var out = copy(p);
    delete out.town;
    delete out.miles;
    delete out.near;
    delete out.radius_mi;
    out.bbox = wsen.map(fixed).join(',');
    return out;
  }

  // centre = {lat, lng}; miles > 0
  function nearParams(p, centre, miles) {
    var out = copy(p);
    delete out.bbox;
    delete out.town;
    delete out.miles;
    out.near = fixed(centre.lat) + ',' + fixed(centre.lng);
    out.radius_mi = String(Number(miles));
    return out;
  }

  var api = { normaliseParams: normaliseParams, areaParams: areaParams, nearParams: nearParams };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FinderParams = api;
})(typeof window !== 'undefined' ? window : globalThis);
