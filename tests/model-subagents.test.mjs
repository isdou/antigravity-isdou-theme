import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  buildCliCommandSpec,
  createModelSubagentsEngine,
  isBlockedLoopbackModel,
  isSensitiveFilePath,
  maskSecret,
  packWorkspaceFiles,
  parseCliOutput
} from '../core/daemon/model-subagents.mjs';
import { createModelSubagentsMcpHandler } from '../plugins/model-subagents/src/server.mjs';

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));

test('security guardrails block Antigravity loopback models, sensitive files, and path traversal', () => {
  assert.equal(isBlockedLoopbackModel('antigravity/gemini-neon'), true);
  assert.equal(isBlockedLoopbackModel('magpie/antigravity/helium'), true);
  assert.equal(isBlockedLoopbackModel('agy/pro'), true);
  assert.equal(isBlockedLoopbackModel('openai/gpt-5.3-codex'), false);
  assert.equal(isBlockedLoopbackModel('deepseek/deepseek-r1'), false);

  assert.equal(isSensitiveFilePath('.env'), true);
  assert.equal(isSensitiveFilePath('config/.env.production'), true);
  assert.equal(isSensitiveFilePath('certs/private.pem'), true);
  assert.equal(isSensitiveFilePath('.ssh/id_rsa'), true);
  assert.equal(isSensitiveFilePath('src/index.ts'), false);

  assert.equal(maskSecret('sk-1234567890abcd'), 'sk-****abcd');
  assert.equal(maskSecret('${DEEPSEEK_API_KEY}'), '${DEEPSEEK_API_KEY}');

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-msa-files-'));
  try {
    const ws = path.join(tmpRoot, 'repo');
    fs.mkdirSync(path.join(ws, 'src'), { recursive: true });
    fs.writeFileSync(path.join(ws, 'src/ok.js'), 'export const answer = 42;\n');
    fs.writeFileSync(path.join(ws, '.env'), 'SECRET=topsecret\n');
    fs.writeFileSync(path.join(tmpRoot, 'outside.txt'), 'nope');
    fs.symlinkSync(path.join(tmpRoot, 'outside.txt'), path.join(ws, 'src/escape.txt'));

    const packed = packWorkspaceFiles({
      cwd: ws,
      files: ['src/ok.js', '.env', '../outside.txt', 'src/escape.txt']
    });
    assert.deepEqual(packed.included, ['src/ok.js']);
    assert.equal(packed.skipped.length, 3);
    assert.ok(packed.text.includes('answer = 42'));
    assert.ok(!packed.text.includes('topsecret'));
    assert.ok(!packed.text.includes('nope'));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('CLI command builder enforces read-only sandbox by default and parses structured JSON outputs', () => {
  const codexRO = buildCliCommandSpec({
    cliProvider: 'codex',
    binPath: '/usr/local/bin/codex',
    model: 'gpt-5.3-codex',
    permissionMode: 'read-only',
    systemPrompt: 'review strictly',
    task: 'check bugs',
    tmpOutFile: '/tmp/out.txt'
  });
  assert.ok(codexRO.args.includes('-s'));
  assert.equal(codexRO.args[codexRO.args.indexOf('-s') + 1], 'read-only');
  assert.ok(codexRO.args.includes('--ephemeral'));
  assert.ok(codexRO.stdinText.includes('review strictly'));

  const claudeRO = buildCliCommandSpec({
    cliProvider: 'claude',
    binPath: '/usr/local/bin/claude',
    permissionMode: 'read-only',
    systemPrompt: 'be concise',
    task: 'audit'
  });
  assert.equal(claudeRO.args[claudeRO.args.indexOf('--permission-mode') + 1], 'plan');
  assert.equal(claudeRO.args[claudeRO.args.indexOf('--tools') + 1], 'Read,Grep,Glob');
  assert.equal(claudeRO.args[claudeRO.args.indexOf('--append-system-prompt') + 1], 'be concise');

  const geminiRO = buildCliCommandSpec({
    cliProvider: 'gemini',
    binPath: '/usr/local/bin/gemini',
    permissionMode: 'read-only',
    task: 'summarize'
  });
  assert.equal(geminiRO.args[geminiRO.args.indexOf('--approval-mode') + 1], 'plan');

  assert.equal(parseCliOutput('claude-json', JSON.stringify({ result: 'LGTM', usage: { input_tokens: 10 } })).text, 'LGTM');
  assert.equal(parseCliOutput('gemini-json', JSON.stringify({ response: 'Done' })).text, 'Done');
  assert.equal(parseCliOutput('codex', 'noisy log', 'Final clean message').text, 'Final clean message');
});

test('HTTP engine isolates secrets, filters loopback models, and executes parallel MCP subagent delegations', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-msa-http-'));
  try {
    const userDir = path.join(tmpRoot, 'user');
    const stateDir = path.join(tmpRoot, 'state');
    const seenAuthHeaders = [];

    const mockFetch = async (url, init = {}) => {
      seenAuthHeaders.push(init?.headers?.authorization || '');
      if (String(url).endsWith('/models')) {
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              data: [
                { id: 'antigravity/gemini-neon', owned_by: 'antigravity' },
                { id: 'openai/gpt-5.3-codex', owned_by: 'openai' },
                { id: 'deepseek/deepseek-r1', owned_by: 'deepseek' }
              ]
            })
        };
      }
      if (String(url).endsWith('/chat/completions')) {
        const body = JSON.parse(init.body);
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              model: body.model,
              choices: [{ message: { content: `Reviewed by ${body.model}: OK` } }],
              usage: { prompt_tokens: 20, completion_tokens: 8 }
            })
        };
      }
      return { ok: false, status: 404, text: async () => 'not found' };
    };

    const engine = createModelSubagentsEngine({
      userDir,
      stateDir,
      fetchImpl: mockFetch,
      env: { ...process.env, TEST_API_KEY: 'sk-env-secret-9999' }
    });

    // 新增带密钥引用的自定义网关，确认快照绝不回显明文
    const snap1 = await engine.handleAction({
      action: 'upsertProvider',
      provider: {
        id: 'custom-gw',
        name: 'Custom GW',
        baseUrl: 'http://127.0.0.1:4000/v1',
        authMode: 'bearer',
        apiKey: '${TEST_API_KEY}'
      }
    });
    const magpieProv = snap1.providers.find((p) => p.id === 'magpie-local');
    assert.equal(magpieProv.online, true);
    assert.equal(magpieProv.blockedLoopbackCount, 1);
    assert.deepEqual(
      magpieProv.models.map((m) => m.id),
      ['openai/gpt-5.3-codex', 'deepseek/deepseek-r1']
    );

    const customProv = snap1.providers.find((p) => p.id === 'custom-gw');
    assert.equal(customProv.hasKey, true);
    assert.equal(customProv.keyPreview, '${TEST_API_KEY}');
    assert.ok(!JSON.stringify(snap1).includes('sk-env-secret-9999'));

    // 禁止绑定 antigravity/* 回环模型
    await assert.rejects(
      () =>
        engine.handleAction({
          action: 'upsertAgent',
          agent: {
            id: 'bad-loop',
            name: 'Bad Loop',
            engine: 'http',
            providerId: 'magpie-local',
            model: 'antigravity/gemini-neon'
          }
        }),
      /回环模型/
    );

    // 正常添加两个角色并通过 MCP JSON-RPC 2.0 并发委派
    await engine.handleAction({
      action: 'upsertAgent',
      agent: {
        id: 'codex-http',
        name: 'Codex HTTP',
        engine: 'http',
        providerId: 'magpie-local',
        model: 'openai/gpt-5.3-codex'
      }
    });
    await engine.handleAction({
      action: 'upsertAgent',
      agent: {
        id: 'deepseek-http',
        name: 'DeepSeek HTTP',
        engine: 'http',
        providerId: 'custom-gw',
        model: 'deepseek/deepseek-r1'
      }
    });

    const mcp = createModelSubagentsMcpHandler({ engine });
    const initResp = await mcp.handleJsonRpc({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-11-25' }
    });
    assert.equal(initResp.result.serverInfo.name, 'model-subagents');

    const toolsResp = await mcp.handleJsonRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    assert.deepEqual(
      toolsResp.result.tools.map((t) => t.name),
      ['list_model_subagents', 'run_model_subagent', 'run_model_subagents_parallel']
    );

    const parallelResp = await mcp.handleJsonRpc({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'run_model_subagents_parallel',
        arguments: {
          tasks: [
            { agent: 'codex-http', task: 'check A' },
            { agent: 'deepseek-http', task: 'check B' }
          ]
        }
      }
    });
    assert.equal(parallelResp.result.isError, false);
    assert.equal(parallelResp.result.structuredContent.succeeded, 2);
    assert.ok(parallelResp.result.content[0].text.includes('openai/gpt-5.3-codex'));
    assert.ok(parallelResp.result.content[0].text.includes('deepseek/deepseek-r1'));
    assert.ok(seenAuthHeaders.includes('Bearer sk-env-secret-9999'));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('bundle controller strips 43-model-subagents.css when modelSubagents module is disabled', async () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-msa-bundle-'));
  try {
    for (const entry of ['core', 'user', 'package.json']) {
      fs.cpSync(path.join(REPO_ROOT, entry), path.join(sandbox, entry), { recursive: true });
    }
    const { createBundleController } = await import(pathToFileURL(path.join(sandbox, 'core/daemon/paths.mjs')));
    const ctrl = createBundleController({ hasSqlite: false });
    ctrl.rebuildBundleIfNeeded();
    assert.ok(ctrl.getState().cachedInjectScript.includes('#isdou-subagents-modal'));

    fs.writeFileSync(
      path.join(sandbox, 'user/config.json'),
      JSON.stringify({ enabled: true, modules: { modelSubagents: false } })
    );
    ctrl.rebuildBundleIfNeeded();
    assert.ok(!ctrl.getState().cachedInjectScript.includes('#isdou-subagents-modal {'));
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});
