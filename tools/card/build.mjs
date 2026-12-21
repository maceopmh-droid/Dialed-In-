// Builds the Dialed In card for Claude (an MCP App) into supabase/functions/_shared/card.mjs: card.js with the MCP Apps
// SDK bundled in (no outside scripts: Claude's frame only runs what's in the page) and the app's own flavor shape engine
// (src/js/01-flavor-shape.js, so --check fails when the app's shape changes), placed into card.html.
//   cd tools/card && npm ci && node build.mjs        (--check: fail if card.mjs is out of date)
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', '..', 'supabase', 'functions', '_shared', 'card.mjs');
// the app's own flavor shape engine, as it is in the app (src/js/01-flavor-shape.js): the card's shape is the real one
const shape = fs.readFileSync(path.join(here, '..', '..', 'src', 'js', '01-flavor-shape.js'), 'utf8');
if (!/const FlavorShape = \(\(\) => \{/.test(shape)) throw new Error('src/js/01-flavor-shape.js has no FlavorShape');
const r = await build({ entryPoints: [path.join(here, 'card.js')], bundle: true, format: 'iife', minify: true, target: ['es2020', 'safari15'], write: false, legalComments: 'none', logLevel: 'error',
  banner: { js: shape } });
const js = r.outputFiles[0].text.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const html = fs.readFileSync(path.join(here, 'card.html'), 'utf8');
if (!html.includes('/*CARD_SCRIPT*/')) throw new Error('card.html has no /*CARD_SCRIPT*/ spot');
const page = html.replace('/*CARD_SCRIPT*/', () => js);
const text = `// Made by tools/card/build.mjs from tools/card/card.html and card.js (with the MCP Apps SDK, MIT). Don't edit by hand.\nexport default ${JSON.stringify(page)};\n`;
if (process.argv.includes('--check')) {
  const now = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
  if (now !== text) { console.error('supabase/functions/_shared/card.mjs is out of date: run node tools/card/build.mjs'); process.exit(1); }
  console.log(`card.mjs is up to date (${(page.length / 1024).toFixed(0)} KB)`);
} else {
  fs.writeFileSync(out, text);
  console.log(`wrote ${path.relative(process.cwd(), out)} (${(page.length / 1024).toFixed(0)} KB)`);
}
