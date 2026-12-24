#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { site, repository, contentDate, pages, guides, comparisons } from './content.mjs';
import { releases } from './releases-data.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const allArticles = [...pages, ...guides, ...comparisons];
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const prefix = lang => lang === 'zh' ? '/zh-cn' : '';
const urlFor = (pagePath, lang = 'en') => `${site}${prefix(lang)}/${pagePath ? `${pagePath}/` : ''}`;
const relativeRoot = pagePath => '../'.repeat(pagePath.split('/').length);
const labels = {
  en: { features: 'Features', guides: 'Guides', compare: 'Compare', releases: 'Releases', language: '中文', skip: 'Skip to content', home: 'Enhancement suite for Google Antigravity', read: 'Last reviewed', source: 'Source', install: 'Install the suite', copy: 'Copy', copied: 'Copied', installNote: 'Requires Node.js 22.13+. Add --without i18n to keep the English interface. Use the installer’s uninstall command to restore Antigravity.', contents: 'On this page', answer: 'Direct answer', problem: 'Why this workflow matters', how: 'How to use it', facts: 'At a glance', faq: 'Frequently asked questions', related: 'Continue reading', back: 'All features', unofficial: 'Independent open-source project; not affiliated with Google.', privacy: 'Privacy and attribution', changelog: 'Release notes' },
  zh: { features: '功能', guides: '指南', compare: '对比', releases: '版本', language: 'English', skip: '跳到正文', home: 'Google Antigravity 开源效率增强套件', read: '最后核对', source: '查看源码', install: '安装增强套件', copy: '复制', copied: '已复制', installNote: '需要 Node.js 22.13+。添加 --without i18n 可保留英文界面；可通过安装器的 uninstall 命令还原 Antigravity。', contents: '本页内容', answer: '直接答案', problem: '为什么需要这个工作流', how: '怎样使用', facts: '能力速览', faq: '常见问题', related: '继续阅读', back: '全部功能', unofficial: '独立开源项目，与 Google 没有隶属关系。', privacy: '隐私与渠道归因', changelog: '版本说明' }
};

function structuredData(page, lang, text) {
  const url = urlFor(page.path, lang);
  const data = [
    { '@context': 'https://schema.org', '@type': 'WebSite', '@id': `${site}/#website`, name: 'antigravity-isdou-theme', url: `${site}/` },
    { '@context': 'https://schema.org', '@type': 'Person', '@id': 'https://isdou.com/#chaselyn', name: 'Chaselyn', alternateName: 'isdou', url: 'https://isdou.com/' },
    { '@context': 'https://schema.org', '@type': 'Organization', '@id': 'https://isdou.com/#isdou', name: 'isdou', url: 'https://isdou.com/' },
    {
    '@context': 'https://schema.org', '@type': 'TechArticle', '@id': `${url}#article`,
    headline: text.title, description: text.description, inLanguage: lang === 'zh' ? 'zh-CN' : 'en',
    datePublished: contentDate, dateModified: contentDate, mainEntityOfPage: url,
    image: page.image ? `${site}/images/${page.image}` : `${site}/images/00-before-after-en.png`,
    author: { '@id': 'https://isdou.com/#chaselyn' }, publisher: { '@id': 'https://isdou.com/#isdou' },
    isPartOf: { '@id': `${site}/#software` }, about: ['Google Antigravity', 'AI coding agents', 'Developer tools']
  }, {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'antigravity-isdou-theme', item: `${site}${prefix(lang)}/` },
      { '@type': 'ListItem', position: 2, name: labels[lang][page.path.split('/')[0]], item: `${site}${prefix(lang)}/${page.path.split('/')[0]}/` },
      { '@type': 'ListItem', position: 3, name: text.title, item: url }
    ]
  }];
  if (text.faqs?.length) data.push({
    '@context': 'https://schema.org', '@type': 'FAQPage', '@id': `${url}#faq`,
    mainEntity: text.faqs.map(([name, answer]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text: answer } }))
  });
  return data;
}

