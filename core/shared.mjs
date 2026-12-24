/**
 * antigravity-codex-theme · Shared Runtime & Installer Utilities (core/shared.mjs)
 */
import fs from 'node:fs';
import http from 'node:http';
import { spawnSync } from 'node:child_process';

export const DEFAULT_ALLOWED_ORIGINS = [
  'http://127.0.0.1',
  'https://127.0.0.1',
  'http://localhost',
  'https://localhost',
  'vscode-file://',
  'plugin://swarm--'
];

export const NON_HOST_CMD_RE =
  /--type=|--crashpad|--utility-sub-type=|--import=|sidecar_sdk|--ms-enable-electron-run-as-node/i;

export function stripUtf8Bom(raw) {
  if (typeof raw !== 'string') return '';
  return raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
}

export function sleepSync(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return;
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.round(ms));
  } catch {}
}

export function isPidAlive(pid) {
  if (!pid || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

export function parsePosixEtimeSeconds(raw) {
  const s = String(raw || '').trim();
  if (!s) return Infinity;
  let days = 0;
  let rest = s;
  const dashIdx = s.indexOf('-');
  if (dashIdx !== -1) {
    days = parseInt(s.slice(0, dashIdx), 10);
    if (!Number.isFinite(days)) return Infinity;
    rest = s.slice(dashIdx + 1);
  }
  const parts = rest.split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n))) return Infinity;
  if (parts.length === 3) return days * 86400 + parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return days * 86400 + parts[0] * 60 + parts[1];
  if (parts.length === 1) return days * 86400 + parts[0];
  return Infinity;
}

export function isAllowedOrigin(urlStr, allowedOrigins = DEFAULT_ALLOWED_ORIGINS) {
  if (!urlStr || typeof urlStr !== 'string') return false;
  let url;
  try { url = new URL(urlStr); } catch { return false; }
  if (url.username || url.password || !url.hostname) return false;
  const origins = Array.isArray(allowedOrigins) ? allowedOrigins : DEFAULT_ALLOWED_ORIGINS;
  return origins.some(rule => {
    if (rule === 'vscode-file://') return url.protocol === 'vscode-file:' && url.host === 'vscode-app';
    if (rule === 'plugin://swarm--') return url.protocol === 'plugin:' && /^swarm--[a-z0-9-]+$/i.test(url.host);
    try {
      const allowed = new URL(rule);
      if (allowed.username || allowed.password || url.protocol !== allowed.protocol || url.hostname !== allowed.hostname) return false;
      // The built-in HTTP(S) workbench uses an ephemeral loopback port.
      const dynamicLoopback = DEFAULT_ALLOWED_ORIGINS.includes(rule);
      if (!dynamicLoopback && url.port !== allowed.port) return false;
      const prefix = allowed.pathname.replace(/\/$/, '');
      return !prefix || url.pathname === prefix || url.pathname.startsWith(prefix + '/');
    } catch { return false; }
  });
}

export function readPortFromFile(portFile) {
  try {
    const raw = fs.readFileSync(portFile, 'utf8').trim();
    const lines = raw.split(/\r?\n/);
    const port = parseInt(lines[0], 10);
    return Number.isFinite(port) && port > 0 ? port : null;
  } catch {
    return null;
  }
}

export function fetchTargetsFromPort(port, timeoutMs = 450) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/json/list', timeout: timeoutMs }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          const targets = JSON.parse(data);
          resolve(Array.isArray(targets) ? targets.filter(target => {
            try {
              const ws = new URL(target.webSocketDebuggerUrl);
              return ws.protocol === 'ws:' && ['127.0.0.1', 'localhost', '[::1]'].includes(ws.hostname) &&
                Number(ws.port || 80) === port && !ws.username && !ws.password;
            } catch { return false; }
          }) : []);
        } catch {
          resolve([]);
        }
      });
    });
    req.on('error', () => resolve([]));
    req.on('timeout', () => {
      req.destroy();
      resolve([]);
    });
  });
}

function skipJsoncTrivia(raw, startIdx) {
  let k = startIdx;
  const len = raw.length;
  while (k < len) {
    if (/\s/.test(raw[k])) {
      k++;
    } else if (raw[k] === '/' && raw[k + 1] === '/') {
      k += 2;
      while (k < len && raw[k] !== '\n') k++;
    } else if (raw[k] === '/' && raw[k + 1] === '*') {
      k += 2;
      while (k + 1 < len && !(raw[k] === '*' && raw[k + 1] === '/')) k++;
      k += 2;
    } else {
      break;
    }
  }
  return k;
}

