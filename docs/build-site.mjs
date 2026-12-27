#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { site, repository, contentDate, pages, guides, comparisons } from './content.mjs';
import { jaKoHome, jaKoDirectory, jaKoFeaturePages } from './content-ja-ko.mjs';
import { releases } from './releases-data.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const allArticles = [...pages, ...guides, ...comparisons];
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const prefix = lang => lang === 'zh' ? '/zh-cn' : lang === 'ja' ? '/ja' : lang === 'ko' ? '/ko' : '';
const htmlLangFor = lang => lang === 'zh' ? 'zh-CN' : lang === 'ja' ? 'ja' : lang === 'ko' ? 'ko' : 'en';
const urlFor = (pagePath, lang = 'en') => `${site}${prefix(lang)}/${pagePath ? `${pagePath}/` : ''}`;
const hasJaKoForPath = pagePath => pagePath === '' || pagePath === 'features' || Boolean(jaKoFeaturePages[pagePath]);
const langsForPath = pagePath => hasJaKoForPath(pagePath) ? ['en', 'zh', 'ja', 'ko'] : ['en', 'zh'];
const labels = {
  en: { features: 'Features', guides: 'Guides', compare: 'Compare', releases: 'Releases', language: '中文', skip: 'Skip to content', home: 'Enhancement suite for Google Antigravity', read: 'Last reviewed', source: 'Source', install: 'Install the suite', copy: 'Copy', copied: 'Copied', installNote: 'Requires Node.js 22.13+. Respects your OS language automatically. Use the installer’s uninstall command to restore Antigravity.', contents: 'On this page', answer: 'Direct answer', problem: 'Why this workflow matters', how: 'How to use it', facts: 'At a glance', faq: 'Frequently asked questions', related: 'Continue reading', back: 'All features', unofficial: 'Independent open-source project; not affiliated with Google.', privacy: 'Privacy and attribution', changelog: 'Release notes' },
  zh: { features: '功能', guides: '指南', compare: '对比', releases: '版本', language: 'English', skip: '跳到正文', home: 'Google Antigravity 开源效率增强套件', read: '最后核对', source: '查看源码', install: '安装增强套件', copy: '复制', copied: '已复制', installNote: '需要 Node.js 22.13+，自动跟随系统语言；随时可通过安装器的 uninstall 命令无损还原 Antigravity。', contents: '本页内容', answer: '直接答案', problem: '为什么需要这个工作流', how: '怎样使用', facts: '能力速览', faq: '常见问题', related: '继续阅读', back: '全部功能', unofficial: '独立开源项目，与 Google 没有隶属关系。', privacy: '隐私与渠道归因', changelog: '版本说明' },
  ja: { features: '機能一覧', guides: 'ガイド', compare: '比較', releases: 'リリース', language: 'English', skip: '本文へ移動', home: 'Google Antigravity ワークフロー拡張スイート', read: '最終確認', source: 'ソースを見る', install: 'スイートを導入', copy: 'コピー', copied: 'コピー済み', installNote: 'Node.js 22.13+ が必要です。OS の言語設定を自動で尊重します。uninstall コマンドでいつでも元の Antigravity に戻せます。', contents: '目次', answer: '要点', problem: 'なぜこのワークフローが役立つのか', how: '使い方', facts: '仕様サマリー', faq: 'よくある質問', related: '関連機能', back: 'すべての機能', unofficial: '独立したオープンソースプロジェクトであり、Google とは提携していません。', privacy: 'プライバシー', changelog: 'リリースノート' },
  ko: { features: '기능', guides: '가이드', compare: '비교', releases: '릴리스', language: 'English', skip: '본문으로 건너뛰기', home: 'Google Antigravity 워크플로우 확장 스위트', read: '마지막 검토', source: '소스 보기', install: '스위트 설치', copy: '복사', copied: '복사됨', installNote: 'Node.js 22.13+가 필요합니다. OS 언어를 자동으로 따르며 uninstall 명령으로 언제든 Antigravity를 원복할 수 있습니다.', contents: '이 페이지 목차', answer: '핵심 요약', problem: '왜 이 워크플로우가 필요한가요', how: '사용 방법', facts: '한눈에 보기', faq: '자주 묻는 질문', related: '함께 보기', back: '전체 기능', unofficial: '독립 오픈소스 프로젝트이며 Google과 제휴 관계가 아닙니다.', privacy: '개인정보', changelog: '릴리스 노트' }
};
const langShortName = { en: 'EN', zh: '中文', ja: '日本語', ko: '한국어' };

