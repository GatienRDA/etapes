// Étapes: places around you, an optimised day plan, and practical guidance while you walk it.
import { $, $$, esc, fm, fd, pm, fkm, todayStr, nowMin, fdate, dOf, nrm, debounce, store, safeUrl } from './util.js';
import { km, walkEst, transitEst, chooseLeg, watchPosition, geoPermission, gmapsDir, cardinal, bearing } from './geo.js';
import { applyTheme, contrast } from './theme.js';
import { loadHours, hoursReady, dayIntervals, ivText, statusAt, weekText } from './hours.js';
import { nearby, reverse, search, descriptions, CATS, fetchCats } from './osm.js';
import { plan as transitPlan, lineLabel, SOURCES } from './transit.js';
import { walkMatrix, walkRoute, walkMin } from './routing.js';
import { makeCtx, solve, asEntered, conflicts } from './optimize.js';

/* ---------------- state ---------------- */
const KEY = 'etapes.v2';
const defaults = () => ({
  v: 2, zone: null, radius: 2000, price: 'all', cats: [], openNow: false, sort: 'dist',
  places: {}, sel: [], custFrom: null,
  day: { date: todayStr(), start: '09:30', end: '19:00', mode: 'mix', lunch: true, ret: false, from: 'gps' },
  run: null
});
let S = store.get(KEY, null);
if (!S || S.v !== 2) S = defaults();
// one category at a time before; now any set of categories (empty: all)
if ('cat' in S) { if (!S.cats) S.cats = S.cat && S.cat !== 'all' ? [S.cat] : []; delete S.cat; }
for (const [k, v] of Object.entries(defaults())) if (S[k] === undefined) S[k] = v;
if (!S.run && S.day.date < todayStr()) S.day.date = todayStr();
const save = debounce(() => store.set(KEY, S), 250);

let pos = null, geo = 'unknown', stopWatch = null, high = false;
let near = [], nearState = 'idle', nearMeta = null, loadingMeta = null, shown = 60, openId = null, lastListPos = null;
let sres = null, view = 'autour', routeVer = 0;

const OUTDOOR = new Set(['viewpoint', 'artwork', 'monument', 'memorial', 'ruins', 'city_gate', 'park', 'nature_reserve']);
const where = p => ({ cc: S.zone?.cc, state: S.zone?.state, lat: p.lat, lng: p.lng });
const isSel = id => S.sel.some(s => s.id === id);
const toast = (t => m => { const e = $('#toast'); e.textContent = m; e.classList.add('on'); clearTimeout(t); t = setTimeout(() => e.classList.remove('on'), 2600); })();

/* ---------------- zone & theme ---------------- */
function applyZone() {
  applyTheme(S.zone?.cc);
  $('#zname').textContent = S.zone ? S.zone.name : 'Étapes';
  $('#zcountry').textContent = S.zone?.country || '';
}
async function zoneFromPos(p) {
  if (S.zone && S.zone.src === 'manual') return;
  if (S.zone && S.zone.src === 'gps' && S.zone.cc && km(S.zone, p) < 3) return;
  try { const r = await reverse(p.lat, p.lng); S.zone = { ...r, lat: p.lat, lng: p.lng, src: 'gps' }; }
  catch { if (!S.zone) S.zone = { name: 'Ma position', country: '', cc: '', state: '', lat: p.lat, lng: p.lng, src: 'gps' }; }
  applyZone(); save(); renderAll();
}
const center = () => (S.zone?.src !== 'manual' && pos) ? pos : S.zone;

/* ---------------- position ---------------- */
function startGeo(precise) {
  if (stopWatch && precise === high) return;
  stopWatch?.(); high = !!precise;
  if (geo !== 'granted') geo = 'waiting';
  renderGeo();
  stopWatch = watchPosition(onPos, e => {
    geo = e.code === 1 ? 'denied' : (pos ? 'granted' : 'unavailable');
    if (e.code === 1) { stopWatch?.(); stopWatch = null; }
    renderGeo();
  }, high);
}
function onPos(p) {
  const first = !pos;
  pos = p; geo = 'granted';
  $('#locbtn').classList.add('on');
  if (first) renderGeo();
  zoneFromPos(p);
  if (S.zone?.src !== 'manual') loadNearby();
  if (!lastListPos || km(lastListPos, p) > 0.04) { lastListPos = p; renderList(); }
  if (S.run) { checkArrival(); renderPlan(); }
  if (view === 'carte') drawMe();
}

/* ---------------- places around ---------------- */
const NEAR_CACHE = 'etapes.near';
const RADII = [500, 1000, 2000, 5000, 10000, 20000];
const fr = r => r >= 1000 ? r / 1000 + ' km' : r + ' m';
/** does a loaded set of places (lat, lng, r, cats fetched) cover the current centre, radius and categories? */
function covers(m, c, need) {
  return !!m && m.r === S.radius && km(m, c) < S.radius / 4000 &&
    (!(m.cats || []).length || (need.length > 0 && need.every(x => m.cats.includes(x))));
}
async function loadNearby(force) {
  const c = center(); if (!c) return;
  const need = fetchCats(S.radius, S.cats);
  if (!force && nearState !== 'error' && nearState !== 'loading' && covers(nearMeta, c, need)) return;
  if (!force && nearState === 'loading' && covers(loadingMeta, c, need)) return;
  const cached = store.get(NEAR_CACHE, null);
  if (!force && cached && covers({ ...cached, cats: cached.cats || [] }, c, need) && Date.now() - cached.at < 864e5) {
    near = cached.list; nearState = 'ok'; nearMeta = { lat: cached.lat, lng: cached.lng, r: cached.r, cats: cached.cats || [] }; loadingMeta = null;
    renderList(); if (view === 'carte') drawMap(); return;
  }
  const meta = { lat: c.lat, lng: c.lng, r: S.radius, cats: need };
  loadingMeta = meta; nearState = 'loading'; renderList();
  try {
    const list = await nearby(c.lat, c.lng, S.radius, need);
    if (loadingMeta !== meta) return; // replaced by a newer search
    near = list; nearMeta = meta; loadingMeta = null; nearState = 'ok';
    store.set(NEAR_CACHE, { ...meta, at: Date.now(), list: near.slice().sort((a, b) => b.score - a.score).slice(0, 250) });
    renderList(); if (view === 'carte') drawMap();
    const ids = near.filter(p => p.wd && !p.desc).sort((a, b) => b.score - a.score).slice(0, 100).map(p => p.wd);
    if (ids.length) {
      const d = await descriptions(ids).catch(() => ({}));
      for (const p of near) if (!p.desc && d[p.wd]) p.desc = d[p.wd];
      for (const s of Object.values(S.places)) if (!s.desc && d[s.wd]) s.desc = d[s.wd];
      renderList();
    }
  } catch {
    if (loadingMeta === meta) { loadingMeta = null; nearState = 'error'; renderList(); }
  }
}
const loadSoon = debounce(() => loadNearby(), 700);

function priceTag(p) {
  const probable = p.feeSrc === 'type' ? ' (probable)' : '';
  if (p.fee === 'free') return `<span class="tag free">Gratuit${probable}</span>`;
  if (p.fee === 'paid') return `<span class="tag paid">Payant${probable}</span>`;
  return '<span class="tag unk">Prix à vérifier</span>';
}
function statusOf(p, dateStr = todayStr(), m = nowMin()) {
  const iv = dayIntervals(p.oh, dateStr, where(p));
  if (iv === null) return !p.oh && OUTDOOR.has(p.kind) ? { k: 'always', t: 'Accès libre' } : { k: 'unknown', t: p.oh && !hoursReady() ? '…' : 'Horaires inconnus' };
  return statusAt(iv, m);
}
function filtered() {
  let l = near.filter(p =>
    (S.price === 'all' || p.fee === S.price) &&
    (!S.cats.length || S.cats.includes(p.cat)));
  if (S.openNow) l = l.filter(p => ['open', 'always'].includes(statusOf(p).k));
  const c = center();
  for (const p of l) p.d = c ? km(c, p) : 0;
  l.sort(S.sort === 'dist' ? (a, b) => a.d - b.d : (a, b) => b.score - a.score);
  return l;
}

