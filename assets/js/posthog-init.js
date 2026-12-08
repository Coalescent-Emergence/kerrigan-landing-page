// PostHog init (Kerrigan tracker 274, P3). Loaded from its own file so the site CSP needs no
// inline script; the key and host come from this tag's data-posthog-key / data-posthog-host.
// Runs after vendor/posthog-<version>.no-external.js (self-hosted, SRI) and is concatenated
// after internal-traffic.js, so LwxInternalTraffic is defined here.
(function () {
  var tag = document.currentScript;
  var key = tag && tag.dataset.posthogKey;
  var host = tag && tag.dataset.posthogHost;
  var ph = window.posthog;
  if (!key || !host || !ph || typeof ph.init !== 'function') return;
  var lwxInternal = false;
  try { lwxInternal = LwxInternalTraffic.isInternal(location.search, localStorage, navigator.webdriver); } catch (e) { lwxInternal = navigator.webdriver === true; }
  ph.init(key, {
    api_host: host,
    person_profiles: 'identified_only',
    capture_pageview: true,
    capture_pageleave: true,
    // Never pull more script from PostHog's CDN: the CSP allows only this site's own files.
    // https://posthog.com/docs/libraries/js/security
    disable_external_dependency_loading: true,
    // Runs on every event, including the first pageview, so the property is never missing.
    // Also strips typed finder text (q, town) from every URL property: see ph-scrub.js.
    before_send: function (ev) { if (lwxInternal && ev && ev.properties) ev.properties.is_internal = true; try { LwxPhScrub.scrubEvent(ev); } catch (e) {} return ev; },
  });
  if (lwxInternal) ph.register({ is_internal: true });
})();
