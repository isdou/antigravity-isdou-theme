import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { createForkLineageEngine, parseParentReferenceBlob } from '../core/daemon/fork-lineage.mjs';
import {
  FEATURE_GROUPS,
  getExcludedCoreRelPaths,
  getSparseCheckoutPaths
} from '../core/installer/features.mjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

function encodeVarint(n) {
  let v = BigInt(n);
  if (v < 0n) {
    v = BigInt.asUintN(64, v);
  }
  const bytes = [];
  while (v >= 0x80n) {
    bytes.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  bytes.push(Number(v));
  return Buffer.from(bytes);
}

function encodeLengthDelimited(fieldNum, str) {
  const buf = Buffer.from(str, 'utf8');
  return Buffer.concat([encodeVarint((fieldNum << 3) | 2), encodeVarint(buf.length), buf]);
}

function encodeVarintField(fieldNum, val) {
  return Buffer.concat([encodeVarint((fieldNum << 3) | 0), encodeVarint(val)]);
}

function makeParentRefBlob({ parentId, stepIndex, trajectoryType = 4, referenceType = 2, targetId = '' }) {
  const parts = [
    encodeLengthDelimited(1, parentId),
    encodeVarintField(2, stepIndex),
    encodeVarintField(3, trajectoryType),
    encodeVarintField(5, referenceType)
  ];
  if (targetId) parts.push(encodeLengthDelimited(6, targetId));
  return Buffer.concat(parts);
}

function loadRuntimeForkHelpers() {
  const src = fs.readFileSync(path.join(ROOT_DIR, 'core/runtime/68-conversation-fork.js'), 'utf8');
  const cut = src.indexOf('if (!IS_SWARM_PLUGIN_FRAME');
  assert.ok(cut > 0, '未找到运行时主块边界');
  const head = src.slice(0, cut);
  const sandbox = {};
  vm.runInNewContext(
    `${head}\nthis.__exports = { isForkWorktreeSupported, buildForkFamilyView, matchBranchesForTurn };`,
    sandbox
  );
  return sandbox.__exports;
}

test('parseParentReferenceBlob parses valid protobuf records including -1 and SIDE_QUESTION', () => {
  const parentId = '11111111-1111-4111-8111-111111111111';
  const targetId = '22222222-2222-4222-8222-222222222222';

  const parsedPos = parseParentReferenceBlob(
    makeParentRefBlob({ parentId, stepIndex: 9, trajectoryType: 4, referenceType: 2, targetId })
  );
  assert.deepEqual(parsedPos, {
    parentId,
    stepIndex: 9,
    trajectoryType: 4,
    referenceType: 2,
    targetId
  });

  const parsedNeg = parseParentReferenceBlob(
    makeParentRefBlob({ parentId, stepIndex: -1, trajectoryType: 4, referenceType: 2, targetId })
  );
  assert.equal(parsedNeg.stepIndex, -1);

  const parsedSideQ = parseParentReferenceBlob(
    makeParentRefBlob({ parentId, stepIndex: 3, trajectoryType: 22, referenceType: 2, targetId })
  );
  assert.equal(parsedSideQ.trajectoryType, 22);

  assert.equal(parseParentReferenceBlob(Buffer.alloc(0)), null);
  assert.equal(parseParentReferenceBlob(makeParentRefBlob({ parentId: 'not-a-uuid', stepIndex: 1 })), null);
});

test('createForkLineageEngine resolves multi-hop forks, ignores SIDE_QUESTION (22), and invalidates cache', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-fork-lineage-'));
  const convDir = path.join(tmpDir, 'conversations');
  fs.mkdirSync(convDir, { recursive: true });

  const rootId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const rootTrajId = '10101010-1010-4101-8101-101010101010';
  const childId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const childTrajId = '20202020-2020-4202-8202-202020202020';
  const grandChildId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const sideQId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

  const createConvDb = (cid, blobs) => {
    const db = new DatabaseSync(path.join(convDir, `${cid}.db`));
    db.exec('CREATE TABLE parent_references (idx INTEGER PRIMARY KEY, data BLOB)');
    const ins = db.prepare('INSERT INTO parent_references (idx, data) VALUES (?, ?)');
    blobs.forEach((b, i) => ins.run(i, b));
    db.close();
  };

  // Antigravity 真实落盘时 parent_references.data Field 1 存的是父对话的 trajectoryId（非 cascadeId）
  createConvDb(rootId, []);
  createConvDb(childId, [
    makeParentRefBlob({ parentId: rootTrajId, stepIndex: 7, trajectoryType: 4, referenceType: 2, targetId: childId })
  ]);
  // 祖孙三代会携带祖先与直接父级两条记录（后者是直接父级）
  createConvDb(grandChildId, [
    makeParentRefBlob({ parentId: rootTrajId, stepIndex: 7, trajectoryType: 4, referenceType: 2, targetId: childId }),
    makeParentRefBlob({ parentId: childTrajId, stepIndex: 14, trajectoryType: 4, referenceType: 4, targetId: grandChildId })
  ]);
  // 侧边问答 trajectoryType=22 不应被当成分支
  createConvDb(sideQId, [
    makeParentRefBlob({ parentId: rootTrajId, stepIndex: 5, trajectoryType: 22, referenceType: 2, targetId: sideQId })
  ]);

  const sumDb = new DatabaseSync(path.join(tmpDir, 'conversation_summaries.db'));
  sumDb.exec(`
    CREATE TABLE conversation_summaries (
      conversation_id text PRIMARY KEY,
      title text NOT NULL DEFAULT "",
      step_count integer NOT NULL DEFAULT 0,
      last_modified_time datetime NOT NULL,
      project_id text NOT NULL DEFAULT "",
      parent_conversation_id text NOT NULL DEFAULT "",
      raw_summary blob
    )
  `);
  const insSum = sumDb.prepare(
    'INSERT INTO conversation_summaries (conversation_id, title, step_count, last_modified_time, project_id, parent_conversation_id, raw_summary) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  insSum.run(rootId, '主线需求', 20, '2026-11-28T10:00:00Z', 'proj-1', '', encodeLengthDelimited(4, rootTrajId));
  insSum.run(childId, '方案 A 分支', 25, '2026-11-28T11:00:00Z', 'proj-1', '', encodeLengthDelimited(4, childTrajId));
  insSum.run(
    grandChildId,
    '方案 A-2 深入',
    30,
    '2026-11-28T12:00:00Z',
    'proj-wt',
    '',
    encodeLengthDelimited(4, '30303030-3030-4303-8303-303030303030')
  );
  sumDb.close();

  const engine = createForkLineageEngine({ getDatabaseSync: () => DatabaseSync });

  try {
    const res1 = engine.queryLineage({
      cascadeId: grandChildId,
      candidateIds: [childId, sideQId],
      conversationsDir: convDir
    });
    assert.equal(res1.ok, true);
    const byChild = new Map(res1.edges.map((e) => [e.childId, e]));
    assert.equal(byChild.get(grandChildId)?.parentId, childId);
    assert.equal(byChild.get(grandChildId)?.stepIndex, 14);
    assert.equal(byChild.get(childId)?.parentId, rootId);
    assert.equal(byChild.get(childId)?.stepIndex, 7);
    assert.equal(byChild.has(sideQId), false);
    assert.equal(res1.summaries[rootId]?.title, '主线需求');
    assert.equal(res1.summaries[grandChildId]?.projectId, 'proj-wt');

    // 修改 childId.db 触发 mtime+size 变化，验证缓存失效能读到新 stepIndex
    const childDb = new DatabaseSync(path.join(convDir, `${childId}.db`));
    childDb.prepare('DELETE FROM parent_references').run();
    childDb
      .prepare('INSERT INTO parent_references (idx, data) VALUES (?, ?)')
      .run(0, makeParentRefBlob({ parentId: rootId, stepIndex: 11, trajectoryType: 4, referenceType: 2, targetId: childId }));
    childDb.close();
    const bump = new Date(Date.now() + 5000);
    fs.utimesSync(path.join(convDir, `${childId}.db`), bump, bump);

    const res2 = engine.queryLineage({
      cascadeId: childId,
      candidateIds: [],
      conversationsDir: convDir
    });
    const edgeAfter = res2.edges.find((e) => e.childId === childId);
    assert.equal(edgeAfter?.stepIndex, 11);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('runtime fork pure helpers compute worktree support, lineage family tree, and turn matches', () => {
  const { isForkWorktreeSupported, buildForkFamilyView, matchBranchesForTurn } = loadRuntimeForkHelpers();

  assert.equal(isForkWorktreeSupported({ type: 1, vcsType: 4 }), true);
  assert.equal(isForkWorktreeSupported({ type: 1, vcsType: 1 }), false);
  assert.equal(isForkWorktreeSupported({ type: 3, vcsType: 2 }), true);
  assert.equal(isForkWorktreeSupported({ type: 3, vcsType: 3 }), true);
  assert.equal(isForkWorktreeSupported(null), false);

  const root = '11111111-1111-4111-8111-111111111111';
  const b1 = '22222222-2222-4222-8222-222222222222';
  const b2 = '33333333-3333-4333-8333-333333333333';
  const c1 = '44444444-4444-4444-8444-444444444444';

  const edgeMap = new Map([
    [b1, { parentId: root, stepIndex: 6, createdAt: 1000 }],
    [b2, { parentId: root, stepIndex: 12, createdAt: 2000 }],
    [c1, { parentId: b1, stepIndex: 18, createdAt: 3000 }]
  ]);
  const summariesMap = {
    [root]: { summary: '根会话', updatedAtMs: 500 },
    [b1]: { title: '分支 1', updatedAtMs: 1500 },
    [b2]: { summary: '分支 2', updatedAtMs: 2500 },
    [c1]: { title: '孙分支 1', updatedAtMs: 3500 }
  };

  const b1Family = buildForkFamilyView({ currentCid: b1, edgeMap, summariesMap });
  assert.equal(b1Family.parent?.cid, root);
  assert.equal(b1Family.parent?.title, '根会话');
  assert.equal(b1Family.children.length, 1);
  assert.equal(b1Family.children[0].cid, c1);
  assert.deepEqual(
    Array.from(b1Family.siblings, (s) => [s.cid, s.isCurrent]),
    [
      [b2, false],
      [b1, true]
    ]
  );

  const rootFamily = buildForkFamilyView({ currentCid: root, edgeMap, summariesMap });
  assert.equal(rootFamily.parent, null);
  assert.deepEqual(
    Array.from(rootFamily.children, (c) => c.cid),
    [b2, b1]
  );

  const turnBranches = matchBranchesForTurn({
    children: [
      { cid: 'a', stepIndex: 6 },
      { cid: 'b', stepIndex: 12 },
      { cid: 'c', stepIndex: -1 }
    ],
    firstStepIdx: 4,
    lastStepIdx: 8,
    isLatest: false
  });
  assert.deepEqual(Array.from(turnBranches, (x) => x.cid), ['a']);

  const latestBranches = matchBranchesForTurn({
    children: [
      { cid: 'a', stepIndex: 6 },
      { cid: 'c', stepIndex: -1 }
    ],
    firstStepIdx: 10,
    lastStepIdx: 12,
    isLatest: true
  });
  assert.deepEqual(Array.from(latestBranches, (x) => x.cid), ['c']);
});

test('conversationFork feature is wired across config, installer registry, and Chinese i18n dictionary', () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'user/config.json'), 'utf8'));
  assert.equal(cfg.modules?.conversationFork, true);

  assert.ok(FEATURE_GROUPS.fixes.configKeys.includes('conversationFork'));
  assert.ok(FEATURE_GROUPS.fixes.aliases.includes('fork'));
  assert.ok(FEATURE_GROUPS.fixes.coreRelPaths.includes('daemon/fork-lineage.mjs'));
  assert.ok(FEATURE_GROUPS.fixes.coreRelPaths.includes('styles/48-conversation-fork.css'));
  assert.ok(FEATURE_GROUPS.fixes.coreRelPaths.includes('runtime/68-conversation-fork.js'));

  const sparse = getSparseCheckoutPaths({ fixes: true });
  assert.ok(sparse.includes('/core/runtime/68-conversation-fork.js'));
  assert.ok(sparse.includes('/core/styles/48-conversation-fork.css'));
  assert.ok(sparse.includes('/core/daemon/fork-lineage.mjs'));

  const excludedWithoutFixes = getExcludedCoreRelPaths({ theme: true, fixes: false });
  assert.ok(excludedWithoutFixes.includes('runtime/68-conversation-fork.js'));
  assert.ok(excludedWithoutFixes.includes('styles/48-conversation-fork.css'));
  assert.ok(excludedWithoutFixes.includes('daemon/fork-lineage.mjs'));

  const i18n = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'core/i18n.json'), 'utf8'));
  assert.equal(i18n['Fork Conversation'], '分叉会话');
  assert.equal(i18n['Forked from'], '分叉自');
  assert.equal(i18n['Fork in New Git Worktree'], '在新建 Git Worktree 中分叉');
});

