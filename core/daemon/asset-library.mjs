/**
 * core/daemon/asset-library.mjs — 项目级 UI 资产库与对话产出持久化引擎
 *
 * - 图像资产 100% 兼容 DSH Asset Library v1 (index.json / originals / trash / .store-lock)
 * - 扩展支持项目归属 (projectId / projectName / sourceCid) 与跨项目通用作用域过滤
 * - 通过旁路 deliverables.json / deliverables/ 无缝收纳对话产出的 SVG / HTML / Markdown / 代码资产
 */
import { reviewAction } from './ui-reviews.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import fs from 'node:fs';
import { mkdir, open, readdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import os, { hostname } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';

const execFileAsync = promisify(execFile);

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

function fail(message, status = 400, code = 'INVALID_INPUT') {
  return Object.assign(new Error(message), { status, statusCode: status, code });
}

function validId(id) {
  if (typeof id !== 'string' || !UUID_RE.test(id)) {
    throw fail('无效的资产或分组标识');
  }
  return id;
}

function cleanLabel(value, field, maximum = 240) {
  if (typeof value !== 'string') throw fail(`${field}不能为空`);
  const result = value.trim();
  if (!result || result.length > maximum || /[\u0000-\u001f\u007f/\\]/u.test(result) || result === '.' || result === '..') {
    throw fail(`${field}无效，不能包含路径或控制字符`);
  }
  return result;
}

function cleanOptionalText(value, maximum = 160) {
  if (value === null || value === undefined) return '';
  const trimmed = String(value).trim();
  if (!trimmed) return '';
  return trimmed.replace(/[\u0000-\u001f\u007f]/gu, '').slice(0, maximum);
}

function cleanLabels(values = []) {
  if (!Array.isArray(values) || values.length > 30) {
    throw fail('最多添加 30 个标签');
  }
  const result = new Map();
  for (const value of values) {
    const clean = cleanLabel(value, '标签', 60);
    result.set(clean.toLocaleLowerCase(), clean);
  }
  return [...result.values()];
}

function cleanCollectionIds(values = [], state) {
  if (!Array.isArray(values) || values.length > 100) {
    throw fail('分组列表无效');
  }
  const result = [...new Set(values.map(validId))];
  if (result.some((id) => !state.collections.some((item) => item.id === id))) {
    throw fail('分组不存在', 404, 'COLLECTION_NOT_FOUND');
  }
  return result;
}

export function inspectImageBytes(bytes) {
  const invalid = () => fail('仅支持完整的 PNG、JPEG、WebP 或 GIF 图片', 415, 'INVALID_IMAGE');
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
      const dimensions = bytes.readUInt32LE(21);
      width = (dimensions & 0x3fff) + 1;
      height = ((dimensions >>> 14) & 0x3fff) + 1;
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
    throw fail('图片尺寸无效或超过 1 亿像素', 415, 'INVALID_IMAGE');
  }
  return { mimeType, width, height };
}

function clone(value) {
  return structuredClone(value);
}

// DSH v1 keeps one physical image per hash. Additional project bookmarks share its original.
const imageBookmarks = image => [image, ...(image.bookmarks || [])];
const bookmarkId = bookmark => bookmark.bookmarkId || bookmark.id;
function publicImage(bookmark) {
  const { bookmarks, bookmarkId: alternateId, ...asset } = bookmark;
  return { ...asset, id: alternateId || asset.id, kind: 'image' };
}

function validateIndex(value) {
  if (value?.version !== 1 || !Array.isArray(value.assets) || !Array.isArray(value.collections)) {
    throw fail('资产索引格式无效', 500, 'INVALID_INDEX');
  }
  try {
    const ids = new Set();
    for (const collection of value.collections) {
      validId(collection.id);
      cleanLabel(collection.name, '分组名', 120);
      if (typeof collection.createdAt !== 'string' || !Number.isFinite(Date.parse(collection.createdAt))) {
        throw new Error('invalid date');
      }
      if (ids.has(collection.id)) throw new Error('duplicate');
      ids.add(collection.id);
    }
    ids.clear();
    const hashes = new Set();
    for (const asset of value.assets) {
      validId(asset.id);
      cleanLabel(asset.name, '文件名');
      if (!Object.hasOwn(EXTENSIONS, asset.mimeType) || !/^[a-f0-9]{64}$/.test(asset.sha256) || !Number.isSafeInteger(asset.size) || asset.size <= 0) {
        throw new Error('invalid asset');
      }
      if (!Array.isArray(asset.tags) || !Array.isArray(asset.collectionIds)) throw new Error('invalid metadata');
      if (![asset.createdAt, asset.updatedAt].every((d) => typeof d === 'string' && Number.isFinite(Date.parse(d)))) {
        throw new Error('invalid date');
      }
      if (ids.has(asset.id) || hashes.has(asset.sha256)) throw new Error('duplicate');
      ids.add(asset.id);
      hashes.add(asset.sha256);
      if (asset.bookmarkId) {
        validId(asset.bookmarkId);
        if (ids.has(asset.bookmarkId)) throw new Error('duplicate');
        ids.add(asset.bookmarkId);
      }
      const scopes = new Set([asset.projectId || '']);
      for (const bookmark of asset.bookmarks || []) {
        validId(bookmark.id);
        if (ids.has(bookmark.id) || scopes.has(bookmark.projectId || '') ||
            bookmark.sha256 !== asset.sha256 || bookmark.mimeType !== asset.mimeType || bookmark.size !== asset.size) throw new Error('invalid bookmark');
        ids.add(bookmark.id);
        scopes.add(bookmark.projectId || '');
        cleanLabel(bookmark.name, '文件名');
        cleanLabels(bookmark.tags);
        cleanCollectionIds(bookmark.collectionIds, value);
      }
      cleanLabels(asset.tags);
      cleanCollectionIds(asset.collectionIds, value);
    }
  } catch {
    throw fail('资产索引损坏，原文件已保留，请检查或恢复索引', 500, 'INVALID_INDEX');
  }
  return value;
}

function validateDeliverablesIndex(value) {
  if (!value || value.version !== 1 || !Array.isArray(value.items)) {
    throw fail('产物索引格式无效', 500, 'INVALID_DELIVERABLE_INDEX');
  }
  return value;
}

