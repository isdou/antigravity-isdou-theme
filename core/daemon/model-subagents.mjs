/**
 * core/daemon/model-subagents.mjs — 双引擎外部模型 Subagent 工坊核心引擎
 *
 * - 引擎 ① (http): 支持本机 Magpie (127.0.0.1:3425/v1)、Ollama 及任意 OpenAI-compatible 网关/API Key
 * - 引擎 ② (cli): 支持本机官方 CLI 无头委派 (codex exec / claude -p / gemini -p)，默认只读沙箱
 * - 强制安全与合规护栏：
 *   1. 默认屏蔽 antigravity/* 回环代理，严守 Google Antigravity ToS
 *   2. 密钥独立存于 state/subagent-secrets.json (0600) 或引用 ${ENV_VAR}，前端零明文暴露
 *   3. HTTP 引擎永久只读；文件上下文打包执行 realpath 越界校验与敏感凭证文件拦截
 *   4. CLI 引擎零 shell 拼接，进程组超时强杀回收，默认只读沙箱
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { stripUtf8Bom } from '../shared.mjs';

const execFileAsync = promisify(execFile);

export const DEFAULT_MAGPIE_BASE_URL = 'http://127.0.0.1:3425/v1';
export const DEFAULT_OLLAMA_BASE_URL = 'http://127.0.0.1:11434/v1';
export const MAX_CONCURRENCY = 4;
export const DEFAULT_TIMEOUT_SEC = 120;
export const MIN_TIMEOUT_SEC = 15;
export const MAX_TIMEOUT_SEC = 300;
export const DEFAULT_MAX_CONTEXT_BYTES = 128 * 1024;
export const MAX_OUTPUT_CHARS = 32 * 1024;
export const MAX_AUDIT_ENTRIES = 60;

function estimateTextTokens(text) {
  const s = String(text || '');
  if (!s) return 0;
  let cjk = 0;
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) > 0x2e80) cjk += 1;
  }
  const nonCjk = s.length - cjk;
  return Math.max(1, Math.round(cjk * 1.15 + nonCjk / 3.8));
}

/**
 * 统一标准化不同外部模型网关（OpenAI / Magpie / Claude / Gemini）返回的 usage，
 * 当上游未返回精确 usage 时按字符做保守估算并标记 estimated: true。
 */
export function normalizeSubagentUsage(rawUsage, { promptText = '', outputText = '', durationMs = 0 } = {}) {
  const u = rawUsage && typeof rawUsage === 'object' ? rawUsage : null;
  let inputTokens = null;
  let outputTokens = null;
  let totalTokens = null;
  let cachedTokens = 0;
  let reasoningTokens = 0;

  if (u) {
    // 1. OpenAI / Magpie / Claude 顶层字段
    const pIn = u.prompt_tokens ?? u.input_tokens ?? u.promptTokenCount ?? u.inputTokens ?? null;
    const pOut = u.completion_tokens ?? u.output_tokens ?? u.candidatesTokenCount ?? u.outputTokens ?? null;
    const pTot = u.total_tokens ?? u.totalTokenCount ?? u.totalTokens ?? null;
    if (pIn !== null && pIn !== undefined && Number.isFinite(Number(pIn))) inputTokens = Math.max(0, Math.round(Number(pIn)));
    if (pOut !== null && pOut !== undefined && Number.isFinite(Number(pOut))) outputTokens = Math.max(0, Math.round(Number(pOut)));
    if (pTot !== null && pTot !== undefined && Number.isFinite(Number(pTot))) totalTokens = Math.max(0, Math.round(Number(pTot)));

    const cachedRaw =
      u.prompt_tokens_details?.cached_tokens ??
      u.cache_read_input_tokens ??
      u.cached_tokens ??
      u.cachedContentTokenCount ??
      0;
    if (Number.isFinite(Number(cachedRaw))) cachedTokens = Math.max(0, Math.round(Number(cachedRaw)));

    const reasonRaw = u.completion_tokens_details?.reasoning_tokens ?? u.reasoning_tokens ?? u.thoughtsTokenCount ?? 0;
    if (Number.isFinite(Number(reasonRaw))) reasoningTokens = Math.max(0, Math.round(Number(reasonRaw)));

    // 2. Gemini CLI stats.models[*].tokens 嵌套结构
    if (inputTokens === null && outputTokens === null && u.models && typeof u.models === 'object') {
      let sumIn = 0;
      let sumOut = 0;
      let sumTot = 0;
      let sumCached = 0;
      let found = false;
      for (const mStat of Object.values(u.models)) {
        const tk = mStat?.tokens;
        if (!tk || typeof tk !== 'object') continue;
        found = true;
        sumIn += Number(tk.prompt ?? tk.input ?? 0) || 0;
        sumOut += Number(tk.candidates ?? tk.output ?? 0) || 0;
        sumTot += Number(tk.total ?? 0) || 0;
        sumCached += Number(tk.cached ?? 0) || 0;
      }
      if (found) {
        inputTokens = Math.max(0, Math.round(sumIn));
        outputTokens = Math.max(0, Math.round(sumOut));
        totalTokens = Math.max(0, Math.round(sumTot || sumIn + sumOut));
        cachedTokens = Math.max(0, Math.round(sumCached));
      }
    }
  }

  let estimated = false;
  if (inputTokens === null && outputTokens === null && totalTokens === null) {
    if (!promptText && !outputText) return null;
    inputTokens = estimateTextTokens(promptText);
    outputTokens = estimateTextTokens(outputText);
    totalTokens = inputTokens + outputTokens;
    estimated = true;
  } else {
    if (inputTokens === null) inputTokens = Math.max(0, (totalTokens || 0) - (outputTokens || 0));
    if (outputTokens === null) outputTokens = Math.max(0, (totalTokens || 0) - inputTokens);
    if (totalTokens === null || totalTokens < inputTokens + outputTokens) {
      totalTokens = inputTokens + outputTokens;
    }
  }

  const sec = Number(durationMs) > 0 ? Number(durationMs) / 1000 : 0;
  const tokensPerSec = sec >= 0.05 && outputTokens > 0 ? Math.round((outputTokens / sec) * 10) / 10 : null;

  return {
    inputTokens,
    outputTokens,
    totalTokens,
    cachedTokens,
    reasoningTokens,
    tokensPerSec,
    estimated
  };
}

const SENSITIVE_BASENAME_RE =
  /^(?:\.env(?:\..+)?|\.npmrc|\.pypirc|\.netrc|id_rsa(?:\.pub)?|id_ed25519(?:\.pub)?|id_ecdsa(?:\.pub)?|credentials(?:\.json)?|subagent-secrets\.json|secrets?\.(?:json|ya?ml|toml))$/i;
