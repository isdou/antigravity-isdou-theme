import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

/* -------------------------------------------------------------------------- */
/* Constants & Icons                                                          */
/* -------------------------------------------------------------------------- */

const DEFAULT_COLUMNS = [
  { id: 'unspecified', title: '想法中', color: '#64748b', linnyStatus: 'unspecified' },
  { id: 'inDevelopment', title: '开发中', color: '#2563eb', linnyStatus: 'inDevelopment' },
  { id: 'beta', title: '测试中', color: '#d97706', linnyStatus: 'beta' },
  { id: 'live', title: '已上线', color: '#059669', linnyStatus: 'live' },
  { id: 'paused', title: '已暂停', color: '#6b7280', linnyStatus: 'paused' },
];

const BUILTIN_COLUMN_IDS = new Set(DEFAULT_COLUMNS.map((c) => c.id));

const COLUMN_COLOR_PALETTE = [
  '#64748b',
  '#2563eb',
  '#0891b2',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#db2777',
  '#6b7280',
];

const RECORD_KINDS = [
  { id: 'feature', label: '功能' },
  { id: 'idea', label: '想法' },
  { id: 'action', label: '行动' },
];

const RECORD_KIND_LABEL = {
  feature: '功能',
  idea: '想法',
  action: '行动',
};

const SOURCE_LABELS = {
  ui: '看板',
  mcp: 'AI',
  linny: 'Linny',
};

const ICONS = {
  board: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2.5" width="3.5" height="11" rx="1"/><rect x="6.25" y="2.5" width="3.5" height="7.5" rx="1"/><rect x="10.5" y="2.5" width="3.5" height="9.5" rx="1"/></svg>`,
  list: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M5.5 4h8M5.5 8h8M5.5 12h8"/><circle cx="2.75" cy="4" r=".75" fill="currentColor" stroke="none"/><circle cx="2.75" cy="8" r=".75" fill="currentColor" stroke="none"/><circle cx="2.75" cy="12" r=".75" fill="currentColor" stroke="none"/></svg>`,
  search: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="7.2" cy="7.2" r="4.6"/><path d="M10.7 10.7L13.8 13.8"/></svg>`,
  close: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>`,
  refresh: `<svg width="13.5" height="13.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13.3 8a5.3 5.3 0 1 1-1.35-3.53"/><path d="M13.3 2.7v2.6h-2.6"/></svg>`,
  columns: `<svg width="13.5" height="13.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2.5" width="12" height="11" rx="2"/><path d="M6 2.5v11M10 2.5v11"/></svg>`,
  branch: `<svg width="11.5" height="11.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="3.5" r="1.6"/><circle cx="5" cy="12.5" r="1.6"/><circle cx="11.5" cy="6" r="1.6"/><path d="M5 5.1v5.8M11.5 7.6c0 2.2-1.8 3-6.5 3"/></svg>`,
  chat: `<svg width="11.5" height="11.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3.5h10a1.5 1.5 0 0 1 1.5 1.5v5.5A1.5 1.5 0 0 1 13 12H7.2L4 14v-2H3a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 3 3.5z"/></svg>`,
  todo: `<svg width="11.5" height="11.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="11" height="11" rx="2.5"/><path d="M5.5 8.2l1.8 1.8 3.4-3.7"/></svg>`,
  chevronDown: `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.25L8 9.75l3.5-3.5"/></svg>`,
  folder: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h3l1.3 1.5h4.7A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5V4.5z"/></svg>`,
  sparkle: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2l1.4 3.6L13 7l-3.6 1.4L8 12l-1.4-3.6L3 7l3.6-1.4L8 2z"/></svg>`,
  external: `<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 3.5H3.8A1.3 1.3 0 0 0 2.5 4.8v7.4a1.3 1.3 0 0 0 1.3 1.3h7.4a1.3 1.3 0 0 0 1.3-1.3V9.5"/><path d="M9.5 2.5h4v4M13.5 2.5L7.5 8.5"/></svg>`,
  assets: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="2.2" y="2.2" width="4.8" height="4.8" rx="1.2"/><rect x="9" y="2.2" width="4.8" height="4.8" rx="1.2"/><rect x="2.2" y="9" width="4.8" height="4.8" rx="1.2"/><rect x="9" y="9" width="4.8" height="4.8" rx="1.2"/></svg>`,
  check: `<svg width="10.5" height="10.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-6.5"/></svg>`,
  trash: `<svg width="12.5" height="12.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5h10M6 4.5V3.2c0-.4.3-.7.7-.7h2.6c.4 0 .7.3.7.7v1.3M4.5 4.5l.6 8.1c.05.5.45.9.95.9h3.9c.5 0 .9-.4.95-.9l.6-8.1"/></svg>`,
  arrowUp: `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 12.5V3.5M4.5 7L8 3.5 11.5 7"/></svg>`,
  arrowDown: `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3.5v9M4.5 9L8 12.5 11.5 9"/></svg>`,
  plus: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M8 3.2v9.6M3.2 8h9.6"/></svg>`,
  sync: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.5a5 5 0 0 1 8.5-3.2L13 5.8M13 2.8v3h-3"/><path d="M13 8.5a5 5 0 0 1-8.5 3.2L3 10.2M3 13.2v-3h3"/></svg>`,
  arrowRight: `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8h9M9 4.5L12.5 8 9 11.5"/></svg>`,
};

/* -------------------------------------------------------------------------- */
/* Security & Formatting Helpers                                              */
/* -------------------------------------------------------------------------- */

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeExternalUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

function safeImageDataUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^data:image\/svg\+xml[,;]/i.test(trimmed) && !/<script/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function safeHexColor(raw, fallback = '#64748b') {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

function hexToRgba(hex, alpha) {
  const safe = safeHexColor(hex);
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getMonogram(name) {
  const cleaned = String(name || '?').trim();
  if (!cleaned) return '?';
  const chars = Array.from(cleaned);
  const first = chars[0];
  if (/[\u4e00-\u9fff]/.test(first)) return first;
  const parts = cleaned.split(/[\s\-_/]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (Array.from(parts[0])[0] + Array.from(parts[1])[0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function formatRelativeTime(iso) {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}小时前`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay}天前`;
  const diffMonth = Math.floor(diffDay / 30);
  if (diffMonth < 12) return `${diffMonth}个月前`;
  return `${Math.floor(diffMonth / 12)}年前`;
}

function formatFullTime(iso) {
  if (!iso) return '未同步';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '未知';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* -------------------------------------------------------------------------- */
/* Application State                                                          */
/* -------------------------------------------------------------------------- */

const urlParams = new URLSearchParams(window.location.search);
const isThemeEmbed =
  urlParams.get('embed') === 'theme' || window.name === 'isdou-project-board';

const state = {
  isThemeEmbed,
  loading: true,
  refreshing: false,
  error: null,
  columns: DEFAULT_COLUMNS.map((c) => ({ ...c })),
  projects: [],
  linny: {
    configured: false,
    connected: false,
    maskedUrl: '',
    lastSyncedAt: null,
    lastError: null,
    lastSyncSummary: '',
  },
  capabilities: {
    updateModelContext: false,
    openLinks: false,
    message: false,
  },
  viewMode: 'board', // 'board' | 'list'
  searchQuery: '',
  quickFilter: 'all', // 'all' | 'active' | 'todo'
  showHidden: false,
  selectedProjectId: null,
  drawerRecordKind: 'feature',
  drawerSavingMeta: false,
  drawerMetaDirty: false,
  modal: null, // null | 'linny' | 'columns'
  linnyBusy: false,
  colMgrBusy: false,
  newColColor: COLUMN_COLOR_PALETTE[2],
};

/* -------------------------------------------------------------------------- */
/* Dual-Host Communication Bridge                                             */
/* -------------------------------------------------------------------------- */

let mcpApp = null;
let receivedInitialToolResult = false;
let reqSeq = 0;
const pendingThemeCalls = new Map();

function extractErrorMessage(err) {
  if (!err) return '操作失败';
  if (typeof err === 'string') return err;
  if (typeof err.message === 'string' && err.message) return err.message;
  return '操作失败';
}

function unwrapToolPayload(raw) {
  if (!raw || typeof raw !== 'object') return raw;

  if (raw.isError) {
    const textMsg = Array.isArray(raw.content)
      ? raw.content
          .filter((c) => c && c.type === 'text' && c.text)
          .map((c) => c.text)
          .join('\n')
      : '';
    throw new Error(raw.structuredContent?.error || textMsg || '工具调用返回错误');
  }

  if (raw.structuredContent && typeof raw.structuredContent === 'object') {
    return raw.structuredContent;
  }

  if (Array.isArray(raw.content)) {
    for (const block of raw.content) {
      if (block && block.type === 'text' && typeof block.text === 'string') {
        const trimmed = block.text.trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          try {
            return JSON.parse(trimmed);
          } catch {
            // Keep checking other blocks
          }
        }
      }
    }
  }

  return raw;
}

function applyThemeTokens(theme, variables) {
  if (theme === 'dark' || theme === 'light') {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }
  if (variables && typeof variables === 'object') {
    for (const [key, val] of Object.entries(variables)) {
      if (typeof key === 'string' && key.startsWith('--') && typeof val === 'string') {
        document.documentElement.style.setProperty(key, val);
      }
    }
  }
}

async function callTool(name, args = {}) {
  if (state.isThemeEmbed) {
    return new Promise((resolve, reject) => {
      const reqId = `pb_${Date.now()}_${++reqSeq}`;
      const timer = setTimeout(() => {
        if (pendingThemeCalls.has(reqId)) {
          pendingThemeCalls.delete(reqId);
          reject(new Error(`调用 ${name} 超时`));
        }
      }, 25000);

      pendingThemeCalls.set(reqId, {
        resolve: (data) => {
          clearTimeout(timer);
          try {
            resolve(unwrapToolPayload(data));
          } catch (err) {
            reject(err);
          }
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err instanceof Error ? err : new Error(extractErrorMessage(err)));
        },
      });

      window.parent.postMessage(
        {
          type: 'isdou-pb-call',
          reqId,
          tool: name,
          args: args || {},
        },
        '*',
      );
    });
  }

  if (!mcpApp) {
    throw new Error('MCP App 尚未连接');
  }
  const result = await mcpApp.callServerTool({
    name,
    arguments: args || {},
  });
  return unwrapToolPayload(result);
}

function sendThemeHostAction(action, project = null) {
  if (!state.isThemeEmbed) return;
  const payload = {
    type: 'isdou-pb-host-action',
    action,
  };
  if (project) {
    payload.projectId = project.id;
    payload.conversationId = project.latestConversationId || null;
    payload.projectName = project.displayName || project.name || '';
  }
  window.parent.postMessage(payload, '*');
}

async function openExternalUrl(rawUrl) {
  const safe = safeExternalUrl(rawUrl);
  if (!safe) {
    showToast('无效的外部链接', true);
    return;
  }
  if (!state.isThemeEmbed && mcpApp && state.capabilities.openLinks) {
    try {
      await mcpApp.openLink({ url: safe });
      return;
    } catch {
      // Fallback below
    }
  }
  window.open(safe, '_blank', 'noopener,noreferrer');
}

async function attachProjectToAI(project) {
  if (state.isThemeEmbed || !mcpApp || !state.capabilities.updateModelContext || !project) {
    return;
  }
  const col = getColumnById(project.status);
  const openRecords = (project.records || []).filter((r) => !r.isCompleted);
  const lines = [
    `[Project Board 项目上下文]`,
    `项目：${project.displayName || project.name} (${project.id})`,
    `状态：${col ? col.title : project.status}`,
    project.folderPath ? `目录：${project.folderPath}` : null,
    project.repoFullName ? `仓库：${project.repoFullName}` : null,
    project.git?.branch
      ? `Git：${project.git.branch}${project.git.dirtyCount ? ` (${project.git.dirtyCount} 未提交变更)` : ''}${project.git.lastCommitSubject ? ` · ${project.git.lastCommitSubject}` : ''}`
      : null,
    project.supplementalInfo?.websiteUrl ? `官网：${project.supplementalInfo.websiteUrl}` : null,
    project.supplementalInfo?.appUrl ? `App：${project.supplementalInfo.appUrl}` : null,
    project.supplementalInfo?.notes ? `备注：${project.supplementalInfo.notes}` : null,
    !project.supplementalInfo?.notes && project.readmeSummary
      ? `简介：${project.readmeSummary}`
      : null,
    openRecords.length
      ? `未完成记录 (${openRecords.length})：\n${openRecords
          .slice(0, 12)
          .map((r) => `- [${RECORD_KIND_LABEL[r.kind] || r.kind}] ${r.title}${r.detail ? `：${r.detail}` : ''}`)
          .join('\n')}`
      : null,
  ].filter(Boolean);

  try {
    await mcpApp.updateModelContext({
      content: [{ type: 'text', text: lines.join('\n') }],
    });
    showToast(`已将「${project.displayName || project.name}」上下文附着给 AI`);
  } catch (err) {
    showToast(`附着上下文失败：${extractErrorMessage(err)}`, true);
  }
}

/* -------------------------------------------------------------------------- */
/* Data Normalization & Merging                                               */
/* -------------------------------------------------------------------------- */

function normalizeProject(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || raw.projectId || '');
  if (!id) return null;
  const records = Array.isArray(raw.records)
    ? raw.records.map((r) => ({
        id: String(r.id || ''),
        kind: RECORD_KIND_LABEL[r.kind] ? r.kind : 'feature',
        title: String(r.title || ''),
        detail: String(r.detail || ''),
        isCompleted: Boolean(r.isCompleted),
        createdAt: r.createdAt || null,
        updatedAt: r.updatedAt || null,
      }))
    : [];
  const computedOpen = records.filter((r) => !r.isCompleted).length;
  const openRecordCount =
    typeof raw.openRecordCount === 'number' ? raw.openRecordCount : computedOpen;
  const supplemental = raw.supplementalInfo && typeof raw.supplementalInfo === 'object'
    ? raw.supplementalInfo
    : {};
  const name = String(raw.name || id);
  const displayName = String(
    raw.displayName || supplemental.productName || name,
  ).trim() || name;

  return {
    id,
    name,
    displayName,
    folderPath: raw.folderPath ? String(raw.folderPath) : '',
    repoFullName: raw.repoFullName ? String(raw.repoFullName) : '',
    status: String(raw.status || 'unspecified'),
    order: typeof raw.order === 'number' ? raw.order : 0,
    archived: Boolean(raw.archived),
    hiddenOnBoard: Boolean(raw.hiddenOnBoard),
    iconDataUrl: safeImageDataUrl(raw.iconDataUrl),
    conversationCount: Number(raw.conversationCount) || 0,
    activeConversationCount: Number(raw.activeConversationCount) || 0,
    latestConversationId: raw.latestConversationId ? String(raw.latestConversationId) : null,
    latestConversationTitle: raw.latestConversationTitle
      ? String(raw.latestConversationTitle)
      : '',
    lastActiveAt: raw.lastActiveAt || raw.updatedAt || null,
    git: raw.git && typeof raw.git === 'object'
      ? {
          branch: raw.git.branch ? String(raw.git.branch) : '',
          dirtyCount: Number(raw.git.dirtyCount) || 0,
          lastCommitSubject: raw.git.lastCommitSubject
            ? String(raw.git.lastCommitSubject)
            : '',
          lastCommitAt: raw.git.lastCommitAt || null,
          remoteUrl: raw.git.remoteUrl ? String(raw.git.remoteUrl) : '',
        }
      : null,
    readmeSummary: raw.readmeSummary ? String(raw.readmeSummary) : '',
    readmeExcerpt: raw.readmeExcerpt ? String(raw.readmeExcerpt) : '',
    readiness: raw.readiness && typeof raw.readiness === 'object'
      ? {
          hasReadme: Boolean(raw.readiness.hasReadme),
          hasManifest: Boolean(raw.readiness.hasManifest),
          hasTests: Boolean(raw.readiness.hasTests),
          hasWorkflow: Boolean(raw.readiness.hasWorkflow),
        }
      : null,
    supplementalInfo: {
      productName: String(supplemental.productName || ''),
      websiteUrl: String(supplemental.websiteUrl || ''),
      appUrl: String(supplemental.appUrl || ''),
      notes: String(supplemental.notes || ''),
    },
    records,
    openRecordCount,
    history: Array.isArray(raw.history) ? raw.history : [],
    linnyLinked: Boolean(raw.linnyLinked),
  };
}

function normalizeColumns(rawCols) {
  if (!Array.isArray(rawCols) || rawCols.length === 0) {
    return DEFAULT_COLUMNS.map((c) => ({ ...c }));
  }
  return rawCols
    .filter((c) => c && c.id)
    .map((c) => ({
      id: String(c.id),
      title: String(c.title || c.id),
      color: safeHexColor(c.color, '#64748b'),
      linnyStatus: c.linnyStatus ? String(c.linnyStatus) : undefined,
    }));
}

function applyPayloadToState(payload) {
  if (!payload || typeof payload !== 'object') return false;
  const root = payload.board && typeof payload.board === 'object'
    ? payload.board
    : payload.snapshot && typeof payload.snapshot === 'object'
      ? payload.snapshot
      : payload;

  let changed = false;

  if (Array.isArray(root.columns) && root.columns.length > 0) {
    state.columns = normalizeColumns(root.columns);
    changed = true;
  }

  if (root.projects) {
    const list = Array.isArray(root.projects)
      ? root.projects
      : typeof root.projects === 'object'
        ? Object.values(root.projects)
        : [];
    state.projects = list.map(normalizeProject).filter(Boolean);
    changed = true;
  } else if (root.project && typeof root.project === 'object') {
    const normalized = normalizeProject(root.project);
    if (normalized) {
      upsertProjectLocal(normalized);
      changed = true;
    }
  } else if (root.id && (root.displayName || root.name)) {
    const normalized = normalizeProject(root);
    if (normalized) {
      upsertProjectLocal(normalized);
      changed = true;
    }
  }

  const linnyData =
    root.linnyStatus ||
    root.linnySync ||
    root.linny ||
    payload.linnyStatus ||
    payload.linnySync ||
    payload.linny;
  if (linnyData && typeof linnyData === 'object') {
    if (typeof linnyData.configured === 'boolean') {
      state.linny.configured = linnyData.configured;
    } else if (typeof linnyData.urlConfigured === 'boolean') {
      state.linny.configured = linnyData.urlConfigured;
    } else if (typeof root.linnyConfigured === 'boolean') {
      state.linny.configured = root.linnyConfigured;
    }
    if (typeof linnyData.connected === 'boolean') {
      state.linny.connected = linnyData.connected;
    } else if (typeof linnyData.configured === 'boolean') {
      state.linny.connected = linnyData.configured && !linnyData.lastError;
    }
    if (typeof linnyData.endpointPreview === 'string') {
      state.linny.maskedUrl = linnyData.endpointPreview;
    } else if (typeof linnyData.maskedUrl === 'string') {
      state.linny.maskedUrl = linnyData.maskedUrl;
    }
    if ('lastSyncedAt' in linnyData) {
      state.linny.lastSyncedAt = linnyData.lastSyncedAt;
    }
    if ('lastError' in linnyData) {
      state.linny.lastError = linnyData.lastError;
    }
    changed = true;
  } else if (typeof root.linnyConfigured === 'boolean') {
    state.linny.configured = root.linnyConfigured;
    changed = true;
  }

  return changed;
}

function upsertProjectLocal(updated) {
  const idx = state.projects.findIndex((p) => p.id === updated.id);
  if (idx >= 0) {
    const prev = state.projects[idx];
    state.projects[idx] = {
      ...prev,
      ...updated,
      iconDataUrl: updated.iconDataUrl ?? prev.iconDataUrl,
    };
  } else {
    state.projects.push(updated);
  }
}

function getColumnById(id) {
  return state.columns.find((c) => c.id === id) || null;
}

function getProjectById(id) {
  return state.projects.find((p) => p.id === id) || null;
}

function getEffectiveStatus(project) {
  if (getColumnById(project.status)) return project.status;
  return state.columns[0]?.id || 'unspecified';
}

function getFilteredProjects() {
  const q = state.searchQuery.trim().toLowerCase();
  return state.projects
    .filter((p) => {
      if (!state.showHidden && p.hiddenOnBoard) return false;
      if (state.quickFilter === 'active' && !(p.activeConversationCount > 0)) return false;
      if (state.quickFilter === 'todo' && !(p.openRecordCount > 0)) return false;
      if (q) {
        const haystack = [
          p.displayName,
          p.name,
          p.repoFullName,
          p.supplementalInfo?.productName,
          p.supplementalInfo?.notes,
          p.readmeSummary,
          p.git?.branch,
          p.folderPath,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      const ta = a.lastActiveAt ? Date.parse(a.lastActiveAt) : 0;
      const tb = b.lastActiveAt ? Date.parse(b.lastActiveAt) : 0;
      return tb - ta;
    });
}

/* -------------------------------------------------------------------------- */
/* Toast System                                                               */
/* -------------------------------------------------------------------------- */

function showToast(message, isError = false) {
  const container = document.getElementById('pb-toasts');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `pb-toast${isError ? ' is-error' : ''}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 180ms ease';
    setTimeout(() => el.remove(), 200);
  }, isError ? 3600 : 2200);
}

/* -------------------------------------------------------------------------- */
/* Rendering                                                                  */
/* -------------------------------------------------------------------------- */

function renderShell() {
  const root = document.getElementById('app');
  root.innerHTML = `
    <header class="pb-toolbar" id="pb-toolbar">
      <div class="pb-toolbar-left">
        <div class="pb-brand">
          <h1 class="pb-title">项目看板</h1>
          <span class="pb-total-badge" id="pb-total-count">0</span>
        </div>
        <div class="pb-segmented" role="tablist" aria-label="视图切换">
          <button type="button" class="pb-seg-btn is-active" data-view="board" role="tab" aria-selected="true">${ICONS.board}<span>看板</span></button>
          <button type="button" class="pb-seg-btn" data-view="list" role="tab" aria-selected="false">${ICONS.list}<span>列表</span></button>
        </div>
      </div>

      <div class="pb-toolbar-center">
        <div class="pb-search-wrap">
          <span class="pb-search-icon">${ICONS.search}</span>
          <input id="pb-search-input" class="pb-search-input" type="text" placeholder="搜索项目、分支、备注…" autocomplete="off" spellcheck="false" />
          <button type="button" id="pb-search-clear" class="pb-search-clear" title="清除搜索" hidden>${ICONS.close}</button>
        </div>
        <div class="pb-filters" role="group" aria-label="快捷筛选">
          <button type="button" class="pb-filter-pill is-active" data-filter="all">全部</button>
          <button type="button" class="pb-filter-pill" data-filter="active"><span class="pb-status-dot is-online"></span>活跃中</button>
          <button type="button" class="pb-filter-pill" data-filter="todo">有待办</button>
          <button type="button" class="pb-filter-pill" id="pb-toggle-hidden" aria-pressed="false">显示已隐藏</button>
        </div>
      </div>

      <div class="pb-toolbar-right">
        <button type="button" class="pb-btn" id="pb-linny-btn" title="Linny 同步设置">
          <span class="pb-status-dot" id="pb-linny-dot"></span>
          <span>Linny</span>
        </button>
        <button type="button" class="pb-btn" id="pb-columns-btn" title="管理泳道">
          ${ICONS.columns}
          <span>泳道</span>
        </button>
        <button type="button" class="pb-btn pb-btn-icon" id="pb-refresh-btn" title="刷新看板" aria-label="刷新看板">
          ${ICONS.refresh}
        </button>
        ${
          state.isThemeEmbed
            ? `<button type="button" class="pb-btn pb-btn-icon" id="pb-close-modal-btn" title="关闭 (Esc)" aria-label="关闭">${ICONS.close}</button>`
            : ''
        }
      </div>
    </header>

    <main class="pb-main" id="pb-main"></main>

    <div class="pb-drawer-backdrop" id="pb-drawer-backdrop"></div>
    <aside class="pb-drawer" id="pb-drawer" aria-hidden="true" aria-label="项目详情"></aside>
    <div id="pb-modal-root"></div>
    <div class="pb-toast-container" id="pb-toasts" aria-live="polite"></div>
  `;

  bindShellEvents();
}

function updateToolbarState() {
  const filtered = getFilteredProjects();
  const countEl = document.getElementById('pb-total-count');
  if (countEl) countEl.textContent = String(filtered.length);

  document.querySelectorAll('[data-view]').forEach((btn) => {
    const active = btn.dataset.view === state.viewMode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  document.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.filter === state.quickFilter);
  });

  const hiddenBtn = document.getElementById('pb-toggle-hidden');
  if (hiddenBtn) {
    hiddenBtn.classList.toggle('is-active', state.showHidden);
    hiddenBtn.setAttribute('aria-pressed', String(state.showHidden));
  }

  const clearBtn = document.getElementById('pb-search-clear');
  if (clearBtn) clearBtn.hidden = !state.searchQuery;

  const linnyDot = document.getElementById('pb-linny-dot');
  if (linnyDot) {
    linnyDot.classList.remove('is-online', 'is-error');
    if (state.linny.lastError) {
      linnyDot.classList.add('is-error');
    } else if (state.linny.configured || state.linny.connected || state.linny.lastSyncedAt) {
      linnyDot.classList.add('is-online');
    }
  }

  const refreshBtn = document.getElementById('pb-refresh-btn');
  if (refreshBtn) {
    refreshBtn.classList.toggle('pb-spin', state.refreshing);
    refreshBtn.disabled = state.refreshing;
  }
}

function renderProjectIconHtml(project, large = false) {
  const cls = large ? 'pb-project-icon is-lg' : 'pb-project-icon';
  if (project.iconDataUrl) {
    return `<span class="${cls}"><img src="${escapeHtml(project.iconDataUrl)}" alt="" decoding="async" /></span>`;
  }
  return `<span class="${cls}" aria-hidden="true">${escapeHtml(getMonogram(project.displayName || project.name))}</span>`;
}

function renderCardHtml(project) {
  const summary = (project.supplementalInfo?.notes || project.readmeSummary || '').trim();
  const isSelected = state.selectedProjectId === project.id;
  const activeDot =
    project.activeConversationCount > 0
      ? `<span class="pb-status-dot is-pulse" title="${project.activeConversationCount} 个活跃对话"></span>`
      : '';
  const hiddenTag = project.hiddenOnBoard
    ? `<span class="pb-hidden-tag">已隐藏</span>`
    : '';

  const statusOptions = state.columns
    .map(
      (col) =>
        `<option value="${escapeHtml(col.id)}"${col.id === getEffectiveStatus(project) ? ' selected' : ''}>${escapeHtml(col.title)}</option>`,
    )
    .join('');

  const metaParts = [];
  if (project.git?.branch) {
    const dirtyDot = project.git.dirtyCount > 0
      ? `<span class="pb-dirty-dot" title="${project.git.dirtyCount} 处未提交更改"></span>`
      : '';
    metaParts.push(
      `<span class="pb-meta-item" title="分支 ${escapeHtml(project.git.branch)}">${ICONS.branch}<span class="pb-meta-branch">${escapeHtml(project.git.branch)}</span>${dirtyDot}</span>`,
    );
  }
  if (project.conversationCount > 0) {
    metaParts.push(
      `<span class="pb-meta-item" title="${project.conversationCount} 个对话">${ICONS.chat}<span>${project.conversationCount}</span></span>`,
    );
  }
  if (project.openRecordCount > 0) {
    metaParts.push(
      `<span class="pb-meta-item" title="${project.openRecordCount} 项未完成记录">${ICONS.todo}<span>${project.openRecordCount}</span></span>`,
    );
  }

  const rightMeta = [];
  if (project.linnyLinked) {
    rightMeta.push(`<span class="pb-linny-chip" title="已与 Linny 关联">Linny</span>`);
  }
  const relTime = formatRelativeTime(project.lastActiveAt);
  if (relTime) {
    rightMeta.push(
      `<span class="pb-time-text" title="${escapeHtml(formatFullTime(project.lastActiveAt))}">${escapeHtml(relTime)}</span>`,
    );
  }

  return `
    <article
      class="pb-card${isSelected ? ' is-selected' : ''}${project.hiddenOnBoard ? ' is-hidden-project' : ''}"
      draggable="true"
      data-project-id="${escapeHtml(project.id)}"
      data-status="${escapeHtml(getEffectiveStatus(project))}"
      tabindex="0"
    >
      <div class="pb-card-top">
        ${renderProjectIconHtml(project)}
        <div class="pb-card-identity">
          <span class="pb-card-name" title="${escapeHtml(project.displayName)}">${escapeHtml(project.displayName)}</span>
          ${activeDot}
          ${hiddenTag}
        </div>
        <div class="pb-quick-status-wrap" data-stop-card="true">
          <select class="pb-quick-status" data-quick-status="${escapeHtml(project.id)}" aria-label="快速切换状态">
            ${statusOptions}
          </select>
          <span class="pb-quick-status-chevron">${ICONS.chevronDown}</span>
        </div>
      </div>
      ${summary ? `<p class="pb-card-summary">${escapeHtml(summary)}</p>` : ''}
      ${
        metaParts.length || rightMeta.length
          ? `<div class="pb-card-footer">
              ${metaParts.join('')}
              <span class="pb-meta-spacer"></span>
              ${rightMeta.join('')}
            </div>`
          : ''
      }
    </article>
  `;
}

function renderBoardHtml(filteredProjects) {
  const byStatus = new Map();
  for (const col of state.columns) {
    byStatus.set(col.id, []);
  }
  for (const p of filteredProjects) {
    const status = getEffectiveStatus(p);
    if (!byStatus.has(status)) byStatus.set(status, []);
    byStatus.get(status).push(p);
  }

  const colsHtml = state.columns
    .map((col) => {
      const items = byStatus.get(col.id) || [];
      const color = safeHexColor(col.color, '#64748b');
      const pillBg = hexToRgba(color, 0.11);
      const pillBorder = hexToRgba(color, 0.18);
      const cardsHtml = items.length
        ? items.map(renderCardHtml).join('')
        : `<div class="pb-column-empty">拖拽项目至此</div>`;

      return `
        <section class="pb-column" data-column-id="${escapeHtml(col.id)}">
          <div class="pb-column-header">
            <span class="pb-column-pill" style="background:${pillBg};border-color:${pillBorder};color:${color}">
              <span class="pb-column-pill-dot" style="background:${color}"></span>
              <span>${escapeHtml(col.title)}</span>
              <span class="pb-column-count">${items.length}</span>
            </span>
          </div>
          <div class="pb-column-body" data-column-body="${escapeHtml(col.id)}">
            ${cardsHtml}
          </div>
        </section>
      `;
    })
    .join('');

  return `<div class="pb-board">${colsHtml}</div>`;
}

function renderListHtml(filteredProjects) {
  if (!filteredProjects.length) {
    return `
      <div class="pb-center-state">
        <div class="pb-center-state-title">没有匹配的项目</div>
        <div class="pb-center-state-desc">调整搜索关键词或切换筛选条件查看其他项目</div>
      </div>
    `;
  }

  const rowsHtml = filteredProjects
    .map((project) => {
      const summary = (project.supplementalInfo?.notes || project.readmeSummary || '').trim();
      const status = getEffectiveStatus(project);
      const isSelected = state.selectedProjectId === project.id;
      const options = state.columns
        .map(
          (col) =>
            `<option value="${escapeHtml(col.id)}"${col.id === status ? ' selected' : ''}>${escapeHtml(col.title)}</option>`,
        )
        .join('');

      return `
        <tr class="pb-list-row${isSelected ? ' is-selected' : ''}" data-project-id="${escapeHtml(project.id)}">
          <td style="width:44%">
            <div class="pb-list-project-cell">
              ${renderProjectIconHtml(project)}
              <div class="pb-list-project-text">
                <div class="pb-list-project-head">
                  <span class="pb-card-name">${escapeHtml(project.displayName)}</span>
                  ${project.activeConversationCount > 0 ? `<span class="pb-status-dot is-pulse" title="${project.activeConversationCount} 个活跃对话"></span>` : ''}
                  ${project.linnyLinked ? `<span class="pb-linny-chip">Linny</span>` : ''}
                  ${project.hiddenOnBoard ? `<span class="pb-hidden-tag">已隐藏</span>` : ''}
                </div>
                ${summary ? `<div class="pb-list-project-sub">${escapeHtml(summary)}</div>` : ''}
              </div>
            </div>
          </td>
          <td style="width:18%" data-stop-card="true">
            <select class="pb-inline-select" data-quick-status="${escapeHtml(project.id)}" aria-label="切换项目状态">
              ${options}
            </select>
          </td>
          <td style="width:16%">
            ${
              project.git?.branch
                ? `<span class="pb-meta-item" style="color:var(--pb-text-secondary)">${ICONS.branch}<span class="pb-meta-branch" style="max-width:120px">${escapeHtml(project.git.branch)}</span>${project.git.dirtyCount > 0 ? `<span class="pb-dirty-dot" title="${project.git.dirtyCount} 处未提交"></span>` : ''}</span>`
                : `<span class="pb-muted-hint">—</span>`
            }
          </td>
          <td style="width:12%">
            <div style="display:flex;align-items:center;gap:10px;color:var(--pb-text-secondary);font-size:12px">
              ${project.conversationCount > 0 ? `<span class="pb-meta-item" title="对话数">${ICONS.chat}<span>${project.conversationCount}</span></span>` : ''}
              ${project.openRecordCount > 0 ? `<span class="pb-meta-item" title="未完成记录">${ICONS.todo}<span>${project.openRecordCount}</span></span>` : ''}
              ${!(project.conversationCount > 0 || project.openRecordCount > 0) ? `<span class="pb-muted-hint">—</span>` : ''}
            </div>
          </td>
          <td style="width:10%;text-align:right;color:var(--pb-text-tertiary);font-size:11.8px">
            <span class="pb-time-text" title="${escapeHtml(formatFullTime(project.lastActiveAt))}">${escapeHtml(formatRelativeTime(project.lastActiveAt) || '—')}</span>
          </td>
        </tr>
      `;
    })
    .join('');

  return `
    <div class="pb-list-container">
      <table class="pb-list-table">
        <thead>
          <tr>
            <th>项目</th>
            <th>状态</th>
            <th>分支</th>
            <th>动态</th>
            <th style="text-align:right">活跃</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;
}

function renderMain() {
  updateToolbarState();
  const mainEl = document.getElementById('pb-main');
  if (!mainEl) return;

  if (state.loading) {
    mainEl.innerHTML = `
      <div class="pb-skeleton-grid" aria-busy="true">
        ${[0, 1, 2, 3, 4]
          .map(
            () => `
          <div class="pb-skeleton-col">
            <div class="pb-skeleton-pill"></div>
            <div class="pb-skeleton-card"></div>
            <div class="pb-skeleton-card" style="height:84px"></div>
          </div>`,
          )
          .join('')}
      </div>
    `;
    return;
  }

  if (state.error && state.projects.length === 0) {
    mainEl.innerHTML = `
      <div class="pb-center-state">
        <div class="pb-center-state-title">加载项目看板失败</div>
        <div class="pb-center-state-desc">${escapeHtml(state.error)}</div>
        <button type="button" class="pb-btn pb-btn-primary" id="pb-retry-btn">重新加载</button>
      </div>
    `;
    const retryBtn = document.getElementById('pb-retry-btn');
    if (retryBtn) retryBtn.addEventListener('click', () => loadBoard(true));
    return;
  }

  const filtered = getFilteredProjects();
  if (state.projects.length === 0) {
    mainEl.innerHTML = `
      <div class="pb-center-state">
        <div class="pb-center-state-title">暂未发现本地项目</div>
        <div class="pb-center-state-desc">在 Antigravity 中打开项目或触发 Linny 同步后，项目会自动出现在这里</div>
        <button type="button" class="pb-btn" id="pb-empty-refresh">刷新</button>
      </div>
    `;
    const btn = document.getElementById('pb-empty-refresh');
    if (btn) btn.addEventListener('click', () => loadBoard(true));
    return;
  }

  mainEl.innerHTML =
    state.viewMode === 'list' ? renderListHtml(filtered) : renderBoardHtml(filtered);
}

/* -------------------------------------------------------------------------- */
/* Detail Drawer Rendering                                                    */
/* -------------------------------------------------------------------------- */

function renderDrawer() {
  const backdrop = document.getElementById('pb-drawer-backdrop');
  const drawer = document.getElementById('pb-drawer');
  if (!backdrop || !drawer) return;

  const project = state.selectedProjectId ? getProjectById(state.selectedProjectId) : null;
  if (!project) {
    backdrop.classList.remove('is-open');
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    return;
  }

  backdrop.classList.add('is-open');
  drawer.classList.add('is-open');
  drawer.setAttribute('aria-hidden', 'false');

  const currentStatus = getEffectiveStatus(project);
  const websiteHref = safeExternalUrl(project.supplementalInfo?.websiteUrl);
  const appHref = safeExternalUrl(project.supplementalInfo?.appUrl);
  const subLine = project.repoFullName || (project.name !== project.displayName ? project.name : project.folderPath);

  const actionBtns = [];
  if (state.isThemeEmbed) {
    actionBtns.push(
      `<button type="button" class="pb-btn pb-btn-primary" data-drawer-action="openProject">${ICONS.chat}<span>进入项目对话</span></button>`,
    );
    actionBtns.push(
      `<button type="button" class="pb-btn" data-drawer-action="openAssets">${ICONS.assets}<span>UI 资产库</span></button>`,
    );
  }
  if (project.folderPath) {
    actionBtns.push(
      `<button type="button" class="pb-btn" data-drawer-action="openFolder">${ICONS.folder}<span>打开目录</span></button>`,
    );
  }
  if (!state.isThemeEmbed && state.capabilities.updateModelContext) {
    actionBtns.push(
      `<button type="button" class="pb-btn pb-btn-primary" data-drawer-action="attachAI">${ICONS.sparkle}<span>附着给 AI</span></button>`,
    );
  }
  if (websiteHref) {
    actionBtns.push(
      `<button type="button" class="pb-btn" data-open-url="${escapeHtml(websiteHref)}">${ICONS.external}<span>官网</span></button>`,
    );
  }
  if (appHref) {
    actionBtns.push(
      `<button type="button" class="pb-btn" data-open-url="${escapeHtml(appHref)}">${ICONS.external}<span>App</span></button>`,
    );
  }

  const statusPillsHtml = state.columns
    .map((col) => {
      const isActive = col.id === currentStatus;
      const color = safeHexColor(col.color, '#64748b');
      const style = isActive
        ? `background:${hexToRgba(color, 0.14)};border-color:${hexToRgba(color, 0.36)};color:${color}`
        : '';
      return `
        <button
          type="button"
          class="pb-status-pill-btn${isActive ? ' is-active' : ''}"
          style="${style}"
          data-drawer-status="${escapeHtml(col.id)}"
        >
          <span class="pb-column-pill-dot" style="background:${color}"></span>
          <span>${escapeHtml(col.title)}</span>
        </button>
      `;
    })
    .join('');

  const records = [...(project.records || [])].sort((a, b) => {
    if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
    const ta = a.updatedAt ? Date.parse(a.updatedAt) : 0;
    const tb = b.updatedAt ? Date.parse(b.updatedAt) : 0;
    return tb - ta;
  });

  const recordsHtml = records.length
    ? records
        .map(
          (rec) => `
          <div class="pb-record-item${rec.isCompleted ? ' is-completed' : ''}" data-record-id="${escapeHtml(rec.id)}">
            <button
              type="button"
              class="pb-record-check${rec.isCompleted ? ' is-checked' : ''}"
              data-toggle-record="${escapeHtml(rec.id)}"
              aria-label="${rec.isCompleted ? '标记为未完成' : '标记为已完成'}"
            >${rec.isCompleted ? ICONS.check : ''}</button>
            <div class="pb-record-main">
              <div class="pb-record-top">
                <span class="pb-record-kind">${escapeHtml(RECORD_KIND_LABEL[rec.kind] || rec.kind)}</span>
                <span class="pb-record-title">${escapeHtml(rec.title)}</span>
              </div>
              ${rec.detail ? `<div class="pb-record-detail">${escapeHtml(rec.detail)}</div>` : ''}
            </div>
            <button
              type="button"
              class="pb-record-del"
              data-delete-record="${escapeHtml(rec.id)}"
              title="删除记录"
              aria-label="删除记录"
            >${ICONS.close}</button>
          </div>
        `,
        )
        .join('')
    : `<div class="pb-muted-hint">还没有记录，输入功能、想法或下一步行动后按回车快速添加</div>`;

  const readinessItems = [
    { key: 'hasReadme', label: 'README' },
    { key: 'hasManifest', label: '清单' },
    { key: 'hasTests', label: '测试' },
    { key: 'hasWorkflow', label: 'CI' },
  ];

  const historyList = [...(project.history || [])]
    .sort((a, b) => (Date.parse(b.at || '') || 0) - (Date.parse(a.at || '') || 0))
    .slice(0, 10);

  const historyHtml = historyList.length
    ? `<div class="pb-timeline">
        ${historyList
          .map((item) => {
            const fromCol = getColumnById(item.fromStatus);
            const toCol = getColumnById(item.toStatus);
            const fromTitle = fromCol ? fromCol.title : item.fromStatus || '初始';
            const toTitle = toCol ? toCol.title : item.toStatus || '';
            const srcLabel = SOURCE_LABELS[item.source] || item.source || '';
            return `
              <div class="pb-timeline-item">
                <span class="pb-timeline-transition">
                  <span>${escapeHtml(fromTitle)}</span>
                  ${ICONS.arrowRight}
                  <strong style="color:var(--pb-text-primary);font-weight:600">${escapeHtml(toTitle)}</strong>
                  ${srcLabel ? `<span class="pb-timeline-source">${escapeHtml(srcLabel)}</span>` : ''}
                </span>
                <span class="pb-time-text" title="${escapeHtml(formatFullTime(item.at))}">${escapeHtml(formatRelativeTime(item.at))}</span>
              </div>
            `;
          })
          .join('')}
      </div>`
    : `<div class="pb-muted-hint">暂无状态流转记录</div>`;

  drawer.innerHTML = `
    <div class="pb-drawer-header">
      <div class="pb-drawer-title-row">
        <div class="pb-drawer-identity">
          ${renderProjectIconHtml(project, true)}
          <div class="pb-drawer-titles">
            <div class="pb-drawer-name-row">
              <h2 class="pb-drawer-name" title="${escapeHtml(project.displayName)}">${escapeHtml(project.displayName)}</h2>
              ${project.activeConversationCount > 0 ? `<span class="pb-status-dot is-pulse" title="${project.activeConversationCount} 个活跃对话"></span>` : ''}
              ${project.linnyLinked ? `<span class="pb-linny-chip">Linny</span>` : ''}
            </div>
            ${subLine ? `<div class="pb-drawer-sub" title="${escapeHtml(subLine)}">${escapeHtml(subLine)}</div>` : ''}
          </div>
        </div>
        <button type="button" class="pb-btn pb-btn-ghost pb-btn-icon" data-drawer-action="close" aria-label="关闭详情">${ICONS.close}</button>
      </div>
      ${actionBtns.length ? `<div class="pb-drawer-actions">${actionBtns.join('')}</div>` : ''}
    </div>

    <div class="pb-drawer-body">
      <section class="pb-drawer-section">
        <div class="pb-section-header">
          <span class="pb-section-title">项目状态</span>
        </div>
        <div class="pb-status-pills">${statusPillsHtml}</div>
      </section>

      <section class="pb-drawer-section">
        <div class="pb-section-header">
          <span class="pb-section-title">项目记录</span>
          <span class="pb-muted-hint" style="font-variant-numeric:tabular-nums">${project.openRecordCount} 待办 / ${records.length} 共计</span>
        </div>
        <div class="pb-record-composer">
          <div class="pb-segmented" style="align-self:flex-start">
            ${RECORD_KINDS.map(
              (k) => `
              <button
                type="button"
                class="pb-seg-btn${state.drawerRecordKind === k.id ? ' is-active' : ''}"
                data-record-kind="${k.id}"
              >${k.label}</button>
            `,
            ).join('')}
          </div>
          <form class="pb-record-input-row" id="pb-record-form">
            <input
              id="pb-record-input"
              class="pb-input"
              type="text"
              placeholder="新增${escapeHtml(RECORD_KIND_LABEL[state.drawerRecordKind])}，回车添加…"
              autocomplete="off"
            />
            <button type="submit" class="pb-btn pb-btn-primary" style="flex:0 0 auto">${ICONS.plus}<span>添加</span></button>
          </form>
        </div>
        <div class="pb-record-list">${recordsHtml}</div>
      </section>

      <section class="pb-drawer-section">
        <div class="pb-section-header">
          <span class="pb-section-title">产品补充信息</span>
        </div>
        <form id="pb-meta-form" class="pb-form-grid">
          <label class="pb-field">
            <span class="pb-label">对外产品名</span>
            <input class="pb-input" name="productName" value="${escapeHtml(project.supplementalInfo?.productName || '')}" placeholder="${escapeHtml(project.name)}" />
          </label>
          <label class="pb-field">
            <span class="pb-label">GitHub 仓库</span>
            <input class="pb-input" name="repoFullName" value="${escapeHtml(project.repoFullName || '')}" placeholder="owner/repo" />
          </label>
          <label class="pb-field">
            <span class="pb-label">官网链接</span>
            <input class="pb-input" name="websiteUrl" value="${escapeHtml(project.supplementalInfo?.websiteUrl || '')}" placeholder="https://..." />
          </label>
          <label class="pb-field">
            <span class="pb-label">App 链接</span>
            <input class="pb-input" name="appUrl" value="${escapeHtml(project.supplementalInfo?.appUrl || '')}" placeholder="https://..." />
          </label>
          <label class="pb-field is-full">
            <span class="pb-label">项目备注</span>
            <textarea class="pb-textarea" name="notes" placeholder="简短定位、发布计划或补充说明…">${escapeHtml(project.supplementalInfo?.notes || '')}</textarea>
          </label>
          <div class="pb-field is-full pb-form-footer">
            <label class="pb-checkbox-label">
              <input type="checkbox" name="hiddenOnBoard"${project.hiddenOnBoard ? ' checked' : ''} />
              <span>在看板中隐藏此项目</span>
            </label>
            <button type="submit" class="pb-btn pb-btn-primary" id="pb-meta-save-btn"${state.drawerSavingMeta ? ' disabled' : ''}>
              ${state.drawerSavingMeta ? '保存中…' : '保存信息'}
            </button>
          </div>
        </form>
      </section>

      <section class="pb-drawer-section">
        <div class="pb-section-header">
          <span class="pb-section-title">本地仓库快照</span>
          ${project.git?.remoteUrl && safeExternalUrl(project.git.remoteUrl) ? `<button type="button" class="pb-btn pb-btn-ghost" style="height:24px;padding:0 7px;font-size:11.5px" data-open-url="${escapeHtml(safeExternalUrl(project.git.remoteUrl))}">${ICONS.external}<span>远端</span></button>` : ''}
        </div>
        <div class="pb-kv-list">
          ${
            project.git?.branch
              ? `<div class="pb-kv-row">
                  <span class="pb-kv-key">Git 分支</span>
                  <span class="pb-kv-val is-mono">${escapeHtml(project.git.branch)}${project.git.dirtyCount > 0 ? ` · ${project.git.dirtyCount} 未提交` : ' · 干净'}</span>
                </div>`
              : ''
          }
          ${
            project.git?.lastCommitSubject
              ? `<div class="pb-kv-row">
                  <span class="pb-kv-key">最新提交</span>
                  <span class="pb-kv-val" title="${escapeHtml(project.git.lastCommitSubject)}">${escapeHtml(project.git.lastCommitSubject)}</span>
                </div>`
              : ''
          }
          ${
            project.latestConversationTitle
              ? `<div class="pb-kv-row">
                  <span class="pb-kv-key">最近对话</span>
                  <span class="pb-kv-val" title="${escapeHtml(project.latestConversationTitle)}">${escapeHtml(project.latestConversationTitle)}</span>
                </div>`
              : ''
          }
          <div class="pb-kv-row">
            <span class="pb-kv-key">对话统计</span>
            <span class="pb-kv-val" style="font-variant-numeric:tabular-nums">${project.conversationCount} 个对话${project.activeConversationCount > 0 ? ` · ${project.activeConversationCount} 活跃` : ''}</span>
          </div>
          ${
            project.folderPath
              ? `<div class="pb-kv-row">
                  <span class="pb-kv-key">本地路径</span>
                  <span class="pb-kv-val is-mono" title="${escapeHtml(project.folderPath)}">${escapeHtml(project.folderPath)}</span>
                </div>`
              : ''
          }
        </div>
        ${
          project.readiness
            ? `<div class="pb-readiness-row" style="margin-top:4px">
                ${readinessItems
                  .map(
                    (it) => `
                  <span class="pb-readiness-pill${project.readiness[it.key] ? ' is-ok' : ''}">
                    <span class="pb-readiness-dot"></span>
                    <span>${it.label}</span>
                  </span>`,
                  )
                  .join('')}
              </div>`
            : ''
        }
      </section>

      <section class="pb-drawer-section">
        <div class="pb-section-header">
          <span class="pb-section-title">状态流转</span>
        </div>
        ${historyHtml}
      </section>
    </div>
  `;

  bindDrawerFormHandlers(project.id);
}

/* -------------------------------------------------------------------------- */
/* Modals (Linny Sync & Column Manager)                                       */
/* -------------------------------------------------------------------------- */

function renderModal() {
  const root = document.getElementById('pb-modal-root');
  if (!root) return;

  if (!state.modal) {
    root.innerHTML = '';
    return;
  }

  if (state.modal === 'linny') {
    const statusText = state.linny.lastError
      ? '同步异常'
      : state.linny.configured || state.linny.connected || state.linny.lastSyncedAt
        ? '已配置 Linny 连接'
        : '未配置';
    const dotCls = state.linny.lastError
      ? 'is-error'
      : state.linny.configured || state.linny.connected || state.linny.lastSyncedAt
        ? 'is-online'
        : '';

    root.innerHTML = `
      <div class="pb-modal-backdrop" data-modal-backdrop="true">
        <div class="pb-modal" role="dialog" aria-modal="true" aria-labelledby="pb-linny-modal-title">
          <div class="pb-modal-header">
            <h3 class="pb-modal-title" id="pb-linny-modal-title">Linny 双向同步</h3>
            <button type="button" class="pb-btn pb-btn-ghost pb-btn-icon" data-close-modal="true" aria-label="关闭">${ICONS.close}</button>
          </div>
          <div class="pb-modal-body">
            <div class="pb-sync-banner">
              <div class="pb-sync-banner-left">
                <span class="pb-status-dot ${dotCls}"></span>
                <span style="font-weight:600;font-size:12.8px">${escapeHtml(statusText)}</span>
              </div>
              <span class="pb-muted-hint" style="font-variant-numeric:tabular-nums">上次同步：${escapeHtml(formatFullTime(state.linny.lastSyncedAt))}</span>
            </div>
            ${state.linny.lastError ? `<div class="pb-sync-error">${escapeHtml(state.linny.lastError)}</div>` : ''}
            ${state.linny.lastSyncSummary ? `<div class="pb-sync-summary">${escapeHtml(state.linny.lastSyncSummary)}</div>` : ''}
            <form id="pb-linny-form" class="pb-field">
              <label class="pb-label" for="pb-linny-url-input">Linny 本地 MCP URL</label>
              <input
                id="pb-linny-url-input"
                class="pb-input"
                type="password"
                name="linnyMcpUrl"
                placeholder="${escapeHtml(state.linny.maskedUrl || 'http://127.0.0.1:37654/mcp?token=...')}"
                autocomplete="off"
              />
              <span class="pb-muted-hint" style="font-size:11.5px">按 owner/repo 自动匹配并双向同步上线状态、产品补充信息与记录</span>
            </form>
          </div>
          <div class="pb-modal-footer">
            ${
              state.linny.configured
                ? `<button type="button" class="pb-btn pb-btn-ghost pb-btn-danger" id="pb-linny-clear-btn"${state.linnyBusy ? ' disabled' : ''}>清除配置</button>`
                : ''
            }
            <button type="button" class="pb-btn" id="pb-linny-sync-btn"${state.linnyBusy ? ' disabled' : ''}>${ICONS.sync}<span>立即同步</span></button>
            <button type="submit" form="pb-linny-form" class="pb-btn pb-btn-primary"${state.linnyBusy ? ' disabled' : ''}>${state.linnyBusy ? '处理中…' : '保存并测试'}</button>
          </div>
        </div>
      </div>
    `;
    bindLinnyModalEvents();
    return;
  }

  if (state.modal === 'columns') {
    const counts = new Map();
    for (const p of state.projects) {
      const st = getEffectiveStatus(p);
      counts.set(st, (counts.get(st) || 0) + 1);
    }

    const rowsHtml = state.columns
      .map((col, idx) => {
        const count = counts.get(col.id) || 0;
        const isBuiltin = BUILTIN_COLUMN_IDS.has(col.id) || Boolean(col.linnyStatus);
        const canDelete = !isBuiltin && count === 0;
        const delTitle = isBuiltin
          ? '内置泳道不可删除'
          : count > 0
            ? '仅可删除空泳道'
            : '删除自定义泳道';

        return `
          <div class="pb-col-mgr-row" data-col-row="${escapeHtml(col.id)}">
            <span class="pb-column-pill-dot" style="background:${safeHexColor(col.color)};margin-left:4px"></span>
            <input
              class="pb-col-mgr-input"
              type="text"
              value="${escapeHtml(col.title)}"
              data-col-rename="${escapeHtml(col.id)}"
              aria-label="泳道名称"
            />
            <span class="pb-total-badge" title="当前项目数">${count}</span>
            <button type="button" class="pb-btn pb-btn-ghost pb-btn-icon" data-col-move="up" data-col-id="${escapeHtml(col.id)}"${idx === 0 || state.colMgrBusy ? ' disabled' : ''} title="上移">${ICONS.arrowUp}</button>
            <button type="button" class="pb-btn pb-btn-ghost pb-btn-icon" data-col-move="down" data-col-id="${escapeHtml(col.id)}"${idx === state.columns.length - 1 || state.colMgrBusy ? ' disabled' : ''} title="下移">${ICONS.arrowDown}</button>
            <button type="button" class="pb-btn pb-btn-ghost pb-btn-icon pb-btn-danger" data-col-delete="${escapeHtml(col.id)}"${!canDelete || state.colMgrBusy ? ' disabled' : ''} title="${delTitle}">${ICONS.trash}</button>
          </div>
        `;
      })
      .join('');

    const swatchesHtml = COLUMN_COLOR_PALETTE.map(
      (hex) => `
        <button
          type="button"
          class="pb-swatch${state.newColColor === hex ? ' is-selected' : ''}"
          style="background:${hex}"
          data-new-col-color="${hex}"
          aria-label="选择颜色 ${hex}"
        ></button>
      `,
    ).join('');

    root.innerHTML = `
      <div class="pb-modal-backdrop" data-modal-backdrop="true">
        <div class="pb-modal" role="dialog" aria-modal="true" aria-labelledby="pb-col-modal-title">
          <div class="pb-modal-header">
            <h3 class="pb-modal-title" id="pb-col-modal-title">管理泳道</h3>
            <button type="button" class="pb-btn pb-btn-ghost pb-btn-icon" data-close-modal="true" aria-label="关闭">${ICONS.close}</button>
          </div>
          <div class="pb-modal-body">
            <div class="pb-col-mgr-list">${rowsHtml}</div>
            <form id="pb-add-col-form" class="pb-add-col-box">
              <span class="pb-label">新增自定义泳道</span>
              <div class="pb-record-input-row">
                <input id="pb-new-col-title" class="pb-input" type="text" placeholder="例如：待发布、归档观察…" autocomplete="off" />
                <button type="submit" class="pb-btn pb-btn-primary" style="flex:0 0 auto"${state.colMgrBusy ? ' disabled' : ''}>${ICONS.plus}<span>新增</span></button>
              </div>
              <div class="pb-swatch-row">${swatchesHtml}</div>
            </form>
          </div>
        </div>
      </div>
    `;
    bindColumnsModalEvents();
  }
}

/* -------------------------------------------------------------------------- */
/* Business Actions                                                           */
/* -------------------------------------------------------------------------- */

async function loadBoard(isManualRefresh = false) {
  if (isManualRefresh) {
    state.refreshing = true;
    updateToolbarState();
  } else {
    state.loading = true;
    renderMain();
  }

  try {
    const args = state.showHidden ? { includeHidden: true } : {};
    const payload = await callTool('open_project_board', args);
    state.error = null;
    applyPayloadToState(payload);
  } catch (err) {
    state.error = extractErrorMessage(err);
    if (isManualRefresh || state.projects.length > 0) {
      showToast(`刷新失败：${state.error}`, true);
    }
  } finally {
    state.loading = false;
    state.refreshing = false;
    renderMain();
    if (state.selectedProjectId) renderDrawer();
    if (state.modal) renderModal();
  }
}

async function openProjectDrawer(projectId) {
  const project = getProjectById(projectId);
  if (!project) return;
  state.selectedProjectId = projectId;
  state.drawerSavingMeta = false;
  renderMain();
  renderDrawer();

  // Background refresh detail without blocking instant drawer open
  try {
    const detail = await callTool('get_project_detail', { projectId });
    if (detail && typeof detail === 'object') {
      const normalized = normalizeProject(detail.project || detail);
      if (normalized) {
        upsertProjectLocal(normalized);
        if (state.selectedProjectId === projectId) {
          // Only re-render drawer if user isn't actively typing inside form
          const activeTag = document.activeElement?.tagName;
          const insideDrawer = Boolean(document.activeElement?.closest('#pb-drawer'));
          if (!(insideDrawer && (activeTag === 'INPUT' || activeTag === 'TEXTAREA'))) {
            renderDrawer();
          }
          renderMain();
        }
      }
    }
  } catch {
    // Silent fallback to snapshot data already displayed
  }
}

function closeDrawer() {
  if (!state.selectedProjectId) return;
  state.selectedProjectId = null;
  renderDrawer();
  renderMain();
}

async function changeProjectStatus(projectId, targetStatus) {
  const project = getProjectById(projectId);
  if (!project || getEffectiveStatus(project) === targetStatus) return;

  const prevProjects = state.projects.map((p) => ({ ...p }));
  const targetItems = state.projects
    .filter((p) => p.id !== projectId && getEffectiveStatus(p) === targetStatus)
    .sort((a, b) => a.order - b.order);

  project.status = targetStatus;
  project.order = targetItems.length;
  renderMain();
  if (state.selectedProjectId === projectId) renderDrawer();

  try {
    const res = await callTool('update_project_status', {
      projectId,
      status: targetStatus,
      order: project.order,
    });
    if (applyPayloadToState(res)) {
      renderMain();
      if (state.selectedProjectId) renderDrawer();
    }
  } catch (err) {
    state.projects = prevProjects;
    renderMain();
    if (state.selectedProjectId) renderDrawer();
    showToast(`切换状态失败：${extractErrorMessage(err)}`, true);
  }
}

async function handleSaveMeta(projectId, formEl) {
  const fd = new FormData(formEl);
  const payload = {
    projectId,
    productName: String(fd.get('productName') || '').trim(),
    repoFullName: String(fd.get('repoFullName') || '').trim(),
    websiteUrl: String(fd.get('websiteUrl') || '').trim(),
    appUrl: String(fd.get('appUrl') || '').trim(),
    notes: String(fd.get('notes') || '').trim(),
    hiddenOnBoard: fd.get('hiddenOnBoard') === 'on',
  };

  if (payload.websiteUrl && !safeExternalUrl(payload.websiteUrl)) {
    showToast('官网链接请以 http:// 或 https:// 开头', true);
    return;
  }
  if (payload.appUrl && !safeExternalUrl(payload.appUrl)) {
    showToast('App 链接请以 http:// 或 https:// 开头', true);
    return;
  }

  state.drawerSavingMeta = true;
  const saveBtn = document.getElementById('pb-meta-save-btn');
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = '保存中…';
  }

  try {
    const res = await callTool('update_project_meta', payload);
    const updated = applyPayloadToState(res);
    if (!updated) {
      const p = getProjectById(projectId);
      if (p) {
        p.supplementalInfo = {
          productName: payload.productName,
          websiteUrl: payload.websiteUrl,
          appUrl: payload.appUrl,
          notes: payload.notes,
        };
        p.displayName = payload.productName || p.name;
        p.repoFullName = payload.repoFullName;
        p.hiddenOnBoard = payload.hiddenOnBoard;
      }
    }
    showToast('已保存项目补充信息');
  } catch (err) {
    showToast(`保存失败：${extractErrorMessage(err)}`, true);
  } finally {
    state.drawerSavingMeta = false;
    renderMain();
    if (state.selectedProjectId === projectId) renderDrawer();
  }
}

async function handleAddRecord(projectId, title) {
  const trimmed = title.trim();
  if (!trimmed) return;
  const kind = state.drawerRecordKind;

  try {
    const res = await callTool('add_project_record', {
      projectId,
      kind,
      title: trimmed,
      detail: '',
    });
    const merged = applyPayloadToState(res);
    if (!merged) {
      const p = getProjectById(projectId);
      if (p) {
        const rec = res?.record || {
          id: `tmp_${Date.now()}`,
          kind,
          title: trimmed,
          detail: '',
          isCompleted: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        p.records = [rec, ...(p.records || [])];
        p.openRecordCount = p.records.filter((r) => !r.isCompleted).length;
      }
    }
    renderMain();
    if (state.selectedProjectId === projectId) {
      renderDrawer();
      const input = document.getElementById('pb-record-input');
      if (input) input.focus();
    }
  } catch (err) {
    showToast(`添加记录失败：${extractErrorMessage(err)}`, true);
  }
}

async function handleToggleRecord(projectId, recordId) {
  const project = getProjectById(projectId);
  if (!project) return;
  const rec = (project.records || []).find((r) => r.id === recordId);
  if (!rec) return;

  const prevCompleted = rec.isCompleted;
  rec.isCompleted = !prevCompleted;
  project.openRecordCount = project.records.filter((r) => !r.isCompleted).length;
  renderMain();
  if (state.selectedProjectId === projectId) renderDrawer();

  try {
    const res = await callTool('toggle_project_record', {
      projectId,
      recordId,
      isCompleted: rec.isCompleted,
    });
    if (applyPayloadToState(res)) {
      renderMain();
      if (state.selectedProjectId === projectId) renderDrawer();
    }
  } catch (err) {
    rec.isCompleted = prevCompleted;
    project.openRecordCount = project.records.filter((r) => !r.isCompleted).length;
    renderMain();
    if (state.selectedProjectId === projectId) renderDrawer();
    showToast(`更新记录失败：${extractErrorMessage(err)}`, true);
  }
}

async function handleDeleteRecord(projectId, recordId) {
  const project = getProjectById(projectId);
  if (!project) return;
  const prevRecords = [...(project.records || [])];
  project.records = prevRecords.filter((r) => r.id !== recordId);
  project.openRecordCount = project.records.filter((r) => !r.isCompleted).length;
  renderMain();
  if (state.selectedProjectId === projectId) renderDrawer();

  try {
    const res = await callTool('delete_project_record', { projectId, recordId });
    if (applyPayloadToState(res)) {
      renderMain();
      if (state.selectedProjectId === projectId) renderDrawer();
    }
  } catch (err) {
    project.records = prevRecords;
    project.openRecordCount = prevRecords.filter((r) => !r.isCompleted).length;
    renderMain();
    if (state.selectedProjectId === projectId) renderDrawer();
    showToast(`删除记录失败：${extractErrorMessage(err)}`, true);
  }
}

async function handleOpenFolder(project) {
  try {
    await callTool('board_open_folder', {
      projectId: project.id,
    });
    showToast('已在文件管理器中打开目录');
  } catch (err) {
    showToast(`打开目录失败：${extractErrorMessage(err)}`, true);
  }
}

async function callManageColumns(actionPayload, nextColumns) {
  return callTool('board_manage_columns', actionPayload);
}

async function commitColumnsChange(actionPayload, nextColumns, successMsg) {
  const prevColumns = state.columns.map((c) => ({ ...c }));
  state.colMgrBusy = true;
  state.columns = normalizeColumns(nextColumns);
  renderMain();
  renderModal();

  try {
    const res = await callManageColumns(actionPayload, nextColumns);
    applyPayloadToState(res);
    if (successMsg) showToast(successMsg);
  } catch (err) {
    state.columns = prevColumns;
    showToast(`更新泳道失败：${extractErrorMessage(err)}`, true);
  } finally {
    state.colMgrBusy = false;
    renderMain();
    if (state.selectedProjectId) renderDrawer();
    if (state.modal === 'columns') renderModal();
  }
}

/* -------------------------------------------------------------------------- */
/* HTML5 Drag & Drop Engine                                                   */
/* -------------------------------------------------------------------------- */

const dragState = {
  projectId: null,
  fromStatus: null,
  targetStatus: null,
  insertBeforeId: null,
  indicatorEl: null,
};

function getDropIndicator() {
  if (!dragState.indicatorEl) {
    const el = document.createElement('div');
    el.className = 'pb-drop-indicator';
    dragState.indicatorEl = el;
  }
  return dragState.indicatorEl;
}

function clearDragVisuals() {
  document.querySelectorAll('.pb-column.is-drag-over').forEach((el) => {
    el.classList.remove('is-drag-over');
  });
  document.querySelectorAll('.pb-card.is-dragging').forEach((el) => {
    el.classList.remove('is-dragging');
  });
  if (dragState.indicatorEl && dragState.indicatorEl.parentNode) {
    dragState.indicatorEl.parentNode.removeChild(dragState.indicatorEl);
  }
}

function setupDragAndDrop(mainEl) {
  mainEl.addEventListener('dragstart', (e) => {
    if (e.target.closest('[data-stop-card]')) {
      e.preventDefault();
      return;
    }
    const card = e.target.closest('.pb-card[data-project-id]');
    if (!card) return;

    const projectId = card.dataset.projectId;
    const fromStatus = card.dataset.status;
    dragState.projectId = projectId;
    dragState.fromStatus = fromStatus;
    dragState.targetStatus = fromStatus;
    dragState.insertBeforeId = null;

    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', projectId);
    }

    requestAnimationFrame(() => {
      card.classList.add('is-dragging');
    });
  });

  mainEl.addEventListener('dragover', (e) => {
    if (!dragState.projectId) return;
    const colEl = e.target.closest('.pb-column[data-column-id]');
    if (!colEl) return;

    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';

    const targetStatus = colEl.dataset.columnId;
    const bodyEl = colEl.querySelector('.pb-column-body');
    if (!bodyEl) return;

    document.querySelectorAll('.pb-column.is-drag-over').forEach((el) => {
      if (el !== colEl) el.classList.remove('is-drag-over');
    });
    colEl.classList.add('is-drag-over');

    const cards = Array.from(
      bodyEl.querySelectorAll('.pb-card[data-project-id]'),
    ).filter((el) => el.dataset.projectId !== dragState.projectId);

    let insertBeforeEl = null;
    for (const card of cards) {
      const rect = card.getBoundingClientRect();
      if (e.clientY < rect.top + rect.height / 2) {
        insertBeforeEl = card;
        break;
      }
    }

    dragState.targetStatus = targetStatus;
    dragState.insertBeforeId = insertBeforeEl ? insertBeforeEl.dataset.projectId : null;

    const indicator = getDropIndicator();
    if (insertBeforeEl) {
      if (indicator.nextSibling !== insertBeforeEl) {
        bodyEl.insertBefore(indicator, insertBeforeEl);
      }
    } else if (indicator.parentNode !== bodyEl || indicator.nextSibling !== null) {
      bodyEl.appendChild(indicator);
    }
  });

  mainEl.addEventListener('drop', async (e) => {
    if (!dragState.projectId) return;
    const colEl = e.target.closest('.pb-column[data-column-id]');
    if (!colEl) return;

    e.preventDefault();

    const projectId = dragState.projectId;
    const targetStatus = colEl.dataset.columnId;
    const insertBeforeId = dragState.insertBeforeId;

    clearDragVisuals();
    dragState.projectId = null;

    const draggedProject = getProjectById(projectId);
    if (!draggedProject) return;

    // Build complete orderedIds for target column preserving non-filtered/hidden items
    const visibleTargetIds = getFilteredProjects()
      .filter((p) => getEffectiveStatus(p) === targetStatus && p.id !== projectId)
      .map((p) => p.id);

    const hiddenOrFilteredTargetIds = state.projects
      .filter(
        (p) =>
          getEffectiveStatus(p) === targetStatus &&
          p.id !== projectId &&
          !visibleTargetIds.includes(p.id),
      )
      .sort((a, b) => a.order - b.order)
      .map((p) => p.id);

    let insertIndex = visibleTargetIds.length;
    if (insertBeforeId) {
      const idx = visibleTargetIds.indexOf(insertBeforeId);
      if (idx >= 0) insertIndex = idx;
    }

    const nextVisibleIds = [...visibleTargetIds];
    nextVisibleIds.splice(insertIndex, 0, projectId);
    const orderedIds = [...nextVisibleIds, ...hiddenOrFilteredTargetIds];

    // Check if nothing actually changed
    const currentOrderInTarget = state.projects
      .filter((p) => getEffectiveStatus(p) === targetStatus)
      .sort((a, b) => a.order - b.order)
      .map((p) => p.id);

    if (
      getEffectiveStatus(draggedProject) === targetStatus &&
      currentOrderInTarget.length === orderedIds.length &&
      currentOrderInTarget.every((id, i) => id === orderedIds[i])
    ) {
      return;
    }

    // Optimistic update + snapshot for rollback
    const prevSnapshot = state.projects.map((p) => ({ ...p }));
    draggedProject.status = targetStatus;
    orderedIds.forEach((id, index) => {
      const item = getProjectById(id);
      if (item) {
        item.status = targetStatus;
        item.order = index;
      }
    });

    renderMain();
    if (state.selectedProjectId === projectId) renderDrawer();

    try {
      const res = await callTool('board_reorder_column', {
        projectId,
        targetStatus,
        orderedIds,
      });
      if (applyPayloadToState(res)) {
        renderMain();
        if (state.selectedProjectId) renderDrawer();
      }
    } catch (err) {
      state.projects = prevSnapshot;
      renderMain();
      if (state.selectedProjectId) renderDrawer();
      showToast(`移动失败，已回滚：${extractErrorMessage(err)}`, true);
    }
  });

  mainEl.addEventListener('dragend', () => {
    clearDragVisuals();
    dragState.projectId = null;
    dragState.fromStatus = null;
    dragState.targetStatus = null;
    dragState.insertBeforeId = null;
  });
}

/* -------------------------------------------------------------------------- */
/* Event Wiring                                                               */
/* -------------------------------------------------------------------------- */

function bindShellEvents() {
  const toolbar = document.getElementById('pb-toolbar');
  const mainEl = document.getElementById('pb-main');
  const backdrop = document.getElementById('pb-drawer-backdrop');
  const drawer = document.getElementById('pb-drawer');
  const modalRoot = document.getElementById('pb-modal-root');

  // Toolbar clicks
  toolbar.addEventListener('click', (e) => {
    const viewBtn = e.target.closest('[data-view]');
    if (viewBtn) {
      state.viewMode = viewBtn.dataset.view;
      renderMain();
      return;
    }

    const filterBtn = e.target.closest('[data-filter]');
    if (filterBtn) {
      state.quickFilter = filterBtn.dataset.filter;
      renderMain();
      return;
    }

    if (e.target.closest('#pb-toggle-hidden')) {
      state.showHidden = !state.showHidden;
      updateToolbarState();
      if (state.showHidden) {
        loadBoard(true);
      } else {
        renderMain();
      }
      return;
    }

    if (e.target.closest('#pb-search-clear')) {
      state.searchQuery = '';
      const input = document.getElementById('pb-search-input');
      if (input) {
        input.value = '';
        input.focus();
      }
      renderMain();
      return;
    }

    if (e.target.closest('#pb-linny-btn')) {
      state.modal = 'linny';
      renderModal();
      return;
    }

    if (e.target.closest('#pb-columns-btn')) {
      state.modal = 'columns';
      renderModal();
      return;
    }

    if (e.target.closest('#pb-refresh-btn')) {
      loadBoard(true);
      return;
    }

    if (e.target.closest('#pb-close-modal-btn')) {
      sendThemeHostAction('close');
    }
  });

  // Search input
  const searchInput = document.getElementById('pb-search-input');
  searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderMain();
  });

  // Main region interactions (card click, list row click, quick status change)
  mainEl.addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-quick-status]');
    if (sel) {
      e.stopPropagation();
      changeProjectStatus(sel.dataset.quickStatus, sel.value);
    }
  });

  mainEl.addEventListener('click', (e) => {
    if (e.target.closest('[data-stop-card]')) return;
    const item = e.target.closest('[data-project-id]');
    if (item) {
      openProjectDrawer(item.dataset.projectId);
    }
  });

  mainEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const card = e.target.closest('.pb-card[data-project-id]');
      if (card && !e.target.closest('[data-stop-card]')) {
        e.preventDefault();
        openProjectDrawer(card.dataset.projectId);
      }
    }
  });

  setupDragAndDrop(mainEl);

  // Drawer interactions
  backdrop.addEventListener('click', closeDrawer);

  drawer.addEventListener('click', (e) => {
    const project = state.selectedProjectId ? getProjectById(state.selectedProjectId) : null;
    if (!project) return;

    const actionEl = e.target.closest('[data-drawer-action]');
    if (actionEl) {
      const act = actionEl.dataset.drawerAction;
      if (act === 'close') closeDrawer();
      else if (act === 'openFolder') handleOpenFolder(project);
      else if (act === 'attachAI') attachProjectToAI(project);
      else if (act === 'openProject') sendThemeHostAction('openProject', project);
      else if (act === 'openAssets') sendThemeHostAction('openAssets', project);
      return;
    }

    const urlBtn = e.target.closest('[data-open-url]');
    if (urlBtn) {
      openExternalUrl(urlBtn.dataset.openUrl);
      return;
    }

    const statusBtn = e.target.closest('[data-drawer-status]');
    if (statusBtn) {
      changeProjectStatus(project.id, statusBtn.dataset.drawerStatus);
      return;
    }

    const kindBtn = e.target.closest('[data-record-kind]');
    if (kindBtn) {
      state.drawerRecordKind = kindBtn.dataset.recordKind;
      renderDrawer();
      const input = document.getElementById('pb-record-input');
      if (input) input.focus();
      return;
    }

    const toggleBtn = e.target.closest('[data-toggle-record]');
    if (toggleBtn) {
      handleToggleRecord(project.id, toggleBtn.dataset.toggleRecord);
      return;
    }

    const delBtn = e.target.closest('[data-delete-record]');
    if (delBtn) {
      handleDeleteRecord(project.id, delBtn.dataset.deleteRecord);
    }
  });

  // Modal close delegation
  modalRoot.addEventListener('click', (e) => {
    if (e.target.matches('[data-modal-backdrop]') || e.target.closest('[data-close-modal]')) {
      state.modal = null;
      renderModal();
    }
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.modal) {
        state.modal = null;
        renderModal();
      } else if (state.selectedProjectId) {
        closeDrawer();
      } else if (state.searchQuery) {
        state.searchQuery = '';
        if (searchInput) searchInput.value = '';
        renderMain();
      } else if (state.isThemeEmbed) {
        sendThemeHostAction('close');
      }
      return;
    }

    if (
      e.key === '/' &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName || '')
    ) {
      e.preventDefault();
      searchInput?.focus();
    }
  });
}

