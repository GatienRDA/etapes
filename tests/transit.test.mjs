import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parsePlan, lineLabel, modeName } from '../src/transit.js';

const J = JSON.parse(readFileSync(new URL('./fixtures/transitous-plan.json', import.meta.url)));

test('reads MOTIS itineraries: lines, colours, stops, walking', () => {
  const r = parsePlan(J);
  assert.equal(r.walk, 31);
  // the bus 15 (14:30 → 14:55) is beaten by options that leave later and arrive earlier
  assert.equal(r.its.length, 2);
  const [a, b] = r.its;
  assert.equal(a.min, 19); assert.equal(a.transfers, 0); assert.equal(a.walk, 7);
  const bus = a.legs.find(l => !l.street);
  assert.deepEqual([bus.name, bus.line, bus.color, bus.dir, bus.stops, bus.from, bus.to, bus.track], ['Bus', 'RV1', '#E32017', 'Tower Gateway', 4, 'Covent Garden', 'Tate Modern', 'K']);
  assert.equal(a.legs[0].to, 'Covent Garden');
  assert.equal(a.legs.at(-1).to, '', 'the end point has no name');
  assert.equal(a.tz, 'Europe/London');
  const [pic, cen] = b.legs.filter(l => !l.street);
  assert.equal(pic.line, 'Piccadilly'); assert.equal(pic.name, 'Métro'); assert.equal(pic.stops, 1);
  assert.equal(cen.line, 'Central', 'route long name when it is short');
  assert.equal(b.transfers, 1);
});

test('no transit answer, odd values', () => {
  assert.deepEqual(parsePlan({}), { walk: null, its: [] });
  const r = parsePlan({ itineraries: [{ duration: 600, startTime: '2026-12-20T10:00:00Z', endTime: '2026-12-20T10:10:00Z', legs: [{ mode: 'WALK', duration: 600 }] }] });
  assert.equal(r.its.length, 0, 'walking only is not a transit option');
  const x = parsePlan({ itineraries: [{ duration: 600, startTime: '2026-12-20T10:00:00Z', endTime: '2026-12-20T10:10:00Z', legs: [{ mode: 'TRAM', duration: 600, routeColor: 'javascript:x', routeShortName: 'T3' }] }] });
  assert.equal(x.its[0].legs[0].color, '', 'only hex colours');
});

test('line labels in French', () => {
  assert.equal(lineLabel({ name: 'Métro', line: 'Jubilee' }), 'Métro Jubilee');
  assert.equal(lineLabel({ name: 'Bus', line: '24' }), 'Bus 24');
  assert.equal(lineLabel({ name: 'Bus', line: 'Bus 24' }), 'Bus 24');
  assert.equal(lineLabel({ name: 'Tram', line: '' }), 'Tram');
  assert.equal(modeName('SUBURBAN'), 'Train de banlieue');
  assert.equal(modeName('NOPE'), 'Transport');
});