const SENSITIVE_EXT_RE = /\.(?:pem|key|p12|pfx|jks|keystore)$/i;
const SENSITIVE_PATH_SEG_RE = /(?:^|\/)(?:\.ssh|\.aws|\.gnupg|\.kube|\.git\/config)(?:\/|$)/i;
const SAFE_AGENT_ID_RE = /^[a-z0-9][a-z0-9_-]{1,47}$/;

export const PRESET_TEMPLATES = Object.freeze([
  {
    id: 'codex-reviewer',
    name: 'Codex 代码二审官',
    description: '使用本机 Codex CLI 只读审查当前改动中的真实 Bug、边界遗漏与安全隐患',
    engine: 'cli',
    cliProvider: 'codex',
    providerId: '',
    model: '',
    permissionMode: 'read-only',
    reasoningEffort: '',
    temperature: null,
    timeoutSec: 150,
    systemPrompt:
      '你是一名资深代码审查专家。请直接阅读相关源码，仅报告真实的逻辑 Bug、竞态条件、安全漏洞和边界遗漏，给出文件路径、问题根因和最小修复建议，不要写空泛客套话。'
  },
  {
    id: 'claude-architect',
    name: 'Claude 架构挑刺员',
    description: '使用本机 Claude Code CLI 只读审视技术方案与实现复杂度，专找隐蔽假设与过度设计',
    engine: 'cli',
    cliProvider: 'claude',
    providerId: '',
    model: '',
    permissionMode: 'read-only',
    reasoningEffort: '',
    temperature: null,
    timeoutSec: 150,
    systemPrompt:
      '你是一名挑剔但务实的系统架构师。请对当前方案或代码做反方评审：指出隐蔽假设、单点风险、不必要抽象和更简替代路径，用条理清晰的中文给出结论。'
  },
  {
    id: 'magpie-second-opinion',
    name: 'Magpie 外部模型顾问',
    description: '通过本机 Magpie 网关调用外部模型提供独立第二视角，避免单一模型盲区',
    engine: 'http',
    cliProvider: '',
    providerId: 'magpie-local',
    model: '',
    permissionMode: 'read-only',
    reasoningEffort: 'high',
    temperature: 0.2,
    timeoutSec: 120,
    systemPrompt:
      '请作为独立技术顾问直接分析问题与给定代码上下文，给出清晰结论、潜在风险与可执行建议。'
  },
  {
    id: 'copy-editor',
    name: '双语技术文案精修',
    description: '通过外部模型精修 README、产品更新日志、X/Twitter 推文与中英对照文案',
    engine: 'http',
    cliProvider: '',
    providerId: 'magpie-local',
    model: '',
    permissionMode: 'read-only',
    reasoningEffort: 'medium',
    temperature: 0.5,
    timeoutSec: 90,
    systemPrompt:
      '你是一名擅长开发者产品传播的资深编辑。请去除 AI 套话与官腔，让表达精炼、自然、有画面感，并保留准确的专有名词与技术细节。'
  }
]);

export const CLI_SPECS = Object.freeze({
  codex: {
    id: 'codex',
    name: 'Codex CLI',
    bin: 'codex',
    extraPaths: ['~/.npm-global/bin/codex', '/opt/homebrew/bin/codex', '/usr/local/bin/codex']
  },
  claude: {
    id: 'claude',
    name: 'Claude Code CLI',
    bin: 'claude',
    extraPaths: ['~/.local/bin/claude', '~/.npm-global/bin/claude', '/opt/homebrew/bin/claude', '/usr/local/bin/claude']
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini CLI',
    bin: 'gemini',
    extraPaths: ['~/.npm-global/bin/gemini', '/opt/homebrew/bin/gemini', '/usr/local/bin/gemini']
  }
});

export function isBlockedLoopbackModel(modelId) {
  const s = String(modelId || '').trim().toLowerCase();
  if (!s) return false;
  return (
    s.startsWith('antigravity/') ||
    s.startsWith('magpie/antigravity/') ||
    s.startsWith('agy/') ||
    s.startsWith('magpie/agy/')
  );
}

export function isSensitiveFilePath(filePath) {
  const norm = String(filePath || '').replace(/\\/g, '/').trim();
  if (!norm) return true;
  const base = path.posix.basename(norm);
  if (SENSITIVE_BASENAME_RE.test(base)) return true;
  if (SENSITIVE_EXT_RE.test(base)) return true;
  if (SENSITIVE_PATH_SEG_RE.test(norm)) return true;
  return false;
}

export function maskSecret(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\$\{[A-Z0-9_]+\}$/.test(s)) return s;
  if (s.length <= 6) return '****';
  return `${s.slice(0, 3)}****${s.slice(-4)}`;
}

export function resolveSecretValue(raw, env = process.env) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/^\$\{([A-Za-z_][A-Za-z0-9_]*)\}$/);
  if (m) return String(env?.[m[1]] || '').trim();
  return s;
}

export function normalizeAgentId(raw) {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return SAFE_AGENT_ID_RE.test(s) ? s : '';
}

export function normalizeBaseUrl(raw) {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  if (!s) return '';
  let parsed;
  try {
    parsed = new URL(s);
  } catch {
    return '';
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) return '';
  return parsed.toString().replace(/\/+$/, '');
}

function clampInt(val, min, max, fallback) {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function writeJsonAtomic(filePath, data, mode = 0o644) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { encoding: 'utf8', mode });
    fs.renameSync(tmp, filePath);
    if (process.platform !== 'win32' && mode === 0o600) {
      try {
        fs.chmodSync(filePath, 0o600);
      } catch {}
    }
  } catch (err) {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {}
    throw err;
  }
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const parsed = JSON.parse(stripUtf8Bom(fs.readFileSync(filePath, 'utf8')));
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function defaultSubagentsConfig() {
  return {
    version: 1,
    defaults: {
      timeoutSec: DEFAULT_TIMEOUT_SEC,
      maxConcurrency: MAX_CONCURRENCY,
      maxContextBytes: DEFAULT_MAX_CONTEXT_BYTES,
      blockAntigravityLoopback: true
    },
    providers: [
      {
        id: 'magpie-local',
        name: 'Magpie 本地网关',
        kind: 'openai-http',
        baseUrl: DEFAULT_MAGPIE_BASE_URL,
        authMode: 'none',
        builtin: true,
        enabled: true
      },
      {
        id: 'ollama-local',
        name: 'Ollama 本地模型',
        kind: 'openai-http',
        baseUrl: DEFAULT_OLLAMA_BASE_URL,
        authMode: 'none',
        builtin: true,
        enabled: false
      }
    ],
    agents: []
  };
}

