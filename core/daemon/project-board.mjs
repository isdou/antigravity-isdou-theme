/**
 * core/daemon/project-board.mjs — 主题侧项目看板守护桥接引擎
 *
 * - 自动解析仓库内 plugins/project-board 或已安装插件 ~/.gemini/config/plugins/project-board
 * - 与独立 MCP App 共享同一本地数据目录 (~/.gemini/antigravity-project-board)
 * - 为主题内嵌 iframe 提供自包含单文件 HTML (getAppHtml) 与全套工具路由 (callTool)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

function resolveProjectBoardPluginRoot() {
  const candidates = [
    path.join(REPO_ROOT, 'plugins', 'project-board'),
    path.join(os.homedir(), '.gemini', 'config', 'plugins', 'project-board')
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'src', 'engine.mjs'))) {
      return dir;
    }
  }
  return candidates[0];
}

const PLUGIN_ROOT = resolveProjectBoardPluginRoot();
const ENGINE_MOD_URL = pathToFileURL(path.join(PLUGIN_ROOT, 'src', 'engine.mjs')).href;
const DEFAULT_APP_HTML_PATH = path.join(PLUGIN_ROOT, 'dist', 'project-board-app.html');

const { createProjectBoardEngine } = await import(ENGINE_MOD_URL);

export function createThemeProjectBoardEngine({ dataDir, appHtmlPath = DEFAULT_APP_HTML_PATH } = {}) {
  const engine = createProjectBoardEngine(dataDir ? { dataDir } : {});

  function readAppHtml() {
    try {
      if (fs.existsSync(appHtmlPath)) {
        return fs.readFileSync(appHtmlPath, 'utf8');
      }
    } catch {}
    return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>项目看板</title></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;padding:32px;color:#555">
<h3>项目看板界面尚未构建</h3><p>请运行 <code>npm --prefix plugins/project-board/ui run build</code>。</p></body></html>`;
  }

  async function handleRequest(req = {}) {
    const action = String(req?.action || '').trim();
    if (action === 'getAppHtml') {
      return { ok: true, html: readAppHtml() };
    }
    if (action === 'summary') {
      const snap = await engine.getBoardSnapshot({ skipProbe: true });
      return {
        ok: true,
        visibleCount: snap.stats.visibleCount,
        totalDiscovered: snap.stats.totalDiscovered,
        activeCount: snap.stats.activeCount
      };
    }
    if (action === 'syncIcons') {
      return engine.saveProjectIcons(req?.icons || {});
    }
    if (action === 'callTool') {
      const tool = String(req?.tool || '').trim();
      const args = req?.args && typeof req.args === 'object' ? req.args : {};
      const data = await engine.executeTool(tool, args);
      return { ok: true, data };
    }
    throw new Error(`不支持的看板请求动作: ${action || '(empty)'}`);
  }

  return {
    engine,
    handleRequest
  };
}
