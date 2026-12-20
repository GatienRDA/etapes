// Copies the third-party libraries the app loads at runtime into vendor/.
// Run after `npm install`: npm run vendor
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

mkdirSync('vendor/leaflet', { recursive: true });
copyFileSync('node_modules/leaflet/dist/leaflet-src.esm.js', 'vendor/leaflet/leaflet-src.esm.js');
copyFileSync('node_modules/leaflet/dist/leaflet.css', 'vendor/leaflet/leaflet.css');
copyFileSync('node_modules/leaflet/LICENSE', 'vendor/leaflet/LICENSE');
// licences of the bundled opening_hours.js (LGPL-3.0) and suncalc (BSD-2-Clause)
mkdirSync('vendor/licenses', { recursive: true });
for (const f of readdirSync('node_modules/opening_hours/LICENSES')) copyFileSync('node_modules/opening_hours/LICENSES/' + f, 'vendor/licenses/' + f);
copyFileSync('node_modules/suncalc/LICENSE', 'vendor/licenses/suncalc-LICENSE');

// MapLibre GL (vector basemap from OpenFreeMap) and its Leaflet layer; the worker must sit next to maplibre-gl.mjs
mkdirSync('vendor/maplibre', { recursive: true });
// (source map comments dropped: the maps are not shipped)
for (const f of ['maplibre-gl.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css'])
  writeFileSync('vendor/maplibre/' + f, readFileSync('node_modules/maplibre-gl/dist/' + f, 'utf8').replace(/\n\/[/*]# sourceMappingURL=\S+(\s*\*\/)?\s*$/, '\n'));
copyFileSync('node_modules/maplibre-gl/LICENSE.txt', 'vendor/maplibre/LICENSE.txt');
copyFileSync('node_modules/@maplibre/maplibre-gl-leaflet/LICENSE', 'vendor/maplibre/leaflet-maplibre-gl-LICENSE');
// no bundler or import map: point the bridge's bare imports at the vendored files
const bridge = readFileSync('node_modules/@maplibre/maplibre-gl-leaflet/dist/leaflet-maplibre-gl.mjs', 'utf8')
  .replace(/from "leaflet"/, 'from "../leaflet/leaflet-src.esm.js"')
  .replace(/from "maplibre-gl"/, 'from "./maplibre-gl.mjs"');
if (/from "(leaflet|maplibre-gl)"/.test(bridge)) throw new Error('bridge imports not rewritten');
writeFileSync('vendor/maplibre/leaflet-maplibre-gl.mjs', bridge);

// opening_hours.js (+ its suncalc dependency) as one ES module
await build({
  entryPoints: ['node_modules/opening_hours/build/opening_hours.esm.mjs'],
  bundle: true, format: 'esm', minify: true, target: 'es2020',
  outfile: 'vendor/opening_hours.mjs', legalComments: 'inline'
});
console.log('vendor ok');
