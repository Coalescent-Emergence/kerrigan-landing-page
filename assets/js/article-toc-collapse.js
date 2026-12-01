/* Article ToC (tracker 27): below 1180px the "On this page" list starts collapsed. Loaded
   synchronously right after the ToC markup so the list never paints open first; article-toc.js
   (deferred) does the rest. Its own file, not inline, so the site CSP holds (tracker 274, P3). */
(function () {
  var d = document.getElementById('toc-details');
  if (d && window.matchMedia('(max-width:1179px)').matches) d.open = false;
})();
