// Run: node --test assets/js/analytics.test.mjs
// Loads analytics.js in a small fake browser, fills the access form with a name and an email,
// submits it, and checks that nothing sent to PostHog or gtag carries either value.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('./analytics.js', import.meta.url), 'utf8');
const EMAIL = 'Pat.Counselor@Example.org';
const NAME = 'Pat Counselor';

function fakeTarget() {
  const handlers = {};
  return {
    addEventListener(type, fn) { (handlers[type] ||= []).push(fn); },
    fire(type, ev) { (handlers[type] || []).forEach((fn) => fn(ev || { type })); },
  };
}

function load() {
  const sent = [];
  const form = fakeTarget();
  const inputs = { 'input[name="email"]': { value: EMAIL }, 'input[name="name"]': { value: NAME } };
  form.querySelector = (sel) => inputs[sel] || null;
  const doc = fakeTarget();
  Object.assign(doc, {
    readyState: 'complete',
    referrer: '',
    currentScript: { dataset: {} },
    querySelector: (sel) => (sel === '#access form' ? form : null),
    querySelectorAll: () => [],
  });
  const posthog = {
    capture: (name, props) => sent.push(['capture', name, props]),
    identify: (...args) => sent.push(['identify', ...args]),
    register: (props) => sent.push(['register', props]),
  };
  const window = { location: { pathname: '/', search: '' }, posthog };
  window.gtag = (...args) => sent.push(['gtag', ...args]);
  vm.runInNewContext(SRC, { window, document: doc, posthog, URLSearchParams, sessionStorage: { getItem: () => null } });
  return { form, sent };
}

test('submitting the access form sends access_form_submit with page_path only', () => {
  const { form, sent } = load();
  sent.length = 0;
  form.fire('input');
  form.fire('submit');
  const submits = sent.filter((s) => s[0] === 'capture' && s[1] === 'access_form_submit');
  assert.equal(submits.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(submits[0][2])), { page_path: '/' }); // vm realm: compare a plain copy
});

test('submitting the access form sends no email or name and never identifies', () => {
  const { form, sent } = load();
  form.fire('input');
  form.fire('submit');
  assert.equal(sent.filter((s) => s[0] === 'identify').length, 0);
  const all = JSON.stringify(sent).toLowerCase();
  assert.ok(!all.includes(EMAIL.toLowerCase()), 'email left the page');
  assert.ok(!all.includes(NAME.toLowerCase()), 'name left the page');
  assert.ok(!all.includes('"email"') && !all.includes('"name"'), 'an email or name key left the page');
});
