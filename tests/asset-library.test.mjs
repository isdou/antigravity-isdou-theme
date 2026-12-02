import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import {
  createAssetLibraryEngine,
  createAssetStore,
  inspectImageBytes,
  resolveAssetLibraryDirectory
} from '../core/daemon/asset-library.mjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

// Minimal valid 1x1 transparent PNG buffer (68 bytes with IHDR width=1 height=1)
function makeSamplePng(extraChunk = '') {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(24, 0);
  ihdrData.writeUInt32BE(16, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 6; // RGBA
  const ihdrLen = Buffer.alloc(4);
  ihdrLen.writeUInt32BE(13, 0);
  const ihdrType = Buffer.from('IHDR', 'ascii');
  const ihdrCrc = Buffer.alloc(4);
  const payload = Buffer.from(extraChunk || 'sample-pixel', 'utf8');
  const idatLen = Buffer.alloc(4);
  idatLen.writeUInt32BE(payload.length, 0);
  const idatType = Buffer.from('IDAT', 'ascii');
  const idatCrc = Buffer.alloc(4);
  const iend = Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
  return Buffer.concat([signature, ihdrLen, ihdrType, ihdrData, ihdrCrc, idatLen, idatType, payload, idatCrc, iend]);
}

function loadMentionHelpers() {
  const src = fs.readFileSync(path.join(ROOT_DIR, 'core/runtime/57-asset-library.js'), 'utf8');
  const cut = src.indexOf('if (!IS_SWARM_PLUGIN_FRAME');
  assert.ok(cut > 0, '未找到 57-asset-library 运行时边界');
  const sandbox = {};
  vm.runInNewContext(
    `${src.slice(0, cut)}\nthis.__exports = { parseAssetMentionToken, formatAssetBytes, ensureAssetFilename, classifyDeliverableText };`,
    sandbox
  );
  return sandbox.__exports;
}

test('createAssetStore validates images, deduplicates SHA-256, manages collections & trash safely', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-assets-store-'));
  try {
    const store = await createAssetStore({ directory: dir });
    const pngA = makeSamplePng('image-alpha');
    const pngB = makeSamplePng('image-beta');

    assert.deepEqual(inspectImageBytes(pngA), { mimeType: 'image/png', width: 24, height: 16 });
    await assert.rejects(
      () => store.importAsset({ bytes: Buffer.from('not-an-image'), name: 'bad.png', mimeType: 'image/png' }),
      /PNG/
    );

    const col = await store.createCollection({ name: '首页改版' });
    const importedA = await store.importAsset({
      bytes: pngA,
      name: 'hero.png',
      mimeType: 'image/png',
      tags: ['首页', 'Hero'],
      collectionIds: [col.id]
    });
    assert.equal(importedA.width, 24);
    assert.equal(importedA.height, 16);

    // Re-importing identical bytes deduplicates file and merges tags
    const dupA = await store.importAsset({
      bytes: pngA,
      name: 'hero-copy.png',
      mimeType: 'image/png',
      tags: ['深色'],
      collectionIds: []
    });
    assert.equal(dupA.id, importedA.id);
    assert.deepEqual(dupA.tags.sort(), ['Hero', '深色', '首页'].sort());

    await store.importAsset({ bytes: pngB, name: 'settings.png', mimeType: 'image/png', tags: ['设置页'] });
    const searchRes = await store.list({ search: '首页改版' });
    assert.equal(searchRes.total, 1);
    assert.equal(searchRes.assets[0].id, importedA.id);

    await store.removeAsset(importedA.id);
    const afterRemove = await store.list({});
    assert.equal(afterRemove.total, 1);
    assert.ok(fs.existsSync(path.join(dir, 'trash', `${importedA.id}.png`)));
    assert.ok(fs.existsSync(path.join(dir, 'trash', `${importedA.id}.json`)));

    await store.removeCollection(col.id);
    assert.equal((await store.list({})).collections.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('createAssetLibraryEngine handles CDP actions end-to-end and resolves shared DSH directory priority', async () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-assets-home-'));
  try {
    const userDir = path.join(tmpHome, 'theme-user');
    const dshDir = path.join(tmpHome, '.dsh', 'plugin-data', 'isdou-asset-library');
    fs.mkdirSync(dshDir, { recursive: true });
    fs.writeFileSync(path.join(dshDir, 'index.json'), JSON.stringify({ version: 1, assets: [], collections: [] }));

    const resShared = resolveAssetLibraryDirectory({ userDir, userCfg: {}, env: {}, homeDir: tmpHome });
    assert.equal(resShared.source, 'dsh-shared');
    assert.equal(resShared.sharedWithDsh, true);
    assert.equal(resShared.directory, dshDir);

    const resEnv = resolveAssetLibraryDirectory({
      userDir,
      userCfg: { assetLibraryDir: '~/cfg-assets' },
      env: { ISDOU_ASSET_LIBRARY_DATA_DIR: path.join(tmpHome, 'env-assets') },
      homeDir: tmpHome
    });
    assert.equal(resEnv.source, 'env');
    assert.equal(resEnv.directory, path.join(tmpHome, 'env-assets'));

    const engine = createAssetLibraryEngine({
      userDir,
      getConfig: () => ({ assetLibraryDir: path.join(tmpHome, 'engine-assets') })
    });
    const pngBase64 = makeSamplePng('engine-test').toString('base64');
    const imp = await engine.handleRequest({
      action: 'import',
      name: 'card-ref.png',
      mimeType: 'image/png',
      base64: pngBase64,
      tags: ['卡片']
    });
    assert.equal(imp.ok, true);
    const readOrig = await engine.handleRequest({ action: 'read', variant: 'original', id: imp.asset.id });
    assert.equal(readOrig.ok, true);
    assert.ok(readOrig.dataUrl.startsWith('data:image/png;base64,'));
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

test('parseAssetMentionToken parses @@, @图, and @keyword safely without false positives', () => {
  const { parseAssetMentionToken, ensureAssetFilename } = loadMentionHelpers();
  const clone = (x) => (x === null ? null : JSON.parse(JSON.stringify(x)));
  assert.deepEqual(clone(parseAssetMentionToken('@@')), { mode: 'exclusive', triggerText: '@@', query: '' });
  assert.deepEqual(clone(parseAssetMentionToken('参考这个 @@首页')), { mode: 'exclusive', triggerText: '@@首页', query: '首页' });
  assert.deepEqual(clone(parseAssetMentionToken('参考 @图 登录')), { mode: 'exclusive', triggerText: '@图 登录', query: '登录' });
  assert.deepEqual(clone(parseAssetMentionToken('参考 @配色')), { mode: 'passive', triggerText: '@配色', query: '配色' });
  assert.deepEqual(clone(parseAssetMentionToken('请看 @"产品 A')), { mode: 'passive', triggerText: '@"产品 A', query: '产品 A' });
  assert.equal(parseAssetMentionToken('foo@example.com'), null);
  assert.equal(parseAssetMentionToken('hello @ '), null);
  assert.equal(ensureAssetFilename('hero-card', 'image/webp'), 'hero-card.webp');
  assert.equal(ensureAssetFilename('hero-card.png', 'image/png'), 'hero-card.png');

  const { classifyDeliverableText } = loadMentionHelpers();
  const svgMeta = classifyDeliverableText('<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>', 'xml', '');
  assert.equal(svgMeta.kind, 'svg');
  const htmlMeta = classifyDeliverableText('<!DOCTYPE html><html><body><div>Hi</div></body></html>', 'html', '');
  assert.equal(htmlMeta.kind, 'html');
  const mdMeta = classifyDeliverableText('# 设计规范\n\n- 间距 8px\n- 圆角 10px', 'markdown', '');
  assert.equal(mdMeta.kind, 'markdown');
  const codeMeta = classifyDeliverableText('export function sum(a, b) { return a + b; }', 'javascript', '');
  assert.equal(codeMeta.kind, 'code');
});

test('asset library supports project scoping and sidecar conversation deliverables cleanly', async () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-proj-assets-'));
  try {
    const userDir = path.join(tmpHome, 'user');
    fs.mkdirSync(userDir, { recursive: true });
    const dataDir = path.join(tmpHome, 'assets-data');
    const engine = createAssetLibraryEngine({
      userDir,
      getConfig: () => ({ assetLibraryDir: dataDir })
    });

    const imgGlobal = await engine.handleRequest({
      action: 'import',
      name: 'global-token.png',
      mimeType: 'image/png',
      base64: makeSamplePng('global-token').toString('base64'),
      tags: ['共用']
    });
    assert.equal(imgGlobal.ok, true);

    const imgProjA = await engine.handleRequest({
      action: 'import',
      name: 'home-mockup.png',
      mimeType: 'image/png',
      base64: makeSamplePng('proj-a-img').toString('base64'),
      projectId: 'proj-alpha',
      projectName: 'Alpha App',
      sourceCid: 'conv-123'
    });
    assert.equal(imgProjA.ok, true);
    assert.equal(imgProjA.asset.projectId, 'proj-alpha');
    assert.equal(imgProjA.asset.projectName, 'Alpha App');
    assert.equal(imgProjA.asset.sourceCid, 'conv-123');

    const delivSvg = await engine.handleRequest({
      action: 'importDeliverable',
      name: 'logo-mark.svg',
      kind: 'svg',
      language: 'svg',
      content: '<svg viewBox="0 0 32 32"><rect width="32" height="32" rx="8"/></svg>',
      tags: ['图标'],
      projectId: 'proj-alpha',
      projectName: 'Alpha App',
      sourceCid: 'conv-123'
    });
    assert.equal(delivSvg.ok, true);
    assert.equal(delivSvg.asset.kind, 'svg');
    assert.equal(delivSvg.asset.projectId, 'proj-alpha');

    const delivHtml = await engine.handleRequest({
      action: 'importDeliverable',
      name: 'pricing-prototype.html',
      kind: 'html',
      language: 'html',
      content: '<!doctype html><html><body><section>Pricing</section></body></html>',
      projectId: 'proj-beta',
      projectName: 'Beta Site'
    });
    assert.equal(delivHtml.ok, true);

    // 验证 DSH 兼容性：index.json 仅存放图片资产，交付物存储在 deliverables.json
    const dshIndex = JSON.parse(fs.readFileSync(path.join(dataDir, 'index.json'), 'utf8'));
    assert.equal(dshIndex.assets.length, 2);
    assert.ok(dshIndex.assets.every((item) => item.mimeType.startsWith('image/')));
    assert.ok(fs.existsSync(path.join(dataDir, 'deliverables.json')));

    const listAlpha = await engine.handleRequest({
      action: 'list',
      projectId: 'proj-alpha',
      scope: 'project',
      kind: 'all'
    });
    assert.equal(listAlpha.ok, true);
    assert.equal(listAlpha.assets.length, 2);
    assert.equal(listAlpha.counts.totalProject, 2);
    assert.equal(listAlpha.counts.totalGlobal, 1);
    assert.equal(listAlpha.counts.totalAll, 4);

    const listAlphaDeliv = await engine.handleRequest({
      action: 'list',
      projectId: 'proj-alpha',
      scope: 'project',
      kind: 'deliverable'
    });
    assert.equal(listAlphaDeliv.assets.length, 1);
    assert.equal(listAlphaDeliv.assets[0].id, delivSvg.asset.id);

    const listGlobal = await engine.handleRequest({
      action: 'list',
      projectId: 'proj-alpha',
      scope: 'global',
      kind: 'all'
    });
    assert.equal(listGlobal.assets.length, 1);
    assert.equal(listGlobal.assets[0].id, imgGlobal.asset.id);

    // 切换交付物归属为跨项目共用
    const promoted = await engine.handleRequest({
      action: 'update',
      id: delivSvg.asset.id,
      projectId: null,
      projectName: ''
    });
    assert.equal(promoted.ok, true);
    assert.equal(Boolean(promoted.asset.projectId), false);

    const listGlobalAfter = await engine.handleRequest({
      action: 'list',
      projectId: 'proj-alpha',
      scope: 'global',
      kind: 'all'
    });
    assert.equal(listGlobalAfter.assets.length, 2);

    const readDeliv = await engine.handleRequest({
      action: 'read',
      id: delivSvg.asset.id
    });
    assert.equal(readDeliv.ok, true);
    assert.ok(readDeliv.text.includes('<svg'));

    const removed = await engine.handleRequest({
      action: 'remove',
      id: delivSvg.asset.id
    });
    assert.equal(removed.ok, true);
    const listAllAfter = await engine.handleRequest({ action: 'list', scope: 'all', kind: 'all' });
    assert.equal(listAllAfter.assets.length, 3);
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

test('the same content can be bookmarked, edited and removed independently in multiple projects', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-bookmarks-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let store = await createAssetStore({ directory: dir });
  const bytes = makeSamplePng('shared image');
  const image = projectId => store.importAsset({ bytes, name: 'image.png', projectId });
  const code = projectId => store.importDeliverable({ content: 'shared code', name: 'notes', kind: 'code', projectId });
  const bookmarks = {};
  for (const pid of ['', 'A', 'B']) {
    bookmarks[pid] = [await image(pid), await code(pid)];
    assert.equal((await image(pid)).id, bookmarks[pid][0].id);
    assert.equal((await code(pid)).id, bookmarks[pid][1].id);
  }
  store = await createAssetStore({ directory: dir });
  assert.equal((await store.list()).total, 6);
  assert.equal((await store.list({ scope: 'global' })).total, 2);
  for (const pid of ['A', 'B']) assert.equal((await store.list({ projectId: pid, scope: 'project' })).total, 2);
  assert.equal(fs.readdirSync(path.join(dir, 'originals')).length, 1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'index.json'))).assets.length, 1);
  const [a, b] = [bookmarks.A[0], bookmarks.B[0]];
  await store.updateAsset(a.id, { name: 'Alpha only' });
  assert.equal((await store.getAsset(b.id)).name, 'image.png');
  await assert.rejects(store.updateAsset(a.id, { projectId: 'B' }), { code: 'BOOKMARK_EXISTS' });
  await store.removeAsset(bookmarks[''][0].id);
  await store.removeAsset(bookmarks[''][1].id);
  await store.removeAsset(a.id);
  await store.removeAsset(bookmarks.A[1].id);
  store = await createAssetStore({ directory: dir });
  assert.deepEqual((await store.readAsset(b.id)).bytes, bytes);
  assert.equal((await store.readDeliverable(bookmarks.B[1].id)).text, 'shared code');
  assert.equal((await store.list({ projectId: 'B', scope: 'project' })).total, 2);
  await store.removeAsset(b.id);
  assert.equal(fs.readdirSync(path.join(dir, 'originals')).length, 0);
});
