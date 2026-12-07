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
