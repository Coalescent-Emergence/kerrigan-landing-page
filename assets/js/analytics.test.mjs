// Run: node --test assets/js/analytics.test.mjs
// Loads analytics.js in a small fake browser, fills every access-form field, submits it, and
// checks what reaches PostHog and gtag: the lead is identified by email (owner 2026-12-08,
// Beck tracker 99 box 4) and no other form field, free text above all, is sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('./analytics.js', import.meta.url), 'utf8');
const INDEX = readFileSync(new URL('../../layouts/index.html', import.meta.url), 'utf8');
const EMAIL = ' Pat.Counselor@Example.org ';
const EMAIL_ID = 'pat.counselor@example.org';
const NAME = 'Pat Counselor';
const PRACTICE = 'Riverbend Recovery Practice';
const CONTEXT = 'Group notes for twelve clinicians, intake heavy';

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
  const inputs = {
    'input[name="email"]': { value: EMAIL },
    'input[name="name"]': { value: NAME },
    'input[name="practice"]': { value: PRACTICE },
    'textarea[name="context"]': { value: CONTEXT },
  };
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

// vm realm objects: compare plain copies.
const plain = (v) => JSON.parse(JSON.stringify(v));

test('submit identifies the lead once: email as distinct id, email and name as person properties', () => {
  const { form, sent } = load();
  form.fire('input');
  form.fire('submit');
  const ids = sent.filter((s) => s[0] === 'identify');
  assert.equal(ids.length, 1);
  assert.equal(ids[0][1], EMAIL_ID);
  assert.deepEqual(plain(ids[0][2]), { email: EMAIL_ID, name: NAME });
});

test('submit sends access_form_submit with page_path', () => {
  const { form, sent } = load();
  sent.length = 0;
  form.fire('submit');
  const submits = sent.filter((s) => s[0] === 'capture' && s[1] === 'access_form_submit');
  assert.equal(submits.length, 1);
  assert.equal(submits[0][2].page_path, '/');
});

test('no other form field reaches analytics: practice and context text stay on the page', () => {
  const { form, sent } = load();
  form.fire('input');
  form.fire('submit');
  const all = JSON.stringify(sent).toLowerCase();
  assert.ok(!all.includes(PRACTICE.toLowerCase()), 'practice text left the page');
  assert.ok(!all.includes(CONTEXT.toLowerCase()), 'context text left the page');
  assert.ok(!/"(practice|context)"/.test(all), 'a practice or context key left the page');
  // The email and name appear only in the identify call.
  const others = JSON.stringify(sent.filter((s) => s[0] !== 'identify')).toLowerCase();
  assert.ok(!others.includes(EMAIL_ID) && !others.includes(NAME.toLowerCase()), 'email or name sent outside identify');
});

test('the free-text access fields carry ph-no-capture, so PostHog autocapture never reads them', () => {
  for (const id of ['access-practice', 'access-context']) {
    const tag = INDEX.match(new RegExp(`<(?:input|textarea)[^>]*id="${id}"[^>]*>`));
    assert.ok(tag, `${id} not found in layouts/index.html`);
    assert.match(tag[0], /class="[^"]*\bph-no-capture\b/, `${id} lacks ph-no-capture`);
  }
});
