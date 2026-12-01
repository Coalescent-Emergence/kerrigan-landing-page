// YouTube facade (layouts/shortcodes/video.html): nothing loads from YouTube until the visitor
// clicks; then the button is swapped for a youtube-nocookie.com iframe (CSP frame-src).
// Included once per page, behind the shortcode's Page.Store guard.
document.addEventListener('click', function (event) {
  var btn = event.target.closest('.video-facade');
  if (!btn) return;
  var iframe = document.createElement('iframe');
  iframe.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(btn.dataset.youtubeId) + '?autoplay=1&rel=0&cc_load_policy=1';
  iframe.title = btn.dataset.title || 'Video';
  iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
  iframe.allowFullscreen = true;
  iframe.className = 'video-frame';
  btn.replaceWith(iframe);
  iframe.focus();
});
