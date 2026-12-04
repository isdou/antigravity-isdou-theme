import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BUILTIN_COMPANIONS, DEFAULT_COMPANION_ID } from '../core/daemon/companion-assets.mjs';
import {
  buildCompanionCatalogSummary,
  discoverAllCompanions,
  resolveActiveCompanion
} from '../core/daemon/companion.mjs';
import { applyModuleConfigAction } from '../core/daemon/module-config.mjs';

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));

// 1x1 合法透明 PNG 用于外部宠物包夹具测试
const TINY_VALID_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

test('builtin companion catalog defaults to pixel xiaodou-claude-code and includes all 13 xiaodou variants', () => {
  assert.equal(DEFAULT_COMPANION_ID, 'xiaodou-claude-code');
  assert.equal(BUILTIN_COMPANIONS.length, 13);

  const def = resolveActiveCompanion({});
  assert.equal(def.id, 'xiaodou-claude-code');
  assert.equal(def.renderMode, 'sprite');
  assert.equal(def.columns, 8);
  assert.equal(def.rows, 10);
  assert.ok(def.spritesheetUrl.startsWith('data:image/webp;base64,'));
  assert.equal(def.animations.idle.row, 0);
  assert.equal(def.animations['running-right'].row, 1);
  assert.equal(def.animations.sleep.fps, 0);

  const opencode = resolveActiveCompanion({ companionId: 'xiaodou-opencode' });
  assert.equal(opencode.renderMode, 'jelly');
  assert.equal(opencode.trait, 'quota-tank');
  assert.ok(opencode.gaugeWindow && opencode.gaugeWindow.widthPct > 15);
});