function bindDrawerFormHandlers(projectId) {
  const recordForm = document.getElementById('pb-record-form');
  if (recordForm) {
    recordForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('pb-record-input');
      if (!input) return;
      const val = input.value;
      input.value = '';
      handleAddRecord(projectId, val);
    });
  }

  const metaForm = document.getElementById('pb-meta-form');
  if (metaForm) {
    metaForm.addEventListener('submit', (e) => {
      e.preventDefault();
      handleSaveMeta(projectId, metaForm);
    });
  }
}

function bindLinnyModalEvents() {
  const form = document.getElementById('pb-linny-form');
  const syncBtn = document.getElementById('pb-linny-sync-btn');
  const clearBtn = document.getElementById('pb-linny-clear-btn');

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('pb-linny-url-input');
      const linnyMcpUrl = String(input?.value || '').trim();
      if (!linnyMcpUrl) {
        showToast('请输入 Linny 本地 MCP URL', true);
        return;
      }
      state.linnyBusy = true;
      state.linny.lastError = null;
      renderModal();

      try {
        const res = await callTool('board_configure_linny', { linnyMcpUrl });
        applyPayloadToState(res);
        state.linny.configured = true;
        state.linny.connected = res?.connected !== false;
        state.linny.lastError = res?.error || null;
        state.linny.lastSyncSummary = res?.message || 'Linny 连接配置已保存并验证通过';
        showToast('Linny 连接已保存');
      } catch (err) {
        state.linny.lastError = extractErrorMessage(err);
        showToast(`连接失败：${state.linny.lastError}`, true);
      } finally {
        state.linnyBusy = false;
        updateToolbarState();
        renderModal();
      }
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', async () => {
      state.linnyBusy = true;
      renderModal();
      try {
        const res = await callTool('board_configure_linny', { linnyMcpUrl: '' });
        applyPayloadToState(res);
        state.linny.configured = false;
        state.linny.connected = false;
        state.linny.maskedUrl = '';
        state.linny.lastError = null;
        state.linny.lastSyncSummary = '已清除 Linny 连接配置';
        showToast('已清除 Linny 配置');
      } catch (err) {
        showToast(`清除失败：${extractErrorMessage(err)}`, true);
      } finally {
        state.linnyBusy = false;
        updateToolbarState();
        renderModal();
      }
    });
  }

  if (syncBtn) {
    syncBtn.addEventListener('click', async () => {
      state.linnyBusy = true;
      state.linny.lastError = null;
      renderModal();
      try {
        const res = await callTool('board_sync_linny', {});
        const merged = applyPayloadToState(res);
        if (!merged) {
          await loadBoard(true);
        }
        const matched = res?.matchedCount ?? res?.matched ?? null;
        const updated = res?.updatedCount ?? res?.updated ?? null;
        state.linny.lastSyncedAt = res?.lastSyncedAt || new Date().toISOString();
        state.linny.lastError = null;
        if (typeof res?.summary === 'string' && res.summary) {
          state.linny.lastSyncSummary = res.summary;
        } else if (matched !== null || updated !== null) {
          state.linny.lastSyncSummary = `同步完成：匹配 ${matched ?? 0} 个仓库，更新 ${updated ?? 0} 项数据`;
        } else {
          state.linny.lastSyncSummary = '已完成 Linny 双向同步';
        }
        showToast('Linny 双向同步完成');
      } catch (err) {
        state.linny.lastError = extractErrorMessage(err);
        showToast(`同步失败：${state.linny.lastError}`, true);
      } finally {
        state.linnyBusy = false;
        renderMain();
        if (state.selectedProjectId) renderDrawer();
        renderModal();
      }
    });
  }
}