/* ---------------- getting there: walking or public transport ---------------- */
/** quick estimate shown in the list (no request): walk up to 25 min, else public transport */
const reach = d => { const w = walkEst(d); return w <= 25 ? `${Math.round(w)} min à pied` : `≈ ${Math.round(transitEst(d))} min en transports`; };
/** where trips start: the GPS position when it is the centre of the list, else the centre of the explored zone */
const origin = () => (S.zone?.src !== 'manual' && pos) ? { name: 'ta position', lat: pos.lat, lng: pos.lng, gps: true } : S.zone ? { name: 'le centre de ' + S.zone.name, lat: S.zone.lat, lng: S.zone.lng } : null;

// itineraries asked to Transitous, one request per user action, kept 10 minutes
const TR = new Map(), LEGS = new Map(), trOpen = new Set();
const fresh = (e, a, d = 0.3) => !!e && Date.now() - e.at < 6e5 && (!a || km(e.a, a) < d);
function trFetch(key, a, b, when) {
  const e = { st: 'loading', a, at: Date.now() };
  TR.set(key, e);
  transitPlan(a, b, when).then(v => { e.st = 'ok'; e.v = v; }, () => { e.st = 'err'; })
    .finally(() => { if (TR.get(key) === e) { renderList(); if (view === 'jour') renderPlan(); } });
}
const tfmt = (ms, tz) => { try { return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz || undefined }).format(ms); } catch { return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(ms); } };
function badge(l) {
  const bg = l.color || '', fg = l.text || (bg ? (contrast(bg, '#ffffff') >= contrast(bg, '#000000') ? '#ffffff' : '#000000') : '');
  return `<span class="ln" title="${esc(lineLabel(l))}"${bg ? ` style="background:${bg};color:${fg};border-color:${bg}"` : ''}>${esc(l.line || l.name)}</span>`;
}
const chain = it => it.legs.map(l => l.street ? `<span class="wk">${ICON.walk}${l.min}</span>` : badge(l)).join('<span class="sep">›</span>');
function legLine(l, last) {
  if (l.street) return `<li>${l.mode === 'WALK' ? 'Marcher' : esc(l.name)} ${l.min} min${l.m >= 50 ? ` (${fkm(l.m / 1000)})` : ''}${l.to ? ` jusqu'à ${esc(l.to)}` : last ? " jusqu'à l'arrivée" : ''}</li>`;
  const n = l.stops ? ` · ${l.stops} arrêt${l.stops > 1 ? 's' : ''}` : '';
  return `<li>${badge(l)} ${l.line ? esc(l.name) + ' ' : ''}${l.dir ? `direction <b>${esc(l.dir)}</b>` : ''}<div class="sm">${tfmt(l.dep, l.tz)} ${esc(l.from || 'départ')}${l.track ? ` (quai ${esc(l.track)})` : ''} → ${tfmt(l.arr, l.tz)} ${esc(l.to || 'arrivée')}${n}</div></li>`;
}
/** the answer for one trip: best option in detail, up to two others as one line each */
function trHtml(e, a, b, opts = {}) {
  const gm = `<a href="${gmapsDir(a, b, 'transit')}" target="_blank" rel="noopener">Google Maps</a>`;
  const src = `<p class="fine tsrc">Lignes et horaires : <a href="${SOURCES}" target="_blank" rel="noopener">Transitous et ses sources</a> · ${gm}</p>`;
  if (!e || e.st === 'loading') return '<p class="meta">Recherche des lignes…</p>';
  if (e.st === 'err') return `<p class="meta">Itinéraire en transports indisponible pour le moment (≈ ${Math.round(transitEst(km(a, b)))} min estimées). ${gm}</p>`;
  const v = e.v, d = km(a, b), wm = v.walk || (d < 8 ? walkMin(a, b) : 0);
  const walk = wm ? `<p class="meta">À pied : ${v.walk ? '' : '≈ '}${fd(wm)}${v.its.length && v.its[0].min >= wm ? ', plus rapide que les transports' : ''}.</p>` : '';
  if (!v.its.length) return `<p class="meta">Aucun transport en commun trouvé pour ce trajet (pas de ligne proche, ou horaires absents des données).</p>${walk}${src}`;
  const head = (it, i) => {
    const wait = Math.round((it.dep - Date.now()) / 6e4);
    return `<div class="ith"><b>${tfmt(it.dep, it.tz)} → ${tfmt(it.arr, it.tz)}</b> · ${fd(it.min)}${it.transfers ? ` · ${it.transfers} correspondance${it.transfers > 1 ? 's' : ''}` : ' · direct'}${i === 0 && opts.now && wait >= 1 && wait <= 90 ? ` · départ dans ${wait} min` : ''}</div><div class="chain">${chain(it)}</div>`;
  };
  const [best, ...rest] = v.its;
  return `<div class="its"><div class="it">${head(best, 0)}<ul class="legs">${best.legs.map((l, i) => legLine(l, i === best.legs.length - 1)).join('')}</ul></div>
    ${rest.map((it, i) => `<div class="it alt">${head(it, i + 1)}</div>`).join('')}</div>${walk}${src}`;
}
/** "Y aller" block in a place's details, from the position (or the explored zone) */
function goHtml(p) {
  const a = origin(); if (!a) return '';
  const d = km(a, p);
  if (d > 60) return `<div><b>Y aller</b> : à ${fkm(d)} de ${esc(a.name)}. <a href="${gmapsDir(a, p, 'transit')}" target="_blank" rel="noopener">Itinéraire</a></div>`;
  const w = walkMin(a, p);
  if (w <= 12) return `<div><b>Y aller</b> depuis ${esc(a.name)} : à pied, ${fd(w)} (${fkm(d)}) · <a href="${gmapsDir(a, p, 'walk')}" target="_blank" rel="noopener">itinéraire</a></div>`;
  const key = 'p:' + p.id;
  let e = TR.get(key);
  if (!e || (e.st !== 'loading' && !fresh(e) )) { trFetch(key, a, p, new Date()); e = TR.get(key); }
  const act = e.st === 'err' ? 'Réessayer' : e.st === 'ok' && !fresh(e, a) ? 'Actualiser depuis ici' : '';
  const moved = act ? ` <button class="lnk" data-a="trre" data-id="${esc(p.id)}">${act}</button>` : '';
  return `<div class="go"><div><b>Y aller</b> depuis ${esc(a.name)} · ${fkm(d)}${moved}</div>${trHtml(e, a, p, { now: true })}</div>`;
}

