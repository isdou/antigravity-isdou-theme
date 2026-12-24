import { additionalFeatures } from './features-extra.mjs';

export const site = 'https://theme.isdou.dev';
export const repository = 'https://github.com/isdou/antigravity-isdou-theme';
export const contentDate = '2026-12-24';

export const pages = [
  {
    path: 'features/quota-hud', ref: 'quota', image: 'workspace/quota-detail.webp',
    en: {
      title: 'Google Antigravity Quota HUD: See 5-Hour and Weekly Limits',
      description: 'See Google Antigravity 5-hour and weekly quota in the composer, compare account snapshots, and resume interrupted work with drafts and attachments where possible.',
      eyebrow: 'Quota, accounts, and interrupted work',
      headline: 'Know your Antigravity quota before it runs out.',
      answer: 'antigravity-isdou-theme adds a dual quota HUD to Google Antigravity: remaining 5-hour and weekly model-pool allowances, reset times, reasoning effort, and live generation metrics appear beside the composer. After a quota reset or account switch, a resume action helps continue the interrupted task while preserving drafts and attachments where possible.',
      problem: 'A remaining percentage in a separate window tells you when to stop. It does not help you decide which account to use or recover the work already in progress. This enhancement keeps quota, account snapshots, and recovery in the same workflow.',
      imageAlt: 'Antigravity composer with five-hour and weekly quota, account snapshots, and auto-resume',
      steps: [
        ['Install the suite with quota modules enabled', 'The quota display lives in the existing Antigravity composer. No separate monitoring window is required.'],
        ['Check both windows before a long task', 'The HUD groups models that share a quota pool and shows the five-hour and weekly remaining percentages and reset times.'],
        ['Compare snapshots before switching accounts', 'Use the native account switcher and the last recorded allowance snapshot for each account. A snapshot is not a live guarantee of current availability.'],
        ['Resume after a reset or account switch', 'When the suite detects an interrupted task, use the resume banner. Review the restored draft and attachments before sending.']
      ],
      facts: [['Where', 'Beside the native composer'], ['Quota windows', '5 hours + weekly'], ['Also visible', 'Reasoning effort, tok/s, context and cache metrics'], ['Recovery', 'User-triggered resume after reset or account switch']],
      faqs: [
        ['Does this increase my Antigravity quota?', 'No. The suite displays quota information already available to the client and provides recovery controls. It does not increase allowances or bypass provider limits.'],
        ['Are account quota snapshots real-time?', 'No. They are the last recorded snapshots, intended to reduce blind switching. Confirm the account state after switching.'],
        ['Does auto-resume send work without my involvement?', 'The resume banner is an in-context recovery action. Review the draft and attachments before continuing; external publishing or unattended actions are not part of this workflow.']
      ]
    },
    zh: {
      title: 'Antigravity 额度怎么看？5 小时与本周双额度、切号与续跑',
      description: '在 Antigravity 输入区查看 5 小时和本周额度、恢复时间与账号余量快照；额度恢复或切号后继续中断任务，尽量保留草稿和附件。',
      eyebrow: '额度、账号与中断恢复',
      headline: '在 Antigravity 额度耗尽前，就看见余量。',
      answer: 'antigravity-isdou-theme 为 Google Antigravity 增加双额度 HUD：在输入区直接查看模型池的 5 小时与本周剩余额度、恢复时间、思考档位和生成指标。额度恢复或切换账号后，可通过续跑入口继续中断任务，并尽量保留原有草稿和附件。',
      problem: '独立额度监控窗口只能告诉你还剩多少，却不能决定该切哪个账号，也不会替你找回正在输入的内容。这套增强把额度、账号快照和恢复操作放回同一个工作流程。',
      imageAlt: 'Antigravity 输入区的双额度、账号快照与自动续跑界面',
      steps: [
        ['安装并启用额度模块', '额度直接显示在 Antigravity 原生输入区，不需要另开监控窗口。'],
        ['长任务前检查两个时间窗口', '同一模型池会合并展示，可查看 5 小时与本周余量百分比和恢复时间。'],
        ['切号前比较账号快照', '通过原生切号入口查看各账号上次记录的余量。快照用于减少盲切，不代表实时保证。'],
        ['恢复额度或切号后续跑', '检测到中断任务时，使用续跑横条；发送前检查已恢复的草稿与附件。']
      ],
      facts: [['位置', '原生输入区旁边'], ['额度窗口', '5 小时 + 本周'], ['同时显示', '思考档位、tok/s、上下文与缓存指标'], ['恢复方式', '额度恢复或切号后由用户续跑']],
      faqs: [
        ['它能增加 Antigravity 额度吗？', '不能。套件显示客户端已有的额度信息并提供恢复入口，不会增加额度或绕过服务商限制。'],
        ['账号余量快照是实时的吗？', '不是。它是上次记录的快照，用于减少盲目切号；切换后仍需确认账号当前状态。'],
        ['自动续跑会不经确认直接发送吗？', '续跑横条是当前会话内的恢复操作。继续前应检查草稿与附件；外部发布和无人值守操作不属于这个流程。']
      ]
    }
  },
  {
    path: 'features/conversation-fork', ref: 'fork', image: 'workspace/fork-detail.webp',
    en: {
      title: 'How to Fork a Google Antigravity Conversation from Any Turn',
      description: 'Branch a Google Antigravity conversation from an earlier AI response, preserve the current direction, explore in a Git worktree, and compare branches side by side.',
      eyebrow: 'Conversation Fork and lineage',
      headline: 'Try another direction without losing the one that works.',
      answer: 'Yes. antigravity-isdou-theme adds Conversation Fork to Google Antigravity. You can create a new Antigravity conversation from an earlier AI response, retain the original branch, optionally explore in a separate Git worktree, and compare the resulting directions side by side.',
      problem: 'Starting a new chat loses useful context; continuing the same chat can overwrite a promising direction. Forking keeps the selected turn as the decision point, so two approaches can be evaluated without treating the first answer as final.',
      imageAlt: 'Conversation Fork lineage navigation and side-by-side comparison in Antigravity',
      steps: [
        ['Find the response you want to branch from', 'Use the Fork action below a historical AI response, rather than copying the whole conversation into a new chat.'],
        ['Choose the working location', 'Continue in the current directory or create an isolated Git worktree for implementation work.'],
        ['Give the new branch a different instruction', 'Describe the alternative approach. The original conversation remains available.'],
        ['Compare lineage and outcomes', 'Use lineage navigation and split comparison to inspect how the branches differ before choosing a direction.']
      ],
      facts: [['Branch point', 'A historical AI response'], ['Execution', 'A real Antigravity conversation'], ['Optional isolation', 'A separate Git worktree'], ['Review', 'Lineage navigation and split comparison']],
      faqs: [
        ['Is Conversation Fork the same as Git branching?', 'No. Conversation Fork branches the AI discussion. A separate Git worktree is optional when you also want isolated code changes.'],
        ['Does forking delete the original conversation?', 'No. The purpose is to preserve the original direction while creating a new conversation from the selected response.'],
        ['Is this an independent agent runtime?', 'No. Each branch maps to an Antigravity conversation and uses the host application for execution and permissions.']
      ]
    },
    zh: {
      title: 'Antigravity 对话分叉：从历史回答开分支并对比方案',
      description: '从 Antigravity 任意历史 AI 回答创建对话分支，保留当前方案，可配合独立 Git Worktree 探索，并双栏比较不同方向。',
      eyebrow: '对话分叉与血缘导航',
      headline: '另一种方案，不必以推翻当前方案为代价。',
      answer: '可以。antigravity-isdou-theme 为 Google Antigravity 增加 Conversation Fork：从某一轮历史 AI 回答创建新的 Antigravity 对话，保留原分支；需要时可放入独立 Git Worktree 探索，再双栏比较不同方向的结果。',
      problem: '新开聊天会丢失已有上下文，继续当前聊天又可能把一个可行方向改坏。分叉把选中的回答保留为决策点，让多个方案都能被检查，而不是被迫接受第一个答案。',
      imageAlt: 'Antigravity 对话分叉的血缘导航与双栏比较',
      steps: [
        ['找到希望分叉的历史回答', '使用该轮 AI 回答下方的 Fork 操作，不必把整段聊天记录复制到新会话。'],
        ['选择工作位置', '可在当前目录继续，也可创建独立 Git Worktree 隔离代码改动。'],
        ['给新分支下达不同指令', '描述想尝试的方案，原对话仍然保留。'],
        ['比较血缘与结果', '通过血缘导航和双栏比较检查差异，再决定采用哪个方向。']
      ],
      facts: [['分叉位置', '某一轮历史 AI 回答'], ['执行方式', '真实的 Antigravity 对话'], ['可选隔离', '独立 Git Worktree'], ['验收方式', '血缘导航与双栏比较']],
      faqs: [
        ['对话 Fork 等于 Git 分支吗？', '不等于。Conversation Fork 分叉的是 AI 对话；需要隔离代码时，才选择额外的 Git Worktree。'],
        ['分叉会删除原对话吗？', '不会。它的目的正是保留原方向，同时从指定回答创建新对话。'],
        ['这是另一套独立 Agent 引擎吗？', '不是。每个分支都对应 Antigravity 对话，仍由宿主应用负责执行与权限确认。']
      ]
    }
  },
  {
    path: 'features/skilldex', ref: 'skilldex', image: 'workspace/real-05b-skilldex-audit.webp',
    en: {
      title: 'SkillDex: Audit Antigravity Skills and Always-On Token Overhead',
      description: 'Rank local Antigravity skills by actual use, insert trigger phrases, audit always-on rules and duplicate skills, and restore archived items when needed.',
      eyebrow: 'SkillDex and context overhead',
      headline: 'Find the skills you use—and the context you waste.',
      answer: 'SkillDex is a local workbench for Google Antigravity that organizes installed skills by category and real invocation frequency. It also identifies always-on rules and duplicate skill definitions that may add prompt overhead to every turn. Unused items can be moved into storage and restored later.',
      problem: 'Installing more skills does not guarantee that you can remember or invoke them. Meanwhile, always-on instructions and duplicate definitions can be loaded repeatedly. SkillDex addresses discovery and context hygiene together instead of treating every installed skill as equally useful.',
      imageAlt: 'SkillDex audit showing always-on rules and duplicate skills in Antigravity',
      steps: [
        ['Open SkillDex', 'Use ⌘⇧K on macOS or Ctrl+Shift+K on Windows and Linux.'],
        ['Find skills from real usage', 'Browse categories and the local invocation-frequency ranking. Select a skill to insert its trigger phrase into the composer.'],
        ['Review always-on rules and duplicates', 'Inspect the reported source and duplication before changing anything. The audit is a diagnostic view, not a universal token-saving promise.'],
        ['Archive, do not blindly delete', 'Move unused items into storage and restore them when needed. Review project-specific instructions before archiving them.']
      ],
      facts: [['Skill ranking', 'Local invocation history'], ['Audit targets', 'Always-on rules and duplicate skill definitions'], ['Insertion', 'One-click trigger phrase in the composer'], ['Cleanup', 'Restorable storage, not forced deletion']],
      faqs: [
        ['Does SkillDex delete unused skills?', 'It is designed around restorable storage rather than irreversible deletion. Check the selected source before archiving an item.'],
        ['Does SkillDex report exact model billing?', 'No. It surfaces local skill usage and context-overhead signals. Exact billing and tokenizer accounting depend on the model and provider.'],
        ['Does the workbench permanently inject an MCP tool schema?', 'The suite describes these built-in workbenches as local daemon-driven interfaces without permanent MCP tool-schema injection. The optional separately packaged plugins should be evaluated by their own manifests.']
      ]
    },
    zh: {
      title: 'SkillDex：Antigravity 技能使用排行与常驻 Token 审计',
      description: '按真实使用频率整理 Antigravity 本地技能，一键填入触发口令，检查 always-on 规则和重复技能，并可恢复收纳内容。',
      eyebrow: '技能图鉴与上下文损耗',
      headline: '常用的技能找得到，白花的上下文看得见。',
      answer: 'SkillDex 是 Google Antigravity 的本地技能工作台：按分类和真实调用频率整理已安装技能，同时检查可能在每轮对话中增加提示词开销的 always-on 规则与重复技能。不用的内容可移入收纳箱，之后恢复。',
      problem: '技能装得越多，不代表越记得住、越会调用；always-on 指令和重复定义还可能被反复加载。SkillDex 同时解决技能发现与上下文整理，而不是默认每个已安装技能都有同等价值。',
      imageAlt: 'SkillDex 对 Antigravity 常驻规则与重复技能的审计界面',
      steps: [
        ['打开 SkillDex', 'macOS 使用 ⌘⇧K，Windows / Linux 使用 Ctrl+Shift+K。'],
        ['按真实使用找技能', '浏览分类和本地调用频率排行，点击技能即可把触发口令填入输入区。'],
        ['检查常驻规则和重复项', '修改前核对来源与重复关系。审计用于发现问题，不是无条件节省 Token 的承诺。'],
        ['收纳，而不是盲目删除', '把不用的项目移入收纳箱，需要时恢复；项目专用指令应先确认用途再处理。']
      ],
      facts: [['技能排行', '本地调用历史'], ['审计对象', 'always-on 规则与重复技能定义'], ['快速调用', '一键填入触发口令'], ['清理方式', '可恢复收纳，不强制删除']],
      faqs: [
        ['SkillDex 会删除不用的技能吗？', '它采用可恢复的收纳方式，而不是不可逆删除。操作前仍应检查选中的来源。'],
        ['SkillDex 显示的是精确模型账单吗？', '不是。它展示本地技能使用与上下文开销信号；精确计费和 Token 统计取决于模型及服务商。'],
        ['工作台会永久注入 MCP 工具 Schema 吗？', '套件的内置工作台由本地守护进程驱动，不永久注入 MCP 工具 Schema。单独提供的可选插件应以各自清单为准。']
      ]
    }
  },
  {
    path: 'features/ui-asset-library', ref: 'assets', image: 'promo/09-asset-library.png',
    en: {
      title: 'Reuse Antigravity Images, HTML and SVG with a UI Asset Library',
      description: 'Save generated images, SVG, HTML prototypes, documents and code by project in Antigravity; find and attach references with @@ mentions.',
      eyebrow: 'Project UI Asset Library',
      headline: 'Generated assets should not disappear into chat history.',
      answer: 'The Project UI Asset Library in antigravity-isdou-theme saves images, SVG, HTML prototypes, documents, and code snippets from Antigravity conversations. Assets are organized by project and can be searched and attached from the composer with @@ mentions, avoiding a manual search through old chats.',
      problem: 'A generated reference image or prototype often has value beyond the answer that created it. A project-scoped library makes those artifacts reusable inputs, rather than leaving them as one-time chat output.',
      imageAlt: 'Project-scoped UI asset library and quick reference insertion in Antigravity',
      steps: [
        ['Save an artifact from a conversation', 'Use the save action on supported generated images, HTML/SVG prototypes, documents, or code snippets.'],
        ['Keep assets in their project context', 'Organize saved items with groups and tags. The library separates assets by project.'],
        ['Type @@ in the composer', 'Search for the desired reference and insert it without browsing through the entire conversation.'],
        ['Close the design-review loop', 'Optionally import a ui-audit-board report, decide how to handle each issue, and attach post-fix screenshots and verification notes.']
      ],
      facts: [['Asset types', 'Images, SVG, HTML, documents and code'], ['Organization', 'Project, group and tags'], ['Composer shortcut', '@@ search and attach'], ['Optional review', 'ui-audit-board decisions and post-fix evidence']],
      faqs: [
        ['Is the asset library a cloud design service?', 'No. It is a local-first project workbench. Review the privacy documentation for update checks and optional anonymous installation statistics.'],
        ['Does @@ search every project by default?', 'The library is project-scoped so unrelated project assets do not become one shared, undifferentiated attachment pool.'],
        ['Can it only save images?', 'No. It supports generated images as well as HTML/SVG prototypes, documents, and code snippets from conversations.']
      ]
    },
    zh: {
      title: 'Antigravity UI 资产库：用 @@ 复用图片、HTML 与 SVG',
      description: '按项目收藏 Antigravity 对话中的图片、SVG、HTML 原型、文档和代码，通过 @@ 搜索并插入参考素材，不再翻旧聊天。',
      eyebrow: '项目 UI 资产库',
      headline: '生成过的素材，不该只用一次。',
      answer: 'antigravity-isdou-theme 的项目 UI 资产库可以收藏 Antigravity 对话中的图片、SVG、HTML 原型、文档和代码片段。素材按项目整理，在输入区输入 @@ 即可搜索并附加参考，无需重新翻找旧对话。',
      problem: '一张参考图或一个原型的价值，通常不限于生成它的那一轮回答。按项目隔离的资产库把这些产物变成可复用输入，而不是一次性的聊天输出。',
      imageAlt: 'Antigravity 项目 UI 资产库与 @@ 快速引用',
      steps: [
        ['从对话收藏产物', '对支持的生成图片、HTML/SVG 原型、文档或代码片段使用收藏操作。'],
        ['保留项目上下文', '按项目和分组、标签整理，避免不同项目的素材混为一团。'],
        ['在输入区输入 @@', '搜索需要的参考素材并插入，不必浏览整段历史对话。'],
        ['完成设计审阅闭环', '可选导入 ui-audit-board 报告，逐项决定处理方式，并上传修复实拍图与验收说明。']
      ],
      facts: [['素材类型', '图片、SVG、HTML、文档和代码'], ['整理方式', '项目、分组与标签'], ['输入区快捷键', '@@ 搜索并附加'], ['可选审阅', '审计决策与修复后证据']],
      faqs: [
        ['资产库是云端设计服务吗？', '不是。它是本地优先的项目工作台；更新检查与可选匿名安装统计请查阅隐私说明。'],
        ['@@ 默认搜索所有项目吗？', '资产库按项目隔离，避免无关项目素材混成一个没有区分的附件池。'],
        ['只能收藏图片吗？', '不是。还支持对话中的 HTML/SVG 原型、文档和代码片段。']
      ]
    }
  },
  {
    path: 'features/model-subagents', ref: 'subagents', image: null,
    en: {
      title: 'External Model Orchestrator & Claude/Codex Subagents for Google Antigravity',
      description: 'Pair Google Antigravity with an External Model Orchestrator and @Subagent routing across Magpie, Ollama, OpenAI-compatible gateways, Codex CLI, and Claude Code CLI — with separate external token tracking.',
      eyebrow: 'External Model Orchestrator & Subagents',
      headline: 'Orchestrate external models without leaving Antigravity.',
      answer: 'antigravity-isdou-theme adds both an External Model Orchestrator and an @Subagent Studio to Google Antigravity. Pair your active primary chat model with external Executor and optional Reviewer models via Magpie, Ollama, OpenAI-compatible gateways, or local official Codex, Claude Code, and Gemini CLIs. Toggle External Orchestrator directly from the native model menu, mention any assistant with @name, and inspect external token usage separately from your primary Antigravity quota.',
      problem: 'A second model is useful when it receives a bounded task and relevant project evidence—not when it becomes another disconnected chat. Keeping External Orchestrator and @Subagent delegation inside Antigravity lets you route heavy drafting, code review, or second opinions to faster or specialized external models while keeping every response verifiable against your workspace.',
      imageAlt: 'External Model Orchestrator and Subagent configuration for Google Antigravity',
      steps: [
        ['Configure an Executor or Reviewer model', 'Press ⌥⇧S (or Alt+Shift+S) or click the gear next to External Orchestrator in the model menu. Pick any model from local Magpie / Ollama / OpenAI-compatible gateways or installed Codex / Claude Code / Gemini CLIs.'],
        ['Toggle External Orchestrator in the model menu', 'Click External Orchestrator right beneath the native Orchestrator entry in the model dropdown to switch on (✓). A live status pill appears beside the composer model selector with a 1-click × exit back to single-model mode.'],
        ['Delegate directly with @name or parallel review', 'Type @ in the composer (or click the robot icon) to pick or create a custom subagent inline, then delegate scoped reviews, debugging, or parallel second opinions within workspace file boundaries.'],
        ['Verify outputs and separate token usage', 'Every external call reports input/output/cached tokens and tok/s separately from your primary Antigravity quota. Always verify important claims against your source and tests before applying changes.']
      ],
      facts: [['Orchestrator mode', 'Primary chat model + external Executor & optional Reviewer'], ['HTTP & CLI engines', 'Magpie, Ollama, OpenAI-compatible APIs + Codex / Claude / Gemini CLI'], ['Token transparency', 'Per-call input/output/cache tokens & tok/s tracked separately from primary quota'], ['Safety guardrails', 'Automatic antigravity/* loopback block, 0600 local secrets, read-only CLI defaults']],
      faqs: [
        ['How do I switch External Model Orchestrator on or off?', 'Open the native model selector in the composer and click External Orchestrator right below the native Orchestrator row to toggle it on (✓) or off, or click × on the active status pill beside the model selector.'],
        ['Does external subagent usage consume my Antigravity primary quota?', 'External model execution is billed through the external gateway or CLI account you configured, not your Antigravity model pool. The main Antigravity model only handles orchestration and integration turns.'],
        ['Do I need every external CLI installed?', 'No. Configure only the gateways or CLIs you already use. Availability depends on your local gateway, CLI installation, or API credentials.'],
        ['Does the suite provide model credentials?', 'No. You supply your own local gateways, CLI logins, or API keys. Secrets are stored locally with 0600 permissions where supported.']
      ]
    },
    zh: {
      title: 'Antigravity 外部模型编排（Orchestrator）与多模型 @Subagent',
      description: '把 Magpie、Ollama、OpenAI 兼容网关与 Codex、Claude Code、Gemini 官方 CLI 接入 Google Antigravity：模型菜单一键切换外部编排、@助手直呼与外部 Token 透明账单。',
      eyebrow: '外部模型编排与 @Subagent 工坊',
      headline: '不必离开项目，就能用外部模型协同编排与二审。',
      answer: 'antigravity-isdou-theme 为 Google Antigravity 提供原生级「外部模型编排（External Orchestrator）」与「@子Agent 工坊」。将当前对话主模型与 Magpie、Ollama、OpenAI 兼容网关或本机 Codex、Claude Code、Gemini CLI 搭配为执行器与可选审核模型；在官方模型菜单一键勾选切换，或用 @助手名 直接委派任务，并独立展示外部模型 Token 消耗。',
      problem: '第二模型只有在拿到明确任务和项目证据时才有价值，而不是变成另一个与项目脱节的聊天窗口。在 Antigravity 内置外部编排与 @委派，既能把重排查、起草和代码二审分流到外部模型以节省主额度，又能让每条结论留在当前工作区核验。',
      imageAlt: 'Antigravity 外部模型编排与 Subagent 配置界面',
      steps: [
        ['配置执行器或审核模型', '按 ⌥⇧S（Windows/Linux 按 Alt+Shift+S）或点模型菜单里的配置齿轮，直接选择本机 Magpie / Ollama 网关模型或已安装的 Codex / Claude Code / Gemini CLI。'],
        ['在模型菜单一键切换外部编排', '在原生 Orchestrator 正下方点击「外部模型编排」即可勾选启用（✓），输入框底栏会同步亮出运行态胶囊，点 × 随时切回单模型。'],
        ['聊天里直接 @助手名 或并发二审', '输入 @ 或点左下角小机器人图标即可点选或新建外部助手，Tab 上屏 @名字 直接发起定向分析或并发二审。'],
        ['核对外部 Token 账单并验真', '每次调用均透明展示输入/输出/缓存 Token 与 tok/s，并明确与主模型额度隔离；关键修改前仍需结合源码与测试核验。']
      ],
      facts: [['编排模式', '主模型规划 + 外部执行器与可选审核模型'], ['支持引擎', 'Magpie / Ollama / OpenAI 兼容网关 + Codex / Claude / Gemini CLI'], ['用量透明', '单次与累计 Token、tok/s 独立统计，不计入主模型额度'], ['安全边界', '拦截 antigravity/* 回环、0600 密钥隔离、CLI 默认只读沙箱']],
      faqs: [
        ['怎么一键开启或退出外部模型编排？', '点输入框左下角模型下拉菜单，紧挨着原生 Orchestrator 下方点击「外部模型编排」即可勾选切换（✓）；开启后也可直接点底栏「编排」胶囊上的 × 切回单模型。'],
        ['外部子 Agent 会消耗我的 Antigravity 主模型额度吗？', '外部执行器与子 Agent 的推理走你自己配置的外部网关或 CLI 账号，独立计费统计，不计入 Antigravity 主模型池；主模型只负责规划与整合。'],
        ['需要安装所有外部 CLI 吗？', '不需要。只配置你实际使用的引擎；可用性取决于本机 CLI、账号或 HTTP 服务。'],
        ['套件会提供模型凭据吗？', '不会。你配置自己的接口、账号和凭据；支持的平台上，密钥以 0600 权限保存在本地。']
      ]
    }
  }
];

