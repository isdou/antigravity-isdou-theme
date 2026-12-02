#!/usr/bin/env node
/**
 * plugins/project-board/src/server.mjs
 * Project Board 标准 MCP App stdio 服务器（零外部运行时依赖）
 *
 * - 完整实现 MCP JSON-RPC 2.0 over stdio（兼容换行分隔与 Content-Length 帧）
 * - 支持 SEP-1865 MCP Apps UI Resource (`ui://project-board/app.html`)
 * - 声明 Antigravity 原生 `global`（侧栏全屏）与 `aux_pane`（右侧副面板）入口
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProjectBoardEngine, resolveDefaultDataDir, SERVER_VERSION } from './engine.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const APP_URI = 'ui://project-board/app.html';
const APP_MIME = 'text/html;profile=mcp-app';
const SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

function parseCliArgs(argv) {
  const opts = { dataDir: '', appHtmlPath: '' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--data_dir=')) {
      opts.dataDir = arg.slice('--data_dir='.length).trim();
    } else if (arg === '--data_dir' && argv[i + 1]) {
      opts.dataDir = argv[++i].trim();
    } else if (arg.startsWith('--app_html=')) {
      opts.appHtmlPath = arg.slice('--app_html='.length).trim();
    }
  }
  return opts;
}

export function buildToolDefinitions() {
  const PANE_META = {
    ui: { resourceUri: APP_URI },
    'com.google.antigravity/ui': {
      entrypoints: [
        { type: 'global', title: '项目看板' },
        { type: 'aux_pane', title: '项目看板' }
      ]
    }
  };
  const APP_ONLY_META = {
    ui: { visibility: ['app'] }
  };

  return [
    {
      name: 'open_project_board',
      title: '项目看板',
      description: '打开交互式本地项目看板（支持看板/列表双视图、左右拖拽切换项目上线状态、编辑产品补充信息、记录功能/想法/下一步行动，以及与 Linny 双向同步）。',
      inputSchema: {
        type: 'object',
        properties: {
          status: { type: 'string', description: '可选：按状态列 ID 过滤（如 unspecified、inDevelopment、beta、live、paused）' },
          query: { type: 'string', description: '可选：按名称、路径、仓库或简介搜索' },
          includeHidden: { type: 'boolean', description: '可选：是否包含已隐藏项目' },
          includeArchived: { type: 'boolean', description: '可选：是否包含已归档项目' }
        },
        additionalProperties: false
      },
      _meta: PANE_META
    },
    {
      name: 'list_projects_board',
      title: '列出项目看板数据',
      description: '查询所有 Antigravity 本地项目的看板状态、Git 分支、最近活跃时间、对话数、产品补充信息与待办记录。适合纯问答与全局盘点。',
      inputSchema: {
        type: 'object',
        properties: {
          status: { type: 'string', description: '按状态列 ID 过滤' },
          query: { type: 'string', description: '关键词搜索' },
          includeHidden: { type: 'boolean' },
          includeArchived: { type: 'boolean' }
        },
        additionalProperties: false
      }
    },
    {
      name: 'get_project_detail',
      title: '获取单个项目详情',
      description: '获取指定项目的完整详情，包括 README 节选、Git 状态、准备度信号、产品补充信息、全部记录与状态流转时间线。',
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Antigravity 项目 ID' }
        },
        required: ['projectId'],
        additionalProperties: false
      }
    },
    {
      name: 'update_project_status',
      title: '切换项目看板状态',
      description: '将项目移动到目标泳道状态（如 unspecified、inDevelopment、beta、live、paused 或自定义泳道），落盘并在已连接 Linny 时同步更新。',
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: '项目 ID' },
          status: { type: 'string', description: '目标泳道状态 ID' },
          order: { type: 'number', description: '可选：列内排序序号' },
          source: { type: 'string', enum: ['ui', 'mcp', 'linny'] }
        },
        required: ['projectId', 'status'],
        additionalProperties: false
      }
    },
    {
      name: 'update_project_meta',
      title: '更新项目产品补充信息',
      description: '更新项目的对外产品名、官网链接、App Store/TestFlight 链接、备注、GitHub 仓库标识（owner/repo）或看板隐藏开关。',
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          productName: { type: 'string' },
          websiteUrl: { type: 'string' },
          appUrl: { type: 'string' },
          notes: { type: 'string' },
          repoFullName: { type: 'string' },
          hiddenOnBoard: { type: 'boolean' }
        },
        required: ['projectId'],
        additionalProperties: false
      }
    },
    {
      name: 'add_project_record',
      title: '添加项目记录',
      description: '为项目新增一条 Linny 风格记录：功能 (feature)、想法 (idea) 或下一步行动 (action)。',
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          kind: { type: 'string', enum: ['feature', 'idea', 'action'], default: 'idea' },
          title: { type: 'string' },
          detail: { type: 'string' }
        },
        required: ['projectId', 'title'],
        additionalProperties: false
      }
    },
    {
      name: 'toggle_project_record',
      title: '切换或编辑项目记录',
      description: '切换一条项目记录的完成状态，或更新其标题与详情。',
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          recordId: { type: 'string' },
          isCompleted: { type: 'boolean' },
          title: { type: 'string' },
          detail: { type: 'string' }
        },
        required: ['projectId', 'recordId'],
        additionalProperties: false
      }
    },
    {
      name: 'delete_project_record',
      title: '删除项目记录',
      description: '删除单条项目记录（仅限看板 UI 交互调用）。',
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          recordId: { type: 'string' }
        },
        required: ['projectId', 'recordId'],
        additionalProperties: false
      },
      _meta: APP_ONLY_META
    },
    {
      name: 'board_reorder_column',
      title: '拖拽重排项目泳道与顺序',
      description: '看板拖拽卡片落位时一次性更新目标泳道与列内排序（仅限看板 UI 调用）。',
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          targetStatus: { type: 'string' },
          orderedIds: { type: 'array', items: { type: 'string' } }
        },
        required: ['projectId', 'targetStatus'],
        additionalProperties: false
      },
      _meta: APP_ONLY_META
    },
    {
      name: 'board_manage_columns',
      title: '管理看板泳道列',
      description: '新增、重命名、删除或重排看板泳道列（仅限看板 UI 调用）。',
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'rename', 'delete', 'reorder'] },
          columnId: { type: 'string' },
          title: { type: 'string' },
          color: { type: 'string' },
          orderedIds: { type: 'array', items: { type: 'string' } }
        },
        required: ['action'],
        additionalProperties: false
      },
      _meta: APP_ONLY_META
    },
    {
      name: 'board_open_folder',
      title: '在系统文件管理器打开项目目录',
      description: '在 Finder / 文件管理器中打开指定已发现项目的本地文件夹（仅限看板 UI 调用）。',
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string' }
        },
        required: ['projectId'],
        additionalProperties: false
      },
      _meta: APP_ONLY_META
    },
    {
      name: 'board_configure_linny',
      title: '配置 Linny 本地 MCP 连接',
      description: '测试并保存或清除 Linny 本地 HTTP MCP 连接地址（仅限看板 UI 调用）。',
      inputSchema: {
        type: 'object',
        properties: {
          url: { type: 'string' },
          clear: { type: 'boolean' }
        },
        additionalProperties: false
      },
      _meta: APP_ONLY_META
    },
    {
      name: 'board_sync_linny',
      title: '与 Linny 双向同步数据',
      description: '立即与已连接的本地 Linny MCP 服务同步项目上线状态、产品补充信息和仓库记录。',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false
      }
    }
  ];
}

function summarizeBoardForModel(snap) {
  const colTitles = new Map(snap.columns.map((c) => [c.id, c.title]));
  const parts = snap.columns.map((c) => `${c.title} ${snap.stats.countsByColumn[c.id] || 0}`);
  const topLines = snap.projects.slice(0, 15).map((p) => {
    const st = colTitles.get(p.status) || p.status;
    const rec = p.openRecordCount > 0 ? ` · ${p.openRecordCount} 项待办` : '';
    const br = p.git?.branch ? ` · ${p.git.branch}` : '';
    return `- [${st}] ${p.displayName} (id: ${p.id}${br}${rec})`;
  });
  return [
    `项目看板共展示 ${snap.stats.visibleCount} 个项目（总发现 ${snap.stats.totalDiscovered} 个）：${parts.join(' / ')}。`,
    topLines.length > 0 ? topLines.join('\n') : '当前筛选条件下暂无项目。'
  ].join('\n');
}

function loadAppHtml(appHtmlPath) {
  const target = appHtmlPath || process.env.PROJECT_BOARD_APP_HTML || path.join(PLUGIN_ROOT, 'dist', 'project-board-app.html');
  try {
    if (fs.existsSync(target)) {
      return fs.readFileSync(target, 'utf8');
    }
  } catch {}
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>项目看板</title></head>
<body style="font-family:system-ui,sans-serif;padding:24px;color:#333">
<h3>Project Board UI 尚未构建</h3>
<p>请在 <code>plugins/project-board/ui</code> 中运行 <code>npm run build</code> 生成单文件前端产物。</p>
</body></html>`;
}

export function createMcpRequestHandler({ engine, appHtmlPath = '' } = {}) {
  const tools = buildToolDefinitions();
  const toolSet = new Set(tools.map((t) => t.name));

  return async function handleMessage(msg) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') {
      return {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Invalid Request' }
      };
    }

    const { id, method, params = {} } = msg;
    // 通知（无 id）无需回包
    if (id === undefined || id === null) {
      return null;
    }

    try {
      if (method === 'initialize') {
        const requested = typeof params?.protocolVersion === 'string' ? params.protocolVersion : '';
        const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
          ? requested
          : SUPPORTED_PROTOCOL_VERSIONS[0];
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion,
            capabilities: {
              tools: { listChanged: false },
              resources: { listChanged: false }
            },
            serverInfo: {
              name: 'project-board',
              version: SERVER_VERSION
            },
            instructions:
              'Local-first Antigravity Project Board MCP App with optional Linny sync. Use open_project_board to display the Kanban workbench, list_projects_board for read-only summaries, and add_project_record / update_project_status to record ideas or update launch stage.'
          }
        };
      }

      if (method === 'ping') {
        return { jsonrpc: '2.0', id, result: {} };
      }

      if (method === 'tools/list') {
        return { jsonrpc: '2.0', id, result: { tools } };
      }

      if (method === 'resources/list') {
        return {
          jsonrpc: '2.0',
          id,
          result: {
            resources: [
              {
                uri: APP_URI,
                name: 'Project Board App',
                description: '项目看板交互界面（支持看板/列表视图、左右拖拽切状态与 Linny 同步）',
                mimeType: APP_MIME,
                _meta: { ui: { prefersBorder: false } }
              }
            ]
          }
        };
      }

      if (method === 'resources/read') {
        const uri = String(params?.uri || '');
        if (uri !== APP_URI) {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32002, message: `Resource not found: ${uri}` }
          };
        }
        return {
          jsonrpc: '2.0',
          id,
          result: {
            contents: [
              {
                uri: APP_URI,
                mimeType: APP_MIME,
                text: loadAppHtml(appHtmlPath),
                _meta: { ui: { prefersBorder: false } }
              }
            ]
          }
        };
      }

      if (method === 'tools/call') {
        const name = String(params?.name || '');
        const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
        if (!toolSet.has(name)) {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: `Unknown tool: ${name}` }
          };
        }
        try {
          const data = await engine.executeTool(name, args);
          const text =
            name === 'open_project_board' || name === 'list_projects_board'
              ? summarizeBoardForModel(data)
              : JSON.stringify(data, null, 2);
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text }],
              structuredContent: data,
              isError: false
            }
          };
        } catch (err) {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: String(err?.message || err || '工具执行失败') }],
              isError: true
            }
          };
        }
      }

      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${method}` }
      };
    } catch (err) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32603, message: String(err?.message || err || 'Internal error') }
      };
    }
  };
}

function startStdioServer() {
  const cli = parseCliArgs(process.argv.slice(2));
  const dataDir = cli.dataDir ? path.resolve(cli.dataDir) : resolveDefaultDataDir();
  const engine = createProjectBoardEngine({ dataDir });
  const handleMessage = createMcpRequestHandler({ engine, appHtmlPath: cli.appHtmlPath });

  let buffer = Buffer.alloc(0);
  let useContentLengthFraming = false;

  function writeMessage(obj) {
    if (!obj) return;
    const json = JSON.stringify(obj);
    if (useContentLengthFraming) {
      const byteLen = Buffer.byteLength(json, 'utf8');
      process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
    } else {
      process.stdout.write(`${json}\n`);
    }
  }

  async function processJsonLine(rawText) {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      writeMessage({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' }
      });
      return;
    }
    const response = await handleMessage(parsed);
    if (response) writeMessage(response);
  }

  function drainBuffer() {
    while (buffer.length > 0) {
      // 跳过前导空白
      let start = 0;
      while (start < buffer.length && (buffer[start] === 0x20 || buffer[start] === 0x09 || buffer[start] === 0x0d || buffer[start] === 0x0a)) {
        start++;
      }
      if (start > 0) buffer = buffer.subarray(start);
      if (buffer.length === 0) return;

      // 判断是否为 Content-Length 帧头模式
      const headPreview = buffer.subarray(0, Math.min(32, buffer.length)).toString('ascii');
      if (/^Content-Length:/i.test(headPreview)) {
        useContentLengthFraming = true;
        const sepIdx = buffer.indexOf('\r\n\r\n');
        const altSepIdx = sepIdx === -1 ? buffer.indexOf('\n\n') : -1;
        const headerEnd = sepIdx !== -1 ? sepIdx : altSepIdx;
        const sepLen = sepIdx !== -1 ? 4 : 2;
        if (headerEnd === -1) return;
        const headerStr = buffer.subarray(0, headerEnd).toString('ascii');
        const match = headerStr.match(/Content-Length:\s*(\d+)/i);
        if (!match) {
          buffer = buffer.subarray(headerEnd + sepLen);
          continue;
        }
        const bodyLen = parseInt(match[1], 10);
        const totalLen = headerEnd + sepLen + bodyLen;
        if (buffer.length < totalLen) return;
        const body = buffer.subarray(headerEnd + sepLen, totalLen).toString('utf8');
        buffer = buffer.subarray(totalLen);
        void processJsonLine(body);
        continue;
      }

      // 换行分隔 JSON 模式
      const nlIdx = buffer.indexOf(0x0a);
      if (nlIdx === -1) return;
      const line = buffer.subarray(0, nlIdx).toString('utf8');
      buffer = buffer.subarray(nlIdx + 1);
      void processJsonLine(line);
    }
  }

  process.stdin.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
    drainBuffer();
  });

  process.stdin.on('end', () => {
    if (buffer.length > 0) {
      const rest = buffer.toString('utf8').trim();
      buffer = Buffer.alloc(0);
      if (rest) {
        void processJsonLine(rest);
      }
    }
  });
}

function isDirectMainEntry() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(__filename);
  } catch {
    return path.resolve(process.argv[1]) === __filename;
  }
}

if (isDirectMainEntry()) {
  startStdioServer();
}