/* ---------------- day plan ---------------- */
const fromPoint = () => {
  if (S.day.from === 'custom' && S.custFrom) return S.custFrom;
  // rounded to ~100 m so that GPS jitter does not re-plan the day every few seconds
  if (S.day.from === 'gps' && pos) return { name: 'Ma position', lat: +pos.lat.toFixed(3), lng: +pos.lng.toFixed(3) };
  return S.zone ? { name: 'Centre de ' + S.zone.name, lat: S.zone.lat, lng: S.zone.lng } : null;
};
/** a plan for today cannot start in the past: start now (rounded up to 5 min) */
const effStart = () => { const s = pm(S.day.start); return S.day.date === todayStr() && s < nowMin() ? Math.ceil(nowMin() / 5) * 5 : s; };
const legOf = (a, b, mode) => chooseLeg(walkMin(a, b), km(a, b), mode);
const matrixFor = (pts, mode) => pts.map(a => pts.map(b => (a === b ? 0 : legOf(a, b, mode).min)));
const durOf = id => { const it = S.sel.find(s => s.id === id), p = S.places[id]; return it?.dur || p?.dur || 45; };
function winOf(p, dateStr) {
  const iv = dayIntervals(p.oh, dateStr, where(p));
  return iv; // null = unknown or no constraint
}
function stopOf(id, dateStr) {
  const p = S.places[id], it = S.sel.find(s => s.id === id) || {};
  return { id, name: p.name, lat: p.lat, lng: p.lng, dur: it.dur || p.dur, fix: it.fix ? pm(it.fix) : null, win: winOf(p, dateStr), food: !!p.food, p };
}

function buildSteps(x, order, pts, mode) {
  const D = x.detail(order), out = [{ k: 'start', at: x.inp.start, pt: pts[0] }];
  for (const d of D.out) {
    const s = d.s;
    if (s.pseudo) { out.push({ k: 'eat', id: 'lunch', at: d.dep, end: d.end, near: pts[d.from].name, here: !!x.byK[d.from]?.food }); continue; }
    const a = pts[d.from], b = pts[s.k], L = legOf(a, b, mode);
    out.push({ k: L.m, at: d.dep, end: d.arr, a, b, min: d.tt, km: km(a, b), id: s.id });
    out.push({ k: 'do', id: s.id, s, at: d.at, end: d.end, arr: d.arr, w: d.w, p: d.p });
  }
  if (x.inp.ret && D.retTT) { const a = pts[D.retFrom], b = pts[0], L = legOf(a, b, mode); out.push({ k: L.m, at: D.end - D.retTT, end: D.end, a, b, min: D.retTT, km: km(a, b), home: true }); }
  out.push({ k: 'end', at: D.end });
  return { steps: out, D };
}

let memoK = '', memoR = null;
const asked = new Set();
function compute() {
  const from = fromPoint();
  if (!from) return null;
  const stops = S.sel.filter(s => S.places[s.id]).map(s => stopOf(s.id, S.day.date));
  const f = { name: from.name, lat: +from.lat.toFixed(3), lng: +from.lng.toFixed(3) };
  const start = effStart();
  const key = JSON.stringify([stops.map(s => [s.id, s.dur, s.fix, s.win]), f, S.day, start, routeVer]);
  if (key === memoK) return memoR;
  const pts = [from, ...stops];
  const inp = { start, end: S.day.end ? pm(S.day.end) : 0, ret: S.day.ret, lunch: S.day.lunch, stops, mat: matrixFor(pts, S.day.mode) };
  const x = makeCtx(inp), order = solve(x), B = buildSteps(x, order, pts, S.day.mode), U = x.detail(asEntered(x));
  const lost = B.D.trav + B.D.wait, ulost = U.trav + U.wait;
  memoK = key;
  memoR = { x, order, pts, steps: B.steps, D: B.D, lost, gain: Math.max(0, Math.round(ulost - lost)), uv: conflicts(U), bv: conflicts(B.D) };
  // ask the routing server for real walking times once per set of points
  const pk = pts.map(p => p.lat.toFixed(4) + ',' + p.lng.toFixed(4)).join(';');
  if (stops.length && !asked.has(pk)) {
    asked.add(pk);
    walkMatrix(pts).then(r => { if (r.exact) { routeVer++; renderPlan(); if (view === 'carte') drawMap(); } else memoR && (memoR.estimated = true); });
  }
  return memoR;
}

/** when the day does not fit: which single place to drop so that it does (or fits best) */
function dropHint(R) {
  const x = R.x, st = x.inp.stops, late = x.inp.end && R.D.end > x.inp.end + 5;
  if (!(R.bv > 0 || late) || st.length < 2 || st.length > 10) return null;
  if (R.hint !== undefined) return R.hint;
  let best = null;
  st.forEach((s, i) => {
    if (x.closed.includes(s)) return;
    const keep = [0, ...st.map((_, j) => j + 1).filter(j => j !== i + 1)];
    const y = makeCtx({ ...x.inp, stops: st.filter((_, j) => j !== i), mat: keep.map(a => keep.map(b => x.inp.mat[a][b])) });
    const D = y.detail(solve(y));
    if (!best || D.c < best.D.c) best = { s, D, bv: conflicts(D) };
  });
  R.hint = best && (best.bv < R.bv || best.D.end < R.D.end) ? { ...best, fits: best.bv === 0 && (!x.inp.end || best.D.end <= x.inp.end + 5) } : null;
  return R.hint;
}

function issues(R) {
  const out = [], x = R.x;
  for (const s of x.closed) out.push(`<b>${esc(s.name)}</b> : fermé le ${esc(fdate(S.day.date).split(' ')[0])}, retiré du programme.`);
  for (const d of R.D.out) {
    const s = d.s; if (s.pseudo || !d.p) continue;
    if (s.fix != null) out.push(`<b>${esc(s.name)}</b> : arrivée à ${fm(d.arr)}, après l'heure fixée (${fm(s.fix)}).`);
    else if (s.win) {
      const iv = s.win.find(([a, b]) => d.at >= a && d.at < b);
      out.push(iv ? `<b>${esc(s.name)}</b> : ferme à ${fm(iv[1])}, il ne restera que ${fd(iv[1] - d.at)} sur ${fd(s.dur)}.` : `<b>${esc(s.name)}</b> : fermé à l'heure d'arrivée (${fm(d.arr)}).`);
    }
  }
  if (x.inp.end && R.D.end > x.inp.end + 5) out.push(`Fin estimée à <b>${fm(R.D.end)}</b>, après ${fm(x.inp.end)}.`);
  const h = dropHint(R);
  if (h) out.push(`Sans <b>${esc(h.s.name)}</b>, ${h.fits ? 'tout rentre' : `il reste ${h.bv} conflit${h.bv > 1 ? 's' : ''}`} (fin ${fm(h.D.end)}). <button class="lnk" data-a="rmid" data-id="${esc(h.s.id)}">Retirer ce lieu</button>`);
  return out;
}

