// Run: node --test assets/js/finder-params.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { normaliseParams, areaParams, nearParams } = createRequire(import.meta.url)('./finder-params.js');

test('normaliseParams: single setting=otp becomes level=otp', () => {
  assert.deepEqual(normaliseParams({ setting: 'otp' }), { level: 'otp' });
});

test('normaliseParams: single setting=intensive_outpatient becomes level=iop', () => {
  assert.deepEqual(normaliseParams({ setting: 'intensive_outpatient' }), { level: 'iop' });
});

test('normaliseParams: the rewritten level joins a level already chosen, once', () => {
  assert.deepEqual(normaliseParams({ setting: 'otp', level: 'php' }), { level: 'php,otp' });
  assert.deepEqual(normaliseParams({ setting: 'otp', level: 'otp' }), { level: 'otp' });
});

test('normaliseParams: a multi-valued setting is left as it is', () => {
  assert.deepEqual(normaliseParams({ setting: 'otp,residential' }), { setting: 'otp,residential' });
  assert.deepEqual(normaliseParams({ setting: 'outpatient,intensive_outpatient' }), { setting: 'outpatient,intensive_outpatient' });
});

test('normaliseParams: other single settings are left as they are', () => {
  for (const s of ['outpatient', 'residential', 'hospital_inpatient']) assert.deepEqual(normaliseParams({ setting: s }), { setting: s });
});

test('normaliseParams: an old area URL keeps the box only', () => {
  assert.deepEqual(normaliseParams({ bbox: '-77.6,37.4,-77.3,37.7', town: 'Richmond', miles: '10' }), { bbox: '-77.6,37.4,-77.3,37.7' });
  assert.deepEqual(normaliseParams({ bbox: '1,2,3,4', town: 'Richmond' }), { bbox: '1,2,3,4' });
  assert.deepEqual(normaliseParams({ bbox: '1,2,3,4', miles: '5' }), { bbox: '1,2,3,4' });
});

test('normaliseParams: town and miles without a box stay', () => {
  assert.deepEqual(normaliseParams({ town: 'Richmond', miles: '10' }), { town: 'Richmond', miles: '10' });
});

test('normaliseParams: housing-only drops setting, level and length', () => {
  assert.deepEqual(normaliseParams({ domain: 'recovery_housing', setting: 'residential', level: 'php' }), { domain: 'recovery_housing' });
  assert.deepEqual(normaliseParams({ domain: 'recovery_housing', level: 'residential', length: 'short_term', q: 'oxford' }), { domain: 'recovery_housing', q: 'oxford' });
  assert.deepEqual(normaliseParams({ domain: 'recovery_housing', setting: 'otp' }), { domain: 'recovery_housing' });
});

test('normaliseParams: mixed domains keep setting and level', () => {
  assert.deepEqual(normaliseParams({ domain: 'addiction', setting: 'residential', level: 'php' }), { domain: 'addiction', setting: 'residential', level: 'php' });
});

test('normaliseParams: length stays only under residential or hospital inpatient', () => {
  assert.deepEqual(normaliseParams({ level: 'residential', length: 'short_term' }), { level: 'residential', length: 'short_term' });
  assert.deepEqual(normaliseParams({ level: 'hospital_inpatient', length: 'long_term' }), { level: 'hospital_inpatient', length: 'long_term' });
  assert.deepEqual(normaliseParams({ setting: 'residential', length: 'short_term' }), { setting: 'residential', length: 'short_term' });
  assert.deepEqual(normaliseParams({ setting: 'outpatient', length: 'short_term' }), { setting: 'outpatient' });
  assert.deepEqual(normaliseParams({ length: 'short_term' }), {});
});

test('normaliseParams: never changes its input', () => {
  const p = { setting: 'otp', bbox: '1,2,3,4', town: 'X', miles: '5' };
  const before = { ...p };
  normaliseParams(p);
  assert.deepEqual(p, before);
});

test('areaParams: drops town and miles, sets bbox to 5 places', () => {
  assert.deepEqual(areaParams({ q: 'a', town: 'Richmond', miles: '10', level: 'php' }, [-77.123456, 37.5, -77, 37.654321]),
    { q: 'a', level: 'php', bbox: '-77.12346,37.50000,-77.00000,37.65432' });
});

test('areaParams: a box never travels with a centre', () => {
  const out = areaParams({ near: '37.5,-77.4', radius_mi: '10', bbox: 'old' }, [1, 2, 3, 4]);
  assert.deepEqual(out, { bbox: '1.00000,2.00000,3.00000,4.00000' });
});

test('areaParams: never changes its input', () => {
  const p = { town: 'Richmond', miles: '10' };
  areaParams(p, [1, 2, 3, 4]);
  assert.deepEqual(p, { town: 'Richmond', miles: '10' });
});

test('nearParams: sets near and radius_mi, drops bbox, town and miles', () => {
  assert.deepEqual(nearParams({ q: 'a', town: 'Richmond', miles: '10', bbox: '1,2,3,4', level: 'iop' }, { lat: 37.541234567, lng: -77.436789 }, 10),
    { q: 'a', level: 'iop', near: '37.54123,-77.43679', radius_mi: '10' });
});

test('nearParams: radius is the number of miles as sent', () => {
  assert.equal(nearParams({}, { lat: 0, lng: 0 }, '25').radius_mi, '25');
  assert.equal(nearParams({}, { lat: 0, lng: 0 }, 2.5).radius_mi, '2.5');
});

test('nearParams: never changes its input', () => {
  const p = { town: 'Richmond', miles: '10', bbox: 'b' };
  nearParams(p, { lat: 1, lng: 2 }, 10);
  assert.deepEqual(p, { town: 'Richmond', miles: '10', bbox: 'b' });
});
