/**
 * core/daemon/companion.mjs — 小豆工作台伴侣资产管理与 Codex 宠物包兼容引擎
 *
 * - 内置 13 款「小豆换图标」原创伴侣（默认：像素风 xiaodou-claude-code 多状态精灵表）
 * - 自动扫描 user/pets/<id>/ 与本机 ~/.codex/pets/<id>/，原生兼容 Codex pet.json (v1 8×9 / v2 8×11)
 * - 严格执行目录边界校验、文件头魔数验证与体积上限保护
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stripUtf8Bom } from '../shared.mjs';
import { BUILTIN_COMPANIONS, DEFAULT_COMPANION_ID } from './companion-assets.mjs';

const MAX_EXTERNAL_SPRITE_BYTES = 4 * 1024 * 1024;

export const CODEX_STANDARD_ANIMATIONS = Object.freeze({
  idle: { row: 0, frames: 6, fps: 6 },
  'running-right': { row: 1, frames: 8, fps: 11 },
  'running-left': { row: 2, frames: 8, fps: 11 },
  waving: { row: 3, frames: 4, fps: 7 },
  jumping: { row: 4, frames: 5, fps: 10 },
  failed: { row: 5, frames: 8, fps: 8 },
  waiting: { row: 6, frames: 6, fps: 6 },
  running: { row: 7, frames: 6, fps: 9 },
  review: { row: 8, frames: 6, fps: 9 }
});

const BUILTIN_BY_ID = new Map(BUILTIN_COMPANIONS.map((item) => [item.id, item]));

function detectImageMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return '';
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return 'image/gif';
  }
  return '';
}

function readSafeImageDataUrl(baseDirReal, relFile) {
  const cleanRel = String(relFile || '').trim();
  if (!cleanRel || path.isAbsolute(cleanRel)) return '';
  const candidate = path.resolve(baseDirReal, cleanRel);
  let targetReal;
  try {
    targetReal = fs.realpathSync(candidate);
  } catch {
    return '';
  }
  const relBack = path.relative(baseDirReal, targetReal);
  if (!relBack || relBack.startsWith('..') || path.isAbsolute(relBack)) return '';

  let st;
  try {
    st = fs.statSync(targetReal);
  } catch {
    return '';
  }
  if (!st.isFile() || st.size <= 0 || st.size > MAX_EXTERNAL_SPRITE_BYTES) return '';

  let buf;
  try {
    buf = fs.readFileSync(targetReal);
  } catch {
    return '';
  }
  const mime = detectImageMime(buf);
  if (!mime) return '';
  return `data:${mime};base64,${buf.toString('base64')}`;
}

function sanitizeSafeId(raw) {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function scanExternalPetsRoot(rootDir, sourceKind, outList, seenIds) {
  if (!rootDir || !fs.existsSync(rootDir)) return;
  let entries = [];
  try {
    entries = fs.readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return;
  }

  const sorted = entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));

  for (const dirName of sorted) {
    const petDir = path.join(rootDir, dirName);
    let petDirReal;
    try {
      petDirReal = fs.realpathSync(petDir);
    } catch {
      continue;
    }

    let manifest = {};
    const manifestPath = path.join(petDirReal, 'pet.json');
    if (fs.existsSync(manifestPath)) {
      try {
        const parsed = JSON.parse(stripUtf8Bom(fs.readFileSync(manifestPath, 'utf8')));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) manifest = parsed;
      } catch {
        continue;
      }
    }

    const baseId = sanitizeSafeId(manifest.id || dirName);
    if (!baseId) continue;
    const qualifiedId = `${sourceKind}:${baseId}`;
    if (seenIds.has(qualifiedId)) continue;

    const displayName =
      typeof manifest.displayName === 'string' && manifest.displayName.trim()
        ? manifest.displayName.trim().slice(0, 48)
        : typeof manifest.name === 'string' && manifest.name.trim()
          ? manifest.name.trim().slice(0, 48)
          : baseId;
    const subtitle =
      typeof manifest.description === 'string' && manifest.description.trim()
        ? manifest.description.trim().slice(0, 72)
        : sourceKind === 'codex'
          ? '来自 ~/.codex/pets 像素伴侣'
          : '本地自定义伴侣 (user/pets)';

    const spriteRel =
      typeof manifest.spritesheetPath === 'string' && manifest.spritesheetPath.trim()
        ? manifest.spritesheetPath.trim()
        : fs.existsSync(path.join(petDirReal, 'spritesheet.webp'))
          ? 'spritesheet.webp'
          : fs.existsSync(path.join(petDirReal, 'spritesheet.png'))
            ? 'spritesheet.png'
            : '';

    if (spriteRel) {
      const sheetUrl = readSafeImageDataUrl(petDirReal, spriteRel);
      if (!sheetUrl) continue;
      const spriteVer = Number(manifest.spriteVersionNumber) === 2 ? 2 : 1;
      const rows = Number(manifest.rows) >= 9 ? Math.min(16, Math.floor(Number(manifest.rows))) : spriteVer === 2 ? 11 : 9;
      const columns = Number(manifest.columns) >= 1 ? Math.min(16, Math.floor(Number(manifest.columns))) : 8;
      const cellWidth = Number(manifest.cellWidth) > 0 ? Math.floor(Number(manifest.cellWidth)) : 192;
      const cellHeight = Number(manifest.cellHeight) > 0 ? Math.floor(Number(manifest.cellHeight)) : 208;
      seenIds.add(qualifiedId);
      outList.push({
        id: qualifiedId,
        name: displayName,
        subtitle,
        source: sourceKind,
        renderMode: 'sprite',
        trait: 'codex-sprite',
        previewUrl: '',
        spritesheetUrl: sheetUrl,
        cellWidth,
        cellHeight,
        columns,
        rows,
        animations: CODEX_STANDARD_ANIMATIONS
      });
      continue;
    }

    const singleCandidates = [manifest.imagePath, 'pet.webp', 'pet.png', 'icon.webp', 'icon.png'].filter(
      (x) => typeof x === 'string' && x.trim()
    );
    for (const rel of singleCandidates) {
      const imgUrl = readSafeImageDataUrl(petDirReal, rel);
      if (imgUrl) {
        seenIds.add(qualifiedId);
        outList.push({
          id: qualifiedId,
          name: displayName,
          subtitle,
          source: sourceKind,
          renderMode: 'jelly',
          trait: 'custom-jelly',
          previewUrl: imgUrl,
          imageUrl: imgUrl
        });
        break;
      }
    }
  }
}

export function discoverAllCompanions({ userDir = '', codexPetsDir = null } = {}) {
  const list = BUILTIN_COMPANIONS.map((item) => ({ ...item }));
  const seenIds = new Set(list.map((x) => x.id));

  if (userDir) {
    scanExternalPetsRoot(path.join(userDir, 'pets'), 'user', list, seenIds);
  }
  const effectiveCodexDir =
    codexPetsDir !== null && codexPetsDir !== undefined
      ? codexPetsDir
      : path.join(os.homedir(), '.codex', 'pets');
  if (effectiveCodexDir) {
    scanExternalPetsRoot(effectiveCodexDir, 'codex', list, seenIds);
  }
  return list;
}

export function normalizeCompanionId(rawId) {
  const s = String(rawId || '').trim();
  return s || DEFAULT_COMPANION_ID;
}

export function normalizeCompanionOffset(rawVal) {
  const n = Number(rawVal);
  if (!Number.isFinite(n)) return 0.88;
  return Math.min(0.95, Math.max(0.05, Math.round(n * 1000) / 1000));
}

export function resolveActiveCompanion({ userDir = '', companionId = '', codexPetsDir = null } = {}) {
  const wanted = normalizeCompanionId(companionId);
  if (BUILTIN_BY_ID.has(wanted)) {
    return BUILTIN_BY_ID.get(wanted);
  }
  const all = discoverAllCompanions({ userDir, codexPetsDir });
  return all.find((x) => x.id === wanted) || BUILTIN_BY_ID.get(DEFAULT_COMPANION_ID) || BUILTIN_COMPANIONS[0];
}

export function buildCompanionCatalogSummary({ userDir = '', companionId = '', codexPetsDir = null } = {}) {
  const all = discoverAllCompanions({ userDir, codexPetsDir });
  const active =
    all.find((x) => x.id === normalizeCompanionId(companionId)) ||
    all.find((x) => x.id === DEFAULT_COMPANION_ID) ||
    all[0];
  return {
    activeId: active ? active.id : DEFAULT_COMPANION_ID,
    items: all.map((item) => ({
      id: item.id,
      name: item.name,
      subtitle: item.subtitle,
      source: item.source,
      renderMode: item.renderMode,
      trait: item.trait || '',
      previewUrl: item.previewUrl || '',
      spritesheetUrl: item.previewUrl ? '' : item.spritesheetUrl || '',
      columns: item.columns || 8,
      rows: item.rows || 9
    }))
  };
}
