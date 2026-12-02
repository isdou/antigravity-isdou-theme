import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  applyVersionUpdates,
  compareSemver,
  parseReleaseArgs,
  renderHomebrewFormula,
  resolveNextVersion
} from '../scripts/release.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

test('resolveNextVersion handles patch/minor/major/explicit semver and rejects downgrades', () => {
  assert.equal(resolveNextVersion('0.5.5', 'patch'), '0.5.6');
  assert.equal(resolveNextVersion('0.5.5', 'minor'), '0.6.0');
  assert.equal(resolveNextVersion('0.5.5', 'major'), '1.0.0');
  assert.equal(resolveNextVersion('0.5.5', 'v0.5.9'), '0.5.9');
  assert.equal(compareSemver('0.5.10', '0.5.5') > 0, true);
  assert.throws(() => resolveNextVersion('0.5.5', '0.5.5'), /必须高于/);
  assert.throws(() => resolveNextVersion('0.5.5', '0.5.4'), /必须高于/);
  assert.throws(() => resolveNextVersion('0.5.5', 'badver'), /无效/);
});

test('renderHomebrewFormula produces valid Formula pointing at release ZIP and node@22', () => {
  const hash = 'a'.repeat(64);
  const rb = renderHomebrewFormula({ version: '0.5.6', sha256: hash.toUpperCase() });
  assert.ok(rb.includes('class AntigravityIsdouTheme < Formula'));
  assert.ok(rb.includes('releases/download/v0.5.6/antigravity-isdou-theme-v0.5.6.zip'));
  assert.ok(rb.includes(`sha256 "${hash}"`));
  assert.ok(rb.includes('depends_on "node@22"'));
  assert.ok(rb.includes('antigravity-isdou-theme install --auto-update'));
});

test('applyVersionUpdates updates package.json and bilingual README links consistently', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-rel-bump-'));
  try {
    fs.writeFileSync(
      path.join(tmp, 'package.json'),
      JSON.stringify({ name: 'antigravity-isdou-theme', version: '0.5.5' }, null, 2) + '\n'
    );
    fs.writeFileSync(path.join(tmp, 'README.md'), '<a href="https://example.com">最新正式版 v0.5.5</a>\n');
    fs.writeFileSync(path.join(tmp, 'README.en.md'), '<a href="https://example.com">Latest Release v0.5.5</a>\n');

    const changed = applyVersionUpdates(tmp, '0.5.6');
    assert.deepEqual(changed, ['package.json', 'README.md', 'README.en.md']);
    assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'package.json'), 'utf8')).version, '0.5.6');
    assert.ok(fs.readFileSync(path.join(tmp, 'README.md'), 'utf8').includes('最新正式版 v0.5.6'));
    assert.ok(fs.readFileSync(path.join(tmp, 'README.en.md'), 'utf8').includes('Latest Release v0.5.6'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('parseReleaseArgs parses flags and release CLI --help exits cleanly', () => {
  const opts = parseReleaseArgs(['--dry-run', '--skip-npm', '--otp=654321', 'patch']);
  assert.equal(opts.dryRun, true);
  assert.equal(opts.skipNpm, true);
  assert.equal(opts.otp, '654321');
  assert.equal(opts.spec, 'patch');

  const helpRun = spawnSync(process.execPath, [path.join(REPO_ROOT, 'scripts/release.mjs'), '--help'], {
    encoding: 'utf8'
  });
  assert.equal(helpRun.status, 0);
  assert.ok(helpRun.stdout.includes('npm run release'));
});
