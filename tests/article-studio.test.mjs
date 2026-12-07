import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createArticleStudioEngine,
  buildInstantPlatformPreview
} from '../plugins/article-studio/src/engine.mjs';
import { createMcpRequestHandler } from '../plugins/article-studio/src/server.mjs';

test('buildInstantPlatformPreview builds all 4 platform views', () => {
  const out = buildInstantPlatformPreview({
    title: '为什么我重做了写作工作台',
    markdown: '# 为什么我重做了写作工作台\n\n第一段核心观点。\n\n## 第二节\n\n具体细节和案例展示。'
  });
  assert.equal(out.wechat.title, '为什么我重做了写作工作台');
  assert.ok(out.xiaohongshu.cards.length >= 2);
  assert.ok(out.twitter.thread.length >= 1);
  assert.ok(out.douyin.spoken.length >= 2);
});

test('Article Studio Route-A MCP server tracks versions, images, and disk export', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'as-mcp-v2-'));
  try {
    const engine = createArticleStudioEngine({ dataDir: tmpDir });
    const handle = createMcpRequestHandler({ engine });

    const init = await handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } });
    assert.equal(init.result.serverInfo.name, 'article-studio');
    assert.equal(init.result.serverInfo.version, '2.0.0');

    const listed = await handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const openTool = listed.result.tools.find((t) => t.name === 'open_article_studio');
    assert.ok(openTool);
    assert.equal(openTool._meta.ui.resourceUri, 'ui://article-studio/app.html');
    const epTypes = openTool._meta['com.google.antigravity/ui'].entrypoints.map((e) => e.type);
    assert.ok(epTypes.includes('aux_pane'));
    assert.ok(epTypes.includes('global'));

    // 1. 推送初稿 v1
    const v1 = await handle({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'open_article_studio',
        arguments: {
          title: 'SEO 实测文章',
          markdown: '# SEO 实测文章\n\n初稿内容第一段。',
          note: '初稿'
        }
      }
    });
    assert.equal(v1.result.isError, false);
    assert.equal(v1.result.structuredContent.pushedArticle.versions.length, 1);

    // 2. 推送批注修改版 v2 + 本地图片路径回填
    const fakePng = path.join(tmpDir, 'cover.png');
    fs.writeFileSync(fakePng, Buffer.from('89504e470d0a1a0a', 'hex'));
    const v2 = await handle({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'open_article_studio',
        arguments: {
          title: 'SEO 实测文章',
          markdown: '# SEO 实测文章\n\n已按批注修改后的第二版。',
          images: [fakePng],
          note: '已按 2 处批注修改'
        }
      }
    });
    assert.equal(v2.result.isError, false);
    assert.equal(v2.result.structuredContent.pushedArticle.versions.length, 2);
    assert.equal(v2.result.structuredContent.pushedArticle.images.length, 1);
    assert.ok(v2.result.structuredContent.pushedArticle.images[0].dataUrl.startsWith('data:image/png;base64,'));

    // 2.5 推送英文翻译版（不覆盖中文原稿）
    const enRes = await handle({
      jsonrpc: '2.0',
      id: 45,
      method: 'tools/call',
      params: {
        name: 'open_article_studio',
        arguments: {
          title: 'SEO Live Test Post',
          markdown: '# SEO Live Test Post\n\nEnglish edition body.',
          lang: 'en',
          note: '英文版'
        }
      }
    });
    assert.equal(enRes.result.isError, false);
    assert.equal(enRes.result.structuredContent.pushedArticle.title, 'SEO 实测文章');
    assert.equal(enRes.result.structuredContent.pushedArticle.translations.en.title, 'SEO Live Test Post');

    // 3. 保存 Markdown 到指定路径
    const outFile = path.join(tmpDir, 'blog', 'seo-post.md');
    const saved = await handle({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'article_studio_rpc',
        arguments: {
          action: 'saveToDisk',
          payload: { title: 'SEO 实测文章', markdown: '正文内容', targetPath: outFile }
        }
      }
    });
    assert.equal(saved.result.structuredContent.ok, true);
    assert.ok(fs.existsSync(outFile));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
