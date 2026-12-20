// Assembles the publishable site into _site/:
//   /            Canary (latest main)
//   /canary/     same Canary build
//   /latest/     newest version tag
//   /vX.Y.Z/     each tagged release
//   /versions.html, /versions.json
// Shared by GitHub Pages (.github/workflows/pages.yml) and Cloudflare
// Workers Static Assets (wrangler.jsonc: assets.directory = ./_site).
// Needs git history + tags (CI: fetch-depth: 0).
import { execFileSync, execSync } from 'node:child_process';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync,
  rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = join(root, '_site');
const git = (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

// build.mjs writes index.html at the repo root; keep the committed
// (dev) build intact after assembling versioned copies.
const originalIndex = existsSync(join(root, 'index.html'))
  ? readFileSync(join(root, 'index.html')) : null;

function buildIndex(dir, version) {
  execFileSync('node', ['tools/build.mjs'], {
    cwd: dir, stdio: 'inherit',
    env: { ...process.env, APP_VERSION: version },
  });
  return readFileSync(join(dir, 'index.html'));
}

try {
  rmSync(site, { recursive: true, force: true });
  mkdirSync(join(site, 'canary'), { recursive: true });

  const canaryVersion = `canary-${git(['rev-parse', '--short', 'HEAD'])}`;
  const canary = buildIndex(root, canaryVersion);
  writeFileSync(join(site, 'index.html'), canary);
  writeFileSync(join(site, 'canary', 'index.html'), canary);
  console.log(`canary: ${canaryVersion}`);

  const tags = git(['tag', '-l', 'v*', '--sort=v:refname'])
    .split('\n').filter(Boolean);
  for (const tag of tags) {
    const tmp = mkdtempSync(join(tmpdir(), 'mg-release-'));
    try {
      execSync(`git archive ${tag} | tar -x -C ${tmp}`, { cwd: root });
      mkdirSync(join(site, tag), { recursive: true });
      const html = existsSync(join(tmp, 'tools', 'build.mjs'))
        ? buildIndex(tmp, tag)
        : readFileSync(join(tmp, 'index.html'));
      writeFileSync(join(site, tag, 'index.html'), html);
      console.log(`release: ${tag}`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  const latest = tags[tags.length - 1];
  if (latest) {
    mkdirSync(join(site, 'latest'), { recursive: true });
    copyFileSync(join(site, latest, 'index.html'),
      join(site, 'latest', 'index.html'));
  }

  const dated = git(['for-each-ref', 'refs/tags/v*', '--sort=v:refname',
    '--format=%(refname:short)=%(taggerdate:short)'])
    .split('\n').filter(Boolean);
  execFileSync('node', ['tools/versions-page.mjs', ...dated],
    { cwd: root, stdio: 'inherit' });
  console.log(`site assembled in _site/ (${tags.length} tags, latest=${latest || 'none'})`);
} finally {
  if (originalIndex) writeFileSync(join(root, 'index.html'), originalIndex);
}
