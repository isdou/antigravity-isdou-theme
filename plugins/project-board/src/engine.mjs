/**
 * plugins/project-board/src/engine.mjs
 * Project Board 本地优先核心引擎
 *
 * - 只读扫描 ~/.gemini/config/projects/*.json 与 Antigravity conversation_summaries.db
 * - 异步限流探测各项目本地目录的 Git 分支、最近提交、dirty 文件数、README 摘要与运行准备度
 * - 原子读写统一数据目录 (~/.gemini/antigravity-project-board) 中的 board.json / settings.json / project-icons.json
 * - 可选通过 Linny 本地 HTTP MCP 双向同步项目上线状态、产品补充信息与三类记录
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { LinnyMcpClient, maskLinnyMcpUrl, normalizeLinnyMcpUrl } from './linny-client.mjs';

const execFileAsync = promisify(execFile);

export const SERVER_VERSION = '1.0.0';

export const DEFAULT_COLUMNS = Object.freeze([
  { id: 'unspecified', title: '想法中', color: '#64748b', linnyStatus: 'unspecified' },
  { id: 'inDevelopment', title: '开发中', color: '#2563eb', linnyStatus: 'inDevelopment' },
  { id: 'beta', title: '测试中', color: '#d97706', linnyStatus: 'beta' },
  { id: 'live', title: '已上线', color: '#059669', linnyStatus: 'live' },
  { id: 'paused', title: '已暂停', color: '#6b7280', linnyStatus: 'paused' }
]);

const BUILTIN_LINNY_STATUS_SET = new Set(['unspecified', 'inDevelopment', 'beta', 'live', 'paused']);
const VALID_RECORD_KINDS = new Set(['feature', 'idea', 'action']);
const IGNORED_PROJECT_IDS = new Set(['outside-of-project', 'default-cli-project', 'standalone']);
const MANIFEST_FILES = new Set([
  'package.json',
  'package.swift',
  'pyproject.toml',
  'cargo.toml',
  'go.mod',
  'gemfile',
  'pom.xml',
  'build.gradle'
]);

const PROBE_CACHE_TTL_MS = 30_000;
const GIT_CMD_TIMEOUT_MS = 800;
const PROBE_CONCURRENCY = 6;

let cachedDatabaseSync = undefined;
async function loadDatabaseSync() {
  if (cachedDatabaseSync !== undefined) return cachedDatabaseSync;
  try {
    const mod = await import('node:sqlite');
    cachedDatabaseSync = typeof mod?.DatabaseSync === 'function' ? mod.DatabaseSync : null;
  } catch {
    cachedDatabaseSync = null;
  }
  return cachedDatabaseSync;
}

export function resolveDefaultDataDir() {
  const fromEnv = String(process.env.PROJECT_BOARD_DATA_DIR || '').trim();
  if (fromEnv) return path.resolve(fromEnv);
  return path.join(os.homedir(), '.gemini', 'antigravity-project-board');
}

function resolveDefaultProjectsDir() {
  return path.join(os.homedir(), '.gemini', 'config', 'projects');
}

function resolveDefaultSummariesDbPath() {
  const home = os.homedir();
  const candidates = [
    path.join(home, '.gemini', 'antigravity-insiders', 'conversation_summaries.db'),
    path.join(home, '.gemini', 'antigravity', 'conversation_summaries.db')
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

function stripBom(raw) {
  if (typeof raw !== 'string') return '';
  return raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const parsed = JSON.parse(stripBom(fs.readFileSync(filePath, 'utf8')));
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, obj) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, `${JSON.stringify(obj, null, 2)}\n`, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    throw err;
  }
}

function fileUriToLocalPath(rawUri) {
  const s = String(rawUri || '').trim();
  if (!s) return '';
  if (s.startsWith('file://')) {
    try {
      return fileURLToPath(s);
    } catch {
      try {
        return decodeURIComponent(s.replace(/^file:\/\//i, ''));
      } catch {
        return s.replace(/^file:\/\//i, '');
      }
    }
  }
  if (path.isAbsolute(s)) return s;
  return '';
}

function parseWorkspaceUrisField(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map(fileUriToLocalPath).filter(Boolean);
  }
  const str = String(raw).trim();
  if (!str) return [];
  if (str.startsWith('[')) {
    try {
      const arr = JSON.parse(str);
      if (Array.isArray(arr)) return arr.map(fileUriToLocalPath).filter(Boolean);
    } catch {}
  }
  return str
    .split(/[\n,;]+/)
    .map((part) => fileUriToLocalPath(part.trim()))
    .filter(Boolean);
}

export function extractRepoFullNameFromRemote(remoteUrl) {
  const raw = String(remoteUrl || '').trim();
  if (!raw) return '';
  // 支持 git@github.com:owner/repo.git、ssh://git@github.com/owner/repo.git、https://github.com/owner/repo.git
  const scpMatch = raw.match(/^[^@\s]+@[^:\s]+:([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/i);
  if (scpMatch) return scpMatch[1];
  try {
    const parsed = new URL(raw);
    const cleaned = parsed.pathname.replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '');
    const parts = cleaned.split('/').filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[parts.length - 2]}/${parts[parts.length - 1]}`;
    }
  } catch {}
  return '';
}

function normalizeUrlInput(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function cleanText(raw, maxLen = 500) {
  if (raw === null || raw === undefined) return '';
  return String(raw).trim().slice(0, maxLen);
}

function sanitizeColumnId(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 40);
  return cleaned || `col_${crypto.randomUUID().slice(0, 8)}`;
}

function normalizeColumns(rawColumns) {
  const base = Array.isArray(rawColumns) && rawColumns.length > 0 ? rawColumns : DEFAULT_COLUMNS;
  const seen = new Set();
  const out = [];
  for (const col of base) {
    if (!col || typeof col !== 'object') continue;
    const id = String(col.id || '').trim();
    const title = cleanText(col.title, 40);
    if (!id || !title || seen.has(id)) continue;
    seen.add(id);
    const linnyStatus = BUILTIN_LINNY_STATUS_SET.has(col.linnyStatus)
      ? col.linnyStatus
      : BUILTIN_LINNY_STATUS_SET.has(id)
        ? id
        : null;
    out.push({
      id,
      title,
      color: /^#[0-9a-fA-F]{3,8}$/.test(String(col.color || '')) ? String(col.color) : '#64748b',
      linnyStatus
    });
  }
  return out.length > 0 ? out : DEFAULT_COLUMNS.map((c) => ({ ...c }));
}

function normalizeSupplementalInfo(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  return {
    productName: cleanText(obj.productName ?? obj.product_name ?? '', 120),
    websiteUrl: normalizeUrlInput(obj.websiteUrl ?? obj.website_url ?? ''),
    appUrl: normalizeUrlInput(obj.appUrl ?? obj.app_url ?? ''),
    notes: cleanText(obj.notes ?? '', 1500)
  };
}

function normalizeRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = cleanText(raw.title, 200);
  if (!title) return null;
  const kind = VALID_RECORD_KINDS.has(raw.kind) ? raw.kind : 'idea';
  const nowIso = new Date().toISOString();
  return {
    id: cleanText(raw.id, 64) || crypto.randomUUID(),
    kind,
    title,
    detail: cleanText(raw.detail ?? '', 2000),
    isCompleted: Boolean(raw.isCompleted ?? raw.is_completed),
    createdAt: cleanText(raw.createdAt ?? raw.created_at, 64) || nowIso,
    updatedAt: cleanText(raw.updatedAt ?? raw.updated_at, 64) || nowIso
  };
}

function normalizeBoardData(raw) {
  const columns = normalizeColumns(raw?.columns);
  const validColIds = new Set(columns.map((c) => c.id));
  const fallbackStatus = columns[0].id;
  const projects = {};
  if (raw?.projects && typeof raw.projects === 'object') {
    for (const [pid, item] of Object.entries(raw.projects)) {
      if (!pid || !item || typeof item !== 'object') continue;
      const status = validColIds.has(item.status) ? item.status : fallbackStatus;
      const records = Array.isArray(item.records) ? item.records.map(normalizeRecord).filter(Boolean) : [];
      const history = Array.isArray(item.history)
        ? item.history
            .filter((h) => h && typeof h === 'object' && h.toStatus)
            .slice(-30)
            .map((h) => ({
              id: cleanText(h.id, 64) || crypto.randomUUID(),
              fromStatus: cleanText(h.fromStatus, 64),
              toStatus: cleanText(h.toStatus, 64),
              at: cleanText(h.at, 64) || new Date().toISOString(),
              source: ['ui', 'mcp', 'linny'].includes(h.source) ? h.source : 'ui'
            }))
        : [];
      projects[pid] = {
        projectId: pid,
        status,
        order: Number.isFinite(Number(item.order)) ? Number(item.order) : 0,
        repoFullName: cleanText(item.repoFullName ?? '', 180),
        hiddenOnBoard: Boolean(item.hiddenOnBoard),
        supplementalInfo: normalizeSupplementalInfo(item.supplementalInfo),
        records,
        history,
        updatedAt: cleanText(item.updatedAt, 64) || new Date().toISOString()
      };
    }
  }
  return {
    version: 1,
    columns,
    projects,
    linnySync: {
      lastSyncedAt: raw?.linnySync?.lastSyncedAt || null,
      lastError: raw?.linnySync?.lastError || null
    }
  };
}

function extractReadmeSummary(rawMarkdown, maxLen = 220) {
  if (!rawMarkdown || typeof rawMarkdown !== 'string') return '';
  const lines = rawMarkdown.split(/\r?\n/);
  const paragraph = [];
  let inCodeFence = false;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) continue;
    if (!trimmed) {
      if (paragraph.length > 0) break;
      continue;
    }
    // 跳过标题、图片、徽章、HTML 标签与分隔线
    if (
      /^#{1,6}\s+/.test(trimmed) ||
      /^!\[/.test(trimmed) ||
      /^\[!\[/.test(trimmed) ||
      /^<[^>]+>/.test(trimmed) ||
      /^[-*_]{3,}$/.test(trimmed) ||
      /^\|.*\|$/.test(trimmed)
    ) {
      continue;
    }
    const cleanLine = trimmed
      .replace(/^>\s*/, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/[*_~]+/g, '')
      .trim();
    if (cleanLine) paragraph.push(cleanLine);
    if (paragraph.join(' ').length >= maxLen) break;
  }
  const merged = paragraph.join(' ').replace(/\s+/g, ' ').trim();
  if (!merged) return '';
  return merged.length > maxLen ? `${merged.slice(0, maxLen - 1)}…` : merged;
}

