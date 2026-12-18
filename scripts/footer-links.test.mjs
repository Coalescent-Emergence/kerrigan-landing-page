// Run: node --test scripts/footer-links.test.mjs   (or: make footer-check)
// No template links to https://github.com/LatentWorx: that GitHub account does not exist (404),
// and the home-page footer showed it to every visitor (GTM-15,
// https://itsaplan.sf.jhax.dev/gtm/issue/GTM-15). Reads the templates only; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const LAYOUTS = join(dirname(fileURLToPath(import.meta.url)), '..', 'layouts');
const DEAD = /https?:\/\/(www\.)?github\.com\/LatentWorx(?=["'\/?#\s])/i;

function htmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return htmlFiles(p);
    return e.name.endsWith('.html') ? [p] : [];
  });
}

test('templates carry no link to the missing github.com/LatentWorx account', () => {
  const files = htmlFiles(LAYOUTS);
  assert.ok(files.length > 0, `no templates found under ${LAYOUTS}`);
  const hits = files.flatMap((f) =>
    readFileSync(f, 'utf8').split('\n')
      .map((line, i) => (DEAD.test(line) ? `${f}:${i + 1}: ${line.trim()}` : null))
      .filter(Boolean));
  assert.deepEqual(hits, []);
});
