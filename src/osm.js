// OpenStreetMap data: places around a point (Overpass API), place names (Nominatim),
// short descriptions (Wikidata).
import { fetchJSON, safeUrl } from './util.js';
import { km } from './geo.js';

export const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];
export const NOMINATIM = 'https://nominatim.openstreetmap.org';
export const WIKIDATA = 'https://www.wikidata.org/w/api.php';

/** kinds of places: filter category, French label, usual visit length, usual price when OSM says nothing */
export const KINDS = {
  museum: { cat: 'musees', label: 'Musée', dur: 90, fee: null, w: 3 },
  gallery: { cat: 'musees', label: 'Galerie', dur: 60, fee: null, w: 2 },
  arts_centre: { cat: 'musees', label: "Centre d'art", dur: 60, fee: null, w: 1.5 },
  attraction: { cat: 'monuments', label: 'Attraction', dur: 45, fee: null, w: 3 },
  viewpoint: { cat: 'vues', label: 'Point de vue', dur: 20, fee: 'free', w: 2 },
  zoo: { cat: 'loisirs', label: 'Zoo', dur: 180, fee: 'paid', w: 2.5 },
  aquarium: { cat: 'loisirs', label: 'Aquarium', dur: 90, fee: 'paid', w: 2.5 },
  theme_park: { cat: 'loisirs', label: "Parc d'attractions", dur: 240, fee: 'paid', w: 2.5 },
  planetarium: { cat: 'loisirs', label: 'Planétarium', dur: 60, fee: 'paid', w: 2 },
  artwork: { cat: 'monuments', label: "Œuvre d'art", dur: 10, fee: 'free', w: 0.5 },
  monument: { cat: 'monuments', label: 'Monument', dur: 15, fee: 'free', w: 2 },
  memorial: { cat: 'monuments', label: 'Mémorial', dur: 10, fee: 'free', w: 1 },
  castle: { cat: 'monuments', label: 'Château', dur: 90, fee: null, w: 3 },
  palace: { cat: 'monuments', label: 'Palais', dur: 90, fee: null, w: 3 },
  fort: { cat: 'monuments', label: 'Fort', dur: 60, fee: null, w: 2 },
  ruins: { cat: 'monuments', label: 'Ruines', dur: 30, fee: 'free', w: 1.5 },
  archaeological_site: { cat: 'monuments', label: 'Site archéologique', dur: 45, fee: null, w: 2 },
  city_gate: { cat: 'monuments', label: 'Porte de ville', dur: 10, fee: 'free', w: 1.5 },
  tower: { cat: 'monuments', label: 'Tour', dur: 30, fee: null, w: 1.5 },
  cathedral: { cat: 'monuments', label: 'Cathédrale', dur: 40, fee: null, w: 2.5 },
  church: { cat: 'monuments', label: 'Église', dur: 20, fee: 'free', w: 1 },
  place_of_worship: { cat: 'monuments', label: 'Lieu de culte', dur: 20, fee: 'free', w: 1 },
  park: { cat: 'parcs', label: 'Parc', dur: 45, fee: 'free', w: 1.5 },
  garden: { cat: 'parcs', label: 'Jardin', dur: 40, fee: null, w: 1.5 },
  nature_reserve: { cat: 'parcs', label: 'Réserve naturelle', dur: 60, fee: 'free', w: 1.5 },
  marketplace: { cat: 'marches', label: 'Marché', dur: 45, fee: 'free', w: 2, food: true },
  theatre: { cat: 'spectacles', label: 'Théâtre', dur: 150, fee: 'paid', w: 1.5 }
};
export const CATS = [
  ['all', 'Tout'], ['musees', 'Musées'], ['monuments', 'Monuments'], ['parcs', 'Parcs'], ['vues', 'Points de vue'],
  ['marches', 'Marchés'], ['spectacles', 'Spectacles'], ['loisirs', 'Loisirs']
];

/**
 * What to ask Overpass for, by category. The filter gets stricter as the radius grows, so that a
 * 20 km search stays light: [up to 1.5 km, up to 5 km, beyond]; null leaves the clause out
 * (beyond 5 km, notable churches, memorials and artworks still come through tourism=attraction).
 */
