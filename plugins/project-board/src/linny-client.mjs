/**
 * plugins/project-board/src/linny-client.mjs
 * Linny 本地 HTTP MCP (JSON-RPC 2.0) 双向同步客户端
 *
 * - 零外部依赖，直接使用 Node 22 原生 fetch
 * - 仅走 Linny 进程自己暴露的本地 HTTP MCP 端点 (http://127.0.0.1:37654/mcp?token=...)
 * - 严格脱敏，绝不向日志、错误文本或返回值泄露 token 明文
 */

const SUPPORTED_PROTOCOL_VERSION = '2025-11-25';
const DEFAULT_TIMEOUT_MS = 5000;

/**
 * 校验并规范化 Linny MCP URL（仅允许本机 loopback HTTP）
 */
export function normalizeLinnyMcpUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Linny MCP URL 格式无效');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Linny MCP URL 必须使用 http 或 https 协议');
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== '127.0.0.1' && host !== 'localhost' && host !== '::1') {
    throw new Error('出于安全限制，仅允许连接本机 loopback 地址的 Linny MCP 服务');
  }
  return parsed.toString();
}

/**
 * 脱敏 URL，隐藏 token 参数用于 UI/状态展示
 */
export function maskLinnyMcpUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.searchParams.has('token')) {
      parsed.searchParams.set('token', '***');
    }
    return parsed.toString();
  } catch {
    return '***';
  }
}

/**
 * 脱敏错误消息，避免意外泄露 URL 中的 token
 */
function sanitizeErrorMessage(err) {
  const raw = String(err?.message || err || '未知错误');
  return raw.replace(/([?&]token=)[^&\s'"`]+/gi, '$1***');
}

export class LinnyMcpClient {
  constructor(url, { timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = globalThis.fetch } = {}) {
    this.url = normalizeLinnyMcpUrl(url);
    this.timeoutMs = timeoutMs;
    this.fetchImpl = fetchImpl;
    this.initialized = false;
    this.reqSeq = 1;
  }

  async rpc(method, params = {}) {
    if (!this.url) {
      throw new Error('尚未配置 Linny MCP URL');
    }
    const id = this.reqSeq++;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(this.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id,
          method,
          params
        }),
        signal: controller.signal
      });

      if (res.status === 401) {
        throw new Error('Linny MCP 鉴权失败（token 无效或已更新）');
      }
      if (!res.ok) {
        throw new Error(`Linny MCP HTTP 错误 (${res.status})`);
      }

      const payload = await res.json();
      if (payload?.error) {
        throw new Error(payload.error.message || `Linny MCP 错误 (${payload.error.code})`);
      }
      return payload?.result;
    } catch (err) {
      if (err?.name === 'AbortError') {
        throw new Error('连接 Linny MCP 超时，请确认 Linny 应用已打开');
      }
      throw new Error(sanitizeErrorMessage(err));
    } finally {
      clearTimeout(timer);
    }
  }

  async ensureInitialized() {
    if (this.initialized) return;
    const result = await this.rpc('initialize', {
      protocolVersion: SUPPORTED_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: {
        name: 'antigravity-project-board',
        version: '1.0.0'
      }
    });
    this.initialized = true;
    return result;
  }

  async listTools() {
    await this.ensureInitialized();
    const res = await this.rpc('tools/list', {});
    return Array.isArray(res?.tools) ? res.tools : [];
  }

  async callTool(name, args = {}) {
    await this.ensureInitialized();
    const res = await this.rpc('tools/call', { name, arguments: args });
    const text = Array.isArray(res?.content)
      ? res.content
          .filter((item) => item && item.type === 'text' && typeof item.text === 'string')
          .map((item) => item.text)
          .join('\n')
      : '';
    if (res?.isError) {
      throw new Error(sanitizeErrorMessage(text || `Linny 工具 ${name} 执行失败`));
    }
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      return { text };
    }
  }

  async testConnection() {
    const init = await this.ensureInitialized();
    const tools = await this.listTools();
    const toolNames = new Set(tools.map((t) => t?.name).filter(Boolean));
    return {
      ok: true,
      serverInfo: init?.serverInfo || { name: 'Linny', version: '' },
      supportsWorkspaceSync:
        toolNames.has('linny_list_repository_workspaces') &&
        toolNames.has('linny_upsert_repository_supplemental_info'),
      toolCount: toolNames.size
    };
  }

  async fetchWorkspaces() {
    const tools = await this.listTools();
    const toolNames = new Set(tools.map((t) => t?.name).filter(Boolean));

    if (toolNames.has('linny_list_repository_workspaces')) {
      const data = await this.callTool('linny_list_repository_workspaces', {});
      return {
        supportsWrite: toolNames.has('linny_upsert_repository_supplemental_info'),
        repositories: Array.isArray(data?.repositories) ? data.repositories : []
      };
    }

    // 兼容旧版只读 Linny MCP
    const legacy = await this.callTool('linny_list_repositories', {});
    const repos = Array.isArray(legacy?.repositories) ? legacy.repositories : [];
    return {
      supportsWrite: false,
      legacyMode: true,
      repositories: repos.map((repo) => ({
        full_name: repo.full_name,
        url: repo.url,
        default_branch: repo.default_branch,
        private: repo.private,
        archived: repo.archived,
        supplemental_info: null,
        records: []
      }))
    };
  }

  async upsertSupplementalInfo(repository, info = {}) {
    const args = { repository };
    if (info.productName !== undefined) args.product_name = info.productName;
    if (info.launchStatus !== undefined) args.launch_status = info.launchStatus;
    if (info.websiteUrl !== undefined) args.website_url = info.websiteUrl;
    if (info.appUrl !== undefined) args.app_url = info.appUrl;
    if (info.notes !== undefined) args.notes = info.notes;
    return this.callTool('linny_upsert_repository_supplemental_info', args);
  }

  async addRepositoryRecord(repository, { kind, title, detail = '' }) {
    return this.callTool('linny_add_repository_record', {
      repository,
      kind,
      title,
      detail
    });
  }

  async toggleRepositoryRecord(repository, recordId, isCompleted) {
    const args = { repository, record_id: recordId };
    if (typeof isCompleted === 'boolean') args.is_completed = isCompleted;
    return this.callTool('linny_toggle_repository_record', args);
  }

  async listFeatures({ repository, status } = {}) {
    const args = {};
    if (repository) args.repository = repository;
    if (status) args.status = status;
    return this.callTool('linny_list_features', args);
  }
}