export function normalizeSubagentsConfig(raw = {}) {
  const base = defaultSubagentsConfig();
  const d = raw?.defaults && typeof raw.defaults === 'object' ? raw.defaults : {};
  const defaults = {
    timeoutSec: clampInt(d.timeoutSec, MIN_TIMEOUT_SEC, MAX_TIMEOUT_SEC, DEFAULT_TIMEOUT_SEC),
    maxConcurrency: clampInt(d.maxConcurrency, 1, MAX_CONCURRENCY, MAX_CONCURRENCY),
    maxContextBytes: clampInt(d.maxContextBytes, 8192, 512 * 1024, DEFAULT_MAX_CONTEXT_BYTES),
    blockAntigravityLoopback: d.blockAntigravityLoopback !== false
  };

  const providersMap = new Map(base.providers.map((p) => [p.id, { ...p }]));
  if (Array.isArray(raw?.providers)) {
    for (const item of raw.providers) {
      if (!item || typeof item !== 'object') continue;
      const id = normalizeAgentId(item.id);
      if (!id) continue;
      const prev = providersMap.get(id) || null;
      const baseUrl = normalizeBaseUrl(item.baseUrl || prev?.baseUrl || '');
      if (!baseUrl) continue;
      providersMap.set(id, {
        id,
        name: String(item.name || prev?.name || id).trim().slice(0, 64),
        kind: 'openai-http',
        baseUrl,
        authMode: item.authMode === 'bearer' ? 'bearer' : 'none',
        builtin: Boolean(prev?.builtin),
        enabled: typeof item.enabled === 'boolean' ? item.enabled : prev ? prev.enabled : true
      });
    }
  }

  const agents = [];
  const seenAgentIds = new Set();
  if (Array.isArray(raw?.agents)) {
    for (const item of raw.agents) {
      if (!item || typeof item !== 'object') continue;
      const id = normalizeAgentId(item.id);
      if (!id || seenAgentIds.has(id)) continue;
      seenAgentIds.add(id);
      const engine = item.engine === 'cli' ? 'cli' : 'http';
      const cliProvider = engine === 'cli' && CLI_SPECS[item.cliProvider] ? item.cliProvider : engine === 'cli' ? 'codex' : '';
      const permissionMode =
        engine === 'cli' && item.permissionMode === 'workspace-write' ? 'workspace-write' : 'read-only';
      const reasoningEffort = ['low', 'medium', 'high', 'xhigh'].includes(String(item.reasoningEffort || '').toLowerCase())
        ? String(item.reasoningEffort).toLowerCase()
        : '';
      const tempNum = item.temperature === null || item.temperature === '' || item.temperature === undefined
        ? null
        : Number(item.temperature);
      const temperature =
        tempNum !== null && Number.isFinite(tempNum) ? Math.min(2, Math.max(0, Math.round(tempNum * 100) / 100)) : null;

      agents.push({
        id,
        name: String(item.name || id).trim().slice(0, 64),
        description: String(item.description || '').trim().slice(0, 240),
        enabled: item.enabled !== false,
        engine,
        providerId: engine === 'http' ? normalizeAgentId(item.providerId) || 'magpie-local' : '',
        cliProvider,
        model: String(item.model || '').trim().slice(0, 160),
        permissionMode,
        reasoningEffort,
        temperature,
        systemPrompt: String(item.systemPrompt || '').trim().slice(0, 8000),
        timeoutSec: clampInt(item.timeoutSec, MIN_TIMEOUT_SEC, MAX_TIMEOUT_SEC, defaults.timeoutSec)
      });
    }
  }

  return {
    version: 1,
    defaults,
    providers: Array.from(providersMap.values()),
    agents
  };
}

export function packWorkspaceFiles({ cwd = '', files = [], maxTotalBytes = DEFAULT_MAX_CONTEXT_BYTES } = {}) {
  if (!Array.isArray(files) || files.length === 0) {
    return { text: '', included: [], skipped: [], totalBytes: 0 };
  }
  const cleanCwd = String(cwd || '').trim();
  if (!cleanCwd || !fs.existsSync(cleanCwd)) {
    return {
      text: '',
      included: [],
      skipped: files.map((f) => ({ file: String(f), reason: '工作区目录不存在' })),
      totalBytes: 0
    };
  }
  let rootReal;
  try {
    rootReal = fs.realpathSync(cleanCwd);
  } catch {
    return { text: '', included: [], skipped: [], totalBytes: 0 };
  }

  const included = [];
  const skipped = [];
  const chunks = [];
  let totalBytes = 0;
  const seen = new Set();

  for (const rawFile of files.slice(0, 24)) {
    const reqPath = String(rawFile || '').trim();
    if (!reqPath) continue;
    const candidate = path.isAbsolute(reqPath) ? reqPath : path.resolve(rootReal, reqPath);
    let realTarget;
    try {
      realTarget = fs.realpathSync(candidate);
    } catch {
      skipped.push({ file: reqPath, reason: '文件不存在' });
      continue;
    }
    const rel = path.relative(rootReal, realTarget);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
      skipped.push({ file: reqPath, reason: '超出工作区根目录边界，已拦截' });
      continue;
    }
    const relPosix = rel.split(path.sep).join('/');
    if (seen.has(relPosix)) continue;
    seen.add(relPosix);

    if (isSensitiveFilePath(relPosix)) {
      skipped.push({ file: relPosix, reason: '敏感凭证文件，已自动拦截' });
      continue;
    }

    let st;
    try {
      st = fs.statSync(realTarget);
    } catch {
      skipped.push({ file: relPosix, reason: '无法读取文件状态' });
      continue;
    }
    if (!st.isFile()) {
      skipped.push({ file: relPosix, reason: '非普通文件' });
      continue;
    }
    const perFileMax = Math.min(64 * 1024, maxTotalBytes);
    if (st.size > perFileMax) {
      skipped.push({ file: relPosix, reason: `单文件超过 ${Math.round(perFileMax / 1024)}KB 上限` });
      continue;
    }
    if (totalBytes + st.size > maxTotalBytes) {
      skipped.push({ file: relPosix, reason: '达到上下文总字节上限' });
      continue;
    }

    let buf;
    try {
      buf = fs.readFileSync(realTarget);
    } catch {
      skipped.push({ file: relPosix, reason: '读取失败' });
      continue;
    }
    // 跳过含 NUL 字节的二进制文件
    if (buf.subarray(0, Math.min(buf.length, 4096)).includes(0)) {
      skipped.push({ file: relPosix, reason: '二进制文件已跳过' });
      continue;
    }
    const content = buf.toString('utf8');
    totalBytes += buf.length;
    included.push(relPosix);
    chunks.push(`### File: ${relPosix}\n\`\`\`\n${content}\n\`\`\``);
  }

  return {
    text: chunks.join('\n\n'),
    included,
    skipped,
    totalBytes
  };
}