function bindColumnsModalEvents() {
  const modalRoot = document.getElementById('pb-modal-root');
  if (!modalRoot) return;

  modalRoot.querySelectorAll('[data-col-rename]').forEach((input) => {
    const commitRename = () => {
      const colId = input.dataset.colRename;
      const newTitle = input.value.trim();
      const existing = getColumnById(colId);
      if (!existing || !newTitle || newTitle === existing.title) {
        if (existing) input.value = existing.title;
        return;
      }
      const nextColumns = state.columns.map((c) =>
        c.id === colId ? { ...c, title: newTitle } : { ...c },
      );
      commitColumnsChange(
        { action: 'rename', columnId: colId, id: colId, title: newTitle },
        nextColumns,
        `已重命名为「${newTitle}」`,
      );
    };

    input.addEventListener('blur', commitRename);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        input.blur();
      }
    });
  });

  modalRoot.querySelectorAll('[data-col-move]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const colId = btn.dataset.colId;
      const dir = btn.dataset.colMove === 'up' ? -1 : 1;
      const idx = state.columns.findIndex((c) => c.id === colId);
      const targetIdx = idx + dir;
      if (idx < 0 || targetIdx < 0 || targetIdx >= state.columns.length) return;
      const nextColumns = state.columns.map((c) => ({ ...c }));
      const [moved] = nextColumns.splice(idx, 1);
      nextColumns.splice(targetIdx, 0, moved);
      commitColumnsChange(
        { action: 'reorder', orderedIds: nextColumns.map((c) => c.id) },
        nextColumns,
      );
    });
  });

  modalRoot.querySelectorAll('[data-col-delete]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const colId = btn.dataset.colDelete;
      const col = getColumnById(colId);
      if (!col) return;
      const nextColumns = state.columns.filter((c) => c.id !== colId);
      commitColumnsChange(
        { action: 'delete', columnId: colId, id: colId },
        nextColumns,
        `已删除泳道「${col.title}」`,
      );
    });
  });

  modalRoot.querySelectorAll('[data-new-col-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.newColColor = btn.dataset.newColColor;
      modalRoot.querySelectorAll('[data-new-col-color]').forEach((el) => {
        el.classList.toggle('is-selected', el.dataset.newColColor === state.newColColor);
      });
    });
  });

  const addForm = document.getElementById('pb-add-col-form');
  if (addForm) {
    addForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('pb-new-col-title');
      const title = String(input?.value || '').trim();
      if (!title) {
        showToast('请输入新泳道名称', true);
        return;
      }
      const id = `custom_${Date.now().toString(36)}`;
      const color = safeHexColor(state.newColColor, '#0891b2');
      const nextColumns = [...state.columns.map((c) => ({ ...c })), { id, title, color }];
      commitColumnsChange(
        { action: 'add', id, columnId: id, title, color },
        nextColumns,
        `已新增泳道「${title}」`,
      );
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Bootstrap                                                                  */
/* -------------------------------------------------------------------------- */

function applyMcpHostContext(ctx) {
  if (!ctx || typeof ctx !== 'object') return;
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme);
    document.documentElement.dataset.theme = ctx.theme;
  }
  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
  const maxHeight = ctx.containerDimensions?.maxHeight;
  if (typeof maxHeight === 'number' && maxHeight > 0) {
    document.documentElement.classList.add('is-inline');
    document.documentElement.style.setProperty(
      '--pb-inline-max-height',
      `${Math.min(780, maxHeight)}px`,
    );
  } else {
    document.documentElement.classList.remove('is-inline');
  }
}

