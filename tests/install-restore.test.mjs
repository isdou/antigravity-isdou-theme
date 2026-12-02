import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ensureArgvRemoteDebugging, restoreArgvRemoteDebugging } from '../core/installer/env.mjs';
import { ensureCdpLaunchers, removeCdpLaunchers } from '../core/installer/cdp-launch.mjs';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'theme-install-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  t.mock.method(os, 'homedir', () => root);
  return root;
}

test('argv restore preserves pre-existing settings, comments and edits across reinstalls', t => {
  const root = fixture(t);
  const stable = path.join(root, '.antigravity', 'argv.json');
  const insiders = path.join(root, '.antigravity-insiders', 'argv.json');
  for (const file of [stable, insiders]) fs.mkdirSync(path.dirname(file), { recursive: true });
  const before = '{\n  // keep my settings\n  "locale": "en"\n}\n';
  const other = '{"remote-debugging-port":9300}';
  fs.writeFileSync(stable, before);
  fs.writeFileSync(insiders, other);
  ensureArgvRemoteDebugging(); ensureArgvRemoteDebugging(); restoreArgvRemoteDebugging();
  assert.equal(fs.readFileSync(stable, 'utf8'), before);
  assert.equal(fs.readFileSync(insiders, 'utf8'), other);
  ensureArgvRemoteDebugging();
  fs.writeFileSync(stable, '{"locale":"zh","remote-debugging-port":9222}');
  restoreArgvRemoteDebugging();
  assert.deepEqual(JSON.parse(fs.readFileSync(stable)), { locale: 'zh' });
  ensureArgvRemoteDebugging();
  fs.writeFileSync(stable, '{"locale":"zh","remote-debugging-port":9456}');
  restoreArgvRemoteDebugging();
  assert.equal(JSON.parse(fs.readFileSync(stable))['remote-debugging-port'], 9456);
  fs.unlinkSync(stable);
  ensureArgvRemoteDebugging('stable');
  restoreArgvRemoteDebugging(); restoreArgvRemoteDebugging();
  assert.equal(fs.existsSync(stable), false);
});

test('Linux restores user launchers and retains later desktop edits and pre-existing flags', t => {
  const root = fixture(t);
  const descriptor = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { ...descriptor, value: 'linux' });
  t.after(() => Object.defineProperty(process, 'platform', descriptor));
  const dir = path.join(root, '.local/share/applications');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'antigravity.desktop');
  const before = '[Desktop Entry]\nName=My AG\nExec=agy --profile work\n[Desktop Action Old]\nExec=agy --remote-debugging-port=0\n';
  fs.writeFileSync(file, before);
  ensureCdpLaunchers('stable'); ensureCdpLaunchers('stable'); removeCdpLaunchers();
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  ensureCdpLaunchers('stable');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('Name=My AG', 'Name=Renamed'));
  removeCdpLaunchers();
  assert.equal(fs.readFileSync(file, 'utf8'), before.replace('My AG', 'Renamed'));
  const legacy = '# X-Antigravity-Codex-Theme=1\n' + before;
  fs.writeFileSync(file, legacy);
  removeCdpLaunchers();
  assert.equal(fs.readFileSync(file, 'utf8'), legacy);
});
