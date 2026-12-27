import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { buildSite } from '../docs/build-site.mjs';
import { extractReleaseNoteTitles, upsertReleaseNote } from '../scripts/sync-release-notes.mjs';
import { pages, guides, comparisons, site, contentDate } from '../docs/content.mjs';
import { jaKoHome, jaKoFeaturePages } from '../docs/content-ja-ko.mjs';
import { releases } from '../docs/releases-data.mjs';

const root = path.resolve(import.meta.dirname, '..', 'docs');
const articles = [...pages, ...guides, ...comparisons];
const jaKoFeaturePaths = Object.keys(jaKoFeaturePages);

function localTarget(href) {
  if (!href?.startsWith(site)) return null;
  const pathname = new URL(href).pathname;
  if (path.extname(pathname)) return path.join(root, pathname);
  return path.join(root, pathname, 'index.html');
}

test('every article has distinct bilingual static pages, canonical and reciprocal hreflang', () => {
  for (const page of articles) {
    for (const lang of ['en', 'zh']) {
      const file = path.join(root, lang === 'zh' ? 'zh-cn' : '', page.path, 'index.html');
      const html = fs.readFileSync(file, 'utf8');
      const canonical = `${site}${lang === 'zh' ? '/zh-cn' : ''}/${page.path}/`;
      assert.ok(html.includes(`<link rel="canonical" href="${canonical}">`), file);
      assert.ok(html.includes(`hreflang="en" href="${site}/${page.path}/"`), file);
      assert.ok(html.includes(`hreflang="zh-CN" href="${site}/zh-cn/${page.path}/"`), file);
      assert.ok(html.includes(`<h1>${page[lang].headline.replaceAll('&', '&amp;')}</h1>`), file);
      assert.ok(html.includes(page[lang].answer.replaceAll('&', '&amp;')), file);
      assert.ok(html.length > 7000, file);
      assert.ok(!html.includes('undefined'), file);
      assert.ok(!html.includes('href="#"'), file);
    }
  }
});

test('homepages have independent language, canonical, hreflang and static localized copy', () => {
  const en = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const zh = fs.readFileSync(path.join(root, 'zh-cn/index.html'), 'utf8');
  assert.ok(en.includes('<link rel="canonical" href="https://theme.isdou.dev/" />'));
  assert.ok(zh.includes('<link rel="canonical" href="https://theme.isdou.dev/zh-cn/" />'));
  assert.ok(zh.includes('<html lang="zh-CN">'));
  assert.ok(zh.includes('继续了解具体工作流。'));
  assert.ok(zh.includes('几条清楚的能力边界'));
  assert.ok(zh.includes('让每一个项目，都继续向前。'));
  assert.ok(en.includes('Claude Code, Codex or Gemini CLI'));
  assert.ok(en.includes('Clean up AI worktrees with the evidence in view.'));
  assert.ok(en.includes('./images/workspace/workspace-overview.webp'));
  assert.ok(zh.includes('../images/workspace/workspace-overview.webp'));
  assert.ok(!en.includes('<section class="gallery">'));
  assert.ok(!en.includes('images/promo/'));
  assert.ok(!zh.includes('let lang = \'en\';'));
  assert.ok(zh.includes("let lang = 'zh';"));
  assert.ok(zh.includes('id="daylight-workspace"'));
  assert.ok(zh.includes('src="../workspace.js"'));
  assert.ok(en.includes('id="daylight-workspace"'));
  assert.ok(en.includes('src="./workspace.js"'));
  assert.ok(fs.existsSync(path.join(root, 'workspace.css')));
  assert.ok(fs.existsSync(path.join(root, 'workspace.js')));
  assert.ok(fs.existsSync(path.join(root, 'images/companions/xiaodou-claude-code.webp')));
  assert.ok(zh.includes('poster="../images/workspace/workspace-overview.webp"'));
  assert.ok(zh.includes('src="../images/antigravity-workflow-demo.mp4"'));
  assert.ok(!zh.includes('id="langToggle"'));
});

