// Regenerates the version table in README.md (between the
// <!-- versions:start --> and <!-- versions:end --> markers) from the
// version tags and their dates. Run after tagging a release, before
// committing, so the table stays current.
// Usage: node tools/update-readme-versions.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const base = 'https://sharkpp.github.io/midnight-globe';

const out = execSync(
  "git for-each-ref refs/tags/v* --sort=-v:refname " +
  "--format='%(refname:short) %(taggerdate:short) %(creatordate:short)'",
  { cwd: root }).toString().trim();
const tags = out ? out.split('\n').map((line) => {
  const [tag, tagger, creator] = line.split(' ');
  return { tag, date: tagger || creator };
}) : [];
const latest = tags.length ? tags[0] : null;

const rows = [
  `| Canary | main の最新（随時更新） | [開く](${base}/canary/) |`,
  ...(latest
    ? [`| latest（${latest.tag}） | ${latest.date} | [開く](${base}/latest/) |`]
    : []),
  ...tags.map(({ tag, date }) =>
    `| ${tag} | ${date} | [開く](${base}/${tag}/) |`),
];
const table = [
  '| バージョン | リリース日 | 公開URL |',
  '|---|---|---|',
  ...rows,
].join('\n');

const readmePath = join(root, 'README.md');
const readme = readFileSync(readmePath, 'utf8');
const replaced = readme.replace(
  /<!-- versions:start -->[\s\S]*?<!-- versions:end -->/,
  `<!-- versions:start -->\n${table}\n<!-- versions:end -->`);
if (replaced === readme && !readme.includes(table)) {
  console.error('version markers not found in README.md');
  process.exit(1);
}
writeFileSync(readmePath, replaced);
console.log(`README version table updated (${tags.length} tags)`);
