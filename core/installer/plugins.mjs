/**
 * core/installer/plugins.mjs — 通用 Antigravity 插件打包、自动挂载与卸载引擎
 *
 * - 自动发现仓库 plugins/<id>/ 下所有包含 plugin.json 的标准 Antigravity 插件
 * - 统一复制运行产物（自动过滤 node_modules / tests / ui 源码 / .DS_Store）并保留可执行权限
 * - 安装/更新主题时自动挂载至 ~/.gemini/config/plugins/<id>/，并写入托管标记文件
 * - 尊重用户独立安装的同名插件（无托管标记默认跳过，不静默覆盖）
 * - 卸载主题时仅清理带托管标记的插件目录，绝不触碰用户其他插件或手改 config.json
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const MANAGED_MARKER_FILE = '.isdou-theme-managed.json';
export const MANAGED_BY_ID = 'antigravity-isdou-theme';

/**
 * 插件目录中需要随包分发与挂载的运行时条目白名单
 * （自动排除 ui/ 源码、tests/、node_modules/、构建中间文件等）
 */
export const PLUGIN_RUNTIME_ENTRIES = Object.freeze([
  'plugin.json',
  'mcp_config.json',
  'hooks.json',
  'README.md',
  'SPEC.md',
  'assets',
  'bin',
  'dist',
  'scripts',
  'skills',
  'agents',
  'rules',
  'src'
]);

/**
 * 内置插件与主题 modules 开关、平台兼容性的映射关系
 * 未在此登记的新插件默认跟随安装且跨平台可用
 */
export const PLUGIN_POLICIES = Object.freeze({
  'project-board': {
    moduleKey: 'projectBoard',
    platforms: null
  },
  'worktree-cleaner': {
    moduleKey: 'worktreeCleaner',
    // WorktreeCleanerMCP 当前为 macOS arm64 原生二进制
    platforms: ['darwin']
  },
  'asset-library': {
    moduleKey: 'assetLibrary',
    platforms: null
  }
});

const IGNORED_NAMES = new Set(['.DS_Store', 'node_modules', '.git']);

function copyTreeFiltered(src, dest, fsImpl = fs) {
  fsImpl.mkdirSync(dest, { recursive: true });
  for (const entry of fsImpl.readdirSync(src, { withFileTypes: true })) {
    if (IGNORED_NAMES.has(entry.name)) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyTreeFiltered(s, d, fsImpl);
    } else if (entry.isFile()) {
      fsImpl.copyFileSync(s, d);
      try {
        const mode = fsImpl.statSync(s).mode;
        if (typeof fsImpl.chmodSync === 'function') {
          fsImpl.chmodSync(d, mode & 0o777);
        }
      } catch {}
    }
  }
}

export function copyPluginRuntime(srcPluginDir, destPluginDir, fsImpl = fs) {
  fsImpl.rmSync(destPluginDir, { recursive: true, force: true });
  fsImpl.mkdirSync(destPluginDir, { recursive: true });
  for (const entry of PLUGIN_RUNTIME_ENTRIES) {
    const s = path.join(srcPluginDir, entry);
    if (!fsImpl.existsSync(s)) continue;
    const d = path.join(destPluginDir, entry);
    const st = fsImpl.statSync(s);
    if (st.isDirectory()) {
      copyTreeFiltered(s, d, fsImpl);
    } else if (st.isFile()) {
      fsImpl.mkdirSync(path.dirname(d), { recursive: true });
      fsImpl.copyFileSync(s, d);
      try {
        if (typeof fsImpl.chmodSync === 'function') {
          fsImpl.chmodSync(d, st.mode & 0o777);
        }
      } catch {}
    }
  }
}

/**
 * 发现 <baseDir>/plugins/ 下所有合法的 Antigravity 插件
 */
