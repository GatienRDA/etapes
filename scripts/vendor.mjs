// Copies the third-party libraries the app loads at runtime into vendor/.
// Run after `npm install`: npm run vendor
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';

mkdirSync('vendor/leaflet', { recursive: true });
copyFileSync('node_modules/leaflet/dist/leaflet-src.esm.js', 'vendor/leaflet/leaflet-src.esm.js');
copyFileSync('node_modules/leaflet/dist/leaflet.css', 'vendor/leaflet/leaflet.css');
copyFileSync('node_modules/leaflet/LICENSE', 'vendor/leaflet/LICENSE');
// licences of the bundled opening_hours.js (LGPL-3.0) and suncalc (BSD-2-Clause)
mkdirSync('vendor/licenses', { recursive: true });
for (const f of readdirSync('node_modules/opening_hours/LICENSES')) copyFileSync('node_modules/opening_hours/LICENSES/' + f, 'vendor/licenses/' + f);
copyFileSync('node_modules/suncalc/LICENSE', 'vendor/licenses/suncalc-LICENSE');

// opening_hours.js (+ its suncalc dependency) as one ES module
await build({
  entryPoints: ['node_modules/opening_hours/build/opening_hours.esm.mjs'],
  bundle: true, format: 'esm', minify: true, target: 'es2020',
  outfile: 'vendor/opening_hours.mjs', legalComments: 'inline'
});
console.log('vendor ok');
