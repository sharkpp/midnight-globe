// Prints release notes for a version tag: the CHANGELOG section for that
// version, plus the commit list since the previous version tag.
// Usage: node tools/release-notes.mjs v1.5.0
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tag = process.argv[2];
if (!tag) { console.error('usage: release-notes.mjs <tag>'); process.exit(1); }
const version = tag.replace(/^v/, '');

const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
const sectionRe = new RegExp(
  `^## \\[${version.replace(/\./g, '\\.')}\\][^\\n]*\\n([\\s\\S]*?)(?=^## \\[|\\Z)`, 'm');
const match = changelog.match(sectionRe);
let notes = match ? match[1].trim() : '';
if (!notes) notes = `MIDNIGHT GLOBE ${tag}`;

const tags = execSync("git tag -l 'v*' --sort=v:refname", { cwd: root })
  .toString().trim().split('\n').filter(Boolean);
const idx = tags.indexOf(tag);
const prev = idx > 0 ? tags[idx - 1] : null;
const range = prev ? `${prev}..${tag}` : tag;
let commits = '';
try {
  commits = execSync(`git log ${range} --pretty=format:'- %s (%h)'`, { cwd: root })
    .toString().trim();
} catch { /* tag not fetched yet */ }

console.log(`## What's changed in ${tag}\n`);
console.log(notes);
if (commits) {
  console.log(`\n## Commits since ${prev || 'the beginning'}\n`);
  console.log(commits);
}
console.log(`\nLive: https://sharkpp.github.io/midnight-globe/${tag}/`);