export function discoverBundledPlugins(baseDir, fsImpl = fs) {
  const pluginsRoot = path.join(baseDir, 'plugins');
  if (!fsImpl.existsSync(pluginsRoot)) return [];

  const found = [];
  for (const entry of fsImpl.readdirSync(pluginsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const pluginDir = path.join(pluginsRoot, entry.name);
    const manifestPath = path.join(pluginDir, 'plugin.json');
    if (!fsImpl.existsSync(manifestPath)) continue;

    let meta = {};
    try {
      meta = JSON.parse(fsImpl.readFileSync(manifestPath, 'utf8'));
    } catch {}

    const policy = PLUGIN_POLICIES[entry.name] || { moduleKey: null, platforms: null };
    found.push({
      id: entry.name,
      name: typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim() : entry.name,
      displayName: typeof meta.displayName === 'string' ? meta.displayName.trim() : entry.name,
      version: typeof meta.version === 'string' ? meta.version.trim() : '1.0.0',
      srcDir: pluginDir,
      moduleKey: policy.moduleKey,
      platforms: policy.platforms
    });
  }

  return found.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * 将源目录中所有内置插件的运行时产物复制到目标目录的 plugins/ 下
 * 用于 install.mjs、buildDistZip 和 WSL stage
 */
export function copyBundledPlugins(sourceBaseDir, destBaseDir, { fsImpl = fs } = {}) {
  const plugins = discoverBundledPlugins(sourceBaseDir, fsImpl);
  const copied = [];
  for (const plugin of plugins) {
    const destPluginDir = path.join(destBaseDir, 'plugins', plugin.id);
    copyPluginRuntime(plugin.srcDir, destPluginDir, fsImpl);
    copied.push(plugin.id);
  }
  return copied;
}

export function resolveAntigravityPluginsDir({ homeDir = os.homedir(), env = process.env } = {}) {
  const override = String(env?.ANTIGRAVITY_PLUGINS_DIR || '').trim();
  if (override) return path.resolve(override);
  return path.join(homeDir, '.gemini', 'config', 'plugins');
}

function readManagedMarker(pluginDir, fsImpl = fs) {
  const markerPath = path.join(pluginDir, MANAGED_MARKER_FILE);
  if (!fsImpl.existsSync(markerPath)) return null;
  try {
    const parsed = JSON.parse(fsImpl.readFileSync(markerPath, 'utf8'));
    if (parsed && parsed.managedBy === MANAGED_BY_ID) return parsed;
  } catch {}
  return null;
}

/**
 * 将已启用的内置插件自动挂载到 Antigravity 原生插件目录 (~/.gemini/config/plugins/<id>)
 */
export function mountPluginsToAntigravity({
  sourceBaseDir,
  modulesConfig = {},
  themeVersion = '0.0.0',
  pluginsDir = resolveAntigravityPluginsDir(),
  platform = process.platform,
  force = false,
  disabled = false,
  fsImpl = fs
} = {}) {
  const plugins = discoverBundledPlugins(sourceBaseDir, fsImpl);
  const results = [];

  if (disabled) {
    return {
      ok: true,
      pluginsDir,
      disabled: true,
      mounted: [],
      skipped: plugins.map((p) => ({ id: p.id, reason: 'disabled_by_flag' })),
      removed: [],
      results
    };
  }

  fsImpl.mkdirSync(pluginsDir, { recursive: true });

  for (const plugin of plugins) {
    const destDir = path.join(pluginsDir, plugin.id);
    const exists = fsImpl.existsSync(destDir);
    const marker = exists ? readManagedMarker(destDir, fsImpl) : null;

    // 1. 平台兼容性检查
    if (Array.isArray(plugin.platforms) && !plugin.platforms.includes(platform)) {
      results.push({ id: plugin.id, status: 'skipped_platform', platform, supported: plugin.platforms });
      continue;
    }

    // 2. 按模块开关决定是否挂载
    const moduleEnabled = !plugin.moduleKey || modulesConfig[plugin.moduleKey] !== false;
    if (!moduleEnabled) {
      if (exists && marker) {
        fsImpl.rmSync(destDir, { recursive: true, force: true });
        results.push({ id: plugin.id, status: 'removed_disabled' });
      } else {
        results.push({ id: plugin.id, status: 'skipped_disabled' });
      }
      continue;
    }

    // 3. 保护用户独立安装的同名插件
    if (exists && !marker && !force) {
      results.push({
        id: plugin.id,
        status: 'skipped_user_managed',
        path: destDir
      });
      continue;
    }

    // 4. 复制运行产物并写入托管标记
    copyPluginRuntime(plugin.srcDir, destDir, fsImpl);
    const markerData = {
      managedBy: MANAGED_BY_ID,
      pluginId: plugin.id,
      pluginName: plugin.name,
      pluginVersion: plugin.version,
      themeVersion,
      mountedAt: new Date().toISOString()
    };
    fsImpl.writeFileSync(
      path.join(destDir, MANAGED_MARKER_FILE),
      JSON.stringify(markerData, null, 2) + '\n',
      'utf8'
    );
    results.push({
      id: plugin.id,
      name: plugin.name,
      version: plugin.version,
      status: marker ? 'updated' : exists ? 'overwritten_forced' : 'mounted',
      path: destDir
    });
  }

  return {
    ok: true,
    pluginsDir,
    disabled: false,
    mounted: results.filter((r) => ['mounted', 'updated', 'overwritten_forced'].includes(r.status)).map((r) => r.id),
    skipped: results.filter((r) => r.status.startsWith('skipped_')).map((r) => ({ id: r.id, reason: r.status })),
    removed: results.filter((r) => r.status === 'removed_disabled').map((r) => r.id),
    results
  };
}

/**
 * 卸载主题时仅清理带有本主题托管标记的插件目录
 */
export function unmountManagedPlugins({
  pluginsDir = resolveAntigravityPluginsDir(),
  fsImpl = fs
} = {}) {
  const removed = [];
  if (!fsImpl.existsSync(pluginsDir)) {
    return { ok: true, pluginsDir, removed };
  }
  for (const entry of fsImpl.readdirSync(pluginsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(pluginsDir, entry.name);
    if (readManagedMarker(dir, fsImpl)) {
      fsImpl.rmSync(dir, { recursive: true, force: true });
      removed.push(entry.name);
    }
  }
  return { ok: true, pluginsDir, removed };
}