const ICON = {
  walk: '<svg viewBox="0 0 24 24"><circle cx="13" cy="4.5" r="1.8"/><path d="M10 21l2.5-6.5L15 17v4M12.5 14.5L13 9l-3 1.5L8.5 14M13 9l2 3 3 1"/></svg>',
  transit: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14M8.5 21l2-4M15.5 21l-2-4"/></svg>',
  eat: '<svg viewBox="0 0 24 24"><path d="M7 3v8a2 2 0 0 0 4 0V3M9 13v8M16 21V3c-2 1-3 4-3 7h3"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M6 21V4h11l-2 4 2 4H6"/></svg>'
};
function legText(s, link = true) {
  return s.k === 'walk'
    ? `${Math.round(s.min)} min à pied · ${fkm(s.km)}`
    : `≈ ${Math.round(s.min)} min en transports · ${fkm(s.km)}${link ? ` · <a href="${gmapsDir(s.a, s.b, 'transit')}" target="_blank" rel="noopener">trajet</a>` : ''}`;
}
/** a public transport leg of the plan: its lines on demand, for the planned departure time */
const r3 = p => p.lat.toFixed(3) + ',' + p.lng.toFixed(3);
function legTransit(s, date) {
  const k = `l:${r3(s.a)}>${r3(s.b)}@${date}`, open = trOpen.has(k);
  const t = dOf(date); t.setMinutes(Math.round(s.at));
  LEGS.set(k, { a: s.a, b: s.b, when: t < new Date() ? new Date() : t });
  return ` · <button class="lnk" data-a="legtr" data-k="${esc(k)}" aria-expanded="${open}">${open ? 'Masquer les lignes' : 'Voir les lignes'}</button>${open ? `<div class="legtr">${trHtml(TR.get(k), s.a, s.b, { now: date === todayStr() })}</div>` : ''}`;
}
function timeline(steps, opts = {}) {
  let n = opts.n0 || 0;
  return steps.map(s => {
    if (s.k === 'start') return `<li><span class="tm">${fm(s.at)}</span><span class="g">${ICON.flag}</span><span>Départ · <span class="muted">${esc(s.pt.name)}</span></span></li>`;
    if (s.k === 'walk' || s.k === 'transit') return `<li class="lg"><span></span><span class="g">${ICON[s.k]}</span><span>${legText(s, false)}${s.home ? ' · retour' : ''}${s.k === 'transit' ? legTransit(s, opts.date || S.day.date) : ''}</span></li>`;
    if (s.k === 'eat') return `<li><span class="tm">${fm(s.at)}</span><span class="g">${ICON.eat}</span><span>Déjeuner <span class="muted">· ${s.here ? 'sur place à' : 'près de'} ${esc(s.near)} · jusqu'à ${fm(s.end)}</span></span></li>`;
    if (s.k === 'do') {
      n++;
      const p = s.s.p, st = s.s.win === null && p.oh && hoursReady() ? '' : (s.s.win === null && !OUTDOOR.has(p.kind) ? ' · horaires non vérifiés' : '');
      const w = s.w >= 5 ? `<div class="sm">Ouvre à ${fm(s.at)} : ${fd(s.w)} d'attente</div>` : '';
      const fx = s.s.fix != null ? ` · heure fixe ${fm(s.s.fix)}` : '';
      return `<li class="${opts.cur === s.id ? 'cur' : ''}"><span class="tm">${fm(s.at)}</span><span class="n">${n}</span><span><span class="nm">${esc(p.name)}</span><div class="sm">${fd(s.s.dur)}, jusqu'à ${fm(s.end)} · ${priceTag(p)}${fx}${st}</div>${w}${s.p ? '<div class="bad">Horaires serrés</div>' : ''}</span></li>`;
    }
    return `<li><span class="tm">${fm(s.at)}</span><span class="g">${ICON.flag}</span><span class="nm">Fin</span></li>`;
  }).join('');
}

/* ---------------- live guidance ---------------- */
const ptOf = p => ({ name: p.name, lat: p.lat, lng: p.lng });
function liveState() {
  const R = S.run, today = R.date === todayStr(), now = nowMin();
  const rem = R.order.filter(id => !(R.st[id]?.done || R.st[id]?.skip) && (id === 'lunch' || S.places[id]));
  const lastDone = [...R.order].reverse().find(id => id !== 'lunch' && R.st[id]?.done && S.places[id]);
  let origin = lastDone ? ptOf(S.places[lastDone]) : R.from;
  if (today && pos) origin = { name: 'Ma position', lat: pos.lat, lng: pos.lng };
  let t = today ? now : (R.simT ?? R.startMin);
  const head = rem[0];
  let onsite = null;
  if (head && R.st[head]?.arr != null) {
    const arr = R.st[head].arr, dur = head === 'lunch' ? 60 : durOf(head);
    onsite = { id: head, arr, end: arr + dur };
    t = Math.max(t, arr + dur);
    if (head !== 'lunch') origin = ptOf(S.places[head]);
  }
  const rest = onsite ? rem.slice(1) : rem;
  const stops = rest.filter(id => id !== 'lunch').map(id => stopOf(id, R.date));
  const pts = [origin, ...stops];
  const x = makeCtx({ start: t, end: S.day.end ? pm(S.day.end) : 0, ret: S.day.ret, lunch: rest.includes('lunch'), stops, mat: matrixFor(pts, S.day.mode) });
  const order = rest.map(id => x.items.find(i => i.id === id)).filter(Boolean);
  const B = buildSteps(x, order, pts, S.day.mode);
  return { R, today, now, rem, rest, head, onsite, origin, x, pts, ...B };
}
function checkArrival() {
  const L = liveState();
  if (!L.today || !pos || !L.head || L.head === 'lunch' || L.onsite) return;
  const p = S.places[L.head], d = km(pos, p) * 1000;
  if (d <= Math.max(60, Math.min(pos.acc || 60, 120))) {
    S.run.st[L.head] = { ...(S.run.st[L.head] || {}), arr: nowMin() };
    save(); toast('Arrivé : ' + p.name); navigator.vibrate?.(60);
  }
}
function startDay() {
  const R = compute(); if (!R || !R.x.ok.length) return;
  const planned = {}; for (const s of R.steps) if (s.k === 'do') planned[s.id] = s.arr;
  S.run = { date: S.day.date, order: R.order.map(o => o.id), from: ptOf(R.pts[0]), startMin: R.x.inp.start, st: {}, planned };
  save(); if (S.run.date === todayStr()) startGeo(true); renderPlan(); window.scrollTo(0, 0);
}
function reoptimize() {
  const L = liveState();
  const order = solve(L.x).map(o => o.id);
  const fixed = S.run.order.filter(id => S.run.st[id]?.done || S.run.st[id]?.skip);
  S.run.order = [...fixed, ...(L.onsite ? [L.onsite.id] : []), ...order];
  save(); renderPlan(); toast('Ordre restant recalculé');
}

