import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  buildCliCommandSpec,
  createModelSubagentsEngine,
  isBlockedLoopbackModel,
  isSensitiveFilePath,
  maskSecret,
  normalizeSubagentUsage,
  packWorkspaceFiles,
  parseCliOutput,
  renderOrchestratorRulesMarkdown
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
      ['list_model_subagents', 'run_model_subagent', 'poll_model_subagent', 'run_model_subagents_parallel']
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

test('composer @subagent mention parser, token formatter, and name-based lookup work cleanly', async () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'core/runtime/63-model-subagents.js'), 'utf8');
  const helperCode = src.slice(0, src.indexOf('if (!IS_SWARM_PLUGIN_FRAME'));
  const ctx = {};
  vm.runInNewContext(
    helperCode +
      '\nthis.parse = parseSubagentMentionQuery; this.match = matchSubagentsByMentionQuery; this.fmt = formatSubagentMentionToken; this.suggest = suggestAgentIdFromModelOrName;',
    ctx
  );

  assert.deepEqual({ ...ctx.parse('@') }, { query: '', replaceLen: 1 });
  assert.deepEqual({ ...ctx.parse('帮我看看 @逻辑') }, { query: '逻辑', replaceLen: 3 });
  assert.equal(ctx.parse('email@domain.com'), null);
  assert.equal(ctx.parse('@@asset'), null);
  assert.equal(ctx.fmt({ id: 'workbuddy-kimi-k3-1-pro', name: '逻辑kimi' }), '@逻辑kimi ');
  assert.equal(ctx.suggest('codex/gpt-6.3-astra', ''), 'codex-gpt-6-3-astra');

  const agents = [
    { id: 'workbuddy-kimi-k3-1-pro', name: '逻辑kimi', model: 'workbuddy/kimi-k3.1-pro', enabled: true, ready: true },
    { id: 'grok', name: 'Grok顾问', model: 'grok/grok-4.7', enabled: true, ready: true }
  ];
  assert.equal(ctx.match(agents, '').length, 2);
  assert.equal(ctx.match(agents, '逻辑').length, 1);
  assert.equal(ctx.match(agents, '逻辑')[0].id, 'workbuddy-kimi-k3-1-pro');

  const headSrc = fs.readFileSync(path.join(REPO_ROOT, 'core/runtime/00-head.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(REPO_ROOT, 'core/styles/43-model-subagents.css'), 'utf8');
  assert.match(headSrc, /#isdou-subagents-composer-btn/);
  assert.match(headSrc, /#isdou-subagents-picker/);
  assert.match(headSrc, /#isdou-subagents-mention/);
  assert.match(cssSrc, /#isdou-subagents-picker\s*\{/);
  assert.match(cssSrc, /#isdou-subagents-mention\s*\{/);

  // 确认后端 runSubagent 支持直接按显示名或 @显示名 命中
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-msa-name-'));
  try {
    const engine = createModelSubagentsEngine({
      userDir: path.join(tmpRoot, 'user'),
      stateDir: path.join(tmpRoot, 'state'),
      fetchImpl: async (url) => {
        if (String(url).endsWith('/models')) {
          return { ok: true, status: 200, text: async () => JSON.stringify({ data: [{ id: 'workbuddy/kimi-k3.1-pro' }] }) };
        }
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ model: 'workbuddy/kimi-k3.1-pro', choices: [{ message: { content: 'Kimi OK' } }] })
        };
      }
    });
    await engine.handleAction({
      action: 'upsertAgent',
      agent: {
        id: 'workbuddy-kimi-k3-1-pro',
        name: '逻辑kimi',
        engine: 'http',
        providerId: 'magpie-local',
        model: 'workbuddy/kimi-k3.1-pro'
      }
    });
    const res = await engine.runSubagent({ agent: '@逻辑kimi', task: '检查逻辑' });
    assert.equal(res.ok, true);
    assert.equal(res.output, 'Kimi OK');
    assert.ok(res.usage && res.usage.totalTokens > 0);
    assert.equal(res.usage.estimated, true);

    // 校验 OpenAI / Claude / Gemini 多种 usage 格式标准化与快照汇总
    const uOai = normalizeSubagentUsage({ prompt_tokens: 120, completion_tokens: 80, prompt_tokens_details: { cached_tokens: 40 } }, { durationMs: 2000 });
    assert.equal(uOai.inputTokens, 120);
    assert.equal(uOai.outputTokens, 80);
    assert.equal(uOai.totalTokens, 200);
    assert.equal(uOai.cachedTokens, 40);
    assert.equal(uOai.tokensPerSec, 40);
    assert.equal(uOai.estimated, false);

    const uGem = normalizeSubagentUsage({ models: { 'gemini-3': { tokens: { prompt: 300, candidates: 150, total: 450, cached: 100 } } } }, { durationMs: 3000 });
    assert.equal(uGem.totalTokens, 450);
    assert.equal(uGem.cachedTokens, 100);

    const snap = await engine.handleAction({ action: 'getSnapshot', probe: false });
    assert.equal(snap.usageSummary.totalCalls, 1);
    assert.ok(snap.usageSummary.totalTokens > 0);
    assert.equal(snap.usageSummary.byAgent['workbuddy-kimi-k3-1-pro'].calls, 1);

    const mcp = createModelSubagentsMcpHandler({ engine });
    const mcpRes = await mcp.callTool('run_model_subagent', { agent: '@逻辑kimi', task: '再测一次' });
    assert.match(mcpRes.content[0].text, /子Agent消耗 .* tok .*不计主Agent额度/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('external orchestrator configures executor/reviewer models directly, runs via virtual ID, and syncs AGENTS.md', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-msa-orch-'));
  try {
    const pluginsDir = path.join(tmpRoot, 'plugins');
    fs.mkdirSync(path.join(pluginsDir, 'model-subagents'), { recursive: true });
    const rulesFile = path.join(pluginsDir, 'model-subagents', 'rules', 'AGENTS.md');

    const engine = createModelSubagentsEngine({
      userDir: path.join(tmpRoot, 'user'),
      stateDir: path.join(tmpRoot, 'state'),
      pluginsDir,
      fetchImpl: async (url) => {
        if (String(url).endsWith('/models')) {
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({ data: [{ id: 'workbuddy/kimi-k3.1-pro' }] })
          };
        }
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              model: 'workbuddy/kimi-k3.1-pro',
              choices: [{ message: { content: 'Executor done' } }],
              usage: { prompt_tokens: 50, completion_tokens: 20 }
            })
        };
      }
    });

    // 关闭时规则文件不生成（零常驻 Token）
    assert.equal(renderOrchestratorRulesMarkdown({ enabled: false }, []), '');
    assert.equal(fs.existsSync(rulesFile), false);

    // 无需提前建助手，直接为执行器选择 Magpie 模型并开启
    const snapOn = await engine.handleAction({
      action: 'saveOrchestrator',
      orchestrator: {
        enabled: true,
        executor: { kind: 'http', providerId: 'magpie-local', model: 'workbuddy/kimi-k3.1-pro' },
        reviewer: { kind: '' }
      }
    });
    assert.equal(snapOn.orchestrator.enabled, true);
    assert.equal(snapOn.orchestrator.activeCount, 1);
    assert.equal(snapOn.orchestrator.executorLabel, 'workbuddy/kimi-k3.1-pro');
    assert.equal(snapOn.orchestrator.rulesSynced, true);
    assert.equal(fs.existsSync(rulesFile), true);
    const md = fs.readFileSync(rulesFile, 'utf8');
    assert.match(md, /orchestrator-executor/);
    assert.match(md, /workbuddy\/kimi-k3\.1-pro/);

    // 可直接以虚拟 ID orchestrator-executor 跑通并返回精确 usage
    const runRes = await engine.runSubagent({ agent: 'orchestrator-executor', task: 'run check' });
    assert.equal(runRes.ok, true);
    assert.equal(runRes.output, 'Executor done');
    assert.equal(runRes.usage.totalTokens, 70);

    // 关闭编排后自动清理 rules/AGENTS.md（零残留）
    const snapOff = await engine.handleAction({
      action: 'saveOrchestrator',
      orchestrator: { enabled: false }
    });
    assert.equal(snapOff.orchestrator.activeCount, 0);
    assert.equal(fs.existsSync(rulesFile), false);

    const headSrc = fs.readFileSync(path.join(REPO_ROOT, 'core/runtime/00-head.js'), 'utf8');
    const runtimeSrc = fs.readFileSync(path.join(REPO_ROOT, 'core/runtime/63-model-subagents.js'), 'utf8');
    const cssSrc = fs.readFileSync(path.join(REPO_ROOT, 'core/styles/43-model-subagents.css'), 'utf8');
    assert.match(headSrc, /#isdou-orchestrator-model-row/);
    assert.match(headSrc, /#isdou-settings-models-ext-orch/);
    assert.match(headSrc, /#isdou-orch-usage-pop/);
    assert.match(runtimeSrc, /#models-executor-model/);
    assert.match(runtimeSrc, /syncNativeModelsSettingsCard/);
    assert.match(cssSrc, /#isdou-settings-models-ext-orch\s*\{/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('SSE streaming and async background job handoff prevent long reasoning timeouts', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-msa-stream-'));
  try {
    const encoder = new TextEncoder();
    const fakeFetch = async (url) => {
      if (String(url).endsWith('/models')) {
        return { ok: true, status: 200, json: async () => ({ data: [{ id: 'workbuddy/kimi-k3.1-pro' }] }) };
      }
      const stream = new ReadableStream({
        async start(controller) {
          controller.enqueue(encoder.encode('data: {"model":"workbuddy/kimi-k3.1-pro","choices":[{"delta":{"reasoning_content":"先深思一下"}}]}\n\n'));
          await new Promise((r) => setTimeout(r, 120));
          controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"最终结论：通过"}}]}\n\n'));
          controller.enqueue(encoder.encode('data: {"usage":{"prompt_tokens":120,"completion_tokens":80,"total_tokens":200}}\n\n'));
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
        }
      });
      return {
        ok: true,
        status: 200,
        headers: { get: (k) => (String(k).toLowerCase() === 'content-type' ? 'text/event-stream' : null) },
        body: stream
      };
    };

    const engine = createModelSubagentsEngine({
      userDir: path.join(tmpRoot, 'user'),
      stateDir: path.join(tmpRoot, 'state'),
      pluginsDir: path.join(tmpRoot, 'plugins'),
      fetchImpl: fakeFetch
    });

    await engine.handleAction({
      action: 'saveOrchestrator',
      orchestrator: { enabled: true, executor: { kind: 'http', providerId: 'magpie-local', model: 'workbuddy/kimi-k3.1-pro' } }
    });

    const mcp = createModelSubagentsMcpHandler({ engine });
    // 故意把 syncWaitSec 设为 0.03s，验证立刻切后台返回 jobId 而不掐断流
    const first = await mcp.callTool('run_model_subagent', {
      agent: 'orchestrator-executor',
      task: 'deep think',
      syncWaitSec: 0.03
    });
    assert.equal(first.structuredContent.pending, true);
    const jobId = first.structuredContent.jobId;
    assert.ok(jobId);

    // 轮询取回完整 SSE 流式结果与精确 usage
    const finalRes = await mcp.callTool('poll_model_subagent', { jobId, waitSec: 5 });
    assert.equal(Boolean(finalRes.isError), false);
    assert.equal(finalRes.structuredContent.ok, true);
    assert.equal(finalRes.structuredContent.output, '最终结论：通过');
    assert.equal(finalRes.structuredContent.usage.totalTokens, 200);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