export const guides = [
  {
    path: 'guides/claude-codex-second-opinion', ref: 'guide-review', related: 'features/model-subagents',
    en: { title: 'How to Get Claude Code and Codex Second Opinions in Antigravity', headline: 'A practical multi-model review, without a second agent runtime.', description: 'Configure local Claude Code and Codex CLIs as read-only Antigravity subagents, delegate bounded reviews with @name, compare answers and verify against source.', answer: 'Install antigravity-isdou-theme, configure your installed official Claude Code or Codex CLI in Subagent Studio, then mention the assistant with @name and a bounded task. Use parallel delegation for independent reviews, compare agreements and disagreements, and verify every important claim against source and tests. Your provider accounts and external token usage remain separate from the main Antigravity model quota.', sections: [['Prepare only the engines you use', 'Install and authenticate the official Claude Code or Codex CLI separately. Open Subagent Studio with ⌥⇧S on macOS or Alt+Shift+S on Windows and Linux, and configure the local assistant. No model credentials are supplied by the suite.'], ['Give each reviewer a bounded task', 'Use @assistant-name followed by a specific review question. Supply relevant project context within workspace boundaries; do not ask an external model to approve an unexplained deployment or external action.'], ['Preserve independent perspectives', 'For two or more reviewers, delegate the same scoped question in parallel rather than giving one reviewer the other’s conclusion first. Keep CLI reviewers read-only by default.'], ['Verify and decide in the main project', 'Compare findings, inspect the actual diff, and run relevant tests. The host Antigravity conversation remains the place to inspect and take over work; an external answer is not proof.'], ['Read external usage separately', 'The suite can display input, output, cached tokens and tokens per second where the configured engine supplies them. External subagent billing is separate from the primary Antigravity model quota.']], faqs: [['Do Claude Code and Codex need separate accounts?', 'Yes. You configure and authenticate each local official CLI or HTTP provider separately; availability depends on your own accounts.'], ['Can both reviewers edit the same project?', 'The default CLI workflow is read-only to reduce conflicts. Keep review read-only and decide in the primary project which changes to apply.'], ['Does external token usage consume the main Antigravity quota?', 'External subagent usage is independently attributed to its configured provider. The suite explicitly distinguishes it from the main Antigravity quota.']] },
    zh: { title: 'Antigravity 如何调用 Claude Code 和 Codex 做独立二审？', headline: '多模型审阅可以落地，不必再造一套 Agent 引擎。', description: '把本机 Claude Code、Codex 官方 CLI 配置成默认只读的 Antigravity 子 Agent，用 @助手名委派审阅，比较异同并对照源码验收。', answer: '安装 antigravity-isdou-theme，在 Subagent 工坊配置已安装的 Claude Code 或 Codex 官方 CLI，然后用 @助手名 加具体任务进行委派。可并发获取独立审阅，比较结论异同，再对照源码与测试核验。各服务商账号和外部 Token 消耗独立于 Antigravity 主模型额度。', sections: [['只准备你使用的引擎', '分别安装并登录 Claude Code 或 Codex 官方 CLI。macOS 用 ⌥⇧S、Windows / Linux 用 Alt+Shift+S 打开 Subagent 工坊，配置本机助手；套件不提供模型凭据。'], ['给每位审阅者明确任务', '使用 @助手名 加具体审阅问题，在工作区边界内提供相关项目上下文。不要让外部模型批准未解释的部署或外部操作。'], ['保留独立判断', '两位以上审阅者应并发回答同一项边界清晰的任务，不要先把另一人的结论交给其中一位。CLI 审阅默认只读。'], ['回到主项目核验与决策', '比较发现的问题，检查实际 Diff 并运行相关测试。Antigravity 主对话仍是检查和接管工作的地方，外部回答本身不是证据。'], ['单独查看外部用量', '引擎提供数据时，套件显示输入、输出、缓存 Token 与生成速率。外部子 Agent 计费与 Antigravity 主模型额度分开。']], faqs: [['Claude Code 和 Codex 需要独立账号吗？', '需要。分别配置并登录本机官方 CLI 或 HTTP 服务商，可用性取决于你的账号。'], ['两个审阅者能同时修改同一项目吗？', '默认 CLI 工作流只读，减少冲突。保留只读审阅，再由主项目决定采用哪些修改。'], ['外部 Token 会消耗 Antigravity 主模型额度吗？', '外部子 Agent 用量归属于所配置服务商，套件会明确区分它与 Antigravity 主模型额度。']] }
  },
  {
    path: 'guides/reduce-skill-context-overhead', ref: 'guide-skills', related: 'features/skilldex',
    en: { title: 'How to Reduce Skill and Always-On Rule Overhead in Antigravity', headline: 'A careful cleanup starts with evidence, not deletion.', description: 'A practical Antigravity context audit: inventory skills, identify repeated always-on instructions, archive unused items, and validate the workflow afterward.', answer: 'Start by inventorying skills and always-on rules, then identify duplicates and unused entries. Archive rather than delete, and run a representative task afterward. SkillDex helps with local discovery and auditing; it does not guarantee a specific token or cost reduction.', sections: [['Inventory what is actually installed', 'List global and workspace skills, custom instructions, and always-on rules. A skill that is rarely invoked can still be useful; a rule loaded every turn deserves closer scrutiny.'], ['Separate duplication from intentional variation', 'Similar names are not sufficient proof of duplication. Compare source paths and actual instructions before archiving a workspace-specific customization.'], ['Make a reversible change', 'Use SkillDex to inspect local invocation history and move unused items into restorable storage. Keep a record of what changed.'], ['Validate the result', 'Run a representative prompt and confirm that required skills still trigger. Use provider usage data for billing conclusions rather than treating a static estimate as an exact invoice.']], faqs: [['Should I remove every unused skill?', 'No. Usage frequency is only one signal. Preserve required project instructions and test the resulting workflow.'], ['Can SkillDex calculate exact savings?', 'No. Use it to find context-overhead candidates, then rely on the model provider for exact billing and token counts.']] },
    zh: { title: '如何减少 Antigravity 技能与常驻规则的上下文开销', headline: '安全瘦身，应该从证据开始，而不是从删除开始。', description: '实用 Antigravity 上下文审计：盘点技能、识别重复常驻规则、可恢复收纳，并验证整理后的工作流程。', answer: '先盘点技能与 always-on 规则，再识别重复项和长期未用内容。优先收纳而非删除，完成后运行代表性任务验证。SkillDex 可辅助本地发现和审计，但不保证特定的 Token 或费用降幅。', sections: [['盘点真实安装内容', '列出全局与工作区技能、自定义指令和 always-on 规则。很少调用的技能仍可能有用，每轮都加载的规则则值得仔细检查。'], ['区分重复与有意差异', '名称相似不足以证明重复。收纳前比较源路径与实际指令，避免误删工作区专用配置。'], ['执行可逆修改', '用 SkillDex 查看本地调用历史，把不用的项目移入可恢复收纳，并记录本次改动。'], ['验证整理结果', '运行一条代表性指令，确认需要的技能仍会触发。费用结论应以服务商用量为准，不把静态估算当精确账单。']], faqs: [['应该删除所有不常用技能吗？', '不应该。使用频率只是一个信号，应保留必要的项目指令并测试整理后的流程。'], ['SkillDex 能算出精确节省金额吗？', '不能。它用于发现上下文开销候选，精确 Token 与费用以模型服务商数据为准。']] }
  },
  {
    path: 'guides/clean-ai-worktrees-safely', ref: 'guide-worktrees', related: null, image: 'workspace/real-06a-worktree-cleaner.webp',
    en: { title: 'How to Clean AI Coding Agent Git Worktrees Safely', headline: 'Reclaim disk space without deleting unrecorded work.', description: 'Inspect Antigravity, Claude Code, Codex and Cursor worktrees, check uncommitted and unpushed work, protect secrets, and use Worktree Cleaner safely.', answer: 'Before removing an AI-created Git worktree, inspect uncommitted changes, unpushed commits, and local configuration. Preview diffs and back up required secrets separately. Worktree Cleaner collects these checks across supported agent tools and moves confirmed items to the system Trash.', sections: [['Do not equate temporary with disposable', 'An agent-created directory may contain the only copy of an experiment. Check its Git status, branch, and unpushed commits before cleanup.'], ['Inspect the diff and local files', 'Preview actual changes and separately identify .env files, credentials, and other untracked data. Never assume Git preserves untracked secrets.'], ['Separate caches from checkouts', 'Large node_modules or build directories may be reclaimable without removing the whole worktree. Evaluate them independently from source changes.'], ['Use a reversible final step', 'After explicit confirmation, move selected worktrees to the system Trash. Keep backups where the tool identifies important configuration.']], faqs: [['Which agent tools can it inspect?', 'The suite supports worktrees associated with Antigravity, Claude Code, Codex, and Cursor.'], ['Is moving to Trash a substitute for a backup?', 'No. Preserve valuable commits, branches, and configuration separately before destructive cleanup.']] },
    zh: { title: '如何安全清理 AI 编程工具留下的 Git Worktree', headline: '回收磁盘空间，不等于丢掉尚未记录的工作。', description: '检查 Antigravity、Claude Code、Codex、Cursor 工作树中的未提交、未推送修改，保护配置与密钥，再安全清理。', answer: '删除 AI 创建的 Git Worktree 前，先检查未提交修改、未推送提交和本地配置。预览 Diff，并单独备份需要的密钥。Worktree Cleaner 集中展示这些检查，确认后把选中项目移入系统废纸篓。', sections: [['临时目录不等于可丢弃目录', 'Agent 创建的目录可能保存着某次实验的唯一副本。清理前检查 Git 状态、分支与未推送提交。'], ['检查 Diff 与本地文件', '预览实际修改，单独识别 .env、凭据和其他未跟踪文件。不要认为 Git 会保存未跟踪的密钥。'], ['把缓存与工作区分开', 'node_modules 或大型构建目录也许可以单独回收，不必删除整个工作树；缓存与源码修改应分别判断。'], ['最后一步仍然可逆', '明确确认后，把选中的工作区移入系统废纸篓；工具识别到重要配置时保留备份。']], faqs: [['支持检查哪些 Agent 工具？', '套件支持 Antigravity、Claude Code、Codex 和 Cursor 相关的 Git Worktree。'], ['移入废纸篓能替代备份吗？', '不能。重要提交、分支与配置应在破坏性清理前另行保存。']] }
  },
  {
    path: 'guides/manage-multiple-antigravity-projects', ref: 'guide-projects', related: null, image: 'promo/02-sidebar-icons-hide.png',
    en: { title: 'Manage Multiple Google Antigravity Projects and Background Chats', headline: 'Find the task that needs you, not just the newest project.', description: 'Use a global activity feed, background approval bar, local project board, hidden projects, icons, and folder drop to manage many Antigravity projects.', answer: 'For many Antigravity projects, combine a global chronological activity feed with background approval controls and a local project board. Hide inactive projects without deleting them, use recognizable project icons, and drop a folder onto the window to open it as a project.', sections: [['Separate activity from project hierarchy', 'The global feed orders conversations by recent activity and highlights running, completed, and waiting states. This avoids searching through every project folder.'], ['Handle approvals with context', 'The background approval bar surfaces readable command details when available. If details are missing or a question requires the original conversation, jump to that conversation instead of blind approval.'], ['Track the project, not only its chats', 'Use the local board for Ideas, In Development, Testing, Live, and Paused stages, next actions, Git branch state, and product notes.'], ['Reduce sidebar friction', 'Hide inactive projects reversibly, assign icons, and use Finder or Explorer folder drop for direct opening.']], faqs: [['Does hiding a project delete files?', 'No. Hidden projects can be restored, and local files are not deleted by hiding them.'], ['Does the project board replace Git?', 'No. It adds project status and notes while surfacing selected Git information.']] },
    zh: { title: '如何管理多个 Antigravity 项目与后台对话', headline: '先找到需要你的任务，而不是只找到最新项目。', description: '通过全局活跃时间流、后台审批条、本地项目看板、项目隐藏与图标、文件夹拖放，管理多个 Antigravity 项目。', answer: '管理多个 Antigravity 项目时，可组合使用全局活跃时间流、后台审批控制和本地项目看板。闲置项目可隐藏而不删除，项目图标便于识别，把文件夹拖入窗口即可作为项目打开。', sections: [['把活跃状态与项目层级分开', '全局时间流按最近活跃排序对话，标记运行、完成与等待状态，避免逐个展开项目寻找。'], ['带着上下文处理审批', '后台审批条在信息完整时展示真实命令；详情缺失或问题必须回到原会话时，选择跳转处理，不盲批。'], ['管理项目，而不只是聊天', '本地看板记录想法中、开发中、测试中、已上线、已暂停状态，以及下一步、Git 分支和产品资料。'], ['减少侧栏阻力', '可逆隐藏闲置项目、设置识别图标，并从 Finder 或资源管理器拖入文件夹直接打开。']], faqs: [['隐藏项目会删除文件吗？', '不会。隐藏后可以恢复，本地文件不会因隐藏而删除。'], ['项目看板能替代 Git 吗？', '不能。它增加项目状态与笔记，同时展示部分 Git 信息。']] }
  },
  {
    path: 'guides/antigravity-chinese-language', ref: 'guide-chinese', related: null,
    en: { title: 'How to Enable Chinese or Other Official Languages in Antigravity', headline: 'Use the built-in language catalogs without translating your code.', description: 'Enable Antigravity built-in Simplified Chinese and other official language catalogs, unlock the native language picker, or keep the English interface.', answer: 'antigravity-isdou-theme activates the official language catalogs already bundled with Antigravity and unlocks the native Settings → Appearance → Language picker. It does not translate source code, terminal content, Markdown documents, or user input by rewriting DOM text. Use --without i18n to keep English.', sections: [['Install with localization enabled', 'The standard installation enables Simplified Chinese by default. Other bundled official languages can be selected in the native appearance settings.'], ['Keep code and content separate', 'This is host-provided interface localization, not a dictionary-based rewrite of conversation or code text.'], ['Return to English', 'Choose English in the native language picker, or install with --without i18n to leave localization disabled.'], ['Check host-version compatibility', 'Available languages and interface behavior depend on the installed Antigravity version. Report missing upstream strings instead of treating them as translated product content.']], faqs: [['Is this an unofficial Chinese dictionary?', 'No. It activates language catalogs bundled with Antigravity and exposes the native picker.'], ['How do I keep the English UI?', 'Install with --without i18n or select English in Settings → Appearance → Language.']] },
    zh: { title: 'Antigravity 中文汉化：启用官方语言包，不改写代码', headline: '界面可以中文，代码和输入保持原样。', description: '启用 Antigravity 自带简体中文及其他官方语言包，解锁原生语言选择器；需要时随时保留或切回英文。', answer: 'antigravity-isdou-theme 启用 Antigravity 客户端自带的官方语言目录，并解锁「设置 → 外观 → 语言」原生选择器。它不通过改写 DOM 文本来翻译源码、终端、Markdown 文档或用户输入。使用 --without i18n 可保留英文。', sections: [['安装时启用语言包', '标准安装默认启用简体中文，也可在原生外观设置中选择客户端内置的其他官方语言。'], ['把界面与代码内容分开', '这是宿主提供的界面本地化，不是用自研词典重写对话或代码文本。'], ['切回英文', '在原生语言选择器选择 English，或安装时添加 --without i18n 关闭本地化。'], ['检查宿主版本兼容性', '可用语言和界面行为取决于安装的 Antigravity 版本；上游尚未翻译的字符串应作为兼容问题反馈。']], faqs: [['这是第三方自研中文词典吗？', '不是。它启用 Antigravity 内置语言目录并开放原生选择器。'], ['怎样保留英文界面？', '安装时添加 --without i18n，或在「设置 → 外观 → 语言」中选择 English。']] }
  }
];

