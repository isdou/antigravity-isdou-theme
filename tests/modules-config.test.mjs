import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { applyModuleConfigAction, buildModuleSnapshot, discoverUserExtensions } from '../core/daemon/module-config.mjs';

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));

test('applyModuleConfigAction toggles individual modules, presets, master switch, and preserves extra config keys', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-modcfg-'));
  try {
    const cfgPath = path.join(tmpDir, 'config.json');
    fs.writeFileSync(
      cfgPath,
      JSON.stringify(
        {
          enabled: true,
          channel: 'insiders',
          preset: 'linear-dark',
          contextLimit: 256000,
          assetLibraryDir: '~/custom-assets',
          modules: { theme: true }
        },
        null,
        2
      )
    );

    const r1 = applyModuleConfigAction({
      userDir: tmpDir,
      req: { action: 'toggleModule', key: 'promptSuggestions', value: false }
    });
    assert.equal(r1.changed, true);
    assert.equal(r1.snapshot.modules.promptSuggestions, false);
    assert.equal(r1.snapshot.modules.assetLibrary, true);

    const saved1 = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    assert.equal(saved1.channel, 'insiders');
    assert.equal(saved1.preset, 'linear-dark');
    assert.equal(saved1.assetLibraryDir, '~/custom-assets');
    assert.equal(saved1.modules.promptSuggestions, false);

    const rCore = applyModuleConfigAction({
      userDir: tmpDir,
      req: { action: 'setModulesBulk', mode: 'core' }
    });
    assert.equal(rCore.snapshot.modules.theme, true);
    assert.equal(rCore.snapshot.modules.deadlockHealer, true);
    assert.equal(rCore.snapshot.modules.worktreeCleaner, false);
    assert.equal(rCore.snapshot.modules.assetLibrary, false);

    const rPaused = applyModuleConfigAction({
      userDir: tmpDir,
      req: { action: 'setGlobalEnabled', value: false }
    });
    assert.equal(rPaused.snapshot.enabled, false);

    const rReset = applyModuleConfigAction({
      userDir: tmpDir,
      req: { action: 'setModulesBulk', mode: 'reset' }
    });
    assert.equal(rReset.snapshot.enabled, true);
    assert.equal(rReset.snapshot.modules.assetLibrary, true);
    assert.equal(rReset.snapshot.modules.composerBar, true);

    const rPrefLayout = applyModuleConfigAction({
      userDir: tmpDir,
      req: { action: 'setPreference', key: 'telemetryLayout', value: 'detailed' }
    });
    assert.equal(rPrefLayout.snapshot.telemetryLayout, 'detailed');

    const rPrefCache = applyModuleConfigAction({
      userDir: tmpDir,
      req: { action: 'setPreference', key: 'telemetryCacheMode', value: 'step' }
    });
    assert.equal(rPrefCache.snapshot.telemetryCacheMode, 'step');

    const rPrefModel = applyModuleConfigAction({
      userDir: tmpDir,
      req: { action: 'setPreference', key: 'promptSuggestionModel', value: 'claude-sonnet-4-6' }
    });
    assert.equal(rPrefModel.snapshot.promptSuggestionModel, 'claude-sonnet-4-6');

    const defaultQuotaSource = buildModuleSnapshot({ userDir: tmpDir });
    assert.equal(defaultQuotaSource.quotaSource, 'official');
    assert.equal(defaultQuotaSource.sidebarLayout, 'rail');
    const rPrefSidebarLayout = applyModuleConfigAction({
      userDir: tmpDir,
      req: { action: 'setPreference', key: 'sidebarLayout', value: 'classic' }
    });
    assert.equal(rPrefSidebarLayout.snapshot.sidebarLayout, 'classic');
    const rPrefQuotaSource = applyModuleConfigAction({
      userDir: tmpDir,
      req: { action: 'setPreference', key: 'quotaSource', value: 'magpie' }
    });
    assert.equal(rPrefQuotaSource.snapshot.quotaSource, 'magpie');

    const rPrefAuto = applyModuleConfigAction({
      userDir: tmpDir,
      req: { action: 'setPreference', key: 'autoUpdate', value: true }
    });
    assert.equal(rPrefAuto.snapshot.autoUpdate, true);

    const saved2 = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    assert.equal(saved2.telemetryLayout, 'detailed');
    assert.equal(saved2.telemetryCacheMode, 'step');
    assert.equal(saved2.promptSuggestionModel, 'claude-sonnet-4-6');
    assert.equal(saved2.quotaSource, 'magpie');
    assert.equal(saved2.autoUpdate, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('discoverUserExtensions and toggleExtension manage user/extensions disabledExtensions cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-extcfg-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'config.json'), JSON.stringify({ enabled: true }));
    const extA = path.join(tmpDir, 'extensions', 'alpha');
    const extB = path.join(tmpDir, 'extensions', 'beta');
    fs.mkdirSync(extA, { recursive: true });
    fs.mkdirSync(extB, { recursive: true });
    fs.writeFileSync(path.join(extA, 'manifest.json'), JSON.stringify({ name: 'Alpha Plugin', version: '1.0.0' }));
    fs.writeFileSync(path.join(extA, 'runtime.js'), 'void 0;');
    fs.writeFileSync(path.join(extB, 'style.css'), ':root{}');

    const initial = discoverUserExtensions(tmpDir, []);
    assert.equal(initial.length, 2);
    assert.deepEqual(initial[0], {
      id: 'alpha',
      name: 'Alpha Plugin',
      version: '1.0.0',
      enabled: true,
      hasCss: false,
      hasJs: true,
      hasDaemon: false
    });

    const toggledOff = applyModuleConfigAction({
      userDir: tmpDir,
      req: { action: 'toggleExtension', extId: 'alpha', value: false }
    });
    assert.deepEqual(toggledOff.snapshot.disabledExtensions, ['alpha']);
    assert.equal(toggledOff.snapshot.extensions.find((e) => e.id === 'alpha')?.enabled, false);

    const toggledOn = applyModuleConfigAction({
      userDir: tmpDir,
      req: { action: 'toggleExtension', extId: 'alpha', value: true }
    });
    assert.deepEqual(toggledOn.snapshot.disabledExtensions, []);
    assert.equal(buildModuleSnapshot({ userDir: tmpDir }).extensions[0].enabled, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('bundle controller hot-gates optional CSS modules while preserving module-manager UI', async () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-bundle-'));
  try {
    for (const entry of ['core', 'user', 'package.json']) {
      fs.cpSync(path.join(REPO_ROOT, entry), path.join(sandbox, entry), { recursive: true });
    }
    const { createBundleController } = await import(pathToFileURL(path.join(sandbox, 'core/daemon/paths.mjs')));
    const ctrl = createBundleController({ hasSqlite: false });
    ctrl.rebuildBundleIfNeeded(true);
    const fullState = ctrl.getState();
    assert.ok(fullState.cachedInjectScript.includes('--mm-bg:'));
    assert.ok(fullState.cachedInjectScript.includes('--al-bg:'));
    assert.ok(fullState.cachedInjectScript.includes('.isdou-usage-badge'));
    assert.ok(fullState.cachedInjectScript.includes('data-mm-star="1"'));
    assert.ok(fullState.cachedInjectScript.includes('github.com/isdou/antigravity-isdou-theme'));

    fs.writeFileSync(
      path.join(sandbox, 'user/config.json'),
      JSON.stringify({
        enabled: true,
        modules: { theme: false, assetLibrary: false, composerBar: true }
      })
    );
    ctrl.rebuildBundleIfNeeded(true);
    const trimmedState = ctrl.getState();
    assert.notEqual(trimmedState.cachedPatchVersion, fullState.cachedPatchVersion);
    assert.equal(trimmedState.activeConfig.modules.assetLibrary, false);
    assert.equal(trimmedState.activeConfig.modules.theme, false);
    assert.ok(trimmedState.cachedInjectScript.includes('--mm-bg:'));
    assert.ok(trimmedState.cachedInjectScript.includes('.isdou-usage-badge'));
    assert.ok(!trimmedState.cachedInjectScript.includes('--al-bg:'));
    assert.ok(!trimmedState.cachedInjectScript.includes('Daylight & Obsidian Dark'));

    fs.writeFileSync(
      path.join(sandbox, 'user/config.json'),
      JSON.stringify({
        enabled: true,
        quotaSource: 'magpie',
        modules: { theme: false, assetLibrary: false, composerBar: true }
      })
    );
    ctrl.rebuildBundleIfNeeded(true);
    const magpieState = ctrl.getState();
    assert.notEqual(magpieState.cachedPatchVersion, trimmedState.cachedPatchVersion);
    assert.equal(magpieState.activeConfig.quotaSource, 'magpie');
    assert.ok(magpieState.cachedInjectScript.includes('"quotaSource":"magpie"'));
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('stylesheets contain no self-referential CSS custom property cycles', () => {
  const stylesDir = path.join(REPO_ROOT, 'core/styles');
  const cycles = [];
  for (const name of fs.readdirSync(stylesDir).filter((n) => n.endsWith('.css')).sort()) {
    const lines = fs.readFileSync(path.join(stylesDir, name), 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      const m = line.match(/^\s*(--[a-zA-Z0-9_-]+)\s*:\s*var\(\s*(--[a-zA-Z0-9_-]+)/);
      if (m && m[1] === m[2]) cycles.push(`${name}:${idx + 1} ${m[1]}`);
    });
  }
  assert.deepEqual(cycles, []);
});

test('theme tokens preserve host inline --primary accent customization', () => {
  const tokensCss = fs.readFileSync(path.join(REPO_ROOT, 'core/styles/00-tokens.css'), 'utf8');
  assert.equal(/--primary\s*:[^;]*!important/.test(tokensCss), false);
  assert.ok(/--isdou-accent\s*:\s*var\(--primary/.test(tokensCss));
});