export function resolveAssetLibraryDirectory({ userDir, userCfg = {}, env = process.env, homeDir = os.homedir() } = {}) {
  const expandHome = (raw) => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    if (trimmed === '~' || trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
      return path.resolve(homeDir, trimmed.slice(2));
    }
    return path.resolve(trimmed);
  };

  const envOverride = expandHome(env?.ISDOU_ASSET_LIBRARY_DATA_DIR);
  if (envOverride) {
    return { directory: envOverride, source: 'env', sharedWithDsh: false };
  }

  const cfgOverride = expandHome(userCfg?.assetLibraryDir);
  if (cfgOverride) {
    const dshBase = path.resolve(expandHome(env?.DSH_HOME) || path.join(homeDir, '.dsh'), 'plugin-data', 'isdou-asset-library');
    return {
      directory: cfgOverride,
      source: 'config',
      sharedWithDsh: cfgOverride === dshBase
    };
  }

  const dshRoot = expandHome(env?.DSH_HOME) || path.join(homeDir, '.dsh');
  const dshAssetDir = path.join(dshRoot, 'plugin-data', 'isdou-asset-library');
  if (fs.existsSync(path.join(dshAssetDir, 'index.json'))) {
    return { directory: dshAssetDir, source: 'dsh-shared', sharedWithDsh: true };
  }

  return {
    directory: path.join(path.resolve(userDir || process.cwd()), 'asset-library'),
    source: 'theme-user',
    sharedWithDsh: false
  };
}

