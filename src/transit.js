// Public transport itineraries from Transitous (https://transitous.org), a free, open,
// community-run service that runs the MOTIS 2 router on public timetables worldwide.
// Usage policy: open-source, non-commercial apps, few requests (one per user action here),
// attribution link to https://transitous.org/sources/ shown next to the results.
import { fetchJSON } from './util.js';

export const TRANSITOUS = 'https://api.transitous.org/api';
export const SOURCES = 'https://transitous.org/sources/';

/** French names of MOTIS modes */
const MODE = {
  WALK: 'À pied', BIKE: 'Vélo', RENTAL: 'Vélo en libre-service', CAR: 'Voiture',
  BUS: 'Bus', COACH: 'Car', TRAM: 'Tram', SUBWAY: 'Métro', METRO: 'Métro', FERRY: 'Bateau', AIRPLANE: 'Avion',
  RAIL: 'Train', HIGHSPEED_RAIL: 'Train à grande vitesse', LONG_DISTANCE: 'Train grandes lignes', NIGHT_RAIL: 'Train de nuit',
  REGIONAL_RAIL: 'Train régional', REGIONAL_FAST_RAIL: 'Train régional', SUBURBAN: 'Train de banlieue',
  FUNICULAR: 'Funiculaire', AERIAL_LIFT: 'Téléphérique', AREAL_LIFT: 'Téléphérique', CABLE_CAR: 'Téléphérique',
  ODM: 'Transport à la demande', FLEX: 'Transport à la demande', RIDE_SHARING: 'Covoiturage', OTHER: 'Transport'
};
const STREET = new Set(['WALK', 'BIKE', 'RENTAL', 'CAR', 'CAR_PARKING', 'CAR_DROPOFF']);
export const modeName = m => MODE[m] || 'Transport';

const hex = c => (/^[0-9a-f]{6}$/i.test(String(c || '').replace('#', '')) ? '#' + String(c).replace('#', '').toUpperCase() : '');
const min = s => Math.max(1, Math.round((+s || 0) / 60));
const place = p => (p && p.name && !/^(START|END)$/.test(p.name) ? p.name : '');

function leg(l, i, all) {
  const street = STREET.has(l.mode);
  return {
    mode: l.mode, street, name: modeName(l.mode), min: min(l.duration),
    m: street ? Math.round(l.distance || 0) : 0,
    line: street ? '' : String(l.routeShortName || l.displayName || l.tripShortName || (String(l.routeLongName || '').length <= 24 ? l.routeLongName : '') || '').trim(),
    color: hex(l.routeColor), text: hex(l.routeTextColor),
    dir: street ? '' : String(l.headsign || place(l.tripTo) || '').trim(),
    from: place(l.from), to: i === all.length - 1 ? '' : place(l.to),
    dep: Date.parse(l.startTime), arr: Date.parse(l.endTime),
    stops: !street && Array.isArray(l.intermediateStops) ? l.intermediateStops.length + 1 : null,
    track: l.from?.track || '', tz: l.from?.tz || ''
  };
}

/** MOTIS answer -> { walk: minutes of the direct walk or null, its: up to 3 itineraries } */
export function parsePlan(j) {
  const its = (j?.itineraries || []).map(it => {
    const legs = (it.legs || []).map(leg).filter(l => !(l.street && l.mode === 'WALK' && l.min <= 1 && l.m < 60));
    return {
      dep: Date.parse(it.startTime), arr: Date.parse(it.endTime), min: min(it.duration),
      transfers: it.transfers ?? Math.max(0, legs.filter(l => !l.street).length - 1),
      walk: legs.filter(l => l.mode === 'WALK').reduce((s, l) => s + l.min, 0),
      legs, tz: legs.find(l => l.tz)?.tz || j?.from?.tz || ''
    };
  }).filter(it => it.legs.some(l => !l.street) && it.arr > it.dep);
  // keep the useful ones: soonest arrival first, drop an option that leaves earlier and arrives later
  its.sort((a, b) => a.arr - b.arr || b.dep - a.dep);
  const keep = [], seen = new Set();
  for (const it of its) {
    const sig = it.legs.filter(l => !l.street).map(l => l.mode + l.line).join('>');
    if (keep.some(k => k.dep >= it.dep && k.arr <= it.arr)) continue;
    if (seen.has(sig + Math.round(it.dep / 6e4))) continue;
    seen.add(sig + Math.round(it.dep / 6e4)); keep.push(it);
    if (keep.length === 3) break;
  }
  const direct = (j?.direct || []).find(d => (d.legs || []).every(l => l.mode === 'WALK'));
  return { walk: direct ? min(direct.duration) : null, its: keep };
}

/** "Métro Jubilee" / "Bus 24" / "Train de banlieue Elizabeth" */
export const lineLabel = l => {
  if (!l.line) return l.name;
  if (/^(bus|tram|métro|metro|train|ligne|line|u|s|rer)\b/i.test(l.line)) return l.line;
  return `${l.name} ${l.line}`;
};

let ver = 'v5';
const cache = new Map();
const r4 = x => (+x).toFixed(4);

/**
 * Itineraries by public transport from a to b, leaving at `when` (Date, default now).
 * Cached 10 minutes per pair (origin rounded to about 100 m) and departure quarter hour.
 */
export async function plan(a, b, when = new Date()) {
  const t = Math.floor(when.getTime() / 9e5);
  const key = `${(+a.lat).toFixed(3)},${(+a.lng).toFixed(3)}>${r4(b.lat)},${r4(b.lng)}@${t}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 6e5) return hit.v;
  const q = new URLSearchParams({
    fromPlace: `${r4(a.lat)},${r4(a.lng)}`, toPlace: `${r4(b.lat)},${r4(b.lng)}`,
    time: when.toISOString(), numItineraries: '3', detailedLegs: 'false', language: 'fr'
  });
  const get = v => fetchJSON(`${TRANSITOUS}/${v}/plan?${q}`, {}, 20000);
  let j;
  try { j = await get(ver); }
  catch (e) {
    // an older deployment may not know this API version
    if (ver !== 'v1' && /HTTP (404|400)/.test(e.message)) { ver = 'v1'; j = await get(ver); } else throw e;
  }
  const v = parsePlan(j);
  cache.set(key, { at: Date.now(), v });
  if (cache.size > 80) cache.delete(cache.keys().next().value);
  return v;
}
