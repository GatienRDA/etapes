// Opening hours from OpenStreetMap's `opening_hours` tag, evaluated with opening_hours.js
// (https://github.com/opening-hours/opening_hours.js), loaded on demand because it is large.
import { dOf, fm, DAYS } from './util.js';

let OH = null, loading = null;
export function loadHours(src = '../vendor/opening_hours.mjs') {
  if (OH) return Promise.resolve(OH);
  if (!loading) loading = import(src).then(m => (OH = m.default)).catch(() => (loading = null));
  return loading;
}
export const hoursReady = () => !!OH;
/** for tests / Node */
export function setHoursLib(lib) { OH = lib; }

const cache = new Map();
function parse(value, where) {
  const key = value + '|' + (where?.cc || '') + '|' + (where?.state || '');
  if (cache.has(key)) return cache.get(key);
  let o = null;
  const nom = where && where.cc ? { lat: where.lat, lon: where.lng, address: { country_code: where.cc, state: where.state || '' } } : null;
  try { o = new OH(value, nom); } catch {
    try { o = new OH(value, null); } catch { o = null; }
  }
  cache.set(key, o);
  return o;
}

/**
 * Open intervals of a place on a given day, in minutes since that day's midnight.
 * null  = unknown (no tag, unreadable tag, or library not loaded yet)
 * []    = closed all day
 */
export function dayIntervals(ohValue, dateStr, where) {
  if (!ohValue || !OH) return null;
  const o = parse(ohValue, where);
  if (!o) return null;
  const d0 = dOf(dateStr), d1 = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + 1);
  let iv;
  try { iv = o.getOpenIntervals(d0, d1); } catch { return null; }
  return iv.map(([a, b]) => [Math.round((a - d0) / 60000), Math.round((b - d0) / 60000)])
    .filter(([a, b]) => b > a);
}

export function ivText(iv) {
  if (iv === null) return 'Horaires inconnus';
  if (!iv.length) return 'Fermé';
  if (iv.length === 1 && iv[0][0] <= 0 && iv[0][1] >= 1440) return 'Ouvert 24 h/24';
  return iv.map(([a, b]) => fm(a) + '–' + fm(b)).join(', ');
}

/** status at a given minute of the day */
export function statusAt(iv, m) {
  if (iv === null) return { k: 'unknown', t: 'Horaires inconnus' };
  if (!iv.length) return { k: 'closed', t: "Fermé aujourd'hui" };
  const cur = iv.find(([a, b]) => m >= a && m < b);
  if (cur) return { k: 'open', t: cur[1] >= 1440 ? 'Ouvert' : 'Ouvert jusqu’à ' + fm(cur[1]) };
  const next = iv.find(([a]) => a > m);
  return next ? { k: 'later', t: 'Ouvre à ' + fm(next[0]) } : { k: 'closed', t: 'Fermé pour aujourd’hui' };
}

/** "lun.–ven. 10:00–17:00 · sam. 10:00–16:00 · dim. fermé" for the 7 days from dateStr */
export function weekText(ohValue, dateStr, where) {
  if (!ohValue || !OH) return '';
  const d0 = dOf(dateStr), rows = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + i);
    const ds = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const iv = dayIntervals(ohValue, ds, where);
    rows.push({ wd: d.getDay(), t: iv === null ? '?' : ivText(iv).replace('Fermé', 'fermé') });
  }
  rows.sort((a, b) => ((a.wd + 6) % 7) - ((b.wd + 6) % 7)); // Monday first
  const ab = w => DAYS[w].slice(0, 3) + '.';
  const out = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.t === r.t && (last.to + 1) % 7 === r.wd) last.to = r.wd; else out.push({ from: r.wd, to: r.wd, t: r.t });
  }
  return out.map(g => (g.from === g.to ? ab(g.from) : ab(g.from) + '–' + ab(g.to)) + ' ' + g.t).join(' · ');
}
