// Run: node --test assets/js/signup-link.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const SL = createRequire(import.meta.url)('./signup-link.js');
const SIGNUP = 'https://ui.latentworx.com/signup';
const PH = '019afc2e-4c1b-7d2e-9a10-0d3c5b7e8f12';

test('referringDomain: external host without www, else empty', () => {
  assert.equal(SL.referringDomain('https://www.google.com/', 'latentworx.com'), 'google.com');
  assert.equal(SL.referringDomain('https://duckduckgo.com/?q=x', 'latentworx.com'), 'duckduckgo.com');
  assert.equal(SL.referringDomain('', 'latentworx.com'), '');
  assert.equal(SL.referringDomain('https://latentworx.com/articles/', 'latentworx.com'), '');
  assert.equal(SL.referringDomain('not a url', 'latentworx.com'), '');
});

test('untagged visit still carries ph_id, landing_page and referring_domain', () => {
  const pairs = SL.carryPairs({ landing_page: '/articles/asam-dimensions-explained/', referring_domain: 'google.com' }, PH);
  assert.deepEqual(pairs, [
    ['ph_id', PH],
    ['landing_page', '/articles/asam-dimensions-explained/'],
    ['referring_domain', 'google.com'],
  ]);
});

test('tagged visit carries tags first, then the three new keys', () => {
  const pairs = SL.carryPairs({ utm_source: 'LinkedIn', utm_campaign: 'b71env', landing_page: '/', referring_domain: 'bing.com' }, PH);
  assert.deepEqual(pairs.map((p) => p[0]), ['utm_source', 'utm_campaign', 'ph_id', 'landing_page', 'referring_domain']);
  assert.equal(pairs[0][1], 'linkedin');
});

test('direct visit sends no referring_domain (empty, or "direct" left in an older session)', () => {
  for (const rd of ['', 'direct', 'DIRECT', undefined]) {
    const pairs = SL.carryPairs({ landing_page: '/', referring_domain: rd }, PH);
    assert.deepEqual(pairs, [['ph_id', PH], ['landing_page', '/']]);
  }
  const href = SL.buildHref(SIGNUP + '?plan=founder', SIGNUP, SL.carryPairs({ landing_page: '/', referring_domain: SL.referringDomain('', 'latentworx.com') }, PH));
  assert.equal(href.includes('referring_domain'), false);
  assert.equal(href, SIGNUP + '?plan=founder&ph_id=' + PH + '&landing_page=%2F');
});

test('malformed values are dropped, never escaped', () => {
  const pairs = SL.carryPairs({
    utm_source: 'a b', utm_medium: 'x'.repeat(65),
    landing_page: '/finder/?q=acadia', referring_domain: 'evil.com/<script>',
  }, 'jane@example.com');
  assert.deepEqual(pairs, []);
  assert.deepEqual(SL.carryPairs({ landing_page: 'articles/' }, ''), []);
  assert.deepEqual(SL.carryPairs({ landing_page: '/' + 'a'.repeat(128) }, ''), []);
});

test('isSignupHref matches the signup URL and its ? or # forms only', () => {
  assert.equal(SL.isSignupHref(SIGNUP, SIGNUP), true);
  assert.equal(SL.isSignupHref(SIGNUP + '?plan=solo', SIGNUP), true);
  assert.equal(SL.isSignupHref(SIGNUP + '#x', SIGNUP), true);
  assert.equal(SL.isSignupHref(SIGNUP + 'up', SIGNUP), false);
  assert.equal(SL.isSignupHref('/#access', SIGNUP), false);
  assert.equal(SL.isSignupHref(SIGNUP, ''), false);
});

test('buildHref keeps the link\'s own params and hash', () => {
  const pairs = [['utm_campaign', 'b71env'], ['ph_id', PH]];
  assert.equal(SL.buildHref(SIGNUP + '?plan=founder&utm_campaign=own#f', SIGNUP, pairs),
    SIGNUP + '?plan=founder&utm_campaign=own&ph_id=' + PH + '#f');
  assert.equal(SL.buildHref(SIGNUP, SIGNUP, []), SIGNUP);
  assert.equal(SL.buildHref('/#access', SIGNUP, pairs), '/#access');
});

test('linkId: label, else id, else unlabelled_<n>', () => {
  assert.equal(SL.linkId('nav_start_trial', 'nav-signup', 1), 'nav_start_trial');
  assert.equal(SL.linkId('', 'nav-signup', 1), 'nav-signup');
  assert.equal(SL.linkId(null, '', 3), 'unlabelled_3');
});

test('planOf reads a well-formed plan only', () => {
  assert.equal(SL.planOf(SIGNUP + '?plan=founder'), 'founder');
  assert.equal(SL.planOf(SIGNUP), '');
  assert.equal(SL.planOf(SIGNUP + '?plan=a%20b'), '');
});
