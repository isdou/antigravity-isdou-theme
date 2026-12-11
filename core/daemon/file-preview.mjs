/**
 * core/daemon/file-preview.mjs — 右侧文件原地渲染预览引擎
 *
 * 职责：
 * - 安全解析并读取本地可渲染文件（HTML / SVG / Markdown）
 * - 为 HTML 自动内联同目录相对路径的 CSS / JS / 图片等静态资源，确保在沙盒 iframe.srcdoc 下完整呈现
 * - 为 Markdown 自动内联相对路径本地图片（转为 data URI）
 * - 提供轻量 stat 变更检测（mtimeMs），支撑对话流修改文件后的自动热刷新
 * - 提供外部默认应用/浏览器打开能力（openExternal）
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { stripUtf8Bom } from '../shared.mjs';

const MAX_MAIN_FILE_BYTES = 32 * 1024 * 1024;
const MAX_FORCE_FILE_BYTES = 128 * 1024 * 1024;
const MAX_INLINE_ASSET_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL_INLINE_BYTES = 24 * 1024 * 1024;
const MAX_SEARCH_DEPTH = 4;
const MAX_SEARCH_NODES = 400;

const IGNORED_SEARCH_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.nuxt',
  '.turbo',
  '.cache',
  'dist',
  'build',
  'out',
  'coverage',
  '.venv',
  'venv',
  '__pycache__',
  'target',
  '.idea',
  '.vscode'
]);

const MIME_MAP = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.json': 'application/json'
};

/**
 * 根据文件名或路径识别可渲染类型
 * @param {string} filePath
 * @returns {'html'|'svg'|'markdown'|null}
 */
