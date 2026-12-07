import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MANAGED_MARKER_FILE,
  REMOTE_PLUGINS,
  discoverBundledPlugins,
  copyBundledPlugins,
  mountPluginsToAntigravity,
  mountRemotePluginsToAntigravity,
  unmountManagedPlugins
} from '../core/installer/plugins.mjs';
import { createAssetLibraryMcpHandler } from '../plugins/asset-library/src/server.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

// 合法 1x1 PNG 像素字节
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

test('discoverBundledPlugins discovers project-board, worktree-cleaner and asset-library', () => {
  const plugins = discoverBundledPlugins(REPO_ROOT);
  const ids = plugins.map((p) => p.id);
  assert.ok(ids.includes('project-board'), 'should include project-board');
  assert.ok(ids.includes('worktree-cleaner'), 'should include worktree-cleaner');
  assert.ok(ids.includes('asset-library'), 'should include asset-library');
  assert.ok(ids.includes('article-studio'), 'should include article-studio');
});

test('generic plugin mount, user-managed protection, module toggle and clean unmount', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-plugin-mount-'));
  try {
    const stagedTarget = path.join(tmp, 'theme-target');
    const pluginsDir = path.join(tmp, 'gemini-plugins');

    // 1. 打包复制到 theme targetDir/plugins
    const copied = copyBundledPlugins(REPO_ROOT, stagedTarget);
    assert.deepEqual(copied, ['article-studio', 'asset-library', 'project-board', 'worktree-cleaner']);
    assert.ok(fs.existsSync(path.join(stagedTarget, 'plugins', 'article-studio', 'scripts', 'article-studio-mcp.sh')));
    assert.ok(fs.existsSync(path.join(stagedTarget, 'plugins', 'project-board', 'scripts', 'project-board-mcp.sh')));
    assert.ok(fs.existsSync(path.join(stagedTarget, 'plugins', 'worktree-cleaner', 'scripts', 'WorktreeCleanerMCP')));
    assert.ok(fs.existsSync(path.join(stagedTarget, 'plugins', 'asset-library', 'src', 'server.mjs')));

    // 2. 预先放置一个用户自装的同名 worktree-cleaner（无托管标记）
    const userWtcDir = path.join(pluginsDir, 'worktree-cleaner');
    fs.mkdirSync(userWtcDir, { recursive: true });
    fs.writeFileSync(path.join(userWtcDir, 'custom-user-file.txt'), 'keep-me', 'utf8');

    // 3. 在 darwin 平台挂载，应挂载 asset-library 和 project-board，跳过用户自装的 worktree-cleaner
    const res1 = mountPluginsToAntigravity({
      sourceBaseDir: stagedTarget,
      modulesConfig: { projectBoard: true, worktreeCleaner: true, assetLibrary: true },
      themeVersion: '0.6.13',
      pluginsDir,
      platform: 'darwin'
    });
    assert.deepEqual(res1.mounted.sort(), ['article-studio', 'asset-library', 'project-board']);
    assert.ok(res1.skipped.some((s) => s.id === 'worktree-cleaner' && s.reason === 'skipped_user_managed'));
    assert.ok(fs.existsSync(path.join(userWtcDir, 'custom-user-file.txt')), 'must not overwrite user-managed plugin');
    assert.ok(fs.existsSync(path.join(pluginsDir, 'asset-library', MANAGED_MARKER_FILE)));

    // 4. 在 win32 平台挂载时，worktree-cleaner 应按平台跳过
    const resWin = mountPluginsToAntigravity({
      sourceBaseDir: stagedTarget,
      modulesConfig: { projectBoard: true, worktreeCleaner: true, assetLibrary: true },
      themeVersion: '0.6.13',
      pluginsDir: path.join(tmp, 'win-plugins'),
      platform: 'win32'
    });
    assert.deepEqual(resWin.mounted.sort(), ['article-studio', 'asset-library', 'project-board']);
    assert.ok(resWin.skipped.some((s) => s.id === 'worktree-cleaner' && s.reason === 'skipped_platform'));

    // 5. 关闭 assetLibrary 模块后重新挂载，应自动移除托管的 asset-library
    const resDisable = mountPluginsToAntigravity({
      sourceBaseDir: stagedTarget,
      modulesConfig: { projectBoard: true, worktreeCleaner: true, assetLibrary: false },
      themeVersion: '0.6.13',
      pluginsDir,
      platform: 'darwin'
    });
    assert.deepEqual(resDisable.removed, ['asset-library']);
    assert.ok(!fs.existsSync(path.join(pluginsDir, 'asset-library')));

    // 6. 卸载清理：仅移除托管插件（project-board），保留用户自装的 worktree-cleaner
    const cleanup = unmountManagedPlugins({ pluginsDir });
    assert.deepEqual(cleanup.removed.sort(), ['article-studio', 'project-board']);
    assert.ok(!fs.existsSync(path.join(pluginsDir, 'project-board')));
    assert.ok(fs.existsSync(path.join(userWtcDir, 'custom-user-file.txt')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('asset-library MCP server supports save, fuzzy image lookup with image block, copy and resources', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-asset-mcp-'));
  try {
    const dataDir = path.join(tmp, 'asset-library-data');
    const srcImg = path.join(tmp, 'hero-logo.png');
    fs.writeFileSync(srcImg, TINY_PNG);

    const handler = createAssetLibraryMcpHandler({ dataDir });

    // initialize & tools/list
    const initRes = await handler.handleJsonRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    assert.equal(initRes.result.serverInfo.name, 'asset-library');

    const toolsRes = await handler.handleJsonRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const toolNames = toolsRes.result.tools.map((t) => t.name);
    assert.ok(toolNames.includes('search_assets'));
    assert.ok(toolNames.includes('get_asset'));
    assert.ok(toolNames.includes('copy_asset_to_path'));

    // save_image_asset
    const saveImg = await handler.callTool('save_image_asset', {
      filePath: srcImg,
      name: '首页品牌Logo.png',
      tags: ['logo', 'brand'],
      projectName: 'isdou-site'
    });
    assert.ok(!saveImg.isError);
    const savedId = saveImg.structuredContent.asset.id;
    assert.ok(savedId);

    // save_deliverable_asset
    const saveSvg = await handler.callTool('save_deliverable_asset', {
      name: 'badge.svg',
      kind: 'svg',
      content: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"></svg>',
      tags: ['icon']
    });
    assert.ok(!saveSvg.isError);

    // get_asset by fuzzy name -> returns MCP image content block + filePath
    const got = await handler.callTool('get_asset', { name: '品牌Logo' });
    assert.ok(!got.isError);
    assert.equal(got.structuredContent.asset.id, savedId);
    const imageBlock = got.content.find((c) => c.type === 'image');
    assert.ok(imageBlock, 'must return MCP image content block so Agent can directly inspect the image');
    assert.equal(imageBlock.mimeType, 'image/png');
    assert.equal(imageBlock.data, TINY_PNG.toString('base64'));

    // copy_asset_to_path
    const copiedDest = path.join(tmp, 'project', 'public', 'logo.png');
    const copied = await handler.callTool('copy_asset_to_path', {
      name: '品牌Logo',
      destPath: copiedDest
    });
    assert.ok(!copied.isError);
    assert.ok(fs.existsSync(copiedDest));
    assert.deepEqual(fs.readFileSync(copiedDest), TINY_PNG);

    // resources/list & resources/read
    const resList = await handler.handleJsonRpc({ jsonrpc: '2.0', id: 3, method: 'resources/list' });
    assert.equal(resList.result.resources.length, 2);

    const resRead = await handler.handleJsonRpc({
      jsonrpc: '2.0',
      id: 4,
      method: 'resources/read',
      params: { uri: `asset://${savedId}` }
    });
    assert.equal(resRead.result.contents[0].mimeType, 'image/png');
    assert.equal(resRead.result.contents[0].blob, TINY_PNG.toString('base64'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('mountRemotePluginsToAntigravity fetches colab-studio on darwin, respects opt-out/platform/user-managed and cleans up on uninstall', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-remote-plugin-'));
  try {
    const pluginsDir = path.join(tmp, 'plugins');

    // 1. win32 平台应跳过 macOS 专属的 colab-studio
    const winRes = mountRemotePluginsToAntigravity({
      pluginsDir,
      platform: 'win32',
      themeVersion: '1.0.0'
    });
    assert.deepEqual(winRes.mounted, []);
    assert.ok(winRes.skipped.some((s) => s.id === 'colab-studio' && s.reason === 'skipped_platform'));

    // 2. --no-colab-studio 应跳过
    const optOutRes = mountRemotePluginsToAntigravity({
      pluginsDir,
      platform: 'darwin',
      skipIds: ['colab-studio']
    });
    assert.ok(optOutRes.skipped.some((s) => s.id === 'colab-studio' && s.reason === 'skipped_opt_out'));

    // 3. 用户独立安装的 colab-studio（无托管标记）应受保护不覆盖
    const userDir = path.join(pluginsDir, 'colab-studio');
    fs.mkdirSync(userDir, { recursive: true });
    fs.writeFileSync(path.join(userDir, 'dev-marker.txt'), 'keep', 'utf8');
    const protectRes = mountRemotePluginsToAntigravity({
      pluginsDir,
      platform: 'darwin'
    });
    assert.ok(protectRes.skipped.some((s) => s.id === 'colab-studio' && s.reason === 'skipped_user_managed'));
    assert.ok(fs.existsSync(path.join(userDir, 'dev-marker.txt')));

    // 4. 离线失败不应阻断主安装流程（返回 failed_nonfatal）
    const cleanDir = path.join(tmp, 'clean-plugins');
    const offlineRes = mountRemotePluginsToAntigravity({
      pluginsDir: cleanDir,
      platform: 'darwin',
      spawnImpl: () => ({ status: 6, stderr: 'Could not resolve host' })
    });
    assert.equal(offlineRes.ok, true);
    assert.equal(offlineRes.failed.length, 1);
    assert.equal(offlineRes.failed[0].id, 'colab-studio');

    // 5. 模拟 npm 拉取不可用时自动回退到 GitHub Release ZIP，并写入托管标记
    const mockFallbackSpawn = (cmd, args) => {
      if (cmd === 'curl') {
        const outIdx = args.indexOf('-o');
        if (outIdx === -1) return { status: 22, stdout: '', stderr: 'npm temporarily unavailable' };
        fs.writeFileSync(args[outIdx + 1], 'fake-zip', 'utf8');
        return { status: 0, stdout: '', stderr: '' };
      }
      if (cmd === 'unzip') {
        const dest = args[args.indexOf('-d') + 1];
        const pkgRoot = path.join(dest, 'colab-studio');
        fs.mkdirSync(path.join(pkgRoot, 'dist'), { recursive: true });
        fs.mkdirSync(path.join(pkgRoot, 'scripts'), { recursive: true });
        fs.writeFileSync(
          path.join(pkgRoot, 'plugin.json'),
          JSON.stringify({ name: 'colab-studio', version: '0.3.0' }),
          'utf8'
        );
        fs.writeFileSync(path.join(pkgRoot, 'dist', 'server.mjs'), '// bundle', 'utf8');
        fs.writeFileSync(path.join(pkgRoot, 'scripts', 'run-mcp.sh'), '#!/usr/bin/env bash\n', 'utf8');
        return { status: 0, stdout: '', stderr: '' };
      }
      return { status: 0, stdout: '', stderr: '' };
    };

    assert.equal(REMOTE_PLUGINS[0].npmPackage, 'colab-studio');
    assert.equal(
      REMOTE_PLUGINS[0].downloadUrl,
      'https://github.com/isdou/colab-studio/releases/latest/download/colab-studio-mac.zip'
    );
    const okRes = mountRemotePluginsToAntigravity({
      pluginsDir: cleanDir,
      platform: 'darwin',
      themeVersion: '1.0.0',
      spawnImpl: mockFallbackSpawn
    });
    assert.deepEqual(okRes.mounted, ['colab-studio']);
    assert.ok(fs.existsSync(path.join(cleanDir, 'colab-studio', 'dist', 'server.mjs')));
    assert.ok(fs.existsSync(path.join(cleanDir, 'colab-studio', MANAGED_MARKER_FILE)));

    // 6. 模拟 npm 优先路径命中（tarball 解压挂载）
    const npmDir = path.join(tmp, 'npm-plugins');
    const mockNpmSpawn = (cmd, args) => {
      if (cmd === 'curl') {
        const outIdx = args.indexOf('-o');
        if (outIdx === -1) {
          return {
            status: 0,
            stdout: JSON.stringify({
              version: '0.3.0',
              dist: { tarball: 'https://registry.npmjs.org/colab-studio/-/colab-studio-0.3.0.tgz' }
            }),
            stderr: ''
          };
        }
        fs.writeFileSync(args[outIdx + 1], 'fake-tgz', 'utf8');
        return { status: 0, stdout: '', stderr: '' };
      }
      if (cmd === 'tar') {
        const dest = args[args.indexOf('-C') + 1];
        const pkgRoot = path.join(dest, 'package');
        fs.mkdirSync(path.join(pkgRoot, 'dist'), { recursive: true });
        fs.mkdirSync(path.join(pkgRoot, 'scripts'), { recursive: true });
        fs.writeFileSync(
          path.join(pkgRoot, 'plugin.json'),
          JSON.stringify({ name: 'colab-studio', version: '0.3.0' }),
          'utf8'
        );
        fs.writeFileSync(path.join(pkgRoot, 'dist', 'server.mjs'), '// npm bundle', 'utf8');
        fs.writeFileSync(path.join(pkgRoot, 'scripts', 'run-mcp.sh'), '#!/usr/bin/env bash\n', 'utf8');
        return { status: 0, stdout: '', stderr: '' };
      }
      return { status: 0, stdout: '', stderr: '' };
    };
    const npmRes = mountRemotePluginsToAntigravity({
      pluginsDir: npmDir,
      platform: 'darwin',
      themeVersion: '1.0.0',
      spawnImpl: mockNpmSpawn
    });
    assert.deepEqual(npmRes.mounted, ['colab-studio']);
    const npmMarker = JSON.parse(fs.readFileSync(path.join(npmDir, 'colab-studio', MANAGED_MARKER_FILE), 'utf8'));
    assert.ok(npmMarker.source.startsWith('npm:'));

    const cleanup = unmountManagedPlugins({ pluginsDir: cleanDir });
    assert.deepEqual(cleanup.removed, ['colab-studio']);
    assert.ok(!fs.existsSync(path.join(cleanDir, 'colab-studio')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