function structuredData(page, lang, text) {
  const url = urlFor(page.path, lang);
  const section = page.path.split('/')[0];
  const data = [
    { '@context': 'https://schema.org', '@type': 'WebSite', '@id': `${site}/#website`, name: 'antigravity-isdou-theme', url: `${site}/` },
    { '@context': 'https://schema.org', '@type': 'Person', '@id': 'https://isdou.com/#chaselyn', name: 'Chaselyn', alternateName: 'isdou', url: 'https://isdou.com/' },
    { '@context': 'https://schema.org', '@type': 'Organization', '@id': 'https://isdou.com/#isdou', name: 'isdou', url: 'https://isdou.com/' },
    {
    '@context': 'https://schema.org', '@type': 'TechArticle', '@id': `${url}#article`,
    headline: text.title, description: text.description, inLanguage: htmlLangFor(lang),
    datePublished: contentDate, dateModified: contentDate, mainEntityOfPage: url,
    image: page.image ? `${site}/images/${page.image}` : `${site}/images/workspace/workspace-overview.webp`,
    author: { '@id': 'https://isdou.com/#chaselyn' }, publisher: { '@id': 'https://isdou.com/#isdou' },
    isPartOf: { '@id': `${site}/#software` }, about: ['Google Antigravity', 'AI coding agents', 'Developer tools']
  }, {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'antigravity-isdou-theme', item: `${site}${prefix(lang)}/` },
      { '@type': 'ListItem', position: 2, name: labels[lang][section] || labels[lang].features, item: `${site}${prefix(lang)}/${section}/` },
      { '@type': 'ListItem', position: 3, name: text.title, item: url }
    ]
  }];
  if (text.faqs?.length) data.push({
    '@context': 'https://schema.org', '@type': 'FAQPage', '@id': `${url}#faq`,
    mainEntity: text.faqs.map(([name, answer]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text: answer } }))
  });
  return data;
}

function layout(page, lang, text, body, { article = true, customSchema = null } = {}) {
  const l = labels[lang];
  const url = urlFor(page.path, lang);
  const availLangs = langsForPath(page.path);
  const navBase = (lang === 'ja' || lang === 'ko') ? '' : prefix(lang);
  const featureNavHref = `${site}${prefix(lang)}/features/`;
  const hreflangTags = [
    ...availLangs.map(code => `  <link rel="alternate" hreflang="${htmlLangFor(code)}" href="${urlFor(page.path, code)}">`),
    `  <link rel="alternate" hreflang="x-default" href="${urlFor(page.path, 'en')}">`
  ].join('\n');
  const langSwitcher = availLangs.length > 2
    ? `<div class="lang-switch" style="display:inline-flex;gap:8px;align-items:center;font-size:13px">${availLangs
        .filter(code => code !== lang)
        .map(code => `<a class="lang" href="${urlFor(page.path, code)}" hreflang="${htmlLangFor(code)}" lang="${htmlLangFor(code)}">${langShortName[code]}</a>`)
        .join('')}</div>`
    : (() => {
        const other = lang === 'zh' ? 'en' : 'zh';
        return `<a class="lang" href="${urlFor(page.path, other)}" hreflang="${htmlLangFor(other)}" lang="${htmlLangFor(other)}">${l.language}</a>`;
      })();
  const schema = customSchema || (article ? structuredData(page, lang, text) : [{
    '@context': 'https://schema.org', '@type': 'CollectionPage', name: text.title, description: text.description,
    url, inLanguage: htmlLangFor(lang), isPartOf: { '@id': `${site}/#website` }
  }]);
  return `<!doctype html>
<html lang="${htmlLangFor(lang)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(text.title)} | antigravity-isdou-theme</title>
  <meta name="description" content="${esc(text.description)}">
  <link rel="canonical" href="${url}">
${hreflangTags}
  <link rel="stylesheet" href="/site.css">
  <link rel="stylesheet" href="/workspace.css">
  <link rel="icon" type="image/png" href="${site}/images/logo.png">
  <meta property="og:type" content="${article ? 'article' : 'website'}">
  <meta property="og:title" content="${esc(text.title)}">
  <meta property="og:description" content="${esc(text.description)}">
  <meta property="og:url" content="${url}">
  <meta property="og:site_name" content="antigravity-isdou-theme">
  <meta property="og:image" content="${site}/images/${page.image || '00-before-after-en.png'}">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>
</head>
<body>
<a class="skip" href="#main">${l.skip}</a>
<header class="site-header"><div class="wrap nav">
  <a class="brand" href="${site}${prefix(lang)}/"><img src="${site}/images/logo.png" alt="" width="28" height="28"><span>antigravity-isdou-theme</span></a>
  <nav class="nav-links" aria-label="${l.contents}"><a href="${featureNavHref}">${l.features}</a><a href="${site}${navBase}/guides/">${l.guides}</a><a href="${site}${navBase}/compare/antigravity-workspace/">${l.compare}</a><a href="${site}${navBase}/changelog/">${l.releases}</a></nav>
  ${langSwitcher}
</div></header>
<main id="main" class="wrap">${body}</main>
<footer><div class="wrap"><span>© isdou · MIT</span><a href="${repository}">GitHub</a><a href="${repository}/releases">Releases</a><a href="${repository}/issues">Issues</a><a href="${site}${navBase}/privacy/">${l.privacy}</a><span>${l.unofficial}</span></div></footer>
</body>
</html>
`;
}

