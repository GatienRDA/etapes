import test from 'node:test';
import assert from 'node:assert/strict';
import { parseOverpass, feeOf, overpassQuery, fetchCats } from '../src/osm.js';
import { readable, contrast, accentFor } from '../src/theme.js';

test('free or paid: OSM tag first, then the kind of place', () => {
  assert.deepEqual(feeOf({ fee: 'no' }, 'museum').fee, 'free');
  assert.equal(feeOf({ fee: 'no' }, 'museum').src, 'osm');
  assert.equal(feeOf({ fee: 'yes' }, 'park').fee, 'paid');
  assert.equal(feeOf({ fee: '£15' }, 'castle').fee, 'paid');
  assert.equal(feeOf({ fee: 'donation' }, 'church').fee, 'free');
  assert.deepEqual(feeOf({}, 'park'), { fee: 'free', src: 'type', note: '' });
  assert.equal(feeOf({}, 'museum').fee, null);
  assert.equal(feeOf({}, 'zoo').fee, 'paid');
});

test('parses Overpass elements, drops duplicates and unknown kinds', () => {
  const j = { elements: [
    { type: 'node', id: 1, lat: 51.5194, lon: -0.127, tags: { tourism: 'museum', name: 'British Museum', fee: 'no', wikidata: 'Q6373', opening_hours: 'Mo-Su 10:00-17:00' } },
    { type: 'way', id: 2, center: { lat: 51.5195, lon: -0.1269 }, tags: { tourism: 'museum', name: 'British Museum', building: 'yes' } },
    { type: 'node', id: 3, lat: 51.5, lon: -0.12, tags: { shop: 'bakery', name: 'Pain' } },
    { type: 'way', id: 4, center: { lat: 51.507, lon: -0.165 }, tags: { leisure: 'park', name: 'Hyde Park', 'name:fr': 'Hyde Park' } }
  ] };
  const l = parseOverpass(j, { lat: 51.51, lng: -0.13 });
  assert.equal(l.length, 2);
  const bm = l.find(p => p.name === 'British Museum');
  assert.equal(bm.id, 'n1'); assert.equal(bm.fee, 'free'); assert.equal(bm.cat, 'musees'); assert.equal(bm.wd, 'Q6373');
  assert.equal(l.find(p => p.kind === 'park').fee, 'free');
});

test('query narrows to notable places beyond 1.5 km', () => {
  assert.ok(!/\["leisure"[^\n]*\["wikidata"\]/.test(overpassQuery(51.5, -0.12, 1000)));
  assert.ok(/\["leisure"[^\n]*\["wikidata"\]/.test(overpassQuery(51.5, -0.12, 5000)));
  const far = overpassQuery(51.5, -0.12, 20000);
  assert.ok(/timeout:50/.test(far));
  assert.ok(!/place_of_worship|memorial|artwork/.test(far), 'beyond 5 km minor places are left out');
  assert.ok(/"attraction"\]\["name"\]\["wikipedia"\]/.test(far));
});

test('several categories: only those are asked for, and only beyond 5 km', () => {
  const q = overpassQuery(51.5, -0.12, 20000, ['parcs', 'marches']);
  assert.ok(/leisure/.test(q) && /marketplace/.test(q));
  assert.ok(!/museum|attraction|theatre|viewpoint/.test(q));
  assert.equal(q.split('\n').length, 4);
  assert.deepEqual(fetchCats(2000, ['parcs']), [], 'small radius: everything, filtered on the phone');
  assert.deepEqual(fetchCats(10000, ['parcs', 'marches']), ['marches', 'parcs']);
  assert.deepEqual(fetchCats(10000, []), []);
});

test('location accents stay readable on light and dark backgrounds', () => {
  for (const cc of ['gb', 'fr', 'be', 'nl', 'ar', 'xx']) {
    assert.ok(contrast(readable(accentFor(cc), '#ffffff'), '#ffffff') >= 4.5, cc + ' light');
    assert.ok(contrast(readable(accentFor(cc), '#121212'), '#121212') >= 4.5, cc + ' dark');
  }
});
