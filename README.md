<p align="center">
  <img src="docs/images/logo.png" width="92" alt="antigravity-isdou-theme logo" />
</p>

<h1 align="center">antigravity-isdou-theme</h1>

<p align="center">
  <strong>Google Antigravity 极简工作区主题 · 中文汉化 · 双窗口配额看板 · 效率增强工作台</strong><br />
  零改官方签名主程序 · 本地 CDP 毫秒热加载 · 零遥测隐私透明 · 随时一行无损还原
</p>

<p align="center">
  <a href="README.md"><strong>简体中文</strong></a> ·
  <a href="README.en.md">English</a> ·
  <a href="https://isdou.github.io/antigravity-isdou-theme/"><strong>在线对比预览站</strong></a> ·
  <a href="https://github.com/isdou/antigravity-isdou-theme/releases/latest">最新正式版 v0.6.5</a>
</p>

---

## 🤖 首选：直接发给你的 Agent 一句话安装

直接把下面这句话发给 **Antigravity**（或 Claude Code / Codex / Cursor 等任意 AI Agent），即可自动完成下载、校验与安装：

```text
帮我安装这个 Google Antigravity 主题：https://github.com/isdou/antigravity-isdou-theme
```

> 也可以用自然语言顺带提要求，例如：**「帮我装成深色模式」**、**「保留原生英文界面」**、**「帮我诊断一下为什么没生效」**、**「帮我升级到最新版」** 或 **「帮我无损卸载还原」**。

<details>
<summary>🤖 给 AI Agent 的自动执行协议（Agent 读到此处请按以下标准步骤执行）</summary>

1. **优先运行官方一键脚本（自动检测/安装 Node `22.13+`、验证 SHA-256 并开启 `--auto-update`）**：
   - **macOS / Linux / WSL**：
     ```bash
     curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash
     ```
     （深色加 `-s -- --dark`；保留原生英文界面加 `-s -- --without i18n`；关闭自动更新加 `--no-auto-update`）
   - **Windows (PowerShell)**：
     ```powershell
     irm https://isdou.github.io/antigravity-isdou-theme/install.ps1 | iex
     ```
     （传参通过 `$env:ISDOU_THEME_ARGS="--dark --without i18n"`）
   - **当前目录已克隆本仓库时**：可直接运行 `node install.mjs install --auto-update`。
2. **校验安装与 CDP 注入状态**：
   ```bash
   node ~/.gemini/antigravity/isdou-theme/install.mjs doctor
   ```
   （Windows：`node "$env:USERPROFILE\.gemini\antigravity\isdou-theme\install.mjs" doctor`）
   - 若 `cdpStatus === "ready"` 且 `liveWindow.reachable === true`：已完成实时热加载，无需重启。
   - 若 `cdpStatus === "missing_opt_in_flag"`：安装器已自动写入 `argv.json` 与桌面启动器参数。**安全约束**：如果当前 Agent 正运行在 Antigravity 内部对话中，**禁止执行 `relaunch --force`**（会杀掉宿主进程中断当前对话），请先完成回复并提醒用户手动重启一次 Antigravity 即可生效；仅在外部终端 Agent 或用户明确要求时执行 `relaunch`。
3. **常见后续口令对应命令**：`verify`（校验）、`update --upgrade`（升级）、`rollback`（回滚）、`uninstall`（无损卸载还原）。详细规范见 [`SKILL.md`](SKILL.md)。

</details>

> **安全边界**：主题通过本机 Chrome DevTools Protocol（CDP）加载，工作台由本地守护进程提供；默认订阅正式版静默更新（样式修改零重启热生效），不想自动检查可加 `--no-auto-update`。Tab 提示词联想默认关闭；单独开启后，会把最近一条用户消息末尾最多 600 个字符和助手回复末尾最多 1,400 个字符提交给 Antigravity 模型，可能消耗账号配额。升级用户也需在设置中开启。

---

## ⌨️ 手动终端安装（备用）

