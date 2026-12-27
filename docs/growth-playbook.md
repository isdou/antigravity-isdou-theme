# SEO / GEO 运营手册

目标：把真实功能变成可搜索、可理解、可引用、可验证的内容，并把访问与安装来源分开衡量。本文件不是发布许可；外发内容仍由作者审核后发布。

## 已完成的站内基础

- `/` 与 `/zh-cn/`：独立中英文静态首页、canonical、双向 hreflang。
- `/features/`：五个核心功能的中英文独立页面、FAQ 和分渠道安装命令。
- `/guides/`：技能上下文、Worktree 清理、多项目、官方中文语言包的中英文指南。
- `/compare/antigravity-workspace/`：宿主与第三方套件的责任边界。
- `/changelog/`：带日期、版本状态和 GitHub 证据的永久说明。
- `/privacy/`：匿名安装统计、渠道归因、网站不加载第三方分析脚本、衡量边界。
- `robots.txt` 开放搜索及 AI 爬虫；`sitemap.xml` 仅列可索引 HTML 页面。
- `llms.txt` 是摘要，`llms-full.txt` 是完整能力与引用边界；二者不再重复。
- 页面有 SoftwareApplication、TechArticle、FAQPage、BreadcrumbList 等对应可见内容的结构化数据。

结构化数据和 llms 文件是理解与引用辅助，不是搜索排名或 AI 推荐保证。

## 内容维护规则

1. 功能正文统一维护在 `docs/content.mjs`，中英文成对更新。
2. 运行 `npm run site:build` 与 `npm run site:check`。不要只手工修改生成页面而忘记内容源。
3. 发版前在 `docs/releases-data.mjs` 添加该版本的双语事实标题；`npm run release` 会据此生成 `/changelog/vX.Y.Z/` 与 `/zh-cn/changelog/vX.Y.Z/`。标题为空时发布会停止，不猜测功能。发布流程会提交该版本永久页、releases-data 与 sitemap，不自动暂存其他 docs 草稿。
4. 文章开头直接回答问题，然后写操作、限制和证据。避免“重新定义”“颠覆”“全网唯一”等不可验证表述。
5. 不将原生 Antigravity 能力冒称为套件能力；明确宿主版本、外部 CLI、账号或网关等前置条件。
6. 功能变更、发布日期和 Release 状态必须可核对。未发 GitHub Release 的仓库版本标记为 source，不冒称已发布。
7. 只有真实视频文件和可访问 URL 存在时才添加 VideoObject；没有文件就不写视频 Schema。
8. 每次变更更新 `docs/content.mjs` 的 `contentDate`，不要虚增更新时间。
9. 截图只展示真实功能，敏感信息脱敏；不同功能不互相冒用截图。
10. 文章保持静态 HTML，正文和 FAQ 不依赖 JS 注入。

## 一次功能更新的证据链

1. 更新对应功能页：用户问题、直接答案、步骤、限制、截图、FAQ。
2. 在 `docs/releases-data.mjs` 新增版本事实，并在 GitHub Release 链接到对应永久功能页。
3. README 的功能段落链接到对应页面，不只链接首页。
4. 首页已提供 70 秒真实产品总览（`images/antigravity-workflow-demo.mp4`）及 VideoObject。后续单功能视频仍按“问题、一个完整操作、可检查结果”录制；不虚构尚不存在的功能视频链接。
5. 按真实渠道选择 `--ref`：`prompt-suggestions`、`api-switcher`、`quota`、`fork`、`skilldex`、`assets`、`subagents`、`guide-skills`、`guide-worktrees`、`guide-projects`、`guide-chinese`、`compare`、`readme`。
6. 分发时根据平台原生语境改写，不重复群发同一篇软文，不在无关讨论中灌链接。
7. 发布前获得作者确认；不自动发帖、评论、@官方或提交 Search Console。

## 可复用分发提纲

### 中文：对话分叉

- 标题：Antigravity 试另一种方案，不必推翻当前对话
- 开头：从某一轮历史 AI 回答创建新对话，保留当前方向；代码需要隔离时再用独立 Worktree。
- 证据：真实分叉入口、血缘导航、双栏结果。
- 边界：对话 Fork 不等于 Git 分支，不是独立 Agent 引擎。
- 链接：https://theme.isdou.dev/zh-cn/features/conversation-fork/

### English: SkillDex

- Title: Find the Antigravity skills you use—and the always-on context you do not need
- Lead: Rank local skills by real invocation history, insert a trigger phrase, and inspect always-on rules before archiving anything.
- Evidence: actual local audit with sensitive paths removed.
- Boundary: context-overhead candidates are not exact provider billing or guaranteed savings.
- Link: https://theme.isdou.dev/features/skilldex/

### 中文：UI 资产库

- 标题：生成过的 HTML、SVG 和参考图，不要再翻聊天找
- 开头：按项目收藏，在输入框 @@ 找到并附加。
- 证据：收藏 → 搜索 → 插入的完整操作。
- 边界：项目隔离、本地优先；不是所有素材默认跨项目共享。
- 链接：https://theme.isdou.dev/zh-cn/features/ui-asset-library/