function layout(page, lang, text, body, { article = true } = {}) {
  const l = labels[lang];
  const other = lang === 'zh' ? 'en' : 'zh';
  const url = urlFor(page.path, lang);
  const rootPath = relativeRoot(page.path);
  const schema = article ? structuredData(page, lang, text) : [{
    '@context': 'https://schema.org', '@type': 'CollectionPage', name: text.title, description: text.description,
    url, inLanguage: lang === 'zh' ? 'zh-CN' : 'en', isPartOf: { '@id': `${site}/#website` }
  }];
  return `<!doctype html>
<html lang="${lang === 'zh' ? 'zh-CN' : 'en'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(text.title)} | antigravity-isdou-theme</title>
  <meta name="description" content="${esc(text.description)}">
  <link rel="canonical" href="${url}">
  <link rel="alternate" hreflang="en" href="${urlFor(page.path, 'en')}">
  <link rel="alternate" hreflang="zh-CN" href="${urlFor(page.path, 'zh')}">
  <link rel="alternate" hreflang="x-default" href="${urlFor(page.path, 'en')}">
  <link rel="stylesheet" href="/site.css">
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
  <nav class="nav-links" aria-label="${l.contents}"><a href="${site}${prefix(lang)}/features/">${l.features}</a><a href="${site}${prefix(lang)}/guides/">${l.guides}</a><a href="${site}${prefix(lang)}/compare/antigravity-workspace/">${l.compare}</a><a href="${site}${prefix(lang)}/changelog/">${l.releases}</a></nav>
  <a class="lang" href="${urlFor(page.path, other)}" hreflang="${other === 'zh' ? 'zh-CN' : 'en'}" lang="${other === 'zh' ? 'zh-CN' : 'en'}">${l.language}</a>
</div></header>
<main id="main" class="wrap">${body}</main>
<footer><div class="wrap"><span>© isdou · MIT</span><a href="${repository}">GitHub</a><a href="${repository}/releases">Releases</a><a href="${repository}/issues">Issues</a><a href="${site}${prefix(lang)}/privacy/">${l.privacy}</a><span>${l.unofficial}</span></div></footer>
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
  return allArticles.filter(p => p.path !== current.path && (p.path === current.related || pages.includes(p))).slice(0, 4).map(p => `<a href="${urlFor(p.path, lang)}"><strong>${esc(p[lang].headline)}</strong><span>${esc(p[lang].description)}</span></a>`).join('');
}

function renderFeature(page, lang) {
  const t = page[lang];
  const l = labels[lang];
  const body = `<article>
<header class="hero"><p class="eyebrow">${esc(t.eyebrow)}</p><h1>${esc(t.headline)}</h1><p class="answer">${esc(t.answer)}</p><div class="byline"><span>${l.read}: <time datetime="${contentDate}">${contentDate}</time></span><span>macOS · Windows · Linux / WSL</span><span>MIT</span></div><div class="hero-actions"><a class="button" href="#install">${l.install}</a><a class="button secondary" href="${repository}">GitHub</a></div></header>
${installBlock(lang, page.ref)}
${page.image ? `<figure class="screenshot"><img src="${site}/images/${page.image}" alt="${esc(t.imageAlt)}" width="1120" height="700"><figcaption>${esc(t.imageAlt)}</figcaption></figure>` : ''}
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
    title: isFeature ? 'Antigravity 功能增强：额度、对话、技能、素材与多模型' : 'Antigravity 实用指南：从具体问题到可验证操作',
    headline: isFeature ? '每个增强，都解决一个具体的工作问题。' : '先回答问题，再介绍工具。',
    description: isFeature ? 'Google Antigravity 开源增强功能文档：双额度与续跑、对话分叉、SkillDex、UI 资产库和外部模型 Subagent。' : 'Antigravity 中文与英文实践指南：技能上下文、Worktree 清理、多项目管理和官方中文语言包。'
  } : {
    title: isFeature ? 'Antigravity Workflow Features, Documented with Real Boundaries' : 'Practical Google Antigravity Guides',
    headline: isFeature ? 'Specific improvements for real project work.' : 'Answers before product pitches.',
    description: isFeature ? 'Detailed guides to Antigravity quota, conversation forks, SkillDex, reusable UI assets and external model subagents.' : 'Practical Antigravity guides for skill context, worktree cleanup, multiple projects and official language packs.'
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
    ['客户端匿名安装统计', '更新检查默认经过 updates.isdou.dev，上报当前版本、操作系统、CPU 架构、随机本地安装 ID 和安装来源。服务端保存加盐哈希与聚合计数，不采集账号、邮箱、对话内容、文件路径或明文 IP。可在「设置 → isdou 主题 → 更新、守护与扩展」关闭匿名安装统计。'],
    ['ref 渠道标识', '安装链接可带 --ref 来源，例如 quota、fork、skilldex、assets、subagents、guide-projects 和 readme。它只标识渠道，用于安装来源分布，不包含个人身份。'],
    ['这个网站不运行第三方分析脚本', '页面没有 Google Analytics、广告像素或行为录屏。静态托管平台仍可能按自身机制处理基础请求日志。Search Console 的搜索展示与点击来自搜索引擎，不依赖在本站植入追踪。'],
    ['哪些指标能验证', '可在 Search Console / Bing Webmaster Tools 查看收录、展示和点击；通过匿名安装统计查看 ref 对应的安装；通过 GitHub Release、源码和实机截图核验功能。'],
    ['哪些不能由此推断', '本站无法仅靠这些资料得到完整页面访问漏斗、模块启用率或 7 日留存。不将 Star、搜索展示或引用次数冒称为实际安装和留存。'],
    ['GEO 引用如何检查', '每月用同一组真实问题在主流 AI 搜索入口检查答案，记录日期、问题、是否提及、引用 URL、事实准确性和截图。AI 回答具有波动性，单次结果不是稳定排名。']
  ] : [
    ['Anonymous install statistics', 'Update checks use updates.isdou.dev by default and send the current version, OS, CPU architecture, a random local install ID, and an install source. The server stores salted hashes and aggregates. It does not collect accounts, emails, conversations, file paths, or plaintext IPs. Disable anonymous install statistics in Settings → isdou theme → Updates, guards & extensions.'],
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
    .replace(/<title>[^<]+<\/title>/, '<title>Antigravity 效率工作台：多项目、Claude Code、Codex 与额度管理</title>')
    .replace(/<meta name="description" content="[^"]*" \/>/, '<meta name="description" content="开源 Antigravity 中文工作台：多项目后台提醒、双额度与续跑、对话分叉、UI 素材复用、SkillDex、Claude Code / Codex / Gemini 多模型二审和 AI Worktree 清理。" />')
    .replace(/(<h1 data-i18n="heroTitle">)[^<]+/, '$1一个 Antigravity 工作台，装下多个项目、额度和第二意见。')
    .replace(/(<p class="subtitle" data-i18n="heroSub">)[\s\S]*?(<\/p>)/, '$1跨项目追踪后台任务，直看 5 小时与本周额度，分叉对话、复用 UI 素材、审计技能上下文、清理 AI Worktree；也能在 Antigravity 里调用你自己的 Claude Code、Codex 或 Gemini CLI 做多模型二审。$2')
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
    ['它只是一个视觉主题吗？', '不是。主题与官方语言包只是其中一部分，套件还提供可选的项目、额度、素材、技能、对话分叉、Worktree 和外部模型审阅工作流。'],
    ['能增加模型额度或绕过限制吗？', '不能。它展示可用额度信息和恢复流程，不会增加额度，也不绕过服务商限制。'],
    ['可以只安装需要的功能吗？', '可以。主要模块在原生设置集成中独立开关；安装器提供可逆卸载路径，保留个人配置与项目数据。']
  ].map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })) };
  html = html.replace('</head>', `  <script type="application/ld+json">${JSON.stringify(zhFaq).replace(/</g, '\\u003c')}</script>\n</head>`);
  fs.writeFileSync(file, html);
}

