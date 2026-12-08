// Signup-link helpers shared by attribution.js (rewrites signup links) and analytics.js
// (fires cta_click_trial). Pure functions, so assets/js/signup-link.test.mjs can test them.
//
// The signup page reads these query names (Beck tracker 27, lane L1/L2 contract):
//   utm_source, utm_medium, utm_campaign, utm_content  first tags of the browser session
//   ph_id             PostHog distinct id of this visitor, to join site events to the trial
//   landing_page      first page path of the browser session, e.g. /articles/asam-dimensions-explained/
//   referring_domain  host of the first external referrer, e.g. google.com; left out when there
//                     is none (no value on the trial means a direct visit)
// Each value is forwarded only when it matches its pattern below; a bad value is dropped,
// never escaped. Only ids, a path and a domain leave the site: no names, emails or typed text.
(function (root) {
  var TAG_RE = /^[a-z0-9_-]{1,64}$/;
  var PH_ID_RE = /^[a-z0-9_-]{1,64}$/;
  var PATH_RE = /^\/[a-z0-9\/_.-]{0,127}$/;
  var DOMAIN_RE = /^[a-z0-9.-]{1,128}$/;
  var UTM_CARRY = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];
  // Sessions stored before this value was dropped may still hold it; it is never sent.
  var LEGACY_DIRECT = 'direct';

  function hostOf(url) {
    try { return new URL(url).hostname.toLowerCase(); } catch (e) { return ''; }
  }

  // The first external referrer's host with a leading "www." removed; '' when there is none
  // or the referrer is this site itself. The signup side accepts only a dotted host, so a
  // direct visit sends no referring_domain at all.
  function referringDomain(referrer, selfHost) {
    var h = hostOf(referrer || '');
    if (!h || h === String(selfHost || '').toLowerCase()) return '';
    return h.replace(/^www\./, '');
  }

  // The pairs to add to a signup link, from the stored first-touch attribution and the
  // current PostHog distinct id. Order is fixed so the built href is stable.
  function carryPairs(attribution, phId) {
    var a = attribution || {};
    var out = [];
    UTM_CARRY.forEach(function (key) {
      var v = String(a[key] || '').toLowerCase();
      if (TAG_RE.test(v)) out.push([key, v]);
    });
    var id = String(phId || '');
    if (PH_ID_RE.test(id)) out.push(['ph_id', id]);
    var path = String(a.landing_page || '').toLowerCase();
    if (PATH_RE.test(path)) out.push(['landing_page', path]);
    var dom = String(a.referring_domain || '').toLowerCase();
    if (dom !== LEGACY_DIRECT && DOMAIN_RE.test(dom)) out.push(['referring_domain', dom]);
    return out;
  }

  // True when href is the signup URL itself, or the signup URL followed by ? or #.
  function isSignupHref(href, signupUrl) {
    if (!signupUrl || typeof href !== 'string' || href.indexOf(signupUrl) !== 0) return false;
    var rest = href.slice(signupUrl.length);
    return rest === '' || /^[?#]/.test(rest);
  }

  // Builds the signup href from the link's own href and the carry pairs. A parameter the
  // link already sets (e.g. plan=founder, or a hand-tagged utm_campaign) is kept.
  function buildHref(href, signupUrl, pairs) {
    if (!isSignupHref(href, signupUrl)) return href;
    var rest = href.slice(signupUrl.length);
    var hash = '';
    var h = rest.indexOf('#');
    if (h >= 0) { hash = rest.slice(h); rest = rest.slice(0, h); }
    var q = new URLSearchParams(rest.replace(/^\?/, ''));
    (pairs || []).forEach(function (kv) { if (!q.has(kv[0])) q.set(kv[0], kv[1]); });
    var qs = q.toString();
    return signupUrl + (qs ? '?' + qs : '') + hash;
  }

  // The id a cta_click_trial event names its link by: the data-analytics-label when set,
  // else the element id, else "unlabelled_<n>" (n = 1-based position among signup links).
  function linkId(label, id, position) {
    var l = String(label || '').toLowerCase();
    if (TAG_RE.test(l)) return l;
    var i = String(id || '').toLowerCase();
    if (TAG_RE.test(i)) return i;
    return 'unlabelled_' + (position > 0 ? position : 0);
  }

  // The plan a signup link names (?plan=founder), or '' when none or malformed.
  function planOf(href) {
    var q = href.indexOf('?');
    if (q < 0) return '';
    var p = String(new URLSearchParams(href.slice(q + 1).split('#')[0]).get('plan') || '').toLowerCase();
    return TAG_RE.test(p) ? p : '';
  }

  var api = {
    referringDomain: referringDomain,
    carryPairs: carryPairs,
    isSignupHref: isSignupHref,
    buildHref: buildHref,
    linkId: linkId,
    planOf: planOf,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LwxSignupLink = api;
})(typeof window !== 'undefined' ? window : globalThis);
