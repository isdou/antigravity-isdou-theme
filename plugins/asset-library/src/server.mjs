#!/usr/bin/env node
/**
 * plugins/asset-library/src/server.mjs
 * UI 资产库（Asset Library）标准 MCP stdio 服务器（零外部运行时依赖）
 *
 * - 完整实现 MCP JSON-RPC 2.0 over stdio（同时兼容换行分隔与 Content-Length 帧）
 * - get_asset 读取图片时直接返回 MCP 原生 image content block，让 Agent 直接“看到”图片
 * - 支持 MCP resources/list、resources/templates/list (asset://{id}) 与 resources/read
 */
import { fileURLToPath } from 'node:url';
import { createAssetLibraryClient } from './store.mjs';

export const SERVER_VERSION = '1.0.0';
const SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

function parseCliArgs(argv) {
  const opts = { dataDir: '' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--data_dir=')) {
      opts.dataDir = arg.slice('--data_dir='.length).trim();
    } else if (arg === '--data_dir' && argv[i + 1]) {
      opts.dataDir = argv[++i].trim();
    }
  }
  return opts;
}

export function buildToolDefinitions() {
  return [
    {
      name: 'search_assets',
      title: '搜索 UI 资产库',
      description: '按关键词、标签、分组、项目名或类型搜索 UI 资产库里的图片（设计图/截图/Logo）与代码产物（SVG/HTML/Markdown/代码片段）。',
      inputSchema: {
        type: 'object',
        properties: {
          search: { type: 'string', description: '关键词（匹配名称、标签、分组名或项目名）' },
          tag: { type: 'string', description: '按标签过滤' },
          collectionId: { type: 'string', description: '按分组 ID 过滤' },
          collectionName: { type: 'string', description: '按分组名称模糊过滤' },
          projectId: { type: 'string', description: '按项目 ID 过滤' },
          projectName: { type: 'string', description: '按项目名称模糊过滤' },
          kind: { type: 'string', enum: ['all', 'image', 'deliverable'], default: 'all', description: '资产类型过滤' },
          limit: { type: 'number', description: '返回数量上限（默认 30，最大 200）' },
          offset: { type: 'number', description: '分页偏移量' }
        },
        additionalProperties: false
      }
    },
    {
      name: 'get_asset',
      title: '获取并查看资产（支持直接看图）',
      description: '按资产 id 或名称（支持模糊匹配）读取资产。若为图片，默认直接返回 MCP image 视觉块与原图绝对路径，Agent 可直接看到画面内容；若为 SVG/HTML/代码产物，直接返回完整文本源码。',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '资产 UUID（与 name 二选一）' },
          name: { type: 'string', description: '资产名称（支持精确或模糊匹配，与 id 二选一）' },
          includeImage: { type: 'boolean', default: true, description: '当资产为图片时是否附带 base64 image 块供直接查看（默认 true）' }
        },
        additionalProperties: false
      }
    },
    {
      name: 'list_collections',
      title: '列出资产库分组与标签',
      description: '列出 UI 资产库中所有分组、常用标签及图片/产物数量统计。',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false
      }
    },
    {
      name: 'save_image_asset',
      title: '将本地图片收入资产库',
      description: '将磁盘上的 PNG/JPEG/WebP/GIF 图片导入 UI 资产库（自动按 SHA-256 去重），可指定名称、标签、分组和项目归属。',
      inputSchema: {
        type: 'object',
        properties: {
          filePath: { type: 'string', description: '本地图片文件绝对路径' },
          name: { type: 'string', description: '可选：自定义资产名称（默认取文件名）' },
          tags: { type: 'array', items: { type: 'string' }, description: '可选：标签列表' },
          collectionIds: { type: 'array', items: { type: 'string' }, description: '可选：分组 UUID 列表' },
          projectId: { type: 'string', description: '可选：所属项目 ID' },
          projectName: { type: 'string', description: '可选：所属项目名称' }
        },
        required: ['filePath'],
        additionalProperties: false
      }
    },
    {
      name: 'save_deliverable_asset',
      title: '将代码/SVG/HTML 产物收入资产库',
      description: '将 SVG、HTML、Markdown 或代码片段保存到 UI 资产库。',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '资产名称' },
          content: { type: 'string', description: '完整文本/源码内容' },
          kind: { type: 'string', enum: ['svg', 'html', 'markdown', 'code'], default: 'code' },
          language: { type: 'string', description: '可选：代码语言（如 tsx、css、swift）' },
          tags: { type: 'array', items: { type: 'string' } },
          collectionIds: { type: 'array', items: { type: 'string' } },
          projectId: { type: 'string' },
          projectName: { type: 'string' }
        },
        required: ['name', 'content'],
        additionalProperties: false
      }
    },
    {
      name: 'update_asset',
      title: '更新资产元数据',
      description: '修改指定资产的名称、标签、分组或项目归属。',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '资产 UUID' },
          name: { type: 'string' },
          tags: { type: 'array', items: { type: 'string' } },
          collectionIds: { type: 'array', items: { type: 'string' } },
          projectId: { type: 'string' },
          projectName: { type: 'string' }
        },
        required: ['id'],
        additionalProperties: false
      }
    },
    {
      name: 'create_collection',
      title: '创建资产库分组',
      description: '在 UI 资产库中创建一个新的资产分组（名称不区分大小写去重）。',
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '分组名称（最多 120 字，不能含路径或控制字符）' }
        },
        required: ['name'],
        additionalProperties: false
      }
    },
    {
      name: 'remove_asset',
      title: '移出资产到回收站',
      description: '按资产 UUID 将图片或代码产物移至资产库回收站（trash 目录保留原件，不会物理抹除）。若同一原图存在多个项目书签，仅移除当前书签。',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '资产 UUID' }
        },
        required: ['id'],
        additionalProperties: false
      }
    },
    {
      name: 'copy_asset_to_path',
      title: '将资产复制到项目指定路径',
      description: '按 id 或名称将 UI 资产库里的图片或产物直接复制到当前项目的目标文件路径（自动创建父目录）。',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '资产 UUID（与 name 二选一）' },
          name: { type: 'string', description: '资产名称（支持模糊匹配，与 id 二选一）' },
          destPath: { type: 'string', description: '目标文件绝对路径（如 /path/to/project/public/logo.png）' }
        },
        required: ['destPath'],
        additionalProperties: false
      }
    }
  ];
}