export const comparisons = [
  {
    path: 'compare/antigravity-workspace', ref: 'compare', related: null,
    en: { title: 'Google Antigravity vs isdou Enhancement Suite: What Changes?', headline: 'The same Antigravity runtime, with more of the project in view.', description: 'A factual comparison of native Antigravity responsibilities and optional isdou enhancements for quota, project triage, assets, skills, worktrees and model review.', answer: 'antigravity-isdou-theme is an unofficial, open-source enhancement suite for Google Antigravity, not a replacement IDE or agent engine. The host still supplies conversations, model access, and permissions. The suite adds optional local-first interfaces for project organization, quota visibility, asset reuse, skill audits, safe worktree cleanup, conversation forks, and external model second opinions.', sections: [['What stays native', 'Antigravity remains the application and execution environment. Accounts, conversations, model access, permission prompts, and project navigation continue to belong to the host.'], ['What the suite adds', 'Optional modules surface background status and quota, manage project information, make generated artifacts reusable, audit local skill overhead, and support conversation forks and external model delegation.'], ['What it does not claim', 'It is not affiliated with Google, does not increase model quotas, and does not make external model answers automatically correct. Feature availability can depend on the Antigravity version.'], ['Why reversibility matters', 'Modules can be independently toggled, and the installer provides a documented uninstall path that preserves personal configuration and project data. Review the source and current documentation before installation.']], faqs: [['Is this an official Google product?', 'No. It is an independent open-source project by isdou.'], ['Do I have to enable every module?', 'No. Major modules can be toggled independently in the native settings integration.']] },
    zh: { title: 'Antigravity 原生版与 isdou 增强套件：到底改变了什么？', headline: '还是 Antigravity，只是更多项目状态触手可及。', description: '客观对比 Antigravity 宿主能力与 isdou 可选增强：额度、多项目、素材、技能、Worktree、对话分叉与多模型审阅。', answer: 'antigravity-isdou-theme 是第三方开源 Google Antigravity 增强套件，不是替代 IDE 或独立 Agent 引擎。宿主仍负责对话、模型访问和权限；套件增加本地优先的项目管理、额度显示、素材复用、技能审计、Worktree 安全清理、对话分叉与外部模型二审。', sections: [['哪些保持原生', 'Antigravity 仍是应用与执行环境。账号、对话、模型访问、权限提示和项目导航继续由宿主负责。'], ['套件增加什么', '可选模块展示后台状态与额度、管理项目资料、复用生成产物、审计本地技能开销，并支持对话分叉与外部模型委派。'], ['不作哪些承诺', '它不是 Google 官方产品，不会增加模型额度，也不会让外部模型回答自动变正确；功能可用性可能受 Antigravity 版本影响。'], ['为什么强调可逆', '主要模块可以独立开关，安装器提供保留个人配置与项目数据的卸载路径。安装前应查看源码与当前文档。']], faqs: [['这是 Google 官方产品吗？', '不是。它是由 isdou 开发的独立开源项目。'], ['必须开启所有模块吗？', '不必。主要模块可以在原生设置集成中独立开关。']] }
  }
];

pages.push(...additionalFeatures);
