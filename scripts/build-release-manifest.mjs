#!/usr/bin/env node
/**
 * Generate dist/latest.json for the edge update worker.
 *
 * The worker fetches this asset through GitHub's release/latest/download URL,
 * so it never needs a GitHub API token or hits the anonymous API rate limit.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = String(process.argv[2] || '').trim();
if (!/^v\d+\.\d+\.\d+$/.test(tag)) {
  console.error('usage: node scripts/build-release-manifest.mjs vX.Y.Z');
  process.exit(1);
}

const assets = [
  `antigravity-isdou-theme-${tag}.zip`,
  'theme-update.json'
].map((name) => {
  const file = path.join(root, 'dist', name);
  const bytes = fs.readFileSync(file);
  return {
    name,
    state: 'uploaded',
    size: bytes.length,
    digest: 'sha256:' + createHash('sha256').update(bytes).digest('hex')
  };
});

const manifest = {
  tag_name: tag,
  name: tag,
  draft: false,
  prerelease: false,
  published_at: new Date().toISOString(),
  assets
};

const out = path.join(root, 'dist', 'latest.json');
fs.writeFileSync(out, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log(`[release] wrote ${path.relative(root, out)} (${assets.length} assets)`);
