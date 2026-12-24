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

    // 轻量伴侣偏好（位置与巡游）更新 cachedInjectScript 但不变更 cachedPatchVersion，避免已挂载页面全量重注入闪烁
    fs.writeFileSync(
      path.join(sandbox, 'user/config.json'),
      JSON.stringify({
        enabled: true,
        companionId: 'xiaodou-claude-code',
        companionOffsetRatio: 0.32,
        companionRoaming: true,
        modules: { companion: true }
      })
    );
    ctrl.rebuildBundleIfNeeded();
    const baseVersion = ctrl.getState().cachedPatchVersion;
    assert.ok(ctrl.getState().cachedInjectScript.includes('"offsetRatio":0.32'));

    const futureTime = new Date(Date.now() + 3000);
    const cfgPath = path.join(sandbox, 'user/config.json');
    fs.writeFileSync(
      cfgPath,
      JSON.stringify({
        enabled: true,
        companionId: 'xiaodou-claude-code',
        companionOffsetRatio: 0.74,
        companionRoaming: false,
        modules: { companion: true }
      })
    );
    fs.utimesSync(cfgPath, futureTime, futureTime);
    ctrl.rebuildBundleIfNeeded();
    assert.equal(ctrl.getState().cachedPatchVersion, baseVersion);
    assert.equal(ctrl.getState().activeConfig.companionOffsetRatio, 0.74);
    assert.equal(ctrl.getState().activeConfig.companionRoaming, false);
    assert.ok(ctrl.getState().cachedInjectScript.includes('"offsetRatio":0.74'));
    assert.ok(ctrl.getState().cachedInjectScript.includes('"roaming":false'));

    // 切换伴侣角色 ID 则应当变更 cachedPatchVersion 以热更精灵图资源
    const futureTime2 = new Date(Date.now() + 6000);
    fs.writeFileSync(
      cfgPath,
      JSON.stringify({
        enabled: true,
        companionId: 'xiaodou-opencode',
        companionOffsetRatio: 0.74,
        companionRoaming: false,
        modules: { companion: true }
      })
    );
    fs.utimesSync(cfgPath, futureTime2, futureTime2);
    ctrl.rebuildBundleIfNeeded();
    assert.notEqual(ctrl.getState().cachedPatchVersion, baseVersion);
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('56-project-board hot-reload preserves sidebar row and cached project count without double-cleanup removal', async () => {
  const pbSrc = fs.readFileSync(path.join(REPO_ROOT, 'core/runtime/56-project-board.js'), 'utf8');

  const elementsById = new Map();
  const makeNode = (tag) => {
    const node = {
      tagName: String(tag).toUpperCase(),
      id: '',
      type: '',
      title: '',
      textContent: '',
      parentElement: null,
      children: [],
      _html: '',
      _badgeText: '',
      set innerHTML(v) {
        this._html = String(v);
        const m = this._html.match(/class="pb-sb-count">([^<]*)</);
        this._badgeText = m ? m[1] : '';
      },
      get innerHTML() {
        return this._html;
      },
      setAttribute() {},
      addEventListener() {},
      insertAdjacentElement() {},
      insertBefore(child) {
        child.parentElement = this;
        if (!this.children.includes(child)) this.children.push(child);
        if (child.id) elementsById.set(child.id, child);
      },
      prepend(child) {
        this.insertBefore(child);
      },
      remove() {
        if (this.parentElement) {
          this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
          this.parentElement = null;
        }
        if (this.id && elementsById.get(this.id) === this) {
          elementsById.delete(this.id);
        }
      },
      querySelector(sel) {
        if (sel === '.pb-sb-count') {
          const owner = this;
          return {
            get textContent() {
              return owner._badgeText;
            },
            set textContent(val) {
              owner._badgeText = String(val);
            }
          };
        }
        return null;
      }
    };
    return node;
  };

  const sidebar = makeNode('aside');
  let pendingSummaryReqId = '';
  const windowObj = {
    __ag_cleanup_fns: [],
    __agProjectBoardRequest: (raw) => {
      const parsed = JSON.parse(raw);
      if (parsed.action === 'summary') pendingSummaryReqId = parsed.reqId;
    },
    addEventListener() {},
    removeEventListener() {}
  };
  const documentObj = {
    body: makeNode('body'),
    documentElement: makeNode('html'),
    getElementById: (id) => elementsById.get(id) || null,
    createElement: (tag) => makeNode(tag),
    querySelector: () => null,
    addEventListener() {},
    removeEventListener() {}
  };

  const sandbox = {
    window: windowObj,
    document: documentObj,
    localStorage: { getItem: () => '' },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    CSS: { escape: (s) => String(s) },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval: () => {},
    IS_SWARM_PLUGIN_FRAME: false,
    ENABLED: true,
    MODULES: { projectBoard: true },
    boot: { platform: 'darwin' },
    findConversationSidebar: () => sidebar,
    isConversationSidebarStructure: (el) => el === sidebar,
    findSidebarScrollArea: () => null
  };

  // 第一次注入：创建侧栏行并回填计数 12
  vm.runInNewContext(pbSrc, sandbox);
  const firstRow = elementsById.get('isdou-projectboard-sidebar-row');
  assert.ok(firstRow, '首次注入应创建 #isdou-projectboard-sidebar-row');
  windowObj.__ag_on_project_board_response(pendingSummaryReqId, { ok: true, visibleCount: 12 });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(firstRow._badgeText, '12');
  assert.equal(windowObj.__ag_pb_last_count, 12);

  // 模拟 00-head.js 热重载先执行上一轮 __ag_cleanup_fns，随后再次执行 56-project-board.js
  const prevFns = windowObj.__ag_cleanup_fns.splice(0, windowObj.__ag_cleanup_fns.length);
  for (const fn of prevFns) fn();
  pendingSummaryReqId = '';
  vm.runInNewContext(pbSrc, sandbox);

  const reloadedRow = elementsById.get('isdou-projectboard-sidebar-row');
  assert.ok(reloadedRow, '热重载后新建的 #isdou-projectboard-sidebar-row 不应被尾部旧 prevCleanup 误删');
  assert.equal(reloadedRow._badgeText, '12', '热重载新建侧栏行应同步回填缓存的项目计数，避免 15 秒空白');

  // 清理避免泄露句柄
  for (const fn of windowObj.__ag_cleanup_fns.splice(0)) fn();
});

