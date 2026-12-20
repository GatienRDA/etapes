// Walking times and paths from OSRM (foot profile, FOSSGIS public server),
// with a straight-line estimate whenever the service cannot be reached.
import { fetchJSON } from './util.js';
import { km, walkEst } from './geo.js';

// The profile name in the path is ignored by osrm-routed: this server only routes on foot.
export const OSRM = 'https://routing.openstreetmap.de/routed-foot';
const coords = pts => pts.map(p => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
const pairKey = (a, b) => `${a.lat.toFixed(5)},${a.lng.toFixed(5)}>${b.lat.toFixed(5)},${b.lng.toFixed(5)}`;

/** known walking minutes between two points, from earlier answers */
const known = new Map();
export const walkKnown = (a, b) => known.get(pairKey(a, b));
export const walkMin = (a, b) => known.get(pairKey(a, b)) ?? walkEst(km(a, b));

/**
 * Walking-minute matrix between points. Returns {m, exact}: exact=false means estimates.
 */
export async function walkMatrix(pts) {
  const n = pts.length;
  const est = () => pts.map(a => pts.map(b => (a === b ? 0 : walkMin(a, b))));
  if (n < 2) return { m: est(), exact: true };
  let all = true;
  for (let i = 0; i < n && all; i++) for (let j = 0; j < n; j++) if (i !== j && !known.has(pairKey(pts[i], pts[j]))) { all = false; break; }
  if (all) return { m: est(), exact: true };
  try {
    const j = await fetchJSON(`${OSRM}/table/v1/driving/${coords(pts)}?annotations=duration`, {}, 20000);
    if (j.code !== 'Ok' || !Array.isArray(j.durations)) throw new Error(j.code);
    j.durations.forEach((row, i) => row.forEach((s, k) => {
      if (i !== k && s != null) known.set(pairKey(pts[i], pts[k]), s / 60);
    }));
    return { m: est(), exact: true };
  } catch {
    return { m: est(), exact: false };
  }
}

/** walking path through points in order: {legs:[{min, km}], line:[[lat,lng],...]} or null */
export async function walkRoute(pts) {
  if (pts.length < 2) return null;
  try {
    const j = await fetchJSON(`${OSRM}/route/v1/driving/${coords(pts)}?overview=full&geometries=geojson&steps=false`, {}, 20000);
    const r = j.routes?.[0];
    if (j.code !== 'Ok' || !r) throw new Error(j.code);
    r.legs.forEach((l, i) => known.set(pairKey(pts[i], pts[i + 1]), l.duration / 60));
    return { legs: r.legs.map(l => ({ min: l.duration / 60, km: l.distance / 1000 })), line: r.geometry.coordinates.map(([x, y]) => [y, x]) };
  } catch {
    return null;
  }
}