function renderLive() {
  const L = liveState(), R = L.R;
  const done = R.order.filter(id => R.st[id]?.done && (id === 'lunch' || S.places[id]));
  const name = id => id === 'lunch' ? 'Déjeuner' : S.places[id].name;
  let card;
  if (!L.head) {
    card = `<div class="livec"><div class="k">${esc(fdate(R.date))}</div><h3>Programme terminé</h3><p class="big">${done.length} lieu${done.length > 1 ? 'x' : ''} visité${done.length > 1 ? 's' : ''}.</p><div class="row"><button class="btn" data-a="stopday">Fermer le programme</button></div></div>`;
  } else if (L.onsite) {
    const id = L.onsite.id, p = S.places[id];
    const nx = L.steps.find(s => s.k === 'walk' || s.k === 'transit' || s.k === 'eat');
    card = `<div class="livec"><div class="k">Sur place</div><h3>${esc(name(id))}</h3>
      <p class="big">Depuis ${fm(L.onsite.arr)} · prévu jusqu'à ${fm(L.onsite.end)}</p>
      ${p ? `<p class="meta">${esc(statusOf(p, R.date, L.now).t)} · ${priceTag(p)}</p>` : ''}
      <div class="row"><button class="btn" data-a="done">Terminé</button>${p ? '<button class="btn ghost" data-a="plus15">+15 min ici</button>' : ''}</div>
      ${nx ? `<p class="meta" style="margin-top:10px">Ensuite : ${nx.k === 'eat' ? 'déjeuner' : esc(nx.b.name) + ' · ' + legText(nx)}</p>` : ''}</div>`;
  } else if (L.head === 'lunch') {
    const s = L.steps.find(s => s.k === 'eat');
    card = `<div class="livec"><div class="k">Maintenant</div><h3>Pause déjeuner</h3><p class="big">${s ? fm(s.at) + ' → ' + fm(s.end) : ''}${s ? ' · ' + (s.here ? 'sur place à ' : 'près de ') + esc(s.near) : ''}</p>
      <div class="row"><button class="btn" data-a="arrive">Je commence</button><button class="btn ghost" data-a="skip">Passer</button></div></div>`;
  } else {
    const p = S.places[L.head], leg = L.steps.find(s => (s.k === 'walk' || s.k === 'transit') && s.id === L.head), vis = L.steps.find(s => s.k === 'do' && s.id === L.head);
    const plannedArr = R.planned?.[L.head], delta = plannedArr != null && vis ? Math.round(vis.arr - plannedArr) : 0;
    const dist = km(L.origin, p), dir = cardinal(bearing(L.origin, p));
    let lines = '';
    if (L.today && leg?.k === 'transit') {
      const k = 'live:' + L.head;
      if (!fresh(TR.get(k), L.origin, 1) && TR.get(k)?.st !== 'loading') trFetch(k, L.origin, p, new Date());
      lines = `<div class="legtr">${trHtml(TR.get(k), L.origin, p, { now: true })}</div>`;
    }
    card = `<div class="livec"><div class="k">Prochain lieu</div><h3>${esc(p.name)}</h3>
      <p class="big">${fkm(dist)} vers ${dir} · ${leg ? (leg.k === 'walk' ? Math.round(leg.min) + ' min à pied' : '≈ ' + Math.round(leg.min) + ' min en transports') : ''}</p>
      <p class="meta">Arrivée estimée ${vis ? fm(vis.arr) : '–'}${delta >= 5 ? ` · <span class="delta late">${fd(delta)} de retard sur le programme</span>` : delta <= -5 ? ` · <span class="delta">${fd(-delta)} d'avance</span>` : ''}</p>
      <p class="meta">${esc(statusOf(p, R.date, vis ? vis.arr : L.now).t)} · ${priceTag(p)}${vis?.w >= 5 ? ` · ouvre à ${fm(vis.at)}` : ''}</p>
      ${lines}
      <div class="row"><a class="btn" href="${gmapsDir(L.origin, p, leg?.k)}" target="_blank" rel="noopener">Itinéraire</a><button class="btn ghost" data-a="arrive">Je suis arrivé</button><button class="btn ghost" data-a="skip">Passer</button></div></div>`;
  }
  const remainN = L.rem.filter(id => id !== 'lunch').length;
  const doneList = done.map(id => `<li class="done"><span class="tm">${R.st[id].done != null ? fm(R.st[id].done) : ''}</span><span class="g">✓</span><span>${esc(name(id))}</span></li>`).join('');
  $('#live').innerHTML = `${card}
    ${L.head ? `<p class="sum" style="margin-top:14px">Fin estimée <b>${fm(L.D.end)}</b> · ${remainN} lieu${remainN > 1 ? 'x' : ''} restant${remainN > 1 ? 's' : ''}${L.today ? '' : ' · simulation (programme prévu le ' + esc(fdate(R.date)) + ')'}</p>` : ''}
    <ol class="tl">${doneList}${timeline(L.steps.filter(s => s.k !== 'start'), { n0: 0, cur: L.head, date: R.date })}</ol>
    <div class="actions">${L.head ? '<button class="btn ghost" data-a="reopt">Réoptimiser l\'ordre restant</button>' : ''}<button class="btn ghost" data-a="stopday">Arrêter le programme</button></div>`;
}

/* ---------------- rendering ---------------- */
function renderGeo() {
  const g = $('#geo');
  let h = '';
  if (S.zone?.src === 'manual') h = `<div class="note">Tu explores <b>${esc(S.zone.name)}</b>.${pos ? ' <button class="lnk" data-a="backgps">Revenir à ma position</button>' : ''}</div>`;
  else if (geo === 'denied' && !S.zone) h = `<div class="note">Localisation refusée. Recherche une ville ci-dessus, ou autorise la localisation dans les réglages du navigateur.</div>`;
  else if (geo === 'denied') h = `<div class="note">Localisation refusée : la liste reste centrée sur ${esc(S.zone.name)}.</div>`;
  else if (geo === 'waiting' && !pos) h = `<div class="note">Recherche de ta position…</div>`;
  else if (geo === 'unavailable' && !pos) h = `<div class="note">Position indisponible pour le moment. <button class="lnk" data-a="locate">Réessayer</button></div>`;
  else if (!pos && !S.zone) h = `<div class="note">Pour voir les lieux autour de toi, autorise la localisation, ou recherche une ville ci-dessus.<br><button class="btn" data-a="locate">Utiliser ma position</button></div>`;
  g.innerHTML = h;
}
function renderFilters() {
  for (const v of ['all', 'free', 'paid']) $('#pr-' + v).setAttribute('aria-pressed', S.price === v);
  $('#radius').value = String(S.radius);
  $('#opennow').checked = S.openNow;
  $('#sort').value = S.sort;
  $('#cats').innerHTML = CATS.map(([k, l]) => `<button data-a="cat" data-v="${k}" aria-pressed="${k === 'all' ? !S.cats.length : S.cats.includes(k)}">${l}</button>`).join('');
}
function renderList() {
  const ul = $('#places'), cnt = $('#count');
  if (nearState === 'loading' && !near.length) { cnt.textContent = ''; ul.innerHTML = '<li class="empty">Chargement des lieux autour…</li>'; return; }
  if (nearState === 'error' && !near.length) { cnt.textContent = ''; ul.innerHTML = '<li class="empty">Impossible de charger les lieux (réseau ou service OpenStreetMap occupé). <button class="lnk" data-a="retry">Réessayer</button></li>'; return; }
  if (!center()) { cnt.textContent = ''; ul.innerHTML = ''; return; }
  const l = filtered(), r = fr(S.radius);
  const which = S.cats.length ? ' · ' + CATS.filter(([k]) => S.cats.includes(k)).map(([, t]) => t.toLowerCase()).join(', ') : '';
  cnt.textContent = nearState === 'loading' ? (S.radius > 5000 ? `Recherche sur ${r}…` : 'Mise à jour…') : `${l.length} lieu${l.length > 1 ? 'x' : ''} à moins de ${r}${which}`;
  if (!l.length && nearState === 'loading') { ul.innerHTML = `<li class="empty">Chargement des lieux à moins de ${r}…</li>`; return; }
  if (!l.length) { ul.innerHTML = `<li class="empty">${near.length ? 'Aucun lieu avec ces filtres.' : 'Aucun lieu trouvé dans ce rayon.'} ${S.radius < RADII.at(-1) ? '<button class="lnk" data-a="wider">Élargir le rayon</button>' : ''}</li>`; return; }
  ul.innerHTML = l.slice(0, shown).map(p => {
    const st = statusOf(p), on = isSel(p.id);
    const stc = st.k === 'open' || st.k === 'always' ? 'st-open' : st.k === 'closed' ? 'st-closed' : '';
    const more = openId === p.id ? detailHtml(p) : '';
    return `<li><div class="prow"><div class="tx"><button class="pname" data-a="open" data-id="${esc(p.id)}" aria-expanded="${openId === p.id}">${esc(p.name)}</button>
      <div class="meta">${esc(p.label)} · ${fkm(p.d)} · ${reach(p.d)}</div>
      <div class="meta">${priceTag(p)} · <span class="${stc}">${esc(st.t)}</span></div>
      ${p.desc && openId !== p.id ? `<div class="desc">${esc(p.desc)}</div>` : ''}</div>
      <button class="add${on ? ' on' : ''}" data-a="toggle" data-id="${esc(p.id)}" aria-pressed="${on}" aria-label="${on ? 'Retirer de' : 'Ajouter à'} ma journée : ${esc(p.name)}">${on ? '✓' : '+'}</button></div>${more}</li>`;
  }).join('') + (l.length > shown ? `<li class="empty"><button class="lnk" data-a="more">Afficher ${Math.min(60, l.length - shown)} lieux de plus</button></li>` : '')
    + (S.radius > 5000 ? `<li class="empty fine">Au-delà de 5 km, seuls les lieux les plus connus sont listés (fiche Wikipédia ou Wikidata).</li>` : '');
}
function detailHtml(p) {
  const wk = weekText(p.oh, todayStr(), where(p));
  const src = p.feeSrc === 'osm' ? "d'après OpenStreetMap" : p.feeSrc === 'type' ? "estimé d'après le type de lieu" : 'pas de tarif renseigné';
  const links = [
    p.web ? `<a href="${esc(safeUrl(p.web))}" target="_blank" rel="noopener">Site officiel</a>` : '',
    p.wp ? `<a href="${esc(safeUrl(p.wp))}" target="_blank" rel="noopener">Wikipédia</a>` : '',
    `<button class="lnk" data-a="showmap" data-id="${esc(p.id)}">Voir sur la carte</button>`
  ].filter(Boolean).join('');
  return `<div class="more">${p.desc ? `<div>${esc(p.desc)}</div>` : ''}
    <div><b>Horaires</b> : ${wk ? esc(wk) : (OUTDOOR.has(p.kind) && !p.oh ? 'accès libre' : 'non renseignés')}</div>
    <div><b>Prix</b> : ${p.fee === 'free' ? 'gratuit' : p.fee === 'paid' ? 'payant' : 'inconnu'}${p.feeNote ? ' (' + esc(p.feeNote) + ')' : ''}, ${src}</div>
    <div><b>Visite conseillée</b> : ${fd(p.dur)}</div>${goHtml(p)}<div class="links">${links}</div></div>`;
}
function renderSearch() {
  const box = $('#sres');
  if (!sres) { box.innerHTML = ''; return; }
  if (sres === 'loading') { box.innerHTML = '<p class="meta">Recherche…</p>'; return; }
  if (sres === 'error') { box.innerHTML = '<p class="meta">Recherche impossible pour le moment. <button class="lnk" data-a="closes">Fermer</button></p>'; return; }
  box.innerHTML = `<ul class="sres">${sres.length ? sres.map((r, i) => `<li><div class="tx"><div><b>${esc(r.name)}</b></div><div class="meta">${esc(r.area ? 'Ville ou quartier' : r.place.label)}${r.detail ? ' · ' + esc(r.detail) : ''}</div></div>
    ${r.area ? `<button class="btn" data-a="explore" data-i="${i}">Explorer</button>` : `<button class="btn" data-a="sadd" data-i="${i}">${isSel(r.place.id) ? 'Ajouté' : 'Ajouter'}</button>`}
    <button class="btn ghost" data-a="sfrom" data-i="${i}">Partir d'ici</button></li>`).join('') : '<li class="meta">Aucun résultat.</li>'}</ul><button class="lnk" data-a="closes">Fermer la recherche</button>`;
}
function renderPlan() {
  $('#tbadge').hidden = !S.sel.length; $('#tbadge').textContent = S.sel.length;
  if (S.run) { $('#planner').hidden = true; $('#live').hidden = false; renderLive(); return; }
  $('#planner').hidden = false; $('#live').hidden = true; $('#live').innerHTML = '';
  const set = (id, v) => { const e = $('#' + id); if (document.activeElement !== e) { if (e.type === 'checkbox') e.checked = !!v; else e.value = v ?? ''; } };
  set('date', S.day.date); set('start', S.day.start); set('end', S.day.end); set('mode', S.day.mode); set('lunch', S.day.lunch); set('ret', S.day.ret);
  const opts = [['gps', pos ? 'Ma position' : 'Ma position (non disponible)']];
  if (S.zone) opts.push(['zone', 'Centre de ' + S.zone.name]);
  if (S.custFrom) opts.push(['custom', S.custFrom.name]);
  $('#from').innerHTML = opts.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  $('#from').value = S.day.from; if ($('#from').value !== S.day.from) $('#from').value = 'gps';

  $('#nsel').textContent = S.sel.length ? '(' + S.sel.length + ')' : '';
  $('#sel').innerHTML = S.sel.length ? S.sel.map((it, i) => {
    const p = S.places[it.id]; if (!p) return '';
    const iv = dayIntervals(p.oh, S.day.date, where(p));
    return `<li><div><div><b>${esc(p.name)}</b></div><div class="meta">${esc(p.label)} · ${priceTag(p)} · ${iv === null ? (OUTDOOR.has(p.kind) && !p.oh ? 'accès libre' : 'horaires inconnus') : iv.length ? esc(ivText(iv)) : '<span class="st-closed">fermé ce jour-là</span>'}</div></div><button class="rm" data-a="rm" data-i="${i}" aria-label="Retirer ${esc(p.name)}">×</button>
      <div class="ctl"><div class="stp"><button data-a="dur" data-i="${i}" data-d="-15" aria-label="Moins 15 minutes">−</button><span>${fd(it.dur || p.dur)}</span><button data-a="dur" data-i="${i}" data-d="15" aria-label="Plus 15 minutes">+</button></div>
      <label class="fx">Heure fixe <input type="time" data-fx="${i}" id="fx-${i}" value="${esc(it.fix || '')}"></label></div></li>`;
  }).join('') : '<li class="empty">Ajoute des lieux depuis l\'onglet Autour, la recherche ou la carte.</li>';

  const R = compute();
  const has = R && R.x.ok.length;
  $('#startday').disabled = !has;
  if (!R) { $('#sum').textContent = 'Choisis un point de départ.'; $('#tl').innerHTML = ''; $('#issues').innerHTML = ''; return; }
  if (!has) { $('#sum').textContent = R.x.closed.length ? '' : 'Le programme apparaîtra ici.'; $('#tl').innerHTML = ''; }
  else {
    const cmp = R.x.ok.length > 1 ? (R.gain ? ` · <b>${fd(R.gain)}</b> gagnées par rapport à l'ordre d'ajout` : ' · déjà dans le meilleur ordre') + (R.uv > R.bv ? `, ${R.uv - R.bv} conflit${R.uv - R.bv > 1 ? 's' : ''} d'horaires évité${R.uv - R.bv > 1 ? 's' : ''}` : '') : '';
    const late = R.x.inp.start !== pm(S.day.start) ? `Départ ${S.day.start} déjà passé : programme calculé à partir de ${fm(R.x.inp.start)}.<br>` : '';
    $('#sum').innerHTML = `${late}Fin estimée <b>${fm(R.D.end)}</b> · ${fd(R.D.trav)} de trajets${R.D.wait >= 1 ? ', ' + fd(R.D.wait) + " d'attente" : ''}${cmp}`;
    $('#tl').innerHTML = timeline(R.steps);
  }
  const is = issues(R);
  $('#issues').innerHTML = is.length ? `<div class="issues">${is.map(t => `<p>${t}</p>`).join('')}</div>` : '';
  $('#sharebtn').hidden = !navigator.share;
}
function renderAll() { renderGeo(); renderFilters(); renderList(); renderSearch(); renderPlan(); if (view === 'carte') drawMap(); }

