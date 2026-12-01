// Product carousel (layouts/shortcodes/productcarousel.html). Included once per page (deferred,
// behind the shortcode's Page.Store guard) and wires every [data-carousel] root on the page.
(function () {
  function wire(root) {
    var slides = Array.prototype.slice.call(root.querySelectorAll('[data-slide]'));
    var dots = Array.prototype.slice.call(root.querySelectorAll('[data-dot]'));
    var prev = root.querySelector('[data-prev]');
    var next = root.querySelector('[data-next]');
    if (!slides.length) return;
    var index = 0;
    function render(nextIndex) {
      index = (nextIndex + slides.length) % slides.length;
      slides.forEach(function (slide, i) { slide.classList.toggle('is-active', i === index); });
      dots.forEach(function (dot, i) { dot.classList.toggle('is-active', i === index); });
    }
    if (prev) prev.addEventListener('click', function () { render(index - 1); });
    if (next) next.addEventListener('click', function () { render(index + 1); });
    dots.forEach(function (dot, i) { dot.addEventListener('click', function () { render(i); }); });
  }
  document.querySelectorAll('[data-carousel]').forEach(wire);
})();