function installBlock(lang, ref) {
  const l = labels[lang];
  const cmd = `curl -fsSL https://theme.isdou.dev/install.sh | bash -s -- --ref ${ref}`;
  return `<section class="install" id="install"><h2>${l.install}</h2><div class="command-row"><code id="install-command">${esc(cmd)}</code><button class="copy" type="button" data-copy="${l.copy}" data-copied="${l.copied}">${l.copy}</button></div><p>${l.installNote} <a href="${repository}#${lang === 'zh' ? '-手动安装与卸载备用' : 'manual-terminal-install--uninstall'}">${l.source}</a></p></section>
<script>document.querySelectorAll('[data-copy]').forEach(button=>button.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(button.parentElement.querySelector('code').textContent);button.textContent=button.dataset.copied;setTimeout(()=>button.textContent=button.dataset.copy,1600)}catch{button.textContent='Select and copy the command'}}));</script>`;
}

function relatedLinks(current, lang) {
  if (lang === 'ja' || lang === 'ko') {
    return Object.entries(jaKoFeaturePages)
      .filter(([p]) => p !== current.path)
      .slice(0, 4)
      .map(([p, loc]) => `<a href="${urlFor(p, lang)}"><strong>${esc(loc[lang].headline)}</strong><span>${esc(loc[lang].description)}</span></a>`)
      .join('');
  }
  return allArticles.filter(p => p.path !== current.path && (p.path === current.related || pages.includes(p))).slice(0, 4).map(p => `<a href="${urlFor(p.path, lang)}"><strong>${esc(p[lang].headline)}</strong><span>${esc(p[lang].description)}</span></a>`).join('');
}

