/**
 * plugins/asset-library/src/store.mjs — 自包含 UI 资产库读写引擎（零外部依赖）
 *
 * - 与 antigravity-isdou-theme 侧栏资产库 100% 共享同一本地目录与数据格式
 *   (DSH v1 index.json / originals / deliverables.json / deliverables / .store-lock)
 * - 支持图片资产与 SVG/HTML/Markdown/代码产物的搜索、名称模糊定位、读取、导入、更新与一键复制到项目
 */
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { mkdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import os, { hostname } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_DELIVERABLE_BYTES = 5 * 1024 * 1024;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EXTENSIONS = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif'
};
const DELIVERABLE_EXTS = {
  svg: 'svg',
  html: 'html',
  markdown: 'md',
  code: 'txt'
};
const DELIVERABLE_MIMES = {
  svg: 'image/svg+xml',
  html: 'text/html',
  markdown: 'text/markdown',
  code: 'text/plain'
};

function expandHome(raw, homeDir = os.homedir()) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (trimmed === '~' || trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.resolve(homeDir, trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

function readThemeUserConfig(homeDir = os.homedir()) {
  const cfgPath = path.join(homeDir, '.gemini', 'antigravity', 'isdou-theme', 'user', 'config.json');
  try {
    if (fs.existsSync(cfgPath)) {
      const raw = fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, '');
      return JSON.parse(raw);
    }
  } catch {}
  return {};
}

/**
 * 与 core/daemon/asset-library.mjs 完全一致的目录解析优先级
 */
export function resolveAssetLibraryDirectory({ dataDir = '', env = process.env, homeDir = os.homedir() } = {}) {
  const explicit = expandHome(dataDir, homeDir);
  if (explicit) {
    return { directory: explicit, source: 'arg' };
  }

  const envOverride = expandHome(env?.ISDOU_ASSET_LIBRARY_DATA_DIR, homeDir);
  if (envOverride) {
    return { directory: envOverride, source: 'env' };
  }

  const userCfg = readThemeUserConfig(homeDir);
  const cfgOverride = expandHome(userCfg?.assetLibraryDir, homeDir);
  if (cfgOverride) {
    return { directory: cfgOverride, source: 'config' };
  }

  const dshRoot = expandHome(env?.DSH_HOME, homeDir) || path.join(homeDir, '.dsh');
  const dshAssetDir = path.join(dshRoot, 'plugin-data', 'isdou-asset-library');
  if (fs.existsSync(path.join(dshAssetDir, 'index.json'))) {
    return { directory: dshAssetDir, source: 'dsh-shared' };
  }

  return {
    directory: path.join(homeDir, '.gemini', 'antigravity', 'isdou-theme', 'user', 'asset-library'),
    source: 'theme-user'
  };
}

function cleanLabel(value, field, maximum = 240) {
  if (typeof value !== 'string') throw new Error(`${field}不能为空`);
  const result = value.trim();
  if (!result || result.length > maximum || /[\u0000-\u001f\u007f/\\]/u.test(result) || result === '.' || result === '..') {
    throw new Error(`${field}无效，不能包含路径或控制字符`);
  }
  return result;
}

function cleanOptionalText(value, maximum = 160) {
  if (value === null || value === undefined) return '';
  return String(value).trim().replace(/[\u0000-\u001f\u007f]/gu, '').slice(0, maximum);
}

function cleanLabels(values = []) {
  if (!Array.isArray(values) || values.length > 30) {
    throw new Error('最多添加 30 个标签');
  }
  const map = new Map();
  for (const v of values) {
    const clean = cleanLabel(String(v), '标签', 60);
    map.set(clean.toLocaleLowerCase(), clean);
  }
  return [...map.values()];
}

export function inspectImageBytes(bytes) {
  const invalid = () => new Error('仅支持完整的 PNG、JPEG、WebP 或 GIF 图片');
  let mimeType;
  let width;
  let height;
  if (bytes.length >= 33 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    if (bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR') throw invalid();
    mimeType = 'image/png';
    width = bytes.readUInt32BE(16);
    height = bytes.readUInt32BE(20);
  } else if (bytes.length >= 14 && ['GIF87a', 'GIF89a'].includes(bytes.toString('ascii', 0, 6))) {
    mimeType = 'image/gif';
    width = bytes.readUInt16LE(6);
    height = bytes.readUInt16LE(8);
  } else if (bytes.length >= 20 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
    const declaredSize = bytes.readUInt32LE(4) + 8;
    if (declaredSize > bytes.length || declaredSize < 20) throw invalid();
    mimeType = 'image/webp';
    const chunk = bytes.toString('ascii', 12, 16);
    if (chunk === 'VP8X' && bytes.length >= 30) {
      width = bytes.readUIntLE(24, 3) + 1;
      height = bytes.readUIntLE(27, 3) + 1;
    } else if (chunk === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) {
      const dims = bytes.readUInt32LE(21);
      width = (dims & 0x3fff) + 1;
      height = ((dims >>> 14) & 0x3fff) + 1;
    } else if (chunk === 'VP8 ' && bytes.length >= 30 && bytes.subarray(23, 26).equals(Buffer.from([0x9d, 0x01, 0x2a]))) {
      width = bytes.readUInt16LE(26) & 0x3fff;
      height = bytes.readUInt16LE(28) & 0x3fff;
    } else {
      throw invalid();
    }
  } else if (
    bytes.length >= 4 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff &&
    bytes[bytes.length - 2] === 0xff &&
    bytes[bytes.length - 1] === 0xd9
  ) {
    mimeType = 'image/jpeg';
    let offset = 2;
    while (offset + 3 < bytes.length) {
      if (bytes[offset] !== 0xff) break;
      while (bytes[offset] === 0xff) offset += 1;
      const marker = bytes[offset++];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
      if (offset + 2 > bytes.length) throw invalid();
      const size = bytes.readUInt16BE(offset);
      if (size < 2 || offset + size > bytes.length) throw invalid();
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        if (size < 8) throw invalid();
        height = bytes.readUInt16BE(offset + 3);
        width = bytes.readUInt16BE(offset + 5);
        break;
      }
      offset += size;
    }
    if (!width || !height) throw invalid();
  } else {
    throw invalid();
  }
  if (!width || !height || width > 65535 || height > 65535 || width * height > 100_000_000) {
    throw new Error('图片尺寸无效或超过 1 亿像素');
  }
  return { mimeType, width, height };
}

const imageBookmarks = (image) => [image, ...(image.bookmarks || [])];
const bookmarkId = (bm) => bm.bookmarkId || bm.id;

export function createAssetLibraryClient({ dataDir = '' } = {}) {
  const localHost = hostname();
  let lockQueue = Promise.resolve();

  function getPaths() {
    const { directory, source } = resolveAssetLibraryDirectory({ dataDir });
    const root = path.resolve(directory);
    return {
      root,
      source,
      originals: path.join(root, 'originals'),
      deliverablesDir: path.join(root, 'deliverables'),
      trash: path.join(root, 'trash'),
      thumbs: path.join(root, '.thumbs'),
      indexPath: path.join(root, 'index.json'),
      deliverablesIndexPath: path.join(root, 'deliverables.json'),
      lockDirectory: path.join(root, '.store-lock'),
      recoveryDirectory: path.join(root, '.store-lock-recovery')
    };
  }

  async function ensureDirs(p) {
    await mkdir(p.originals, { recursive: true, mode: 0o700 });
    await mkdir(p.deliverablesDir, { recursive: true, mode: 0o700 });
    await mkdir(p.trash, { recursive: true, mode: 0o700 });
    await mkdir(p.thumbs, { recursive: true, mode: 0o700 });
  }

  async function readJsonSafe(filePath, fallback) {
    try {
      const raw = await readFile(filePath, 'utf8');
      return JSON.parse(raw);
    } catch (err) {
      if (err?.code === 'ENOENT') return fallback();
      throw err;
    }
  }

  async function writeAtomicJson(filePath, data) {
    const tmp = `${filePath}.${randomUUID()}.tmp`;
    try {
      await writeFile(tmp, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      await rename(tmp, filePath);
    } catch (err) {
      await unlink(tmp).catch(() => {});
      throw err;
    }
  }

  async function readLockOwner(dir) {
    try {
      const owner = JSON.parse(await readFile(path.join(dir, 'owner.json'), 'utf8'));
      return owner?.version === 1 &&
        Number.isSafeInteger(owner.pid) &&
        owner.pid > 0 &&
        UUID_RE.test(owner.token) &&
        typeof owner.hostname === 'string'
        ? owner
        : null;
    } catch (err) {
      if (['ENOENT', 'ENOTDIR'].includes(err?.code) || err instanceof SyntaxError) return null;
      throw err;
    }
  }

  async function claimLockDir(dir) {
    try {
      await mkdir(dir, { mode: 0o700 });
    } catch (err) {
      if (err?.code === 'EEXIST') return null;
      throw err;
    }
    const owner = { version: 1, pid: process.pid, token: randomUUID(), hostname: localHost };
    try {
      await writeFile(path.join(dir, 'owner.json'), JSON.stringify(owner), { flag: 'wx', mode: 0o600 });
      return owner;
    } catch (err) {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
      throw err;
    }
  }

  async function releaseLockDir(dir, owner) {
    if ((await readLockOwner(dir))?.token === owner.token) {
      await rm(dir, { recursive: true, force: true });
    }
  }

  function processIsDead(owner) {
    if (owner.hostname !== localHost) return false;
    try {
      process.kill(owner.pid, 0);
      return false;
    } catch (err) {
      return err?.code === 'ESRCH';
    }
  }

  async function recoverDeadLock(p) {
    const observed = await readLockOwner(p.lockDirectory);
    if (!observed || !processIsDead(observed)) return;
    const recoveryOwner = await claimLockDir(p.recoveryDirectory);
    if (!recoveryOwner) return;
    try {
      const current = await readLockOwner(p.lockDirectory);
      if (!current || !processIsDead(current)) return;
      const stale = path.join(p.root, `.store-lock-stale-${current.token}-${randomUUID()}`);
      try {
        await rename(p.lockDirectory, stale);
      } catch (err) {
        if (err?.code === 'ENOENT') return;
        throw err;
      }
      await rm(stale, { recursive: true, force: true });
    } finally {
      await releaseLockDir(p.recoveryDirectory, recoveryOwner);
    }
  }

  function withLock(p, fn, lockTimeoutMs = 5000) {
    const run = lockQueue.then(async () => {
      await ensureDirs(p);
      const deadline = Date.now() + lockTimeoutMs;
      let owner = null;

      while (!owner) {
        owner = await claimLockDir(p.lockDirectory);
        if (owner) break;
        await recoverDeadLock(p);
        if (Date.now() >= deadline) {
          throw new Error('资产库正被其他进程占用，请稍后重试');
        }
        await delay(Math.min(25, Math.max(1, deadline - Date.now())));
      }

      try {
        return await fn();
      } finally {
        await releaseLockDir(p.lockDirectory, owner).catch(() => {});
      }
    });
    lockQueue = run.catch(() => {});
    return run;
  }

  async function loadSnapshot() {
    const p = getPaths();
    const index = await readJsonSafe(p.indexPath, () => ({ version: 1, assets: [], collections: [] }));
    const deliv = await readJsonSafe(p.deliverablesIndexPath, () => ({ version: 1, items: [] }));
    const collectionsMap = new Map((index.collections || []).map((c) => [c.id, c.name]));

    const images = [];
    for (const img of index.assets || []) {
      const physicalPath = path.join(p.originals, `${img.id}.${EXTENSIONS[img.mimeType] || 'bin'}`);
      for (const bm of imageBookmarks(img)) {
        const publicId = bookmarkId(bm);
        images.push({
          id: publicId,
          physicalId: img.id,
          kind: 'image',
          name: bm.name,
          mimeType: bm.mimeType || img.mimeType,
          width: bm.width || img.width,
          height: bm.height || img.height,
          size: bm.size || img.size,
          sha256: bm.sha256 || img.sha256,
          tags: Array.isArray(bm.tags) ? bm.tags : [],
          collectionIds: Array.isArray(bm.collectionIds) ? bm.collectionIds : [],
          collectionNames: (bm.collectionIds || []).map((cid) => collectionsMap.get(cid)).filter(Boolean),
          projectId: bm.projectId || '',
          projectName: bm.projectName || '',
          sourceCid: bm.sourceCid || '',
          createdAt: bm.createdAt || img.createdAt,
          updatedAt: bm.updatedAt || img.updatedAt,
          filePath: physicalPath,
          uri: `asset://${publicId}`
        });
      }
    }

    const deliverables = (deliv.items || []).map((item) => {
      const ext = DELIVERABLE_EXTS[item.kind] || 'txt';
      const filePath = path.join(p.deliverablesDir, `${item.id}.${ext}`);
      return {
        id: item.id,
        kind: item.kind,
        name: item.name,
        mimeType: DELIVERABLE_MIMES[item.kind] || 'text/plain',
        language: item.language || '',
        size: item.size || 0,
        sha256: item.sha256 || '',
        tags: Array.isArray(item.tags) ? item.tags : [],
        collectionIds: Array.isArray(item.collectionIds) ? item.collectionIds : [],
        collectionNames: (item.collectionIds || []).map((cid) => collectionsMap.get(cid)).filter(Boolean),
        projectId: item.projectId || '',
        projectName: item.projectName || '',
        sourceCid: item.sourceCid || '',
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        filePath,
        uri: `asset://${item.id}`
      };
    });

    const all = [...images, ...deliverables].sort(
      (a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0)
    );

    return { paths: p, index, deliv, collections: index.collections || [], images, deliverables, all };
  }

  async function searchAssets({
    search = '',
    tag = '',
    collectionId = '',
    collectionName = '',
    projectId = '',
    projectName = '',
    kind = 'all',
    limit = 30,
    offset = 0
  } = {}) {
    const snap = await loadSnapshot();
    const q = String(search || '').trim().toLocaleLowerCase();
    const tagLower = String(tag || '').trim().toLocaleLowerCase();
    const colNameLower = String(collectionName || '').trim().toLocaleLowerCase();
    const projNameLower = String(projectName || '').trim().toLocaleLowerCase();

    let items = snap.all;
    if (kind === 'image') {
      items = items.filter((a) => a.kind === 'image');
    } else if (kind === 'deliverable') {
      items = items.filter((a) => a.kind !== 'image');
    }
    if (collectionId) {
      items = items.filter((a) => a.collectionIds.includes(collectionId));
    }
    if (colNameLower) {
      items = items.filter((a) => a.collectionNames.some((n) => n.toLocaleLowerCase().includes(colNameLower)));
    }
    if (tagLower) {
      items = items.filter((a) => a.tags.some((t) => t.toLocaleLowerCase() === tagLower || t.toLocaleLowerCase().includes(tagLower)));
    }
    if (projectId) {
      items = items.filter((a) => a.projectId === projectId);
    }
    if (projNameLower) {
      items = items.filter((a) => (a.projectName || '').toLocaleLowerCase().includes(projNameLower));
    }
    if (q) {
      items = items.filter((a) => {
        const hay = [a.name, a.id, a.projectName, a.language, ...a.tags, ...a.collectionNames]
          .filter(Boolean)
          .join(' ')
          .toLocaleLowerCase();
        return hay.includes(q);
      });
    }

    const safeLimit = Math.min(200, Math.max(1, Math.trunc(Number(limit) || 30)));
    const safeOffset = Math.max(0, Math.trunc(Number(offset) || 0));

    return {
      directory: snap.paths.root,
      source: snap.paths.source,
      total: items.length,
      counts: {
        all: snap.all.length,
        images: snap.images.length,
        deliverables: snap.deliverables.length
      },
      items: items.slice(safeOffset, safeOffset + safeLimit)
    };
  }

  /**
   * 支持通过精确 id，或通过名称（精确 > 前缀 > 模糊包含）直接定位资产
   */
  async function resolveAsset({ id = '', name = '' } = {}) {
    const snap = await loadSnapshot();
    const cleanId = String(id || '').trim();
    if (cleanId) {
      const exact = snap.all.find((a) => a.id === cleanId || a.physicalId === cleanId);
      if (!exact) throw new Error(`未找到 ID 为 ${cleanId} 的资产`);
      return { asset: exact, candidates: [] };
    }

    const q = String(name || '').trim().toLocaleLowerCase();
    if (!q) throw new Error('请提供资产的 id 或 name');

    const exactName = snap.all.filter((a) => a.name.toLocaleLowerCase() === q);
    if (exactName.length > 0) {
      return { asset: exactName[0], candidates: exactName.slice(1, 5) };
    }

    const prefix = snap.all.filter((a) => a.name.toLocaleLowerCase().startsWith(q));
    if (prefix.length > 0) {
      return { asset: prefix[0], candidates: prefix.slice(1, 5) };
    }

    const fuzzy = snap.all.filter((a) => {
      const hay = [a.name, ...a.tags, ...a.collectionNames].join(' ').toLocaleLowerCase();
      return hay.includes(q);
    });
    if (fuzzy.length > 0) {
      return { asset: fuzzy[0], candidates: fuzzy.slice(1, 5) };
    }

    throw new Error(`未在资产库中找到匹配“${name}”的资产`);
  }

  async function readAssetContent({ id = '', name = '' } = {}) {
    const { asset, candidates } = await resolveAsset({ id, name });
    if (asset.kind === 'image') {
      const bytes = await readFile(asset.filePath);
      return { asset, candidates, bytes, base64: bytes.toString('base64') };
    }
    const text = await readFile(asset.filePath, 'utf8');
    return { asset, candidates, text };
  }

  async function listCollections() {
    const snap = await loadSnapshot();
    const tagCounts = new Map();
    for (const item of snap.all) {
      for (const tag of item.tags) {
        tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
      }
    }
    const collections = snap.collections.map((c) => ({
      id: c.id,
      name: c.name,
      createdAt: c.createdAt,
      count: snap.all.filter((a) => a.collectionIds.includes(c.id)).length
    }));
    const tags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));

    return {
      directory: snap.paths.root,
      source: snap.paths.source,
      counts: {
        all: snap.all.length,
        images: snap.images.length,
        deliverables: snap.deliverables.length
      },
      collections,
      tags
    };
  }

  async function saveImageFromPath({
    filePath,
    name = '',
    tags = [],
    collectionIds = [],
    projectId = '',
    projectName = ''
  }) {
    const absSrc = expandHome(filePath);
    if (!absSrc || !fs.existsSync(absSrc)) {
      throw new Error(`图片文件不存在: ${filePath}`);
    }
    const bytes = await readFile(absSrc);
    if (bytes.length > MAX_IMAGE_BYTES) {
      throw new Error(`图片体积超过上限 (${Math.round(MAX_IMAGE_BYTES / 1024 / 1024)} MB)`);
    }
    const meta = inspectImageBytes(bytes);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const cleanName = cleanLabel(name || path.basename(absSrc), '文件名');
    const cleanTagList = cleanLabels(tags);
    const cleanPid = cleanOptionalText(projectId, 120);
    const cleanPname = cleanOptionalText(projectName, 120);
    const p = getPaths();

    return withLock(p, async () => {
      const index = await readJsonSafe(p.indexPath, () => ({ version: 1, assets: [], collections: [] }));
      const validColIds = [...new Set(
        (Array.isArray(collectionIds) ? collectionIds : []).filter(
          (cid) => UUID_RE.test(cid) && index.collections.some((c) => c.id === cid)
        )
      )];

      const existing = index.assets.find((a) => a.sha256 === sha256);
      const now = new Date().toISOString();
      if (existing) {
        const ext = EXTENSIONS[existing.mimeType];
        const physicalPath = path.join(p.originals, `${existing.id}.${ext}`);
        const sameScope = imageBookmarks(existing).find((bm) => (bm.projectId || '') === cleanPid);
        if (sameScope) {
          let dirty = false;
          if (cleanTagList.length) {
            const mergedTags = cleanLabels([...(sameScope.tags || []), ...cleanTagList]);
            if (mergedTags.length !== (sameScope.tags || []).length) {
              sameScope.tags = mergedTags;
              dirty = true;
            }
          }
          if (validColIds.length) {
            const mergedCols = [...new Set([...(sameScope.collectionIds || []), ...validColIds])];
            if (mergedCols.length !== (sameScope.collectionIds || []).length) {
              sameScope.collectionIds = mergedCols;
              dirty = true;
            }
          }
          if (dirty) {
            sameScope.updatedAt = now;
            await writeAtomicJson(p.indexPath, index);
          }
          const { bookmarks: _bms, bookmarkId: _altId, ...pub } = sameScope;
          const publicId = bookmarkId(sameScope);
          return {
            deduplicated: true,
            asset: {
              ...pub,
              id: publicId,
              kind: 'image',
              filePath: physicalPath,
              uri: `asset://${publicId}`
            }
          };
        }

        const bookmark = {
          id: randomUUID(),
          name: cleanName,
          mimeType: existing.mimeType,
          width: existing.width,
          height: existing.height,
          size: existing.size,
          sha256: existing.sha256,
          createdAt: now,
          updatedAt: now,
          tags: cleanTagList,
          collectionIds: validColIds,
          ...(cleanPid ? { projectId: cleanPid, projectName: cleanPname || cleanPid } : {})
        };
        (existing.bookmarks ||= []).push(bookmark);
        await writeAtomicJson(p.indexPath, index);
        return {
          deduplicated: true,
          bookmarked: true,
          asset: {
            ...bookmark,
            kind: 'image',
            filePath: physicalPath,
            uri: `asset://${bookmark.id}`
          }
        };
      }

      const id = randomUUID();
      const ext = EXTENSIONS[meta.mimeType];
      const destPath = path.join(p.originals, `${id}.${ext}`);
      await writeFile(destPath, bytes, { flag: 'wx', mode: 0o600 });

      const record = {
        id,
        name: cleanName,
        mimeType: meta.mimeType,
        width: meta.width,
        height: meta.height,
        size: bytes.length,
        sha256,
        createdAt: now,
        updatedAt: now,
        tags: cleanTagList,
        collectionIds: validColIds,
        ...(cleanPid ? { projectId: cleanPid, projectName: cleanPname || cleanPid } : {})
      };
      index.assets.push(record);
      try {
        await writeAtomicJson(p.indexPath, index);
      } catch (err) {
        await unlink(destPath).catch(() => {});
        throw err;
      }

      return {
        deduplicated: false,
        asset: { ...record, kind: 'image', filePath: destPath, uri: `asset://${id}` }
      };
    });
  }

  async function saveDeliverable({
    content,
    name,
    kind = 'code',
    language = '',
    tags = [],
    collectionIds = [],
    projectId = '',
    projectName = ''
  }) {
    const cleanKind = Object.hasOwn(DELIVERABLE_EXTS, kind) ? kind : 'code';
    const text = String(content ?? '');
    if (!text.trim()) throw new Error('产物内容不能为空');
    const buf = Buffer.from(text, 'utf8');
    if (buf.length > MAX_DELIVERABLE_BYTES) throw new Error('产物内容超过 5MB 上限');

    const cleanName = cleanLabel(name || `asset.${DELIVERABLE_EXTS[cleanKind]}`, '文件名');
    const cleanLang = cleanOptionalText(language, 40).toLowerCase();
    const cleanTagList = cleanLabels(tags);
    const cleanPid = cleanOptionalText(projectId, 120);
    const cleanPname = cleanOptionalText(projectName, 120);
    const sha256 = createHash('sha256').update(buf).digest('hex');
    const snippet = text.trim().replace(/\s+/g, ' ').slice(0, 140);
    const p = getPaths();

    return withLock(p, async () => {
      const index = await readJsonSafe(p.indexPath, () => ({ version: 1, assets: [], collections: [] }));
      const deliv = await readJsonSafe(p.deliverablesIndexPath, () => ({ version: 1, items: [] }));
      const validColIds = [...new Set(
        (Array.isArray(collectionIds) ? collectionIds : []).filter(
          (cid) => UUID_RE.test(cid) && index.collections.some((c) => c.id === cid)
        )
      )];

      const ext = DELIVERABLE_EXTS[cleanKind];
      const now = new Date().toISOString();
      const existing = deliv.items.find(
        (item) => item.sha256 === sha256 && item.kind === cleanKind && (item.projectId || '') === cleanPid
      );
      if (existing) {
        let dirty = false;
        if (cleanTagList.length) {
          const mergedTags = cleanLabels([...(existing.tags || []), ...cleanTagList]);
          if (mergedTags.length !== (existing.tags || []).length) {
            existing.tags = mergedTags;
            dirty = true;
          }
        }
        if (validColIds.length) {
          const mergedCols = [...new Set([...(existing.collectionIds || []), ...validColIds])];
          if (mergedCols.length !== (existing.collectionIds || []).length) {
            existing.collectionIds = mergedCols;
            dirty = true;
          }
        }
        if (!existing.snippet && snippet) {
          existing.snippet = snippet;
          dirty = true;
        }
        if (dirty) {
          existing.updatedAt = now;
          await writeAtomicJson(p.deliverablesIndexPath, deliv);
        }
        return {
          deduplicated: true,
          asset: {
            ...existing,
            mimeType: DELIVERABLE_MIMES[cleanKind],
            filePath: path.join(p.deliverablesDir, `${existing.id}.${ext}`),
            uri: `asset://${existing.id}`
          }
        };
      }

      const id = randomUUID();
      const destPath = path.join(p.deliverablesDir, `${id}.${ext}`);
      await writeFile(destPath, buf, { flag: 'wx', mode: 0o600 });

      const item = {
        id,
        kind: cleanKind,
        name: cleanName,
        language: cleanLang,
        size: buf.length,
        sha256,
        snippet,
        tags: cleanTagList,
        collectionIds: validColIds,
        createdAt: now,
        updatedAt: now,
        ...(cleanPid ? { projectId: cleanPid, projectName: cleanPname || cleanPid } : {})
      };
      deliv.items.push(item);
      try {
        await writeAtomicJson(p.deliverablesIndexPath, deliv);
      } catch (err) {
        await unlink(destPath).catch(() => {});
        throw err;
      }

      return {
        deduplicated: false,
        asset: { ...item, mimeType: DELIVERABLE_MIMES[cleanKind], filePath: destPath, uri: `asset://${id}` }
      };
    });
  }

  async function updateAsset({ id, name, tags, collectionIds, projectId, projectName }) {
    if (!UUID_RE.test(String(id || ''))) throw new Error('无效的资产 ID');
    const p = getPaths();

    return withLock(p, async () => {
      const index = await readJsonSafe(p.indexPath, () => ({ version: 1, assets: [], collections: [] }));
      const deliv = await readJsonSafe(p.deliverablesIndexPath, () => ({ version: 1, items: [] }));
      const now = new Date().toISOString();

      const applyCommonPatch = (target) => {
        if (name !== undefined) target.name = cleanLabel(String(name), '文件名');
        if (tags !== undefined) target.tags = cleanLabels(tags);
        if (collectionIds !== undefined) {
          target.collectionIds = [...new Set(
            (Array.isArray(collectionIds) ? collectionIds : []).filter(
              (cid) => UUID_RE.test(cid) && index.collections.some((c) => c.id === cid)
            )
          )];
        }
      };

      let foundImage = null;
      for (const img of index.assets) {
        const hit = imageBookmarks(img).find((bm) => bookmarkId(bm) === id);
        if (hit) {
          foundImage = { img, bm: hit };
          break;
        }
      }
      if (!foundImage) {
        const physicalHit = index.assets.find((img) => img.id === id);
        if (physicalHit) foundImage = { img: physicalHit, bm: physicalHit };
      }

      if (foundImage) {
        const { img, bm } = foundImage;
        applyCommonPatch(bm);
        if (projectId !== undefined) {
          const pid = cleanOptionalText(projectId, 120);
          if (imageBookmarks(img).some((other) => other !== bm && (other.projectId || '') === pid)) {
            throw new Error('目标项目已收藏这张图片');
          }
          if (pid) {
            bm.projectId = pid;
            bm.projectName = cleanOptionalText(projectName, 120) || pid;
          } else {
            delete bm.projectId;
            delete bm.projectName;
          }
        } else if (projectName !== undefined && bm.projectId) {
          bm.projectName = cleanOptionalText(projectName, 120) || bm.projectId;
        }
        bm.updatedAt = now;
        await writeAtomicJson(p.indexPath, index);
        const { bookmarks: _bms, bookmarkId: _altId, ...pub } = bm;
        return { asset: { ...pub, id: bookmarkId(bm), kind: 'image' } };
      }

      const dItem = deliv.items.find((it) => it.id === id);
      if (dItem) {
        applyCommonPatch(dItem);
        if (projectId !== undefined) {
          const pid = cleanOptionalText(projectId, 120);
          if (
            deliv.items.some(
              (other) =>
                other !== dItem &&
                other.sha256 === dItem.sha256 &&
                other.kind === dItem.kind &&
                (other.projectId || '') === pid
            )
          ) {
            throw new Error('目标项目已收藏这份产物');
          }
          if (pid) {
            dItem.projectId = pid;
            dItem.projectName = cleanOptionalText(projectName, 120) || pid;
          } else {
            delete dItem.projectId;
            delete dItem.projectName;
          }
        } else if (projectName !== undefined && dItem.projectId) {
          dItem.projectName = cleanOptionalText(projectName, 120) || dItem.projectId;
        }
        dItem.updatedAt = now;
        await writeAtomicJson(p.deliverablesIndexPath, deliv);
        return { asset: dItem };
      }

      throw new Error(`未找到 ID 为 ${id} 的资产`);
    });
  }

  async function createCollection({ name } = {}) {
    const cleanName = cleanLabel(name, '分组名', 120);
    const p = getPaths();
    return withLock(p, async () => {
      const index = await readJsonSafe(p.indexPath, () => ({ version: 1, assets: [], collections: [] }));
      if (index.collections.some((c) => c.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase())) {
        throw new Error('已有同名分组');
      }
      const collection = { id: randomUUID(), name: cleanName, createdAt: new Date().toISOString() };
      index.collections.push(collection);
      await writeAtomicJson(p.indexPath, index);
      return { collection };
    });
  }

  async function removeAsset({ id } = {}) {
    if (!UUID_RE.test(String(id || ''))) throw new Error('无效的资产 ID');
    const p = getPaths();

    return withLock(p, async () => {
      const index = await readJsonSafe(p.indexPath, () => ({ version: 1, assets: [], collections: [] }));
      const deliv = await readJsonSafe(p.deliverablesIndexPath, () => ({ version: 1, items: [] }));

      let foundImage = null;
      for (const img of index.assets) {
        const hit = imageBookmarks(img).find((bm) => bookmarkId(bm) === id);
        if (hit) {
          foundImage = { img, bm: hit };
          break;
        }
      }

      if (foundImage) {
        const { img, bm } = foundImage;
        if (img.bookmarks?.length) {
          if (bm === img) {
            const [promoted, ...rest] = img.bookmarks;
            index.assets[index.assets.indexOf(img)] = {
              ...promoted,
              id: img.id,
              bookmarkId: promoted.id,
              bookmarks: rest
            };
          } else {
            img.bookmarks = img.bookmarks.filter((b) => b.id !== id);
          }
          await writeAtomicJson(p.indexPath, index);
          await rm(path.join(p.thumbs, `${id}-${img.sha256.slice(0, 12)}.jpg`), { force: true }).catch(() => {});
          return { removed: true, id, trashed: false };
        }

        const ext = EXTENSIONS[img.mimeType] || 'bin';
        const from = path.join(p.originals, `${img.id}.${ext}`);
        const destination = path.join(p.trash, `${img.id}.${ext}`);
        const metadata = path.join(p.trash, `${img.id}.json`);
        await writeFile(metadata, `${JSON.stringify({ ...img, deletedAt: new Date().toISOString() }, null, 2)}\n`, {
          flag: 'wx',
          mode: 0o600
        });
        try {
          await rename(from, destination);
        } catch (err) {
          await unlink(metadata).catch(() => {});
          if (err?.code === 'ENOENT') throw new Error('资产原图不存在');
          throw err;
        }
        index.assets = index.assets.filter((item) => item.id !== img.id);
        try {
          await writeAtomicJson(p.indexPath, index);
        } catch (err) {
          await rename(destination, from).catch(() => {});
          await unlink(metadata).catch(() => {});
          throw err;
        }
        await rm(path.join(p.thumbs, `${id}-${img.sha256.slice(0, 12)}.jpg`), { force: true }).catch(() => {});
        return { removed: true, id, trashed: true, trashPath: destination };
      }

      const dItem = deliv.items.find((it) => it.id === id);
      if (dItem) {
        const ext = DELIVERABLE_EXTS[dItem.kind] || 'txt';
        const from = path.join(p.deliverablesDir, `${dItem.id}.${ext}`);
        const destination = path.join(p.trash, `${dItem.id}.${ext}`);
        const metadata = path.join(p.trash, `${dItem.id}.json`);
        await writeFile(metadata, `${JSON.stringify({ ...dItem, deletedAt: new Date().toISOString() }, null, 2)}\n`, {
          flag: 'wx',
          mode: 0o600
        });
        try {
          await rename(from, destination);
        } catch (err) {
          await unlink(metadata).catch(() => {});
          if (err?.code === 'ENOENT') throw new Error('产物文件不存在');
          throw err;
        }
        deliv.items = deliv.items.filter((it) => it.id !== id);
        try {
          await writeAtomicJson(p.deliverablesIndexPath, deliv);
        } catch (err) {
          await rename(destination, from).catch(() => {});
          await unlink(metadata).catch(() => {});
          throw err;
        }
        return { removed: true, id, trashed: true, trashPath: destination };
      }

      throw new Error(`未找到 ID 为 ${id} 的资产`);
    });
  }

  async function copyAssetToPath({ id = '', name = '', destPath }) {
    const absDest = expandHome(destPath);
    if (!absDest) throw new Error('请指定有效的目标路径 destPath');
    const { asset } = await resolveAsset({ id, name });
    await mkdir(path.dirname(absDest), { recursive: true });
    const bytes = await readFile(asset.filePath);
    await writeFile(absDest, bytes);
    return {
      ok: true,
      assetId: asset.id,
      assetName: asset.name,
      kind: asset.kind,
      mimeType: asset.mimeType,
      bytes: bytes.length,
      sourcePath: asset.filePath,
      destPath: absDest
    };
  }

  return {
    getPaths,
    searchAssets,
    resolveAsset,
    readAssetContent,
    listCollections,
    saveImageFromPath,
    saveDeliverable,
    updateAsset,
    createCollection,
    removeAsset,
    copyAssetToPath
  };
}