function expandHome(p) {
  if (!p) return '';
  if (p.startsWith('~/')) return path.join(os.homedir(), p.slice(2));
  return p;
}

export async function resolveCliBinary(cliId, { env = process.env, fsImpl = fs } = {}) {
  const spec = CLI_SPECS[cliId];
  if (!spec) return '';
  const pathDirs = String(env?.PATH || '')
    .split(path.delimiter)
    .filter(Boolean);
  const candidates = [
    ...pathDirs.map((dir) => path.join(dir, process.platform === 'win32' ? `${spec.bin}.cmd` : spec.bin)),
    ...(process.platform === 'win32' ? pathDirs.map((dir) => path.join(dir, `${spec.bin}.exe`)) : []),
    ...spec.extraPaths.map(expandHome)
  ];
  for (const c of candidates) {
    try {
      if (c && fsImpl.existsSync(c) && fsImpl.statSync(c).isFile()) {
        return c;
      }
    } catch {}
  }
  return '';
}

export async function discoverLocalClis({ env = process.env, fsImpl = fs, execImpl = execFileAsync } = {}) {
  const results = [];
  for (const id of Object.keys(CLI_SPECS)) {
    const spec = CLI_SPECS[id];
    const binPath = await resolveCliBinary(id, { env, fsImpl });
    let version = '';
    if (binPath) {
      try {
        const { stdout, stderr } = await execImpl(binPath, ['--version'], {
          timeout: 3000,
          windowsHide: true,
          env
        });
        version = String(stdout || stderr || '')
          .trim()
          .split(/\r?\n/)[0]
          .slice(0, 64);
      } catch {}
    }
    results.push({
      id: spec.id,
      name: spec.name,
      installed: Boolean(binPath),
      binPath,
      version
    });
  }
  return results;
}

export function buildCliCommandSpec({
  cliProvider,
  binPath,
  model = '',
  permissionMode = 'read-only',
  systemPrompt = '',
  task = '',
  packedFilesText = '',
  tmpOutFile = ''
}) {
  const isWrite = permissionMode === 'workspace-write';
  const promptParts = [];
  if (systemPrompt && cliProvider !== 'claude') {
    promptParts.push(`<system_instructions>\n${systemPrompt}\n</system_instructions>`);
  }
  if (packedFilesText) {
    promptParts.push(`<context_files>\n${packedFilesText}\n</context_files>`);
  }
  promptParts.push(String(task || '').trim());
  const stdinText = promptParts.filter(Boolean).join('\n\n') + '\n';

  if (cliProvider === 'codex') {
    const args = [
      'exec',
      '--ephemeral',
      '--skip-git-repo-check',
      '--color',
      'never',
      '-s',
      isWrite ? 'workspace-write' : 'read-only'
    ];
    if (model) args.push('-m', model);
    if (tmpOutFile) args.push('-o', tmpOutFile);
    args.push('-');
    return { bin: binPath, args, stdinText, parser: 'codex' };
  }

  if (cliProvider === 'claude') {
    const args = [
      '-p',
      '--output-format',
      'json',
      '--permission-mode',
      isWrite ? 'acceptEdits' : 'plan'
    ];
    if (!isWrite) {
      args.push('--tools', 'Read,Grep,Glob');
    }
    if (systemPrompt) {
      args.push('--append-system-prompt', systemPrompt);
    }
    if (model) args.push('--model', model);
    return { bin: binPath, args, stdinText, parser: 'claude-json' };
  }

  if (cliProvider === 'gemini') {
    const args = [
      '-p',
      '',
      '-o',
      'json',
      '--approval-mode',
      isWrite ? 'auto_edit' : 'plan'
    ];
    if (model) args.push('-m', model);
    return { bin: binPath, args, stdinText, parser: 'gemini-json' };
  }

  throw new Error(`不支持的 CLI 引擎: ${cliProvider}`);
}

export function parseCliOutput(parser, stdout, tmpOutContent = '') {
  const cleanTmp = String(tmpOutContent || '').trim();
  if (parser === 'codex' && cleanTmp) {
    return { text: cleanTmp, usage: null };
  }
  const raw = String(stdout || '').trim();
  if (!raw) return { text: '', usage: null };

  if (parser === 'claude-json' || parser === 'gemini-json') {
    try {
      const parsed = JSON.parse(raw);
      const text = String(parsed?.result || parsed?.response || parsed?.text || '').trim();
      const usage = parsed?.usage || parsed?.stats || null;
      if (text) return { text, usage };
    } catch {
      // 某些 CLI 在 stdout 头部夹杂日志，尝试解析最后一行 JSON
      const lines = raw.split(/\r?\n/).reverse();
      for (const line of lines) {
        if (!line.trim().startsWith('{')) continue;
        try {
          const parsed = JSON.parse(line);
          const text = String(parsed?.result || parsed?.response || parsed?.text || '').trim();
          if (text) return { text, usage: parsed?.usage || parsed?.stats || null };
        } catch {}
      }
    }
  }
  return { text: raw, usage: null };
}

function killProcessGroup(child) {
  if (!child || !child.pid) return;
  try {
    if (process.platform !== 'win32') {
      process.kill(-child.pid, 'SIGTERM');
    } else {
      child.kill('SIGTERM');
    }
  } catch {}
  setTimeout(() => {
    try {
      if (process.platform !== 'win32') {
        process.kill(-child.pid, 'SIGKILL');
      } else {
        child.kill('SIGKILL');
      }
    } catch {}
  }, 2000).unref?.();
}

