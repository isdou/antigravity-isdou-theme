import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createProjectBoardEngine } from '../src/engine.mjs';
import { createMcpRequestHandler } from '../src/server.mjs';

test('MCP stdio protocol handler supports initialize, tools/list, resources/read, and tools/call', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-server-test-'));
  const dataDir = path.join(root, 'data');
  const projectsDir = path.join(root, 'projects');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(projectsDir, { recursive: true });
  fs.writeFileSync(
    path.join(projectsDir, 'p1.json'),
    JSON.stringify({ id: 'p1', name: 'Demo Project', updatedAt: '2026-12-02T00:00:00Z' }),
    'utf8'
  );

  try {
    const engine = createProjectBoardEngine({ dataDir, projectsDir, summariesDbPath: path.join(root, 'none.db') });
    const handle = createMcpRequestHandler({ engine });

    const init = await handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-11-25' }
    });
    assert.equal(init.result.protocolVersion, '2025-11-25');
    assert.equal(init.result.serverInfo.name, 'project-board');

    const toolsRes = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    const tools = toolsRes.result.tools;
    assert.equal(tools.length, 13);
    const openTool = tools.find((t) => t.name === 'open_project_board');
    assert.equal(openTool._meta.ui.resourceUri, 'ui://project-board/app.html');
    assert.equal(openTool._meta['com.google.antigravity/ui'].entrypoints.length, 2);
    const reorderTool = tools.find((t) => t.name === 'board_reorder_column');
    assert.deepEqual(reorderTool._meta.ui.visibility, ['app']);

    const resRead = await handle({
      jsonrpc: '2.0',
      id: 3,
      method: 'resources/read',
      params: { uri: 'ui://project-board/app.html' }
    });
    assert.equal(resRead.result.contents[0].mimeType, 'text/html;profile=mcp-app');
    assert.match(resRead.result.contents[0].text, /<!doctype html>/i);

    const openCall = await handle({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'open_project_board', arguments: {} }
    });
    assert.equal(openCall.result.isError, false);
    assert.equal(openCall.result.structuredContent.projects.length, 1);
    assert.equal(openCall.result.structuredContent.projects[0].name, 'Demo Project');

    const updateCall = await handle({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'update_project_status', arguments: { projectId: 'p1', status: 'inDevelopment' } }
    });
    assert.equal(updateCall.result.isError, false);
    assert.equal(updateCall.result.structuredContent.status, 'inDevelopment');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