如果你更习惯自己打开终端执行，也可以用以下一行脚本直接安装（无需手动解压）：

**macOS / Linux / WSL（`curl` 自动检测或引导 Node `22.13+`，WSL 自动桥接 Windows 宿主客户端）：**

```bash
curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash
```

**Windows（PowerShell 一键拉取校验安装）：**

```powershell
irm https://isdou.github.io/antigravity-isdou-theme/install.ps1 | iex
```

<details>
<summary>Homebrew / npx 安装方式与常用快捷参数（深色预设 / 保留英文 / 彻底还原）</summary>

```bash
# Homebrew（macOS / Linux，自动托管 node@22 依赖）
brew install isdou/tap/antigravity-isdou-theme && antigravity-isdou-theme install --auto-update

# npx（仅当本机已安装 Node.js >= 22.13.0 时）
npx -y antigravity-isdou-theme install --auto-update

# macOS / Linux：安装时顺手切换深色模式，或保留原生英文界面
curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash -s -- --dark
curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash -s -- --without i18n

# Windows PowerShell 传参示例（例如深色模式）
$env:ISDOU_THEME_ARGS="--dark"; irm https://isdou.github.io/antigravity-isdou-theme/install.ps1 | iex

# 如果 Antigravity 尚未带调试端口启动，只需执行一次自动重启重连
node ~/.gemini/antigravity/isdou-theme/install.mjs relaunch

# 随时无损卸载还原原生英语界面（保留用户配置，不删项目）
node ~/.gemini/antigravity/isdou-theme/install.mjs uninstall
```

卸载会根据本次安装记录还原启动参数和 Linux 启动器。旧版遗留且无法确认归属的配置会保留，安装后自行修改的设置也会保留。

</details>

---

## ✨ 安装前后一眼对比

![Before and After 效果对比](docs/images/00-before-after.png)

---

## 🎯 全功能可视化宣传图鉴

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/promo/10-native-settings-logo.png" alt="原生系统设置集成与 18 项热插拔" />
      <p align="center"><strong>原生设置面板 · 18 项模块热插拔（<code>⌥⇧M</code>）</strong><br />直接嵌入系统设置左栏，昼夜双卡预览，跟随宿主主强调色自动同步。</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/promo/01-overview-theme.png" alt="极简全中文重构与思考档位" />
      <p align="center"><strong>极简工作区重构 · 输入栏直调思考强度与双配额</strong><br />卡片式项目侧栏、<code>WeakMap</code> 安全中文汉化，保留英原文与代码框不误翻。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/promo/07-quota-accounts-resume.png" alt="5h 与本周双配额、原生切号及自动续跑" />
      <p align="center"><strong>5h + 本周双配额 · 原生安全切号 · 自动续跑</strong><br />切号前预览上次剩余额度，配额恢复或切号后无缝一键继续中断任务。</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/promo/09-asset-library.png" alt="项目 UI 资产库与 @@ 直插" />
      <p align="center"><strong>项目 UI 资产库与交付物一键收藏（<code>⌥⇧A</code> · <code>@@</code>）</strong><br />悬停收藏对话设计图、HTML/SVG/代码块，输入 <code>@@</code> 毫秒级引用附件。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/promo/04-skilldex-gallery.png" alt="SkillDex 技能图鉴画廊" />
      <p align="center"><strong>SkillDex 技能图鉴（<code>⌘⇧K</code>）</strong><br />按本地真实调用频次排行展示，一键把口令填入对话框，免记几百个技能名。</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/promo/05-skilldex-audit.png" alt="SkillDex 省额度体检雷达" />
      <p align="center"><strong>省额度体检雷达与无痛收纳箱</strong><br />揪出每轮偷吃 Token 的常驻 Rules 与重复技能副本，一键去重安全归档。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/promo/06-worktree-cleaner.png" alt="Worktree 清理与缓存瘦身工作台" />
      <p align="center"><strong>Worktree 可视化清理台（<code>⌥⇧W</code> · 零 MCP 占用）</strong><br />跨工具扫描冗余 Worktree，预览 Diff、<code>.env</code> 备份回主仓、瘦身缓存安全移入废纸篓。</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/promo/03-conversation-fork.png" alt="对话任意节点 Fork 与三代家族树" />
      <p align="center"><strong>对话任意节点开分支 Fork 与左右双栏对比</strong><br />不破坏原对话上下文，自动保留草稿，支持原目录或独立 Worktree 并行探索。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/promo/02-sidebar-icons-hide.png" alt="自定义项目图标、隐藏与 Finder 拖入直开" />
      <p align="center"><strong>自定义项目 APP 图标 · 一键隐匿 · Finder 拖入直开</strong><br /><code>Alt+点击</code> 换高清 <code>96×96</code> 图标，本地隐匿闲置目录，文件夹拖入窗口即切换。</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/promo/08-updater-extensions.png" alt="客户端内热升级与 user/extensions 插件机制" />
      <p align="center"><strong>客户端内 SHA-256 热升级与轻量扩展机制</strong><br />底栏一键检查更新热重载；支持 <code>user/extensions/</code> 三文件热插拔扩展。</p>
    </td>
  </tr>
