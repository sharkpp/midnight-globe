// Builds the single-file index.html at the repo root from src/.
// The result has no runtime dependencies (except the time-sync APIs),
// so it works from file://, GitHub Pages, or any static host.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const css = read('src/style.css');
const js = [
  'src/time-core.js',
  'src/cities.js',
  'src/land-data.js',
  'src/app.js',
].map(read).join('\n;\n');

let html = read('src/index.template.html');
if (!html.includes('/*__CSS__*/') || !html.includes('/*__JS__*/')) {
  throw new Error('template placeholders missing');
}
const version = process.env.APP_VERSION || 'dev';
// MG_RECORD=1 enables the recording hooks (window.__mgRecord) used by
// tools/make-intro-video.mjs. Normal builds ship with them off.
const record = process.env.MG_RECORD === '1';
html = html.replace('/*__CSS__*/', () => css)
  .replace('/*__JS__*/', () => js)
  .replace('/*__VERSION__*/', () => version)
  .replace('/*__RECORD__*/false', () => String(record));
writeFileSync(join(root, 'index.html'), html);
console.log(`index.html written (${html.length} bytes)`);