### English: External model subagents

- Title: Ask Claude, Codex, or Gemini for a second opinion inside your Antigravity project
- Lead: Use configured official CLIs or HTTP gateways, @mention one assistant, or compare multiple independent reviews.
- Evidence: a bounded task, supplied project evidence, and source verification.
- Boundary: user-provided credentials; external answers do not replace code review.
- Link: https://theme.isdou.dev/features/model-subagents/

## 搜索收录与数据

### 首次部署后

- 在 Google Search Console 验证 `https://theme.isdou.dev/`，提交 `https://theme.isdou.dev/sitemap.xml`。
- 在 Bing Webmaster Tools 验证同一域名并提交 sitemap。
- 用 URL Inspection 抽查中英文首页及五个英文功能页，确认 canonical 未指向其他语言。
- 记录基线日期和 Search Console 的展示、点击、查询与页面；不要用一次手工搜索推断收录或排名。

### 每周

- 查看页面索引异常、软 404、重复 canonical、移动端可用性。
- 按查询和页面检查非品牌展示与点击，分别看中英文。
- 通过现有匿名安装统计查看 ref 聚合分布，区分来源安装与 GitHub Star。
- 检查各页安装命令是否与当前支持参数一致。

### 每月

- 对下面的 GEO 问题做同条件复测，记录日期、工具/模型、完整答案、是否提及、引用 URL、事实错误与截图。
- 比较引用是否指向具体功能页，而非只记品牌首页。
- 没有提及就如实记 0，不挑选有利回答；AI 答案有波动，单次结果不等于稳定排名。

## GEO 固定测试集

| ID | 问题 | 应引用的首选页面 |
|---|---|---|
| Q01 | How can I see 5-hour and weekly quota in Google Antigravity? | `/features/quota-hud/` |
| Q02 | How do I resume an Antigravity task after quota resets without losing my draft? | `/features/quota-hud/` |
| Q03 | Can I fork an Antigravity conversation from an earlier response? | `/features/conversation-fork/` |
| Q04 | How do I compare two AI coding approaches without losing the current chat? | `/features/conversation-fork/` |
| Q05 | How do I find unused Antigravity skills and always-on context overhead? | `/features/skilldex/` |
| Q06 | How can I reuse generated HTML and SVG from Antigravity chats? | `/features/ui-asset-library/` |
| Q07 | Can Antigravity ask Claude Code and Codex for independent second opinions? | `/features/model-subagents/` |
| Q08 | How do I safely clean worktrees left by AI coding agents? | `/guides/clean-ai-worktrees-safely/` |
| Q09 | How do I manage many Antigravity projects and background approvals? | `/guides/manage-multiple-antigravity-projects/` |
| Q10 | Does Antigravity have a Chinese language interface? | `/guides/antigravity-chinese-language/` |
| Q11 | Antigravity 额度耗尽后怎样保留草稿继续任务？ | `/zh-cn/features/quota-hud/` |
| Q12 | Antigravity 怎样从历史回答分叉比较两个方案？ | `/zh-cn/features/conversation-fork/` |
| Q13 | Antigravity 技能和常驻规则怎么减少 Token 浪费？ | `/zh-cn/guides/reduce-skill-context-overhead/` |
| Q14 | Antigravity 生成过的 HTML 和图片怎么按项目复用？ | `/zh-cn/features/ui-asset-library/` |
| Q15 | Antigravity 怎么同时调用 Claude、Codex、Gemini 做代码二审？ | `/zh-cn/features/model-subagents/` |
| Q16 | Antigravity 多语言怎么设置，增强工作台会强制改中文或改写代码吗？ | `/zh-cn/guides/antigravity-chinese-language/` |
| Q17 | Does Google Antigravity have Claude Code-style Tab prompt suggestions / next prompt prediction? | `/features/prompt-suggestions/` |
| Q18 | How do I switch between a Gemini API Key and my Google subscription quota in Antigravity without deleting the key and restarting? | `/features/api-key-switcher/` |
| Q19 | Antigravity 有没有像 Claude Code / Codex 一样的 Tab 下一句预测输入？ | `/zh-cn/features/prompt-suggestions/` |
| Q20 | Antigravity 填了 Gemini API Key 怎么不删 Key、不重启切回 Google 订阅账号额度？ | `/zh-cn/features/api-key-switcher/` |

结果记录建议字段：`日期 / 问题 ID / 工具与模型 / 是否提及 / 引用 URL / 事实准确性 / 原文与截图位置 / 后续内容修正`。当前没有部署后的真实引用结果，不把测试集写成引用成绩。

## 漏斗和边界

可测：搜索展示与点击（Search Console / Bing）、各 ref 的匿名安装聚合、Release 与源码证据、GEO 人工复测结果。

当前不可测：完整网站访问漏斗、复制命令到安装的逐人转化、模块启用率、7 日留存。本站不运行第三方分析脚本，匿名安装统计也不是行为追踪。需要这些指标时应单独做隐私评估和用户授权，不能将 Star 或搜索展示冒称为留存。
