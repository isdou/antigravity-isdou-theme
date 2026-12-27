import { additionalFeatures } from './features-extra.mjs';

export const site = 'https://theme.isdou.dev';
export const repository = 'https://github.com/isdou/antigravity-isdou-theme';
export const contentDate = '2026-12-27';

export const pages = [
  {
    path: 'features/prompt-suggestions', ref: 'prompt-suggestions', image: null,
    en: {
      title: 'Claude Code-Style Tab Prompt Suggestions for Google Antigravity',
      description: 'Add Claude Code and Codex-style ghost text next-prompt predictions to Google Antigravity. Accept follow-up instructions with Tab or Right Arrow, with turn-pinned zero-blink stability across long chats and IMEs.',
      eyebrow: 'Prompt Suggestions & Tab Autocomplete',
      headline: 'Next-prompt ghost suggestions in Antigravity, pinned to the turn like Claude Code.',
      answer: 'Public builds of Google Antigravity do not expose a user-facing next-prompt prediction overlay out of the box. antigravity-isdou-theme adds Claude Code and Codex-style ghost prompt suggestions directly inside Antigravity’s Lexical composer: once an assistant reply settles, one context-aware follow-up prompt appears as subtle ghost text with a Tab keycap. Press Tab or Right Arrow (→) to fill it into the draft, press Escape while focused to dismiss it for that turn, or type your own prompt normally without focus flicker.',
      problem: 'During iterative debugging, verification, and release workflows, the most natural follow-up step—"run the test suite and verify," "commit and package the patch," or "check the remaining edge cases"—is predictable from the turn that just ended. Re-typing routine follow-up instructions every turn adds friction, while naive DOM-scraped ghost text blinks or vanishes whenever virtualized chat history scrolls or an input method attaches on focus.',
      imageAlt: 'Claude Code-style ghost prompt suggestion and Tab badge in the Antigravity composer',
      steps: [
        ['Enable Prompt Suggestions in theme settings', 'Install the suite and opt in to Prompt Suggestions in Settings → isdou Theme (⌥⇧M / Alt+Shift+M). The module runs locally via CDP without patching the Antigravity binary.'],
        ['Let the assistant turn finish and settle', 'After a reply completes and passes a brief quiet window, the suite requests at most one concise follow-up suggestion for that turn using a lightweight Flash model (such as gemini-3.8-flash-low when available) and pins it to the conversation’s stepCount in a persistent TurnStore.'],
        ['Press Tab or → to fill—never blind-send', 'Press Tab, press Right Arrow (→), or click the inline Tab badge to insert the suggestion into the composer as an editable draft. Review or refine the text before pressing Enter to send.'],
        ['Type, focus, or switch panes without blink', 'Visibility is derived purely from whether the composer currently has visible user text or attachments. Clicking into the input box, macOS Chinese/Japanese/Korean IME focus handshakes, scrolling 200+-step virtualized chats, or switching sessions and returning restores the turn’s suggestion in 0ms without re-requesting quota.']
      ],
      facts: [
        ['Accept keys', 'Tab, Right Arrow (→), or click the Tab badge (fills draft; does not auto-send)'],
        ['Dismissal & menus', 'Focused Escape dismisses for the turn; yields automatically to open @ and / menus'],
        ['Turn stability', 'Keyed to AgentInputBox & Redux stepCount TurnStore—immune to virtualized scroll & empty IME focus'],
        ['Quota discipline', 'Opt-in; at most 1 lightweight Flash request per completed turn, cached locally per turn']
      ],
      faqs: [
        ['Does Google Antigravity include Claude Code-style prompt suggestions natively?', 'External releases of Antigravity do not expose a next-prompt ghost suggestion UI to end users by default. antigravity-isdou-theme adds an optional, reversible Claude Code / Codex-style ghost overlay on top of the native Lexical composer.'],
        ['Does pressing Tab immediately submit the message to the agent?', 'No. Pressing Tab or Right Arrow only inserts the predicted text into the composer as a normal draft so you can inspect, edit, or append @mentions before pressing Enter.'],
        ['Why does the suggestion stay rock-solid when I click the input box or use a macOS IME?', 'Following Claude Code’s turn-scoped architecture, the prediction is stored against the host’s authoritative Redux stepCount rather than virtualized DOM message bubbles, and overlay visibility only hides when real characters or attachments exist—ignoring empty IME compositionstart handshakes and background slice-loading pulses.'],
        ['How much quota does it use, and can I disable it?', 'It is strictly opt-in, selects a low-cost Flash model when available, fires at most once per completed assistant turn (never regenerating on focus or DOM mutations), and can be toggled off instantly in Settings → isdou Theme.']
      ]
    },
    zh: {
      title: 'Antigravity 预测输入：Claude Code / Codex 同款 Tab 下一句提示补全',
      description: '为 Google Antigravity 增加 Claude Code 与 Codex 同款下一句幽灵预测输入（Prompt Suggestions）：按 Tab 或 → 一键填入后续指令，基于 Redux stepCount 轮次锁定，长对话滚动与中文输入法聚焦零闪烁。',
      eyebrow: '下一句预测输入（Prompt Suggestions）',
      headline: '在 Antigravity 获得 Claude Code 同款 Tab 预测输入，生成即稳驻。',
      answer: 'Google Antigravity 公开版本默认未对外部用户开放类似 Claude Code 或 Codex 的下一句预测输入界面。antigravity-isdou-theme 为 Antigravity 原生输入框补齐了幽灵预测输入（Prompt Suggestions）：每轮 AI 回复稳定结束后，自动在空输入框内生成一句贴合上下文的简短后续指令与 Tab 角标；按 Tab 或右方向键（→）即可一键填入草稿，聚焦输入框按 Esc 关闭本轮提示，直接打字时自动退让。',
      problem: '在连续调试、跑单测、核对边界与打包发版的循环里，下一句指令往往顺理成章，反复手敲既打断节奏又费手；而早期依赖爬 DOM 气泡或监听输入事件的预测浮层，一旦遇到 200+ 步长对话虚拟列表卸载、右侧面板切换或 macOS 中文输入法点击聚焦空握手，就会秒没或闪烁重出。',
      imageAlt: 'Antigravity 原生输入框内的 Claude Code 同款幽灵预测输入与 Tab 键帽',
      steps: [
        ['在主题设置开启「预测输入」模块', '安装套件后，在「设置 → isdou 主题」（⌥⇧M / Alt+Shift+M）开启预测输入。全程通过本地 CDP 热注入，零修改官方签名主程序。'],
        ['等待当轮回复完成并自动生成唯一预测', 'AI 回复结束并度过短暂稳定窗口后，自动选用低开销 Flash 模型（可用时优先 gemini-3.8-flash-low）为本轮生成至多 1 句后续指令，并以会话 Redux stepCount 为键写入轮次持久仓（TurnStore）。'],
        ['按 Tab 或 → 一键填入草稿（绝不盲发）', '按 Tab、右方向键（→）或点击句尾 Tab 角标，预测文本会直接填入原生 Lexical 输入框成为可编辑草稿，方便你补充细节或 @文件后再按回车发送。'],
        ['跨聚焦、中文输入法与长对话 0ms 稳驻不闪', '显隐完全由「输入框当前是否存在真实可见字符或附件」纯函数派生：从外部点击聚焦输入框、macOS 中文输入法空 compositionstart 握手、200+ 步虚拟列表上下滚动、乃至切去其他会话再切回来，均在首帧 0ms 原样直出，绝不闪烁或重复消耗额度。']
      ],
      facts: [
        ['采纳按键', 'Tab、右方向键（→）或点击 Tab 角标（仅填入草稿，不自动发送）'],
        ['退让与关闭', '聚焦输入框按 Esc 关闭本轮；打开 @ / 斜杠菜单时自动让出按键'],
        ['防闪烁架构', '直连 AgentInputBox Fiber 与 Redux stepCount TurnStore，免疫虚拟滚动与空输入法握手'],
        ['额度纪律', '显式开启生效；每轮回复至多请求 1 次轻量 Flash 模型并按轮次缓存']
      ],
      faqs: [
        ['Google Antigravity 原生自带类似 Claude Code 的 Tab 预测输入吗？', 'Antigravity 外部公开版目前没有向普通用户开放下一句预测输入浮层（内部接口受限于内部标记）。antigravity-isdou-theme 在不改动宿主执行逻辑的前提下，为原生输入框补齐了可选、可逆的 Claude Code / Codex 同款幽灵预测体验。'],
        ['按 Tab 采纳后会直接把消息发出去吗？', '不会。按 Tab 或 → 只会把预测句子写入输入框草稿，你可以自由增删修改或追加 @上下文，确认无误后再按 Enter 发送。'],
        ['为什么光标从外面点进输入框、或者用 macOS 中文输入法时不会再闪烁消失？', 'v1.2.7 对齐了 Claude Code 的轮次锁定 + 纯派生显隐架构：轮次身份锚定在宿主 Redux trajectorySummaries.stepCount 而非虚拟列表气泡，且仅在 DOM 出现真实预编辑字符或草稿时才隐藏浮层，彻底消除了空 compositionstart 握手闪烁和 isConvoLoading 分片刷新导致的黑屏等待。'],
        ['预测输入会消耗很多模型额度吗？可以随时关掉吗？', '每轮 AI 回复结束后最多只触发 1 次轻量 Flash 请求（同一轮点击聚焦、DOM 变化或切回会话全部走内存 TurnStore 零请求），你也可以随时在「设置 → isdou 主题」一键关闭该模块。']
      ]
    }
  },
  {
    path: 'features/api-key-switcher', ref: 'api-switcher', image: 'workspace/models-orchestrator-api-switcher.webp',
    en: {
      title: 'Switch Antigravity Between Google Account Quota and Gemini API Key in 1 Click',
      description: 'Switch Google Antigravity between Google One AI Pro/Ultra subscription quota and a Google AI Studio Gemini API Key in ~1 second—without deleting your API key or restarting the app.',
      eyebrow: 'Billing Channel Switcher & 0600 Local Key Vault',
      headline: 'Toggle between subscription quota and Gemini API Key without deleting keys or quitting.',
      answer: 'In native Google Antigravity, once you enter a Google AI Studio Gemini API Key, the only built-in way to return to your Google account subscription quota is to delete the key and restart the application. antigravity-isdou-theme adds a local 0600-isolated Gemini API Key Vault and an inline billing-mode toggle in both Settings → Models and the sidebar account popover—letting you switch between Account Plan Quota and API Key mode in ~1 second without losing your key or closing your workspace.',
      problem: 'Developers who combine a Google AI Pro/Ultra subscription with pay-as-you-go Google AI Studio API keys frequently switch channels when a 5-hour subscription pool runs low or when testing API-priced Gemini runs. Deleting and re-pasting plaintext keys across full app restarts interrupts active windows and encourages keeping plaintext keys in clipboards or sticky notes.',
      imageAlt: 'Settings → Models showing inline External Model Orchestrator and 1-click Account Plan Quota vs Gemini API Key switcher',
      steps: [
        ['Save your Gemini API Key once', 'Enter your Google AI Studio key in Settings → Models → API Key. The local daemon automatically stashes an encrypted-permission (0600) copy in your local Gemini Key Vault and displays only a masked suffix (such as ••Pg) in the UI.'],
        ['Click Account Plan Quota or API Key', 'Use the segmented billing-channel switch at the top of Settings → Models → API Key—or directly inside the bottom-left sidebar account popover—to switch active billing channels with one click.'],
        ['Seamless ~1-second background reload', 'Instead of forcing a full Electron app quit, the daemon updates the active channel state and hot-reloads only the local Antigravity language_server process in ~1 second while your open editor windows stay in place.'],
        ['Clear the vault anytime', 'If you intentionally click the trash icon to remove a key permanently or run uninstall, you retain full control over your local 0600 vault file.']
      ],
      facts: [
        ['Where to switch', 'Settings → Models → API Key card & bottom-left sidebar account popover'],
        ['Key storage', 'Local-only 0600-permission vault file; UI only receives masked suffix (••XX)'],
        ['Switch speed', '~1 second via targeted local language_server reload (no app restart)'],
        ['Channel isolation', 'Targets only the active Antigravity channel (Stable vs Insiders)']
      ],
      faqs: [
        ['Why does native Antigravity make me delete my API key and restart to use my subscription again?', 'When a Gemini API key is present in Antigravity’s active credential slot, the host language_server prioritizes API-key billing and hides native subscription-only controls until the key is removed and the language server restarts. The suite automates stashing/restoring that slot locally and reloads only the background language_server.'],
        ['Is my Gemini API key ever sent to isdou servers or exposed in the webview DOM?', 'Never. The key stays strictly on your machine inside a 0600-permission file managed by the local daemon and is only written back to Antigravity’s own local credential store when you toggle API Key mode on. The renderer UI only sees a masked two-character tail.'],
        ['Does switching channels close my open conversations or browser tabs?', 'No. Only the background language_server process reloads (~1 second), keeping your Antigravity window, open files, and conversation history intact.']
      ]
    },
    zh: {
      title: 'Antigravity 订阅账号额度与 Gemini API Key 一键秒切（免删 Key、免重启）',
      description: '在 Google Antigravity 中免删密钥、免退出客户端，1 秒来回切换 Google 订阅套餐额度与 Google AI Studio Gemini API Key 计费通道，内置本机 0600 权限密钥保险箱。',
      eyebrow: '计费通道秒切与本机 0600 密钥保险箱',
      headline: '订阅额度与 Gemini API Key 随意秒切，不再删 Key 重启。',
      answer: '在原生 Google Antigravity 中，一旦填入了 Google AI Studio 的 Gemini API 密钥，想切回 Google 账号自身的 Pro / Ultra 订阅套餐额度，唯一的原生做法是手动点垃圾桶删掉 Key 再彻底重启客户端。antigravity-isdou-theme 新增本机 0600 权限隔离的 Gemini 密钥保险箱，并在「设置 → 模型 → API 密钥」与左下角账号浮窗同步提供「账号套餐额度 | API 密钥」分段开关，只需保存一次密钥，即可在约 1 秒内无损来回切换计费通道。',
      problem: '同时拥有 Google 订阅账号和按量付费 Gemini API Key 的重度用户，经常需要在 5 小时订阅池告急时切到 API 顶上、额度恢复后再切回订阅白嫖套餐。每次被迫删 Key、翻备忘录重新粘贴、再关掉整个 IDE 重启，既打断多窗口心流，又容易让明文 Key 留在剪贴板里。',
      imageAlt: 'Antigravity 原生设置 → 模型页面中的同卡外部模型编排与计费通道快捷切换开关',
      steps: [
        ['首次填入自动暂存至本机保险箱', '在「设置 → 模型 → API 密钥」正常填入一次 Gemini API Key，本地守护进程会自动将其暂存进 0600 权限隔离的本机保险箱，前端界面仅展示脱敏尾号（如 ••Pg）。'],
        ['双入口一键切换计费通道', '无论在「设置 → 模型 → API 密钥」卡片首行，还是左下角侧栏账号浮窗，直接点击「账号套餐额度」或「API 密钥」即可切换当前通道。'],
        ['后台 language_server ~1 秒无感热重载', '无需退出或重启 Antigravity 窗口：守护进程仅针对当前活跃渠道（正式版 / Insiders 互不串台）热重载后台 language_server 子进程，约 1 秒即完成计费模式切换。'],
        ['随时可彻底清除或无损卸载', '保险箱文件完全保存在本机用户目录（0600 权限），不经过任何第三方服务器，你随时可主动清空或卸载还原。']
      ],
      facts: [
        ['切换入口', '设置 → 模型 → API 密钥首行 & 左下角侧栏账号浮窗'],
        ['密钥安全', '本机 0600 权限隔离存储，前端 DOM 仅显示后两位脱敏尾号'],
        ['切换耗时', '约 1 秒（仅热重载后台 language_server，免关窗口重启）'],
        ['渠道隔离', '精准识别并仅作用于当前活跃的正式版或 Insiders 进程']
      ],
      faqs: [
        ['为什么原生 Antigravity 绑了 API Key 后想切回订阅账号必须删 Key 重启？', '因为原生客户端只要检测到活跃配置槽位里存有 Gemini API Key，后台 language_server 就会强制锁定按 API 计费并隐藏部分订阅态专属项，必须清空槽位并重启服务才会回退到 OAuth 订阅额度。套件通过本机保险箱自动托管暂存与回填，并只热重启后台 language_server 子进程。'],
        ['我的 Gemini API Key 会被上传到外部服务器或暴露在网页 DOM 里吗？', '绝不会。密钥仅保存在你本机 0600 权限的隔离文件中，且只在你切回「API 密钥」模式时写回 Antigravity 本地官方配置；前端界面只接收布尔状态和两位脱敏尾号。'],
        ['切换通道会关掉我正在看的对话或右侧面板吗？', '不会。整个切换只重启后台 language_server 子进程（约 1 秒），当前打开的窗口、对话上下文与文件面板全部原位保留。']
      ]
    }
  },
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
      description: 'Configure External Model Orchestrator inline inside Antigravity Settings → Models or toggle it from the model menu. Route subtasks and reviews to Magpie, Ollama, OpenAI-compatible gateways, Codex CLI, and Claude Code CLI with separate live external token tracking.',
      eyebrow: 'External Model Orchestrator & Subagents',
      headline: 'Orchestrate external models right inside native Settings → Models.',
      answer: 'antigravity-isdou-theme adds both an inline External Model Orchestrator and an @Subagent Studio to Google Antigravity. Select your external Executor and optional Reviewer models directly inside Antigravity’s native Settings → Models → Orchestrator card (or toggle from the composer model menu) across Magpie, Ollama, OpenAI-compatible gateways, or local official Codex, Claude Code, and Gemini CLIs—complete with SSE streaming, 85s async background handoff for slow reasoning models, and a live external token ledger separate from your primary Antigravity quota.',
      problem: 'A second model is useful when it receives a bounded task and relevant project evidence—not when it becomes another disconnected chat. Embedding External Orchestrator directly inside Settings → Models and the composer lets you route heavy drafting, code review, or second opinions to faster or specialized external models while keeping every response verifiable against your workspace.',
      imageAlt: 'External Model Orchestrator and Subagent configuration for Google Antigravity',
      steps: [
        ['Pick Executor & Reviewer inline in Settings → Models', 'Open native Settings → Models → Orchestrator (or press ⌥⇧S / Alt+Shift+S) to select any model from local Magpie / Ollama / OpenAI-compatible gateways or installed Codex / Claude Code / Gemini CLIs—even when custom API Key mode hides the native Orchestrator rows.'],
        ['Toggle External Orchestrator in 1 click', 'Select an external model in Settings → Models or click External Orchestrator right beneath the native Orchestrator entry in the composer model dropdown (✓). A live status pill with an amber external token counter (↗ XX.Xk) appears in the composer bar with a 1-click × exit.'],
        ['Delegate directly with @name or parallel review', 'Type @ in the composer (or click the robot icon) to pick or create a custom subagent inline, then delegate scoped reviews, debugging, or parallel second opinions. Slow reasoning models stream via SSE and automatically hand off after 85s to pollable background jobs up to 600s so MCP calls never time out.'],
        ['Inspect the glass token breakdown & verify code', 'Click the amber ↗ XX.Xk counter in the composer pill to open a per-model input/output/cache token and tok/s ledger clearly separated from your primary Antigravity quota. Always verify claims against your source and tests.']
      ],
      facts: [['Native settings UI', 'Embedded directly inside Settings → Models → Orchestrator + composer dropdown'], ['HTTP & CLI engines', 'Magpie, Ollama, OpenAI-compatible SSE APIs + Codex / Claude / Gemini CLI'], ['Token transparency', 'Live ↗ XX.Xk composer badge & per-model ledger separate from primary quota'], ['Safety & reliability', '600s SSE async jobs, antigravity/* loopback block, 0600 secrets, read-only CLI defaults']],
      faqs: [
        ['Where do I configure or toggle External Model Orchestrator?', 'Configure it directly inside Antigravity’s native Settings → Models → Orchestrator card (or Subagent Studio via ⌥⇧S / Alt+Shift+S), and toggle it anytime from the composer model dropdown or by clicking × on the composer status pill.'],
        ['Does external subagent usage consume my Antigravity primary quota?', 'External model execution is billed through the external gateway or CLI account you configured, not your Antigravity model pool. The main Antigravity model only handles orchestration and integration turns.'],
        ['Do slow thinking models time out on complex code reviews?', 'HTTP gateways use SSE streaming (capturing reasoning_content and content chunks) with an automatic 85-second background job handoff (up to 600s total) via poll_model_subagent, avoiding 3-minute MCP host timeouts.'],
        ['Does the suite provide model credentials?', 'No. You supply your own local gateways, CLI logins, or API keys. Secrets are stored locally with 0600 permissions where supported.']
      ]
    },
    zh: {
      title: 'Antigravity 外部模型编排（Orchestrator）与多模型 @Subagent',
      description: '在 Antigravity 原生「设置 → 模型」同卡直配外部模型编排，或在模型菜单一键切换：接入 Magpie、Ollama、OpenAI 兼容网关与 Codex / Claude Code / Gemini 官方 CLI，带底栏实时外部 Token 微徽标。',
      eyebrow: '外部模型编排与 @Subagent 工坊',
      headline: '在原生「设置 → 模型」卡片里，直接编排外部模型与二审。',
      answer: 'antigravity-isdou-theme 为 Google Antigravity 提供同卡直嵌的「外部模型编排（External Orchestrator）」与「@子Agent 工坊」。直接在 Antigravity 原生「设置 → 模型 → Orchestrator 设置」卡片内下拉选择 Magpie、Ollama、OpenAI 兼容网关或本机 Codex、Claude Code、Gemini CLI 作为执行器与可选审核模型（API Key 模式下自动原位兜底）；支持模型菜单一键勾选、@助手名直呼、慢思考模型 SSE 流式防超时，以及底栏独立琥珀色外部 Token 账单（↗ XX.Xk）。',
      problem: '第二模型只有在拿到明确任务和项目证据时才有价值，而不是变成另一个与项目脱节的聊天窗口。把外部模型编排直接嵌进原生模型设置卡与输入框底栏，既能把重排查、起草和代码二审分流到外部模型以节省主额度，又能让每条结论留在当前工作区核验。',
      imageAlt: 'Antigravity 原生设置中的外部模型编排与 Subagent 配置界面',
      steps: [
        ['在原生「设置 → 模型」直接下拉选模型', '打开原生「设置 → 模型 → Orchestrator 设置」（或按 ⌥⇧S / Alt+Shift+S），在同一张圆角卡片内直选 Magpie / Ollama 网关模型或本机 Codex / Claude Code / Gemini CLI；即使自带 API Key 隐藏了原生框也会自动原位展示。'],
        ['模型菜单一键切换与底栏实时账单', '在输入框模型菜单原生 Orchestrator 正下方点击「外部模型编排」即可勾选启用（✓）；底栏胶囊实时显示琥珀色外部累计消耗微徽标（↗ XX.Xk），点击可查看分模型账单，点 × 随时退回单模型。'],
        ['聊天里直接 @助手名 或慢思考异步二审', '输入 @ 或点左下角小机器人图标即可点选或新建外部助手。HTTP 引擎支持 SSE 流式接收并在 85 秒自动转后台异步任务（上限 600 秒），彻底告别慢思考推理模型 3 分钟超时断连。'],
        ['对照源码与测试完成最终验真', '所有外部调用的输入/输出/缓存 Token 与 tok/s 均与 Antigravity 主模型额度严格隔离统计；采纳关键修改前仍需结合项目源码与测试核验。']
      ],
      facts: [['原生集成位置', '直嵌原生「设置 → 模型 → Orchestrator」卡片 + 底栏模型菜单'], ['支持引擎', 'Magpie / Ollama / OpenAI 兼容 SSE 网关 + Codex / Claude / Gemini CLI'], ['用量透明', '底栏 ↗ XX.Xk 实时微徽标与毛玻璃分模型账单，不占主模型额度'], ['安全与防超时', '600s SSE 异步防超时、拦截 antigravity/* 回环、0600 密钥隔离、CLI 默认只读']],
      faqs: [
        ['在哪里配置和开关外部模型编排？', '可直接在 Antigravity 原生「设置 → 模型 → Orchestrator 设置」卡片内下拉选择（或按 ⌥⇧S 打开工坊），日常在输入框左下角模型菜单点击「外部模型编排」或点底栏胶囊 × 即可秒开秒关。'],
        ['外部子 Agent 会消耗我的 Antigravity 主模型额度吗？', '外部执行器与子 Agent 的推理走你自己配置的外部网关或 CLI 账号，独立计费统计，不计入 Antigravity 主模型池；主模型只负责规划与整合。'],
        ['调用 DeepSeek R1 / Kimi / GPT 等慢思考模型做大文件二审会超时吗？', '套件已支持 SSE 流式分片接收与 85 秒自动转后台任务（最长 600 秒，通过 poll_model_subagent 轮询取回），绕开了 MCP 单次调用 3 分钟硬超时限制。'],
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
    path: 'guides/antigravity-chinese-language', ref: 'guide-chinese', related: 'features/official-language-packs',
    en: { title: 'How Multi-Language UI Works in Antigravity and the isdou Suite', headline: 'Native Antigravity language settings, with matching 5-locale workbench UI.', description: 'Use Google Antigravity’s native language picker while antigravity-isdou-theme automatically follows your active locale across English, Simplified/Traditional Chinese, Japanese, and Korean—without rewriting code or chat text.', answer: 'Current Google Antigravity releases ship native multi-language UI support under Settings → Appearance → Language. antigravity-isdou-theme respects your active OS and Antigravity language out of the box (never forcing Chinese on English, Japanese, or Korean setups) and includes a live 5-locale UI localization layer (en, zh-CN, zh-TW, ja, ko) for its own settings and workbenches—without rewriting source code, terminal output, Markdown, or user prompts.', sections: [['Native language stays in charge', 'Select your preferred interface language in Antigravity’s native Settings → Appearance → Language. The suite follows the document locale in real time instead of overriding the host with a third-party DOM dictionary.'], ['5-locale workbench localization', 'All theme settings, module toggles, quota HUD tooltips, External Orchestrator controls, and local workbenches automatically render in Simplified Chinese, Traditional Chinese, English, Japanese, or Korean (falling back to English for other locales).'], ['Code and chat content stay untouched', 'Neither native localization nor the suite’s own UI layer rewrites your code blocks, terminal logs, file paths, Markdown prose, or composer drafts.'], ['Clean opt-out at any time', 'Switch languages in native Antigravity settings anytime, or run the documented uninstall command to restore unmodified Antigravity.']], faqs: [['Will installing the suite force my English, Japanese, or Korean Antigravity into Chinese?', 'No. The suite detects and follows your active Antigravity / OS locale automatically, defaulting to English whenever a locale is outside its 5 supported workbench languages.'], ['Does it rewrite DOM text inside code or chat messages?', 'No. Legacy DOM-dictionary localization was retired once Antigravity shipped native multi-language support; only the suite’s own UI controls are localized across 5 languages.']] },
    zh: { title: 'Antigravity 多语言与中文界面指南：原生语言跟随与 5 语种工作台', headline: '原生语言归宿主，增强界面实时跟随，代码与对话保持原样。', description: '了解 Google Antigravity 原生多语言设置与 antigravity-isdou-theme 的 5 语种（简中/繁中/英/日/韩）实时跟随机制，不改写代码、终端与聊天内容。', answer: '新版 Google Antigravity 已在「设置 → 外观 → 语言」原生支持简体中文等多国语言。antigravity-isdou-theme 默认严格尊重并实时跟随你当前的系统与 Antigravity 语言（绝不在英文、日文或韩文环境下强行改中文），同时内置轻量 5 语种界面本地化引擎（简中 / 繁中 / 英 / 日 / 韩）用于套件自身的设置与效率工作台，全程零侵入源码、终端输出与聊天正文。', sections: [['由原生语言选择器主导', '直接在 Antigravity 原生「设置 → 外观 → 语言」选择简体中文、English、日本語或한국어；套件已于 v1.2.1 下线早期独立汉化词典模块，完全交由宿主原生语言驱动。'], ['增强套件 5 语种毫秒级实时跟随', '当你切换 Antigravity 原生语言时，主题设置、24 个模块面板、配额 HUD、外部模型编排与各本地工作台会自动同步为简中、繁中、英、日或韩文（其他语种平滑回退英文）。'], ['代码与聊天内容零改写', '本地化仅作用于套件自身 UI 控件，绝不扫描或改写代码块、终端日志、文件路径、Markdown 正文或输入框草稿。'], ['随时切回英文或无损卸载', '在原生外观设置切回 English 即可全量切换英文界面，也可随时运行 uninstall 一行恢复原生客户端。']], faqs: [['在英文、日文或韩文系统上安装会被强制变成中文吗？', '不会。套件默认读取并跟随 Antigravity 当前界面语言，非中/日/韩环境默认显示英文。'], ['套件会用第三方词典替换聊天或代码里的英文单词吗？', '不会。早期汉化模块已在官方原生支持全语言后正式下线，现有 05-ui-locales.js 仅翻译套件自身新增的功能界面。']] }
  }
];