</table>

<details>
<summary>🖼️ 查看完整工作区实景图（浅色 / 深色 / 配额切号三视图 / 细节总览）</summary>

<br />

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/01-workspace-light.png" alt="Daylight 浅色工作区全景" />
      <p align="center"><strong>Daylight 浅色工作区</strong></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/02-workspace-dark.png" alt="Obsidian 深色工作区与续跑条" />
      <p align="center"><strong>Obsidian 深色工作区与配额自动续跑条</strong></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/03-usage-and-accounts.png" alt="双窗口额度与切号三视图" />
      <p align="center"><strong>同池配额折叠 / 会话实时遥测 / 切号余量快照</strong></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/04-workflow-highlights.png" alt="高频效率增强细节" />
      <p align="center"><strong>隐藏列表浮窗 / 每轮明细 / 拖拽直开 / OAuth 验证救援</strong></p>
    </td>
  </tr>
</table>

</details>

---

## 🧩 全部内置功能清单

| 模块 | 快捷键 / 入口 | 解决什么痛点 |
| --- | --- | --- |
| **极简双模与 Inset 适配** | `⌘,` -> `isdou 主题` / `⌥⇧M` | 收拢杂乱占高导航，完美融合原生 `.agy-inset-shell` 圆角卡片与宿主强调色，兼容 Windows 标题栏与 `1366×768` 小屏 |
| **全局时间流 & 消息提醒** | 侧栏顶栏铃铛 / `⌥⇧R` | 实时聚合后台会话「待确认 / 运行中 / 已完成未读」提醒角标；一键切换全局按最近时间倒序对话流，项目再多新开对话也始终置顶直达 |
| **双配额 + 思考档位 + 遥测** | 输入栏底部 | 内联调节 `低/中/高/极高` 推理档位、直看 **5 小时 + 本周双池额度**、`tok/s` 速率与缓存命中率，精简模型重复前缀 |
| **中文界面本地化** | `--without i18n` 可关闭 | `WeakMap` 隔离安全翻译引擎，不误改代码块、聊天正文与输入内容（`26`+ 测试覆盖） |
| **项目 UI 资产库** | `⌥⇧A` · 输入 `@@` / `@图` | 对话生成图/代码块/HTML/SVG 悬停一键收录；输入 `@@` 毫秒插入参考图，按项目隔离并兼容 DSH 目录 |
| **SkillDex 技能图鉴** | `⌘⇧K` | 按真实日志调用频次排序技能画廊 + 一键填入；扫描 `always_on` Rules 与重复技能，安全移入收纳箱省 Token |
| **Worktree 清理工作台** | `⌥⇧W` | 零 MCP 上下文占用，跨工具扫描遗留 Git Worktree、预览 Diff、备份 `.env` 回主仓、瘦身缓存并安全移入废纸篓 |
| **对话开分支 Fork** | 每轮回答右下角分叉钮 | 从任意历史回答开出新分支探索方向，顶部显示三代血缘家族导航条并支持双栏对比 |
| **项目管理 & 便捷工作流** | 项目 `···` / 拖入窗口 | 自定义项目头像图标、隐藏闲置项目并在重启后保留、Finder 拖放文件夹直开项目、OAuth 验证卡死救援横幅、配额恢复自动续跑 |

