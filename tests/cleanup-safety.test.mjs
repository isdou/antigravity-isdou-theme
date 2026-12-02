import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createWorktreeCleanerEngine } from '../core/daemon/worktree-cleaner.mjs';

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'theme-cleanup-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  t.mock.method(os, 'homedir', () => root);
  return root;
}

test('SkillDex compares all files, archives identical copies, and protects symlink targets', async t => {
  const root = fixture(t);
  const { createSkillDexEngine } = await import('../core/daemon/skilldex.mjs');
  const shared = path.join(root, '.agents/skills');
  const local = path.join(root, '.gemini/config/skills');
  const parts = ['different-script', 'different-doc', 'identical', 'linked'];
  for (const name of parts) {
    for (const dir of [local, shared]) {
      if (name === 'linked' && dir === shared) {
        fs.symlinkSync(path.join(local, name), path.join(shared, name), process.platform === 'win32' ? 'junction' : 'dir');
        continue;
      }
      const folder = path.join(dir, name);
      fs.mkdirSync(path.join(folder, 'scripts'), { recursive: true });
      fs.writeFileSync(path.join(folder, 'SKILL.md'), name === 'different-doc' ? dir : name);
      fs.writeFileSync(path.join(folder, 'scripts', 'tool.txt'), name === 'different-script' ? dir : 'same script');
    }
  }
  const engine = createSkillDexEngine();
  const snap = await engine.handleRequest({ action: 'snapshot' });
  for (const group of snap.duplicates) {
    const result = await engine.handleRequest({ action: 'resolveDuplicate', groupId: group.id });
    if (group.id.startsWith('different')) {
      assert.equal(group.canDeduplicate, false);
      assert.equal(result.ok, false);
      for (const dir of [shared, local]) assert.ok(fs.existsSync(path.join(dir, group.id, 'SKILL.md')));
    } else {
      assert.equal(result.ok, true);
      assert.equal(result.removed, 1);
    }
  }
  assert.equal(snap.duplicates.length, 4);
  assert.ok(fs.existsSync(path.join(local, 'linked/SKILL.md')));
  assert.ok(fs.existsSync(path.join(shared, 'identical/SKILL.md')));
  const archived = path.join(local, '../skills-archive/identical');
  assert.equal(fs.readFileSync(path.join(archived, 'scripts/tool.txt'), 'utf8'), 'same script');
  assert.equal((await engine.handleRequest({ action: 'restore', folderPath: archived })).ok, true);
  fs.renameSync(local, local + '-saved');
  fs.symlinkSync(shared, local, process.platform === 'win32' ? 'junction' : 'dir');
  const aliases = await engine.handleRequest({ action: 'resolveDuplicate', groupId: 'identical' });
  assert.equal(aliases.removed, 0);
  assert.ok(fs.existsSync(path.join(shared, 'identical/SKILL.md')));
});

test('worktree cleanup rechecks reachability, registration, and tracked cache contents at action time', async t => {
  const root = fixture(t);
  const primary = path.join(root, 'Projects/sample');
  fs.mkdirSync(primary, { recursive: true });
  const git = (cwd, ...args) => execFileSync('git', [
    '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false',
    '-c', 'core.hooksPath=' + path.join(root, 'no-hooks'), '-C', cwd, ...args
  ], { stdio: 'pipe', encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: '1' } }).trim();
  git(primary, 'init', '-b', 'main');
  fs.mkdirSync(path.join(primary, 'build'));
  fs.writeFileSync(path.join(primary, 'build/input.txt'), 'committed');
  fs.writeFileSync(path.join(primary, '.gitignore'), 'dist/\nnode_modules/\n');
  git(primary, 'add', '.');
  git(primary, 'commit', '-m', 'base');
  git(primary, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  const wt = path.join(root, 'checkout');
  git(primary, 'worktree', 'add', '--detach', wt);
  const bin = path.join(root, 'trash');
  fs.mkdirSync(bin);
  const engine = createWorktreeCleanerEngine({ trash: async file => fs.renameSync(file, path.join(bin, path.basename(file))) });
  const act = (action, fields = {}) => engine.handleRequest({ action, ...fields });
  for (const dir of ['dist', 'node_modules']) fs.mkdirSync(path.join(wt, dir));
  let scan = await act('scan');
  assert.equal(scan.items[0].status, 'safe');
  assert.deepEqual(scan.items[0].caches.map(c => c.name).sort(), ['dist', 'node_modules']);
  fs.writeFileSync(path.join(wt, 'build/input.txt'), 'uncommitted edits');
  fs.writeFileSync(path.join(wt, 'dist/version.txt'), 'newly tracked');
  git(wt, 'add', '-f', 'dist/version.txt');
  const slim = await act('slim', { path: wt });
  assert.equal(slim.count, 1);
  assert.ok(fs.existsSync(path.join(bin, 'node_modules')));
  assert.equal(fs.readFileSync(path.join(wt, 'build/input.txt'), 'utf8'), 'uncommitted edits');
  assert.ok(fs.existsSync(path.join(wt, 'dist/version.txt')));
  git(wt, 'commit', '-am', 'detached work');
  scan = await act('scan');
  assert.equal(scan.items[0].status, 'unpushed');
  assert.equal(scan.items[0].unpushedCount, 1);
  await assert.rejects(act('remove', { paths: [wt], expectedStatus: 'unpushed' }));
  git(primary, 'update-ref', 'refs/remotes/origin/saved', git(wt, 'rev-parse', 'HEAD'));
  scan = await act('scan');
  assert.equal(scan.items[0].status, 'safe');
  fs.writeFileSync(path.join(wt, 'note.txt'), 'created after scan');
  const bulk = await act('remove', { paths: [wt], safeOnly: true });
  assert.equal(bulk.removed, 0);
  assert.equal(bulk.skipped.length, 1);
  fs.unlinkSync(path.join(wt, 'note.txt'));
  await act('scan');
  const offline = path.join(root, 'offline');
  git(primary, 'worktree', 'add', '--detach', offline);
  fs.renameSync(offline, offline + '-unmounted');
  assert.equal((await act('remove', { paths: [wt], safeOnly: true })).removed, 1);
  assert.ok(git(primary, 'worktree', 'list', '--porcelain').includes(offline));
  assert.ok(fs.existsSync(path.join(bin, 'checkout/build/input.txt')));
});