test('bundle controller toggles conversationFork CSS and module flags cleanly', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-fork-bundle-'));
  try {
    const coreDir = path.join(tmpRoot, 'core');
    const userDir = path.join(tmpRoot, 'user');
    fs.mkdirSync(path.join(coreDir, 'styles'), { recursive: true });
    fs.mkdirSync(path.join(coreDir, 'runtime'), { recursive: true });
    fs.mkdirSync(userDir, { recursive: true });

    fs.copyFileSync(path.join(ROOT_DIR, 'package.json'), path.join(tmpRoot, 'package.json'));
    fs.copyFileSync(path.join(ROOT_DIR, 'core/shared.mjs'), path.join(coreDir, 'shared.mjs'));
    fs.cpSync(path.join(ROOT_DIR, 'core/daemon'), path.join(coreDir, 'daemon'), { recursive: true });
    fs.cpSync(path.join(ROOT_DIR, 'core/installer'), path.join(coreDir, 'installer'), { recursive: true });
    fs.copyFileSync(path.join(ROOT_DIR, 'core/styles/48-conversation-fork.css'), path.join(coreDir, 'styles/48-conversation-fork.css'));
    fs.copyFileSync(path.join(ROOT_DIR, 'core/runtime/00-head.js'), path.join(coreDir, 'runtime/00-head.js'));
    fs.copyFileSync(path.join(ROOT_DIR, 'core/runtime/68-conversation-fork.js'), path.join(coreDir, 'runtime/68-conversation-fork.js'));
    fs.copyFileSync(path.join(ROOT_DIR, 'core/runtime/90-tail.js'), path.join(coreDir, 'runtime/90-tail.js'));
    fs.writeFileSync(path.join(coreDir, 'i18n.json'), '{}');
    fs.writeFileSync(path.join(userDir, 'custom.css'), '');
    fs.writeFileSync(path.join(userDir, 'custom.js'), '');

    const inspectIsolatedBundle = (flagValue) => {
      fs.writeFileSync(
        path.join(userDir, 'config.json'),
        JSON.stringify({ enabled: true, modules: { conversationFork: flagValue } })
      );
      const out = execFileSync(
        process.execPath,
        [
          '-e',
          `import(${JSON.stringify(path.join(coreDir, 'daemon/paths.mjs'))}).then(({ createBundleController }) => {
            const c = createBundleController({ hasSqlite: true });
            c.rebuildBundleIfNeeded(true);
            const st = c.getState();
            console.log(JSON.stringify({
              modFlag: st.activeConfig.modules.conversationFork,
              hasCssHeader: st.cachedInjectScript.includes('48-conversation-fork.css'),
              hasCssRule: st.cachedInjectScript.includes('.isdou-fp-opt-icon'),
              hasRuntime: st.cachedInjectScript.includes('__isdouConversationFork')
            }));
          });`
        ],
        { encoding: 'utf8' }
      );
      return JSON.parse(out.trim().split('\n').pop());
    };

    const resOn = inspectIsolatedBundle(true);
    assert.equal(resOn.modFlag, true);
    assert.equal(resOn.hasCssHeader, true, '启用时应注入 48-conversation-fork.css');
    assert.equal(resOn.hasCssRule, true, '启用时应包含分支样式规则');
    assert.equal(resOn.hasRuntime, true, '启用时应包含分支运行时');

    const resOff = inspectIsolatedBundle(false);
    assert.equal(resOff.modFlag, false);
    assert.equal(resOff.hasCssHeader, false, '关闭 conversationFork 时应排除 48-conversation-fork.css');
    assert.equal(resOff.hasCssRule, false, '关闭 conversationFork 时不应包含分支样式规则');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