test('article JSON-LD is parseable and FAQs match visible copy', () => {
  for (const page of articles) {
    const html = fs.readFileSync(path.join(root, page.path, 'index.html'), 'utf8');
    const schemas = [...html.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)].flatMap(m => JSON.parse(m[1]));
    assert.ok(schemas.some(s => s['@type'] === 'TechArticle'), page.path);
    assert.ok(schemas.some(s => s['@type'] === 'BreadcrumbList'), page.path);
    const faq = schemas.find(s => s['@type'] === 'FAQPage');
    assert.equal(faq.mainEntity.length, page.en.faqs.length);
    for (const question of faq.mainEntity) {
      assert.ok(html.includes(question.name.replaceAll('&', '&amp;')), `${page.path}: ${question.name}`);
      assert.ok(html.includes(question.acceptedAnswer.text.replaceAll('&', '&amp;')), page.path);
    }
  }
});

test('all generated internal links and images exist on disk', () => {
  const files = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'images' || entry.name === 'promo') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.html')) files.push(full);
    }
  };
  walk(root);
  assert.ok(files.length >= 30);
  for (const file of files) {
    const html = fs.readFileSync(file, 'utf8');
    for (const [, attr, href] of html.matchAll(/(href|src)="(https:\/\/theme\.isdou\.dev[^"]*)"/g)) {
      if (attr === 'href' && (href.includes('/install.') || href.includes('theme.isdou.dev/#'))) continue;
      const target = localTarget(href);
      if (target) assert.ok(fs.existsSync(target), `${file}: ${attr}=${href}`);
    }
  }
});

test('sitemap covers every localized HTML page (EN/ZH/JA/KO) and excludes llms text', () => {
  const xml = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  assert.equal(new Set(urls).size, urls.length);
  const expectedBi = (1 + articles.length + 4 + releases.length) * 2;
  const expectedJaKo = (2 + jaKoFeaturePaths.length) * 2;
  assert.equal(urls.length, expectedBi + expectedJaKo);
  for (const url of urls) {
    assert.ok(fs.existsSync(localTarget(url)), url);
    assert.ok(xml.includes(`<loc>${url}</loc><lastmod>${contentDate}</lastmod>`));
  }
  assert.ok(!xml.includes('llms.txt'));
});

test('Japanese and Korean homepages and core feature pages have canonical, reciprocal 4-lang hreflang, and JSON-LD FAQ', () => {
  for (const lang of ['ja', 'ko']) {
    const homeHtml = fs.readFileSync(path.join(root, lang, 'index.html'), 'utf8');
    assert.ok(homeHtml.includes(`<html lang="${lang}">`), `${lang} home lang`);
    assert.ok(homeHtml.includes(`<link rel="canonical" href="${site}/${lang}/">`), `${lang} home canonical`);
    assert.ok(homeHtml.includes(`hreflang="en" href="${site}/"`), `${lang} home hreflang en`);
    assert.ok(homeHtml.includes(`hreflang="ja" href="${site}/ja/"`), `${lang} home hreflang ja`);
    assert.ok(homeHtml.includes(`hreflang="ko" href="${site}/ko/"`), `${lang} home hreflang ko`);
    assert.ok(homeHtml.includes(`<h1>${jaKoHome[lang].headline}</h1>`), `${lang} home h1`);

    for (const p of jaKoFeaturePaths) {
      const file = path.join(root, lang, p, 'index.html');
      const html = fs.readFileSync(file, 'utf8');
      assert.ok(html.includes(`<html lang="${lang}">`), file);
      assert.ok(html.includes(`<link rel="canonical" href="${site}/${lang}/${p}/">`), file);
      assert.ok(html.includes(`hreflang="ja" href="${site}/ja/${p}/"`), file);
      assert.ok(html.includes(`hreflang="ko" href="${site}/ko/${p}/"`), file);
      const schemas = [...html.matchAll(/<script type="application\/ld\+json">([^<]+)<\/script>/g)].flatMap(m => JSON.parse(m[1]));
      assert.ok(schemas.some(s => s['@type'] === 'TechArticle' && s.inLanguage === lang), file);
      assert.ok(schemas.some(s => s['@type'] === 'FAQPage' && s.mainEntity.length >= 1), file);
    }
  }
});

