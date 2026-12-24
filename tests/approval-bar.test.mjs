import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));

function loadApprovalBarHelpers() {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'core/runtime/67-approval-bar.js'), 'utf8');
  const helperCode = src.slice(0, src.indexOf('if (!IS_SWARM_PLUGIN_FRAME'));
  const ctx = {};
  vm.runInNewContext(
    helperCode +
      '\nthis.exports = { extractPendingApprovalDetail, detectInlineApprovalCapability, resolveApprovalActionMode, computeApprovalBarGeometry };',
    ctx
  );
  return ctx.exports;
}

test('extractPendingApprovalDetail extracts readable commands, tools, and safely blocks blind approvals', () => {
  const { extractPendingApprovalDetail, detectInlineApprovalCapability, resolveApprovalActionMode } =
    loadApprovalBarHelpers();

  const cmdDetail = extractPendingApprovalDetail({
    cid: 'c1',
    state: 'approval',
    waitingSteps: [{ stepIndex: 14, runCommand: { commandLine: 'npm run build && npm test' } }]
  });
  assert.equal(cmdDetail.kind, 'command');
  assert.equal(cmdDetail.isCode, true);
  assert.equal(cmdDetail.hasReadableAction, true);
  assert.equal(cmdDetail.hasStepRef, true);
  assert.equal(cmdDetail.stepIndex, 14);
  assert.equal(cmdDetail.actionText, 'npm run build && npm test');

  const toolDetail = extractPendingApprovalDetail({
    cid: 'c2',
    state: 'approval',
    waitingSteps: [{ id: 'step-9', toolName: 'write_file', filePath: 'src/app.ts' }]
  });
  assert.equal(toolDetail.kind, 'tool');
  assert.equal(toolDetail.hasReadableAction, true);
  assert.equal(toolDetail.hasStepRef, true);
  assert.equal(toolDetail.actionText, 'write_file: src/app.ts');

  // 缺可读详情时绝不允许原地盲批
  const opaqueDetail = extractPendingApprovalDetail({
    cid: 'c3',
    state: 'approval',
    waitingSteps: [{ stepIndex: 3 }]
  });
  assert.equal(opaqueDetail.hasReadableAction, false);

  // openCardCount 问答卡不可原地盲批
  const inputDetail = extractPendingApprovalDetail({
    cid: 'c4',
    state: 'input',
    openCardCount: 1,
    waitingSteps: []
  });
  assert.equal(inputDetail.kind, 'input');
  assert.equal(inputDetail.hasReadableAction, false);

  const supportedCap = detectInlineApprovalCapability({ handleCascadeUserInteraction: async () => {} });
  const unsupportedCap = detectInlineApprovalCapability({ forkConversation: async () => {} });
  assert.equal(supportedCap.supported, true);
  assert.equal(unsupportedCap.supported, false);

  assert.equal(resolveApprovalActionMode({ detail: cmdDetail, capability: supportedCap }), 'inline');
  assert.equal(resolveApprovalActionMode({ detail: toolDetail, capability: supportedCap }), 'inline');
  assert.equal(resolveApprovalActionMode({ detail: cmdDetail, capability: unsupportedCap }), 'jump');
  assert.equal(resolveApprovalActionMode({ detail: opaqueDetail, capability: supportedCap }), 'jump');
  assert.equal(resolveApprovalActionMode({ detail: inputDetail, capability: supportedCap }), 'jump');
  assert.equal(resolveApprovalActionMode({ detail: cmdDetail, capability: supportedCap, downgraded: true }), 'jump');
});

test('computeApprovalBarGeometry docks directly above composer and yields space to companion on either side', () => {
  const { computeApprovalBarGeometry } = loadApprovalBarHelpers();

  const composerRect = { left: 300, right: 1000, top: 760, bottom: 860, width: 700, height: 100 };

  // 小豆在输入框右侧（默认 xRatio=0.88）时，悬浮条右侧自动让位给小豆
  const rightPetGeo = computeApprovalBarGeometry({
    composerRect,
    companionRect: { left: 930, right: 974, top: 715, bottom: 763, width: 44, height: 48 },
    viewportWidth: 1440,
    barHeight: 36
  });
  assert.equal(rightPetGeo.visible, true);
  assert.equal(rightPetGeo.left, 306);
  assert.equal(rightPetGeo.left + rightPetGeo.width, 922);
  assert.equal(rightPetGeo.top, 716);

  // 小豆被拖到输入框左侧时，悬浮条左侧自动让位给小豆
  const leftPetGeo = computeApprovalBarGeometry({
    composerRect,
    companionRect: { left: 320, right: 364, top: 715, bottom: 763, width: 44, height: 48 },
    viewportWidth: 1440,
    barHeight: 36
  });
  assert.equal(leftPetGeo.visible, true);
  assert.equal(leftPetGeo.left, 372);
  assert.equal(leftPetGeo.left + leftPetGeo.width, 994);

  // 未开启伴侣时铺满输入框上方（留 6px 边衬）
  const soloGeo = computeApprovalBarGeometry({
    composerRect,
    companionRect: null,
    viewportWidth: 1440,
    barHeight: 36
  });
  assert.equal(soloGeo.visible, true);
  assert.equal(soloGeo.left, 306);
  assert.equal(soloGeo.width, 688);
});

test('bundle controller strips 34-approval-bar.css when approvalBar module is disabled', async () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-apb-bundle-'));
  try {
    for (const entry of ['core', 'user', 'package.json']) {
      fs.cpSync(path.join(REPO_ROOT, entry), path.join(sandbox, entry), { recursive: true });
    }
    const { createBundleController } = await import(pathToFileURL(path.join(sandbox, 'core/daemon/paths.mjs')));
    const ctrl = createBundleController({ hasSqlite: false });
    ctrl.rebuildBundleIfNeeded();
    assert.ok(ctrl.getState().cachedInjectScript.includes('#isdou-approval-bar'));

    fs.writeFileSync(
      path.join(sandbox, 'user/config.json'),
      JSON.stringify({ enabled: true, modules: { approvalBar: false } })
    );
    ctrl.rebuildBundleIfNeeded();
    assert.ok(!ctrl.getState().cachedInjectScript.includes('.isdou-apb-main {'));
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});