export async function createAssetStore({ directory, maxFileBytes = MAX_IMAGE_BYTES, lockTimeoutMs = 5000 } = {}) {
  if (typeof directory !== 'string' || !directory.trim()) throw fail('必须指定资产库目录');
  if (!Number.isSafeInteger(maxFileBytes) || maxFileBytes <= 0) throw fail('文件大小上限无效');
  if (!Number.isSafeInteger(lockTimeoutMs) || lockTimeoutMs < 1 || lockTimeoutMs > 60_000) throw fail('锁等待超时参数无效');

  const root = path.resolve(directory);
  const originals = path.join(root, 'originals');
  const deliverablesDir = path.join(root, 'deliverables');
  const trash = path.join(root, 'trash');
  const thumbs = path.join(root, '.thumbs');
  const indexPath = path.join(root, 'index.json');
  const deliverablesIndexPath = path.join(root, 'deliverables.json');
  const lockDirectory = path.join(root, '.store-lock');
  const recoveryDirectory = path.join(root, '.store-lock-recovery');
  const localHost = hostname();

  await mkdir(originals, { recursive: true, mode: 0o700 });
  await mkdir(deliverablesDir, { recursive: true, mode: 0o700 });
  await mkdir(trash, { recursive: true, mode: 0o700 });
  await mkdir(thumbs, { recursive: true, mode: 0o700 });

  let state;
  let deliverablesState;

  const readJsonIndex = async (filePath, validator, fallback) => {
    try {
      return validator(JSON.parse(await readFile(filePath, 'utf8')));
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error instanceof SyntaxError ? fail('资产索引不是有效 JSON，原文件已保留', 500, 'INVALID_INDEX') : error;
      }
      return fallback();
    }
  };

  const readOwner = async (dir) => {
    try {
      const owner = JSON.parse(await readFile(path.join(dir, 'owner.json'), 'utf8'));
      return owner?.version === 1 && Number.isSafeInteger(owner.pid) && owner.pid > 0 && UUID_RE.test(owner.token) && typeof owner.hostname === 'string'
        ? owner
        : null;
    } catch (error) {
      if (['ENOENT', 'ENOTDIR'].includes(error.code) || error instanceof SyntaxError) return null;
      throw error;
    }
  };

  const claim = async (dir) => {
    try {
      await mkdir(dir, { mode: 0o700 });
    } catch (error) {
      if (error.code === 'EEXIST') return null;
      throw error;
    }
    const owner = { version: 1, pid: process.pid, token: randomUUID(), hostname: localHost };
    try {
      await writeFile(path.join(dir, 'owner.json'), JSON.stringify(owner), { flag: 'wx', mode: 0o600 });
      return owner;
    } catch (error) {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
      throw error;
    }
  };

  const release = async (dir, owner) => {
    if ((await readOwner(dir))?.token === owner.token) {
      await rm(dir, { recursive: true, force: true });
    }
  };

  const processIsDead = (owner) => {
    if (owner.hostname !== localHost) return false;
    try {
      process.kill(owner.pid, 0);
      return false;
    } catch (error) {
      return error.code === 'ESRCH';
    }
  };

  const recoverDeadLock = async () => {
    const observed = await readOwner(lockDirectory);
    if (!observed || !processIsDead(observed)) return;
    const recoveryOwner = await claim(recoveryDirectory);
    if (!recoveryOwner) return;
    try {
      const current = await readOwner(lockDirectory);
      if (!current || !processIsDead(current)) return;
      const stale = path.join(root, `.store-lock-stale-${current.token}-${randomUUID()}`);
      try {
        await rename(lockDirectory, stale);
      } catch (error) {
        if (error.code === 'ENOENT') return;
        throw error;
      }
      await rm(stale, { recursive: true, force: true });
    } finally {
      await release(recoveryDirectory, recoveryOwner);
    }
  };

  const acquire = async () => {
    const deadline = Date.now() + lockTimeoutMs;
    while (true) {
      const owner = await claim(lockDirectory);
      if (owner) return owner;
      await recoverDeadLock();
      if (Date.now() >= deadline) {
        throw fail('资产库正在被其他窗口使用，请稍后重试', 423, 'STORE_LOCK_TIMEOUT');
      }
      await delay(Math.min(25, deadline - Date.now()));
    }
  };

  let queue = Promise.resolve();
  const run = (operation) => {
    const result = queue.then(async () => {
      const owner = await acquire();
      try {
        state = await readJsonIndex(indexPath, validateIndex, () => ({ version: 1, assets: [], collections: [] }));
        deliverablesState = await readJsonIndex(deliverablesIndexPath, validateDeliverablesIndex, () => ({ version: 1, items: [] }));
        return await operation();
      } finally {
        await release(lockDirectory, owner);
      }
    });
    queue = result.catch(() => {});
    return result;
  };

  const assetPath = (asset) => path.join(originals, `${asset.id}.${EXTENSIONS[asset.mimeType]}`);
  const deliverablePath = (item) => path.join(deliverablesDir, `${item.id}.${DELIVERABLE_EXTS[item.kind] || 'txt'}`);

  const findImage = (id, index = state) => {
    validId(id);
    for (const original of index.assets) {
      const bookmark = imageBookmarks(original).find(item => bookmarkId(item) === id);
      if (bookmark) return { original, bookmark };
    }
    return null;
  };
  const findDeliverable = (id) => {
    validId(id);
    return deliverablesState.items.find((item) => item.id === id) || null;
  };
  const findAny = (id) => {
    const img = findImage(id);
    if (img) return { type: 'image', item: publicImage(img.bookmark), original: img.original };
    const deliv = findDeliverable(id);
    if (deliv) return { type: 'deliverable', item: deliv };
    throw fail('资产不存在', 404, 'ASSET_NOT_FOUND');
  };

  const saveAtomic = async (filePath, next) => {
    const temporary = path.join(root, `.tmp-${randomUUID()}.json`);
    try {
      await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
      await rename(temporary, filePath);
    } catch (error) {
      await unlink(temporary).catch(() => {});
      throw error;
    }
  };

  const saveImages = async (next) => {
    await saveAtomic(indexPath, next);
    state = next;
  };

  const saveDeliverables = async (next) => {
    await saveAtomic(deliverablesIndexPath, next);
    deliverablesState = next;
  };

  const readOriginalFileLocked = async (asset) => {
    const file = assetPath(asset);
    const changed = () => fail('资产原图已被外部修改或损坏，请重新导入', 409, 'ASSET_INTEGRITY_ERROR');
    let handle;
    try {
      if (asset.size > maxFileBytes) throw fail('资产原图超过当前文件大小上限', 413, 'FILE_TOO_LARGE');
      handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
      const before = await handle.stat();
      if (before.size > maxFileBytes) throw fail('资产原图超过当前文件大小上限', 413, 'FILE_TOO_LARGE');
      if (!before.isFile() || before.size !== asset.size) throw changed();
      const bytes = Buffer.alloc(asset.size);
      let offset = 0;
      while (offset < bytes.length) {
        const result = await handle.read(bytes, offset, bytes.length - offset, offset);
        if (!result.bytesRead) throw changed();
        offset += result.bytesRead;
      }
      const extra = await handle.read(Buffer.alloc(1), 0, 1, asset.size);
      const after = await handle.stat();
      if (extra.bytesRead || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs) {
        throw changed();
      }
      if (createHash('sha256').update(bytes).digest('hex') !== asset.sha256) throw changed();
      return { asset: clone(asset), bytes, path: file };
    } catch (error) {
      if (error.code === 'ENOENT') throw fail('资产原图不存在', 404, 'ASSET_FILE_NOT_FOUND');
      if (error.code === 'ELOOP') throw changed();
      throw error;
    } finally {
      await handle?.close();
    }
  };

  const normalizeEntry = (item, fallbackKind) => Object.assign({}, item, { kind: item.kind || fallbackKind });

  const countTrashFiles = async () => {
    try {
      const entries = await readdir(trash);
      let count = 0;
      for (const name of entries) {
        if (name.endsWith('.json') && UUID_RE.test(name.slice(0, -5))) count += 1;
      }
      return count;
    } catch {
      return 0;
    }
  };

  await run(() => {});

  return {
    directory: root,
    thumbsDirectory: thumbs,
    list({ search = '', collectionId = null, tag = null, projectId = null, scope = 'all', kind = 'all', offset = 0, limit = 200 } = {}) {
      return run(async () => {
        if (typeof search !== 'string' || search.length > 500) throw fail('搜索内容过长');
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000) throw fail('每次最多读取 1000 项资产');
        if (!Number.isSafeInteger(offset) || offset < 0) throw fail('分页起始位置无效');
        if (collectionId !== null) validId(collectionId);
        if (tag !== null && typeof tag !== 'string') throw fail('标签无效');

        const query = search.trim().toLocaleLowerCase();
        const cleanPid = cleanOptionalText(projectId, 120);
        const allItems = [
          ...state.assets.flatMap(image => imageBookmarks(image).map(publicImage)),
          ...deliverablesState.items.map((d) => normalizeEntry(d, d.kind || 'code'))
        ];

        const projectCountsMap = new Map();
        let totalGlobal = 0;
        let totalProject = 0;
        for (const item of allItems) {
          const itemPid = cleanOptionalText(item.projectId, 120);
          if (!itemPid) {
            totalGlobal += 1;
          } else {
            if (cleanPid && itemPid === cleanPid) totalProject += 1;
            const prev = projectCountsMap.get(itemPid) || {
              id: itemPid,
              name: cleanOptionalText(item.projectName, 120) || itemPid,
              count: 0
            };
            prev.count += 1;
            projectCountsMap.set(itemPid, prev);
          }
        }

        const filtered = allItems
          .filter((item) => {
            if (scope === 'project') {
              if (!cleanPid || cleanOptionalText(item.projectId, 120) !== cleanPid) return false;
            } else if (scope === 'global') {
              if (cleanOptionalText(item.projectId, 120)) return false;
            }
            if (kind === 'image' && item.kind !== 'image') return false;
            if (kind === 'deliverable' && item.kind === 'image') return false;
            if (collectionId && !(item.collectionIds || []).includes(collectionId)) return false;
            if (tag && !(item.tags || []).some((v) => v.toLocaleLowerCase() === tag.toLocaleLowerCase())) return false;
            const groupNames = (item.collectionIds || []).map((id) => state.collections.find((c) => c.id === id)?.name ?? '');
            return (
              !query ||
              [item.name, item.projectName || '', item.language || '', item.snippet || '', ...(item.tags || []), ...groupNames].some((v) =>
                String(v).toLocaleLowerCase().includes(query)
              )
            );
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));

        const totalTrash = await countTrashFiles();
        return {
          assets: clone(filtered.slice(offset, offset + limit)),
          collections: clone(state.collections),
          projects: Array.from(projectCountsMap.values()),
          counts: {
            totalAll: allItems.length,
            totalProject,
            totalGlobal,
            totalTrash
          },
          total: filtered.length,
          offset,
          limit
        };
      });
    },
    importAsset({ bytes, name, mimeType, tags = [], collectionIds: groups = [], projectId = '', projectName = '', sourceCid = '' } = {}) {
      return run(async () => {
        if (!Buffer.isBuffer(bytes) || !bytes.length) throw fail('请选择非空图片文件');
        if (bytes.length > maxFileBytes) throw fail(`单张图片不能超过 ${Math.ceil(maxFileBytes / 1024 / 1024)} MB`, 413, 'FILE_TOO_LARGE');
        const info = inspectImageBytes(bytes);
        if (mimeType !== undefined && mimeType !== '' && (typeof mimeType !== 'string' || mimeType.toLowerCase().split(';')[0].trim() !== info.mimeType)) {
          throw fail('文件类型与图片内容不一致', 415, 'MIME_MISMATCH');
        }
        const cleanName = cleanLabel(name, '文件名');
        const cleanTags = cleanLabels(tags);
        const cleanGroups = cleanCollectionIds(groups, state);
        const cleanPid = cleanOptionalText(projectId, 120);
        const cleanPname = cleanOptionalText(projectName, 120);
        const cleanCid = cleanOptionalText(sourceCid, 120);
        const sha256 = createHash('sha256').update(bytes).digest('hex');
        const next = clone(state);
        const original = next.assets.find(asset => asset.sha256 === sha256);
        const existing = original && imageBookmarks(original).find(item => (item.projectId || '') === cleanPid);
        if (existing) {
          existing.tags = cleanLabels([...new Set([...existing.tags, ...cleanTags])]);
          existing.collectionIds = [...new Set([...existing.collectionIds, ...cleanGroups])];
          if (cleanCid && !existing.sourceCid) existing.sourceCid = cleanCid;
          existing.updatedAt = new Date().toISOString();
          await saveImages(next);
          return clone(publicImage(existing));
        }
        const now = new Date().toISOString();
        const asset = {
          id: randomUUID(),
          name: cleanName,
          ...info,
          size: bytes.length,
          sha256,
          createdAt: now,
          updatedAt: now,
          tags: cleanTags,
          collectionIds: cleanGroups,
          ...(cleanPid ? { projectId: cleanPid, projectName: cleanPname || cleanPid } : {}),
          ...(cleanCid ? { sourceCid: cleanCid } : {})
        };
        if (original) {
          (original.bookmarks ||= []).push(asset);
          await saveImages(next);
          return clone(publicImage(asset));
        }
        const file = assetPath(asset);
        await writeFile(file, bytes, { flag: 'wx', mode: 0o600 });
        next.assets.push(asset);
        try {
          await saveImages(next);
        } catch (error) {
          await unlink(file).catch(() => {});
          throw error;
        }
        return clone(normalizeEntry(asset, 'image'));
      });
    },
    importDeliverable({ content, name, kind = 'code', language = '', tags = [], collectionIds: groups = [], projectId = '', projectName = '', sourceCid = '' } = {}) {
      return run(async () => {
        if (typeof content !== 'string' || !content.trim()) throw fail('产物内容不能为空');
        if (!Object.hasOwn(DELIVERABLE_EXTS, kind)) throw fail('不支持的产物类型');
        const bytes = Buffer.from(content, 'utf8');
        if (bytes.length > MAX_DELIVERABLE_BYTES) throw fail('产物文本超过 5 MB 上限', 413, 'FILE_TOO_LARGE');

        const cleanName = cleanLabel(name, '产物名称');
        const cleanLang = cleanOptionalText(language, 40).toLowerCase();
        const cleanTags = cleanLabels(tags);
        const cleanGroups = cleanCollectionIds(groups, state);
        const cleanPid = cleanOptionalText(projectId, 120);
        const cleanPname = cleanOptionalText(projectName, 120);
        const cleanCid = cleanOptionalText(sourceCid, 120);
        const sha256 = createHash('sha256').update(bytes).digest('hex');

        const next = clone(deliverablesState);
        const existing = next.items.find(item => item.sha256 === sha256 && item.kind === kind && (item.projectId || '') === cleanPid);
        if (existing) {
          existing.tags = cleanLabels([...new Set([...existing.tags, ...cleanTags])]);
          existing.collectionIds = [...new Set([...existing.collectionIds, ...cleanGroups])];
          existing.updatedAt = new Date().toISOString();
          await saveDeliverables(next);
          return clone(existing);
        }

        const now = new Date().toISOString();
        const item = {
          id: randomUUID(),
          kind,
          name: cleanName,
          language: cleanLang,
          size: bytes.length,
          sha256,
          snippet: content.trim().replace(/\s+/g, ' ').slice(0, 140),
          tags: cleanTags,
          collectionIds: cleanGroups,
          createdAt: now,
          updatedAt: now,
          ...(cleanPid ? { projectId: cleanPid, projectName: cleanPname || cleanPid } : {}),
          ...(cleanCid ? { sourceCid: cleanCid } : {})
        };
        const file = deliverablePath(item);
        await writeFile(file, bytes, { flag: 'wx', mode: 0o600 });
        next.items.push(item);
        try {
          await saveDeliverables(next);
        } catch (error) {
          await unlink(file).catch(() => {});
          throw error;
        }
        return clone(item);
      });
    },
    getAsset(id) {
      return run(() => {
        const found = findAny(id);
        return clone(normalizeEntry(found.item, found.type === 'image' ? 'image' : found.item.kind));
      });
    },
    readAsset(id) {
      return run(async () => {
        const img = findImage(id);
        if (!img) throw fail('资产原图不存在', 404, 'ASSET_FILE_NOT_FOUND');
        const read = await readOriginalFileLocked(img.original);
        return { ...read, asset: publicImage(img.bookmark) };
      });
    },
    readDeliverable(id) {
      return run(async () => {
        const deliv = findDeliverable(id);
        if (!deliv) throw fail('产物不存在', 404, 'ASSET_NOT_FOUND');
        const text = await readFile(deliverablePath(deliv), 'utf8');
        return { item: clone(deliv), text };
      });
    },
    updateAsset(id, updates = {}) {
      return run(async () => {
        if (!updates || typeof updates !== 'object' || Array.isArray(updates)) throw fail('资产更新内容无效');
        const found = findAny(id);
        if (found.type === 'image') {
          const next = clone(state);
          const { original, bookmark: asset } = findImage(id, next);
          if (Object.hasOwn(updates, 'name')) asset.name = cleanLabel(updates.name, '文件名');
          if (Object.hasOwn(updates, 'tags')) asset.tags = cleanLabels(updates.tags);
          if (Object.hasOwn(updates, 'collectionIds')) asset.collectionIds = cleanCollectionIds(updates.collectionIds, state);
          if (Object.hasOwn(updates, 'projectId')) {
            const pid = cleanOptionalText(updates.projectId, 120);
            if (imageBookmarks(original).some(other => other !== asset && (other.projectId || '') === pid)) {
              throw fail('目标项目已收藏这张图片', 409, 'BOOKMARK_EXISTS');
            }
            if (pid) {
              asset.projectId = pid;
              asset.projectName = cleanOptionalText(updates.projectName, 120) || pid;
            } else {
              delete asset.projectId;
              delete asset.projectName;
            }
          }
          asset.updatedAt = new Date().toISOString();
          await saveImages(next);
          return clone(publicImage(asset));
        }
        const next = clone(deliverablesState);
        const deliv = next.items.find((item) => item.id === id);
        if (Object.hasOwn(updates, 'name')) deliv.name = cleanLabel(updates.name, '产物名称');
        if (Object.hasOwn(updates, 'tags')) deliv.tags = cleanLabels(updates.tags);
        if (Object.hasOwn(updates, 'collectionIds')) deliv.collectionIds = cleanCollectionIds(updates.collectionIds, state);
        if (Object.hasOwn(updates, 'projectId')) {
          const pid = cleanOptionalText(updates.projectId, 120);
          if (next.items.some(other => other !== deliv && other.sha256 === deliv.sha256 && other.kind === deliv.kind && (other.projectId || '') === pid)) {
            throw fail('目标项目已收藏这份产物', 409, 'BOOKMARK_EXISTS');
          }
          if (pid) {
            deliv.projectId = pid;
            deliv.projectName = cleanOptionalText(updates.projectName, 120) || pid;
          } else {
            delete deliv.projectId;
            delete deliv.projectName;
          }
        }
        deliv.updatedAt = new Date().toISOString();
        await saveDeliverables(next);
        return clone(deliv);
      });
    },
    removeAsset(id) {
      return run(async () => {
        const found = findAny(id);
        if (found.type === 'image') {
          const asset = found.original;
          if (asset.bookmarks?.length) {
            const next = clone(state);
            const { original, bookmark } = findImage(id, next);
            if (bookmark === original) {
              const [promoted, ...rest] = original.bookmarks;
              next.assets[next.assets.indexOf(original)] = { ...promoted, id: original.id, bookmarkId: promoted.id, bookmarks: rest };
            } else {
              original.bookmarks = original.bookmarks.filter(b => b.id !== id);
            }
            await saveImages(next);
            await rm(path.join(thumbs, `${id}-${asset.sha256.slice(0, 12)}.jpg`), { force: true }).catch(() => {});
            return { removed: true };
          }
          const from = assetPath(asset);
          const destination = path.join(trash, path.basename(from));
          const metadata = path.join(trash, `${asset.id}.json`);
          await writeFile(metadata, `${JSON.stringify({ ...asset, deletedAt: new Date().toISOString() }, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
          try {
            await rename(from, destination);
          } catch (error) {
            await unlink(metadata).catch(() => {});
            if (error.code === 'ENOENT') throw fail('资产原图不存在', 404, 'ASSET_FILE_NOT_FOUND');
            throw error;
          }
          const next = clone(state);
          next.assets = next.assets.filter((item) => item.id !== asset.id);
          try {
            await saveImages(next);
          } catch (error) {
            await rename(destination, from);
            await unlink(metadata).catch(() => {});
            throw error;
          }
          await rm(path.join(thumbs, `${id}-${asset.sha256.slice(0, 12)}.jpg`), { force: true }).catch(() => {});
          return { removed: true };
        }
        const deliv = found.item;
        const from = deliverablePath(deliv);
        const destination = path.join(trash, path.basename(from));
        const metadata = path.join(trash, `${deliv.id}.json`);
        await writeFile(metadata, `${JSON.stringify({ ...deliv, deletedAt: new Date().toISOString() }, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
        try {
          await rename(from, destination);
        } catch (error) {
          await unlink(metadata).catch(() => {});
          if (error.code === 'ENOENT') throw fail('产物文件不存在', 404, 'ASSET_FILE_NOT_FOUND');
          throw error;
        }
        const next = clone(deliverablesState);
        next.items = next.items.filter((item) => item.id !== id);
        try {
          await saveDeliverables(next);
        } catch (error) {
          await rename(destination, from);
          await unlink(metadata).catch(() => {});
          throw error;
        }
        return { removed: true };
      });
    },
    removeAssets(ids = []) {
      return run(async () => {
        if (!Array.isArray(ids) || ids.length === 0) throw fail('请选择至少一项要删除的资产');
        if (ids.length > 500) throw fail('单次最多批量删除 500 项资产');
        const uniqueIds = [...new Set(ids.map((v) => validId(String(v))))];

        const nextImages = clone(state);
        const nextDelivs = clone(deliverablesState);
        let imagesDirty = false;
        let delivsDirty = false;
        const removedIds = [];
        const failed = [];
        const thumbsToRemove = [];

        for (const id of uniqueIds) {
          const imgHit = findImage(id, nextImages);
          if (imgHit) {
            const { original, bookmark } = imgHit;
            if (original.bookmarks?.length) {
              if (bookmark === original) {
                const [promoted, ...rest] = original.bookmarks;
                nextImages.assets[nextImages.assets.indexOf(original)] = {
                  ...promoted,
                  id: original.id,
                  bookmarkId: promoted.id,
                  bookmarks: rest
                };
              } else {
                original.bookmarks = original.bookmarks.filter((b) => b.id !== id);
              }
              imagesDirty = true;
              removedIds.push(id);
              thumbsToRemove.push(path.join(thumbs, `${id}-${original.sha256.slice(0, 12)}.jpg`));
              continue;
            }
            const from = assetPath(original);
            const destination = path.join(trash, path.basename(from));
            const metadata = path.join(trash, `${original.id}.json`);
            try {
              await writeFile(metadata, `${JSON.stringify({ ...original, deletedAt: new Date().toISOString() }, null, 2)}\n`, {
                flag: 'w',
                mode: 0o600
              });
              await rename(from, destination);
              nextImages.assets = nextImages.assets.filter((item) => item.id !== original.id);
              imagesDirty = true;
              removedIds.push(id);
              thumbsToRemove.push(path.join(thumbs, `${id}-${original.sha256.slice(0, 12)}.jpg`));
            } catch (err) {
              await unlink(metadata).catch(() => {});
              failed.push({ id, error: err?.code === 'ENOENT' ? '资产原图不存在' : err?.message || '移出失败' });
            }
            continue;
          }

          const dIdx = nextDelivs.items.findIndex((item) => item.id === id);
          if (dIdx >= 0) {
            const deliv = nextDelivs.items[dIdx];
            const from = deliverablePath(deliv);
            const destination = path.join(trash, path.basename(from));
            const metadata = path.join(trash, `${deliv.id}.json`);
            try {
              await writeFile(metadata, `${JSON.stringify({ ...deliv, deletedAt: new Date().toISOString() }, null, 2)}\n`, {
                flag: 'w',
                mode: 0o600
              });
              await rename(from, destination);
              nextDelivs.items.splice(dIdx, 1);
              delivsDirty = true;
              removedIds.push(id);
            } catch (err) {
              await unlink(metadata).catch(() => {});
              failed.push({ id, error: err?.code === 'ENOENT' ? '产物文件不存在' : err?.message || '移出失败' });
            }
            continue;
          }

          failed.push({ id, error: '资产不存在' });
        }

        if (imagesDirty) await saveImages(nextImages);
        if (delivsDirty) await saveDeliverables(nextDelivs);
        for (const thumbFile of thumbsToRemove) {
          await rm(thumbFile, { force: true }).catch(() => {});
        }
        return { removedIds, removedCount: removedIds.length, failed };
      });
    },
    listTrash() {
      return run(async () => {
        let entries = [];
        try {
          entries = await readdir(trash);
        } catch {
          return { items: [], count: 0, totalBytes: 0 };
        }
        const items = [];
        let totalBytes = 0;
        for (const name of entries) {
          if (!name.endsWith('.json')) continue;
          const id = name.slice(0, -5);
          if (!UUID_RE.test(id)) continue;
          try {
            const meta = JSON.parse(await readFile(path.join(trash, name), 'utf8'));
            if (!meta || meta.id !== id) continue;
            const isImage = Boolean(meta.mimeType && Object.hasOwn(EXTENSIONS, meta.mimeType));
            const ext = isImage ? EXTENSIONS[meta.mimeType] : DELIVERABLE_EXTS[meta.kind] || 'txt';
            const payloadFile = path.join(trash, `${id}.${ext}`);
            const st = await stat(payloadFile).catch(() => null);
            if (!st || !st.isFile()) continue;
            const size = Number(meta.size) || st.size;
            totalBytes += st.size;
            items.push({
              id,
              kind: isImage ? 'image' : meta.kind || 'code',
              name: meta.name || `${id}.${ext}`,
              mimeType: isImage ? meta.mimeType : '',
              language: meta.language || '',
              width: meta.width || 0,
              height: meta.height || 0,
              size,
              projectId: meta.projectId || '',
              projectName: meta.projectName || '',
              tags: Array.isArray(meta.tags) ? meta.tags : [],
              deletedAt: meta.deletedAt || meta.updatedAt || meta.createdAt || new Date(st.mtimeMs).toISOString()
            });
          } catch {}
        }
        items.sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt)) || a.id.localeCompare(b.id));
        return { items, count: items.length, totalBytes };
      });
    },
    restoreFromTrash(id) {
      return run(async () => {
        validId(id);
        const metaPath = path.join(trash, `${id}.json`);
        let meta;
        try {
          meta = JSON.parse(await readFile(metaPath, 'utf8'));
        } catch (err) {
          if (err?.code === 'ENOENT') throw fail('回收站中未找到该资产', 404, 'TRASH_ITEM_NOT_FOUND');
          throw fail('回收站元数据损坏', 500, 'INVALID_TRASH_META');
        }
        const isImage = Boolean(meta.mimeType && Object.hasOwn(EXTENSIONS, meta.mimeType));
        const validColIds = (Array.isArray(meta.collectionIds) ? meta.collectionIds : []).filter(
          (cid) => UUID_RE.test(cid) && state.collections.some((c) => c.id === cid)
        );
        const now = new Date().toISOString();

        if (isImage) {
          const ext = EXTENSIONS[meta.mimeType];
          const from = path.join(trash, `${meta.id}.${ext}`);
          const bytes = await readFile(from).catch((err) => {
            if (err?.code === 'ENOENT') throw fail('回收站原图文件已缺失', 404, 'ASSET_FILE_NOT_FOUND');
            throw err;
          });
          const sha256 = createHash('sha256').update(bytes).digest('hex');
          const next = clone(state);
          const cleanPid = cleanOptionalText(meta.projectId, 120);
          const cleanPname = cleanOptionalText(meta.projectName, 120);
          const cleanName = cleanLabel(meta.name || `${meta.id}.${ext}`, '文件名');
          const cleanTags = cleanLabels(Array.isArray(meta.tags) ? meta.tags : []);
          const existingOrig = next.assets.find((a) => a.sha256 === sha256);

          if (existingOrig) {
            const sameScope = imageBookmarks(existingOrig).find((bm) => (bm.projectId || '') === cleanPid);
            if (sameScope) {
              sameScope.tags = cleanLabels([...(sameScope.tags || []), ...cleanTags]);
              sameScope.collectionIds = [...new Set([...(sameScope.collectionIds || []), ...validColIds])];
              sameScope.updatedAt = now;
              await saveImages(next);
              await unlink(from).catch(() => {});
              await unlink(metaPath).catch(() => {});
              return { restored: true, deduplicated: true, asset: clone(publicImage(sameScope)) };
            }
            const bm = {
              id: randomUUID(),
              name: cleanName,
              mimeType: existingOrig.mimeType,
              width: existingOrig.width,
              height: existingOrig.height,
              size: existingOrig.size,
              sha256: existingOrig.sha256,
              createdAt: meta.createdAt || now,
              updatedAt: now,
              tags: cleanTags,
              collectionIds: validColIds,
              ...(cleanPid ? { projectId: cleanPid, projectName: cleanPname || cleanPid } : {})
            };
            (existingOrig.bookmarks ||= []).push(bm);
            await saveImages(next);
            await unlink(from).catch(() => {});
            await unlink(metaPath).catch(() => {});
            return { restored: true, deduplicated: true, asset: clone(publicImage(bm)) };
          }

          const info = inspectImageBytes(bytes);
          const destId = next.assets.some((a) => a.id === meta.id) ? randomUUID() : meta.id;
          const dest = path.join(originals, `${destId}.${EXTENSIONS[info.mimeType]}`);
          const restoredRecord = {
            id: destId,
            name: cleanName,
            ...info,
            size: bytes.length,
            sha256,
            createdAt: meta.createdAt || now,
            updatedAt: now,
            tags: cleanTags,
            collectionIds: validColIds,
            ...(cleanPid ? { projectId: cleanPid, projectName: cleanPname || cleanPid } : {}),
            ...(meta.sourceCid ? { sourceCid: cleanOptionalText(meta.sourceCid, 120) } : {})
          };
          await rename(from, dest);
          next.assets.push(restoredRecord);
          try {
            await saveImages(next);
          } catch (err) {
            await rename(dest, from).catch(() => {});
            throw err;
          }
          await unlink(metaPath).catch(() => {});
          return { restored: true, deduplicated: false, asset: clone(normalizeEntry(restoredRecord, 'image')) };
        }

        const kind = Object.hasOwn(DELIVERABLE_EXTS, meta.kind) ? meta.kind : 'code';
        const ext = DELIVERABLE_EXTS[kind];
        const from = path.join(trash, `${meta.id}.${ext}`);
        const text = await readFile(from, 'utf8').catch((err) => {
          if (err?.code === 'ENOENT') throw fail('回收站产物文件已缺失', 404, 'ASSET_FILE_NOT_FOUND');
          throw err;
        });
        const buf = Buffer.from(text, 'utf8');
        const sha256 = createHash('sha256').update(buf).digest('hex');
        const next = clone(deliverablesState);
        const cleanPid = cleanOptionalText(meta.projectId, 120);
        const cleanPname = cleanOptionalText(meta.projectName, 120);
        const cleanName = cleanLabel(meta.name || `${meta.id}.${ext}`, '产物名称');
        const cleanTags = cleanLabels(Array.isArray(meta.tags) ? meta.tags : []);
        const existing = next.items.find(
          (item) => item.sha256 === sha256 && item.kind === kind && (item.projectId || '') === cleanPid
        );
        if (existing) {
          existing.tags = cleanLabels([...(existing.tags || []), ...cleanTags]);
          existing.collectionIds = [...new Set([...(existing.collectionIds || []), ...validColIds])];
          existing.updatedAt = now;
          await saveDeliverables(next);
          await unlink(from).catch(() => {});
          await unlink(metaPath).catch(() => {});
          return { restored: true, deduplicated: true, asset: clone(existing) };
        }
        const destId = next.items.some((a) => a.id === meta.id) ? randomUUID() : meta.id;
        const dest = path.join(deliverablesDir, `${destId}.${ext}`);
        const restoredItem = {
          id: destId,
          kind,
          name: cleanName,
          language: cleanOptionalText(meta.language, 40).toLowerCase(),
          size: buf.length,
          sha256,
          snippet: meta.snippet || text.trim().replace(/\s+/g, ' ').slice(0, 140),
          tags: cleanTags,
          collectionIds: validColIds,
          createdAt: meta.createdAt || now,
          updatedAt: now,
          ...(cleanPid ? { projectId: cleanPid, projectName: cleanPname || cleanPid } : {}),
          ...(meta.sourceCid ? { sourceCid: cleanOptionalText(meta.sourceCid, 120) } : {})
        };
        await rename(from, dest);
        next.items.push(restoredItem);
        try {
          await saveDeliverables(next);
        } catch (err) {
          await rename(dest, from).catch(() => {});
          throw err;
        }
        await unlink(metaPath).catch(() => {});
        return { restored: true, deduplicated: false, asset: clone(restoredItem) };
      });
    },
    purgeTrashItem(id) {
      return run(async () => {
        validId(id);
        let entries = [];
        try {
          entries = await readdir(trash);
        } catch {
          return { removed: false, freedBytes: 0 };
        }
        let freedBytes = 0;
        let removedFiles = 0;
        const prefix = `${id}.`;
        for (const name of entries) {
          if (!name.startsWith(prefix)) continue;
          const filePath = path.join(trash, name);
          const st = await stat(filePath).catch(() => null);
          if (st?.isFile()) {
            freedBytes += st.size;
            await unlink(filePath).catch(() => {});
            removedFiles += 1;
          }
        }
        if (removedFiles === 0) throw fail('回收站中未找到该资产', 404, 'TRASH_ITEM_NOT_FOUND');
        return { removed: true, id, removedFiles, freedBytes };
      });
    },
    emptyTrash() {
      return run(async () => {
        let entries = [];
        try {
          entries = await readdir(trash);
        } catch {
          return { removedCount: 0, removedFiles: 0, freedBytes: 0 };
        }
        let removedCount = 0;
        let removedFiles = 0;
        let freedBytes = 0;
        for (const name of entries) {
          const filePath = path.join(trash, name);
          const st = await stat(filePath).catch(() => null);
          if (!st || !st.isFile()) continue;
          if (name.endsWith('.json') && UUID_RE.test(name.slice(0, -5))) {
            removedCount += 1;
          }
          freedBytes += st.size;
          await unlink(filePath).catch(() => {});
          removedFiles += 1;
        }
        return { removedCount, removedFiles, freedBytes };
      });
    },
    createCollection({ name } = {}) {
      return run(async () => {
        const cleanName = cleanLabel(name, '分组名', 120);
        if (state.collections.some((item) => item.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase())) {
          throw fail('已有同名分组', 409, 'COLLECTION_EXISTS');
        }
        const collection = { id: randomUUID(), name: cleanName, createdAt: new Date().toISOString() };
        const next = clone(state);
        next.collections.push(collection);
        await saveImages(next);
        return clone(collection);
      });
    },
    removeCollection(id) {
      return run(async () => {
        validId(id);
        if (!state.collections.some((item) => item.id === id)) throw fail('分组不存在', 404, 'COLLECTION_NOT_FOUND');
        const next = clone(state);
        next.collections = next.collections.filter((item) => item.id !== id);
        for (const asset of next.assets.flatMap(imageBookmarks)) {
          if (asset.collectionIds.includes(id)) {
            asset.collectionIds = asset.collectionIds.filter((value) => value !== id);
            asset.updatedAt = new Date().toISOString();
          }
        }
        await saveImages(next);

        const nextDelivs = clone(deliverablesState);
        let delivDirty = false;
        for (const item of nextDelivs.items) {
          if ((item.collectionIds || []).includes(id)) {
            item.collectionIds = item.collectionIds.filter((value) => value !== id);
            item.updatedAt = new Date().toISOString();
            delivDirty = true;
          }
        }
        if (delivDirty) await saveDeliverables(nextDelivs);
        return { removed: true };
      });
    }
  };
}

