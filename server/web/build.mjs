// Bundles the browser client (web/play.ts) into public/play.js, served by the Worker as a static asset at /play.js.
// Run: node web/build.mjs  (from server/). The output is committed, so Workers Builds needs no build step.
import { build } from 'esbuild';
await build({ entryPoints: ['web/play.ts'], bundle: true, minify: true, format: 'esm', target: 'es2022', outfile: 'public/play.js', legalComments: 'none', logLevel: 'info' });
