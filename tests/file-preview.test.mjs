import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  collectMarkdownLocalImages,
  createFilePreviewEngine,
  detectPreviewKind,
  inlineHtmlLocalAssets,
  normalizeCandidatePath,
  resolvePreviewFilePath
} from '../core/daemon/file-preview.mjs';
import { BUILTIN_MODULES_CATALOG, DEFAULT_MODULES } from '../core/shared.mjs';

test('filePreview module is registered in BUILTIN_MODULES_CATALOG and enabled by default', () => {
  const entry = BUILTIN_MODULES_CATALOG.find((item) => item.id === 'filePreview');
  assert.ok(entry, 'filePreview should exist in BUILTIN_MODULES_CATALOG');
  assert.equal(entry.group, 'productivity');
  assert.equal(DEFAULT_MODULES.filePreview, true);
});

test('detectPreviewKind and normalizeCandidatePath handle common formats', () => {
  assert.equal(detectPreviewKind('docs/index.html'), 'html');
  assert.equal(detectPreviewKind('landing.HTM?v=1'), 'html');
  assert.equal(detectPreviewKind('/tmp/logo.svg'), 'svg');
  assert.equal(detectPreviewKind('README.md'), 'markdown');
  assert.equal(detectPreviewKind('guide.mdx'), 'markdown');
  assert.equal(detectPreviewKind('app.ts'), null);
  assert.equal(detectPreviewKind('styles.css'), null);

  assert.equal(normalizeCandidatePath('file:///tmp/demo/index.html#L10-L20'), '/tmp/demo/index.html');
  assert.equal(normalizeCandidatePath('"/tmp/demo/page.html:42:3"'), '/tmp/demo/page.html');
});

