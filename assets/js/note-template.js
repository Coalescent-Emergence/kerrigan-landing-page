// Copy buttons for the blank note templates (tracker Beck 75; layouts/shortcodes/note-template.html).
// A file, not inline script, so the site CSP stays 'self' only. Copies the <pre> text the button
// names; the click event itself is tracked by analytics.js from the data-analytics-* attributes.
(function () {
  function fallbackCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(area);
    return ok ? Promise.resolve() : Promise.reject(new Error('copy failed'));
  }

  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return fallbackCopy(text); });
    }
    return fallbackCopy(text);
  }

  // The signup link written in the page text is a plain Markdown link; tag it like the layout CTAs so
  // its clicks are tracked too (label note_example_<kind>_body, kind from the template button).
  var first = document.querySelector('.note-template-copy');
  var kind = first ? first.getAttribute('data-analytics-label') : 'hub';
  document.querySelectorAll('.article-content a[href^="https://ui.latentworx.com/signup"]').forEach(function (a) {
    if (a.hasAttribute('data-analytics-event')) return;
    a.setAttribute('data-analytics-event', 'cta_click_subscribe');
    a.setAttribute('data-analytics-label', 'note_example_' + kind + '_body');
  });

  document.querySelectorAll('.note-template-copy').forEach(function (btn) {
    var pre = document.getElementById(btn.getAttribute('data-copy-target'));
    if (!pre) return;
    var box = btn.closest('.note-template');
    var status = box ? box.querySelector('.note-template-status') : null;
    var label = btn.textContent;
    var timer = 0;
    btn.hidden = false;
    btn.addEventListener('click', function () {
      copy(pre.textContent).then(function () {
        if (status) status.textContent = 'Copied. Paste it into your notes.';
        // The button says "Copied" for 2 s; the status line keeps its message for screen readers.
        btn.textContent = 'Copied';
        clearTimeout(timer);
        timer = setTimeout(function () { btn.textContent = label; }, 2000);
      }, function () {
        if (status) status.textContent = 'Copy did not work. Select the text and copy it.';
      });
    });
  });
})();
