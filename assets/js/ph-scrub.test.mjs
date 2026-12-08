// Run: node --test assets/js/ph-scrub.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { scrubUrl, scrubEvent } = createRequire(import.meta.url)('./ph-scrub.js');

test('scrubUrl drops q and town, keeps the other filters', () => {
  assert.equal(scrubUrl('https://latentworx.com/finder/?q=acadia&town=richmond&level=iop'),
    'https://latentworx.com/finder/?level=iop');
  assert.equal(scrubUrl('/finder/?town=norfolk'), '/finder/');
  assert.equal(scrubUrl('https://latentworx.com/finder/?level=iop'), 'https://latentworx.com/finder/?level=iop');
  assert.equal(scrubUrl(42), 42);
});

test('scrubEvent cleans properties, $set and $set_once', () => {
  const ev = {
    event: '$pageleave',
    properties: {
      $current_url: 'https://latentworx.com/finder/?q=brightview',
      $referrer: 'https://latentworx.com/finder/?town=roanoke&miles=10',
      $set_once: { $initial_current_url: 'https://latentworx.com/finder/?q=x' },
      page_path: '/finder/',
    },
    $set: { $current_url: 'https://latentworx.com/finder/?q=y' },
  };
  scrubEvent(ev);
  assert.equal(ev.properties.$current_url, 'https://latentworx.com/finder/');
  assert.equal(ev.properties.$referrer, 'https://latentworx.com/finder/?miles=10');
  assert.equal(ev.properties.$set_once.$initial_current_url, 'https://latentworx.com/finder/');
  assert.equal(ev.$set.$current_url, 'https://latentworx.com/finder/');
  assert.equal(ev.properties.page_path, '/finder/');
});