test('inlineHtmlLocalAssets inlines local CSS, JS, and images while keeping external URLs intact', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-fp-html-'));
  try {
    const assetsDir = path.join(tmpDir, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    // 1x1 透明 PNG
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    fs.writeFileSync(path.join(assetsDir, 'dot.png'), tinyPng);
    fs.writeFileSync(path.join(assetsDir, 'app.css'), '.hero { background: url("./dot.png"); color: #111; }');
    fs.writeFileSync(path.join(assetsDir, 'app.js'), 'window.__loaded = true;');
    const htmlPath = path.join(tmpDir, 'index.html');
    const htmlRaw = [
      '<!doctype html><html><head>',
      '<link rel="stylesheet" href="./assets/app.css">',
      '<link rel="stylesheet" href="https://cdn.example.com/reset.css">',
      '</head><body>',
      '<img src="./assets/dot.png" alt="dot">',
      '<img src="https://cdn.example.com/pic.png" alt="ext">',
      '<script src="./assets/app.js"></script>',
      '</body></html>'
    ].join('\n');
    fs.writeFileSync(htmlPath, htmlRaw, 'utf8');

    const inlined = inlineHtmlLocalAssets(htmlRaw, htmlPath);
    assert.match(inlined, /<style data-isdou-inlined="\.\/assets\/app\.css">/);
    assert.match(inlined, /url\("data:image\/png;base64,/);
    assert.match(inlined, /<script data-isdou-inlined="\.\/assets\/app\.js">/);
    assert.match(inlined, /window\.__loaded = true;/);
    assert.match(inlined, /<img src="data:image\/png;base64,/);
    assert.match(inlined, /https:\/\/cdn\.example\.com\/reset\.css/);
    assert.match(inlined, /https:\/\/cdn\.example\.com\/pic\.png/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('collectMarkdownLocalImages converts local image refs to data URIs', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-fp-md-'));
  try {
    fs.writeFileSync(path.join(tmpDir, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>');
    const mdPath = path.join(tmpDir, 'doc.md');
    const md = '# Demo\n\n![logo](./icon.svg)\n![ext](https://example.com/a.png)\n';
    fs.writeFileSync(mdPath, md, 'utf8');

    const map = collectMarkdownLocalImages(md, mdPath);
    assert.ok(map['./icon.svg']?.startsWith('data:image/svg+xml;charset=utf-8,'));
    assert.equal(map['https://example.com/a.png'], undefined);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('createFilePreviewEngine resolves relative paths, reads HTML/SVG/MD, and detects mtime changes via stat', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-fp-eng-'));
  try {
    const subDir = path.join(tmpDir, 'docs');
    fs.mkdirSync(subDir, { recursive: true });
    const htmlPath = path.join(subDir, 'preview.html');
    const svgPath = path.join(subDir, 'chart.svg');
    const mdPath = path.join(subDir, 'notes.md');
    const txtPath = path.join(subDir, 'plain.txt');

    fs.writeFileSync(htmlPath, '<h1>Hello HTML</h1>', 'utf8');
    fs.writeFileSync(svgPath, '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>', 'utf8');
    fs.writeFileSync(mdPath, '# Hello MD\n\n- item 1', 'utf8');
    fs.writeFileSync(txtPath, 'plain text', 'utf8');

    assert.equal(resolvePreviewFilePath({ relativePath: 'docs/preview.html', extraRoots: [tmpDir] }), htmlPath);
    assert.equal(resolvePreviewFilePath({ fileName: 'chart.svg', extraRoots: [tmpDir] }), svgPath);

    const engine = createFilePreviewEngine({ extraRoots: [tmpDir] });

    const rHtml = await engine.handleRequest({ action: 'read', relativePath: 'docs/preview.html' });
    assert.equal(rHtml.ok, true);
    assert.equal(rHtml.kind, 'html');
    assert.equal(rHtml.fileName, 'preview.html');
    assert.match(rHtml.renderedHtml, /Hello HTML/);

    const rSvg = await engine.handleRequest({ action: 'read', fileName: 'chart.svg' });
    assert.equal(rSvg.ok, true);
    assert.equal(rSvg.kind, 'svg');
    assert.match(rSvg.content, /<circle/);

    const rMd = await engine.handleRequest({ action: 'read', filePath: mdPath });
    assert.equal(rMd.ok, true);
    assert.equal(rMd.kind, 'markdown');
    assert.match(rMd.content, /Hello MD/);

    const rUnsupported = await engine.handleRequest({ action: 'read', filePath: txtPath });
    assert.equal(rUnsupported.ok, false);
    assert.equal(rUnsupported.unsupported, true);

    const rMissing = await engine.handleRequest({ action: 'read', filePath: path.join(tmpDir, 'nope.html') });
    assert.equal(rMissing.ok, false);
    assert.equal(rMissing.notFound, true);

    const s1 = await engine.handleRequest({ action: 'stat', filePath: htmlPath });
    assert.equal(s1.ok, true);
    assert.equal(s1.exists, true);
    fs.writeFileSync(htmlPath, '<h1>Updated HTML Content</h1>', 'utf8');
    const s2 = await engine.handleRequest({ action: 'stat', filePath: htmlPath });
    assert.equal(s2.ok, true);
    assert.notEqual(s2.size, s1.size);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('createFilePreviewEngine renders large 8MB HTML reports with embedded base64 images directly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-fp-large-'));
  try {
    const bigHtmlPath = path.join(tmpDir, 'ui-audit.html');
    const fakeBase64 = 'A'.repeat(8 * 1024 * 1024);
    const html = `<!doctype html><html><body><img src="data:image/png;base64,${fakeBase64}" /><h1>Audit</h1></body></html>`;
    fs.writeFileSync(bigHtmlPath, html, 'utf8');

    const engine = createFilePreviewEngine();
    const res = await engine.handleRequest({ action: 'read', filePath: bigHtmlPath });
    assert.equal(res.ok, true);
    assert.equal(res.kind, 'html');
    assert.ok(res.size > 8 * 1024 * 1024);
    assert.ok(res.renderedHtml.includes('<h1>Audit</h1>'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('64-file-preview.js guards against hijacking video/media tabs or inactive HTML tabs', () => {
  const runtimeSrc = fs.readFileSync(
    path.resolve(import.meta.dirname, '../core/runtime/64-file-preview.js'),
    'utf8'
  );
  // 必须排除视频/音频/媒体宿主
  assert.match(runtimeSrc, /function hasNativeNonCodeMediaSurface\(/);
  assert.match(runtimeSrc, /video,\s*audio/);
  // 必须校验显式激活 Tab 扩展名：打开 .mp4 等非预览文件时立即中止
  assert.match(runtimeSrc, /function readExplicitActiveTabLabel\(/);
  assert.match(runtimeSrc, /if\s*\(\s*activeTabLabel\s*&&\s*!PREVIEW_EXT_RE\.test\(activeTabLabel\)\s*\)\s*\{\s*return null;/);
  // HTML/SVG/MD 全部要求存在可见代码查看器表面，不再对整个面板盲扫任意 span/div
  assert.match(runtimeSrc, /if\s*\(\s*!hasCodeViewerSurface\(host\)\s*\)\s*\{\s*return null;/);
  assert.equal(/root\.querySelectorAll\(['"]\[title\], \[aria-label\], button, span, div['"]\)/.test(runtimeSrc), false);
});