export function createAssetLibraryMcpHandler({ dataDir = '' } = {}) {
  const client = createAssetLibraryClient({ dataDir });
  const tools = buildToolDefinitions();

  async function callTool(name, args = {}) {
    try {
      switch (name) {
        case 'search_assets': {
          const res = await client.searchAssets(args || {});
          return {
            content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
            structuredContent: res
          };
        }
        case 'get_asset': {
          const includeImage = args?.includeImage !== false;
          const res = await client.readAssetContent({ id: args?.id, name: args?.name });
          const meta = {
            asset: res.asset,
            otherMatches: res.candidates.map((c) => ({ id: c.id, name: c.name, kind: c.kind, tags: c.tags }))
          };
          if (res.asset.kind === 'image') {
            const content = [{ type: 'text', text: JSON.stringify(meta, null, 2) }];
            if (includeImage) {
              content.push({
                type: 'image',
                data: res.base64,
                mimeType: res.asset.mimeType
              });
            }
            return { content, structuredContent: meta };
          }
          return {
            content: [
              { type: 'text', text: JSON.stringify(meta, null, 2) },
              { type: 'text', text: res.text }
            ],
            structuredContent: { ...meta, text: res.text }
          };
        }
        case 'list_collections': {
          const res = await client.listCollections();
          return {
            content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
            structuredContent: res
          };
        }
        case 'save_image_asset': {
          const res = await client.saveImageFromPath(args || {});
          return {
            content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
            structuredContent: res
          };
        }
        case 'save_deliverable_asset': {
          const res = await client.saveDeliverable(args || {});
          return {
            content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
            structuredContent: res
          };
        }
        case 'update_asset': {
          const res = await client.updateAsset(args || {});
          return {
            content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
            structuredContent: res
          };
        }
        case 'create_collection': {
          const res = await client.createCollection(args || {});
          return {
            content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
            structuredContent: res
          };
        }
        case 'remove_asset': {
          const res = await client.removeAsset(args || {});
          return {
            content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
            structuredContent: res
          };
        }
        case 'copy_asset_to_path': {
          const res = await client.copyAssetToPath(args || {});
          return {
            content: [{ type: 'text', text: JSON.stringify(res, null, 2) }],
            structuredContent: res
          };
        }
        default:
          return {
            isError: true,
            content: [{ type: 'text', text: `Unknown tool: ${name}` }]
          };
      }
    } catch (err) {
      return {
        isError: true,
        content: [{ type: 'text', text: err?.message || String(err) }]
      };
    }
  }

  async function handleJsonRpc(msg) {
    if (!msg || typeof msg !== 'object') return null;
    const { id, method, params } = msg;
    const isNotification = id === undefined || id === null;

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
            resources: { subscribe: false, listChanged: false }
          },
          serverInfo: {
            name: 'asset-library',
            version: SERVER_VERSION
          }
        }
      };
    }

    if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
      return null;
    }

    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools } };
    }

    if (method === 'tools/call') {
      const result = await callTool(params?.name, params?.arguments || {});
      return { jsonrpc: '2.0', id, result };
    }

    if (method === 'resources/list') {
      const res = await client.searchAssets({ limit: 100 });
      const resources = res.items.map((item) => ({
        uri: item.uri,
        name: item.name,
        description: [
          item.kind === 'image' ? `${item.width}x${item.height}` : item.kind,
          item.projectName ? `项目: ${item.projectName}` : '',
          item.tags.length ? `标签: ${item.tags.join(', ')}` : ''
        ]
          .filter(Boolean)
          .join(' · '),
        mimeType: item.mimeType
      }));
      return { jsonrpc: '2.0', id, result: { resources } };
    }

    if (method === 'resources/templates/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          resourceTemplates: [
            {
              uriTemplate: 'asset://{id}',
              name: 'UI 资产库条目',
              description: '按资产 UUID 直接读取图片或代码产物'
            }
          ]
        }
      };
    }

    if (method === 'resources/read') {
      const uri = String(params?.uri || '');
      if (!uri.startsWith('asset://')) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Unsupported resource URI: ${uri}` }
        };
      }
      const assetId = uri.slice('asset://'.length).trim();
      try {
        const res = await client.readAssetContent({ id: assetId });
        if (res.asset.kind === 'image') {
          return {
            jsonrpc: '2.0',
            id,
            result: {
              contents: [{ uri, mimeType: res.asset.mimeType, blob: res.base64 }]
            }
          };
        }
        return {
          jsonrpc: '2.0',
          id,
          result: {
            contents: [{ uri, mimeType: res.asset.mimeType, text: res.text }]
          }
        };
      } catch (err) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32002, message: err?.message || 'Asset not found' }
        };
      }
    }

    if (isNotification) return null;
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` }
    };
  }

  return { handleJsonRpc, callTool, client };
}

function startStdioServer(opts) {
  const handler = createAssetLibraryMcpHandler(opts);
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
  function enqueue(raw) {
    queue = queue.then(() => processMessage(raw));
  }

  process.stdin.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length > 0) {
      const strHead = buffer.subarray(0, Math.min(buffer.length, 64)).toString('utf8');
      if (/^Content-Length:/i.test(strHead)) {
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
  startStdioServer(parseCliArgs(process.argv.slice(2)));
}
