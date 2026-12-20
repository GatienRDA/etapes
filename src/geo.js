// Geography: distances, travel-time estimates, device position.

/** great-circle distance in km */
export function km(a, b) {
  const t = Math.PI / 180, dl = (b.lat - a.lat) * t, dg = (b.lng - a.lng) * t;
  const x = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dg / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}

export function bearing(a, b) {
  const t = Math.PI / 180;
  const y = Math.sin((b.lng - a.lng) * t) * Math.cos(b.lat * t);
  const x = Math.cos(a.lat * t) * Math.sin(b.lat * t) - Math.sin(a.lat * t) * Math.cos(b.lat * t) * Math.cos((b.lng - a.lng) * t);
  return (Math.atan2(y, x) / t + 360) % 360;
}
const CARD = ['le nord', 'le nord-est', "l'est", 'le sud-est', 'le sud', 'le sud-ouest', "l'ouest", 'le nord-ouest'];
export const cardinal = b => CARD[Math.round(b / 45) % 8];

/** walking minutes when no routing answer: 4.8 km/h, streets 1.3x longer than a straight line */
export const walkEst = d => d * 1.3 / 4.8 * 60;
/** public transport, rough: 15 min to reach a stop and wait, then ~28 km/h */
export const transitEst = d => 15 + d * 2.1;

/**
 * Pick walking or public transport for one leg.
 * Walk when it takes 25 min or less, or when transport would save under 10 min:
 * on a visit, walking is part of the trip.
 */
export function chooseLeg(walkMin, d, mode) {
  const t = transitEst(d);
  if (mode === 'walk' || walkMin <= 25 || walkMin <= t + 10) return { min: Math.max(1, Math.round(walkMin)), m: 'walk' };
  return { min: Math.round(t), m: 'transit' };
}

export function watchPosition(onPos, onErr, high) {
  if (!('geolocation' in navigator)) { onErr({ code: 0, message: 'unsupported' }); return () => {}; }
  const id = navigator.geolocation.watchPosition(
    p => onPos({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, ts: p.timestamp }),
    onErr,
    { enableHighAccuracy: !!high, maximumAge: 10000, timeout: 30000 }
  );
  return () => navigator.geolocation.clearWatch(id);
}

export async function geoPermission() {
  try { return (await navigator.permissions.query({ name: 'geolocation' })).state; } catch { return 'prompt'; }
}

export const gmapsDir = (a, b, m) =>
  `https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lng}&destination=${b.lat},${b.lng}&travelmode=${m === 'transit' ? 'transit' : 'walking'}`;
