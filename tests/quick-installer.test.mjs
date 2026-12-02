import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

test('quick install scripts stay syntax-valid and mirrored in docs/', () => {
  const shRoot = fs.readFileSync(path.join(REPO_ROOT, 'install.sh'), 'utf8');
  const shDocs = fs.readFileSync(path.join(REPO_ROOT, 'docs/install.sh'), 'utf8');
  assert.equal(shDocs, shRoot, 'docs/install.sh 应与根目录 install.sh 保持完全一致');

  const psRoot = fs.readFileSync(path.join(REPO_ROOT, 'install.ps1'), 'utf8');
  const psDocs = fs.readFileSync(path.join(REPO_ROOT, 'docs/install.ps1'), 'utf8');
  assert.equal(psDocs, psRoot, 'docs/install.ps1 应与根目录 install.ps1 保持完全一致');

  if (process.platform !== 'win32') {
    const chk = spawnSync('/bin/bash', ['-n', path.join(REPO_ROOT, 'install.sh')], { encoding: 'utf8' });
    assert.equal(chk.status, 0, `install.sh 语法错误: ${chk.stderr}`);
  }
});

test('package.json defines CLI bin and excludes heavy docs assets from npm tarball', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.bin?.['antigravity-isdou-theme'], './install.mjs');
  assert.ok(Array.isArray(pkg.files));
  for (const required of ['install.mjs', 'core/', 'user/', 'README.md', 'README.en.md']) {
    assert.ok(pkg.files.includes(required), `package.json files 缺少 ${required}`);
  }
  assert.equal(pkg.files.some((f) => f.startsWith('docs')), false);
});

test('install.mjs supports --help and recognizes install-intent flags cleanly', () => {
  const helpRun = spawnSync(process.execPath, [path.join(REPO_ROOT, 'install.mjs'), '--help'], {
    encoding: 'utf8'
  });
  assert.equal(helpRun.status, 0);
  assert.ok(helpRun.stdout.includes('antigravity-isdou-theme install --auto-update'));
  assert.ok(helpRun.stdout.includes('--dark'));

  const installSrc = fs.readFileSync(path.join(REPO_ROOT, 'install.mjs'), 'utf8');
  assert.ok(installSrc.includes('INSTALL_INTENT_FLAGS'));
  assert.ok(installSrc.includes('verifyCoreIntegrity(__dirname).ok'));
});

test('verifyCoreIntegrity validates built core tree without mutating read-only files', async () => {
  const { buildManifest, verifyCoreIntegrity } = await import('../core/installer/manifest.mjs');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-ro-pkg-'));
  try {
    fs.cpSync(path.join(REPO_ROOT, 'core'), path.join(tmp, 'core'), { recursive: true });
    fs.copyFileSync(path.join(REPO_ROOT, 'install.mjs'), path.join(tmp, 'install.mjs'));
    fs.copyFileSync(path.join(REPO_ROOT, 'package.json'), path.join(tmp, 'package.json'));
    buildManifest(tmp);
    fs.chmodSync(path.join(tmp, 'core', 'manifest.json'), 0o444);
    fs.chmodSync(path.join(tmp, 'core'), 0o555);
    const check = verifyCoreIntegrity(tmp);
    assert.equal(check.ok, true);
  } finally {
    try {
      fs.chmodSync(path.join(tmp, 'core'), 0o755);
      fs.chmodSync(path.join(tmp, 'core', 'manifest.json'), 0o644);
    } catch {}
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
