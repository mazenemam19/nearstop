// The bundled build left the map blank on a real phone: MapLibre 6 starts its web worker from a URL the bundler rewrites.
// Serving the worker from /public and pointing MapLibre at it with setWorkerUrl (see MapView) fixed it. The cause was not pinned down.
// Both worker files are copied, unchanged. In 6.20.0 the shared file is empty and the worker does not import it; a later
// version might, so it is copied too. Runs before dev and build, and after install. Plain Node, so it works on Windows.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';

const from = 'node_modules/maplibre-gl/dist';
if (!existsSync(from)) {
  console.log('copy-maplibre: maplibre-gl is not installed yet, skipping');
  process.exit(0);
}
mkdirSync('public', { recursive: true });
for (const file of ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']) copyFileSync(`${from}/${file}`, `public/${file}`);
console.log('copy-maplibre: worker files copied to public/');
