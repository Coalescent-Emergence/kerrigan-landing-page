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

  // Carry the session's first-touch data to the signup page so the trial records where its
  // visitor came from (tags, first page, referring domain) and which PostHog visitor it was.
  // Untagged visits carry landing_page, referring_domain and ph_id too. Helpers and the query
  // names are in signup-link.js (concatenated before this file). ph_id is read when the link is
  // used: PostHog loads deferred, after this script first runs, so links are rebuilt from their
  // original href once the document has parsed, and again on click.
  var SIGNUP_URL = (document.currentScript && document.currentScript.dataset.signupUrl) || '';
  var SL = window.LwxSignupLink;
  if (SIGNUP_URL && SL) {
    if (typeof attribution.referring_domain !== 'string') {
      attribution.referring_domain = SL.referringDomain(attribution.referrer, window.location.hostname);
      writeStored(attribution);
    }

    var phId = function () {
      try {
        if (window.posthog && typeof window.posthog.get_distinct_id === 'function') return window.posthog.get_distinct_id();
      } catch (e) {}
      return '';
    };

    var rewrite = function (a) {
      var base = a.getAttribute('data-signup-base');
      if (base === null) {
        base = a.getAttribute('href') || '';
        if (!SL.isSignupHref(base, SIGNUP_URL)) return;
        a.setAttribute('data-signup-base', base);
      }
      a.setAttribute('href', SL.buildHref(base, SIGNUP_URL, SL.carryPairs(attribution, phId())));
    };

    var rewriteAll = function () {
      document.querySelectorAll('a[href]').forEach(rewrite);
    };

    rewriteAll();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', rewriteAll);
    window.addEventListener('load', rewriteAll);
    // Capture phase, so the href is current before the browser follows it.
    ['click', 'auxclick', 'contextmenu'].forEach(function (type) {
      document.addEventListener(type, function (ev) {
        var a = ev.target && ev.target.closest && ev.target.closest('a[href]');
        if (a) rewrite(a);
      }, true);
    });
  }
})();