test('discoverAllCompanions loads Codex pet.json (v1 & v2) and rejects path traversal spritesheets', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-pets-'));
  try {
    const userDir = path.join(tmpRoot, 'user');
    const codexPetsDir = path.join(tmpRoot, 'codex-pets');

    // 1. 标准 Codex v2 像素宠物包
    const foxDir = path.join(codexPetsDir, 'robo-fox');
    fs.mkdirSync(foxDir, { recursive: true });
    fs.writeFileSync(
      path.join(foxDir, 'pet.json'),
      JSON.stringify({
        id: 'robo-fox',
        displayName: 'Robo Fox',
        description: 'Glowing terminal fox',
        spriteVersionNumber: 2,
        spritesheetPath: 'spritesheet.png'
      })
    );
    fs.writeFileSync(path.join(foxDir, 'spritesheet.png'), TINY_VALID_PNG);

    // 2. 恶意路径穿越包（必须被拦截忽略）
    const outsideSecret = path.join(tmpRoot, 'outside.png');
    fs.writeFileSync(outsideSecret, TINY_VALID_PNG);
    const evilDir = path.join(codexPetsDir, 'evil-pet');
    fs.mkdirSync(evilDir, { recursive: true });
    fs.writeFileSync(
      path.join(evilDir, 'pet.json'),
      JSON.stringify({
        id: 'evil',
        displayName: 'Evil',
        spritesheetPath: '../outside.png'
      })
    );

    // 3. user/pets 单图果冻自定义伴侣
    const customDir = path.join(userDir, 'pets', 'my-bean');
    fs.mkdirSync(customDir, { recursive: true });
    fs.writeFileSync(path.join(customDir, 'pet.png'), TINY_VALID_PNG);

    const all = discoverAllCompanions({ userDir, codexPetsDir });
    assert.equal(all.length, 15); // 13 builtin + 1 user + 1 codex (evil 被拒绝)
    assert.equal(all.some((x) => x.id === 'codex:evil'), false);

    const fox = resolveActiveCompanion({ userDir, codexPetsDir, companionId: 'codex:robo-fox' });
    assert.equal(fox.name, 'Robo Fox');
    assert.equal(fox.renderMode, 'sprite');
    assert.equal(fox.rows, 11);
    assert.equal(fox.columns, 8);
    assert.ok(fox.spritesheetUrl.startsWith('data:image/png;base64,'));

    const bean = resolveActiveCompanion({ userDir, codexPetsDir, companionId: 'user:my-bean' });
    assert.equal(bean.renderMode, 'jelly');

    // 设置偏好与快照联动
    const rSwitch = applyModuleConfigAction({
      userDir,
      codexPetsDir,
      req: { action: 'setPreference', key: 'companionId', value: 'codex:robo-fox' }
    });
    assert.equal(rSwitch.snapshot.companionId, 'codex:robo-fox');
    assert.equal(rSwitch.snapshot.companions.items.length, 15);

    const rPos = applyModuleConfigAction({
      userDir,
      codexPetsDir,
      req: { action: 'setPreference', key: 'companionOffsetRatio', value: 0.25 }
    });
    assert.equal(rPos.snapshot.companionOffsetRatio, 0.25);

    const rRoam = applyModuleConfigAction({
      userDir,
      codexPetsDir,
      req: { action: 'setPreference', key: 'companionRoaming', value: false }
    });
    assert.equal(rRoam.snapshot.companionRoaming, false);

    const summary = buildCompanionCatalogSummary({ userDir, companionId: 'unknown-missing-id', codexPetsDir });
    assert.equal(summary.activeId, 'xiaodou-claude-code');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('resolveCompanionPoseState prioritizes errors, cross-session approvals, active runs, celebrations and 0fps sleep', () => {
  const rtSrc = fs.readFileSync(path.join(REPO_ROOT, 'core/runtime/66-companion.js'), 'utf8');
  const helperCode = rtSrc.slice(0, rtSrc.indexOf('if (!IS_SWARM_PLUGIN_FRAME'));
  const ctx = {};
  vm.runInNewContext(helperCode + '\nthis.resolve = resolveCompanionPoseState;', ctx);
  const resolve = ctx.resolve;

  assert.equal(resolve({ documentHidden: true, sessionState: 'running' }), 'sleep');
  assert.equal(resolve({ interactKind: 'jumping', interactUntilMs: 2000, now: 1000, sessionState: 'error' }), 'jumping');
  assert.equal(resolve({ sessionState: 'error', approvalCount: 2, now: 1000 }), 'failed');
  assert.equal(resolve({ sessionState: 'idle', approvalCount: 1, now: 1000 }), 'waiting');
  assert.equal(resolve({ sessionState: 'running', approvalCount: 1, now: 1000 }), 'running');
  assert.equal(resolve({ sessionState: 'slow', now: 1000 }), 'waiting');
  assert.equal(resolve({ sessionState: 'idle', celebrateUntilMs: 2500, now: 1500 }), 'review');
  assert.equal(resolve({ sessionState: 'idle', roamDir: 'left', now: 1000 }), 'running-left');
  assert.equal(resolve({ sessionState: 'idle', idleDurationMs: 40000, sleepThresholdMs: 35000, now: 1000 }), 'sleep');
  assert.equal(resolve({ sessionState: 'idle', idleDurationMs: 5000, now: 1000 }), 'idle');
});

test('bundle controller strips companion stylesheet and payload when companion module is toggled off', async () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-comp-bundle-'));
  try {
    for (const entry of ['core', 'user', 'package.json']) {
      fs.cpSync(path.join(REPO_ROOT, entry), path.join(sandbox, entry), { recursive: true });
    }
    const { createBundleController } = await import(pathToFileURL(path.join(sandbox, 'core/daemon/paths.mjs')));
    const ctrl = createBundleController({ hasSqlite: false });
    ctrl.rebuildBundleIfNeeded();
    const onScript = ctrl.getState().cachedInjectScript;
    assert.ok(onScript.includes('#isdou-companion-layer'));
    assert.ok(onScript.includes('"id":"xiaodou-claude-code"'));
    assert.ok(onScript.includes('"id":"xiaodou-opencode"'));
    assert.ok(onScript.includes('"id":"xiaodou-antigravity"'));

    fs.writeFileSync(
      path.join(sandbox, 'user/config.json'),
      JSON.stringify({ enabled: true, modules: { companion: false } })
    );
    ctrl.rebuildBundleIfNeeded();
    const offScript = ctrl.getState().cachedInjectScript;
    assert.ok(!offScript.includes('.isdou-pet-jelly-wrap {'));
    assert.ok(offScript.includes('"companion":null'));
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});
