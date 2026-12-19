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
      title: 'Search UI Asset Library',
      description: 'Search local UI assets (design mockups, screenshots, logos) and code deliverables (SVG, HTML, Markdown, code snippets) by keyword, tag, collection, project, or kind.',
      annotations: {
        title: 'Search UI Asset Library',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          search: { type: 'string', description: 'Keyword matching asset name, tags, collection name, or project name.' },
          tag: { type: 'string', description: 'Filter by exact tag.' },
          collectionId: { type: 'string', description: 'Filter by collection UUID.' },
          collectionName: { type: 'string', description: 'Filter by fuzzy collection name.' },
          projectId: { type: 'string', description: 'Filter by associated project ID.' },
          projectName: { type: 'string', description: 'Filter by fuzzy project name.' },
          kind: { type: 'string', enum: ['all', 'image', 'deliverable'], default: 'all', description: 'Filter by asset kind ("all", "image", or "deliverable").' },
          limit: { type: 'number', description: 'Maximum number of results to return (default 30, max 200).' },
          offset: { type: 'number', description: 'Pagination offset.' }
        },
        additionalProperties: false
      }
    },
    {
      name: 'get_asset',
      title: 'Get and Inspect Asset',
      description: 'Retrieve an asset by UUID or fuzzy name. For images, returns a native MCP image content block alongside the absolute file path so multimodal agents can inspect the visual directly; for SVG/HTML/code deliverables, returns the full source text.',
      annotations: {
        title: 'Get and Inspect Asset',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Asset UUID (provide either id or name).' },
          name: { type: 'string', description: 'Exact or fuzzy asset name (provide either id or name).' },
          includeImage: { type: 'boolean', default: true, description: 'Whether to include a base64 MCP image block when the asset is an image (default true).' }
        },
        additionalProperties: false
      }
    },
    {
      name: 'list_collections',
      title: 'List Collections and Tags',
      description: 'List all asset library collections, frequently used tags, and total image/deliverable counts.',
      annotations: {
        title: 'List Collections and Tags',
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false
      }
    },
    {
      name: 'save_image_asset',
      title: 'Save Local Image Asset',
      description: 'Import a local PNG, JPEG, WebP, or GIF image into the UI asset library with automatic SHA-256 deduplication and optional tags, collections, and project attribution.',
      annotations: {
        title: 'Save Local Image Asset',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          filePath: { type: 'string', description: 'Absolute path to the local image file.' },
          name: { type: 'string', description: 'Optional display name for the asset (defaults to the filename).' },
          tags: { type: 'array', items: { type: 'string' }, description: 'Optional list of tags.' },
          collectionIds: { type: 'array', items: { type: 'string' }, description: 'Optional list of collection UUIDs.' },
          projectId: { type: 'string', description: 'Optional associated project ID.' },
          projectName: { type: 'string', description: 'Optional associated project name.' }
        },
        required: ['filePath'],
        additionalProperties: false
      }
    },
    {
      name: 'save_deliverable_asset',
      title: 'Save Code or SVG Deliverable',
      description: 'Save an SVG, HTML, Markdown, or source code deliverable into the local UI asset library.',
      annotations: {
        title: 'Save Code or SVG Deliverable',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Asset display name.' },
          content: { type: 'string', description: 'Full text or source code content.' },
          kind: { type: 'string', enum: ['svg', 'html', 'markdown', 'code'], default: 'code', description: 'Deliverable format ("svg", "html", "markdown", or "code").' },
          language: { type: 'string', description: 'Optional syntax language identifier (e.g., tsx, css, swift).' },
          tags: { type: 'array', items: { type: 'string' }, description: 'Optional list of tags.' },
          collectionIds: { type: 'array', items: { type: 'string' }, description: 'Optional list of collection UUIDs.' },
          projectId: { type: 'string', description: 'Optional associated project ID.' },
          projectName: { type: 'string', description: 'Optional associated project name.' }
        },
        required: ['name', 'content'],
        additionalProperties: false
      }
    },
    {
      name: 'update_asset',
      title: 'Update Asset Metadata',
      description: 'Update the name, tags, collections, or project association of an existing asset.',
      annotations: {
        title: 'Update Asset Metadata',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Asset UUID.' },
          name: { type: 'string', description: 'Optional updated asset name.' },
          tags: { type: 'array', items: { type: 'string' }, description: 'Optional replacement list of tags.' },
          collectionIds: { type: 'array', items: { type: 'string' }, description: 'Optional replacement list of collection UUIDs.' },
          projectId: { type: 'string', description: 'Optional updated project ID.' },
          projectName: { type: 'string', description: 'Optional updated project name.' }
        },
        required: ['id'],
        additionalProperties: false
      }
    },
    {
      name: 'create_collection',
      title: 'Create Asset Collection',
      description: 'Create a new collection in the UI asset library (case-insensitive deduplicated).',
      annotations: {
        title: 'Create Asset Collection',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Collection name (max 120 chars; no path separators or control characters).' }
        },
        required: ['name'],
        additionalProperties: false
      }
    },
    {
      name: 'remove_asset',
      title: 'Move Asset to Trash',
      description: 'Safely move an image or deliverable to the asset library trash directory (preserves original files; if deduplicated across multiple project bookmarks, only removes the specified bookmark).',
      annotations: {
        title: 'Move Asset to Trash',
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Asset UUID to move to trash.' }
        },
        required: ['id'],
        additionalProperties: false
      }
    },
    {
      name: 'copy_asset_to_path',
      title: 'Copy Asset to Workspace Path',
      description: 'Copy a stored image or deliverable by UUID or fuzzy name directly to a destination file path in the active project (creates parent directories automatically).',
      annotations: {
        title: 'Copy Asset to Workspace Path',
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      },
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Asset UUID (provide either id or name).' },
          name: { type: 'string', description: 'Exact or fuzzy asset name (provide either id or name).' },
          destPath: { type: 'string', description: 'Absolute destination file path (e.g., /path/to/project/public/logo.png).' }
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
          },
          instructions:
            'Local-first UI Asset Library MCP server for managing design images and code deliverables (SVG, HTML, Markdown, snippets). Start with search_assets or list_collections to find assets, call get_asset to inspect images directly via native MCP image blocks, and use copy_asset_to_path to place assets into a workspace.'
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