export function inspectJsoncRootObject(raw, targetProp = 'remote-debugging-port') {
  let i = 0;
  const len = raw.length;
  let depth = 0;
  let openBraceIdx = -1;
  let closeBraceIdx = -1;
  let hasTopProps = false;
  let hasRemoteDebuggingPort = false;
  let targetIntValue = null;
  let targetRange = null;
  let precedingComma = -1;

  while (i < len) {
    const ch = raw[i];
    const next = i + 1 < len ? raw[i + 1] : '';

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && raw[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i + 1 < len && !(raw[i] === '*' && raw[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (ch === '"') {
      const keyStart = i;
      i++;
      let val = '';
      while (i < len) {
        if (raw[i] === '\\') {
          val += raw.slice(i, i + 2);
          i += 2;
          continue;
        }
        if (raw[i] === '"') {
          i++;
          break;
        }
        val += raw[i++];
      }
      if (depth === 1 && openBraceIdx !== -1 && closeBraceIdx === -1) {
        hasTopProps = true;
        if (val === targetProp) {
          const k = skipJsoncTrivia(raw, i);
          if (raw[k] === ':') {
            hasRemoteDebuggingPort = true;
            const vStart = skipJsoncTrivia(raw, k + 1);
            const numMatch = raw.slice(vStart).match(/^(\d+)/);
            if (numMatch) {
              const parsed = parseInt(numMatch[1], 10);
              if (Number.isFinite(parsed) && parsed > 0) {
                targetIntValue = parsed;
                const end = vStart + numMatch[0].length;
                const nextToken = skipJsoncTrivia(raw, end);
                if (raw[nextToken] === ',' || raw[nextToken] === '}') {
                  targetRange = { start: keyStart, end, comma: raw[nextToken] === ',' ? nextToken : precedingComma };
                }
              }
            }
          }
        }
      }
      continue;
    }

    if (ch === '{' || ch === '[') {
      if (ch === '{' && depth === 0 && openBraceIdx === -1) {
        openBraceIdx = i;
      }
      depth++;
    } else if (ch === '}' || ch === ']') {
      depth--;
      if (depth === 0 && openBraceIdx !== -1 && closeBraceIdx === -1) {
        closeBraceIdx = i;
      }
    } else if (depth === 1 && openBraceIdx !== -1 && closeBraceIdx === -1 && !/\s/.test(ch)) {
      if (ch === ',') precedingComma = i;
      hasTopProps = true;
    }
    i++;
  }

  return {
    openBraceIdx,
    closeBraceIdx,
    hasTopProps,
    hasRemoteDebuggingPort,
    targetIntValue,
    targetRange
  };
}

export function extractJsoncNumberProperty(raw, propName = 'remote-debugging-port') {
  if (!raw || typeof raw !== 'string') return null;
  return inspectJsoncRootObject(raw, propName).targetIntValue;
}

export function isConfirmedDaemonPid(pid, extraPatterns = []) {
  if (!pid || pid <= 0 || pid === process.pid) return false;
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  if (process.platform === 'win32') {
    try {
      const res = spawnSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], {
        windowsHide: true,
        encoding: 'utf8',
        timeout: 1500
      });
      const out = String(res.stdout || '').toLowerCase();
      return out.includes('node.exe');
    } catch {
      return false;
    }
  }
  try {
    const res = spawnSync('ps', ['-p', String(pid), '-o', 'args='], {
      encoding: 'utf8',
      timeout: 1500
    });
    if (res.error || res.status !== 0) return false;
    const argsOut = String(res.stdout || '');
    return (
      argsOut.includes('daemon.mjs') ||
      argsOut.includes('antigravity-codex-daemon.mjs') ||
      extraPatterns.some((pat) => pat && argsOut.includes(pat))
    );
  } catch {
    return false;
  }
}

export function resolveStableNodeExecPath() {
  if (process.platform === 'darwin') {
    try {
      const realCurrent = fs.realpathSync(process.execPath);
      for (const candidate of [
        '/opt/homebrew/bin/node',
        '/opt/homebrew/opt/node@22/bin/node',
        '/usr/local/bin/node',
        '/usr/local/opt/node@22/bin/node'
      ]) {
        if (fs.existsSync(candidate) && fs.realpathSync(candidate) === realCurrent) {
          return candidate;
        }
      }
    } catch {}
  }
  return process.execPath;
}

/**
 * 内置可插拔功能模块目录（供守护进程、安装器与面板开关共用单一数据源）
 */
export const BUILTIN_MODULES_CATALOG = Object.freeze([
  { id: 'theme', group: 'appearance', label: '极简主题与侧栏', shortcut: '' },
  { id: 'composerBar', group: 'appearance', label: '推理档位与配额徽章', shortcut: '' },
  { id: 'companion', group: 'appearance', label: '小豆工作台伴侣', shortcut: '' },
  { id: 'i18n', group: 'appearance', label: '官方中文语言包', shortcut: '' },
  { id: 'metrics', group: 'appearance', label: '会话与回答统计', shortcut: '' },
  { id: 'assetLibrary', group: 'productivity', label: 'UI 参考图资产库', shortcut: '⌥⇧A · @@' },
  { id: 'filePreview', group: 'productivity', label: '右侧文件渲染预览', shortcut: '' },
  { id: 'projectBoard', group: 'productivity', label: '项目进度看板', shortcut: '⌥⇧B' },
  { id: 'skillDex', group: 'productivity', label: 'SkillDex 技能图鉴', shortcut: '⌘⇧K' },
  { id: 'worktreeCleaner', group: 'productivity', label: 'Worktree 清理工作台', shortcut: '⌥⇧W' },
  { id: 'articleStudio', group: 'productivity', label: 'Article Studio 写作插件', shortcut: '' },
  { id: 'conversationFork', group: 'productivity', label: '对话分支 Fork', shortcut: '' },
  { id: 'promptSuggestions', group: 'productivity', label: 'Tab 提示词联想', shortcut: 'Tab' },
  { id: 'projectHider', group: 'productivity', label: '侧栏项目隐藏', shortcut: '' },
  { id: 'accountSwitcher', group: 'productivity', label: '原生一键切号', shortcut: '' },
  { id: 'folderDrop', group: 'productivity', label: '拖放文件夹打开项目', shortcut: '' },
  { id: 'approvalBar', group: 'productivity', label: '后台审批悬浮条与返航', shortcut: '⌥⇧←' },
  { id: 'modelSubagents', group: 'productivity', label: '外部模型 Subagent 工坊', shortcut: '⌥⇧S' },
  { id: 'nodeScanner', group: 'productivity', label: 'AI 节点送中体检台', shortcut: '⌥⇧G' },
  { id: 'quotaResume', group: 'productivity', label: '配额恢复自动续跑', shortcut: '' },
  { id: 'deadlockHealer', group: 'system', label: '设置防卡死修复', shortcut: '' },
  { id: 'zoomShortcuts', group: 'system', label: '缩放快捷键', shortcut: '⌘ +/-/0' },
  { id: 'cdpAutoRelaunch', group: 'system', label: 'CDP 守护与自动重连', shortcut: '' },
  { id: 'customCss', group: 'system', label: '自定义 CSS 样式', shortcut: '' },
  { id: 'customJs', group: 'system', label: '自定义 JS 脚本', shortcut: '' }
]);

export const DEFAULT_MODULES = Object.freeze(
  Object.fromEntries(BUILTIN_MODULES_CATALOG.map((item) => [item.id, item.id !== 'promptSuggestions']))
);

export const KNOWN_MODULE_KEYS = Object.freeze(BUILTIN_MODULES_CATALOG.map((item) => item.id));

/**
 * 归一化用户配置中的 modules 开关对象，保留既有字段并兼容历史别名
 */
export function normalizeModulesConfig(userCfg = {}, extraOverrides = {}) {
  const rawModules = Object.assign({}, userCfg.features || {}, userCfg.modules || {});
  if (typeof rawModules.metricsCapsule === 'boolean' && typeof rawModules.metrics !== 'boolean') {
    rawModules.metrics = rawModules.metricsCapsule;
  }
  const normalized = {};
  for (const key of KNOWN_MODULE_KEYS) {
    if (typeof extraOverrides[key] === 'boolean') {
      normalized[key] = extraOverrides[key];
    } else if (typeof rawModules[key] === 'boolean') {
      normalized[key] = rawModules[key];
    } else {
      normalized[key] = DEFAULT_MODULES[key];
    }
  }
  // Prior installations shipped promptSuggestions=true without an explicit choice.
  normalized.promptSuggestions = normalized.promptSuggestions && userCfg.promptSuggestionsOptIn === true;
  return normalized;
}