export function detectPreviewKind(filePath) {
  const clean = String(filePath || '')
    .trim()
    .split(/[?#]/)[0]
    .toLowerCase();
  if (!clean) return null;
  if (clean.endsWith('.html') || clean.endsWith('.htm')) return 'html';
  if (clean.endsWith('.svg')) return 'svg';
  if (clean.endsWith('.md') || clean.endsWith('.markdown') || clean.endsWith('.mdx')) return 'markdown';
  return null;
}

/**
 * 归一化 file:// URL 或带引号/行号后缀的路径字符串
 */
export function normalizeCandidatePath(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  if (/^file:\/\//i.test(s)) {
    try {
      s = fileURLToPath(s.split(/[?#]/)[0]);
    } catch {
      s = decodeURIComponent(s.replace(/^file:\/\//i, '').split(/[?#]/)[0]);
    }
  } else {
    s = s.split(/[?#]/)[0];
  }
  // 去掉类似 foo.html:12 或 foo.html#L10-L20 的行列后缀
  s = s.replace(/:(\d+)(?::(\d+))?$/, '');
  if (s.startsWith('~/') || s === '~') {
    s = path.join(os.homedir(), s.slice(1));
  }
  return s.trim();
}

function isExternalUrl(ref) {
  const s = String(ref || '').trim();
  if (!s) return true;
  if (s.startsWith('#') || s.startsWith('//')) return true;
  if (/^(?:https?|data|blob|mailto|tel|javascript|about|chrome|vscode-file|plugin):/i.test(s)) return true;
  return false;
}

function getMimeType(filePath) {
  const ext = path.extname(String(filePath || '')).toLowerCase();
  return MIME_MAP[ext] || 'application/octet-stream';
}

function resolveLocalAssetPath(baseDir, ref) {
  const cleanRef = String(ref || '').trim().split(/[?#]/)[0];
  if (!cleanRef || isExternalUrl(cleanRef)) return null;
  let decoded = cleanRef;
  try {
    decoded = decodeURIComponent(cleanRef);
  } catch {}
  // 根相对路径（/foo/bar.png）不直接跳到系统根目录，先尝试相对 baseDir 解析
  const candidate = decoded.startsWith('/')
    ? path.resolve(baseDir, decoded.replace(/^\/+/, ''))
    : path.resolve(baseDir, decoded);
  try {
    const st = fs.statSync(candidate);
    if (st.isFile()) return candidate;
  } catch {}
  return null;
}

function readAssetAsDataUri(filePath, budget) {
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size <= 0 || st.size > MAX_INLINE_ASSET_BYTES) return null;
    if (budget.used + st.size > MAX_TOTAL_INLINE_BYTES) return null;
    const buf = fs.readFileSync(filePath);
    budget.used += buf.length;
    const mime = getMimeType(filePath);
    if (mime === 'image/svg+xml') {
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buf.toString('utf8'))}`;
    }
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

function inlineCssUrls(cssText, cssDir, budget) {
  return String(cssText || '').replace(
    /url\(\s*(['"]?)(?!(?:https?:|data:|blob:|#|\/\/))([^)'"]+)\1\s*\)/gi,
    (match, quote, ref) => {
      if (isExternalUrl(ref)) return match;
      const assetPath = resolveLocalAssetPath(cssDir, ref);
      if (!assetPath) return match;
      const dataUri = readAssetAsDataUri(assetPath, budget);
      if (!dataUri) return match;
      return `url("${dataUri}")`;
    }
  );
}

/**
 * 将 HTML 中同目录/相对路径的 CSS、JS、图片等静态资源内联，
 * 使本地多文件 HTML 在沙盒 iframe.srcdoc 中也能完整渲染且不裂图。
 */
export function inlineHtmlLocalAssets(htmlText, htmlFilePath) {
  const baseDir = path.dirname(htmlFilePath);
  const budget = { used: 0 };
  let out = String(htmlText || '');

  // 1. 内联 <link rel="stylesheet" href="...">
  out = out.replace(/<link\b([^>]*?)>/gi, (tag, attrs) => {
    const relMatch = attrs.match(/\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const relVal = (relMatch?.[1] ?? relMatch?.[2] ?? relMatch?.[3] ?? '').toLowerCase();
    if (!relVal.split(/\s+/).includes('stylesheet')) return tag;

    const hrefMatch = attrs.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const href = hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? '';
    if (!href || isExternalUrl(href)) return tag;

    const cssPath = resolveLocalAssetPath(baseDir, href);
    if (!cssPath) return tag;
    try {
      const st = fs.statSync(cssPath);
      if (!st.isFile() || st.size > MAX_INLINE_ASSET_BYTES || budget.used + st.size > MAX_TOTAL_INLINE_BYTES) {
        return tag;
      }
      const rawCss = stripUtf8Bom(fs.readFileSync(cssPath, 'utf8'));
      budget.used += st.size;
      const inlinedCss = inlineCssUrls(rawCss, path.dirname(cssPath), budget).replace(/<\/style/gi, '<\\/style');
      return `<style data-isdou-inlined="${href.replace(/"/g, '&quot;')}">\n${inlinedCss}\n</style>`;
    } catch {
      return tag;
    }
  });

  // 2. 内联 <style> 内的相对 url(...)
  out = out.replace(/<style(\b[^>]*)>([\s\S]*?)<\/style>/gi, (match, attrs, body) => {
    const nextBody = inlineCssUrls(body, baseDir, budget);
    return `<style${attrs}>${nextBody}</style>`;
  });

  // 3. 内联 <script src="..."></script>
  out = out.replace(/<script\b([^>]*?)><\/script>/gi, (tag, attrs) => {
    const srcMatch = attrs.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const src = srcMatch?.[1] ?? srcMatch?.[2] ?? srcMatch?.[3] ?? '';
    if (!src || isExternalUrl(src)) return tag;

    const jsPath = resolveLocalAssetPath(baseDir, src);
    if (!jsPath) return tag;
    try {
      const st = fs.statSync(jsPath);
      if (!st.isFile() || st.size > MAX_INLINE_ASSET_BYTES || budget.used + st.size > MAX_TOTAL_INLINE_BYTES) {
        return tag;
      }
      const rawJs = stripUtf8Bom(fs.readFileSync(jsPath, 'utf8')).replace(/<\/script/gi, '<\\/script');
      budget.used += st.size;
      const cleanAttrs = attrs
        .replace(/\bsrc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i, '')
        .trim();
      const attrPart = cleanAttrs ? ` ${cleanAttrs}` : '';
      return `<script${attrPart} data-isdou-inlined="${src.replace(/"/g, '&quot;')}">\n${rawJs}\n</script>`;
    } catch {
      return tag;
    }
  });

  // 4. 内联 <img src="..."> / <source src="..."> / <video poster="...">（直接跳过 data:/http: 等大串或外链）
  out = out.replace(
    /(<(?:img|source|video)\b[^>]*?\b(?:src|poster)\s*=\s*)(?:"(?!(?:https?:|data:|blob:|#|\/\/))([^"]*)"|'(?!(?:https?:|data:|blob:|#|\/\/))([^']*)')/gi,
    (match, prefix, dq, sq) => {
      const ref = dq ?? sq ?? '';
      if (!ref || isExternalUrl(ref)) return match;
      const assetPath = resolveLocalAssetPath(baseDir, ref);
      if (!assetPath) return match;
      const dataUri = readAssetAsDataUri(assetPath, budget);
      if (!dataUri) return match;
      return `${prefix}"${dataUri}"`;
    }
  );

  // 5. 内联内联 style 属性中的 url(...)
  out = out.replace(
    /(\bstyle\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi,
    (match, prefix, dq, sq) => {
      const styleVal = dq ?? sq ?? '';
      if (!/url\(/i.test(styleVal)) return match;
      const quote = dq !== undefined ? '"' : "'";
      const nextStyle = inlineCssUrls(styleVal, baseDir, budget);
      return `${prefix}${quote}${nextStyle}${quote}`;
    }
  );

  return out;
}

/**
 * 收集 Markdown 中引用的本地相对图片并转为 data URI 映射表，供前端渲染器替换
 */
export function collectMarkdownLocalImages(mdText, mdFilePath) {
  const baseDir = path.dirname(mdFilePath);
  const budget = { used: 0 };
  const imageMap = {};
  const refs = new Set();

  // ![alt](path "title")
  const mdImgRe = /!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g;
  let m;
  while ((m = mdImgRe.exec(String(mdText || ''))) !== null) {
    if (m[1]) refs.add(m[1]);
  }
  // <img src="path">
  const htmlImgRe = /<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  while ((m = htmlImgRe.exec(String(mdText || ''))) !== null) {
    const ref = m[1] ?? m[2];
    if (ref) refs.add(ref);
  }

  for (const ref of refs) {
    if (isExternalUrl(ref)) continue;
    const assetPath = resolveLocalAssetPath(baseDir, ref);
    if (!assetPath) continue;
    const dataUri = readAssetAsDataUri(assetPath, budget);
    if (dataUri) imageMap[ref] = dataUri;
  }
  return imageMap;
}

function collectDefaultProjectRoots(projectName, projectPath) {
  const roots = [];
  const pushUnique = (dir) => {
    if (!dir) return;
    const resolved = path.resolve(dir);
    if (roots.includes(resolved)) return;
    try {
      if (fs.statSync(resolved).isDirectory()) roots.push(resolved);
    } catch {}
  };

  if (projectPath) pushUnique(normalizeCandidatePath(projectPath));

  const home = os.homedir();
  const cleanName = String(projectName || '').trim();
  if (cleanName && !cleanName.includes('/') && !cleanName.includes('\\') && cleanName !== '..') {
    const bases = [
      path.join(home, 'Desktop', 'Gemini'),
      path.join(home, 'Desktop'),
      path.join(home, 'Projects'),
      path.join(home, 'Documents'),
      path.join(home, 'Code'),
      path.join(home, 'Workspace'),
      path.join(home, 'dev'),
      home
    ];
    for (const base of bases) {
      pushUnique(path.join(base, cleanName));
    }
  }
  return roots;
}

function searchFileInRoot(rootDir, targetRelOrName) {
  const normalizedTarget = String(targetRelOrName || '')
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .trim();
  if (!normalizedTarget) return null;

  // 1. 直接拼接尝试
  const direct = path.resolve(rootDir, normalizedTarget);
  if (direct.startsWith(rootDir + path.sep) || direct === rootDir) {
    try {
      if (fs.statSync(direct).isFile()) return direct;
    } catch {}
  }

  // 2. 浅层广度优先匹配（按后缀路径或纯文件名）
  const wantSuffix = '/' + normalizedTarget.toLowerCase();
  const wantBase = path.basename(normalizedTarget).toLowerCase();
  const queue = [{ dir: rootDir, depth: 0 }];
  let visited = 0;
  let basenameFallback = null;

  while (queue.length > 0 && visited < MAX_SEARCH_NODES) {
    const { dir, depth } = queue.shift();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      visited += 1;
      if (visited > MAX_SEARCH_NODES) break;
      if (ent.name.startsWith('.') && ent.name !== '.github') continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (depth < MAX_SEARCH_DEPTH && !IGNORED_SEARCH_DIRS.has(ent.name)) {
          queue.push({ dir: full, depth: depth + 1 });
        }
        continue;
      }
      if (!ent.isFile()) continue;
      const relUnix = '/' + path.relative(rootDir, full).replace(/\\/g, '/').toLowerCase();
      if (relUnix.endsWith(wantSuffix)) {
        return full;
      }
      if (!basenameFallback && ent.name.toLowerCase() === wantBase) {
        basenameFallback = full;
      }
    }
  }

  return basenameFallback;
}

/**
 * 解析待预览文件的真实本地路径
 */
export function resolvePreviewFilePath({
  filePath = '',
  relativePath = '',
  fileName = '',
  projectName = '',
  projectPath = '',
  extraRoots = []
} = {}) {
  const direct = normalizeCandidatePath(filePath);
  if (direct && path.isAbsolute(direct)) {
    try {
      if (fs.statSync(direct).isFile()) return direct;
    } catch {}
  }

  const candidates = [
    normalizeCandidatePath(relativePath),
    normalizeCandidatePath(filePath),
    normalizeCandidatePath(fileName)
  ].filter(Boolean);

  if (candidates.length === 0) return null;

  const roots = [
    ...(Array.isArray(extraRoots) ? extraRoots : []).map(normalizeCandidatePath).filter(Boolean),
    ...collectDefaultProjectRoots(projectName, projectPath)
  ];

  const seenRoots = new Set();
  for (const r of roots) {
    const absRoot = path.resolve(r);
    if (seenRoots.has(absRoot)) continue;
    seenRoots.add(absRoot);
    for (const cand of candidates) {
      const hit = searchFileInRoot(absRoot, cand);
      if (hit) return hit;
    }
  }

  return null;
}

function openWithSystemDefault(targetPath) {
  return new Promise((resolve) => {
    try {
      let cmd;
      let args;
      if (process.platform === 'darwin') {
        cmd = 'open';
        args = [targetPath];
      } else if (process.platform === 'win32') {
        cmd = 'cmd';
        args = ['/c', 'start', '', targetPath];
      } else {
        cmd = 'xdg-open';
        args = [targetPath];
      }
      const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
      child.unref();
      resolve({ ok: true });
    } catch (err) {
      resolve({ ok: false, error: err?.message || String(err) });
    }
  });
}

/**
 * 创建右侧文件渲染预览守护进程引擎
 */
export function createFilePreviewEngine({ extraRoots = [] } = {}) {
  async function handleRequest(req = {}) {
    const action = String(req?.action || 'read').trim();

    if (action === 'stat') {
      const resolved = resolvePreviewFilePath({
        filePath: req.filePath,
        relativePath: req.relativePath,
        fileName: req.fileName,
        projectName: req.projectName,
        projectPath: req.projectPath,
        extraRoots
      });
      if (!resolved) return { ok: true, exists: false };
      try {
        const st = fs.statSync(resolved);
        return {
          ok: true,
          exists: st.isFile(),
          path: resolved,
          mtimeMs: Math.round(st.mtimeMs),
          size: st.size
        };
      } catch {
        return { ok: true, exists: false };
      }
    }

    if (action === 'openExternal') {
      const resolved = resolvePreviewFilePath({
        filePath: req.filePath,
        relativePath: req.relativePath,
        fileName: req.fileName,
        projectName: req.projectName,
        projectPath: req.projectPath,
        extraRoots
      });
      if (!resolved) return { ok: false, error: '未找到本地文件' };
      return openWithSystemDefault(resolved);
    }

    if (action === 'read') {
      const resolved = resolvePreviewFilePath({
        filePath: req.filePath,
        relativePath: req.relativePath,
        fileName: req.fileName,
        projectName: req.projectName,
        projectPath: req.projectPath,
        extraRoots
      });
      if (!resolved) {
        return { ok: false, notFound: true, error: '未定位到本地文件' };
      }
      const kind = detectPreviewKind(resolved);
      if (!kind) {
        return { ok: false, unsupported: true, path: resolved, error: '当前文件类型暂不支持渲染预览' };
      }
      let st;
      try {
        st = fs.statSync(resolved);
      } catch (err) {
        return { ok: false, error: err?.message || '读取文件状态失败' };
      }
      if (!st.isFile()) return { ok: false, error: '目标不是普通文件' };
      const forceLarge = Boolean(req.force);
      const sizeLimit = forceLarge ? MAX_FORCE_FILE_BYTES : MAX_MAIN_FILE_BYTES;
      if (st.size > sizeLimit) {
        return {
          ok: false,
          tooLarge: !forceLarge,
          size: st.size,
          path: resolved,
          error: `文件体积过大（${(st.size / (1024 * 1024)).toFixed(1)} MB），已跳过自动渲染`
        };
      }

      let rawContent;
      try {
        rawContent = stripUtf8Bom(fs.readFileSync(resolved, 'utf8'));
      } catch (err) {
        return { ok: false, error: err?.message || '读取文件内容失败' };
      }

      const payload = {
        ok: true,
        kind,
        path: resolved,
        fileName: path.basename(resolved),
        dir: path.dirname(resolved),
        mtimeMs: Math.round(st.mtimeMs),
        size: st.size,
        content: rawContent
      };

      if (kind === 'html') {
        payload.renderedHtml = inlineHtmlLocalAssets(rawContent, resolved);
      } else if (kind === 'markdown') {
        payload.localImages = collectMarkdownLocalImages(rawContent, resolved);
      }

      return payload;
    }

    return { ok: false, error: `未知操作: ${action}` };
  }

  return { handleRequest };
}