/* ---------------- map (Leaflet, vector basemap from OpenFreeMap) ---------------- */
// OpenFreeMap: free, no key, no limits, OpenStreetMap data; drawn with MapLibre GL inside Leaflet.
// Without WebGL (rare), the standard OpenStreetMap tiles, toned down in CSS.
let Lf = null, MG = null, map = null, lay = {}, tiles = null, routeCache = new Map();
const OFM = 'https://tiles.openfreemap.org/styles/';
const ATTR_OSM = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
const ATTR_OFM = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> · &copy; <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> · ' + ATTR_OSM;
const hasGL = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } };
const dark = () => matchMedia('(prefers-color-scheme: dark)').matches;
const accent = () => getComputedStyle(document.documentElement).getPropertyValue(dark() ? '--accent-d' : '--accent-l').trim() || '#3D5A80';
async function ensureMap() {
  if (map) return true;
  try { Lf = await import('../vendor/leaflet/leaflet-src.esm.js'); } catch { $('#map').innerHTML = '<p class="empty" style="padding:16px">Carte indisponible hors ligne.</p>'; return false; }
  if (hasGL()) {
    try {
      MG = await import('../vendor/maplibre/leaflet-maplibre-gl.mjs');
      if (!document.querySelector('link[href$="maplibre-gl.css"]')) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'vendor/maplibre/maplibre-gl.css' }));
    } catch { MG = null; }
  }
  const c = center() || { lat: 48.8566, lng: 2.3522 };
  map = Lf.map('map', { zoomControl: true }).setView([c.lat, c.lng], 15);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
  setTiles();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { setTiles(); drawMap(); });
  lay.near = Lf.layerGroup().addTo(map); lay.route = Lf.layerGroup().addTo(map); lay.plan = Lf.layerGroup().addTo(map); lay.me = Lf.layerGroup().addTo(map);
  return true;
}
function setTiles() {
  if (tiles) map.removeLayer(tiles);
  tiles = null;
  if (MG) {
    const gl = MG.maplibreGL({ style: OFM + (dark() ? 'dark' : 'positron'), attributionControl: { customAttribution: ATTR_OFM } });
    try { tiles = gl.addTo(map); return; } catch {
      // WebGL refused by MapLibre: undo the half-added layer, then plain tiles
      MG = null;
      try { map.off(gl.getEvents(), gl); gl._container?.remove(); delete map._layers[Lf.stamp(gl)]; } catch { /* nothing more to undo */ }
    }
  }
  tiles = Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, className: 'osm', attribution: ATTR_OSM }).addTo(map);
}
function popupHtml(p) {
  const on = isSel(p.id);
  return `<b>${esc(p.name)}</b><br>${esc(p.label)} · ${priceTag(p)}<br><span class="muted">${esc(statusOf(p).t)}</span><br><button class="btn${on ? ' ghost' : ''}" data-a="toggle" data-id="${esc(p.id)}">${on ? 'Retirer de ma journée' : 'Ajouter à ma journée'}</button>`;
}
function planForMap() {
  if (S.run) { const L = liveState(); return { steps: L.steps, pts: L.pts, done: S.run.order.filter(id => S.run.st[id]?.done && S.places[id]) }; }
  const R = compute(); return R && R.x.ok.length ? { steps: R.steps, pts: R.pts, done: [] } : null;
}
async function drawMap(focus) {
  if (!(await ensureMap())) return;
  map.invalidateSize();
  const col = accent(), bg = dark() ? '#121212' : '#ffffff';
  lay.near.clearLayers(); lay.plan.clearLayers(); lay.route.clearLayers();
  for (const p of filtered().slice(0, 200)) {
    if (isSel(p.id)) continue;
    Lf.circleMarker([p.lat, p.lng], { radius: 6, color: col, weight: 2, fillColor: bg, fillOpacity: 1 }).bindPopup(() => popupHtml(p)).addTo(lay.near);
  }
  const P = planForMap(), pts = [];
  if (P) {
    let n = 0;
    for (const id of P.done) { const p = S.places[id]; Lf.marker([p.lat, p.lng], { icon: Lf.divIcon({ className: '', html: '<div class="mk done">✓</div>', iconSize: [24, 24] }) }).bindPopup(() => popupHtml(p)).addTo(lay.plan); }
    for (const s of P.steps) {
      if (s.k === 'do') { n++; const p = s.s.p; pts.push(p); Lf.marker([p.lat, p.lng], { icon: Lf.divIcon({ className: '', html: `<div class="mk">${n}</div>`, iconSize: [24, 24] }) }).bindPopup(() => popupHtml(p) + `<br><span class="muted">${fm(s.at)} → ${fm(s.end)}</span>`).addTo(lay.plan); }
      if (s.k === 'transit') Lf.polyline([[s.a.lat, s.a.lng], [s.b.lat, s.b.lng]], { color: col, weight: 3, dashArray: '6 8', opacity: 0.9 }).addTo(lay.route);
    }
    // walking paths along streets (OSRM); straight lines until the answer comes
    const seq = [P.pts[0], ...pts];
    const key = seq.map(p => p.lat.toFixed(5) + ',' + p.lng.toFixed(5)).join(';');
    const walkLegs = P.steps.filter(s => s.k === 'walk');
    const r = routeCache.get(key);
    if (r && r !== 'pending') Lf.polyline(r.line, { color: col, weight: 4, opacity: 0.85 }).addTo(lay.route);
    else {
      for (const s of walkLegs) Lf.polyline([[s.a.lat, s.a.lng], [s.b.lat, s.b.lng]], { color: col, weight: 3, opacity: 0.6 }).addTo(lay.route);
      if (!r && seq.length > 1) { routeCache.set(key, 'pending'); walkRoute(seq).then(res => { if (res) { routeCache.set(key, res); drawMap(); } else routeCache.delete(key); }); }
    }
  }
  drawMe();
  if (focus === 'plan' && pts.length) map.fitBounds(Lf.latLngBounds([...pts, P.pts[0]].map(p => [p.lat, p.lng])), { padding: [40, 40] });
  else if (focus === 'me') { const c = center(); if (c) map.setView([c.lat, c.lng], 16); }
  else if (focus && focus.lat) map.setView([focus.lat, focus.lng], 17);
}
function drawMe() {
  if (!map || !lay.me) return;
  lay.me.clearLayers();
  if (!pos) return;
  Lf.circle([pos.lat, pos.lng], { radius: pos.acc || 30, color: '#1a73e8', weight: 1, fillOpacity: 0.08 }).addTo(lay.me);
  Lf.marker([pos.lat, pos.lng], { icon: Lf.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [16, 16] }), interactive: false }).addTo(lay.me);
}

