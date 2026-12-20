import test from 'node:test';
import assert from 'node:assert/strict';
import OH from '../vendor/opening_hours.mjs';
import { setHoursLib, dayIntervals, statusAt, ivText, weekText } from '../src/hours.js';
setHoursLib(OH);
const LDN = { cc: 'gb', state: 'England', lat: 51.5, lng: -0.12 };

test('reads OpenStreetMap opening hours for a given day', () => {
  const v = 'Mo-Fr 09:30-16:30; Sa 09:00-15:00; Su off; PH off';
  assert.deepEqual(dayIntervals(v, '2026-12-21', LDN), [[570, 990]]); // Monday
  assert.deepEqual(dayIntervals(v, '2026-12-20', LDN), []);           // Sunday
  assert.deepEqual(dayIntervals(v, '2026-12-25', LDN), []);           // Christmas Day, public holiday
  assert.deepEqual(dayIntervals('24/7', '2026-12-20', LDN), [[0, 1440]]);
  assert.deepEqual(dayIntervals('Mo-Sa 10:00-12:00,14:00-18:00', '2026-12-22', LDN), [[600, 720], [840, 1080]]);
  assert.equal(dayIntervals('', '2026-12-20', LDN), null);
  assert.equal(dayIntervals('not hours at all ###', '2026-12-20', LDN), null);
});

test('status and texts', () => {
  assert.equal(statusAt([[600, 1080]], 700).t, 'Ouvert jusqu’à 18:00');
  assert.equal(statusAt([[600, 1080]], 500).t, 'Ouvre à 10:00');
  assert.equal(statusAt([], 500).k, 'closed');
  assert.equal(ivText([[0, 1440]]), 'Ouvert 24 h/24');
  const w = weekText('Mo-Fr 10:00-17:00; Sa 10:00-16:00; Su off', '2026-12-21', LDN);
  assert.equal(w, 'lun.–ven. 10:00–17:00 · sam. 10:00–16:00 · dim. fermé');
});