const CLAUSES = [
  ['musees', 'nwr["tourism"~"^(museum|gallery)$"]', ['', '', '["wikidata"]']],
  ['musees', 'nwr["amenity"="arts_centre"]', ['', '', '["wikidata"]']],
  ['monuments', 'nwr["tourism"="attraction"]', ['', '', '["wikipedia"]']],
  ['monuments', 'nwr["historic"~"^(monument|castle|palace|fort|ruins|archaeological_site|city_gate|tower)$"]', ['', '["wikidata"]', '["wikipedia"]']],
  ['monuments', 'nwr["tourism"="artwork"]', ['["wikidata"]', '["wikidata"]', null]],
  ['monuments', 'nwr["historic"="memorial"]', ['["wikidata"]', '["wikidata"]', null]],
  ['monuments', 'nwr["amenity"="place_of_worship"]', ['["wikidata"]', '["wikidata"]', null]],
  ['vues', 'nwr["tourism"="viewpoint"]', ['', '', '']],
  ['loisirs', 'nwr["tourism"~"^(zoo|aquarium|theme_park)$"]', ['', '', '']],
  ['loisirs', 'nwr["amenity"="planetarium"]', ['', '', '']],
  ['parcs', 'nwr["leisure"~"^(park|garden|nature_reserve)$"]', ['', '["wikidata"]', '["wikidata"]']],
  ['marches', 'nwr["amenity"="marketplace"]', ['', '', '']],
  ['spectacles', 'nwr["amenity"="theatre"]', ['', '', '["wikidata"]']]
];
export const tierOf = r => (r <= 1500 ? 0 : r <= 5000 ? 1 : 2);
/** beyond 5 km only the chosen categories are downloaded (below that, all of them, and the filter is instant) */
export const fetchCats = (r, cats) => (tierOf(r) === 2 && cats?.length ? [...cats].sort() : []);

/** Overpass QL for notable places within r metres, for some categories (empty: all) */
export function overpassQuery(lat, lng, r, cats = []) {
  const a = `(around:${Math.round(r)},${lat.toFixed(5)},${lng.toFixed(5)})`, t = tierOf(r);
  const lines = CLAUSES.filter(([c, , f]) => f[t] !== null && (!cats.length || cats.includes(c))).map(([, q, f]) => `${q}["name"]${f[t]}${a};`);
  return `[out:json][timeout:${t === 2 ? 50 : 25}];(\n${lines.join('\n')}\n);out center tags qt;`;
}

function kindOf(t) {
  if (t.amenity === 'place_of_worship') {
    if (t.building === 'cathedral' || /cath[ée]dral/i.test(t.name || '')) return 'cathedral';
    return t.religion === 'christian' ? 'church' : 'place_of_worship';
  }
  for (const k of [t.tourism, t.historic, t.leisure, t.amenity]) if (k && KINDS[k]) return k;
  return null;
}

/** price from OSM tags, else from the kind of place. src: 'osm' (tagged) or 'type' (inferred) */
export function feeOf(t, kind) {
  const f = String(t.fee || '').toLowerCase().trim();
  if (f === 'no' || f === 'free' || /^donations?$/.test(f)) return { fee: 'free', src: 'osm', note: /^donation/.test(f) ? 'Entrée libre, dons bienvenus' : '' };
  if (f === 'yes' || /\d/.test(f) || t.charge) return { fee: 'paid', src: 'osm', note: t.charge || (/\d/.test(f) ? t.fee : '') };
  const d = KINDS[kind]?.fee ?? null;
  return { fee: d, src: d ? 'type' : null, note: '' };
}

export function normalize(el, center) {
  const t = el.tags || {};
  const kind = kindOf(t);
  if (!kind || !t.name) return null;
  const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon;
  if (lat == null || lng == null) return null;
  const K = KINDS[kind], f = feeOf(t, kind);
  const wp = String(t.wikipedia || '');
  const wpUrl = /^[a-z-]{2,12}:.+/.test(wp) ? `https://${wp.split(':')[0]}.wikipedia.org/wiki/${encodeURIComponent(wp.slice(wp.indexOf(':') + 1).replace(/ /g, '_'))}` : '';
  const p = {
    id: el.type[0] + el.id, name: t['name:fr'] || t.name, lat, lng, kind, cat: K.cat, label: K.label,
    dur: K.dur, fee: f.fee, feeSrc: f.src, feeNote: f.note, oh: t.opening_hours || '', wd: t.wikidata || '',
    web: safeUrl(t.website || t['contact:website'] || ''), wp: wpUrl, desc: t.description || '', food: !!K.food
  };
  p.score = K.w + (p.wd ? 3 : 0) + (wp ? 1 : 0) + (t.tourism ? 1 : 0) + (p.web ? 0.3 : 0) - (center ? km(center, p) * 0.8 : 0);
  return p;
}

