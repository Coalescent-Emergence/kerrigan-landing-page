// GA4 config (Kerrigan tracker 274, P3), the former inline gtag block; the id comes from this
// tag's data-ga4-id. Not built today: layouts/partials/csp.html fails the build while
// ga4MeasurementId is set, until GA4's hosts are added to the CSP.
(function () {
  var tag = document.currentScript;
  var id = tag && tag.dataset.ga4Id;
  if (!id) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', id);
})();