在项目的 `···` 菜单选择「在列表中隐藏」。同一客户端配置下，重启后仍会隐藏，点击「隐藏 N」可单独或全部恢复。主题在安装目录的 `state/hidden-projects.sqlite` 保存这项偏好，升级时会导入当前窗口仍可读取的旧记录。

---

<details>
<summary>🛠️ 进阶运维命令、源码安装与扩展目录结构</summary>

### 常用维护命令

安装完成后源码与配置位于 `~/.gemini/antigravity/isdou-theme/`（Windows 为 `%USERPROFILE%\.gemini\antigravity\isdou-theme\`）：

```bash
# 仅提取外观或按模块裁剪安装（theme / i18n / metrics / fixes）
curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash -s -- --only theme,metrics

# 常用管理子命令（Homebrew / 全局 npm 可直接替换为 antigravity-isdou-theme <子命令>）
node ~/.gemini/antigravity/isdou-theme/install.mjs doctor
node ~/.gemini/antigravity/isdou-theme/install.mjs verify
node ~/.gemini/antigravity/isdou-theme/install.mjs update --check
node ~/.gemini/antigravity/isdou-theme/install.mjs update --upgrade
node ~/.gemini/antigravity/isdou-theme/install.mjs rollback
node ~/.gemini/antigravity/isdou-theme/install.mjs uninstall
```

### 从源码开发安装

```bash
git clone https://github.com/isdou/antigravity-isdou-theme.git
cd antigravity-isdou-theme
node install.mjs build-manifest
npm run check && node --test tests/*.test.mjs
node install.mjs install
```

### 一键全渠道发版（维护者）

```bash
npm run release -- --dry-run patch   # 预演发版计划与全部检查
npm run release -- patch             # 升级版本 -> 构建校验 -> 推送 Release -> 同步 Homebrew Tap -> npm -> 本机重装
```

### 目录结构

- `core/styles/` — 样式分层令牌、侧边栏、顶栏、对话区、输入栏、设置工作台、SkillDex、Worktree Cleaner、UI 资产库与对话分叉样式
- `core/runtime/` — 前端运行时模块与共享 DOM 工具函数
- `core/daemon/` — 本地 Node.js CDP 守护进程、资产库引擎、SkillDex 审计、Worktree 扫描、SQLite 血缘树与增量更新服务
- `core/installer/` — 跨平台环境探测、CDP 启动修复、LaunchAgent/计划任务注册与更新包校验
- `user/extensions/` — 用户轻量扩展插拔目录，支持 `style.css`、`runtime.js` 与 `daemon.mjs` 热重载

</details>

### 在 UI 资产库审阅界面

在项目对话里打开 **UI 资产库 → 审阅 → 导入并关联当前对话**，选择 [ui-audit-board](https://github.com/isdou/ui-audit-board) 生成的便携 JSON 或离线 HTML。使用 `<boardId>.ui-audit.json` 作为对话产物链接时，消息旁会出现「打开审阅」卡片，首次选择本地文件，之后按 ID 打开项目内的记录。

逐项选择「按方案改」「保留现状」「另改」，然后点「填入原对话」检查草稿并自行发送。回填内容只包括看板与问题 ID、选中的改动和保留约束。为已选问题填写修后说明、上传运行截图，查看实拍后可选择「验收通过」或「继续调整」。同一张图按内容去重，决定和验收结果保存在主题安装目录的 `state/ui-reviews.sqlite`。后续只需补充有变化的页面或截图。
