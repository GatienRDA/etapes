// End-to-end run in Chromium with a simulated position in central London and
// simulated answers from OpenStreetMap services (fixtures below), so it runs offline.
// Usage: npm run e2e   (screenshots go to tests/out/)
// Playwright is used as installed on the machine (npm i -g playwright, or NODE_PATH)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';

const OUT = 'tests/out'; mkdirSync(OUT, { recursive: true });
const PORT = 8765;
const srv = spawn('python3', ['-m', 'http.server', String(PORT)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 800));

const n = (id, lat, lon, tags) => ({ type: 'node', id, lat, lon, tags });
const LONDON = { elements: [
  n(1, 51.5194, -0.1270, { tourism: 'museum', name: 'British Museum', fee: 'no', wikidata: 'Q6373', opening_hours: 'Mo-Th,Sa,Su 10:00-17:00; Fr 10:00-20:30', website: 'https://www.britishmuseum.org' }),
  n(2, 51.5089, -0.1283, { tourism: 'museum', name: 'National Gallery', fee: 'no', wikidata: 'Q180788', opening_hours: 'Mo-Th,Sa,Su 10:00-18:00; Fr 10:00-21:00' }),
  n(3, 51.5033, -0.1196, { tourism: 'attraction', name: 'London Eye', fee: 'yes', wikidata: 'Q160659', opening_hours: 'Mo-Su 10:00-18:00' }),
  n(4, 51.4993, -0.1273, { amenity: 'place_of_worship', religion: 'christian', name: 'Westminster Abbey', fee: 'yes', wikidata: 'Q5933', opening_hours: 'Mo-Fr 09:30-15:30; Sa 09:00-15:00; Su off' }),
  n(5, 51.5007, -0.1246, { tourism: 'attraction', name: 'Elizabeth Tower', wikidata: 'Q41225' }),
  n(6, 51.5117, -0.1240, { amenity: 'marketplace', name: 'Covent Garden Market', wikidata: 'Q1140339', opening_hours: 'Mo-Sa 10:00-20:00; Su 11:00-18:00' }),
  n(7, 51.5025, -0.1340, { leisure: 'park', name: "St James's Park", wikidata: 'Q1059117' }),
  n(8, 51.5078, -0.1280, { historic: 'monument', name: "Nelson's Column", wikidata: 'Q1043936' }),
  n(9, 51.5021, -0.1291, { tourism: 'museum', name: 'Churchill War Rooms', fee: 'yes', opening_hours: 'Mo-Su 09:30-18:00', wikidata: 'Q1094484' }),
  n(10, 51.5110, -0.1172, { tourism: 'attraction', name: 'Somerset House', wikidata: 'Q1286162', opening_hours: 'Mo-Su 10:00-18:00' }),
  n(11, 51.5170, -0.1174, { tourism: 'museum', name: "Sir John Soane's Museum", fee: 'no', opening_hours: 'We-Su 10:00-17:00' }),
  n(12, 51.5088, -0.1210, { leisure: 'park', name: 'Victoria Embankment Gardens' }),
  n(13, 51.5085, -0.1204, { historic: 'monument', name: "Cleopatra's Needle", wikidata: 'Q1352367' }),
  n(14, 51.5129, -0.1222, { amenity: 'theatre', name: 'Royal Opera House', wikidata: 'Q216081' }),
  n(15, 51.5076, -0.0994, { tourism: 'museum', name: 'Tate Modern', fee: 'no', wikidata: 'Q193375', opening_hours: 'Mo-Su 10:00-18:00' }),
  n(16, 51.5114, -0.1199, { tourism: 'museum', name: 'London Transport Museum', fee: 'yes', opening_hours: 'Mo-Su 10:00-18:00' })
] };
const ROME = { elements: [
  n(101, 41.8902, 12.4922, { tourism: 'attraction', historic: 'ruins', name: 'Colosseo', 'name:fr': 'Colisée', fee: 'yes', wikidata: 'Q10285', opening_hours: 'Mo-Su 09:00-16:30' }),
  n(102, 41.8986, 12.4769, { historic: 'monument', tourism: 'attraction', name: 'Pantheon', 'name:fr': 'Panthéon', fee: 'yes', wikidata: 'Q99309', opening_hours: 'Mo-Su 09:00-19:00' }),
  n(103, 41.9009, 12.4833, { historic: 'monument', name: 'Fontana di Trevi', 'name:fr': 'Fontaine de Trevi', wikidata: 'Q186579' })
] };
const DESC = { Q6373: 'musée national britannique consacré à l’histoire humaine', Q180788: 'musée d’art à Londres', Q160659: 'grande roue sur la rive sud de la Tamise', Q5933: 'église abbatiale gothique de Westminster', Q41225: 'tour horloge du palais de Westminster', Q193375: "musée d'art moderne à Londres" };

