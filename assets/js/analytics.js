// Event tracking and access-form wiring (Kerrigan tracker 274, P3: moved out of baseof.html so the
// site CSP needs no inline script). Sends to PostHog and, when present, gtag.
(function () {
  const fired = new Set();

  function once(key, fn) {
    if (fired.has(key)) return;
    fired.add(key);
    fn();
  }

  function trackEvent(name, props) {
    const eventProps = props || {};
    if (window.posthog && typeof window.posthog.capture === 'function') {
      window.posthog.capture(name, eventProps);
    }
    if (typeof window.gtag === 'function') {
      window.gtag('event', name, eventProps);
    }
  }

  function getUtmProps() {
    const params = new URLSearchParams(window.location.search);
    const keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
    const props = {};
    keys.forEach((key) => {
      const value = params.get(key);
      if (value) props[key] = value;
    });
    return props;
  }

  const baseProps = {
    page_path: window.location.pathname,
    referrer: document.referrer || '',
    ...getUtmProps(),
  };

  once('page_load', function () {
    trackEvent('lp_page_view', baseProps);
  });

  if (window.location.pathname.startsWith('/privacy')) {
    once('privacy_view', function () {
      trackEvent('privacy_view', baseProps);
    });
  }

  document.addEventListener('click', function (event) {
    const target = event.target.closest('[data-analytics-event]');
    if (!target) return;
    const name = target.getAttribute('data-analytics-event');
    const label = target.getAttribute('data-analytics-label') || '';
    trackEvent(name, { ...baseProps, label });
  });

  // cta_click_trial: one event for EVERY link to the signup page, labelled or not (nav, hero,
  // pricing, finder, and the plain links at the end of each article). Ids, a path and a domain
  // only. sendBeacon, because the browser leaves the page at once and a fetch can be dropped.
  // cta_click_subscribe above still fires for the labelled buttons.
  const SIGNUP_URL = (document.currentScript && document.currentScript.dataset.signupUrl) || '';
  const SL = window.LwxSignupLink;
  function trialClick(event) {
    if (!SIGNUP_URL || !SL) return;
    if (event.type === 'auxclick' && event.button !== 1) return;
    const a = event.target.closest('a[href]');
    if (!a) return;
    const href = a.getAttribute('data-signup-base') || a.getAttribute('href') || '';
    if (!SL.isSignupHref(href, SIGNUP_URL)) return;
    const all = Array.prototype.filter.call(document.querySelectorAll('a[href]'), function (el) {
      return SL.isSignupHref(el.getAttribute('data-signup-base') || el.getAttribute('href') || '', SIGNUP_URL);
    });
    let stored = {};
    try { stored = JSON.parse(sessionStorage.getItem('kerrigan_attribution') || '{}'); } catch (e) {}
    const props = {
      page_path: window.location.pathname,
      link_id: SL.linkId(a.getAttribute('data-analytics-label'), a.id, all.indexOf(a) + 1),
    };
    const plan = SL.planOf(href);
    if (plan) props.plan = plan;
    SL.carryPairs(stored, '').forEach(function (kv) { props[kv[0]] = kv[1]; });
    if (window.posthog && typeof window.posthog.capture === 'function') {
      window.posthog.capture('cta_click_trial', props, { transport: 'sendBeacon' });
    }
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'cta_click_trial', { ...props, transport_type: 'beacon' });
    }
  }
  document.addEventListener('click', trialClick);
  document.addEventListener('auxclick', trialClick);

  // The form is looked up once the document has parsed: wired while the
  // <head> was parsing it found nothing and neither listener was attached.
  // Loaded with defer, so this usually runs at once (readyState interactive).
  function wireAccessForm() {
    const accessForm = document.querySelector('#access form');
    if (!accessForm) return;
    let formStarted = false;
    accessForm.addEventListener('input', function () {
      if (formStarted) return;
      formStarted = true;
      trackEvent('access_form_start', baseProps);
    });

    accessForm.addEventListener('submit', function () {
      // person_profiles is identified_only, so without identify() no person
      // is ever created. Identifying by email merges the visitor's earlier
      // anonymous page views into the request (gtm/analytics-spec.md section 3).
      var emailEl = accessForm.querySelector('input[name="email"]');
      var nameEl = accessForm.querySelector('input[name="name"]');
      if (emailEl && emailEl.value && window.posthog && typeof window.posthog.identify === 'function') {
        var email = emailEl.value.trim().toLowerCase();
        posthog.identify(email, { email: email, name: nameEl ? nameEl.value : '' });
      }
      trackEvent('access_form_submit', { ...baseProps, label: 'access_request' });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireAccessForm);
  } else {
    wireAccessForm();
  }
})();