function decodeBase64Strict(raw, maxBytes) {
  if (typeof raw !== 'string' || !raw.length) throw fail('图片内容为空');
  if (raw.length > Math.ceil(maxBytes / 3) * 4 + 4) throw fail('图片超过 20 MB 上限', 413);
  const cleaned = raw.replace(/\s+/g, '');
  if (cleaned.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(cleaned)) throw fail('图片编码不正确');
  const bytes = Buffer.from(cleaned, 'base64');
  if (!bytes.length || bytes.length > maxBytes) throw fail('图片超过 20 MB 上限', 413);
  return bytes;
}

export function createAssetLibraryEngine({ userDir, getConfig = () => ({}) } = {}) {
  let cachedDir = '';
  let cachedSource = '';
  let cachedShared = false;
  let storePromise = null;
  const thumbInFlight = new Map();

  async function ensureStore() {
    const cfg = getConfig() || {};
    const resolved = resolveAssetLibraryDirectory({ userDir, userCfg: cfg });
    if (!storePromise || resolved.directory !== cachedDir) {
      cachedDir = resolved.directory;
      cachedSource = resolved.source;
      cachedShared = resolved.sharedWithDsh;
      storePromise = createAssetStore({ directory: resolved.directory });
    }
    const store = await storePromise;
    return { store, dir: cachedDir, source: cachedSource, sharedWithDsh: cachedShared };
  }

  async function ensureThumbnailBytes(store, asset, origBytes = null) {
    if (asset.size <= 120 * 1024) {
      const read = origBytes ? { bytes: origBytes, asset } : await store.readAsset(asset.id);
      return { bytes: read.bytes, mediaType: read.asset.mimeType };
    }
    const thumbFile = path.join(store.thumbsDirectory, `${asset.id}-${asset.sha256.slice(0, 12)}.jpg`);
    try {
      const cached = await readFile(thumbFile);
      if (cached.length > 0) return { bytes: cached, mediaType: 'image/jpeg' };
    } catch {}

    if (process.platform === 'darwin') {
      const key = `${asset.id}:${asset.sha256}`;
      if (!thumbInFlight.has(key)) {
        const job = (async () => {
          try {
            const read = origBytes ? { bytes: origBytes, asset } : await store.readAsset(asset.id);
            const srcPath = read.path || path.join(store.directory, 'originals', `${asset.id}.${EXTENSIONS[asset.mimeType]}`);
            const tmpOut = `${thumbFile}.${randomUUID()}.tmp.jpg`;
            await execFileAsync('/usr/bin/sips', ['-Z', '480', '-s', 'format', 'jpeg', '-s', 'formatOptions', '80', srcPath, '--out', tmpOut], { timeout: 8000 });
            await rename(tmpOut, thumbFile);
            return await readFile(thumbFile);
          } catch {
            return null;
          } finally {
            thumbInFlight.delete(key);
          }
        })();
        thumbInFlight.set(key, job);
      }
      const generated = await thumbInFlight.get(key);
      if (generated && generated.length > 0) {
        return { bytes: generated, mediaType: 'image/jpeg' };
      }
    }

    const read = origBytes ? { bytes: origBytes, asset } : await store.readAsset(asset.id);
    return { bytes: read.bytes, mediaType: read.asset.mimeType };
  }

  async function saveOptionalBrowserThumbnail(store, asset, thumbBase64) {
    if (typeof thumbBase64 !== 'string' || !thumbBase64.trim()) return;
    try {
      const bytes = decodeBase64Strict(thumbBase64, 512 * 1024);
      const info = inspectImageBytes(bytes);
      if (info.mimeType !== 'image/jpeg') return;
      const thumbFile = path.join(store.thumbsDirectory, `${asset.id}-${asset.sha256.slice(0, 12)}.jpg`);
      await writeFile(thumbFile, bytes, { mode: 0o600 }).catch(() => {});
    } catch {}
  }

  async function handleRequest(req = {}) {
    const action = String(req?.action || 'list').trim();
    if (action.startsWith('review.')) return reviewAction(path.join(userDir, '..', 'state'), req, inspectImageBytes);
    const { store, dir, source, sharedWithDsh } = await ensureStore();

    switch (action) {
      case 'info': {
        const listed = await store.list({
          projectId: req.projectId ? String(req.projectId) : null,
          scope: 'all',
          limit: 1,
          offset: 0
        });
        return { ok: true, directory: dir, source, sharedWithDsh, total: listed.total, counts: listed.counts };
      }
      case 'list': {
        const limit = Number.isFinite(Number(req.limit)) ? Math.min(1000, Math.max(1, Math.trunc(Number(req.limit)))) : 60;
        const offset = Number.isFinite(Number(req.offset)) ? Math.max(0, Math.trunc(Number(req.offset))) : 0;
        const res = await store.list({
          search: typeof req.search === 'string' ? req.search : '',
          collectionId: req.collectionId ? String(req.collectionId) : null,
          tag: req.tag ? String(req.tag) : null,
          projectId: req.projectId ? String(req.projectId) : null,
          scope: req.scope === 'project' || req.scope === 'global' ? req.scope : 'all',
          kind: req.kind === 'image' || req.kind === 'deliverable' ? req.kind : 'all',
          limit,
          offset
        });
        return { ok: true, directory: dir, sharedWithDsh, ...res };
      }
      case 'get': {
        const asset = await store.getAsset(String(req.id || ''));
        return { ok: true, asset };
      }
      case 'read': {
        const variant = req.variant === 'thumbnail' ? 'thumbnail' : 'original';
        const asset = await store.getAsset(String(req.id || ''));
        if (asset.kind !== 'image') {
          const read = await store.readDeliverable(asset.id);
          return {
            ok: true,
            id: read.item.id,
            kind: read.item.kind,
            name: read.item.name,
            language: read.item.language,
            size: read.item.size,
            text: read.text
          };
        }
        if (variant === 'thumbnail') {
          const thumb = await ensureThumbnailBytes(store, asset);
          return {
            ok: true,
            id: asset.id,
            kind: 'image',
            name: asset.name,
            mimeType: thumb.mediaType,
            origMimeType: asset.mimeType,
            width: asset.width,
            height: asset.height,
            size: asset.size,
            dataUrl: `data:${thumb.mediaType};base64,${thumb.bytes.toString('base64')}`
          };
        }
        const read = await store.readAsset(asset.id);
        return {
          ok: true,
          id: read.asset.id,
          kind: 'image',
          name: read.asset.name,
          mimeType: read.asset.mimeType,
          width: read.asset.width,
          height: read.asset.height,
          size: read.asset.size,
          dataUrl: `data:${read.asset.mimeType};base64,${read.bytes.toString('base64')}`
        };
      }
      case 'import': {
        const bytes = decodeBase64Strict(req.base64, MAX_IMAGE_BYTES);
        const imported = await store.importAsset({
          bytes,
          name: String(req.name || 'image.png'),
          mimeType: req.mimeType ? String(req.mimeType) : undefined,
          tags: Array.isArray(req.tags) ? req.tags : [],
          collectionIds: Array.isArray(req.collectionIds) ? req.collectionIds : [],
          projectId: req.projectId ? String(req.projectId) : '',
          projectName: req.projectName ? String(req.projectName) : '',
          sourceCid: req.sourceCid ? String(req.sourceCid) : ''
        });
        if (req.thumbBase64) {
          await saveOptionalBrowserThumbnail(store, imported, req.thumbBase64);
        }
        return { ok: true, asset: imported };
      }
      case 'importDeliverable': {
        const imported = await store.importDeliverable({
          content: String(req.content || ''),
          name: String(req.name || 'snippet'),
          kind: String(req.kind || 'code'),
          language: req.language ? String(req.language) : '',
          tags: Array.isArray(req.tags) ? req.tags : [],
          collectionIds: Array.isArray(req.collectionIds) ? req.collectionIds : [],
          projectId: req.projectId ? String(req.projectId) : '',
          projectName: req.projectName ? String(req.projectName) : '',
          sourceCid: req.sourceCid ? String(req.sourceCid) : ''
        });
        return { ok: true, asset: imported };
      }
      case 'update': {
        const updates = {};
        for (const k of ['name', 'tags', 'collectionIds', 'projectId', 'projectName']) {
          if (Object.hasOwn(req, k)) updates[k] = req[k];
        }
        const asset = await store.updateAsset(String(req.id || ''), updates);
        return { ok: true, asset };
      }
      case 'remove': {
        await store.removeAsset(String(req.id || ''));
        return { ok: true, removed: true };
      }
      case 'removeBatch': {
        const res = await store.removeAssets(Array.isArray(req.ids) ? req.ids : []);
        return { ok: true, ...res };
      }
      case 'trash.list': {
        const res = await store.listTrash();
        return { ok: true, ...res };
      }
      case 'trash.restore': {
        const res = await store.restoreFromTrash(String(req.id || ''));
        return { ok: true, ...res };
      }
      case 'trash.purge': {
        const res = await store.purgeTrashItem(String(req.id || ''));
        return { ok: true, ...res };
      }
      case 'trash.empty': {
        const res = await store.emptyTrash();
        return { ok: true, ...res };
      }
      case 'collection.create': {
        const collection = await store.createCollection({ name: String(req.name || '') });
        return { ok: true, collection };
      }
      case 'collection.remove': {
        await store.removeCollection(String(req.id || ''));
        return { ok: true, removed: true };
      }
      default:
        throw fail(`未知的资产库操作: ${action}`);
    }
  }

  return {
    handleRequest,
    ensureStore
  };
}
