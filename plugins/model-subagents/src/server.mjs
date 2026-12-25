#!/usr/bin/env node
/**
 * plugins/model-subagents/src/server.mjs
 * 双引擎外部模型 Subagent 工坊标准 MCP stdio 服务器（零外部运行时依赖）
 *
 * - 完整实现 MCP JSON-RPC 2.0 over stdio（同时兼容 NDJSON 与 Content-Length 帧）
 * - 仅暴露 3 个精炼工具，不按角色数量膨胀主对话上下文：
 *   1. list_model_subagents
 *   2. run_model_subagent
 *   3. run_model_subagents_parallel
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SERVER_VERSION = '1.0.0';
const SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseCliArgs(argv) {
  const opts = { userDir: '', stateDir: '' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--user_dir=')) opts.userDir = arg.slice('--user_dir='.length).trim();
    else if (arg === '--user_dir' && argv[i + 1]) opts.userDir = argv[++i].trim();
    else if (arg.startsWith('--state_dir=')) opts.stateDir = arg.slice('--state_dir='.length).trim();
    else if (arg === '--state_dir' && argv[i + 1]) opts.stateDir = argv[++i].trim();
  }
  return opts;
}

export function resolveSubagentsEnginePath(customPath = '') {
  const candidates = [
    customPath,
    process.env.ISDOU_SUBAGENTS_ENGINE || '',
    path.resolve(__dirname, '../../../core/daemon/model-subagents.mjs'),
    path.join(os.homedir(), '.gemini', 'antigravity', 'isdou-theme', 'core', 'daemon', 'model-subagents.mjs')
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('无法找到 model-subagents 核心引擎模块，请确认已安装 antigravity-isdou-theme');
}

export async function loadSubagentsEngineModule(customPath = '', cacheBust = '') {
  const p = resolveSubagentsEnginePath(customPath);
  const url = pathToFileURL(p).href + (cacheBust ? `?v=${encodeURIComponent(String(cacheBust))}` : '');
  return await import(url);
}

export function buildToolDefinitions() {
  return [
    {
      name: 'list_model_subagents',
      title: 'List External Model Subagents',
      description:
        'List all user-configured external model subagents (powered by Magpie / OpenAI-compatible HTTP gateways or local official CLIs like codex, claude, gemini) along with their readiness status and permission mode.',
      annotations: {
        title: 'List External Model Subagents',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          includeDisabled: {
            type: 'boolean',
            default: false,
            description: 'Include disabled subagent profiles in the list.'
          },
          probe: {
            type: 'boolean',
            default: true,
            description: 'Probe local HTTP gateways and CLIs for live readiness (default true).'
          }
        },
        additionalProperties: false
      }
    },
    {
      name: 'run_model_subagent',
      title: 'Delegate Task to External Model Subagent',
      description:
        'Delegate a scoped task to a named external model subagent configured in the Subagent Studio (HTTP gateway or headless official CLI). When the user addresses a configured subagent with @Name or @id (e.g. "@逻辑kimi 帮我查这段逻辑"), treat the message directed after @Name as the task for that subagent. HTTP agents are strictly read-only; CLI agents default to read-only sandbox unless explicitly granted write access in Studio settings.',
      annotations: {
        title: 'Delegate Task to External Model Subagent',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true
      },
      inputSchema: {
        type: 'object',
        properties: {
          agent: {
            type: 'string',
            description: 'Configured subagent ID or display name (e.g., codex-reviewer, 逻辑kimi). Call list_model_subagents first if unsure.'
          },
          task: {
            type: 'string',
            description: 'Clear, self-contained task instruction and expected output format for the subagent.'
          },
          cwd: {
            type: 'string',
            description: 'Absolute path to the active workspace root directory.'
          },
          files: {
            type: 'array',
            items: { type: 'string' },
            description: 'Optional relative or absolute file paths within cwd to pack safely as read-only context.'
          },
          timeoutSec: {
            type: 'number',
            description: 'Optional total timeout in seconds (15 to 600). Long reasoning models that exceed 85s automatically continue in the background and return a jobId for poll_model_subagent.'
          },
          syncWaitSec: {
            type: 'number',
            description: 'Optional initial synchronous wait window in seconds (0 to 90, default 85) before switching to background job polling.'
          }
        },
        required: ['agent', 'task'],
        additionalProperties: false
      }
    },
    {
      name: 'poll_model_subagent',
      title: 'Poll Background External Subagent Job',
      description:
        'Wait for and retrieve the result of a long-running external model subagent job that switched to background execution (returned status="running" and a jobId from run_model_subagent). Call repeatedly until completed.',
      annotations: {
        title: 'Poll Background External Subagent Job',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          jobId: {
            type: 'string',
            description: 'Background job ID returned by run_model_subagent.'
          },
          waitSec: {
            type: 'number',
            description: 'Seconds to wait before returning current progress (0 to 75, default 30).'
          }
        },
        required: ['jobId'],
        additionalProperties: false
      }
    },
    {
      name: 'run_model_subagents_parallel',
      title: 'Run Multiple External Model Subagents in Parallel',
      description:
        'Dispatch multiple independent tasks to configured external model subagents concurrently (up to 4 in parallel), ideal for cross-model code reviews, architecture critiques, or independent second opinions.',
      annotations: {
        title: 'Run Multiple External Model Subagents in Parallel',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true
      },
      inputSchema: {
        type: 'object',
        properties: {
          tasks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                agent: { type: 'string', description: 'Configured subagent ID.' },
                task: { type: 'string', description: 'Task prompt for this subagent.' },
                cwd: { type: 'string', description: 'Optional workspace root override.' },
                files: {
                  type: 'array',
                  items: { type: 'string' },
                  description: 'Optional context files within cwd.'
                },
                timeoutSec: { type: 'number', description: 'Optional timeout override (15-300s).' }
              },
              required: ['agent', 'task'],
              additionalProperties: false
            },
            description: 'List of subagent tasks to execute concurrently.'
          },
          cwd: {
            type: 'string',
            description: 'Default workspace root directory applied to tasks without an explicit cwd.'
          },
          timeoutSec: {
            type: 'number',
            description: 'Default timeout in seconds for each task (15 to 300).'
          }
        },
        required: ['tasks'],
        additionalProperties: false
      }
    }
  ];
}

function formatAgentsListText(agents, providers, clis) {
  if (!agents.length) {
    const cliReady = clis.filter((c) => c.installed).map((c) => c.id).join(', ') || '无';
    const httpOnline = providers.filter((p) => p.online).map((p) => `${p.name}(${p.models.length}个模型)`).join(', ') || '无';
    return (
      '尚未配置任何外部模型 Subagent 角色。\n' +
      `本机已探测到 CLI: ${cliReady}；在线 HTTP 网关: ${httpOnline}。\n` +
      '提示：用户可在 Antigravity 中按 ⌥⇧S 打开「Subagent 工坊」可视化添加预设或自定义角色。'
    );
  }
  const lines = [`已配置 ${agents.length} 个外部模型 Subagent：`];
  for (const a of agents) {
    const target = a.engine === 'cli' ? `CLI:${a.cliProvider}${a.model ? ` (${a.model})` : ''}` : `HTTP:${a.providerId}/${a.model || '(未选模型)'}`;
    const state = a.ready ? '就绪' : `不可用: ${a.unavailableReason || '未就绪'}`;
    lines.push(`- ${a.id}（${a.name}）| ${target} | ${a.permissionMode} | ${state}${a.description ? ` — ${a.description}` : ''}`);
  }
  return lines.join('\n');
}

export function createModelSubagentsMcpHandler({ engine, getEngine }) {
  const tools = buildToolDefinitions();
  const resolveEngine = async () => (typeof getEngine === 'function' ? await getEngine() : engine);

  async function callTool(name, args = {}) {
    const activeEngine = await resolveEngine();
    if (name === 'list_model_subagents') {
      const snap = await activeEngine.buildSnapshot({ probe: args?.probe !== false });
      const includeDisabled = Boolean(args?.includeDisabled);
      const list = includeDisabled ? snap.agents : snap.agents.filter((a) => a.enabled);
      return {
        content: [{ type: 'text', text: formatAgentsListText(list, snap.providers, snap.clis) }],
        structuredContent: {
          agents: list,
          providers: snap.providers.map((p) => ({
            id: p.id,
            name: p.name,
            online: p.online,
            modelCount: p.models.length,
            blockedLoopbackCount: p.blockedLoopbackCount
          })),
          clis: snap.clis
        }
      };
    }

    function formatUsageBadge(u) {
      if (!u || !Number(u.totalTokens)) return '';
      const prefix = u.estimated ? '~' : '';
      const fmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
      const parts = [
        `子Agent消耗 ${prefix}${fmt(u.totalTokens)} tok (输入 ${prefix}${fmt(u.inputTokens || 0)} / 输出 ${prefix}${fmt(u.outputTokens || 0)})`
      ];
      if (u.tokensPerSec) parts.push(`${u.tokensPerSec} tok/s`);
      if (u.cachedTokens > 0) parts.push(`缓存 ${fmt(u.cachedTokens)}`);
      parts.push('走外部模型，不计主Agent额度');
      return ` · ${parts.join(' · ')}`;
    }

    function formatPendingText(res) {
      const p = res?.progress || {};
      const sec = ((Number(res?.elapsedMs || p.elapsedMs || 0)) / 1000).toFixed(1);
      const phaseLabel =
        p.phase === 'writing'
          ? `正在输出正文（已输出 ${p.outputChars || 0} 字）`
          : p.phase === 'reasoning'
            ? `深度思考中（已思考 ${p.reasoningChars || 0} 字）`
            : '等待模型响应中';
      return (
        `[${res.agent || 'subagent'} · 后台持续运行中 · 已耗时 ${sec}s · ${phaseLabel}]\n` +
        `jobId: ${res.jobId}\n` +
        `任务未中断，正在后台继续接收完整输出。请调用 poll_model_subagent({ jobId: "${res.jobId}", waitSec: 45 }) 取回结果。`
      );
    }

    if (name === 'run_model_subagent') {
      const runner = typeof activeEngine.startSubagentJob === 'function'
        ? activeEngine.startSubagentJob({
            agent: args?.agent,
            task: args?.task,
            cwd: args?.cwd || '',
            files: Array.isArray(args?.files) ? args.files : [],
            timeoutSec: args?.timeoutSec,
            syncWaitSec: args?.syncWaitSec
          })
        : activeEngine.runSubagent({
            agent: args?.agent,
            task: args?.task,
            cwd: args?.cwd || '',
            files: Array.isArray(args?.files) ? args.files : [],
            timeoutSec: args?.timeoutSec
          });
      const res = await runner;
      if (res?.pending && res?.jobId) {
        return {
          content: [{ type: 'text', text: formatPendingText(res) }],
          structuredContent: res
        };
      }
      if (!res.ok) {
        return {
          isError: true,
          content: [{ type: 'text', text: `[${res.agent || args?.agent || 'subagent'}] 执行失败：${res.error || '未知错误'}` }],
          structuredContent: res
        };
      }
      const header = `[${res.agent} · ${res.engine}:${res.model} · ${(res.durationMs / 1000).toFixed(1)}s${formatUsageBadge(res.usage)}]`;
      return {
        content: [{ type: 'text', text: `${header}\n\n${res.output}` }],
        structuredContent: res
      };
    }

    if (name === 'poll_model_subagent') {
      if (typeof activeEngine.pollSubagentJob !== 'function') {
        return {
          isError: true,
          content: [{ type: 'text', text: '当前引擎版本不支持后台轮询，请升级 antigravity-isdou-theme。' }]
        };
      }
      const res = await activeEngine.pollSubagentJob({
        jobId: args?.jobId,
        waitSec: args?.waitSec
      });
      if (res?.pending && res?.jobId) {
        return {
          content: [{ type: 'text', text: formatPendingText(res) }],
          structuredContent: res
        };
      }
      if (!res.ok) {
        return {
          isError: true,
          content: [{ type: 'text', text: `[${res.agent || args?.jobId || 'subagent'}] 执行失败：${res.error || '未知错误'}` }],
          structuredContent: res
        };
      }
      const header = `[${res.agent} · ${res.engine}:${res.model} · ${(res.durationMs / 1000).toFixed(1)}s${formatUsageBadge(res.usage)}]`;
      return {
        content: [{ type: 'text', text: `${header}\n\n${res.output}` }],
        structuredContent: res
      };
    }

    if (name === 'run_model_subagents_parallel') {
      const res = await activeEngine.runSubagentsParallel({
        tasks: Array.isArray(args?.tasks) ? args.tasks : [],
        cwd: args?.cwd || '',
        timeoutSec: args?.timeoutSec
      });
      const blocks = (res.results || []).map((r, i) => {
        if (!r?.ok) {
          return `### #${i + 1} ${r?.agent || 'unknown'}（失败）\n${r?.error || '未知错误'}`;
        }
        return `### #${i + 1} ${r.agent} (${r.engine}:${r.model} · ${(r.durationMs / 1000).toFixed(1)}s${formatUsageBadge(r.usage)})\n${r.output}`;
      });
      return {
        isError: !res.ok,
        content: [{ type: 'text', text: `并行完成 ${res.succeeded || 0}/${res.total || 0} 项：\n\n${blocks.join('\n\n---\n\n')}` }],
        structuredContent: res
      };
    }

    return {
      isError: true,
      content: [{ type: 'text', text: `Unknown tool: ${name}` }]
    };
  }

  async function handleJsonRpc(msg) {
    if (!msg || typeof msg !== 'object') return null;
    const { id, method, params } = msg;
    const isNotification = id === undefined || id === null;

    if (method === 'initialize') {
      const clientVer = String(params?.protocolVersion || '');
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(clientVer)
        ? clientVer
        : SUPPORTED_PROTOCOL_VERSIONS[0];
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: { tools: {} },
          serverInfo: {
            name: 'model-subagents',
            version: SERVER_VERSION
          }
        }
      };
    }

    if (method === 'notifications/initialized') return null;

    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools } };
    }

    if (method === 'tools/call') {
      const result = await callTool(String(params?.name || ''), params?.arguments || {});
      return { jsonrpc: '2.0', id, result };
    }

    if (isNotification) return null;
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` }
    };
  }

  return { handleJsonRpc, callTool };
}

async function startStdioServer(opts) {
  let cachedPath = '';
  let cachedMtimeMs = -1;
  let cachedEngine = null;

  async function getEngine() {
    const p = resolveSubagentsEnginePath();
    let mtimeMs = 0;
    try {
      mtimeMs = Math.floor(fs.statSync(p).mtimeMs);
    } catch {}
    if (cachedEngine && cachedPath === p && cachedMtimeMs === mtimeMs) {
      return cachedEngine;
    }
    const mod = await loadSubagentsEngineModule(p, mtimeMs || Date.now());
    cachedPath = p;
    cachedMtimeMs = mtimeMs;
    cachedEngine = mod.createModelSubagentsEngine({
      userDir: opts.userDir || undefined,
      stateDir: opts.stateDir || undefined
    });
    return cachedEngine;
  }

  // 启动时预热一次，确保模块可用
  await getEngine();
  const handler = createModelSubagentsMcpHandler({ getEngine });

  let framingMode = 'ndjson';
  let buffer = Buffer.alloc(0);

  function send(payload) {
    if (!payload) return;
    const json = JSON.stringify(payload);
    if (framingMode === 'content-length') {
      const len = Buffer.byteLength(json, 'utf8');
      process.stdout.write(`Content-Length: ${len}\r\n\r\n${json}`);
    } else {
      process.stdout.write(json + '\n');
    }
  }

  async function processMessage(raw) {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    try {
      const response = await handler.handleJsonRpc(parsed);
      if (response) send(response);
    } catch (err) {
      if (parsed && parsed.id !== undefined && parsed.id !== null) {
        send({
          jsonrpc: '2.0',
          id: parsed.id,
          error: { code: -32603, message: err?.message || 'Internal error' }
        });
      }
    }
  }

  let queue = Promise.resolve();
  const enqueue = (raw) => {
    queue = queue.then(() => processMessage(raw));
  };

  process.stdin.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length > 0) {
      const head = buffer.subarray(0, Math.min(buffer.length, 64)).toString('utf8');
      if (/^Content-Length:/i.test(head)) {
        framingMode = 'content-length';
        const sepIdx = buffer.indexOf('\r\n\r\n');
        if (sepIdx === -1) break;
        const header = buffer.subarray(0, sepIdx).toString('utf8');
        const match = header.match(/Content-Length:\s*(\d+)/i);
        if (!match) {
          buffer = buffer.subarray(sepIdx + 4);
          continue;
        }
        const len = Number(match[1]);
        const bodyStart = sepIdx + 4;
        if (buffer.length < bodyStart + len) break;
        const body = buffer.subarray(bodyStart, bodyStart + len).toString('utf8');
        buffer = buffer.subarray(bodyStart + len);
        enqueue(body);
      } else {
        const nlIdx = buffer.indexOf('\n');
        if (nlIdx === -1) break;
        const line = buffer.subarray(0, nlIdx).toString('utf8').trim();
        buffer = buffer.subarray(nlIdx + 1);
        if (line) enqueue(line);
      }
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  void startStdioServer(parseCliArgs(process.argv.slice(2)));
}