export function buildSite(outputRoot = root) {
  fs.mkdirSync(outputRoot, { recursive: true });
  const write = (pagePath, lang, html) => {
    const file = path.join(outputRoot, prefix(lang).replace(/^\//, ''), pagePath, 'index.html');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, html);
  };
  for (const page of pages) for (const lang of ['en', 'zh']) {
    const text = page[lang];
    const html = text.steps ? renderFeature(page, lang) : renderGuide(page, lang);
    write(page.path, lang, html);
  }
  for (const page of [...guides, ...comparisons]) for (const lang of ['en', 'zh']) write(page.path, lang, renderGuide(page, lang));
  for (const kind of ['features', 'guides']) for (const lang of ['en', 'zh']) write(kind, lang, renderDirectory(kind, lang));
  for (const lang of ['en', 'zh']) {
    write('changelog', lang, renderChangelog(lang));
    for (const release of releases) write(`changelog/v${release.version}`, lang, renderRelease(release, lang));
    write('privacy', lang, renderPrivacy(lang));
  }
  if (path.resolve(outputRoot) === path.resolve(root)) {
    renderChineseHome();
    const paths = ['', ...pages.map(p => p.path), ...guides.map(p => p.path), ...comparisons.map(p => p.path), 'features', 'guides', 'changelog', ...releases.map(r => `changelog/v${r.version}`), 'privacy'];
    fs.writeFileSync(path.join(root, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.flatMap(p => ['en', 'zh'].map(lang => `  <url><loc>${urlFor(p, lang)}</loc><lastmod>${contentDate}</lastmod></url>`)).join('\n')}\n</urlset>\n`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) buildSite();
