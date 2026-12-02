import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { createProjectBoardEngine, extractRepoFullNameFromRemote } from '../src/engine.mjs';
import { maskLinnyMcpUrl, normalizeLinnyMcpUrl } from '../src/linny-client.mjs';

function makeTempWorkspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-engine-test-'));
  const dataDir = path.join(root, 'data');
  const projectsDir = path.join(root, 'projects');
  const repoDir = path.join(root, 'repo-alpha');
  const dbPath = path.join(root, 'conversation_summaries.db');

  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(projectsDir, { recursive: true });
  fs.mkdirSync(repoDir, { recursive: true });

  // 初始化真实本地 git 仓库与 README
  fs.writeFileSync(
    path.join(repoDir, 'README.md'),
    '# Alpha App\n\n![badge](https://example.com/b.svg)\n\n一款面向独立开发者的轻量项目追踪工具。\n\n## 安装\n',
    'utf8'
  );
  fs.writeFileSync(path.join(repoDir, 'package.json'), '{"name":"alpha"}\n', 'utf8');
  fs.mkdirSync(path.join(repoDir, 'tests'), { recursive: true });
  execFileSync('git', ['init', '-b', 'main'], { cwd: repoDir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repoDir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repoDir, stdio: 'ignore' });
  execFileSync('git', ['remote', 'add', 'origin', 'git@github.com:isdou/alpha-app.git'], { cwd: repoDir, stdio: 'ignore' });
  execFileSync('git', ['add', '.'], { cwd: repoDir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'feat: initial alpha'], { cwd: repoDir, stdio: 'ignore' });

  // 写入 Antigravity 项目 JSON
  fs.writeFileSync(
    path.join(projectsDir, 'proj-alpha.json'),
    JSON.stringify({
      id: 'proj-alpha',
      name: 'Alpha Workspace',
      projectResources: {
        resources: [{ gitFolder: { folderUri: `file://${repoDir}`, defaultBranch: 'main' } }]
      },
      updatedAt: '2026-12-01T10:00:00Z'
    }),
    'utf8'
  );
  fs.writeFileSync(
    path.join(projectsDir, 'outside-of-project.json'),
    JSON.stringify({ id: 'outside-of-project', name: 'Outside' }),
    'utf8'
  );

  // 写入 SQLite conversation_summaries
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE conversation_summaries (
      conversation_id TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT '',
      workspace_uris TEXT NOT NULL DEFAULT '',
      project_id TEXT NOT NULL DEFAULT '',
      last_modified_time TEXT NOT NULL DEFAULT '',
      not_fully_idle INTEGER NOT NULL DEFAULT 0
    );
  `);
  db.prepare(
    `INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?)`
  ).run('conv-1', '实现看板拖拽', `["file://${repoDir}"]`, 'proj-alpha', '2026-12-02T12:00:00Z', 1);
  db.prepare(
    `INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?)`
  ).run('conv-2', '旧讨论', `["file://${repoDir}"]`, 'proj-alpha', '2026-12-01T08:00:00Z', 0);
  db.close();

  return { root, dataDir, projectsDir, repoDir, dbPath };
}

test('extractRepoFullNameFromRemote & Linny URL helpers', () => {
  assert.equal(extractRepoFullNameFromRemote('git@github.com:isdou/antigravity-isdou-theme.git'), 'isdou/antigravity-isdou-theme');
  assert.equal(extractRepoFullNameFromRemote('https://github.com/isdou/Linny.git'), 'isdou/Linny');
  assert.equal(
    maskLinnyMcpUrl('http://127.0.0.1:37654/mcp?token=secret123'),
    'http://127.0.0.1:37654/mcp?token=***'
  );
  assert.throws(() => normalizeLinnyMcpUrl('https://evil.example.com/mcp?token=abc'), /loopback/);
});

test('discover projects, probe git/README, reorder lanes, CRUD records, and sync with mock Linny MCP', async () => {
  const { root, dataDir, projectsDir, dbPath } = makeTempWorkspace();
  const linnyCalls = [];

  // Mock Linny HTTP MCP
  const mockFetch = async (url, init) => {
    const body = JSON.parse(init.body);
    linnyCalls.push({ url, method: body.method, params: body.params });
    if (body.method === 'initialize') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          jsonrpc: '2.0',
          id: body.id,
          result: { protocolVersion: '2025-11-25', serverInfo: { name: 'Linny', version: '1.2' } }
        })
      };
    }
    if (body.method === 'tools/list') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          jsonrpc: '2.0',
          id: body.id,
          result: {
            tools: [
              { name: 'linny_list_repository_workspaces' },
              { name: 'linny_upsert_repository_supplemental_info' },
              { name: 'linny_add_repository_record' },
              { name: 'linny_toggle_repository_record' }
            ]
          }
        })
      };
    }
    if (body.method === 'tools/call') {
      const { name, arguments: args } = body.params;
      if (name === 'linny_list_repository_workspaces') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            jsonrpc: '2.0',
            id: body.id,
            result: {
              isError: false,
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({
                    repositories: [
                      {
                        id: 42,
                        full_name: 'isdou/alpha-app',
                        supplemental_info: {
                          product_name: 'Alpha Pro',
                          launch_status: 'beta',
                          website_url: 'https://isdou.app/alpha',
                          app_url: '',
                          notes: '从 Linny 同步来的说明'
                        },
                        records: [
                          {
                            id: '11111111-1111-4111-8111-111111111111',
                            kind: 'idea',
                            title: '支持快捷搜索',
                            detail: 'Cmd+K 唤醒',
                            is_completed: false
                          }
                        ]
                      }
                    ]
                  })
                }
              ]
            }
          })
        };
      }
      if (name === 'linny_upsert_repository_supplemental_info') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            jsonrpc: '2.0',
            id: body.id,
            result: { isError: false, content: [{ type: 'text', text: JSON.stringify({ ok: true, args }) }] }
          })
        };
      }
      if (name === 'linny_add_repository_record') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            jsonrpc: '2.0',
            id: body.id,
            result: {
              isError: false,
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({
                    record: { id: '22222222-2222-4222-8222-222222222222', ...args, is_completed: false }
                  })
                }
              ]
            }
          })
        };
      }
      if (name === 'linny_toggle_repository_record') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            jsonrpc: '2.0',
            id: body.id,
            result: { isError: false, content: [{ type: 'text', text: JSON.stringify({ ok: true }) }] }
          })
        };
      }
    }
    throw new Error('Unexpected mock fetch call');
  };

  try {
    const engine = createProjectBoardEngine({ dataDir, projectsDir, summariesDbPath: dbPath, fetchImpl: mockFetch });

    // 1. 发现与探测
    const snap1 = await engine.getBoardSnapshot();
    assert.equal(snap1.projects.length, 1);
    const alpha = snap1.projects[0];
    assert.equal(alpha.id, 'proj-alpha');
    assert.equal(alpha.repoFullName, 'isdou/alpha-app');
    assert.equal(alpha.git.branch, 'main');
    assert.equal(alpha.conversationCount, 2);
    assert.equal(alpha.activeConversationCount, 1);
    assert.match(alpha.readmeSummary, /轻量项目追踪工具/);
    assert.equal(alpha.readiness.hasReadme, true);
    assert.equal(alpha.readiness.hasManifest, true);
    assert.equal(alpha.readiness.hasTests, true);

    // 2. 配置并同步 Linny（拉取 beta 状态、产品名与记录）
    const cfgRes = await engine.configureLinny({ url: 'http://127.0.0.1:37654/mcp?token=topsecret' });
    assert.equal(cfgRes.ok, true);
    assert.equal(cfgRes.linnyStatus.configured, true);
    assert.equal(cfgRes.linnyStatus.endpointPreview.includes('topsecret'), false);

    const syncRes = await engine.syncWithLinny();
    assert.equal(syncRes.matchedCount, 1);
    assert.ok(syncRes.pulledUpdates >= 3);

    const snap2 = await engine.getBoardSnapshot();
    assert.equal(snap2.projects[0].status, 'beta');
    assert.equal(snap2.projects[0].displayName, 'Alpha Pro');
    assert.equal(snap2.projects[0].records.length, 1);

    // 3. 拖拽跨列切状态到 live（并验证推送到 Linny）
    const moveRes = await engine.reorderColumn({
      projectId: 'proj-alpha',
      targetStatus: 'live',
      orderedIds: ['proj-alpha']
    });
    assert.equal(moveRes.ok, true);
    assert.equal(moveRes.linnyPush.pushed, true);

    // 4. 新增、勾选、删除记录
    const added = await engine.addProjectRecord({
      projectId: 'proj-alpha',
      kind: 'action',
      title: '发布 v1.0',
      detail: '上架商店'
    });
    assert.equal(added.record.id, '22222222-2222-4222-8222-222222222222');
    const toggled = await engine.toggleProjectRecord({
      projectId: 'proj-alpha',
      recordId: added.record.id
    });
    assert.equal(toggled.record.isCompleted, true);
    await engine.deleteProjectRecord({ projectId: 'proj-alpha', recordId: added.record.id });

    // 5. 自定义泳道增改删
    const colAdded = await engine.manageColumns({ action: 'add', title: '维护中', color: '#8b5cf6' });
    assert.equal(colAdded.columns.length, 6);
    await engine.manageColumns({ action: 'delete', columnId: colAdded.added.id });

    const detail = await engine.getProjectDetail('proj-alpha');
    assert.equal(detail.status, 'live');
    assert.ok(detail.history.length >= 2);
    assert.match(detail.readmeExcerpt, /Alpha App/);
    assert.ok(linnyCalls.some((c) => c.method === 'tools/call' && c.params.name === 'linny_upsert_repository_supplemental_info'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