export function createModelSubagentsEngine({
  userDir,
  stateDir,
  fetchImpl = globalThis.fetch,
  spawnImpl = spawn,
  execImpl = execFileAsync,
  env = process.env
} = {}) {
  const resolvedUserDir = userDir || path.join(os.homedir(), '.gemini', 'antigravity', 'isdou-theme', 'user');
  const resolvedStateDir = stateDir || path.join(path.dirname(resolvedUserDir), 'state');
  const configPath = path.join(resolvedUserDir, 'subagents.json');
  const secretsPath = path.join(resolvedStateDir, 'subagent-secrets.json');
  const auditPath = path.join(resolvedStateDir, 'subagent-audit.json');
  const outputsDir = path.join(resolvedStateDir, 'subagent-outputs');

  function readConfig() {
    return normalizeSubagentsConfig(readJsonSafe(configPath, {}));
  }

  function writeConfig(cfg) {
    const normalized = normalizeSubagentsConfig(cfg);
    writeJsonAtomic(configPath, normalized, 0o644);
    return normalized;
  }

  function readSecrets() {
    const raw = readJsonSafe(secretsPath, {});
    const clean = {};
    for (const [k, v] of Object.entries(raw || {})) {
      if (typeof v === 'string' && v.trim()) clean[k] = v.trim();
    }
    return clean;
  }

  function writeSecrets(map) {
    writeJsonAtomic(secretsPath, map, 0o600);
  }

  function readAudit() {
    const raw = readJsonSafe(auditPath, []);
    return Array.isArray(raw) ? raw.slice(0, MAX_AUDIT_ENTRIES) : [];
  }

  function appendAudit(entry) {
    try {
      const list = readAudit();
      list.unshift(entry);
      writeJsonAtomic(auditPath, list.slice(0, MAX_AUDIT_ENTRIES), 0o600);
    } catch {}
  }

  function persistTruncatedOutput(agentId, fullText) {
    try {
      fs.mkdirSync(outputsDir, { recursive: true });
      const file = path.join(outputsDir, `${agentId}-${Date.now()}.md`);
      fs.writeFileSync(file, fullText, { encoding: 'utf8', mode: 0o600 });
      return file;
    } catch {
      return '';
    }
  }

  function truncateOutputIfNeeded(agentId, text) {
    const raw = String(text || '');
    if (raw.length <= MAX_OUTPUT_CHARS) {
      return { output: raw, truncated: false, fullOutputPath: '' };
    }
    const fullOutputPath = persistTruncatedOutput(agentId, raw);
    const trimmed =
      raw.slice(0, MAX_OUTPUT_CHARS) +
      `\n\n...[输出已截断，总长 ${raw.length} 字符${fullOutputPath ? `，完整内容见 ${fullOutputPath}` : ''}]`;
    return { output: trimmed, truncated: true, fullOutputPath };
  }

  async function discoverProviderModels(provider, { blockLoopback = true } = {}) {
    const secrets = readSecrets();
    const token = provider.authMode === 'bearer' ? resolveSecretValue(secrets[provider.id], env) : '';
    const headers = { accept: 'application/json' };
    if (token) headers.authorization = `Bearer ${token}`;

    const url = `${provider.baseUrl}/models`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetchImpl(url, {
        method: 'GET',
        headers,
        redirect: 'error',
        signal: controller.signal
      });
      if (!res.ok) {
        return { ok: false, online: false, models: [], blockedLoopbackCount: 0, error: `HTTP ${res.status}` };
      }
      const rawText = await res.text();
      if (Buffer.byteLength(rawText, 'utf8') > 512 * 1024) {
        return { ok: false, online: false, models: [], blockedLoopbackCount: 0, error: '模型列表响应过大' };
      }
      const data = JSON.parse(rawText);
      const rawList = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
      const models = [];
      let blockedLoopbackCount = 0;
      for (const item of rawList) {
        const id = String(typeof item === 'string' ? item : item?.id || item?.name || '').trim();
        if (!id) continue;
        if (blockLoopback && isBlockedLoopbackModel(id)) {
          blockedLoopbackCount += 1;
          continue;
        }
        models.push({
          id,
          ownedBy: typeof item === 'object' ? String(item?.owned_by || item?.provider || '') : ''
        });
      }
      return { ok: true, online: true, models, blockedLoopbackCount, error: '' };
    } catch (err) {
      const msg =
        err?.name === 'AbortError'
          ? '连接超时'
          : err?.cause?.code === 'ECONNREFUSED'
            ? `未启动 (${provider.baseUrl})`
            : err?.message || '连接失败';
      return { ok: false, online: false, models: [], blockedLoopbackCount: 0, error: msg };
    } finally {
      clearTimeout(timer);
    }
  }

  async function buildSnapshot({ probe = true } = {}) {
    const cfg = readConfig();
    const secrets = readSecrets();
    const clis = probe ? await discoverLocalClis({ env, execImpl }) : Object.values(CLI_SPECS).map((s) => ({
      id: s.id,
      name: s.name,
      installed: false,
      binPath: '',
      version: ''
    }));
    const cliById = new Map(clis.map((c) => [c.id, c]));

    const providers = await Promise.all(
      cfg.providers.map(async (p) => {
        const rawSec = secrets[p.id] || '';
        const status = probe && p.enabled
          ? await discoverProviderModels(p, { blockLoopback: cfg.defaults.blockAntigravityLoopback })
          : { ok: false, online: false, models: [], blockedLoopbackCount: 0, error: p.enabled ? '' : '已停用' };
        return {
          ...p,
          hasKey: Boolean(rawSec),
          keyPreview: maskSecret(rawSec),
          online: status.online,
          models: status.models,
          blockedLoopbackCount: status.blockedLoopbackCount,
          probeError: status.error
        };
      })
    );
    const providerById = new Map(providers.map((p) => [p.id, p]));

    const agents = cfg.agents.map((a) => {
      let ready = false;
      let unavailableReason = '';
      if (!a.enabled) {
        unavailableReason = '已禁用';
      } else if (a.engine === 'cli') {
        const cli = cliById.get(a.cliProvider);
        ready = Boolean(cli?.installed);
        if (!ready) unavailableReason = `未在本机检测到 ${a.cliProvider} CLI`;
      } else {
        const prov = providerById.get(a.providerId);
        if (!prov) {
          unavailableReason = `Provider 不存在: ${a.providerId}`;
        } else if (!prov.enabled) {
          unavailableReason = `Provider 已停用: ${prov.name}`;
        } else if (cfg.defaults.blockAntigravityLoopback && isBlockedLoopbackModel(a.model)) {
          unavailableReason = '已拦截 Antigravity 回环模型（Google 合规护栏）';
        } else if (!a.model) {
          unavailableReason = '尚未选择模型';
        } else {
          ready = probe ? prov.online : true;
          if (!ready) unavailableReason = prov.probeError || '网关离线';
        }
      }
      return { ...a, ready, unavailableReason };
    });

    const audit = readAudit();
    const byAgent = {};
    let totalCalls = 0;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalTokens = 0;
    let hasEstimated = false;
    for (const r of audit) {
      if (!r || !r.ok) continue;
      totalCalls += 1;
      const tIn = Number(r.inputTokens) || 0;
      const tOut = Number(r.outputTokens) || 0;
      const tAll = Number(r.totalTokens) || tIn + tOut;
      totalInputTokens += tIn;
      totalOutputTokens += tOut;
      totalTokens += tAll;
      if (r.estimated) hasEstimated = true;
      const aid = r.agentId || '';
      if (aid) {
        if (!byAgent[aid]) byAgent[aid] = { calls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 };
        byAgent[aid].calls += 1;
        byAgent[aid].inputTokens += tIn;
        byAgent[aid].outputTokens += tOut;
        byAgent[aid].totalTokens += tAll;
      }
    }

    return {
      ok: true,
      defaults: cfg.defaults,
      providers,
      clis,
      agents,
      presets: PRESET_TEMPLATES,
      audit,
      usageSummary: {
        totalCalls,
        totalInputTokens,
        totalOutputTokens,
        totalTokens,
        hasEstimated,
        byAgent
      }
    };
  }

  async function runHttpSubagent({ agent, provider, cfg, task, cwd = '', files = [], timeoutSec }) {
    const startMs = Date.now();
    if (cfg.defaults.blockAntigravityLoopback && isBlockedLoopbackModel(agent.model)) {
      return {
        ok: false,
        agent: agent.id,
        engine: 'http',
        model: agent.model,
        durationMs: 0,
        output: '',
        error: '已拒绝调用 antigravity/* 回环模型，遵守 Google Antigravity 合规护栏'
      };
    }
    if (!provider || !provider.enabled) {
      return {
        ok: false,
        agent: agent.id,
        engine: 'http',
        model: agent.model,
        durationMs: 0,
        output: '',
        error: `HTTP Provider 不可用或已停用: ${agent.providerId}`
      };
    }
    if (!agent.model) {
      return {
        ok: false,
        agent: agent.id,
        engine: 'http',
        model: '',
        durationMs: 0,
        output: '',
        error: '该 HTTP Subagent 尚未绑定具体模型 ID'
      };
    }

    const secrets = readSecrets();
    const token = provider.authMode === 'bearer' ? resolveSecretValue(secrets[provider.id], env) : '';
    const headers = {
      'content-type': 'application/json',
      accept: 'application/json'
    };
    if (token) headers.authorization = `Bearer ${token}`;

    const packed = packWorkspaceFiles({ cwd, files, maxTotalBytes: cfg.defaults.maxContextBytes });
    const messages = [];
    if (agent.systemPrompt) {
      messages.push({ role: 'system', content: agent.systemPrompt });
    }
    const userBody = packed.text
      ? `<context_files>\n${packed.text}\n</context_files>\n\n${String(task || '').trim()}`
      : String(task || '').trim();
    messages.push({ role: 'user', content: userBody });

    const payload = {
      model: agent.model,
      messages,
      stream: false
    };
    if (agent.temperature !== null && agent.temperature !== undefined) {
      payload.temperature = agent.temperature;
    }
    if (agent.reasoningEffort) {
      payload.reasoning_effort = agent.reasoningEffort;
    }

    const effTimeoutMs = clampInt(timeoutSec || agent.timeoutSec, MIN_TIMEOUT_SEC, MAX_TIMEOUT_SEC, DEFAULT_TIMEOUT_SEC) * 1000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), effTimeoutMs);

    try {
      const res = await fetchImpl(`${provider.baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        redirect: 'error',
        signal: controller.signal
      });
      const rawText = await res.text();
      if (!res.ok) {
        return {
          ok: false,
          agent: agent.id,
          engine: 'http',
          model: agent.model,
          durationMs: Date.now() - startMs,
          output: '',
          includedFiles: packed.included,
          skippedFiles: packed.skipped,
          error: `网关返回 HTTP ${res.status}: ${rawText.slice(0, 260)}`
        };
      }
      const data = JSON.parse(rawText);
      const choice = Array.isArray(data?.choices) ? data.choices[0] : null;
      const msgContent = choice?.message?.content;
      const text = Array.isArray(msgContent)
        ? msgContent.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('')
        : String(msgContent || choice?.text || '');
      const trunc = truncateOutputIfNeeded(agent.id, text.trim());
      const durationMs = Date.now() - startMs;
      const usage = normalizeSubagentUsage(data?.usage, {
        promptText: `${agent.systemPrompt || ''}\n${userBody}`,
        outputText: text,
        durationMs
      });
      return {
        ok: true,
        agent: agent.id,
        engine: 'http',
        model: String(data?.model || agent.model),
        durationMs,
        output: trunc.output,
        truncated: trunc.truncated,
        fullOutputPath: trunc.fullOutputPath,
        includedFiles: packed.included,
        skippedFiles: packed.skipped,
        usage
      };
    } catch (err) {
      return {
        ok: false,
        agent: agent.id,
        engine: 'http',
        model: agent.model,
        durationMs: Date.now() - startMs,
        output: '',
        includedFiles: packed.included,
        skippedFiles: packed.skipped,
        error:
          err?.name === 'AbortError'
            ? `请求超时（>${Math.round(effTimeoutMs / 1000)}s）`
            : err?.cause?.code === 'ECONNREFUSED'
              ? `无法连接网关 ${provider.baseUrl}`
              : err?.message || 'HTTP 请求失败'
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function runCliSubagent({ agent, cfg, task, cwd = '', files = [], timeoutSec }) {
    const startMs = Date.now();
    const binPath = await resolveCliBinary(agent.cliProvider, { env });
    if (!binPath) {
      return {
        ok: false,
        agent: agent.id,
        engine: 'cli',
        model: agent.model || agent.cliProvider,
        durationMs: 0,
        output: '',
        error: `未在本机找到 ${agent.cliProvider} CLI，请确认已安装`
      };
    }

    const workDir = cwd && fs.existsSync(cwd) ? fs.realpathSync(cwd) : process.cwd();
    const packed = packWorkspaceFiles({ cwd: workDir, files, maxTotalBytes: cfg.defaults.maxContextBytes });
    const tmpOutFile =
      agent.cliProvider === 'codex'
        ? path.join(os.tmpdir(), `isdou-subagent-${process.pid}-${crypto.randomUUID()}.txt`)
        : '';

    const cmdSpec = buildCliCommandSpec({
      cliProvider: agent.cliProvider,
      binPath,
      model: agent.model,
      permissionMode: agent.permissionMode,
      systemPrompt: agent.systemPrompt,
      task,
      packedFilesText: packed.text,
      tmpOutFile
    });

    const effTimeoutMs = clampInt(timeoutSec || agent.timeoutSec, MIN_TIMEOUT_SEC, MAX_TIMEOUT_SEC, DEFAULT_TIMEOUT_SEC) * 1000;

    return await new Promise((resolve) => {
      let stdout = '';
      let stderr = '';
      let timedOut = false;
      let settled = false;

      const child = spawnImpl(cmdSpec.bin, cmdSpec.args, {
        cwd: workDir,
        env,
        shell: false,
        detached: process.platform !== 'win32',
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe']
      });

      const timer = setTimeout(() => {
        timedOut = true;
        killProcessGroup(child);
      }, effTimeoutMs);

      const finish = (code, spawnErr = null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);

        let tmpOutContent = '';
        if (tmpOutFile) {
          try {
            if (fs.existsSync(tmpOutFile)) {
              tmpOutContent = fs.readFileSync(tmpOutFile, 'utf8');
              fs.unlinkSync(tmpOutFile);
            }
          } catch {}
        }

        const durationMs = Date.now() - startMs;
        if (spawnErr) {
          resolve({
            ok: false,
            agent: agent.id,
            engine: 'cli',
            model: agent.model || agent.cliProvider,
            durationMs,
            output: '',
            error: `启动 ${agent.cliProvider} 失败: ${spawnErr.message}`
          });
          return;
        }
        if (timedOut) {
          resolve({
            ok: false,
            agent: agent.id,
            engine: 'cli',
            model: agent.model || agent.cliProvider,
            durationMs,
            output: '',
            error: `${agent.cliProvider} CLI 执行超时（>${Math.round(effTimeoutMs / 1000)}s），已终止进程组`
          });
          return;
        }

        const parsed = parseCliOutput(cmdSpec.parser, stdout, tmpOutContent);
        if (code !== 0 && !parsed.text) {
          resolve({
            ok: false,
            agent: agent.id,
            engine: 'cli',
            model: agent.model || agent.cliProvider,
            durationMs,
            output: '',
            exitCode: code,
            error: `${agent.cliProvider} 退出码 ${code}: ${(stderr || stdout || '无错误输出').trim().slice(0, 320)}`
          });
          return;
        }
        const trunc = truncateOutputIfNeeded(agent.id, parsed.text || stdout.trim());
        const usage = normalizeSubagentUsage(parsed.usage, {
          promptText: cmdSpec.stdinText,
          outputText: parsed.text || stdout.trim(),
          durationMs
        });
        resolve({
          ok: code === 0,
          agent: agent.id,
          engine: 'cli',
          model: agent.model || agent.cliProvider,
          permissionMode: agent.permissionMode,
          durationMs,
          exitCode: code,
          output: trunc.output,
          truncated: trunc.truncated,
          fullOutputPath: trunc.fullOutputPath,
          includedFiles: packed.included,
          skippedFiles: packed.skipped,
          usage,
          error: code === 0 ? '' : `${agent.cliProvider} 退出码 ${code}`
        });
      };

      child.stdout?.on('data', (chunk) => {
        if (stdout.length < 512 * 1024) stdout += chunk.toString('utf8');
      });
      child.stderr?.on('data', (chunk) => {
        if (stderr.length < 128 * 1024) stderr += chunk.toString('utf8');
      });
      child.on('error', (err) => finish(-1, err));
      child.on('close', (code) => finish(typeof code === 'number' ? code : -1));

      try {
        child.stdin?.end(cmdSpec.stdinText);
      } catch {}
    });
  }

  async function runSubagent({ agent: agentRef, task, cwd = '', files = [], timeoutSec } = {}) {
    const rawRef = String(agentRef || '').trim().replace(/^@+/, '').trim();
    const cleanId = normalizeAgentId(rawRef);
    const cleanTask = String(task || '').trim();
    if (!rawRef) return { ok: false, error: '缺少有效的 Subagent 名称或 ID' };
    if (!cleanTask) return { ok: false, error: 'task 不能为空' };

    const cfg = readConfig();
    const lowerRef = rawRef.toLowerCase();
    const agent =
      (cleanId && cfg.agents.find((a) => a.id === cleanId)) ||
      cfg.agents.find((a) => String(a.name || '').trim().toLowerCase() === lowerRef) ||
      null;
    if (!agent) {
      return { ok: false, agent: cleanId || rawRef, error: `未找到 Subagent 角色: ${rawRef}` };
    }
    if (!agent.enabled) {
      return { ok: false, agent: agent.id, error: `Subagent 角色「${agent.name}」当前已禁用` };
    }

    let result;
    if (agent.engine === 'cli') {
      result = await runCliSubagent({ agent, cfg, task: cleanTask, cwd, files, timeoutSec });
    } else {
      const provider = cfg.providers.find((p) => p.id === agent.providerId) || null;
      result = await runHttpSubagent({ agent, provider, cfg, task: cleanTask, cwd, files, timeoutSec });
    }

    const u = result?.usage || null;
    appendAudit({
      at: new Date().toISOString(),
      agentId: agent.id,
      agentName: agent.name,
      engine: agent.engine,
      model: result.model || agent.model || agent.cliProvider,
      ok: Boolean(result.ok),
      durationMs: Number(result.durationMs || 0),
      inputTokens: Number(u?.inputTokens || 0),
      outputTokens: Number(u?.outputTokens || 0),
      totalTokens: Number(u?.totalTokens || 0),
      cachedTokens: Number(u?.cachedTokens || 0),
      reasoningTokens: Number(u?.reasoningTokens || 0),
      tokensPerSec: u?.tokensPerSec ?? null,
      estimated: Boolean(u?.estimated),
      truncated: Boolean(result.truncated),
      error: result.error ? String(result.error).slice(0, 140) : ''
    });

    return result;
  }

  async function runSubagentsParallel({ tasks = [], cwd = '', timeoutSec } = {}) {
    if (!Array.isArray(tasks) || tasks.length === 0) {
      return { ok: false, error: 'tasks 列表不能为空', results: [] };
    }
    const cfg = readConfig();
    const limit = clampInt(cfg.defaults.maxConcurrency, 1, MAX_CONCURRENCY, MAX_CONCURRENCY);
    const slice = tasks.slice(0, 12);
    const results = new Array(slice.length);
    let cursor = 0;

    const workers = Array.from({ length: Math.min(limit, slice.length) }, async () => {
      while (cursor < slice.length) {
        const idx = cursor++;
        const item = slice[idx] || {};
        results[idx] = await runSubagent({
          agent: item.agent,
          task: item.task,
          cwd: item.cwd || cwd,
          files: item.files || [],
          timeoutSec: item.timeoutSec || timeoutSec
        });
      }
    });
    await Promise.all(workers);

    return {
      ok: results.some((r) => r?.ok),
      total: results.length,
      succeeded: results.filter((r) => r?.ok).length,
      results
    };
  }

  async function handleAction(req = {}) {
    const action = String(req?.action || 'getSnapshot').trim();

    if (action === 'getSnapshot') {
      return await buildSnapshot({ probe: req?.probe !== false });
    }

    if (action === 'upsertProvider') {
      const cfg = readConfig();
      const raw = req?.provider || {};
      const id = normalizeAgentId(raw.id || raw.name);
      if (!id) throw new Error('Provider ID 须为 2-48 位小写字母、数字或短横线');
      const baseUrl = normalizeBaseUrl(raw.baseUrl);
      if (!baseUrl) throw new Error('请填写合法的 http(s) Base URL');
      const existingIdx = cfg.providers.findIndex((p) => p.id === id);
      const nextItem = {
        id,
        name: String(raw.name || id).trim().slice(0, 64),
        kind: 'openai-http',
        baseUrl,
        authMode: raw.authMode === 'bearer' ? 'bearer' : 'none',
        builtin: existingIdx >= 0 ? Boolean(cfg.providers[existingIdx].builtin) : false,
        enabled: raw.enabled !== false
      };
      if (existingIdx >= 0) cfg.providers[existingIdx] = nextItem;
      else cfg.providers.push(nextItem);
      writeConfig(cfg);

      if (typeof raw.apiKey === 'string') {
        const secrets = readSecrets();
        const trimmedKey = raw.apiKey.trim();
        if (trimmedKey) secrets[id] = trimmedKey;
        else if (raw.clearApiKey) delete secrets[id];
        writeSecrets(secrets);
      }
      return await buildSnapshot({ probe: true });
    }

    if (action === 'deleteProvider') {
      const id = normalizeAgentId(req?.id);
      const cfg = readConfig();
      const target = cfg.providers.find((p) => p.id === id);
      if (!target) throw new Error(`未找到 Provider: ${id}`);
      if (target.builtin) throw new Error('内置 Provider 不可删除，可停用');
      cfg.providers = cfg.providers.filter((p) => p.id !== id);
      writeConfig(cfg);
      const secrets = readSecrets();
      if (secrets[id]) {
        delete secrets[id];
        writeSecrets(secrets);
      }
      return await buildSnapshot({ probe: true });
    }

    if (action === 'upsertAgent') {
      const cfg = readConfig();
      const raw = req?.agent || {};
      const id = normalizeAgentId(raw.id || raw.name);
      if (!id) throw new Error('角色 ID 须为 2-48 位小写字母、数字或短横线');
      const engine = raw.engine === 'cli' ? 'cli' : 'http';
      if (engine === 'http' && cfg.defaults.blockAntigravityLoopback && isBlockedLoopbackModel(raw.model)) {
        throw new Error('已拦截 antigravity/* 回环模型，遵守 Google Antigravity 合规护栏');
      }
      const nextAgent = {
        id,
        name: String(raw.name || id).trim().slice(0, 64),
        description: String(raw.description || '').trim().slice(0, 240),
        enabled: raw.enabled !== false,
        engine,
        providerId: engine === 'http' ? normalizeAgentId(raw.providerId) || 'magpie-local' : '',
        cliProvider: engine === 'cli' && CLI_SPECS[raw.cliProvider] ? raw.cliProvider : engine === 'cli' ? 'codex' : '',
        model: String(raw.model || '').trim().slice(0, 160),
        permissionMode: engine === 'cli' && raw.permissionMode === 'workspace-write' ? 'workspace-write' : 'read-only',
        reasoningEffort: String(raw.reasoningEffort || '').trim().toLowerCase(),
        temperature: raw.temperature === '' || raw.temperature === undefined ? null : raw.temperature,
        systemPrompt: String(raw.systemPrompt || '').trim().slice(0, 8000),
        timeoutSec: clampInt(raw.timeoutSec, MIN_TIMEOUT_SEC, MAX_TIMEOUT_SEC, cfg.defaults.timeoutSec)
      };
      const existingIdx = cfg.agents.findIndex((a) => a.id === id);
      if (existingIdx >= 0) cfg.agents[existingIdx] = nextAgent;
      else cfg.agents.push(nextAgent);
      writeConfig(cfg);
      return await buildSnapshot({ probe: true });
    }

    if (action === 'toggleAgent') {
      const id = normalizeAgentId(req?.id);
      const cfg = readConfig();
      const target = cfg.agents.find((a) => a.id === id);
      if (!target) throw new Error(`未找到角色: ${id}`);
      target.enabled = typeof req?.enabled === 'boolean' ? req.enabled : !target.enabled;
      writeConfig(cfg);
      return await buildSnapshot({ probe: false });
    }

    if (action === 'deleteAgent') {
      const id = normalizeAgentId(req?.id);
      const cfg = readConfig();
      cfg.agents = cfg.agents.filter((a) => a.id !== id);
      writeConfig(cfg);
      return await buildSnapshot({ probe: false });
    }

    if (action === 'addPreset') {
      const presetId = String(req?.presetId || '').trim();
      const preset = PRESET_TEMPLATES.find((p) => p.id === presetId);
      if (!preset) throw new Error(`未知预设模板: ${presetId}`);
      const cfg = readConfig();
      let candidateId = preset.id;
      let suffix = 2;
      while (cfg.agents.some((a) => a.id === candidateId)) {
        candidateId = `${preset.id}-${suffix++}`;
      }
      const next = { ...preset, id: candidateId, enabled: true };
      // HTTP 预设自动填第一个可用非回环模型（如果网关在线）
      if (next.engine === 'http' && !next.model) {
        const prov = cfg.providers.find((p) => p.id === next.providerId && p.enabled);
        if (prov) {
          const probeRes = await discoverProviderModels(prov, { blockLoopback: cfg.defaults.blockAntigravityLoopback });
          if (probeRes.ok && probeRes.models.length > 0) {
            next.model = probeRes.models[0].id;
          }
        }
      }
      cfg.agents.push(next);
      writeConfig(cfg);
      return await buildSnapshot({ probe: true });
    }

    if (action === 'testAgent') {
      return await runSubagent({
        agent: req?.id || req?.agent,
        task: req?.task || '请用一句话自我介绍，并确认当前连接正常。',
        cwd: req?.cwd || '',
        files: Array.isArray(req?.files) ? req.files : [],
        timeoutSec: req?.timeoutSec
      });
    }

    if (action === 'probeProvider') {
      const id = normalizeAgentId(req?.id);
      const cfg = readConfig();
      const prov = cfg.providers.find((p) => p.id === id);
      if (!prov) throw new Error(`未找到 Provider: ${id}`);
      const res = await discoverProviderModels(prov, { blockLoopback: cfg.defaults.blockAntigravityLoopback });
      return { ok: res.ok, id, ...res };
    }

    throw new Error(`不支持的 Subagent 工坊操作: ${action}`);
  }

  return {
    configPath,
    secretsPath,
    readConfig,
    writeConfig,
    readSecrets,
    buildSnapshot,
    runSubagent,
    runSubagentsParallel,
    handleAction
  };
}