async function runGitCommand(cwd, args) {
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd,
      timeout: GIT_CMD_TIMEOUT_MS,
      maxBuffer: 256 * 1024,
      windowsHide: true
    });
    return String(stdout || '').trim();
  } catch {
    return '';
  }
}

async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let nextIdx = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
  return results;
}

/**
 * 创建 Project Board 核心引擎实例
 */
export function createProjectBoardEngine({
  dataDir = resolveDefaultDataDir(),
  projectsDir = resolveDefaultProjectsDir(),
  summariesDbPath = resolveDefaultSummariesDbPath(),
  fetchImpl = globalThis.fetch,
  probeCacheTtlMs = PROBE_CACHE_TTL_MS
} = {}) {
  const boardPath = path.join(dataDir, 'board.json');
  const settingsPath = path.join(dataDir, 'settings.json');
  const iconsPath = path.join(dataDir, 'project-icons.json');
  const probeCache = new Map(); // folderPath -> { ts, value }

  function loadBoard() {
    const raw = readJsonSafe(boardPath, null);
    return normalizeBoardData(raw);
  }

  function saveBoard(board) {
    const normalized = normalizeBoardData(board);
    writeJsonAtomic(boardPath, normalized);
    return normalized;
  }

  function loadSettings() {
    const raw = readJsonSafe(settingsPath, {});
    return {
      linnyMcpUrl: typeof raw.linnyMcpUrl === 'string' ? raw.linnyMcpUrl.trim() : ''
    };
  }

  function saveSettings(next) {
    const clean = {
      linnyMcpUrl: typeof next?.linnyMcpUrl === 'string' ? next.linnyMcpUrl.trim() : ''
    };
    writeJsonAtomic(settingsPath, clean);
    return clean;
  }

  function loadProjectIcons() {
    const raw = readJsonSafe(iconsPath, {});
    return raw && typeof raw === 'object' ? raw : {};
  }

  function saveProjectIcons(iconsMap) {
    if (!iconsMap || typeof iconsMap !== 'object') return { ok: true, count: 0 };
    const sanitized = {};
    let count = 0;
    for (const [key, val] of Object.entries(iconsMap)) {
      if (!key || !val || typeof val !== 'object') continue;
      const dataUrl = typeof val.dataUrl === 'string' ? val.dataUrl : '';
      if (!dataUrl.startsWith('data:image/') || dataUrl.length > 512 * 1024) continue;
      sanitized[key] = {
        dataUrl,
        opaque: Boolean(val.opaque)
      };
      count++;
      if (count >= 300) break;
    }
    writeJsonAtomic(iconsPath, sanitized);
    return { ok: true, count };
  }

  function getLinnyStatus(board) {
    const settings = loadSettings();
    const configured = Boolean(settings.linnyMcpUrl);
    return {
      configured,
      endpointPreview: configured ? maskLinnyMcpUrl(settings.linnyMcpUrl) : '',
      lastSyncedAt: board?.linnySync?.lastSyncedAt || null,
      lastError: board?.linnySync?.lastError || null
    };
  }

  /**
   * 扫描 ~/.gemini/config/projects/*.json
   */
  function discoverProjectJsonRecords() {
    const map = new Map();
    if (!projectsDir || !fs.existsSync(projectsDir)) return map;
    let entries = [];
    try {
      entries = fs.readdirSync(projectsDir, { withFileTypes: true });
    } catch {
      return map;
    }
    for (const ent of entries) {
      if (!ent.isFile() || !ent.name.endsWith('.json')) continue;
      const fullPath = path.join(projectsDir, ent.name);
      const data = readJsonSafe(fullPath, null);
      if (!data || !data.id) continue;
      const id = String(data.id).trim();
      if (!id || IGNORED_PROJECT_IDS.has(id)) continue;

      let folderPath = '';
      let defaultBranch = '';
      const resources = data?.projectResources?.resources;
      if (Array.isArray(resources)) {
        for (const res of resources) {
          const uri = res?.gitFolder?.folderUri || res?.folder?.folderUri || res?.folderUri || '';
          const local = fileUriToLocalPath(uri);
          if (local) {
            folderPath = local;
            defaultBranch = cleanText(res?.gitFolder?.defaultBranch || '', 80);
            break;
          }
        }
      }

      map.set(id, {
        id,
        name: cleanText(data.name, 140) || (folderPath ? path.basename(folderPath) : id.slice(0, 8)),
        folderPath,
        defaultBranch,
        archived: Boolean(data.archived),
        updatedAt: cleanText(data.updatedAt, 64) || null
      });
    }
    return map;
  }

  /**
   * 只读聚合 conversation_summaries.db
   */
  async function aggregateConversationSummaries() {
    const stats = new Map();
    if (!summariesDbPath || !fs.existsSync(summariesDbPath)) return stats;
    const DatabaseSync = await loadDatabaseSync();
    if (!DatabaseSync) return stats;

    let db;
    try {
      db = new DatabaseSync(summariesDbPath, { readOnly: true, timeout: 300 });
      const rows = db
        .prepare(
          `SELECT project_id, conversation_id, title, workspace_uris, last_modified_time, not_fully_idle
           FROM conversation_summaries
           WHERE project_id IS NOT NULL AND project_id != ''
           ORDER BY last_modified_time DESC`
        )
        .all();

      for (const row of rows) {
        const pid = String(row.project_id || '').trim();
        if (!pid || IGNORED_PROJECT_IDS.has(pid)) continue;
        let entry = stats.get(pid);
        if (!entry) {
          const uris = parseWorkspaceUrisField(row.workspace_uris);
          entry = {
            conversationCount: 0,
            activeConversationCount: 0,
            latestConversationId: String(row.conversation_id || ''),
            latestConversationTitle: cleanText(row.title || '', 160),
            lastActiveAt: row.last_modified_time ? String(row.last_modified_time) : null,
            folderPath: uris[0] || ''
          };
          stats.set(pid, entry);
        }
        entry.conversationCount += 1;
        if (Number(row.not_fully_idle) !== 0) {
          entry.activeConversationCount += 1;
        }
        if (!entry.folderPath) {
          const uris = parseWorkspaceUrisField(row.workspace_uris);
          if (uris[0]) entry.folderPath = uris[0];
        }
      }
    } catch {
      // 忽略 SQLite 锁或 schema 差异，优雅降级
    } finally {
      try {
        db?.close();
      } catch {}
    }
    return stats;
  }

  /**
   * 探测单个本地项目目录的 Git、README 与运行准备度（带内存缓存）
   */
  async function probeLocalFolder(folderPath, { includeFullReadme = false } = {}) {
    const empty = {
      exists: false,
      git: null,
      repoFullName: '',
      readmeSummary: '',
      readmeExcerpt: '',
      readiness: {
        hasReadme: false,
        hasManifest: false,
        hasTests: false,
        hasWorkflow: false
      }
    };
    if (!folderPath) return empty;

    const cached = probeCache.get(folderPath);
    if (!includeFullReadme && cached && Date.now() - cached.ts < probeCacheTtlMs) {
      return cached.value;
    }

    let stat;
    try {
      stat = fs.statSync(folderPath);
    } catch {
      probeCache.set(folderPath, { ts: Date.now(), value: empty });
      return empty;
    }
    if (!stat.isDirectory()) {
      probeCache.set(folderPath, { ts: Date.now(), value: empty });
      return empty;
    }

    let dirEntries = [];
    try {
      dirEntries = fs.readdirSync(folderPath, { withFileTypes: true });
    } catch {}

    const lowerNames = new Map();
    let hasManifest = false;
    let hasTests = false;
    for (const ent of dirEntries) {
      const lower = ent.name.toLowerCase();
      lowerNames.set(lower, ent.name);
      if (ent.isFile() && MANIFEST_FILES.has(lower)) hasManifest = true;
      if (lower === 'tests' || lower === 'test' || lower === '__tests__' || lower.includes('test')) {
        hasTests = true;
      }
    }

    const hasWorkflow = fs.existsSync(path.join(folderPath, '.github', 'workflows'));
    const readmeFilename = lowerNames.get('readme.md') || lowerNames.get('readme.markdown') || lowerNames.get('readme');
    let readmeSummary = '';
    let readmeExcerpt = '';
    const hasReadme = Boolean(readmeFilename);
    if (readmeFilename) {
      try {
        const raw = fs.readFileSync(path.join(folderPath, readmeFilename), 'utf8').slice(0, 16_000);
        readmeSummary = extractReadmeSummary(raw, 220);
        readmeExcerpt = raw.slice(0, 4000);
      } catch {}
    }

    let git = null;
    let repoFullName = '';
    const hasGitMarker = lowerNames.has('.git');
    if (hasGitMarker) {
      const [statusOut, logOut, remoteUrl] = await Promise.all([
        runGitCommand(folderPath, ['status', '--porcelain=v1', '-b']),
        runGitCommand(folderPath, ['log', '-1', '--format=%s%x1f%cI']),
        runGitCommand(folderPath, ['remote', 'get-url', 'origin'])
      ]);
      let branch = '';
      let dirtyCount = 0;
      if (statusOut) {
        const statusLines = statusOut.split(/\r?\n/).filter(Boolean);
        if (statusLines[0]?.startsWith('## ')) {
          const rawBranch = statusLines[0].slice(3).trim();
          branch = rawBranch.split('...')[0].replace(/^No commits yet on\s+/i, '').trim();
          dirtyCount = Math.max(0, statusLines.length - 1);
        } else {
          dirtyCount = statusLines.length;
        }
      }
      if (!branch) {
        branch = await runGitCommand(folderPath, ['rev-parse', '--abbrev-ref', 'HEAD']);
      }
      const [lastCommitSubject = '', lastCommitAt = ''] = logOut ? logOut.split('\x1f') : [];
      repoFullName = extractRepoFullNameFromRemote(remoteUrl);
      git = {
        branch: branch || '',
        dirtyCount,
        lastCommitSubject: cleanText(lastCommitSubject, 160),
        lastCommitAt: cleanText(lastCommitAt, 64) || null,
        remoteUrl: cleanText(remoteUrl, 300)
      };
    }

    const result = {
      exists: true,
      git,
      repoFullName,
      readmeSummary,
      readmeExcerpt,
      readiness: {
        hasReadme,
        hasManifest,
        hasTests,
        hasWorkflow
      }
    };
    probeCache.set(folderPath, { ts: Date.now(), value: result });
    return result;
  }

  /**
   * 构建完整项目看板快照
   */
  async function getBoardSnapshot({
    status = '',
    query = '',
    includeHidden = false,
    includeArchived = false,
    skipProbe = false
  } = {}) {
    const board = loadBoard();
    const icons = loadProjectIcons();
    const [jsonMap, convMap] = await Promise.all([
      Promise.resolve(discoverProjectJsonRecords()),
      aggregateConversationSummaries()
    ]);

    const allIds = new Set([...jsonMap.keys(), ...convMap.keys(), ...Object.keys(board.projects)]);
    const rawItems = [];

    for (const id of allIds) {
      if (IGNORED_PROJECT_IDS.has(id)) continue;
      const meta = jsonMap.get(id) || null;
      const conv = convMap.get(id) || null;
      const saved = board.projects[id] || null;
      const folderPath = meta?.folderPath || conv?.folderPath || '';
      const name =
        meta?.name ||
        (folderPath ? path.basename(folderPath) : '') ||
        saved?.supplementalInfo?.productName ||
        id.slice(0, 8);

      rawItems.push({
        id,
        name,
        folderPath,
        defaultBranch: meta?.defaultBranch || '',
        archived: Boolean(meta?.archived),
        jsonUpdatedAt: meta?.updatedAt || null,
        conv,
        saved
      });
    }

    const probedList = skipProbe
      ? rawItems.map(() => null)
      : await runWithConcurrency(rawItems, PROBE_CONCURRENCY, (item) => probeLocalFolder(item.folderPath));

    const validColIds = new Set(board.columns.map((c) => c.id));
    const defaultColId = board.columns[0].id;
    const views = [];

    for (let i = 0; i < rawItems.length; i++) {
      const item = rawItems[i];
      const probe = probedList[i];
      const saved = item.saved;
      const supplementalInfo = saved?.supplementalInfo || normalizeSupplementalInfo({});
      const records = Array.isArray(saved?.records) ? saved.records : [];
      const history = Array.isArray(saved?.history) ? saved.history : [];
      const projectStatus = saved && validColIds.has(saved.status) ? saved.status : defaultColId;
      const repoFullName = saved?.repoFullName || probe?.repoFullName || '';
      const iconEntry = icons[item.id] || icons[`name:${item.name}`] || null;
      const git = probe?.git || (item.defaultBranch ? { branch: item.defaultBranch, dirtyCount: 0, lastCommitSubject: '', lastCommitAt: null, remoteUrl: '' } : null);
      const lastActiveAt =
        item.conv?.lastActiveAt || git?.lastCommitAt || saved?.updatedAt || item.jsonUpdatedAt || null;

      views.push({
        id: item.id,
        name: item.name,
        displayName: supplementalInfo.productName || item.name,
        folderPath: item.folderPath,
        folderExists: Boolean(probe?.exists),
        repoFullName,
        status: projectStatus,
        order: saved ? saved.order : 10_000,
        archived: item.archived,
        hiddenOnBoard: Boolean(saved?.hiddenOnBoard),
        iconDataUrl: iconEntry?.dataUrl || null,
        conversationCount: item.conv?.conversationCount || 0,
        activeConversationCount: item.conv?.activeConversationCount || 0,
        latestConversationId: item.conv?.latestConversationId || '',
        latestConversationTitle: item.conv?.latestConversationTitle || '',
        lastActiveAt,
        git,
        readmeSummary: probe?.readmeSummary || '',
        readiness: probe?.readiness || {
          hasReadme: false,
          hasManifest: false,
          hasTests: false,
          hasWorkflow: false
        },
        supplementalInfo,
        records,
        openRecordCount: records.filter((r) => !r.isCompleted).length,
        history,
        linnyLinked: Boolean(repoFullName)
      });
    }

    // 排序：同状态先按显式 order，再按最近活跃时间倒序
    views.sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      const ta = a.lastActiveAt ? Date.parse(a.lastActiveAt) || 0 : 0;
      const tb = b.lastActiveAt ? Date.parse(b.lastActiveAt) || 0 : 0;
      if (tb !== ta) return tb - ta;
      return a.displayName.localeCompare(b.displayName);
    });

    const trimmedQuery = cleanText(query, 120).toLowerCase();
    const filtered = views.filter((p) => {
      if (!includeHidden && p.hiddenOnBoard) return false;
      if (!includeArchived && p.archived) return false;
      if (status && p.status !== status) return false;
      if (trimmedQuery) {
        const hay = [
          p.name,
          p.displayName,
          p.folderPath,
          p.repoFullName,
          p.supplementalInfo.notes,
          p.readmeSummary,
          p.git?.branch || ''
        ]
          .join('\n')
          .toLowerCase();
        if (!hay.includes(trimmedQuery)) return false;
      }
      return true;
    });

    const countsByColumn = {};
    for (const col of board.columns) countsByColumn[col.id] = 0;
    for (const p of filtered) {
      countsByColumn[p.status] = (countsByColumn[p.status] || 0) + 1;
    }

    return {
      columns: board.columns,
      projects: filtered,
      stats: {
        totalDiscovered: views.length,
        visibleCount: filtered.length,
        hiddenCount: views.filter((p) => p.hiddenOnBoard).length,
        activeCount: filtered.filter((p) => p.activeConversationCount > 0).length,
        openRecordsTotal: filtered.reduce((acc, p) => acc + p.openRecordCount, 0),
        countsByColumn
      },
      linnyStatus: getLinnyStatus(board),
      serverVersion: SERVER_VERSION
    };
  }

  async function getProjectDetail(projectId) {
    const pid = cleanText(projectId, 128);
    if (!pid) throw new Error('projectId 不能为空');
    const snap = await getBoardSnapshot({ includeHidden: true, includeArchived: true });
    const project = snap.projects.find((p) => p.id === pid);
    if (!project) throw new Error(`未找到项目: ${pid}`);
    const probe = await probeLocalFolder(project.folderPath, { includeFullReadme: true });
    return {
      ...project,
      readmeExcerpt: probe.readmeExcerpt || ''
    };
  }

  function ensureSavedProjectEntry(board, projectId) {
    if (!board.projects[projectId]) {
      board.projects[projectId] = {
        projectId,
        status: board.columns[0].id,
        order: 0,
        repoFullName: '',
        hiddenOnBoard: false,
        supplementalInfo: normalizeSupplementalInfo({}),
        records: [],
        history: [],
        updatedAt: new Date().toISOString()
      };
    }
    return board.projects[projectId];
  }

  function resolveLinnyLaunchStatusForColumn(board, columnId) {
    const col = board.columns.find((c) => c.id === columnId);
    if (col?.linnyStatus && BUILTIN_LINNY_STATUS_SET.has(col.linnyStatus)) {
      return col.linnyStatus;
    }
    if (BUILTIN_LINNY_STATUS_SET.has(columnId)) return columnId;
    return null;
  }

  async function resolveRepoFullNameForProject(projectId, entry) {
    if (entry?.repoFullName) return entry.repoFullName;
    const jsonMap = discoverProjectJsonRecords();
    const meta = jsonMap.get(projectId);
    if (meta?.folderPath) {
      const probe = await probeLocalFolder(meta.folderPath);
      if (probe?.repoFullName) return probe.repoFullName;
    }
    return '';
  }

  async function pushSupplementalToLinnyBestEffort(board, projectId, entry) {
    const settings = loadSettings();
    if (!settings.linnyMcpUrl) return { pushed: false, reason: 'not_configured' };
    const repo = await resolveRepoFullNameForProject(projectId, entry);
    if (!repo) return { pushed: false, reason: 'no_repo_binding' };
    const launchStatus = resolveLinnyLaunchStatusForColumn(board, entry.status);
    if (!launchStatus) return { pushed: false, reason: 'custom_column' };

    try {
      const client = new LinnyMcpClient(settings.linnyMcpUrl, { fetchImpl });
      await client.upsertSupplementalInfo(repo, {
        productName: entry.supplementalInfo.productName,
        launchStatus,
        websiteUrl: entry.supplementalInfo.websiteUrl,
        appUrl: entry.supplementalInfo.appUrl,
        notes: entry.supplementalInfo.notes
      });
      board.linnySync.lastSyncedAt = new Date().toISOString();
      board.linnySync.lastError = null;
      saveBoard(board);
      return { pushed: true, repo };
    } catch (err) {
      board.linnySync.lastError = String(err?.message || err);
      saveBoard(board);
      return { pushed: false, error: board.linnySync.lastError };
    }
  }

  async function updateProjectStatus({ projectId, status, order, source = 'mcp' }) {
    const pid = cleanText(projectId, 128);
    const targetStatus = cleanText(status, 64);
    if (!pid) throw new Error('projectId 不能为空');
    const board = loadBoard();
    if (!board.columns.some((c) => c.id === targetStatus)) {
      throw new Error(`无效的目标泳道状态: ${targetStatus}`);
    }
    const entry = ensureSavedProjectEntry(board, pid);
    const prevStatus = entry.status;
    entry.status = targetStatus;
    if (Number.isFinite(Number(order))) {
      entry.order = Number(order);
    }
    const nowIso = new Date().toISOString();
    entry.updatedAt = nowIso;
    if (prevStatus !== targetStatus) {
      entry.history.push({
        id: crypto.randomUUID(),
        fromStatus: prevStatus,
        toStatus: targetStatus,
        at: nowIso,
        source: ['ui', 'mcp', 'linny'].includes(source) ? source : 'mcp'
      });
      if (entry.history.length > 30) entry.history = entry.history.slice(-30);
    }
    saveBoard(board);
    const linnyPush = await pushSupplementalToLinnyBestEffort(board, pid, entry);
    return {
      ok: true,
      projectId: pid,
      fromStatus: prevStatus,
      status: targetStatus,
      order: entry.order,
      linnyPush
    };
  }

  async function reorderColumn({ projectId, targetStatus, orderedIds = [] }) {
    const pid = cleanText(projectId, 128);
    const colId = cleanText(targetStatus, 64);
    if (!pid) throw new Error('projectId 不能为空');
    const board = loadBoard();
    if (!board.columns.some((c) => c.id === colId)) {
      throw new Error(`无效的目标泳道状态: ${colId}`);
    }
    const entry = ensureSavedProjectEntry(board, pid);
    const prevStatus = entry.status;
    const nowIso = new Date().toISOString();
    entry.status = colId;
    entry.updatedAt = nowIso;
    if (prevStatus !== colId) {
      entry.history.push({
        id: crypto.randomUUID(),
        fromStatus: prevStatus,
        toStatus: colId,
        at: nowIso,
        source: 'ui'
      });
      if (entry.history.length > 30) entry.history = entry.history.slice(-30);
    }

    const ids = Array.isArray(orderedIds) ? orderedIds.map((x) => cleanText(x, 128)).filter(Boolean) : [];
    const uniqueIds = [...new Set(ids)];
    if (!uniqueIds.includes(pid)) uniqueIds.push(pid);

    uniqueIds.forEach((id, idx) => {
      const item = ensureSavedProjectEntry(board, id);
      item.status = colId;
      item.order = idx;
      item.updatedAt = nowIso;
    });

    saveBoard(board);
    const linnyPush = prevStatus !== colId ? await pushSupplementalToLinnyBestEffort(board, pid, entry) : { pushed: false };
    return {
      ok: true,
      projectId: pid,
      fromStatus: prevStatus,
      targetStatus: colId,
      orderedIds: uniqueIds,
      linnyPush
    };
  }

  async function updateProjectMeta({
    projectId,
    productName,
    websiteUrl,
    appUrl,
    notes,
    repoFullName,
    hiddenOnBoard
  }) {
    const pid = cleanText(projectId, 128);
    if (!pid) throw new Error('projectId 不能为空');
    const board = loadBoard();
    const entry = ensureSavedProjectEntry(board, pid);
    if (productName !== undefined) entry.supplementalInfo.productName = cleanText(productName, 120);
    if (websiteUrl !== undefined) entry.supplementalInfo.websiteUrl = normalizeUrlInput(websiteUrl);
    if (appUrl !== undefined) entry.supplementalInfo.appUrl = normalizeUrlInput(appUrl);
    if (notes !== undefined) entry.supplementalInfo.notes = cleanText(notes, 1500);
    if (repoFullName !== undefined) entry.repoFullName = cleanText(repoFullName, 180);
    if (typeof hiddenOnBoard === 'boolean') entry.hiddenOnBoard = hiddenOnBoard;
    entry.updatedAt = new Date().toISOString();
    saveBoard(board);
    const linnyPush = await pushSupplementalToLinnyBestEffort(board, pid, entry);
    return {
      ok: true,
      projectId: pid,
      supplementalInfo: entry.supplementalInfo,
      repoFullName: entry.repoFullName,
      hiddenOnBoard: entry.hiddenOnBoard,
      linnyPush
    };
  }

  async function addProjectRecord({ projectId, kind = 'idea', title, detail = '' }) {
    const pid = cleanText(projectId, 128);
    const cleanTitle = cleanText(title, 200);
    if (!pid) throw new Error('projectId 不能为空');
    if (!cleanTitle) throw new Error('记录标题不能为空');
    const normalizedKind = VALID_RECORD_KINDS.has(kind) ? kind : 'idea';
    const board = loadBoard();
    const entry = ensureSavedProjectEntry(board, pid);
    const nowIso = new Date().toISOString();
    const record = {
      id: crypto.randomUUID(),
      kind: normalizedKind,
      title: cleanTitle,
      detail: cleanText(detail, 2000),
      isCompleted: false,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    entry.records.unshift(record);
    entry.updatedAt = nowIso;
    saveBoard(board);

    let linnyPush = { pushed: false };
    const settings = loadSettings();
    const repo = settings.linnyMcpUrl ? await resolveRepoFullNameForProject(pid, entry) : '';
    if (settings.linnyMcpUrl && repo) {
      try {
        const client = new LinnyMcpClient(settings.linnyMcpUrl, { fetchImpl });
        const remote = await client.addRepositoryRecord(repo, {
          kind: record.kind,
          title: record.title,
          detail: record.detail
        });
        // 如果 Linny 返回了规范 UUID，用它对齐以便后续双向 toggle
        if (remote?.record?.id) {
          record.id = String(remote.record.id);
          saveBoard(board);
        }
        linnyPush = { pushed: true, repo };
      } catch (err) {
        board.linnySync.lastError = String(err?.message || err);
        saveBoard(board);
        linnyPush = { pushed: false, error: board.linnySync.lastError };
      }
    }

    return { ok: true, projectId: pid, record, linnyPush };
  }

  async function toggleProjectRecord({ projectId, recordId, isCompleted, title, detail }) {
    const pid = cleanText(projectId, 128);
    const rid = cleanText(recordId, 64);
    if (!pid || !rid) throw new Error('projectId 与 recordId 不能为空');
    const board = loadBoard();
    const entry = board.projects[pid];
    if (!entry) throw new Error(`未找到项目记录: ${pid}`);
    const record = entry.records.find((r) => r.id === rid);
    if (!record) throw new Error(`未找到记录: ${rid}`);
    if (typeof isCompleted === 'boolean') {
      record.isCompleted = isCompleted;
    } else if (title === undefined && detail === undefined) {
      record.isCompleted = !record.isCompleted;
    }
    if (title !== undefined) {
      const t = cleanText(title, 200);
      if (t) record.title = t;
    }
    if (detail !== undefined) {
      record.detail = cleanText(detail, 2000);
    }
    const nowIso = new Date().toISOString();
    record.updatedAt = nowIso;
    entry.updatedAt = nowIso;
    saveBoard(board);

    let linnyPush = { pushed: false };
    const settings = loadSettings();
    const repo = settings.linnyMcpUrl ? await resolveRepoFullNameForProject(pid, entry) : '';
    if (settings.linnyMcpUrl && repo) {
      try {
        const client = new LinnyMcpClient(settings.linnyMcpUrl, { fetchImpl });
        await client.toggleRepositoryRecord(repo, record.id, record.isCompleted);
        linnyPush = { pushed: true, repo };
      } catch (err) {
        linnyPush = { pushed: false, error: String(err?.message || err) };
      }
    }

    return { ok: true, projectId: pid, record, linnyPush };
  }

  async function deleteProjectRecord({ projectId, recordId }) {
    const pid = cleanText(projectId, 128);
    const rid = cleanText(recordId, 64);
    if (!pid || !rid) throw new Error('projectId 与 recordId 不能为空');
    const board = loadBoard();
    const entry = board.projects[pid];
    if (!entry) throw new Error(`未找到项目: ${pid}`);
    const before = entry.records.length;
    entry.records = entry.records.filter((r) => r.id !== rid);
    if (entry.records.length === before) throw new Error(`未找到记录: ${rid}`);
    entry.updatedAt = new Date().toISOString();
    saveBoard(board);
    return { ok: true, projectId: pid, recordId: rid };
  }

  async function manageColumns({ action, columnId, title, color, orderedIds }) {
    const board = loadBoard();
    if (action === 'add') {
      const cleanTitle = cleanText(title, 40);
      if (!cleanTitle) throw new Error('泳道名称不能为空');
      let id = sanitizeColumnId(columnId || cleanTitle);
      if (board.columns.some((c) => c.id === id)) {
        id = `${id}_${crypto.randomUUID().slice(0, 4)}`;
      }
      const nextCol = {
        id,
        title: cleanTitle,
        color: /^#[0-9a-fA-F]{3,8}$/.test(String(color || '')) ? String(color) : '#64748b',
        linnyStatus: null
      };
      board.columns.push(nextCol);
      saveBoard(board);
      return { ok: true, columns: board.columns, added: nextCol };
    }

    if (action === 'rename') {
      const id = cleanText(columnId, 64);
      const cleanTitle = cleanText(title, 40);
      if (!id || !cleanTitle) throw new Error('泳道 ID 与新名称不能为空');
      const col = board.columns.find((c) => c.id === id);
      if (!col) throw new Error(`未找到泳道: ${id}`);
      col.title = cleanTitle;
      if (color && /^#[0-9a-fA-F]{3,8}$/.test(String(color))) col.color = String(color);
      saveBoard(board);
      return { ok: true, columns: board.columns };
    }

    if (action === 'delete') {
      const id = cleanText(columnId, 64);
      if (board.columns.length <= 1) throw new Error('至少需要保留一个泳道');
      const idx = board.columns.findIndex((c) => c.id === id);
      if (idx === -1) throw new Error(`未找到泳道: ${id}`);
      const fallbackId = board.columns[idx === 0 ? 1 : 0].id;
      for (const entry of Object.values(board.projects)) {
        if (entry.status === id) entry.status = fallbackId;
      }
      board.columns.splice(idx, 1);
      saveBoard(board);
      return { ok: true, columns: board.columns, movedTo: fallbackId };
    }

    if (action === 'reorder' && Array.isArray(orderedIds)) {
      const byId = new Map(board.columns.map((c) => [c.id, c]));
      const next = [];
      for (const id of orderedIds) {
        const hit = byId.get(String(id));
        if (hit) {
          next.push(hit);
          byId.delete(String(id));
        }
      }
      for (const rest of byId.values()) next.push(rest);
      board.columns = next;
      saveBoard(board);
      return { ok: true, columns: board.columns };
    }

    throw new Error(`不支持的泳道操作: ${action || '(empty)'}`);
  }

  async function openProjectFolder({ projectId }) {
    const pid = cleanText(projectId, 128);
    if (!pid) throw new Error('projectId 不能为空');
    const snap = await getBoardSnapshot({ includeHidden: true, includeArchived: true, skipProbe: true });
    const proj = snap.projects.find((p) => p.id === pid);
    if (!proj || !proj.folderPath) throw new Error('该项目没有关联本地目录');
    if (!fs.existsSync(proj.folderPath)) throw new Error(`本地目录不存在: ${proj.folderPath}`);

    const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
    await execFileAsync(cmd, [proj.folderPath], { timeout: 3000, windowsHide: true });
    return { ok: true, projectId: pid, folderPath: proj.folderPath };
  }

  async function configureLinny({ url, clear = false }) {
    const board = loadBoard();
    if (clear || !String(url || '').trim()) {
      saveSettings({ linnyMcpUrl: '' });
      board.linnySync.lastError = null;
      saveBoard(board);
      return {
        ok: true,
        connected: false,
        linnyStatus: getLinnyStatus(board)
      };
    }

    const normalizedUrl = normalizeLinnyMcpUrl(url);
    const client = new LinnyMcpClient(normalizedUrl, { fetchImpl });
    const test = await client.testConnection();
    saveSettings({ linnyMcpUrl: normalizedUrl });
    board.linnySync.lastError = null;
    saveBoard(board);
    return {
      ok: true,
      connected: true,
      serverInfo: test.serverInfo,
      supportsWorkspaceSync: test.supportsWorkspaceSync,
      linnyStatus: getLinnyStatus(board)
    };
  }

  async function syncWithLinny() {
    const settings = loadSettings();
    const board = loadBoard();
    if (!settings.linnyMcpUrl) {
      throw new Error('尚未配置 Linny MCP URL，请先在 Linny 设置中复制本地 MCP 连接地址');
    }

    const client = new LinnyMcpClient(settings.linnyMcpUrl, { fetchImpl });
    try {
      const remote = await client.fetchWorkspaces();
      const snap = await getBoardSnapshot({ includeHidden: true, includeArchived: true });
      const repoToProject = new Map();
      for (const p of snap.projects) {
        if (p.repoFullName) {
          repoToProject.set(p.repoFullName.toLowerCase(), p);
        }
      }

      let matchedCount = 0;
      let pulledUpdates = 0;
      let pushedUpdates = 0;
      const nowIso = new Date().toISOString();

      for (const repo of remote.repositories) {
        const fullName = cleanText(repo?.full_name || '', 180);
        if (!fullName) continue;
        const localProj = repoToProject.get(fullName.toLowerCase());
        if (!localProj) continue;
        matchedCount++;

        const entry = ensureSavedProjectEntry(board, localProj.id);
        if (!entry.repoFullName) entry.repoFullName = fullName;

        const rInfo = repo?.supplemental_info || null;
        if (rInfo && typeof rInfo === 'object') {
          const remoteStatus = cleanText(rInfo.launch_status || '', 40);
          const localHasHistory = entry.history.length > 0;
          if (
            remoteStatus &&
            BUILTIN_LINNY_STATUS_SET.has(remoteStatus) &&
            remoteStatus !== 'unspecified' &&
            entry.status === 'unspecified' &&
            !localHasHistory
          ) {
            entry.history.push({
              id: crypto.randomUUID(),
              fromStatus: entry.status,
              toStatus: remoteStatus,
              at: nowIso,
              source: 'linny'
            });
            entry.status = remoteStatus;
            pulledUpdates++;
          } else if (
            remote.supportsWrite &&
            entry.status !== 'unspecified' &&
            (!remoteStatus || remoteStatus === 'unspecified')
          ) {
            const targetLinnyStatus = resolveLinnyLaunchStatusForColumn(board, entry.status);
            if (targetLinnyStatus) {
              await client.upsertSupplementalInfo(fullName, {
                productName: entry.supplementalInfo.productName || cleanText(rInfo.product_name || '', 120),
                launchStatus: targetLinnyStatus,
                websiteUrl: entry.supplementalInfo.websiteUrl || normalizeUrlInput(rInfo.website_url || ''),
                appUrl: entry.supplementalInfo.appUrl || normalizeUrlInput(rInfo.app_url || ''),
                notes: entry.supplementalInfo.notes || cleanText(rInfo.notes || '', 1500)
              });
              pushedUpdates++;
            }
          }

          // 补全空白的本地补充信息字段
          if (!entry.supplementalInfo.productName && rInfo.product_name) {
            entry.supplementalInfo.productName = cleanText(rInfo.product_name, 120);
            pulledUpdates++;
          }
          if (!entry.supplementalInfo.websiteUrl && rInfo.website_url) {
            entry.supplementalInfo.websiteUrl = normalizeUrlInput(rInfo.website_url);
            pulledUpdates++;
          }
          if (!entry.supplementalInfo.appUrl && rInfo.app_url) {
            entry.supplementalInfo.appUrl = normalizeUrlInput(rInfo.app_url);
            pulledUpdates++;
          }
          if (!entry.supplementalInfo.notes && rInfo.notes) {
            entry.supplementalInfo.notes = cleanText(rInfo.notes, 1500);
            pulledUpdates++;
          }
        }

        // 合并 Linny 仓库记录（按 id 或 kind+title 去重）
        if (Array.isArray(repo?.records)) {
          const existingIds = new Set(entry.records.map((r) => r.id));
          const existingKeys = new Set(entry.records.map((r) => `${r.kind}:${r.title.toLowerCase()}`));
          for (const rawRec of repo.records) {
            const rec = normalizeRecord(rawRec);
            if (!rec) continue;
            const key = `${rec.kind}:${rec.title.toLowerCase()}`;
            if (existingIds.has(rec.id) || existingKeys.has(key)) continue;
            entry.records.push(rec);
            existingIds.add(rec.id);
            existingKeys.add(key);
            pulledUpdates++;
          }
        }
        entry.updatedAt = nowIso;
      }

      board.linnySync.lastSyncedAt = nowIso;
      board.linnySync.lastError = null;
      saveBoard(board);

      return {
        ok: true,
        legacyMode: Boolean(remote.legacyMode),
        remoteRepositoryCount: remote.repositories.length,
        matchedCount,
        pulledUpdates,
        pushedUpdates,
        linnyStatus: getLinnyStatus(board)
      };
    } catch (err) {
      board.linnySync.lastError = String(err?.message || err);
      saveBoard(board);
      throw err;
    }
  }

  /**
   * 统一工具路由（供 MCP server 与 主题 daemon 共用，保持 100% 一致语义）
   */
  async function executeTool(toolName, args = {}) {
    switch (toolName) {
      case 'open_project_board':
      case 'list_projects_board':
        return getBoardSnapshot({
          status: args?.status || '',
          query: args?.query || '',
          includeHidden: Boolean(args?.includeHidden),
          includeArchived: Boolean(args?.includeArchived)
        });
      case 'get_project_detail':
        return getProjectDetail(args?.projectId);
      case 'update_project_status':
        return updateProjectStatus({
          projectId: args?.projectId,
          status: args?.status,
          order: args?.order,
          source: args?.source || 'mcp'
        });
      case 'update_project_meta':
        return updateProjectMeta(args || {});
      case 'add_project_record':
        return addProjectRecord(args || {});
      case 'toggle_project_record':
        return toggleProjectRecord(args || {});
      case 'delete_project_record':
        return deleteProjectRecord(args || {});
      case 'board_reorder_column':
        return reorderColumn(args || {});
      case 'board_manage_columns':
        return manageColumns(args || {});
      case 'board_open_folder':
        return openProjectFolder(args || {});
      case 'board_configure_linny':
        return configureLinny(args || {});
      case 'board_sync_linny':
        return syncWithLinny();
      case 'sync_project_icons':
        return saveProjectIcons(args?.icons || {});
      default:
        throw new Error(`未知看板工具: ${toolName}`);
    }
  }

  return {
    dataDir,
    getBoardSnapshot,
    getProjectDetail,
    updateProjectStatus,
    reorderColumn,
    updateProjectMeta,
    addProjectRecord,
    toggleProjectRecord,
    deleteProjectRecord,
    manageColumns,
    openProjectFolder,
    configureLinny,
    syncWithLinny,
    saveProjectIcons,
    executeTool
  };
}
