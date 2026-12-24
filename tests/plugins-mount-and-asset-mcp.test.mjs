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
import { randomUUID } from 'node:crypto';
import { createAssetStore } from '../core/daemon/asset-library.mjs';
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
  assert.ok(!ids.includes('article-studio'), 'article-studio is distributed via REMOTE_PLUGINS single source of truth');
});

test('generic plugin mount, user-managed protection, module toggle and clean unmount', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-plugin-mount-'));
  try {
    const stagedTarget = path.join(tmp, 'theme-target');
    const pluginsDir = path.join(tmp, 'gemini-plugins');

    // 1. 打包复制到 theme targetDir/plugins
    const copied = copyBundledPlugins(REPO_ROOT, stagedTarget);
    assert.deepEqual(copied, ['asset-library', 'model-subagents', 'project-board', 'worktree-cleaner']);
    assert.ok(fs.existsSync(path.join(stagedTarget, 'plugins', 'project-board', 'scripts', 'project-board-mcp.sh')));
    assert.ok(fs.existsSync(path.join(stagedTarget, 'plugins', 'worktree-cleaner', 'scripts', 'WorktreeCleanerMCP')));
    assert.ok(fs.existsSync(path.join(stagedTarget, 'plugins', 'asset-library', 'src', 'server.mjs')));
    assert.ok(fs.existsSync(path.join(stagedTarget, 'plugins', 'model-subagents', 'src', 'server.mjs')));

    // 2. 预先放置一个用户自装的同名 worktree-cleaner（无托管标记）
    const userWtcDir = path.join(pluginsDir, 'worktree-cleaner');
    fs.mkdirSync(userWtcDir, { recursive: true });
    fs.writeFileSync(path.join(userWtcDir, 'custom-user-file.txt'), 'keep-me', 'utf8');

    // 3. 在 darwin 平台挂载，应挂载 asset-library 和 project-board，跳过用户自装的 worktree-cleaner
    const res1 = mountPluginsToAntigravity({
      sourceBaseDir: stagedTarget,
      modulesConfig: { projectBoard: true, worktreeCleaner: true, assetLibrary: true, modelSubagents: true },
      themeVersion: '0.6.13',
      pluginsDir,
      platform: 'darwin'
    });
    assert.deepEqual(res1.mounted.sort(), ['asset-library', 'model-subagents', 'project-board']);
    assert.ok(res1.skipped.some((s) => s.id === 'worktree-cleaner' && s.reason === 'skipped_user_managed'));
    assert.ok(fs.existsSync(path.join(userWtcDir, 'custom-user-file.txt')), 'must not overwrite user-managed plugin');
    assert.ok(fs.existsSync(path.join(pluginsDir, 'asset-library', MANAGED_MARKER_FILE)));

    // 4. 在 win32 平台挂载时，worktree-cleaner 应按平台跳过
    const resWin = mountPluginsToAntigravity({
      sourceBaseDir: stagedTarget,
      modulesConfig: { projectBoard: true, worktreeCleaner: true, assetLibrary: true, modelSubagents: true },
      themeVersion: '0.6.13',
      pluginsDir: path.join(tmp, 'win-plugins'),
      platform: 'win32'
    });
    assert.deepEqual(resWin.mounted.sort(), ['asset-library', 'model-subagents', 'project-board']);
    assert.ok(resWin.skipped.some((s) => s.id === 'worktree-cleaner' && s.reason === 'skipped_platform'));

    // 5. 关闭 assetLibrary 模块后重新挂载，应自动移除托管的 asset-library
    const resDisable = mountPluginsToAntigravity({
      sourceBaseDir: stagedTarget,
      modulesConfig: { projectBoard: true, worktreeCleaner: true, assetLibrary: false, modelSubagents: true },
      themeVersion: '0.6.13',
      pluginsDir,
      platform: 'darwin'
    });
    assert.deepEqual(resDisable.removed, ['asset-library']);
    assert.ok(!fs.existsSync(path.join(pluginsDir, 'asset-library')));

    // 6. 卸载清理：仅移除托管插件（model-subagents + project-board），保留用户自装的 worktree-cleaner
    const cleanup = unmountManagedPlugins({ pluginsDir });
    assert.deepEqual(cleanup.removed.sort(), ['model-subagents', 'project-board']);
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
    assert.ok(toolNames.includes('create_collection'));
    assert.ok(toolNames.includes('remove_asset'));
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

test('asset-library MCP store maintains daemon parity, deadlock recovery, scope checks, collections and soft delete', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-asset-mcp-parity-'));
  try {
    const dataDir = path.join(tmp, 'asset-library-data');
    const srcImg = path.join(tmp, 'sticker.png');
    fs.writeFileSync(srcImg, TINY_PNG);

    const handler = createAssetLibraryMcpHandler({ dataDir });
    const daemon = await createAssetStore({ directory: dataDir });

    // 1. Deadlock recovery when stale lock belongs to a dead local PID
    const lockDir = path.join(dataDir, '.store-lock');
    fs.mkdirSync(lockDir, { mode: 0o700 });
    fs.writeFileSync(
      path.join(lockDir, 'owner.json'),
      JSON.stringify({ version: 1, pid: 999999, token: randomUUID(), hostname: os.hostname() })
    );
    const colRes = await handler.callTool('create_collection', { name: '春节素材' });
    assert.ok(!colRes.isError, 'should auto-recover dead .store-lock');
    const colId = colRes.structuredContent.collection.id;

    // 2. Save in global scope, then re-save same bytes in project scope -> creates bookmark compatible with daemon validateIndex
    const globalSave = await handler.callTool('save_image_asset', {
      filePath: srcImg,
      name: '鞭炮.png',
      tags: ['春节'],
      collectionIds: [colId]
    });
    assert.ok(!globalSave.isError);
    assert.equal(globalSave.structuredContent.deduplicated, false);
    const globalId = globalSave.structuredContent.asset.id;

    const projSave = await handler.callTool('save_image_asset', {
      filePath: srcImg,
      name: '鞭炮-项目A.png',
      tags: ['小豆'],
      projectId: 'proj-a',
      projectName: 'Project A'
    });
    assert.ok(!projSave.isError);
    assert.equal(projSave.structuredContent.bookmarked, true);
    const projId = projSave.structuredContent.asset.id;

    // Same scope re-save merges tags
    const mergedSave = await handler.callTool('save_image_asset', {
      filePath: srcImg,
      name: '鞭炮-项目A.png',
      tags: ['红色'],
      projectId: 'proj-a',
      projectName: 'Project A'
    });
    assert.equal(mergedSave.structuredContent.deduplicated, true);
    assert.deepEqual(mergedSave.structuredContent.asset.tags.sort(), ['小豆', '红色'].sort());
    assert.equal((await daemon.list({ scope: 'all' })).total, 2);

    // 3. Reject conflicting projectId update so daemon index stays valid
    const conflictUpdate = await handler.callTool('update_asset', { id: projId, projectId: '' });
    assert.equal(conflictUpdate.isError, true);
    assert.equal((await daemon.list({ scope: 'all' })).total, 2);

    const okUpdate = await handler.callTool('update_asset', {
      id: projId,
      projectId: 'proj-b',
      projectName: 'Project B'
    });
    assert.ok(!okUpdate.isError);
    assert.equal((await daemon.list({ scope: 'project', projectId: 'proj-b' })).total, 1);

    // 4. Deliverable snippet + deduplication
    const svg = '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>';
    const d1 = await handler.callTool('save_deliverable_asset', {
      name: 'dot.svg',
      kind: 'svg',
      content: svg,
      tags: ['icon']
    });
    assert.ok(!d1.isError);
    assert.ok(d1.structuredContent.asset.snippet.includes('<svg'));
    const d2 = await handler.callTool('save_deliverable_asset', {
      name: 'dot-copy.svg',
      kind: 'svg',
      content: svg,
      tags: ['ui']
    });
    assert.equal(d2.structuredContent.deduplicated, true);
    assert.deepEqual(d2.structuredContent.asset.tags.sort(), ['icon', 'ui'].sort());

    // 5. Remove root bookmark -> promotes remaining bookmark; then remove last -> soft delete to trash/
    const rmRoot = await handler.callTool('remove_asset', { id: globalId });
    assert.ok(!rmRoot.isError);
    assert.equal(rmRoot.structuredContent.trashed, false);
    assert.equal((await daemon.readAsset(projId)).asset.projectId, 'proj-b');

    const rmLast = await handler.callTool('remove_asset', { id: projId });
    assert.ok(!rmLast.isError);
    assert.equal(rmLast.structuredContent.trashed, true);
    assert.ok(fs.existsSync(rmLast.structuredContent.trashPath));

    const rmDeliv = await handler.callTool('remove_asset', { id: d1.structuredContent.asset.id });
    assert.ok(!rmDeliv.isError);
    assert.equal(rmDeliv.structuredContent.trashed, true);
    assert.equal((await daemon.list({ scope: 'all' })).total, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('mountRemotePluginsToAntigravity fetches colab-studio and article-studio, respects opt-out/module/platform/user-managed and cleans up on uninstall', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-remote-plugin-'));
  try {
    const pluginsDir = path.join(tmp, 'plugins');

    // 1. win32 平台应跳过 macOS 专属的 colab-studio；跳过 article-studio 测试时隔离验证
    const winRes = mountRemotePluginsToAntigravity({
      pluginsDir,
      platform: 'win32',
      themeVersion: '1.0.0',
      skipIds: ['article-studio']
    });
    assert.deepEqual(winRes.mounted, []);
    assert.ok(winRes.skipped.some((s) => s.id === 'colab-studio' && s.reason === 'skipped_platform'));
    assert.ok(winRes.skipped.some((s) => s.id === 'article-studio' && s.reason === 'skipped_opt_out'));

    // 2. --no-colab-studio 与关闭 articleStudio 模块均应跳过
    const optOutRes = mountRemotePluginsToAntigravity({
      pluginsDir,
      platform: 'darwin',
      modulesConfig: { articleStudio: false },
      skipIds: ['colab-studio']
    });
    assert.ok(optOutRes.skipped.some((s) => s.id === 'colab-studio' && s.reason === 'skipped_opt_out'));
    assert.ok(optOutRes.skipped.some((s) => s.id === 'article-studio' && s.reason === 'skipped_disabled'));

    // 3. 用户独立安装的 colab-studio 与 article-studio（无托管标记）应受保护不覆盖
    const userDir = path.join(pluginsDir, 'colab-studio');
    const userAsDir = path.join(pluginsDir, 'article-studio');
    fs.mkdirSync(userDir, { recursive: true });
    fs.mkdirSync(userAsDir, { recursive: true });
    fs.writeFileSync(path.join(userDir, 'dev-marker.txt'), 'keep', 'utf8');
    fs.writeFileSync(path.join(userAsDir, 'standalone.txt'), 'keep', 'utf8');
    const protectRes = mountRemotePluginsToAntigravity({
      pluginsDir,
      platform: 'darwin'
    });
    assert.ok(protectRes.skipped.some((s) => s.id === 'colab-studio' && s.reason === 'skipped_user_managed'));
    assert.ok(protectRes.skipped.some((s) => s.id === 'article-studio' && s.reason === 'skipped_user_managed'));
    assert.ok(fs.existsSync(path.join(userDir, 'dev-marker.txt')));
    assert.ok(fs.existsSync(path.join(userAsDir, 'standalone.txt')));

    // 4. 离线失败不应阻断主安装流程（返回 failed_nonfatal）
    const cleanDir = path.join(tmp, 'clean-plugins');
    const offlineRes = mountRemotePluginsToAntigravity({
      pluginsDir: cleanDir,
      platform: 'darwin',
      spawnImpl: () => ({ status: 6, stderr: 'Could not resolve host' })
    });
    assert.equal(offlineRes.ok, true);
    assert.equal(offlineRes.failed.length, 2);
    assert.deepEqual(offlineRes.failed.map((f) => f.id).sort(), ['article-studio', 'colab-studio']);

    // 5. 模拟 npm 拉取不可用时自动回退到 GitHub Release ZIP，并写入托管标记
    const mockFallbackSpawn = (cmd, args) => {
      if (cmd === 'curl') {
        const outIdx = args.indexOf('-o');
        if (outIdx === -1) return { status: 22, stdout: '', stderr: 'npm temporarily unavailable' };
        fs.writeFileSync(args[outIdx + 1], 'fake-zip', 'utf8');
        return { status: 0, stdout: '', stderr: '' };
      }
      if (cmd === 'unzip') {
        const zipArg = args[1] || '';
        const dest = args[args.indexOf('-d') + 1];
        const isArticle = zipArg.includes('article-studio');
        const pkgRoot = isArticle ? dest : path.join(dest, 'colab-studio');
        fs.mkdirSync(path.join(pkgRoot, 'dist'), { recursive: true });
        fs.mkdirSync(path.join(pkgRoot, 'scripts'), { recursive: true });
        fs.writeFileSync(
          path.join(pkgRoot, 'plugin.json'),
          JSON.stringify({ name: isArticle ? 'article-studio' : 'colab-studio', version: isArticle ? '2.1.0' : '0.3.0' }),
          'utf8'
        );
        fs.writeFileSync(path.join(pkgRoot, 'dist', isArticle ? 'app.html' : 'server.mjs'), '// bundle', 'utf8');
        fs.writeFileSync(path.join(pkgRoot, 'scripts', isArticle ? 'article-studio-mcp.sh' : 'run-mcp.sh'), '#!/usr/bin/env bash\n', 'utf8');
        return { status: 0, stdout: '', stderr: '' };
      }
      return { status: 0, stdout: '', stderr: '' };
    };

    assert.equal(REMOTE_PLUGINS[0].npmPackage, 'colab-studio');
    assert.equal(
      REMOTE_PLUGINS[0].downloadUrl,
      'https://github.com/isdou/colab-studio/releases/latest/download/colab-studio-mac.zip'
    );
    assert.equal(REMOTE_PLUGINS[1].npmPackage, 'article-studio');
    assert.equal(
      REMOTE_PLUGINS[1].downloadUrl,
      'https://github.com/isdou/article-studio/releases/latest/download/article-studio.zip'
    );
    const okRes = mountRemotePluginsToAntigravity({
      pluginsDir: cleanDir,
      platform: 'darwin',
      themeVersion: '1.0.0',
      spawnImpl: mockFallbackSpawn
    });
    assert.deepEqual(okRes.mounted.sort(), ['article-studio', 'colab-studio']);
    assert.ok(fs.existsSync(path.join(cleanDir, 'colab-studio', 'dist', 'server.mjs')));
    assert.ok(fs.existsSync(path.join(cleanDir, 'article-studio', 'dist', 'app.html')));
    assert.ok(fs.existsSync(path.join(cleanDir, 'colab-studio', MANAGED_MARKER_FILE)));
    assert.ok(fs.existsSync(path.join(cleanDir, 'article-studio', MANAGED_MARKER_FILE)));

    // 6. 模拟 npm 优先路径命中（tarball 解压挂载）
    const npmDir = path.join(tmp, 'npm-plugins');
    const mockNpmSpawn = (cmd, args) => {
      if (cmd === 'curl') {
        const outIdx = args.indexOf('-o');
        if (outIdx === -1) {
          const url = args[args.length - 1] || '';
          const isArticle = url.includes('/article-studio/');
          const pkg = isArticle ? 'article-studio' : 'colab-studio';
          const ver = isArticle ? '2.1.0' : '0.3.0';
          return {
            status: 0,
            stdout: JSON.stringify({
              version: ver,
              dist: { tarball: `https://registry.npmjs.org/${pkg}/-/${pkg}-${ver}.tgz` }
            }),
            stderr: ''
          };
        }
        fs.writeFileSync(args[outIdx + 1], 'fake-tgz', 'utf8');
        return { status: 0, stdout: '', stderr: '' };
      }
      if (cmd === 'tar') {
        const tgzArg = args[1] || '';
        const isArticle = tgzArg.includes('article-studio');
        const dest = args[args.indexOf('-C') + 1];
        const pkgRoot = path.join(dest, 'package');
        fs.mkdirSync(path.join(pkgRoot, 'dist'), { recursive: true });
        fs.mkdirSync(path.join(pkgRoot, 'scripts'), { recursive: true });
        fs.writeFileSync(
          path.join(pkgRoot, 'plugin.json'),
          JSON.stringify({ name: isArticle ? 'article-studio' : 'colab-studio', version: isArticle ? '2.1.0' : '0.3.0' }),
          'utf8'
        );
        fs.writeFileSync(path.join(pkgRoot, 'dist', isArticle ? 'app.html' : 'server.mjs'), '// npm bundle', 'utf8');
        fs.writeFileSync(path.join(pkgRoot, 'scripts', isArticle ? 'article-studio-mcp.sh' : 'run-mcp.sh'), '#!/usr/bin/env bash\n', 'utf8');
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
    assert.deepEqual(npmRes.mounted.sort(), ['article-studio', 'colab-studio']);
    const npmMarker = JSON.parse(fs.readFileSync(path.join(npmDir, 'article-studio', MANAGED_MARKER_FILE), 'utf8'));
    assert.ok(npmMarker.source.startsWith('npm:'));

    const cleanup = unmountManagedPlugins({ pluginsDir: cleanDir });
    assert.deepEqual(cleanup.removed.sort(), ['article-studio', 'colab-studio']);
    assert.ok(!fs.existsSync(path.join(cleanDir, 'colab-studio')));
    assert.ok(!fs.existsSync(path.join(cleanDir, 'article-studio')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
