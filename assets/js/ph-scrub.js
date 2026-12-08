// Removes typed finder text from PostHog events (Beck tracker 27, lane L1). The finder keeps
// its search in the page URL (finder.js pushLocation: ?q=<program or town>&town=<town>), and
// PostHog copies the URL into $current_url, $referrer and person props on every event. This
// strips those two query keys from every URL-like string property before an event is sent.
// The inputs also carry class ph-no-capture, so autocapture never reads them.
(function (root) {
  var TYPED = ['q', 'town'];
  var HAS_TYPED = /[?&](q|town)=/;

  function scrubUrl(v) {
    if (typeof v !== 'string' || !HAS_TYPED.test(v)) return v;
    try {
      var u = new URL(v, 'http://x.invalid');
      TYPED.forEach(function (k) { u.searchParams.delete(k); });
      if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return u.toString();
      return u.pathname + u.search + u.hash;
    } catch (e) {
      return v.split('?')[0];
    }
  }

  function scrubProps(obj) {
    if (!obj || typeof obj !== 'object') return obj;
    Object.keys(obj).forEach(function (k) { obj[k] = scrubUrl(obj[k]); });
    return obj;
  }

  // PostHog before_send hook body: scrubs properties, $set and $set_once in place.
  function scrubEvent(ev) {
    if (!ev) return ev;
    scrubProps(ev.properties);
    scrubProps(ev.$set);
    scrubProps(ev.$set_once);
    if (ev.properties) { scrubProps(ev.properties.$set); scrubProps(ev.properties.$set_once); }
    return ev;
  }

  var api = { scrubUrl: scrubUrl, scrubEvent: scrubEvent };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LwxPhScrub = api;
})(typeof window !== 'undefined' ? window : globalThis);