export const comparisons = [
  {
    path: 'compare/antigravity-workspace', ref: 'compare', related: null,
    en: { title: 'Google Antigravity vs isdou Enhancement Suite: What Changes?', headline: 'The same Antigravity runtime, with missing power-user workflows filled in.', description: 'A factual comparison of native Google Antigravity and optional isdou enhancements: Claude Code-style Tab prompt suggestions, 1-click API Key vs subscription switching, inline External Model Orchestrator, quota HUD, forks, SkillDex, and worktree cleanup.', answer: 'antigravity-isdou-theme is an unofficial, open-source enhancement suite for Google Antigravity, not a replacement IDE or separate agent runtime. Antigravity still owns conversations, primary model execution, and permissions; the suite fills in high-demand local workflows missing from public builds—including Claude Code-style Tab prompt suggestions, 1-click Account Quota ⇄ Gemini API Key switching without deleting keys or restarting, inline External Model Orchestrator in Settings → Models, 5-hour/weekly quota HUD, conversation forks, Dual Icon Rail navigation, SkillDex audits, and safe Git worktree cleanup.', sections: [['What stays native', 'Antigravity remains the application and execution environment. Primary accounts, conversations, tool execution, permission prompts, and native multi-language catalogs continue to belong to the host without binary modification.'], ['High-demand gaps the suite fills in', 'Public Antigravity builds lack end-user next-prompt ghost suggestions, require deleting your Gemini API key and restarting just to switch back to subscription quota, and limit Orchestrator to built-in model slots. The suite adds turn-pinned Tab prompt suggestions, a 0600 local Gemini API Key Vault with ~1s channel switching, inline External Model Orchestrator (Magpie / Ollama / Codex / Claude / Gemini CLI) inside Settings → Models, dual 5h/weekly quota HUD, Dual Icon Rail layout, Conversation Fork, UI Asset Library (@@), SkillDex, and Worktree Cleaner.'], ['What it does not claim', 'It is not affiliated with Google, does not increase model quotas or bypass provider limits, never uploads your API keys to third-party servers, and does not make external model answers automatically correct.'], ['Modular & 1-command reversible', 'All 24 modules can be toggled live in Settings → isdou Theme, and the installer provides a documented 1-command uninstall that restores unmodified Antigravity while preserving personal configuration and project data.']], faqs: [['Is this an official Google product?', 'No. It is an independent MIT-licensed open-source project by isdou (Chaselyn).'], ['Do I have to enable every module?', 'No. All 24 modules—including Prompt Suggestions, External Orchestrator, Companion, and Dual Icon Rail—can be toggled independently in Settings → isdou Theme.'], ['Does it patch or modify the signed Antigravity binary?', 'No. It operates through local CDP hot-injection and standard native plugin directories, and can be cleanly reverted anytime with install.mjs uninstall.']] },
    zh: { title: 'Antigravity 原生版与 isdou 增强套件对比：补齐了哪些高频痛点？', headline: '还是原生 Antigravity 内核，把呼声最高的高频痛点一次补齐。', description: '客观对比 Google Antigravity 原生版与 isdou 开源增强套件：Claude Code 同款 Tab 预测输入、订阅额度与 Gemini API Key 免删 Key 秒切、原生设置直嵌外部模型编排、双配额 HUD、对话分叉与双层图标轨。', answer: 'antigravity-isdou-theme 是第三方开源 Google Antigravity 增强套件，不是替代 IDE 或独立 Agent 引擎。宿主继续负责对话、主模型推理与权限确认；套件在不修改官方签名主程序的前提下，补齐了公开版长期缺失的高频刚需——包括 Claude Code / Codex 同款 Tab 下一句预测输入、订阅套餐额度 ⇄ Gemini API Key 免删 Key 1 秒切换、原生「设置 → 模型」同卡直嵌外部模型编排、5 小时/本周双配额 HUD、双层图标轨三列壳体、历史对话分叉、UI 资产库（@@）、SkillDex 审计与 Worktree 安全清理。', sections: [['哪些完全保持原生', 'Antigravity 仍是宿主应用与执行引擎。主账号鉴权、对话流、工具调用权限确认及官方内置多语言均由宿主原生负责，零二进制篡改。'], ['套件重点补齐了哪些官方痛点', '公开版 Antigravity 没有向外部用户开放下一句预测输入浮层，绑了 Gemini API Key 后切回订阅账号必须删 Key 重启，且原生编排无法接入外部网关或 CLI。套件补上了基于 Redux stepCount 轮次锁定不闪烁的 Tab 预测输入、本机 0600 保险箱 ~1 秒切计费通道、原生「设置 → 模型」同卡外部模型编排（支持 Magpie / Ollama / Codex / Claude / Gemini CLI 与独立外部 Token 账单）、双窗口额度 HUD、双层图标轨、对话 Fork、SkillDex 与 Worktree 清理台。'], ['明确不作哪些承诺', '它不是 Google 官方产品，不会凭空增加模型额度或绕过服务商限制，绝不上传任何 API 密钥，也不会让外部模型的回答自动免于源码核验。'], ['24 模块热开关与一行无损卸载', '全部 24 个功能模块均可在「设置 → isdou 主题」实时独立开关；随时可通过 install.mjs uninstall 一行还原纯净客户端并保留个人数据。']], faqs: [['这是 Google 官方产品吗？', '不是。它是由 isdou（Chaselyn）以 MIT 协议维护的独立开源项目。'], ['必须开启全部 24 个模块吗？', '不必。预测输入、外部模型编排、小豆伴侣、双层图标轨等全部模块均支持在原生设置面板按需单独开关。'], ['会破坏 Antigravity 官方客户端签名吗？', '不会。套件通过本地 CDP 动态热注入与官方插件目录协作，不触碰签名二进制文件，卸载即可无损还原。']] }
  }
];

pages.push(...additionalFeatures);