export function parseOverpass(json, center) {
  const out = [];
  for (const el of json.elements || []) {
    const p = normalize(el, center);
    if (!p) continue;
    // the same place mapped twice (e.g. a node and a building): keep the richer one
    const dup = out.findIndex(q => q.name === p.name && km(q, p) < 0.15);
    if (dup >= 0) { if (p.score > out[dup].score) out[dup] = p; } else out.push(p);
  }
  return out;
}

export async function nearby(lat, lng, r, cats = []) {
  const body = 'data=' + encodeURIComponent(overpassQuery(lat, lng, r, cats));
  let last;
  for (const url of OVERPASS) {
    try {
      const j = await fetchJSON(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, tierOf(r) === 2 ? 60000 : 30000);
      return parseOverpass(j, { lat, lng });
    } catch (e) { last = e; }
  }
  throw last || new Error('overpass');
}

/** city and country of a point */
export async function reverse(lat, lng) {
  const j = await fetchJSON(`${NOMINATIM}/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=10&addressdetails=1&accept-language=fr`);
  const a = j.address || {};
  return {
    name: a.city || a.town || a.village || a.municipality || a.county || a.state || j.name || 'Ici',
    country: a.country || '', cc: (a.country_code || '').toLowerCase(), state: a.state || ''
  };
}

const AREA = new Set(['city', 'town', 'village', 'municipality', 'suburb', 'borough', 'quarter', 'neighbourhood', 'county', 'state', 'island', 'administrative', 'region', 'province']);
/** free-text search, biased toward the current area */
export async function search(q, near) {
  let url = `${NOMINATIM}/search?format=jsonv2&q=${encodeURIComponent(q)}&limit=8&addressdetails=1&extratags=1&accept-language=fr`;
  if (near) url += `&viewbox=${near.lng - 0.3},${near.lat + 0.2},${near.lng + 0.3},${near.lat - 0.2}`;
  const j = await fetchJSON(url);
  return (Array.isArray(j) ? j : []).map(r => {
    const a = r.address || {}, lat = +r.lat, lng = +r.lon;
    const area = AREA.has(r.type) || AREA.has(r.addresstype) || r.category === 'boundary';
    const tags = { ...(r.extratags || {}), name: r.name || String(r.display_name || '').split(',')[0] };
    tags[r.category] = r.type;
    let place = null;
    if (!area) {
      place = normalize({ type: (r.osm_type || 'n')[0] === 'w' ? 'way' : (r.osm_type || 'n')[0] === 'r' ? 'relation' : 'node', id: r.osm_id, lat, lon: lng, tags }, near);
      if (!place) place = { id: (r.osm_type || 'n')[0] + r.osm_id, name: tags.name, lat, lng, kind: 'other', cat: 'autres', label: 'Lieu', dur: 45, fee: null, feeSrc: null, feeNote: '', oh: tags.opening_hours || '', wd: tags.wikidata || '', web: safeUrl(tags.website || ''), wp: '', desc: '', food: /restaurant|cafe|food|pub|bar/.test(r.type || '') };
    }
    return {
      area, lat, lng, name: tags.name, detail: String(r.display_name || '').split(',').slice(1, 3).join(',').trim(),
      zone: area ? { name: a.city || a.town || a.village || tags.name, country: a.country || '', cc: (a.country_code || '').toLowerCase(), state: a.state || '' } : null,
      place
    };
  });
}

/** short French (else English) descriptions from Wikidata, 50 ids per request */
export async function descriptions(ids) {
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50).filter(x => /^Q\d+$/.test(x));
    if (!chunk.length) continue;
    const j = await fetchJSON(`${WIKIDATA}?action=wbgetentities&ids=${chunk.join('|')}&props=descriptions&languages=fr|en&format=json&origin=*`);
    for (const [id, e] of Object.entries(j.entities || {})) {
      const d = e.descriptions?.fr?.value || e.descriptions?.en?.value;
      if (d) out[id] = d;
    }
  }
  return out;
}