async function initThemeEmbedMode() {
  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'isdou-pb-response' && msg.reqId) {
      const pending = pendingThemeCalls.get(msg.reqId);
      if (!pending) return;
      pendingThemeCalls.delete(msg.reqId);
      if (msg.ok) {
        pending.resolve(msg.data);
      } else {
        pending.reject(new Error(msg.error || '请求失败'));
      }
      return;
    }

    if (msg.type === 'isdou-pb-theme') {
      applyThemeTokens(msg.theme, msg.variables || msg.styles?.variables);
      return;
    }

    if (msg.type === 'isdou-pb-snapshot' && msg.data) {
      state.loading = false;
      state.error = null;
      applyPayloadToState(msg.data);
      renderMain();
      if (state.selectedProjectId) renderDrawer();
      return;
    }

    if (msg.type === 'isdou-pb-refresh') {
      loadBoard(true);
    }
  });

  window.parent.postMessage({ type: 'isdou-pb-ready' }, '*');
  await loadBoard(false);
}

async function initMcpAppMode() {
  mcpApp = new App({ name: 'Project Board', version: '1.0.0' }, {});

  // Register all handlers BEFORE connect() so no host notification is missed
  mcpApp.ontoolinput = () => {
    if (state.projects.length === 0) {
      state.loading = true;
      renderMain();
    }
  };

  mcpApp.ontoolresult = (result) => {
    try {
      const payload = unwrapToolPayload(result);
      const changed = applyPayloadToState(payload);
      if (changed) {
        receivedInitialToolResult = true;
        state.loading = false;
        state.error = null;
      }
    } catch (err) {
      receivedInitialToolResult = true;
      state.loading = false;
      state.error = extractErrorMessage(err);
    }
    renderMain();
    if (state.selectedProjectId) renderDrawer();
  };

  mcpApp.ontoolcancelled = () => {
    if (state.loading) {
      state.loading = false;
      renderMain();
    }
  };

  mcpApp.onhostcontextchanged = (ctx) => {
    applyMcpHostContext(ctx);
  };

  try {
    await mcpApp.connect();
    applyMcpHostContext(mcpApp.getHostContext());

    const caps = mcpApp.getHostCapabilities() || {};
    state.capabilities.updateModelContext = Boolean(caps.updateModelContext);
    state.capabilities.openLinks = Boolean(caps.openLinks);
    state.capabilities.message = Boolean(caps.message);

    // If host did not deliver initial structuredContent right away, fetch it explicitly
    setTimeout(() => {
      if (!receivedInitialToolResult) {
        loadBoard(false);
      }
    }, 120);
  } catch (err) {
    state.loading = false;
    state.error = `无法连接到 MCP 宿主：${extractErrorMessage(err)}`;
    renderMain();
  }
}

async function boot() {
  renderShell();
  renderMain();

  if (state.isThemeEmbed) {
    await initThemeEmbedMode();
  } else {
    await initMcpAppMode();
  }
}

boot();
