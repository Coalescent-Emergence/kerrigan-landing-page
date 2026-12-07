// First-touch attribution capture (Kerrigan tracker 274, P3: moved out of baseof.html so the site
// CSP needs no inline script). Runs at the end of <body>, regardless of analyticsEnabled, so every
// Formspree lead carries real source data. The signup URL comes from this tag's data-signup-url.
(function () {
  var STORAGE_KEY = 'kerrigan_attribution';
  var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];

  function readStored() {
    try {
      return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '{}');
    } catch (e) {
      return {};
    }
  }

  function writeStored(data) {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {}
  }

  function referrerHost(ref) {
    try {
      return new URL(ref).hostname;
    } catch (e) {
      return '';
    }
  }

  var attribution = readStored();
  if (!attribution.captured) {
    var params = new URLSearchParams(window.location.search);
    attribution = {
      captured: true,
      referrer: document.referrer || '',
      landing_page: window.location.pathname,
    };
    UTM_KEYS.forEach(function (key) {
      var value = params.get(key);
      if (value) attribution[key] = value;
    });
    // No tags on arrival but the visitor came from LinkedIn: name the source
    // and say it was inferred, so it is never mistaken for a tagged click.
    if (!attribution.utm_source && /(^|\.)(linkedin\.com|lnkd\.in)$/.test(referrerHost(attribution.referrer))) {
      attribution.utm_source = 'linkedin';
      attribution.utm_medium = 'inferred-from-referrer';
    }
    writeStored(attribution);
  }

  var fieldMap = {
    utm_source: 'access-utm-source',
    utm_medium: 'access-utm-medium',
    utm_campaign: 'access-utm-campaign',
    utm_term: 'access-utm-term',
    utm_content: 'access-utm-content',
    referrer: 'access-referrer',
    landing_page: 'access-landing-page',
  };

  Object.keys(fieldMap).forEach(function (key) {
    var el = document.getElementById(fieldMap[key]);
    if (el && attribution[key]) el.value = attribution[key];
  });

  // Carry the stored post tag to the signup page so the trial records which post sent
  // the visitor. Runs after the capture above, so a tag on this very URL counts.
  // Only well-formed values are forwarded; nothing is added when no tag is stored.
  var SIGNUP_URL = (document.currentScript && document.currentScript.dataset.signupUrl) || '';
  var CARRY_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];
  var TAG_RE = /^[a-z0-9_-]{1,64}$/;
  if (SIGNUP_URL) {
    var carry = [];
    CARRY_KEYS.forEach(function (key) {
      var v = String(attribution[key] || '').toLowerCase();
      if (TAG_RE.test(v)) carry.push([key, v]);
    });
    if (carry.length) {
      document.querySelectorAll('a[href]').forEach(function (a) {
        var href = a.getAttribute('href');
        if (href.indexOf(SIGNUP_URL) !== 0) return;
        var rest = href.slice(SIGNUP_URL.length);
        if (rest !== '' && !/^[?#]/.test(rest)) return;
        var hash = '';
        var h = rest.indexOf('#');
        if (h >= 0) { hash = rest.slice(h); rest = rest.slice(0, h); }
        var q = new URLSearchParams(rest.replace(/^\?/, ''));
        carry.forEach(function (kv) { if (!q.has(kv[0])) q.set(kv[0], kv[1]); });
        a.setAttribute('href', SIGNUP_URL + '?' + q.toString() + hash);
      });
    }
  }
})();
