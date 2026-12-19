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
      title: 'Open Project Board',
      description: 'Open the interactive local Project Board UI with Kanban and List views, drag-and-drop lifecycle columns, product metadata editing, structured records (features, ideas, next actions), and optional two-way Linny sync.',
      annotations: {
        title: 'Open Project Board',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          status: { type: 'string', description: 'Optional column status ID filter (e.g., unspecified, inDevelopment, beta, live, paused).' },
          query: { type: 'string', description: 'Optional keyword search matching project name, path, repository, or summary.' },
          includeHidden: { type: 'boolean', description: 'Optional flag to include projects hidden from the board.' },
          includeArchived: { type: 'boolean', description: 'Optional flag to include archived projects.' }
        },
        additionalProperties: false
      },
      _meta: PANE_META
    },
    {
      name: 'list_projects_board',
      title: 'List Project Board Summary',
      description: 'Query all discovered local Antigravity projects along with their Kanban lifecycle status, Git branch, recent activity, conversation counts, product metadata, and open records. Best for read-only status checks and portfolio reviews.',
      annotations: {
        title: 'List Project Board Summary',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          status: { type: 'string', description: 'Optional column status ID filter.' },
          query: { type: 'string', description: 'Optional keyword filter matching name, path, or repository.' },
          includeHidden: { type: 'boolean', description: 'Optional flag to include hidden projects.' },
          includeArchived: { type: 'boolean', description: 'Optional flag to include archived projects.' }
        },
        additionalProperties: false
      }
    },
    {
      name: 'get_project_detail',
      title: 'Get Project Detail',
      description: 'Retrieve full details for a specific local project including README excerpt, Git status, readiness signals, product metadata, all records, and status transition timeline.',
      annotations: {
        title: 'Get Project Detail',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Unique local Antigravity project ID.' }
        },
        required: ['projectId'],
        additionalProperties: false
      }
    },
    {
      name: 'update_project_status',
      title: 'Update Project Lifecycle Status',
      description: 'Move a project to a target Kanban column status (e.g., unspecified, inDevelopment, beta, live, paused, or a custom column), persist locally, and sync with Linny if connected.',
      annotations: {
        title: 'Update Project Lifecycle Status',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Unique local project ID.' },
          status: { type: 'string', description: 'Target lifecycle column ID.' },
          order: { type: 'number', description: 'Optional sort index within the target column.' },
          source: { type: 'string', enum: ['ui', 'mcp', 'linny'], description: 'Optional origin of the status update ("ui", "mcp", or "linny").' }
        },
        required: ['projectId', 'status'],
        additionalProperties: false
      }
    },
    {
      name: 'update_project_meta',
      title: 'Update Project Product Metadata',
      description: 'Update product metadata for a project, including public product name, website URL, App Store / TestFlight URL, notes, GitHub owner/repo identifier, or board visibility toggle.',
      annotations: {
        title: 'Update Project Product Metadata',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Unique local project ID.' },
          productName: { type: 'string', description: 'Optional public-facing product name.' },
          websiteUrl: { type: 'string', description: 'Optional official website URL.' },
          appUrl: { type: 'string', description: 'Optional App Store, TestFlight, or release download URL.' },
          notes: { type: 'string', description: 'Optional freeform product notes.' },
          repoFullName: { type: 'string', description: 'Optional GitHub repository slug in "owner/repo" format.' },
          hiddenOnBoard: { type: 'boolean', description: 'Optional flag to hide or show the project on the board.' }
        },
        required: ['projectId'],
        additionalProperties: false
      }
    },
    {
      name: 'add_project_record',
      title: 'Add Project Record',
      description: 'Add a structured Linny-style record to a project: a feature, an idea, or a next action.',
      annotations: {
        title: 'Add Project Record',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Unique local project ID.' },
          kind: { type: 'string', enum: ['feature', 'idea', 'action'], default: 'idea', description: 'Record type: "feature", "idea", or "action".' },
          title: { type: 'string', description: 'Short title for the record.' },
          detail: { type: 'string', description: 'Optional extended description or acceptance context.' }
        },
        required: ['projectId', 'title'],
        additionalProperties: false
      }
    },
    {
      name: 'toggle_project_record',
      title: 'Toggle or Edit Project Record',
      description: 'Toggle completion state of an existing project record or update its title and detail text.',
      annotations: {
        title: 'Toggle or Edit Project Record',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Unique local project ID.' },
          recordId: { type: 'string', description: 'Unique ID of the project record to update.' },
          isCompleted: { type: 'boolean', description: 'Optional explicit completion state.' },
          title: { type: 'string', description: 'Optional updated record title.' },
          detail: { type: 'string', description: 'Optional updated record details.' }
        },
        required: ['projectId', 'recordId'],
        additionalProperties: false
      }
    },
    {
      name: 'delete_project_record',
      title: 'Delete Project Record',
      description: 'Delete a single project record from the local store (UI-only action invoked from the interactive board).',
      annotations: {
        title: 'Delete Project Record',
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Unique local project ID.' },
          recordId: { type: 'string', description: 'Unique ID of the project record to delete.' }
        },
        required: ['projectId', 'recordId'],
        additionalProperties: false
      },
      _meta: APP_ONLY_META
    },
    {
      name: 'board_reorder_column',
      title: 'Reorder Kanban Column',
      description: 'Atomically update a project\'s target column and card ordering after a drag-and-drop operation (UI-only).',
      annotations: {
        title: 'Reorder Kanban Column',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Dragged project ID.' },
          targetStatus: { type: 'string', description: 'Destination column status ID.' },
          orderedIds: { type: 'array', items: { type: 'string' }, description: 'Optional full ordered list of project IDs in the target column.' }
        },
        required: ['projectId', 'targetStatus'],
        additionalProperties: false
      },
      _meta: APP_ONLY_META
    },
    {
      name: 'board_manage_columns',
      title: 'Manage Board Columns',
      description: 'Add, rename, delete, or reorder Kanban lifecycle columns in the Project Board UI (UI-only).',
      annotations: {
        title: 'Manage Board Columns',
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'rename', 'delete', 'reorder'], description: 'Column management operation to perform.' },
          columnId: { type: 'string', description: 'Target column ID (required for rename or delete).' },
          title: { type: 'string', description: 'Column display title (required for add or rename).' },
          color: { type: 'string', description: 'Optional hex or CSS accent color for the column.' },
          orderedIds: { type: 'array', items: { type: 'string' }, description: 'Ordered list of column IDs (required for reorder).' }
        },
        required: ['action'],
        additionalProperties: false
      },
      _meta: APP_ONLY_META
    },
    {
      name: 'board_open_folder',
      title: 'Reveal Project Folder',
      description: 'Open a discovered local project directory in the OS file manager (Finder / Explorer, UI-only).',
      annotations: {
        title: 'Reveal Project Folder',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Unique local project ID whose folder should be opened.' }
        },
        required: ['projectId'],
        additionalProperties: false
      },
      _meta: APP_ONLY_META
    },
    {
      name: 'board_configure_linny',
      title: 'Configure Local Linny MCP Endpoint',
      description: 'Test and save or clear the optional local HTTP Linny MCP endpoint URL (UI-only).',
      annotations: {
        title: 'Configure Local Linny MCP Endpoint',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true
      },
      inputSchema: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'Local Linny HTTP MCP endpoint URL to test and save.' },
          clear: { type: 'boolean', description: 'Set to true to disconnect and remove the saved Linny endpoint.' }
        },
        additionalProperties: false
      },
      _meta: APP_ONLY_META
    },
    {
      name: 'board_sync_linny',
      title: 'Sync with Linny',
      description: 'Run an immediate two-way synchronization of project statuses, product metadata, and records with the configured local Linny MCP server.',
      annotations: {
        title: 'Sync with Linny',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true
      },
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