test('resolvePixelXiaodouOverlays activates 5 easter eggs exclusively for default pixel xiaodou', () => {
  const rtSrc = fs.readFileSync(path.join(REPO_ROOT, 'core/runtime/66-companion.js'), 'utf8');
  const helperCode = rtSrc.slice(0, rtSrc.indexOf('if (!IS_SWARM_PLUGIN_FRAME'));
  const ctx = {};
  vm.runInNewContext(helperCode + '\nthis.resolveOverlays = resolvePixelXiaodouOverlays;', ctx);
  const resolveOverlays = ctx.resolveOverlays;

  // 非默认像素小豆一律不激活彩蛋
  const otherPet = resolveOverlays({
    petId: 'xiaodou-opencode',
    poseState: 'running',
    highEffort: true,
    fireworksUntilMs: 5000,
    hydrationActive: true,
    now: 1000,
    localDate: new Date(2026, 11, 24, 23, 45)
  });
  assert.deepEqual({ ...otherPet }, {
    glasses: false,
    bolt: false,
    extinguisher: false,
    fireworks: false,
    teacup: false,
    nightMoon: false,
    holiday: '',
    needsAnim: false
  });

  // 高推理思考态：戴眼镜 + 圣诞帽饰 + 深夜弯月
  const highThink = resolveOverlays({
    petId: 'xiaodou-claude-code',
    poseState: 'running',
    highEffort: true,
    fastModel: false,
    now: 1000,
    localDate: new Date(2026, 11, 24, 23, 45)
  });
  assert.equal(highThink.glasses, true);
  assert.equal(highThink.bolt, false);
  assert.equal(highThink.holiday, 'christmas');
  assert.equal(highThink.nightMoon, true);

  // 快模型执行态：小闪电，不戴眼镜；普通白天无节日与弯月
  const fastRun = resolveOverlays({
    petId: 'xiaodou-claude-code',
    poseState: 'running',
    highEffort: false,
    fastModel: true,
    now: 1000,
    localDate: new Date(2026, 5, 10, 14, 0)
  });
  assert.equal(fastRun.glasses, false);
  assert.equal(fastRun.bolt, true);
  assert.equal(fastRun.holiday, '');
  assert.equal(fastRun.nightMoon, false);

  // 报错态：举灭火器，且不放烟花和月亮
  const errState = resolveOverlays({
    petId: 'xiaodou-claude-code',
    poseState: 'failed',
    sessionState: 'error',
    fireworksUntilMs: 5000,
    now: 1000,
    localDate: new Date(2026, 11, 25, 1, 10)
  });
  assert.equal(errState.extinguisher, true);
  assert.equal(errState.fireworks, false);
  assert.equal(errState.nightMoon, false);

  // 长任务完工烟花 & 连肝喝水茶杯（空闲态生效，sleep 态自动停动画）
  const idleReward = resolveOverlays({
    petId: 'xiaodou-claude-code',
    poseState: 'idle',
    fireworksUntilMs: 5000,
    hydrationActive: true,
    now: 1000,
    localDate: new Date(2026, 11, 25, 15, 0)
  });
  assert.equal(idleReward.fireworks, true);
  assert.equal(idleReward.teacup, true);
  assert.equal(idleReward.holiday, 'christmas');
  assert.equal(idleReward.needsAnim, true);

  const sleepQuiet = resolveOverlays({
    petId: 'xiaodou-claude-code',
    poseState: 'sleep',
    fireworksUntilMs: 5000,
    hydrationActive: true,
    now: 1000,
    localDate: new Date(2026, 11, 26, 15, 0)
  });
  assert.equal(sleepQuiet.fireworks, false);
  assert.equal(sleepQuiet.teacup, false);
  assert.equal(sleepQuiet.holiday, '');
  assert.equal(sleepQuiet.needsAnim, false);
});
