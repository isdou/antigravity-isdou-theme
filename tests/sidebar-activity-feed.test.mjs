import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

function loadSidebarFeedPureHelpers() {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'core/runtime/52-t3-sidebar.js'), 'utf8');
  const endIdx = src.indexOf('if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.theme !== false)');
  assert.ok(endIdx > 0, '未找到 52-t3-sidebar.js 纯函数分界点');
  const sandbox = {};
  vm.runInNewContext(
    `${src.slice(0, endIdx)}\nthis.__exports = { extractSidebarSummaryUpdatedMs, isSummaryExcludedFromActivityFeed, computeSidebarConversationState, buildSidebarActivityFeedModel };`,
    sandbox
  );
  return sandbox.__exports;
}

const ID_OLD_PROJ = '11111111-1111-4111-8111-111111111111';
const ID_STANDALONE_NEW = '22222222-2222-4222-8222-222222222222';
const ID_DEEP_PROJ_APPROVAL = '33333333-3333-4333-8333-333333333333';
const ID_BG_DONE = '44444444-4444-4444-8444-444444444444';
const ID_BG_WORKING = '55555555-5555-4555-8555-555555555555';
const ID_ARCHIVED = '66666666-6666-4666-8666-666666666666';
const ID_SIDE_QUESTION = '77777777-7777-4777-8777-777777777777';
const ID_SUBAGENT = '88888888-8888-4888-8888-888888888888';
const ID_BRAND_NEW_DRAFT = '99999999-9999-4999-8999-999999999999';

test('buildSidebarActivityFeedModel sorts standalone and deep-project chats chronologically and filters internal/archived items', () => {
  const { buildSidebarActivityFeedModel } = loadSidebarFeedPureHelpers();
  const projectsById = new Map([
    ['proj-top', { id: 'proj-top', name: 'TopProject', mono: 'TP', cjk: false, tone: 'violet' }],
    ['proj-35', { id: 'proj-35', name: 'DeepProject35', mono: 'DP', cjk: false, tone: 'emerald' }]
  ]);

  const seenWorkingSet = new Set([ID_BG_DONE]);
  const firstSeenMsMap = new Map();
  const nowMs = 1_765_000_500_000;

  const model = buildSidebarActivityFeedModel({
    summaries: {
      [ID_OLD_PROJ]: {
        title: '排在第一项目的旧对话',
        projectId: 'proj-top',
        status: 1,
        lastModifiedTime: { seconds: 1_765_000_100 },
        annotations: { lastUserViewTime: { seconds: 1_765_000_100 } }
      },
      [ID_BG_WORKING]: {
        title: '后台运行任务',
        projectId: 'proj-35',
        status: 2,
        notFullyIdle: true,
        lastModifiedTime: { seconds: 1_765_000_200 },
        workspaces: [{ branchName: 'feat/feed' }]
      },
      [ID_BG_DONE]: {
        title: '刚跑完未读的后台会话',
        projectId: 'proj-35',
        status: 1,
        lastModifiedTime: { seconds: 1_765_000_300 },
        annotations: { lastUserViewTime: { seconds: 0 } }
      },
      [ID_DEEP_PROJ_APPROVAL]: {
        title: '第 35 个项目里待确认会话',
        projectId: 'proj-35',
        status: 1,
        waitingSteps: [{ id: 'step-1' }],
        lastModifiedTime: { seconds: 1_765_000_350 }
      },
      [ID_STANDALONE_NEW]: {
        summary: '新开的独立对话（原本压在几十个项目最底下）',
        projectId: 'standalone',
        status: 1,
        lastModifiedTime: { seconds: 1_765_000_420 }
      },
      [ID_ARCHIVED]: {
        title: '已归档会话',
        archived: true,
        lastModifiedTime: { seconds: 1_765_000_490 }
      },
      [ID_SIDE_QUESTION]: {
        title: '旁路提问 /btw',
        trajectoryType: 22,
        lastModifiedTime: { seconds: 1_765_000_495 }
      },
      [ID_SUBAGENT]: {
        title: '子代理内部轨迹',
        isSubagent: true,
        lastModifiedTime: { seconds: 1_765_000_499 }
      },
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa': {
        title: '',
        summary: '',
        projectId: 'proj-top',
        status: 1,
        lastModifiedTime: { seconds: 1_765_000_450 }
      }
    },
    activeCid: ID_BRAND_NEW_DRAFT,
    activeUrlProjectId: '',
    projectsById,
    resolveProvider: (cid) => (cid === ID_BG_WORKING ? 'claude' : 'gemini'),
    ackMap: {},
    seenWorkingSet,
    firstSeenMsMap,
    nowMs
  });

  // 归档、/btw 旁路提问、子代理轨迹严格过滤，刚新建尚未入库的草稿会话置顶第 1 位，紧随其后是最新独立对话与深层项目对话
  assert.deepEqual(
    Array.from(model.allItems, (it) => it.cid),
    [
      ID_BRAND_NEW_DRAFT,
      ID_STANDALONE_NEW,
      ID_DEEP_PROJ_APPROVAL,
      ID_BG_DONE,
      ID_BG_WORKING,
      ID_OLD_PROJ
    ]
  );

  // 独立对话不伪造项目卡片头，项目会话准确携带项目徽标与分支元数据
  const standaloneItem = model.allItems.find((it) => it.cid === ID_STANDALONE_NEW);
  assert.equal(standaloneItem.project, null);
  assert.equal(standaloneItem.projectId, '');

  const deepApprovalItem = model.allItems.find((it) => it.cid === ID_DEEP_PROJ_APPROVAL);
  assert.equal(deepApprovalItem.project?.name, 'DeepProject35');
  assert.equal(deepApprovalItem.state, 'approval');

  const workingItem = model.allItems.find((it) => it.cid === ID_BG_WORKING);
  assert.equal(workingItem.branch, 'feat/feed');
  assert.equal(workingItem.provider, 'claude');

  // 消息提醒角标统计：1 条待确认 + 1 条后台完成未读 = 2，最高优先级颜色为 approval
  assert.equal(model.approvalCount, 1);
  assert.equal(model.unreadDoneCount, 1);
  assert.equal(model.bgWorkingCount, 1);
  assert.equal(model.badgeCount, 2);
  assert.equal(model.badgeTone, 'approval');
  assert.deepEqual(
    Array.from(model.attentionItems, (it) => it.cid),
    [ID_DEEP_PROJ_APPROVAL, ID_BG_DONE, ID_BG_WORKING]
  );

  // 已读确认后：done 会话降为 settled，待确认会话继续保留提醒
  const afterAck = buildSidebarActivityFeedModel({
    summaries: {
      [ID_BG_DONE]: {
        title: '刚跑完未读的后台会话',
        projectId: 'proj-35',
        status: 1,
        lastModifiedTime: { seconds: 1_765_000_300 }
      },
      [ID_BG_WORKING]: {
        title: '后台运行任务',
        projectId: 'proj-35',
        status: 2,
        lastModifiedTime: { seconds: 1_765_000_200 }
      }
    },
    activeCid: '',
    projectsById,
    ackMap: { [ID_BG_DONE]: 1_765_000_300 },
    seenWorkingSet,
    nowMs
  });
  assert.equal(afterAck.badgeCount, 0);
  assert.equal(afterAck.bgWorkingCount, 1);
  assert.equal(afterAck.badgeTone, 'working');
});

