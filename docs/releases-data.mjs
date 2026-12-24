export const releases = [
  {
    version: '1.0.3', date: '2026-12-24', status: 'source',
    en: [['External subagent token usage visibility', 'Standardized input/output/cached token usage and tokens-per-second reporting across OpenAI/Magpie, Claude CLI, and Gemini CLI subagents, with audit summaries in Subagent Studio and per-call attribution in chat.'], ['Quota separation clarity', 'External subagent responses and audit cards explicitly note external model billing so users can distinguish subagent usage from the primary Antigravity model quota.']],
    zh: [['外部子 Agent Token 消耗可视化', '统一解析 OpenAI/Magpie、Claude CLI 与 Gemini CLI 外部子 Agent 的输入/输出/缓存 Token 与生成速率，并在 Subagent 工坊调用记录、助手卡片、试跑结果及对话回复中透明展示。'], ['主/子模型额度清晰区分', '在外部子 Agent 回复头与账单汇总卡中明确标注外部模型独立计费、不计入 Antigravity 主模型额度。']]
  },
  {
    version: '1.0.2', date: '2026-12-24', status: 'published',
    en: [['External subagent mentions', 'Added an @subagent mention bar above the native popup, a composer assistant picker with inline create/edit, and assistant-name lookup.'], ['Documentation status', 'The repository records v1.0.2. Consult GitHub Releases for the published distribution and its SHA-256-verified assets.']],
    zh: [['外部子 Agent 提及', '在原生弹窗上方增加 @subagent 提及条，支持输入区助手选择、就地创建与编辑，以及按助手名称查找。'], ['文档状态', '仓库记录版本为 v1.0.2；已发布分发包及 SHA-256 校验资产以 GitHub Releases 为准。']]
  },
  {
    version: '1.0.1', date: '2026-12-24', status: 'published',
    en: [['AI node-region diagnostics', 'The node-region probe focuses on Antigravity (Google AI) connectivity and the country code recognized by Google.'], ['Release evidence', 'Published as GitHub Release v1.0.1 on December 24, 2026.']],
    zh: [['AI 节点地区诊断', '节点地区检测聚焦 Antigravity（Google AI）连通性，以及 Google 识别的国家/地区代码。'], ['发布证据', '2026 年 12 月 24 日发布为 GitHub Release v1.0.1。']]
  },
  {
    version: '1.0.0', date: '2026-12-24', status: 'published',
    en: [['External models and project operations', 'Introduced the external model Subagent Studio, AI node scanner, in-place background approval bar, and new Xiaodou companion details.'], ['A broader workspace', 'The release brought together modular appearance, localization, quota visibility, project and asset organization, SkillDex, Worktree Cleaner, and Conversation Fork.']],
    zh: [['外部模型与项目操作', '增加外部模型 Subagent 工坊、AI 节点检测、后台任务原地审批条，以及新的小豆伴侣细节。'], ['更完整的工作台', '版本整合了模块化外观、本地化、额度显示、项目与素材管理、SkillDex、Worktree Cleaner 和对话分叉。']]
  }
];
