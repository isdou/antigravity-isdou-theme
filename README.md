<p align="center">
  <img src="docs/images/logo.png" width="96" alt="antigravity-isdou-theme logo" />
</p>

# antigravity-isdou-theme

面向 **Google Antigravity** 的 **极简克制风格** 界面重构主题、中文界面本地化、**内置 SkillDex 技能图鉴与省额度体检工作台**、**内置 Worktree Cleaner 可视化清理工作台**、**内置对话开分支与家族导航**，以及支持轻量级扩展插件的原生工作流效率增强套件。

基于本地 Chrome DevTools Protocol（CDP）守护进程实时注入样式与运行时脚本，**不修改已签名的 `.app` 主程序二进制与服务端文件**，可随时完整停用或卸载还原。

> 环境要求：Node.js `>= 22.13.0` · 最新正式版：[v0.5.4](https://github.com/isdou/antigravity-isdou-theme/releases/latest)（修复 `.agy-inset-shell` / `.agy-sheet[data-sheet-inset]` 内嵌卡片布局顶栏透传与圆角融合问题，并包含 **专属虎头主题 Logo**、**原生「isdou 主题」可插拔模块设置页**、**跟随宿主强调色联动**、**项目级 UI 资产库与对话交付物收录**、**Worktree Cleaner** 与 **对话开分支（Fork）**）

---

## 效果预览

> **深色工作区与配额恢复自动续跑条**：卡片侧边栏、每轮回复统计，以及配额可用时自动亮起的续跑提示条
![深色工作区与配额恢复自动续跑条](docs/images/02-workspace-dark.png)

> **高频工作流增强套件**：侧栏隐藏项目与一键恢复、每轮耗时与缓存拆解、Finder 拖拽文件夹直开项目、OAuth 验证横幅救援
![高频工作流增强细节](docs/images/04-workflow-highlights.png)

> **额度 / 会话 / 多账号三合一浮窗**：同池模型自动合并折叠、实时会话遥测，以及切号前的上次剩余额度预览
![额度与多账号切换三视图](docs/images/03-usage-and-accounts.png)

> **浅色工作区**：极简发丝边线、项目 Monogram 徽标、内联思考强度切换与 `Tab` 预测输入
![浅色工作区全景](docs/images/01-workspace-light.png)

---

## 核心功能

### 1. 原生嵌入「isdou 主题」设置面板与可插拔模块总控（`⌥⇧M`）
- **原生系统设置融合**：直接在 Antigravity 系统设置左栏嵌入 **「isdou 主题」**（快捷键 `⌘,` 后直选，或按 `⌥⇧M` / `Alt+Shift+M` 一键直达），支持圆角分组控制、昼夜外观双卡缩略预览、底部状态胶囊实时样式预览，无需手改 JSON。
- **任意功能独立插拔**：总开关与 18 项内置能力均支持独立开启/关闭，修改原子写入 `user/config.json` 并毫秒级热重载生效（同步管理主题样式、输入栏配额条、项目 UI 资产库、SkillDex、Worktree Cleaner、对话分支、`Tab` 联想模型选择、`user/extensions/` 自定义扩展与检查更新）。

### 2. 项目级 UI 资产库与对话产物一键收集（`⌥⇧A` / `@@`）
- **独立侧栏入口与输入联动**：在侧边栏顶部置入专属「**UI 资产库**」入口，同时在对话框附件 `+` 旁提供图标入口及全局快捷键 **`⌥ + Shift + A`**；输入 **`@@` / `@图` / `@关键词`** 可在任意对话内快速检索并插入图片或代码片段。
- **项目作用域 + 对话交付物收录**：图片资产与 DSH 资产库完全兼容共用存储目录；在此基础上新增**「当前项目 / 跨项目共用 / 全部」**作用域隔离与 `deliverables.json` 旁路存储，可在对话中悬停任意生成图片（`+ 存入项目库`）、SVG/HTML/Markdown/代码块或 AI 回复工具栏一键归档，支持沙箱预览、源码复制、项目间转移及安全移出。

### 3. 内置 SkillDex 技能图鉴与省额度体检工作台（`⌘⇧K`）
- **侧栏底栏双星芒图标**或全局快捷键 **`⌘ + Shift + K`**（Windows/Linux 为 `Ctrl + Shift + K`）一键呼出极简宽屏模态工作台。
- **图鉴画廊 & 一键填入输入框**：默认聚焦当前 Antigravity 生效技能（可按需切换查看 Codex / Claude / Cursor 全端），卡片化展示一句话用途、触发口令、Demo 效果与附带截图/脚本，以及基于本地历史日志统计的真实调用频次；点击 **「填入」** 可直接把推荐口令注入当前对话框，免去复制粘贴。
- **省额度体检雷达**：实时测算常驻 `always_on` Rules 的每轮 Token 消耗与 Antigravity 技能挂载水位，一眼揪出重型插件规则、跨目录重复副本与 `0 次吃灰` 技能；支持**一键安全去重**、**一键收入收纳箱**与 **Antigravity 插件实时开关**（直接读写 `~/.gemini/config/config.json`，不删文件）。
- **无痛收纳箱**：归档技能统一安全移入 `skills-archive/`，不删原文件、不破坏跨工具软链，随时一键恢复。

### 4. 内置 Worktree Cleaner 可视化清理与瘦身工作台（`⌥⇧W`）
- **零 MCP 上下文 Token 占用**：通过主题底栏独立 **Git 分支图标**（带可清理/大缓存提醒圆点）或全局快捷键 **`⌥ + Shift + W`**（macOS `Option + Shift + W`，Windows/Linux 为 `Alt + Shift + W`，避开 `⌘⇧W` 与原生关闭窗口快捷键冲突）一键打开，纯本地守护进程桥接，不额外挂 MCP 工具清单。
- **跨工具扫描与改动预览**：自动发现 Codex / Claude / Cursor / Trae 及本地仓库的遗留 Git Worktree，按来源与状态（可安全清理 / 有未提交修改 / 未推送提交 / 幽灵记录）筛选，并在右侧实时预览最近提交、`git status` 与着色 Diff。
- **安全瘦身与一键清理**：支持**构建缓存一键瘦身**（`node_modules`、`DerivedData`、`.build`、`.next`、`target`、`dist` 等）、**`.env` / `secrets.json` / `*.sqlite` 备份回主仓库**（不覆盖已有文件）、**推送未推分支**、`git worktree prune` 清理幽灵记录及 Finder 打开。永远跳过主 worktree，所有清理动作均移入**系统废纸篓**并要求二次点击确认。

### 5. 内置对话开分支与家族导航（Conversation Fork）
- **任意历史回答节点开分支**：在每轮 AI 回答右下角工具栏提供分叉入口，可随时回到任意历史节点或最新回答开出新分支探索新方向，不破坏原对话上下文，自动保留未发送草稿与当前模型选择；Git 仓库支持直接在当前目录开分支或隔离新建 Git Worktree 分支。
- **分支家族导航与双栏对比**：识别本地 SQLite 分叉血缘与三代祖孙树关系，在分支对话顶部自动展示紧凑家族导航条，支持一键切回父对话、同源兄弟/子分支横向切换、行内分支重命名与原生左右双栏对比视图。

### 6. 轻量级主题扩展插件机制（`user/extensions/`）
- 支持将自定义效率小工具放入 `user/extensions/<ext-id>/` 目录热加载，不膨胀主题核心文件，升级主题时自动保留。
- 每个扩展按需提供 `style.css`、`runtime.js`（沙箱 `try/catch` 隔离热重载）与可选的 `daemon.mjs`（Node 端能力）；通过 `window.__isdouSidebarTools.register(...)` 挂载底栏图标，通过 `window.__agCallExtension(extId, payload)` 直连后端引擎。

### 7. 侧边栏项目管理：自定义 APP 图标 + 列表隐藏
- **自定义项目图标**：在左侧「项目管理」任意项目行的 `···` / 右键菜单中点击 **「自定义图标 / 更换图标」**（或按住 `Option/Alt + 点击项目左侧图标`），上传 PNG / JPG / WebP / SVG / ICO 即可替换默认文字缩写徽标；支持随时 **「恢复默认图标」**。
  - 自动在客户端缩放压缩为高清 `96×96` WebP 持久化于 `localStorage`（跨窗口自动同步），自动识别满幅 App Icon 与透明底图标以匹配自适应微描边，并同步联动**项目折叠头**与**会话卡片顶行所属项目徽标**。
- **在列表中隐藏**：在项目行 `···` 菜单「删除项目」前新增 **「在列表中隐藏」**，仅作本地视图过滤（记录于 `localStorage`），**不删除项目文件、不修改服务端状态**，无空白占位间隙；标题右侧出现紧凑 **「隐藏 N」** 浮窗支持单个或全部恢复，拖入已隐藏文件夹也会自动恢复显示。

### 8. 极简视觉与输入栏重构
- 提供 `linear-light`（默认）与 `linear-dark` 双预设色阶，统一 6px 几何圆角、1px 发丝边线、紧凑卡片式侧边栏、对话气泡与设置/命令面板（`⌘K`）样式。
- **输入栏响应式改造**：支持主对话区与右侧 `Side Question` 双窗格；自动去掉模型名称中重复的 `Gemini ` 前缀，并在输入栏中内嵌思考强度调节器（`低` / `中` / `高` / `极高`，窄屏下自动折叠为紧凑切换胶囊）及 **5 小时滚动额度 + 本周总额度** 双窗口配额胶囊与详情进度显示。

### 9. 桌面 / Finder 拖拽文件夹直接打开
- 从 Finder 或桌面将本地文件夹拖入 Antigravity 窗口任意位置即可直接打开或切换聚焦对应项目，省去手动点选层级目录的弹窗步骤。
- 普通文件或图片拖入输入框时，仍保持 Antigravity 原生附件上传逻辑，互不干扰。

### 10. 原生一键切换账号与验证辅助横幅
- 面向拥有多个合法会员账号的场景，在顶部状态区 / 账号切换入口复用 Antigravity 内置 OAuth 登录流程（`authService.loginWithRedirect`），并在 `localStorage` 保存非敏感的邮箱与最近配额快照（**不接触系统 Keychain 或任何凭据 Token**）。
- 当浏览器关闭或跳转阻塞停留在 `Authenticating...` 横幅时，横幅内提供 **「🌐 打开验证页」「📋 复制链接」「粘贴授权码 / 提交」「取消验证」**，避免死等卡住。

### 11. 配额耗尽 / 切号后无缝续跑条
- 记录因模型配额耗尽而中断的会话上下文，在切换账号或更换到有可用配额的模型后，输入框上方自动出现高亮续跑条（支持手点继续或开启“配额恢复后自动继续”）。

### 12. 实时会话遥测、提示词预测与稳定性增强
- **实时会话遥测**：底部状态胶囊（输出速率 `tok/s`、上下文占比 `Ctx`、缓存命中率 `Cache`）、悬停面板与每轮回复尾部耗时/用量统计。
- **Claude Code 风格提示词预测**：输入框浅灰 ghost text + `Tab` / `→` 采纳下一句建议。
- **中文界面本地化**：基于 `WeakMap` 隔离与排除列表的安全 DOM 本地化引擎，不误伤代码块、用户输入与对话内容。
- **稳定性护卫**：TanStack Router 设置弹窗 URL 死锁自愈、跨平台缩放快捷键。

---

## 模块与目录结构

### 样式分层（`core/styles/`）
- [00-tokens.css](core/styles/00-tokens.css) — 昼夜双模色阶（Daylight / Obsidian）、6px 精密几何圆角、字重与边线变量
- [10-sidebar.css](core/styles/10-sidebar.css) — 极简紧凑侧边栏、自定义项目图标与 Monogram 徽标、项目树引导线、隐形滚动条与隐藏项目浮窗样式
- [15-topbar.css](core/styles/15-topbar.css) — 正交发丝顶栏、面包屑与面板切换图标
- [20-chat.css](core/styles/20-chat.css) — 主对话气泡、Markdown 排版、代码块与工具调用活动时间轴
- [30-composer.css](core/styles/30-composer.css) — 底部输入框、属性芯片、思考强度切换、配额徽章、实时遥测胶囊与幽灵补全样式
- [31-composer-bar.css](core/styles/31-composer-bar.css) — 输入栏推理档位条与双窗口配额徽章/详情浮窗样式
- [40-modals-home.css](core/styles/40-modals-home.css) — 系统设置弹窗、账号验证操作栏、命令面板（`⌘K`）与首页欢迎页
- [44-module-manager.css](core/styles/44-module-manager.css) — 原生「isdou 主题」系统设置页与可插拔模块总控样式
- [45-skilldex.css](core/styles/45-skilldex.css) — 内置 SkillDex 技能图鉴、省额度体检与收纳箱工作台样式
- [46-worktree-cleaner.css](core/styles/46-worktree-cleaner.css) — 内置 Worktree Cleaner 工作台样式与底栏扩展提醒圆点
- [47-asset-library.css](core/styles/47-asset-library.css) — 项目级 UI 资产库弹窗、`@@` 自动补全、对话悬停收藏条与详情预览样式
- [48-conversation-fork.css](core/styles/48-conversation-fork.css) — 对话开分支按钮、选项浮窗与顶部分支家族导航条样式

### 运行时与守护引擎（`core/runtime/` & `core/daemon/`）
- [00-head.js](core/runtime/00-head.js) — 引导初始化、生命周期清理钩子、i18n 排除选择器、样式注入与扩展 RPC 桥（`__agCallExtension`）
- [10-guards.js](core/runtime/10-guards.js) — 设置弹窗路由死锁修复与跨平台缩放快捷键
- [20-theme-sync.js](core/runtime/20-theme-sync.js) — 昼夜主题与设计变量实时同步
- [30-antigravity-probe.js](core/runtime/30-antigravity-probe.js) / [40-status-machine.js](core/runtime/40-status-machine.js) / [50-telemetry-ui.js](core/runtime/50-telemetry-ui.js) — 会话状态探测与遥测面板渲染
- [52-t3-sidebar.js](core/runtime/52-t3-sidebar.js) — 紧凑卡片式侧边栏、项目自定义 APP 图标上传/同步与底栏工具扩展注册表（`__isdouSidebarTools`）
- [54-module-manager.js](core/runtime/54-module-manager.js) & [module-config.mjs](core/daemon/module-config.mjs) — 原生「isdou 主题」可插拔设置页、偏好联动与热重载配置引擎
- [55-project-hider.js](core/runtime/55-project-hider.js) — 侧边栏文件夹「在列表中隐藏」与「隐藏 N」恢复浮窗
- [57-asset-library.js](core/runtime/57-asset-library.js) & [asset-library.mjs](core/daemon/asset-library.mjs) — 项目级 UI 资产库、`@@` 提示词引用与对话图片/代码交付物收集引擎
- [58-skilldex.js](core/runtime/58-skilldex.js) & [skilldex.mjs](core/daemon/skilldex.mjs) — 内置 SkillDex 图鉴画廊、历史日志用量统计、Rules 体检、安全归档与插件开关引擎
- [59-worktree-cleaner.js](core/runtime/59-worktree-cleaner.js) & [worktree-cleaner.mjs](core/daemon/worktree-cleaner.mjs) — 内置 Worktree Cleaner 扫描、Diff 预览、缓存瘦身、`.env` 备份与安全废纸篓引擎
- [60-i18n-engine.js](core/runtime/60-i18n-engine.js) — 中文界面本地化引擎（词典见 [core/i18n.json](core/i18n.json)）
- [62-account-switcher.js](core/runtime/62-account-switcher.js) — 原生一键切号、验证横幅辅助与配额快照
- [65-composer-bar.js](core/runtime/65-composer-bar.js) — 输入栏响应式改造（精简模型名、内嵌思考强度与配额条）
- [68-conversation-fork.js](core/runtime/68-conversation-fork.js) & [fork-lineage.mjs](core/daemon/fork-lineage.mjs) — 对话开分支、Worktree 探测与本地 SQLite 血缘树导航引擎
- [70-prompt-suggestions.js](core/runtime/70-prompt-suggestions.js) — `Tab` / `→` 下一句预测补全
- [80-folder-drop.js](core/runtime/80-folder-drop.js) — 桌面/Finder 文件夹拖入打开与聚焦
- [85-quota-resume.js](core/runtime/85-quota-resume.js) — 配额耗尽/切号后续跑条
- [90-tail.js](core/runtime/90-tail.js) — 自定义扩展加载与运行时收尾

---

## 安装、按需开关与日常命令

### 收到安装包后

解压 ZIP，在包含 `install.mjs` 的目录打开终端。首次安装时，用下面的命令订阅正式版更新。

```bash
node install.mjs install --auto-update
```

后台服务启动约 15 秒后会尝试检查更新。自动检查每 6 小时最多一次，重启沿用上次记录。发布者只修改样式或中文文案时，已经打开的窗口会在下一次检查后热更新。自己的主题变量、自定义 CSS 和翻译覆盖继续生效。网络不可用时继续使用已安装的版本。

从 `v0.4.0` 起，侧栏底栏最右侧内置 **「检查主题更新」** 按钮：随时手动检测 GitHub 最新正式版；若仅为外观包更新可直接热加载生效，若包含新脚本功能（如整包升级）也会在底栏亮出 **「升级 vX.Y.Z」**，点击即可在客户端内直接下载、校验 SHA-256 并原地自动升级热重载，个人配置、自定义样式和扩展插件全部自动保留（无需再去 GitHub 手动拉取压缩包）。

```bash
node install.mjs update --check     # 查询最新正式版
node install.mjs update             # 立即应用兼容的外观包，或显示整包升级地址
node install.mjs update --upgrade   # 一键拉取并就地升级最新完整发行包（保留个人配置）
node install.mjs update --rollback  # 恢复上一个外观，跳过刚回退的版本
```

普通安装 `node install.mjs install` 首次默认关闭订阅。可在安装目录的 `user/config.json` 将 `autoUpdate` 设为 `false` 关闭后续自动检查。设置为 `true` 后，在下一次检查或后台服务重启时生效。开发工作树及使用源码软链的安装继续读取本地文件。

### 发布一个能同步的版本

发布者递增 `package.json` 的版本号，运行 `node install.mjs build-manifest`，将源码与清单一起提交。把与版本号一致的标签（例如 `v0.2.0`）推到仓库后，发布工作流会测试并将完整 ZIP、`theme-update.json` 一起附到正式 Release。日常推送 `main` 只更新源码。

本地可以用 `node install.mjs pack` 生成相同的两个文件。手动发布时，将两者上传到同一个正式 Release，并把它设为 Latest。ZIP 发给使用者，更新服务读取对应标签的外观资源并核对下载大小和 SHA-256。版本号每次递增。整包和每个版本的发布说明都在[项目发行页](https://github.com/isdou/antigravity-isdou-theme/releases)。

### 源码开发

```bash
# 1. 重新生成资源校验清单并运行语法校验
node install.mjs build-manifest
npm run check

# 2. 安装并启动后台守护注入服务
node install.mjs install

# 3. 诊断 / 验证实时注入状态
node --disable-warning=ExperimentalWarning install.mjs doctor
node --disable-warning=ExperimentalWarning install.mjs verify

# 4. 其它常用维护命令
node install.mjs relaunch [--channel auto|stable|insiders] [--force]
node install.mjs rollback
node install.mjs uninstall
```

### 按特征组筛选安装（`--only` / `--without`）

安装器支持按功能组裁剪（`theme`、`i18n`、`metrics`、`fixes`），例如只需极简主题而不启用任何交互修补或切号增强：

```bash
node install.mjs install --preset linear-light --only theme
# 或跳过修复与交互增强组（deadlockHealer / zoomShortcuts / projectHider / skillDex / worktreeCleaner / conversationFork / accountSwitcher / folderDrop / quotaResume）
node install.mjs install --without fixes
# 可切换深色预设
node install.mjs install --preset linear-dark
```

### 细粒度单模块开关（`user/config.json`）

在用户配置文件的 `modules` 字段中可单独启用/禁用任意子模块（设为 `false` 即可关闭，修改后同步并验证即生效）：

```json
{
  "enabled": true,
  "channel": "auto",
  "preset": "linear-light",
  "modules": {
    "theme": true,
    "composerBar": true,
    "i18n": true,
    "metrics": true,
    "promptSuggestions": true,
    "projectHider": true,
    "assetLibrary": true,
    "skillDex": true,
    "worktreeCleaner": true,
    "conversationFork": true,
    "accountSwitcher": true,
    "folderDrop": true,
    "quotaResume": true,
    "deadlockHealer": true,
    "zoomShortcuts": true,
    "cdpAutoRelaunch": true,
    "customCss": true,
    "customJs": true
  },
  "disabledExtensions": []
}
```

### 编写自定义扩展插件（`user/extensions/<ext-id>/`）

在安装目录（默认 `~/.gemini/antigravity/isdou-theme/user/extensions/<ext-id>/`）放入任意组合的以下文件即可生效，前端样式与脚本修改后自动热重载（新增/修改 `daemon.mjs` 需重启守护进程）：

```text
user/extensions/my-tool/
├── style.css    # 可选：自定义样式
├── runtime.js   # 可选：前端脚本（可调用 __isdouSidebarTools / __agCallExtension）
└── daemon.mjs   # 可选：Node 后端，导出 createExtensionEngine() -> { handleRequest(payload) }
```

```js
// user/extensions/my-tool/runtime.js 示例
window.__isdouSidebarTools?.register?.({
  id: 'my-tool',
  title: '我的工具',
  svg: '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="5"/></svg>',
  order: 50,
  onClick: async () => {
    const res = await window.__agCallExtension('my-tool', { action: 'ping' });
    console.log('[my-tool]', res);
  }
});
```

---

## 免责声明与使用边界

1. **非官方第三方开源项目**：本项目仅用于个人界面美观优化与本地效率增强，与 Google、Google DeepMind 或 Antigravity 官方无任何隶属、授权、背书或合作关系；软件按 **“现状”（AS IS）** 提供，使用过程产生的任何风险与后果由使用者自行承担。
2. **非侵入式本地注入说明**：本工具通过本地 CDP 调试端口在渲染层热注入样式与前端脚本，不修改主程序签名文件或服务端代码；如遇官方版本大改导致部分选择器或内部状态失效，可通过 `node install.mjs rollback` 或 `node install.mjs uninstall` 一键无损还原，或关闭对应模块开关。
3. **账号切换与服务条款（ToS）合规提醒**：
   - `accountSwitcher` 模块仅调起官方客户端内置 OAuth 认证界面并在浏览器 `localStorage` 中记录非敏感的展示快照（邮箱、套餐名与配额百分比），**不会读写系统 Keychain 凭据、不会截获或重放 OAuth Refresh Token，也绝不作为第三方反代接口**。
   - **请勿**将本工具与任何第三方反代/套壳 Agent、批量免费小号、共享/转售账号或无人值守高频自动化轮切脚本搭配使用；短时间内频繁跨号或高频切换异常网络节点仍可能触发平台反滥用风控。
   - 如因违反平台 Terms of Service（ToS）或异常使用习惯导致 Antigravity / Gemini CLI 等访问权限受限或被封禁，本项目及作者不承担任何责任；如无多账号需求，建议在配置中将 `"accountSwitcher": false` 关闭。

---

## 致谢与协议

底层 CDP 热重载注入与冷启动接力机制参考了社区 MIT 开源项目 [Anarcadia/chuanban-antigravity-theme-patch](https://github.com/Anarcadia/chuanban-antigravity-theme-patch) 与 [nkjDSLcvanv/antigravity-codex-theme](https://github.com/nkjDSLcvanv/antigravity-codex-theme)，视觉设计与交互增强模块独立重制。

基于 [MIT License](LICENSE) 开源。
