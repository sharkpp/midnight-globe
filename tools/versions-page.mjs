// Generates _site/versions.html and _site/versions.json listing the
// Canary build, the latest release, and every version tag.
// Usage: node tools/versions-page.mjs v1.5.0 v1.6.0 ...
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// Arguments are tags, optionally as tag=YYYY-MM-DD with the release date.
const parsed = process.argv.slice(2).filter(Boolean).map((a) => {
  const [tag, date] = a.split('=');
  return { tag, date: date || '' };
});
const tags = parsed.map((p) => p.tag);
const dates = Object.fromEntries(parsed.map((p) => [p.tag, p.date]));
const latest = tags.length ? tags[tags.length - 1] : null;

const entries = [
  { id: 'canary', label: 'Canary (main, latest development)', date: '', path: 'canary/' },
  ...(latest ? [{ id: 'latest', label: `Latest release (${latest})`, date: dates[latest] || '', path: 'latest/' }] : []),
  ...tags.slice().reverse().map((t) => ({ id: t, label: t, date: dates[t] || '', path: `${t}/` })),
];

const rows = entries.map((e) =>
  `      <tr><td>${e.label}</td><td>${e.date}</td>` +
  `<td><a href="${e.path}">Open</a></td></tr>`).join('\n');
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
  table { border-collapse:collapse; width:100%; }
  th, td { text-align:left; padding:9px 10px; border-bottom:1px solid #164e63; font-size:16px; }
  th { color:#7d9bb5; font-size:13px; letter-spacing:.1em; }
  p { color:#7d9bb5; line-height:1.7; }
</style>
</head>
<body>
  <h1>MIDNIGHT GLOBE</h1>
  <p>Choose a version. The site root serves the Canary build.</p>
  <table>
    <tr><th>Version</th><th>Released</th><th>URL</th></tr>
${rows}
  </table>
  <p><a href="https://github.com/sharkpp/midnight-globe/releases">Release notes on GitHub</a></p>
</body>
</html>
`;
mkdirSync(join(root, '_site'), { recursive: true });
writeFileSync(join(root, '_site', 'versions.html'), html);
writeFileSync(join(root, '_site', 'versions.json'),
  JSON.stringify({ canary: 'canary/', latest, versions: tags }, null, 2) + '\n');
console.log(`versions page written (${tags.length} tags, latest=${latest})`);