function renderFeature(page, lang, textOverride = null) {
  const t = textOverride || page[lang];
  const l = labels[lang];
  const body = `<article>
<header class="hero feature-hero"><div class="hero-copy"><p class="eyebrow">${esc(t.eyebrow)}</p><h1>${esc(t.headline)}</h1><p class="answer">${esc(t.answer)}</p><div class="byline"><span>${l.read}: <time datetime="${contentDate}">${contentDate}</time></span><span>macOS · Windows · Linux / WSL</span><span>MIT</span></div><div class="hero-actions"><a class="button" href="#install">${l.install}</a><a class="button secondary" href="${repository}">GitHub</a></div></div>${page.image ? `<figure class="hero-evidence"><img src="${site}/images/${page.image}" alt="${esc(t.imageAlt)}" width="1120" height="700"><figcaption>${esc(t.imageAlt)}</figcaption></figure>` : ''}</header>
${installBlock(lang, page.ref)}
<div class="layout"><div class="content">
<section id="problem"><h2>${l.problem}</h2><p class="lead">${esc(t.problem)}</p></section>
<section id="how"><h2>${l.how}</h2>${t.steps.map(([title, p], i) => `<div class="step"><h3><span>${i + 1}</span>${esc(title)}</h3><p>${esc(p)}</p></div>`).join('')}</section>
<section id="facts"><h2>${l.facts}</h2><dl class="facts">${t.facts.map(([key, value]) => `<div><dt>${esc(key)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl></section>
<section id="faq" class="faq"><h2>${l.faq}</h2>${t.faqs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</section>
</div><aside class="toc"><strong>${l.contents}</strong><a href="#problem">${l.problem}</a><a href="#how">${l.how}</a><a href="#facts">${l.facts}</a><a href="#faq">${l.faq}</a><a href="${urlFor('features', lang)}">${l.back}</a></aside></div>
</article><section class="related"><h2>${l.related}</h2><div class="related-grid">${relatedLinks(page, lang)}</div></section>`;
  return layout(page, lang, t, body);
}

function renderGuide(page, lang) {
  const t = page[lang];
  const l = labels[lang];
  const body = `<article><header class="hero"><p class="eyebrow">${l.guides}</p><h1>${esc(t.headline)}</h1><p class="answer">${esc(t.answer)}</p><div class="byline"><span>${l.read}: <time datetime="${contentDate}">${contentDate}</time></span><span>${l.unofficial}</span></div></header>
${page.image ? `<figure class="screenshot"><img src="${site}/images/${page.image}" alt="${esc(t.title)}" width="1120" height="700"><figcaption>${esc(t.title)}</figcaption></figure>` : ''}
<div class="layout"><div class="content">${t.sections.map(([title, p], i) => `<section id="section-${i + 1}"><h2>${esc(title)}</h2><p>${esc(p)}</p></section>`).join('')}<section id="faq" class="faq"><h2>${l.faq}</h2>${t.faqs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</section></div><aside class="toc"><strong>${l.contents}</strong>${t.sections.map(([title], i) => `<a href="#section-${i + 1}">${esc(title)}</a>`).join('')}<a href="#faq">${l.faq}</a></aside></div></article>
${installBlock(lang, page.ref)}<section class="related"><h2>${l.related}</h2><div class="related-grid">${relatedLinks(page, lang)}</div></section>`;
  return layout(page, lang, t, body);
}

function renderDirectory(kind, lang) {
  const isFeature = kind === 'features';
  const list = isFeature ? pages : guides;
  const t = lang === 'zh' ? {
    title: isFeature ? 'Antigravity 功能增强：Tab 预测输入、API Key 秒切、多模型编排与双额度' : 'Antigravity 实用指南：从具体问题到可验证操作',
    headline: isFeature ? '每个增强，都解决一个具体的工作问题。' : '先回答问题，再介绍工具。',
    description: isFeature ? 'Google Antigravity 开源增强功能文档：Claude Code 同款 Tab 预测输入、订阅额度与 Gemini API Key 免删秒切、外部模型编排、5 小时/本周双额度、对话分叉、SkillDex 与 UI 资产库。' : 'Antigravity 中文与英文实践指南：多模型二审、技能上下文瘦身、Worktree 安全清理、多项目管理与多语言跟随。'
  } : {
    title: isFeature ? 'Antigravity Workflow Features: Tab Prompt Suggestions, API Key Switcher & Orchestrator' : 'Practical Google Antigravity Guides',
    headline: isFeature ? 'Specific improvements for real project work.' : 'Answers before product pitches.',
    description: isFeature ? 'Detailed guides to Claude Code-style Tab prompt suggestions, 1-click Account Quota ⇄ Gemini API Key switching, inline External Model Orchestrator, 5h/weekly quota HUD, conversation forks, SkillDex, and reusable UI assets.' : 'Practical Antigravity guides for cross-model review, skill context overhead, safe worktree cleanup, multi-project management, and multi-language sync.'
  };
  const body = `<header class="hero"><p class="eyebrow">${labels[lang][kind]}</p><h1>${esc(t.headline)}</h1><p class="answer">${esc(t.description)}</p></header><section class="directory">${list.map(p => `<article><h2><a href="${urlFor(p.path, lang)}">${esc(p[lang].title)}</a></h2><p>${esc(p[lang].answer)}</p><a href="${urlFor(p.path, lang)}">${esc(p[lang].headline)}</a></article>`).join('')}</section>`;
  return layout({ path: kind }, lang, t, body, { article: false });
}

function renderRelease(release, lang) {
  const l = labels[lang];
  const versionPath = `changelog/v${release.version}`;
  const title = `antigravity-isdou-theme v${release.version}`;
  const description = release[lang].map(([heading]) => heading).join('; ');
  const t = { title, description, headline: title };
  const body = `<article><header class="hero"><p class="eyebrow">${l.releases}</p><h1>${title}</h1><p class="answer">${esc(description)}</p><div class="byline"><time datetime="${release.date}">${release.date}</time><span>${release.status === 'published' ? (lang === 'zh' ? '已发布' : 'Published') : (lang === 'zh' ? '源码版本记录' : 'Source version record')}</span></div></header><div class="prose">${release[lang].map(([heading, text]) => `<section><h2>${esc(heading)}</h2><p>${esc(text)}</p></section>`).join('')}<p><a href="${release.status === 'published' ? `${repository}/releases/tag/v${release.version}` : `${repository}/commits/main`}">${lang === 'zh' ? '在 GitHub 核对版本' : 'Verify this version on GitHub'}</a></p></div></article>`;
  return layout({ path: versionPath }, lang, t, body);
}

function renderChangelog(lang) {
  const t = lang === 'zh' ? { title: 'antigravity-isdou-theme 版本说明', headline: '每个版本，都留下可核对的记录。', description: 'Antigravity 增强套件版本说明、功能变化、发布状态和对应 GitHub 证据。' } : { title: 'antigravity-isdou-theme Release Notes', headline: 'A verifiable record of what changed.', description: 'Release notes, feature changes, publication status, and GitHub evidence for the Antigravity enhancement suite.' };
  const body = `<header class="hero"><p class="eyebrow">${labels[lang].releases}</p><h1>${esc(t.headline)}</h1><p class="answer">${esc(t.description)}</p></header><div class="prose">${releases.map(r => `<article class="release" id="v${r.version.replaceAll('.', '-')}"><h2>v${r.version}</h2><p class="meta"><time datetime="${r.date}">${r.date}</time> · ${r.status === 'published' ? (lang === 'zh' ? '已发布' : 'Published') : (lang === 'zh' ? '仓库源码快照；对应 GitHub Release 以发布页为准' : 'Source snapshot; check GitHub for the corresponding release')}</p>${r[lang].map(([title, p]) => `<h3>${esc(title)}</h3><p>${esc(p)}</p>`).join('')}<a href="${r.status === 'published' ? `${repository}/releases/tag/v${r.version}` : `${repository}/commits/main`}">${lang === 'zh' ? '在 GitHub 核对' : 'Verify on GitHub'}</a></article>`).join('')}</div>`;
  return layout({ path: 'changelog' }, lang, t, body, { article: false });
}

function renderPrivacy(lang) {
  const t = lang === 'zh' ? { title: '隐私、安装归因与衡量方式', headline: '能知道哪个渠道有效，不必知道你是谁。', description: '了解匿名安装统计、ref 渠道标识、网站无第三方分析脚本，以及 SEO/GEO 的衡量边界。' } : { title: 'Privacy, Install Attribution and Measurement', headline: 'Measure which channel helps, not who you are.', description: 'Anonymous install statistics, ref channel tags, no third-party website analytics, and the boundaries of SEO/GEO measurement.' };
  const sections = lang === 'zh' ? [
    ['客户端匿名安装统计', '更新检查默认经过 updates.isdou.dev，上报当前版本、操作系统、CPU 架构、系统语言主代码（如 zh/en/ja/ko）、随机本地安装 ID 和安装来源。服务端保存加盐哈希与聚合计数，不采集账号、邮箱、对话内容、文件路径或明文 IP。可在「设置 → isdou 主题 → 更新、守护与扩展」关闭匿名安装统计。'],
    ['ref 渠道标识', '安装链接可带 --ref 来源，例如 quota、fork、skilldex、assets、subagents、guide-projects 和 readme。它只标识渠道，用于安装来源分布，不包含个人身份。'],
    ['这个网站不运行第三方分析脚本', '页面没有 Google Analytics、广告像素或行为录屏。静态托管平台仍可能按自身机制处理基础请求日志。Search Console 的搜索展示与点击来自搜索引擎，不依赖在本站植入追踪。'],
    ['哪些指标能验证', '可在 Search Console / Bing Webmaster Tools 查看收录、展示和点击；通过匿名安装统计查看 ref 对应的安装；通过 GitHub Release、源码和实机截图核验功能。'],
    ['哪些不能由此推断', '本站无法仅靠这些资料得到完整页面访问漏斗、模块启用率或 7 日留存。不将 Star、搜索展示或引用次数冒称为实际安装和留存。'],
    ['GEO 引用如何检查', '每月用同一组真实问题在主流 AI 搜索入口检查答案，记录日期、问题、是否提及、引用 URL、事实准确性和截图。AI 回答具有波动性，单次结果不是稳定排名。']
  ] : [
    ['Anonymous install statistics', 'Update checks use updates.isdou.dev by default and send the current version, OS, CPU architecture, primary system language code (e.g. zh/en/ja/ko), a random local install ID, and an install source. The server stores salted hashes and aggregates. It does not collect accounts, emails, conversations, file paths, or plaintext IPs. Disable anonymous install statistics in Settings → isdou theme → Updates, guards & extensions.'],
    ['ref channel identifiers', 'Install links can carry --ref values such as quota, fork, skilldex, assets, subagents, guide-projects, and readme. This identifies a channel for aggregate attribution, not a person.'],
    ['No third-party analytics on this website', 'These pages contain no Google Analytics, advertising pixels, or session recording. The static host may still process basic request logs under its own policies. Search Console impressions and clicks come from the search engine and require no on-site tracker.'],
    ['What can be verified', 'Use Search Console and Bing Webmaster Tools for indexing, impressions, and clicks; anonymous installation aggregates for ref-based installs; GitHub releases, source, and real screenshots for feature claims.'],
    ['What cannot be inferred', 'These sources do not provide a complete visit funnel, module activation, or seven-day retention. Do not describe stars, impressions, or citations as installs or retention.'],
    ['How to audit GEO citations', 'Test a stable set of real questions monthly in major AI search interfaces. Record date, prompt, mentions, cited URL, factual accuracy, and a screenshot. AI responses vary; one response is not a stable ranking.']
  ];
  const body = `<header class="hero"><p class="eyebrow">${labels[lang].privacy}</p><h1>${esc(t.headline)}</h1><p class="answer">${esc(t.description)}</p><div class="byline">${labels[lang].read}: <time datetime="${contentDate}">${contentDate}</time></div></header><div class="prose">${sections.map(([title, p]) => `<section><h2>${title}</h2><p>${p}</p></section>`).join('')}</div>`;
  return layout({ path: 'privacy' }, lang, t, body, { article: false });
}

function renderChineseHome() {
  const file = path.join(root, 'zh-cn', 'index.html');
  let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  html = html.replace('<html lang="en">', '<html lang="zh-CN">')
    .replace('<link rel="canonical" href="https://theme.isdou.dev/" />', '<link rel="canonical" href="https://theme.isdou.dev/zh-cn/" />')
    .replace(/<title>[^<]+<\/title>/, '<title>Antigravity 效率工作台：Tab 预测输入、API Key 秒切、外部模型编排与双额度管理</title>')
    .replace(/<meta name="description" content="[^"]*" \/>/, '<meta name="description" content="开源 Google Antigravity 中文效率工作台：Claude Code 同款 Tab 下一句预测输入、订阅额度与 Gemini API Key 免删秒切、原生设置直嵌外部模型编排（Claude Code / Codex / Magpie）、5h/本周双额度与续跑、对话分叉、UI 素材库、SkillDex 与 Worktree 清理。" />')
    .replace(/(<h1 data-i18n="heroTitle">)[^<]+/, '$1项目多起来，Antigravity 也该有个工作台。')
    .replace(/(<p class="subtitle" data-i18n="heroSub">)[\s\S]*?(<\/p>)/, '$1把后台任务、模型额度、可复用素材，以及 Claude Code、Codex 或 Gemini CLI 的第二意见放在同一个本地优先工作区。开源、模块化、随时可逆。$2')
    .replace(/(<div class="pill" data-i18n="pill">)[^<]+/, '$1开源 · 本地优先 · 随时可逆')
    .replace('Built for the work between prompts', '为提示词之间的工作而建')
    .replace(/(property="og:(?:title|description|url)" content=")[^"]*(")/g, (_, start) => `${start}${start.includes('url') ? 'https://theme.isdou.dev/zh-cn/' : 'Antigravity 效率工作台：多项目、多模型二审与额度管理'}${'"'}`)
    .replace('href="#"', 'href="./"')
    .replace(/(href|src|poster)="\.\//g, `$1="../`)
    .replace(/href="\/(features|guides)(\/[^"]*)?"/g, 'href="/zh-cn/$1$2"')
    .replace(/<a class="lang-btn" href="\/zh-cn\/"[^>]*>中文<\/a>/, '<a class="lang-btn" href="../" hreflang="en" lang="en">English</a>')
    .replace(/<a class="gh-btn" href="\/zh-cn\/features\/">[\s\S]*?<\/a>/, '<a class="gh-btn" href="/zh-cn/features/">指南</a>')
    .replace(/let lang = 'en';/, 'let lang = \'zh\';');
  const zhFaq = { '@type': 'FAQPage', mainEntity: [
    ['antigravity-isdou-theme 是 Google 官方产品吗？', '不是。这是由 isdou 开发的独立开源项目；Antigravity 仍是宿主应用和 Agent 运行环境。'],
    ['Antigravity 支持类似 Claude Code / Codex 的 Tab 下一句预测输入吗？', '公开版客户端默认未开放该界面。安装套件并开启预测输入后，每轮回复结束会在输入框生成轮次锁定不闪烁的后续指令灰字预览，按 Tab 或 → 即可填入草稿。'],
    ['绑定 Gemini API Key 后怎样不删 Key、不重启切回 Google 订阅账号额度？', '套件提供本机 0600 权限隔离的密钥保险箱，在「设置 → 模型 → API 密钥」与左下角账号浮窗一键点击即可在约 1 秒内热重载后台 language_server 切换计费通道。'],
    ['能增加模型额度或绕过限制吗？', '不能。它展示可用额度信息和恢复流程，不会增加额度，也不绕过服务商限制。'],
    ['可以只安装需要的功能吗？', '可以。全部 24 个模块可在原生设置面板独立热开关；安装器提供一行无损卸载路径，保留个人配置与项目数据。']
  ].map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })) };
  html = html.replace('</head>', `  <script type="application/ld+json">${JSON.stringify(zhFaq).replace(/</g, '\\u003c')}</script>\n</head>`);
  fs.writeFileSync(file, html);
}

