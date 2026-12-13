// Generates _site/versions.html and _site/versions.json listing the
// Canary build, the latest release, and every version tag.
// Usage: node tools/versions-page.mjs v1.5.0 v1.6.0 ...
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tags = process.argv.slice(2).filter(Boolean);
const latest = tags.length ? tags[tags.length - 1] : null;

const entries = [
  { id: 'canary', label: 'Canary (main, latest development)', path: 'canary/' },
  ...(latest ? [{ id: 'latest', label: `Latest release (${latest})`, path: 'latest/' }] : []),
  ...tags.slice().reverse().map((t) => ({ id: t, label: t, path: `${t}/` })),
];

const rows = entries.map((e) =>
  `      <li><a href="${e.path}">${e.label}</a></li>`).join('\n');
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MIDNIGHT GLOBE — versions</title>
<style>
  body { background:#020617; color:#e2f3ff; font-family:system-ui,sans-serif;
         max-width:560px; margin:48px auto; padding:0 20px; }
  h1 { letter-spacing:.25em; font-size:20px; }
  a { color:#22d3ee; }
  li { margin:10px 0; font-size:17px; }
  p { color:#7d9bb5; line-height:1.7; }
</style>
</head>
<body>
  <h1>MIDNIGHT GLOBE</h1>
  <p>Choose a version. The site root serves the Canary build.</p>
  <ul>
${rows}
  </ul>
  <p><a href="https://github.com/sharkpp/midnight-globe/releases">Release notes on GitHub</a></p>
</body>
</html>
`;
mkdirSync(join(root, '_site'), { recursive: true });
writeFileSync(join(root, '_site', 'versions.html'), html);
writeFileSync(join(root, '_site', 'versions.json'),
  JSON.stringify({ canary: 'canary/', latest, versions: tags }, null, 2) + '\n');
console.log(`versions page written (${tags.length} tags, latest=${latest})`);
