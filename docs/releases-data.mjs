export const releases = [
  {
    version: '1.2.8', date: '2026-12-28', status: 'source',
    en: [
      ['Fix macOS system language detection in anonymous stats', 'On macOS, language detection now reads the system AppleLanguages preference before falling back to shell locale and Intl, which could default to en-US when LANG was unset. Chinese macOS users previously reported as en will correct to zh after updating; Windows and Linux behavior is unchanged.']
    ],
    zh: [
      ['修复 macOS 匿名统计的系统语言识别', 'macOS 上改为优先读取系统 AppleLanguages 偏好，再回退到环境变量与 Intl；此前在 LANG 未设置时 Intl 可能默认返回 en-US，导致中文系统被误记为 en。升级到 1.2.8 后中文 macOS 用户会纠正为 zh；Windows 与 Linux 行为不变。']
    ]
  },
  {
    version: '1.2.7', date: '2026-12-27', status: 'published',
    en: [
      ['Claude Code-style turn-pinned prompt suggestions with zero focus/IME blink', 'Re-architected 70-prompt-suggestions.js around a turn-scoped persistent TurnStore keyed by AgentInputBox React Fiber and Redux trajectorySummaries stepCount plus pure derived visibility—eliminating virtualized-scroll turn false-resets in 200+-step chats, empty macOS IME compositionstart focus blinks, isConvoLoading/notFullyIdle 650ms blackouts, unfocused global Escape dismissals, and 260ms remount gaps across floating-composer expand/collapse or session switches.']
    ],
    zh: [
      ['Claude Code 同款轮次锁定与纯派生预测输入（零聚焦闪烁、零虚拟滚动误清空）', '重构 70-prompt-suggestions.js 预测输入生命周期：直连宿主 AgentInputBox Fiber 与 Redux trajectorySummaries.stepCount 建立轮次持久仓（TurnStore）与纯派生显隐机制，彻底根治 200+ 步长对话虚拟列表滚动误清空、macOS 中文输入法点击空握手闪烁、isConvoLoading 分片刷新触发 650ms 黑屏重出、未聚焦时按 Esc 误杀以及悬浮输入框展开/跨会话切回的 0ms 瞬时直出。']
    ]
  },
  {
    version: '1.2.6', date: '2026-12-27', status: 'published',
    en: [
      ['Unified 3-column Dual Icon Rail shell & browser-hole topbar fix', 'Unified the Dual Icon Rail, Conversation Drawer, and 40px macOS titlebar onto a single continuous matte shell surface (--isdou-shell-bg) from top: 0 with only the main content pane floating as a 14px rounded card. Eliminated the white top-strip cutoff when embedded browser webviews activate data-has-browser-hole, aligned header/card sightlines across all three columns, and unified drawer header action buttons and active pills.'],
      ['Fix ghost prompt suggestions vanishing when focusing the composer', 'Ignored Lexical\'s internal artificial selection-anchor nodes, single empty-paragraph placeholder linebreaks, and host auto-context updates in 70-prompt-suggestions.js, and hardened virtualized scrollback turn matching so moving focus from an external browser/editor pane into the chat input box never prematurely dismisses the predicted prompt.']
    ],
    zh: [
      ['双层图标轨三列一体化雾面壳体与内置浏览器顶栏白条修复', '将顶部 40px 红绿灯标题栏、左侧 48px 图标轨与中间会话抽屉统一收敛到从 y=0 通顶铺设的同一块 --isdou-shell-bg 雾面壳体底布，仅保留右侧主内容区作为 14px 圆角浮卡；彻底消除打开内置浏览器（browser-hole 模式）时左上角露白截断、三列底色不一与高度错位问题，并统一抽屉头幽灵按钮与选中胶囊质感。'],
      ['修复光标从外部移入输入框时预测提示词偶发秒没问题', '在 70-prompt-suggestions.js 中过滤 Lexical 聚焦生成的 artificial 选区锚点节点、单空段落占位换行符及宿主 auto-context 自动上下文同步，并加固虚拟列表重挂载时的轮次指纹比对，确保从右侧浏览器或编辑器切回输入框时已生成的预测输入稳定保留、按 Tab 一键填入。']
    ]
  },
  {
    version: '1.2.5', date: '2026-12-27', status: 'published',
    en: [
      ['Inline External Model Orchestrator inside native Settings → Models', 'Added an External Orchestrator row directly inside Antigravity\'s native Orchestrator settings card (plus a standalone fallback card when native Orchestrator is hidden under custom API keys) so you can select Magpie gateway models, local official CLIs (Codex / Claude / Gemini), or custom @subagents for execution and optional cross-model review right where you configure models.'],
      ['1-click Account Quota ⇄ Gemini API Key switcher without deleting keys or quitting', 'Added a 0600-isolated local Gemini API Key Vault (core/daemon/gemini-key-vault.mjs) and an inline billing-mode toggle in both Settings → Models and the sidebar account popover. Stash your Gemini API key once and switch between Google Account subscription quota and API Key billing in ~1 second via seamless background language_server reload—no key deletion, no re-pasting, and no app quit.'],
      ['Dual Icon Rail sidebar layout & interactive Daylight Workspace', 'Added the optional Dual Icon Rail + collapsible drawer sidebar layout (configurable in Settings → isdou Theme alongside Classic Single), clean circular rail avatar clipping, auto-hiding update indicator when already on the latest release, and an interactive localized Daylight Workspace preview on the documentation homepage.']
    ],
    zh: [
      ['原生「设置 → 模型」同卡直嵌外部模型编排', '在 Antigravity 原生 Orchestrator 设置圆角卡片内部无缝顺延「外部模型编排」与按需展开的「外部审核模型」选择行（自带 API 密钥隐藏原生卡片时自动原位兜底），支持在同一页面下拉直选 Magpie 网关模型、本机官方 CLI（Codex / Claude / Gemini）或自定义 @子Agent，分流执行与独立二审且不占主模型额度。'],
      ['订阅账号额度 ⇄ Gemini API 密钥免删 Key、免退出窗口一键秒切', '新增本机 0600 权限隔离的 Gemini API 密钥保险箱（core/daemon/gemini-key-vault.mjs），并在「设置 → 模型 → API 密钥」卡片首行与左下角账号浮窗同步提供「账号套餐额度 | API 密钥」分段开关；密钥仅需暂存一次即可通过后台 language_server 子进程热重载在 ~1 秒内无损来回切换，告别删 Key 重填与整机重启。'],
      ['双层图标轨侧边栏布局与官网交互式工作台预览', '新增「双层图标轨 / 经典单栏」可切换侧栏布局（可在设置 → isdou 主题实时切换），修复图标轨底部圆形头像裁切并在已是最新版时自动收起升级按钮，同时在多语种文档首页上线交互式 Daylight Workspace 实机功能预览。']
    ]
  },
  {
    version: '1.2.4', date: '2026-12-27', status: 'published',
    en: [
      ['System language distribution in anonymous stats', 'The heartbeat now sends only a coarse system language prefix (zh/en/ja/ko and similar) alongside version, OS, arch, install source, and the random install ID. The worker stores it in D1 and the /stats dashboard shows a cumulative language distribution; existing clients report unknown until they update.']
    ],
    zh: [
      ['匿名统计新增系统语言分布', '心跳现在会在版本、系统、架构、安装来源与匿名安装 ID 之外，仅额外上报系统语言主代码（zh/en/ja/ko 等）；Worker 写入 D1，/stats 看板新增累计语言分布；旧版客户端在升级前显示为 unknown。']
    ]
  },
  {
    version: '1.2.3', date: '2026-12-26', status: 'published',
    en: [
      ['Background automatic program updates', 'When auto-check is enabled, the daemon now downloads, verifies, and installs program updates in the background and restarts only the theme daemon instead of waiting for a manual click. Installs still on 0.x or 1.0–1.2.2 need one manual update first to receive this behavior.']
    ],
    zh: [
      ['后台自动升级程序本体', '开启自动检查更新后，守护进程会在后台自动下载、校验并安装程序更新，仅重启主题守护进程，无需手动点击；仍停留在 0.x 或 1.0–1.2.2 的安装需要先手动更新一次才能获得该能力。']
    ]
  },
  {
    version: '1.2.2', date: '2026-12-26', status: 'published',
    en: [
      ['Live 5-language UI localization (EN / ZH-CN / ZH-TW / JA / KO)', 'Added a lightweight 5-locale UI translation engine (05-ui-locales.js) that follows Antigravity\'s native language setting in real time—translating theme settings, module catalog, quota/context HUD, sidebar, companion, approval bar, external subagents, and workspace tools into Simplified Chinese, Traditional Chinese, English, Japanese, or Korean (falling back to English for other locales) without touching native UI or chat content.']
    ],
    zh: [
      ['功能界面 5 语种实时跟随翻译（简中 / 繁中 / 英 / 日 / 韩）', '新增轻量 5 语种 UI 本地化引擎（05-ui-locales.js），实时监听并跟随 Antigravity 原生语言切换，自动将主题设置、模块目录、配额与上下文 HUD、侧栏、小豆伴侣、审批条、外部子 Agent 工坊及各效率工具界面切换为简体中文、繁体中文、英文、日文或韩文（其余语种默认回退英文），全程零侵入原生界面与对话内容。']
    ]
  },
  {
    version: '1.2.1', date: '2026-12-25', status: 'published',
    en: [
      ['Restore native model selector & remove custom effort bar', 'Removed the custom inline reasoning-effort switcher (.isdou-effort-seg) and model trigger label rewriting so Antigravity renders its native model selector untouched, while keeping the live dual-window quota and context meter in the composer footer.'],
      ['Retire legacy i18n localization module', 'Removed 60-i18n-engine.js and its module toggle now that Antigravity ships full native multi-language support; theme UI modals automatically follow the native document/system locale.']
    ],
    zh: [
      ['恢复原生模型选择器并移除外置推理档位条', '移除了底栏外置推理档位条（.isdou-effort-seg）以及对原生模型按钮文案的改写，完整保留 Antigravity 官方原生模型选择器，同时继续保留实时双窗口配额与上下文徽章。'],
      ['下线独立语言汉化模块', '鉴于 Antigravity 官方已完整支持全语言，正式移除 60-i18n-engine.js 及其设置开关；主题自身弹窗直接跟随原生页面与系统语言。']
    ]
  },
  {
    version: '1.2.0', date: '2026-12-25', status: 'published',
    en: [
      ['SSE streaming & async background jobs for slow reasoning models', 'Upgraded the HTTP external subagent engine to SSE streaming (capturing reasoning_content and content chunks with non-streaming fallback), raised max timeout to 600s, and added automatic 85s background job handoff with poll_model_subagent so long reasoning models never hit MCP host 3-minute timeouts.'],
      ['Inline composer external token badge & glass breakdown popover', 'Added a live amber external token counter (↗ XX.Xk) inside the External Orchestrator composer pill with 12-second silent refresh and a compact glassmorphic breakdown popover showing per-model input/output/cache tokens, tok/s, latest call summary, and 1-click clear.']
    ],
    zh: [
      ['慢思考模型 SSE 流式接收与异步后台任务防超时', 'HTTP 外部子 Agent 引擎升级为 SSE 流式接收（兼容非流式网关，实时追踪思考与正文分片），总超时上限放宽至 600 秒，并新增 85 秒自动转后台任务与 poll_model_subagent 轮询工具，彻底绕开 MCP 单次 3 分钟硬超时。'],
      ['底栏外部 Token 实时微徽标与毛玻璃账单浮层', '在输入框底栏编排胶囊内新增琥珀色外部累计消耗微徽标（↗ XX.Xk，12 秒静默刷新），点击原地弹出极简毛玻璃账单卡，按模型展示输入/输出/缓存 Token、tok/s、最近一次调用明细及一键清空统计。']
    ]
  },
  {
    version: '1.1.1', date: '2026-12-25', status: 'published',
    en: [
      ['Fix External Orchestrator composer pill flicker', 'Anchored the External Orchestrator status pill cleanly after the .isdou-effort-seg reasoning-effort selector instead of competing for the slot immediately after the model button, eliminating periodic DOM repositioning flicker.'],
      ['Clean custom subagent model label', 'Stripped trailing parentheses when shortening custom subagent labels (e.g., rendering kimi-k3.1-pro cleanly instead of kimi-k3.1-pro)).']
    ],
    zh: [
      ['修复外部编排底栏胶囊闪烁', '将外部模型编排运行态胶囊准确锚定在 .isdou-effort-seg 推理档位器之后，不再与档位器互抢模型按钮正后方位置，彻底消除周期性闪烁。'],
      ['修正自定义助手短模型名残留括号', '在底栏胶囊提取自定义助手的模型短名时自动剥离括号，避免出现多余右括号。']
    ]
  },
  {
    version: '1.1.0', date: '2026-12-24', status: 'published',
    en: [
      ['Native-style External Model Orchestrator', 'Added a streamlined External Orchestrator settings card (Orchestrator primary model, Executor model, and optional Reviewer model), an inline toggleable External Orchestrator row directly beneath the native Orchestrator entry in the model selector, and a live composer status pill with 1-click exit back to single-model mode.'],
      ['Global English-first positioning & bilingual UI', 'Promoted the repository README to an English-first global workflow suite (with README.zh-CN.md for Simplified Chinese), updated default i18n behavior to respect the user OS language instead of forcing Chinese on non-Chinese systems, and added live English/Chinese UI switching across External Subagents, Background Approval Bar, and AI Region Check.'],
      ['Hot-reloading MCP bridge & larger context packing', 'Added mtime-based engine hot-reloading to the model-subagents MCP server so updates take effect without restarting Antigravity, and increased workspace file packing limits to 160 KB per file / 256 KB total with safe head-and-tail truncation.']
    ],
    zh: [
      ['原生级外部模型编排（External Orchestrator）', '新增极简 3 行编排模型配置卡（主模型、执行器模型、可选审核模型），在官方模型菜单原生 Orchestrator 正下方直嵌可一键勾选切换（✓）的外部模型编排入口，并在输入框底栏同步展示运行态胶囊与一键退出按钮。'],
      ['全球化 English-First 门面与全模块双语自适应', '主 README 升级为面向全球开发者的英文版（简体中文移至 README.zh-CN.md），默认语言改为严格尊重系统语言而不再对海外系统强切中文，并为外部模型 Subagent、后台审批悬浮条与 AI 节点体检台补齐英/中双语自动切换。'],
      ['MCP 引擎热重载与大文件上下文打包升级', '为 model-subagents MCP 服务增加按文件 mtime 自动热重载机制（热更新免重启生效），并将工作区文件打包上限提升至单文件 160KB / 总计 256KB（超限时保留头尾安全截断）。']
    ]
  },
  {
    version: '1.0.3', date: '2026-12-24', status: 'published',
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
