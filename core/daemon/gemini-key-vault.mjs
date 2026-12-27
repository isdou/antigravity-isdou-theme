/**
 * core/daemon/gemini-key-vault.mjs — Gemini API Key 保险箱与后端无损热重启切换器
 *
 * 解决 Antigravity 原生痛点：
 * 1. 原生只有「保存」与「彻底删除密钥」两个极端，想切回 Google 账号套餐额度必须删掉 Key，下次想用又得去 AI Studio 重新复制粘贴。
 * 2. 原生每次切换都要求整机退出重启 Electron 窗口（relaunchApp），体验极重。
 *
 * 本模块做法：
 * - 将用户填过的 Gemini API Key 以 0600 权限隔离保存在 state/gemini-api-key-vault.json（前端永远只收到 hasVaultKey / vaultKeySuffix / vaultKeyLength，绝不回传明文，除非执行 restoreKey 时在后端或受控单次注入）。
 * - 提供 restartLanguageServer：向当前通道对应的 Antigravity 子进程 language_server 发送 SIGTERM（利用 Electron 主进程内置的 monitorLsCrashInternal 自动在 ~0.8s 内原地重拉新 LS 并自动热刷新窗口 URL，不退出整个 App）。
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

function writeVaultAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, filePath);
    if (process.platform !== 'win32') {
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

function readVaultSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return { apiKey: '', updatedAt: 0 };
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!parsed || typeof parsed !== 'object') return { apiKey: '', updatedAt: 0 };
    return {
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '',
      updatedAt: Number(parsed.updatedAt) || 0
    };
  } catch {
    return { apiKey: '', updatedAt: 0 };
  }
}

export function summarizeVaultKey(rawKey) {
  const k = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!k) {
    return { hasVaultKey: false, vaultKeyLength: 0, vaultKeySuffix: '', maskedPreview: '' };
  }
  const suffix = k.slice(-2);
  const dotCount = Math.max(8, Math.min(k.length, 16) - suffix.length);
  return {
    hasVaultKey: true,
    vaultKeyLength: k.length,
    vaultKeySuffix: suffix,
    maskedPreview: `${'•'.repeat(dotCount)}${suffix}`
  };
}

/**
 * 在当前机器进程表中精确定位对应通道（insiders / stable）正在运行的 Antigravity `language_server` 子进程 PID。
 * 严格校验命令行同时包含 `language_server` 与 `--app_data_dir antigravity(-insiders)`，绝不误杀其他 IDE 进程。
 */
export async function findAntigravityLanguageServerPids(channel = 'insiders', { execFileImpl = execFileAsync } = {}) {
  const appDataDir = channel === 'insiders' ? 'antigravity-insiders' : 'antigravity';
  if (process.platform === 'win32') {
    return [];
  }
  try {
    const { stdout } = await execFileImpl('ps', ['-Ao', 'pid=,args='], { timeout: 3000 });
    const pids = [];
    const flagRe = new RegExp(`--app_data_dir(?:=|\\s+)${appDataDir}(?:\\s|$)`);
    for (const line of String(stdout || '').split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.includes('language_server')) continue;
      if (!trimmed.includes('--override_ide_name antigravity') && !trimmed.includes('/Resources/bin/language_server')) {
        continue;
      }
      if (!flagRe.test(trimmed)) continue;
      const m = trimmed.match(/^(\d+)\s+/);
      if (m) {
        const pid = Number(m[1]);
        if (Number.isInteger(pid) && pid > 1 && pid !== process.pid) {
          pids.push(pid);
        }
      }
    }
    return pids;
  } catch {
    return [];
  }
}

export function createGeminiKeyVault({
  installDir,
  execFileImpl = execFileAsync,
  killImpl = (pid, sig) => process.kill(pid, sig)
} = {}) {
  const stateDir = path.join(installDir, 'state');
  const vaultFile = path.join(stateDir, 'gemini-api-key-vault.json');

  function getStatus() {
    const data = readVaultSafe(vaultFile);
    return {
      ok: true,
      ...summarizeVaultKey(data.apiKey),
      updatedAt: data.updatedAt
    };
  }

  function stashKey(rawKey) {
    const clean = typeof rawKey === 'string' ? rawKey.trim() : '';
    if (!clean || clean.length < 16 || /\s/.test(clean)) {
      throw new Error('请输入有效的 Gemini API 密钥（至少 16 位且不含空白字符）');
    }
    const updatedAt = Date.now();
    writeVaultAtomic(vaultFile, { apiKey: clean, updatedAt });
    return {
      ok: true,
      ...summarizeVaultKey(clean),
      updatedAt
    };
  }

  function clearVault() {
    try {
      if (fs.existsSync(vaultFile)) fs.unlinkSync(vaultFile);
    } catch {}
    return {
      ok: true,
      ...summarizeVaultKey(''),
      updatedAt: Date.now()
    };
  }

  function readRawKeyForRestore() {
    const data = readVaultSafe(vaultFile);
    if (!data.apiKey) {
      throw new Error('保险箱中尚未暂存 Gemini API 密钥，请先在输入框填入一次密钥');
    }
    return data.apiKey;
  }

  async function restartLanguageServer(channel = 'insiders') {
    const pids = await findAntigravityLanguageServerPids(channel, { execFileImpl });
    if (!pids.length) {
      return { ok: false, restartedCount: 0, fallbackRelaunch: true, error: '未定位到后台 language_server 进程' };
    }
    let killed = 0;
    for (const pid of pids) {
      try {
        killImpl(pid, 'SIGTERM');
        killed += 1;
      } catch {}
    }
    return {
      ok: killed > 0,
      restartedCount: killed,
      fallbackRelaunch: killed === 0
    };
  }

  async function handleAction(req = {}, { channel = 'insiders' } = {}) {
    const action = String(req?.action || 'getStatus').trim();
    if (action === 'getStatus') {
      return getStatus();
    }
    if (action === 'stashKey') {
      return stashKey(req?.apiKey);
    }
    if (action === 'clearVault') {
      return clearVault();
    }
    if (action === 'takeKeyForApply') {
      const apiKey = readRawKeyForRestore();
      return {
        ok: true,
        apiKey,
        ...summarizeVaultKey(apiKey)
      };
    }
    if (action === 'restartLs') {
      return await restartLanguageServer(channel);
    }
    throw new Error(`未知的密钥保险箱操作: ${action}`);
  }

  return {
    vaultFile,
    getStatus,
    stashKey,
    clearVault,
    readRawKeyForRestore,
    restartLanguageServer,
    handleAction
  };
}