/* ---------------- programme as text ---------------- */
function programmeText() {
  const R = compute(); if (!R || !R.x.ok.length) return '';
  const lines = [`${S.zone ? S.zone.name + ' · ' : ''}${fdate(S.day.date)}`];
  for (const s of R.steps) {
    if (s.k === 'start') lines.push(`${fm(s.at)}  Départ : ${s.pt.name}`);
    else if (s.k === 'do') lines.push(`${fm(s.at)}  ${s.s.p.name} (jusqu'à ${fm(s.end)}) · ${s.s.p.fee === 'free' ? 'gratuit' : s.s.p.fee === 'paid' ? 'payant' : 'prix à vérifier'}`);
    else if (s.k === 'eat') lines.push(`${fm(s.at)}  Déjeuner ${s.here ? 'à' : 'près de'} ${s.near}`);
    else if (s.k === 'walk') lines.push(`       ${Math.round(s.min)} min à pied`);
    else if (s.k === 'transit') lines.push(`       ≈ ${Math.round(s.min)} min en transports`);
    else if (s.k === 'end') lines.push(`${fm(s.at)}  Fin`);
  }
  return lines.join('\n');
}

/* ---------------- navigation & events ---------------- */
const VIEWS = ['autour', 'jour', 'carte'];
function show() {
  const h = location.hash.slice(1);
  view = VIEWS.includes(h) ? h : 'autour';
  for (const v of VIEWS) { $('#v-' + v).classList.toggle('on', v === view); $('#t-' + v).setAttribute('aria-current', v === view); }
  if (view === 'carte') drawMap(); else window.scrollTo(0, 0);
  if (view === 'jour') renderPlan();
}
const go = v => { if (location.hash !== '#' + v) location.hash = v; else show(); };
addEventListener('hashchange', show);