test('llms summary and full reference have distinct, linked scopes', () => {
  const short = fs.readFileSync(path.join(root, 'llms.txt'), 'utf8');
  const full = fs.readFileSync(path.join(root, 'llms-full.txt'), 'utf8');
  assert.ok(full.length > short.length * 2);
  for (const slug of ['features/prompt-suggestions', 'features/api-key-switcher', 'features/model-subagents']) {
    assert.ok(short.includes(`${site}/${slug}/`), `llms.txt missing ${slug}`);
    assert.ok(short.includes(`${site}/zh-cn/${slug}/`), `llms.txt missing zh-cn ${slug}`);
    assert.ok(short.includes(`${site}/ja/${slug}/`), `llms.txt missing ja ${slug}`);
    assert.ok(short.includes(`${site}/ko/${slug}/`), `llms.txt missing ko ${slug}`);
  }
  for (const page of pages) assert.ok(full.includes(`${site}/${page.path}/`), page.path);
  for (const doc of ['README.md', 'README.en.md', 'README.zh-CN.md', 'package.json']) {
    const text = fs.readFileSync(path.join(root, '..', doc), 'utf8');
    assert.ok(text.includes('https://theme.isdou.dev/'), doc);
    assert.ok(!text.includes('https://isdou.github.io/antigravity-isdou-theme/'), doc);
  }
});

test('generated pages reproduce exactly and contain no missing media claims', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-site-'));
  try {
    buildSite(temp);
    for (const page of articles) {
      const generated = fs.readFileSync(path.join(temp, page.path, 'index.html'), 'utf8');
      assert.equal(generated, fs.readFileSync(path.join(root, page.path, 'index.html'), 'utf8'), page.path);
    }
    assert.ok(!generatedMediaClaims(path.join(temp, 'features/model-subagents/index.html')));
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

function generatedMediaClaims(file) {
  const html = fs.readFileSync(file, 'utf8');
  return html.includes('VideoObject') || html.includes('undefined');
}

test('release-note sync preserves facts, deduplicates versions and rejects malformed metadata', () => {
  assert.deepEqual(extractReleaseNoteTitles('## Quota recovery\nDetails\n### SkillDex audit\n## Full Changelog\n## Quota recovery'), ['Quota recovery', 'SkillDex audit']);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-release-notes-'));
  try {
    fs.mkdirSync(path.join(temp, 'docs'));
    fs.writeFileSync(path.join(temp, 'docs', 'releases-data.mjs'), "export const releases = [\n  { version: '1.0.0', date: '2026-12-24', status: 'published' }\n];\n");
    const result = upsertReleaseNote(temp, { version: '2.0.0', date: '2026-12-25', titles: ['Improved project recovery'] });
    assert.equal(result.changed, true);
    const data = fs.readFileSync(path.join(temp, 'docs', 'releases-data.mjs'), 'utf8');
    assert.ok(data.includes("version: '2.0.0'"));
    assert.ok(data.includes('Improved project recovery'));
    assert.equal(upsertReleaseNote(temp, { version: '2.0.0', date: '2026-12-25', titles: ['Different claim'] }).changed, false);
    assert.throws(() => upsertReleaseNote(temp, { version: 'latest', date: '2026-12-25' }), /Invalid/);
    assert.throws(() => upsertReleaseNote(temp, { version: '2.1.0', date: '2026-12-25', titles: [] }), /factual feature title/);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test('homepage has a local, described 70-second video and no obsolete language listener', () => {
  for (const name of ['index.html', 'zh-cn/index.html']) {
    const html = fs.readFileSync(path.join(root, name), 'utf8');
    assert.ok(!html.includes("getElementById('langToggle')"), name);
    assert.ok(html.includes('antigravity-workflow-demo.mp4'), name);
    assert.ok(html.includes('VideoObject'), name);
    assert.ok(html.includes('id="product-video"'), name);
  }
  const video = fs.statSync(path.join(root, 'images/antigravity-workflow-demo.mp4'));
  assert.ok(video.size > 100000 && video.size < 5000000);
});