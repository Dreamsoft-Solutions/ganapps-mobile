/**
 * Bundles the 3D venue web viewer (spike, ganapps-home#328) into one self-contained HTML file.
 *
 * The app shows that file in a WebView on a phone with no WebGPU adapter. Rerun this after changing anything
 * under src/components/venue-3d/ that the viewer imports, and commit the result:
 *
 *   node scripts/build-venue-web-viewer.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outFile = resolve(root, 'assets/venue-3d/viewer.html');

const result = await build({
  entryPoints: [resolve(root, 'src/components/venue-3d/web-viewer.ts')],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  write: false,
  logLevel: 'warning',
});

const script = result.outputFiles[0]?.text;
if (!script) throw new Error('esbuild produced no output');

/** A literal closing tag inside the bundle would end the inline script early. */
const inline = script.replaceAll('</script', '<\\/script');
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<title>Venue walk</title>
</head>
<body>
<script type="module">${inline}</script>
</body>
</html>
`;

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, html);
console.log(`Wrote ${outFile} (${Math.round(html.length / 1024)} KB)`);