const PLAN = readFileSync('tests/fixtures/transitous-plan.json', 'utf8');
/** the recorded MOTIS answer, moved so that the first option leaves in 4 minutes */
const planNow = () => { const d = Date.now() + 4 * 6e4 - Date.parse('2026-12-20T14:32:00Z'); return PLAN.replace(/"(\d{4}-\d\d-\d\dT[\d:]+Z)"/g, (_, t) => JSON.stringify(new Date(Date.parse(t) + d).toISOString())); };
const GREENWICH = { lat: '51.4769', lon: '-0.0005', name: 'Royal Observatory', type: 'museum', category: 'tourism', osm_type: 'way', osm_id: 77, display_name: 'Royal Observatory, Greenwich, Londres', address: { city: 'Londres' }, extratags: { wikidata: 'Q209858', opening_hours: 'Mo-Su 10:00-17:00', fee: 'yes' } };
const hav = (a, b) => { const t = Math.PI / 180, x = Math.sin((b[1] - a[1]) * t / 2) ** 2 + Math.cos(a[1] * t) * Math.cos(b[1] * t) * Math.sin((b[0] - a[0]) * t / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(x)); };
const pts = url => url.split('/driving/')[1].split('?')[0].split(';').map(s => s.split(',').map(Number));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN89+5dPQAH8ANvJiBTGQAAAABJRU5ErkJggg==', 'base64');

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, geolocation: { latitude: 51.5113, longitude: -0.1235, accuracy: 20 }, permissions: ['geolocation'], locale: 'fr-FR', timezoneId: 'Europe/London' });
const calls = [], bodies = [], plans = [];
await ctx.route(/overpass|nominatim|wikidata|routing\.openstreetmap|cartocdn|transitous|openfreemap|tile\.openstreetmap/, async route => {
  const u = route.request().url(); calls.push(u.split('?')[0]);
  if (u.includes('transitous')) { plans.push(new URL(u).searchParams); return route.fulfill({ contentType: 'application/json', body: planNow(), headers: { 'access-control-allow-origin': '*' } }); }
  if (u.includes('cartocdn') || u.includes('tile.openstreetmap')) return route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
  // a basemap style with only a background colour (light or dark), enough to see MapLibre draw
  if (u.includes('openfreemap')) return route.fulfill({ json: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': u.endsWith('/dark') ? '#2b2b2b' : '#e9e6df' } }] }, headers: { 'access-control-allow-origin': '*' } });
  if (u.includes('/reverse')) {
    const lat = +new URL(u).searchParams.get('lat');
    return route.fulfill({ json: lat > 45 ? { address: { city: 'Londres', country: 'Royaume-Uni', country_code: 'gb', state: 'Angleterre' } } : { address: { city: 'Rome', country: 'Italie', country_code: 'it', state: 'Latium' } } });
  }
  if (u.includes('/search') && /greenwich/i.test(u)) return route.fulfill({ json: [GREENWICH] });
  if (u.includes('/search')) return route.fulfill({ json: [{ lat: '41.8933', lon: '12.4829', name: 'Rome', type: 'city', addresstype: 'city', category: 'place', display_name: 'Rome, Roma Capitale, Latium, Italie', address: { city: 'Rome', country: 'Italie', country_code: 'it', state: 'Latium' } }] });
  if (u.includes('overpass')) { const body = decodeURIComponent(route.request().postData() || ''); bodies.push(body); return route.fulfill({ json: body.includes('41.') ? ROME : LONDON }); }
  if (u.includes('wikidata')) { const ids = new URL(u).searchParams.get('ids').split('|'); return route.fulfill({ json: { entities: Object.fromEntries(ids.map(i => [i, DESC[i] ? { descriptions: { fr: { value: DESC[i] } } } : {}])) } }); }
  if (u.includes('/table/')) { const p = pts(u); return route.fulfill({ json: { code: 'Ok', durations: p.map(a => p.map(c => hav(a, c) * 1.3 / 1.35)) } }); }
  if (u.includes('/route/')) { const p = pts(u); return route.fulfill({ json: { code: 'Ok', routes: [{ geometry: { coordinates: p }, legs: p.slice(1).map((c, i) => ({ duration: hav(p[i], c) * 1.3 / 1.35, distance: hav(p[i], c) * 1.3 })) }] } }); }
  return route.abort();
});
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
const shot = async name => page.screenshot({ path: `${OUT}/${name}.png` });
const txt = s => page.$eval(s, e => e.innerText);

await page.goto(`http://localhost:${PORT}/#autour`);
await page.waitForSelector('#places .prow', { timeout: 10000 });
await page.waitForTimeout(600);
console.log('zone:', await txt('.zone'), '| accent:', await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent-l')));
console.log('count:', await txt('#count'));
await shot('1-autour');

await page.click('#pr-free'); await page.waitForTimeout(100);
console.log('free:', await txt('#count'));
await page.click('#pr-paid'); await page.waitForTimeout(100);
console.log('paid:', await txt('#count'));
await page.click('#pr-all');
await page.click('[data-a=open][data-id=n1]'); await page.waitForTimeout(100);
await shot('2-detail');
await page.click('[data-a=open][data-id=n1]');

// several categories at once: parks and markets only
await page.click('[data-a=cat][data-v=parcs]'); await page.click('[data-a=cat][data-v=marches]'); await page.waitForTimeout(150);
console.log('parks + markets:', await txt('#count'), '|', (await page.$$eval('#places .pname', e => e.map(x => x.textContent))).join(', '));
await shot('2b-parcs-marches');
// a wider radius downloads only those two categories
await page.selectOption('#radius', '20000'); await page.waitForTimeout(1200);
const far = bodies.at(-1);
console.log('20 km query:', /around:20000/.test(far), '| clauses:', far.split('\n').filter(l => l.startsWith('nwr')).map(l => l.match(/"(leisure|amenity|tourism|historic)"/)[1]).join(','), '|', await txt('#count'));
await page.selectOption('#radius', '2000'); await page.click('[data-a=cat][data-v=all]'); await page.waitForTimeout(300);
console.log('back to all:', await txt('#count'));

// how to get there: real lines from the current position
await page.click('[data-a=open][data-id=n15]');
await page.waitForSelector('#places .its', { timeout: 5000 });
console.log('Tate Modern, y aller:', (await page.$eval('#places .go', e => e.innerText)).replace(/\n/g, ' | '));
console.log('transitous request:', plans.length, plans[0] && ['fromPlace', 'toPlace', 'language'].map(k => k + '=' + plans[0].get(k)).join(' '));
await page.$eval('#places .go', e => e.scrollIntoView({ block: 'center' }));
await shot('2c-y-aller');
await page.click('[data-a=open][data-id=n15]');

for (const id of ['n15', 'n1', 'n3', 'n6', 'n4', 'n2']) await page.click(`[data-a=toggle][data-id=${id}]`);
await page.fill('#q', 'Greenwich'); await page.press('#q', 'Enter'); await page.waitForSelector('[data-a=sadd]');
await page.click('[data-a=sadd]'); await page.click('[data-a=closes]');
await page.click('#t-jour'); await page.waitForTimeout(400);
const nPlans = plans.length;
await page.click('[data-a=legtr]'); await page.waitForSelector('.legtr .its', { timeout: 5000 });
console.log('plan transit leg:', (await page.$eval('.legtr', e => e.innerText)).replace(/\n/g, ' | ').slice(0, 220), '| requests:', plans.length - nPlans);
console.log('sum:', await txt('#sum'));
console.log('issues:', await page.$eval('#issues', e => e.innerText));
console.log('timeline:\n' + (await txt('#tl')));
await page.screenshot({ path: `${OUT}/3-journee.png`, fullPage: true });

await page.click('#startday'); await page.waitForTimeout(300);
console.log('live:', (await txt('#live .livec')).replace(/\n/g, ' | '));
await shot('4-live');
const first = await page.evaluate(() => { const S = JSON.parse(localStorage.getItem('etapes.v2')); const id = S.run.order.find(i => i !== 'lunch'); return S.places[id]; });
await ctx.setGeolocation({ latitude: first.lat + 0.0002, longitude: first.lng, accuracy: 15 });
await page.waitForTimeout(1500);
console.log('after walking there:', (await txt('#live .livec')).replace(/\n/g, ' | '));
await shot('5-sur-place');

await page.click('#t-carte'); await page.waitForTimeout(800);
await page.click('[data-a=mapplan]'); await page.waitForTimeout(1500);
const bg = await page.evaluate(() => { const c = document.querySelector('#map canvas.maplibregl-canvas'); return c ? `MapLibre canvas ${c.width}x${c.height}` : 'no MapLibre canvas'; });
console.log('map background:', bg, '| attribution:', await txt('.leaflet-control-attribution'));
await shot('6-carte');

await page.click('#t-autour');
await page.fill('#q', 'Rome'); await page.press('#q', 'Enter'); await page.waitForSelector('[data-a=explore]');
await page.click('[data-a=explore]'); await page.waitForTimeout(800);
console.log('zone after explore:', await txt('.zone'), '| accent:', await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent-l')), '|', await txt('#count'));
await shot('7-rome');

await page.emulateMedia({ colorScheme: 'dark' }); await page.waitForTimeout(200);
await shot('8-rome-sombre');

console.log('CARTO tiles requested:', calls.some(c => c.includes('cartocdn')));
console.log('network calls:', [...new Set(calls.map(c => c.replace(/\/[^/]*\d[^/]*$/, '/…')))].join(' '));
console.log('errors:', errs.length ? errs : 'none');
await b.close(); srv.kill();