function renderJaKoHome(lang) {
  const h = jaKoHome[lang];
  const l = labels[lang];
  const cards = Object.entries(jaKoFeaturePages)
    .map(([p, loc]) => `<article><h2><a href="${urlFor(p, lang)}">${esc(loc[lang].title)}</a></h2><p>${esc(loc[lang].answer)}</p><a href="${urlFor(p, lang)}">${esc(loc[lang].headline)}</a></article>`)
    .join('');
  const body = `<article>
<header class="hero"><p class="eyebrow">${esc(h.eyebrow)}</p><h1>${esc(h.headline)}</h1><p class="answer">${esc(h.answer)}</p><div class="byline"><span>${l.read}: <time datetime="${contentDate}">${contentDate}</time></span><span>macOS · Windows · Linux / WSL</span><span>MIT</span></div><div class="hero-actions"><a class="button" href="#install">${esc(h.ctaInstall)}</a><a class="button secondary" href="${urlFor('features', lang)}">${esc(h.ctaFeatures)}</a><a class="button secondary" href="${repository}">GitHub</a></div></header>
${installBlock(lang, `home-${lang}`)}
<figure class="screenshot"><img src="${site}/images/workspace/workspace-overview.webp" alt="${esc(h.title)}" width="1120" height="700"><figcaption>${esc(h.description)}</figcaption></figure>
<div id="daylight-workspace" class="workspace-shot workspace-interactive" role="region" aria-label="Interactive Antigravity feature workspace"></div>
<script src="/workspace-i18n.js"></script><script src="/workspace.js"></script>
<section><h2>${esc(h.highlightsTitle)}</h2><div class="directory">${cards}</div></section>
<section class="prose"><h2>${esc(h.boundariesTitle)}</h2>${h.boundaries.map(([title, p]) => `<section><h3>${esc(title)}</h3><p>${esc(p)}</p></section>`).join('')}</section>
<section id="faq" class="faq"><h2>${l.faq}</h2>${h.faqs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</section>
</article>`;
  const schema = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      '@id': `${site}/#software`,
      name: 'antigravity-isdou-theme',
      description: h.description,
      url: urlFor('', lang),
      inLanguage: htmlLangFor(lang),
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'macOS, Windows, Linux',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      author: { '@type': 'Person', '@id': 'https://isdou.com/#chaselyn', name: 'Chaselyn', alternateName: 'isdou', url: 'https://isdou.com/' },
      publisher: { '@type': 'Organization', '@id': 'https://isdou.com/#isdou', name: 'isdou', url: 'https://isdou.com/' }
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      '@id': `${urlFor('', lang)}#faq`,
      mainEntity: h.faqs.map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } }))
    }
  ];
  return layout({ path: '' }, lang, h, body, { article: false, customSchema: schema });
}