function addPlace(p) { if (!isSel(p.id)) { S.places[p.id] = { ...p }; S.sel.push({ id: p.id }); } }
function removePlace(id) { S.sel = S.sel.filter(s => s.id !== id); if (!S.run?.order.includes(id)) delete S.places[id]; }
const findPlace = id => near.find(p => p.id === id) || S.places[id] || (Array.isArray(sres) ? sres.find(r => r.place?.id === id)?.place : null);

document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  const a = b.dataset.a, i = +b.dataset.i, id = b.dataset.id;
  switch (a) {
    case 'tab': return go(b.dataset.v);
    case 'locate':
      if (S.zone?.src === 'manual') { S.zone = null; if (S.day.from === 'zone') S.day.from = 'gps'; save(); applyZone(); }
      startGeo(!!S.run);
      if (pos) { zoneFromPos(pos); loadNearby(true); }
      renderAll(); return;
    case 'backgps': S.zone = null; if (S.day.from === 'zone') S.day.from = 'gps'; save(); zoneFromPos(pos); loadNearby(true); renderGeo(); return;
    case 'price': S.price = b.dataset.v; shown = 60; break;
    case 'cat': {
      const v = b.dataset.v;
      S.cats = v === 'all' ? [] : S.cats.includes(v) ? S.cats.filter(x => x !== v) : [...S.cats, v];
      if (S.cats.length === CATS.length - 1) S.cats = []; // everything chosen = no filter
      shown = 60; save(); renderFilters(); renderList(); if (view === 'carte') drawMap();
      loadSoon(); // beyond 5 km only the chosen categories are downloaded
      return;
    }
    case 'open': openId = openId === id ? null : id; renderList(); return;
    case 'more': shown += 60; renderList(); return;
    case 'wider': S.radius = RADII.find(r => r > S.radius) || RADII.at(-1); shown = 60; save(); renderFilters(); loadNearby(); return;
    case 'trre': TR.delete('p:' + id); renderList(); return;
    case 'legtr': { const k = b.dataset.k, L = LEGS.get(k); if (!L) return; if (trOpen.has(k)) trOpen.delete(k); else { trOpen.add(k); if (!fresh(TR.get(k)) || TR.get(k).st === 'err') trFetch(k, L.a, L.b, L.when); } renderPlan(); return; }
    case 'retry': loadNearby(true); return;
    case 'toggle': { const p = findPlace(id); if (!p) return; if (isSel(id)) { removePlace(id); toast('Retiré de ma journée'); } else { addPlace(p); toast('Ajouté à ma journée'); } map?.closePopup(); break; }
    case 'showmap': { const p = findPlace(id); go('carte'); setTimeout(() => drawMap(p), 50); return; }
    case 'rm': { const it = S.sel[i]; if (it) removePlace(it.id); break; }
    case 'rmid': removePlace(id); toast('Retiré de ma journée'); break;
    case 'dur': { const it = S.sel[i], p = S.places[it?.id]; if (!p) return; it.dur = Math.min(600, Math.max(10, (it.dur || p.dur) + +b.dataset.d)); break; }
    case 'startday': startDay(); return;
    case 'stopday': S.run = null; save(); startGeo(false); renderPlan(); return;
    case 'reopt': reoptimize(); return;
    case 'arrive': { const L = liveState(); const vis = L.steps.find(s => (s.k === 'do' || s.k === 'eat') && s.id === L.head); S.run.st[L.head] = { ...(S.run.st[L.head] || {}), arr: L.today ? L.now : (vis ? vis.at : L.now) }; break; }
    case 'done': { const L = liveState(); if (!L.onsite) return; S.run.st[L.head].done = L.today ? L.now : L.onsite.end; if (!L.today) S.run.simT = L.onsite.end; break; }
    case 'plus15': { const L = liveState(), it = S.sel.find(s => s.id === L.head), p = S.places[L.head]; if (it && p) it.dur = (it.dur || p.dur) + 15; break; }
    case 'skip': { const L = liveState(); S.run.st[L.head] = { ...(S.run.st[L.head] || {}), skip: true }; break; }
    case 'copy': { const t = programmeText(); if (!t) return; navigator.clipboard?.writeText(t).then(() => toast('Programme copié'), () => toast('Copie impossible')); return; }
    case 'share': { const t = programmeText(); if (t) navigator.share?.({ title: 'Mon programme', text: t }).catch(() => {}); return; }
    case 'mapme': drawMap('me'); return;
    case 'mapplan': drawMap('plan'); return;
    case 'closes': sres = null; $('#q').value = ''; renderSearch(); return;
    case 'explore': { const r = sres[i]; S.zone = { ...r.zone, lat: r.lat, lng: r.lng, src: 'manual' }; if (S.day.from === 'gps') S.day.from = 'zone'; sres = null; $('#q').value = ''; applyZone(); loadNearby(true); break; }
    case 'sadd': { const r = sres[i]; if (r?.place) { addPlace(r.place); toast('Ajouté à ma journée'); } break; }
    case 'sfrom': { const r = sres[i]; S.custFrom = { name: r.name, lat: r.lat, lng: r.lng }; S.day.from = 'custom'; toast('Point de départ : ' + r.name); break; }
    default: return;
  }
  save(); renderAll();
});

document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.fx !== undefined) { const it = S.sel[+t.dataset.fx]; if (it) it.fix = t.value; }
  else if (t.id === 'radius') { S.radius = +t.value; shown = 60; save(); renderList(); loadNearby(); return; }
  else if (t.id === 'opennow') S.openNow = t.checked;
  else if (t.id === 'sort') S.sort = t.value;
  else if (t.id === 'date' && t.value) S.day.date = t.value;
  else if (t.id === 'start' && t.value) S.day.start = t.value;
  else if (t.id === 'end') S.day.end = t.value;
  else if (t.id === 'mode') S.day.mode = t.value;
  else if (t.id === 'from') S.day.from = t.value;
  else if (t.id === 'lunch' || t.id === 'ret') S.day[t.id] = t.checked;
  else return;
  save(); renderAll();
});

$('#searchf').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('#q').value.trim(); if (q.length < 2) return;
  $('#q').blur(); sres = 'loading'; renderSearch();
  try { sres = await search(q, center()); } catch { sres = 'error'; }
  renderSearch();
});

/* ---------------- boot ---------------- */
applyZone();
show();
renderAll();
loadHours().then(() => { memoK = ''; renderAll(); });
if (S.zone && (S.zone.src === 'manual' || !pos)) loadNearby();
geoPermission().then(st => { if (st === 'granted' || S.run) startGeo(!!S.run); else if (st === 'denied') { geo = 'denied'; renderGeo(); } else renderGeo(); });
setInterval(() => { if (S.run && view === 'jour') renderPlan(); }, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (S.run) renderPlan(); if (view === 'autour') renderList(); } });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