test('active foreground conversation does not trigger false unread-done or background-working badge', () => {
  const { buildSidebarActivityFeedModel } = loadSidebarFeedPureHelpers();
  const model = buildSidebarActivityFeedModel({
    summaries: {
      [ID_BG_WORKING]: {
        title: '当前正在对话的窗口',
        status: 2,
        lastModifiedTime: { seconds: 1_765_000_400 }
      },
      [ID_BG_DONE]: {
        title: '另一条未读完成',
        status: 1,
        lastModifiedTime: { seconds: 1_765_000_380 },
        annotations: { lastUserViewTime: { seconds: 1_765_000_100 } }
      }
    },
    activeCid: ID_BG_WORKING
  });

  assert.equal(model.workingCount, 1);
  assert.equal(model.bgWorkingCount, 0);
  assert.equal(model.unreadDoneCount, 1);
  assert.equal(model.badgeCount, 1);
  assert.equal(model.badgeTone, 'done');

  // 若把未读完成会话切换为当前活跃会话，未读数立即归零
  const viewingDone = buildSidebarActivityFeedModel({
    summaries: {
      [ID_BG_DONE]: {
        title: '已打开查看的会话',
        status: 1,
        lastModifiedTime: { seconds: 1_765_000_380 },
        annotations: { lastUserViewTime: { seconds: 1_765_000_100 } }
      }
    },
    activeCid: ID_BG_DONE
  });
  assert.equal(viewingDone.unreadDoneCount, 0);
  assert.equal(viewingDone.badgeCount, 0);
  assert.equal(viewingDone.badgeTone, '');
});

test('10-sidebar.css scopes recent-feed offscreen parking strictly to confirmed conversation sidebar', () => {
  const css = fs.readFileSync(path.join(REPO_ROOT, 'core/styles/10-sidebar.css'), 'utf8');
  assert.match(
    css,
    /\.bg-sidebar\[data-isdou-conv-sidebar="1"\]\[data-isdou-feed-mode="recent"\]\s*>\s*div\.flex-1\.overflow-y-auto/
  );
  assert.match(
    css,
    /\.bg-sidebar\[data-isdou-conv-sidebar="1"\]\[data-isdou-feed-mode="recent"\]\s*>\s*#isdou-t3-feed-panel/
  );
  assert.equal(
    /transition:\s*all\b/.test(css),
    false,
    '10-sidebar.css 不得使用 transition: all'
  );
  assert.match(
    css,
    /#isdou-t3-feed-panel\s+\.isdou-t3-feed-list\s*\{[\s\S]*?display:\s*block\s*!important/
  );
  assert.match(
    css,
    /#isdou-t3-feed-panel\s+\.isdou-t3-feed-card\s*\{[\s\S]*?flex-shrink:\s*0\s*!important[\s\S]*?height:\s*auto\s*!important/
  );
});

test('projectsByPath maps workspace file URI back to canonical project UUID for custom icons', () => {
  const { buildSidebarActivityFeedModel } = loadSidebarFeedPureHelpers();
  const projInfo = { id: 'uuid-theme-1', name: 'antigravity-isdou-theme', mono: 'AI', cjk: false, tone: 'amber' };
  const projectsById = new Map([['uuid-theme-1', projInfo]]);
  const projectsByPath = new Map([['/Users/demo/antigravity-isdou-theme', projInfo]]);
  const model = buildSidebarActivityFeedModel({
    summaries: {
      [ID_OLD_PROJ]: {
        summary: 'Path-only workspace conversation',
        status: 1,
        lastModifiedTime: { seconds: 1_765_000_100 },
        workspaces: [{ workspaceFolderAbsoluteUri: 'file:///Users/demo/antigravity-isdou-theme/' }]
      }
    },
    projectsById,
    projectsByPath
  });
  assert.equal(model.allItems[0]?.project?.id, 'uuid-theme-1');
  assert.equal(model.allItems[0]?.projectId, 'uuid-theme-1');
});