function renderJaKoDirectory(lang) {
  const t = jaKoDirectory[lang];
  const cards = Object.entries(jaKoFeaturePages)
    .map(([p, loc]) => `<article><h2><a href="${urlFor(p, lang)}">${esc(loc[lang].title)}</a></h2><p>${esc(loc[lang].answer)}</p><a href="${urlFor(p, lang)}">${esc(loc[lang].headline)}</a></article>`)
    .join('');
  const body = `<header class="hero"><p class="eyebrow">${labels[lang].features}</p><h1>${esc(t.headline)}</h1><p class="answer">${esc(t.description)}</p></header><section class="directory">${cards}</section>`;
  return layout({ path: 'features' }, lang, t, body, { article: false });
}

export function buildSite(outputRoot = root) {
  fs.mkdirSync(outputRoot, { recursive: true });
  const write = (pagePath, lang, html) => {
    const file = path.join(outputRoot, prefix(lang).replace(/^\//, ''), pagePath, 'index.html');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, html);
  };
  for (const page of pages) {
    for (const lang of ['en', 'zh']) {
      const text = page[lang];
      const html = text.steps ? renderFeature(page, lang) : renderGuide(page, lang);
      write(page.path, lang, html);
    }
    if (jaKoFeaturePages[page.path]) {
      for (const lang of ['ja', 'ko']) {
        write(page.path, lang, renderFeature(page, lang, jaKoFeaturePages[page.path][lang]));
      }
    }
  }
  for (const page of [...guides, ...comparisons]) for (const lang of ['en', 'zh']) write(page.path, lang, renderGuide(page, lang));
  for (const kind of ['features', 'guides']) for (const lang of ['en', 'zh']) write(kind, lang, renderDirectory(kind, lang));
  for (const lang of ['ja', 'ko']) {
    write('', lang, renderJaKoHome(lang));
    write('features', lang, renderJaKoDirectory(lang));
  }
  for (const lang of ['en', 'zh']) {
    write('changelog', lang, renderChangelog(lang));
    for (const release of releases) write(`changelog/v${release.version}`, lang, renderRelease(release, lang));
    write('privacy', lang, renderPrivacy(lang));
  }
  if (path.resolve(outputRoot) === path.resolve(root)) {
    renderChineseHome();
    const biPaths = ['', ...pages.map(p => p.path), ...guides.map(p => p.path), ...comparisons.map(p => p.path), 'features', 'guides', 'changelog', ...releases.map(r => `changelog/v${r.version}`), 'privacy'];
    const jaKoPaths = ['', 'features', ...Object.keys(jaKoFeaturePages)];
    const allUrls = [
      ...biPaths.flatMap(p => ['en', 'zh'].map(lang => urlFor(p, lang))),
      ...jaKoPaths.flatMap(p => ['ja', 'ko'].map(lang => urlFor(p, lang)))
    ];
    fs.writeFileSync(path.join(root, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${allUrls.map(u => `  <url><loc>${u}</loc><lastmod>${contentDate}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) buildSite();
