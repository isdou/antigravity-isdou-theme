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
  <a href="https://github.com/isdou/antigravity-isdou-theme/releases/latest">最新正式版 v0.5.5</a>
</p>

---

## ⚡ 10 秒一行命令安装（无需手动解压）

> 信任即可直接开箱使用；默认订阅正式版静默更新（样式修改零重启热生效），不想自动检查可加 `--no-auto-update`。  
> **安全边界**：本工具仅通过本机 Chrome DevTools Protocol（CDP）在渲染层热注入 CSS/JS，**不修改 Antigravity 已签名的应用二进制**、不上传任何对话或凭据、可随时一行 `uninstall` 还原。

**macOS / Linux（`curl` 自动检测或引导 Node `22.13+`，直拉校验安装）：**

```bash
curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash
```

**Windows（PowerShell 一键拉取校验安装）：**

```powershell
irm https://isdou.github.io/antigravity-isdou-theme/install.ps1 | iex
```

**Homebrew（macOS / Linux，自动托管 `node@22` 依赖）：**

```bash
brew install isdou/tap/antigravity-isdou-theme && antigravity-isdou-theme install --auto-update
```

**npx（已安装 Node.js `>= 22.13.0` 时一行直装）：**

```bash
npx -y antigravity-isdou-theme install --auto-update
```

<details>
<summary>常用快捷参数（深色预设 / 纯净外观保留英文 / 彻底还原）</summary>

```bash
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

</details>

---

## ✨ 安装前后一眼对比

![Before and After 效果对比](docs/images/00-before-after.png)

---

## 🎯 核心体验一览

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/05-settings-workbench.png" alt="原生系统设置工作台" />
      <p align="center"><strong>1. 原生系统设置集成 · 18 项模块热插拔（<code>⌥⇧M</code>）</strong><br />直接嵌入系统设置左栏：昼夜双卡预览、自动联动宿主强调色、无需手改 JSON。</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/02-workspace-dark.png" alt="Obsidian 深色工作区与续跑条" />
      <p align="center"><strong>2. 极简卡片侧栏 + 深色工作区 + 断线自动续跑</strong><br />紧凑项目徽标/分支/PR/状态卡，支持项目自定义图标上传与列表临时隐藏。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/03-usage-and-accounts.png" alt="双窗口额度与切号三视图" />
      <p align="center"><strong>3. 5h + 本周双配额透视 · 原生安全切号</strong><br />输入栏直看 5h 与周池剩余额度、<code>tok/s</code> / 缓存 / 上下文及多号切换前余量。</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/04-workflow-highlights.png" alt="高频效率增强细节" />
      <p align="center"><strong>4. UI 资产库（<code>@@</code>）· SkillDex（<code>⌘⇧K</code>）· Worktree（<code>⌥⇧W</code>）· 对话分支</strong><br />悬停收藏代码与图片、技能省额度体检、Worktree diff 与缓存瘦身、任意节点开分支。</p>
    </td>
  </tr>
</table>

---

## 🧩 全部内置功能清单

| 模块 | 快捷键 / 入口 | 解决什么痛点 |
| --- | --- | --- |
| **极简双模与 Inset 适配** | `⌘,` -> `isdou 主题` / `⌥⇧M` | 收拢杂乱占高导航，完美融合原生 `.agy-inset-shell` 圆角卡片与宿主强调色，兼容 Windows 标题栏与 `1366×768` 小屏 |
| **双配额 + 思考档位 + 遥测** | 输入栏底部 | 内联调节 `低/中/高/极高` 推理档位、直看 **5 小时 + 本周双池额度**、`tok/s` 速率与缓存命中率，精简模型重复前缀 |
| **中文界面本地化** | `--without i18n` 可关闭 | `WeakMap` 隔离安全翻译引擎，不误改代码块、聊天正文与输入内容（`26`+ 测试覆盖） |
| **项目 UI 资产库** | `⌥⇧A` · 输入 `@@` / `@图` | 对话生成图/代码块/HTML/SVG 悬停一键收录；输入 `@@` 毫秒插入参考图，按项目隔离并兼容 DSH 目录 |
| **SkillDex 技能图鉴** | `⌘⇧K` | 按真实日志调用频次排序技能画廊 + 一键填入；扫描 `always_on` Rules 与重复技能，安全移入收纳箱省 Token |
| **Worktree 清理工作台** | `⌥⇧W` | 零 MCP 上下文占用，跨工具扫描遗留 Git Worktree、预览 Diff、备份 `.env` 回主仓、瘦身缓存并安全移入废纸篓 |
| **对话开分支 Fork** | 每轮回答右下角分叉钮 | 从任意历史回答开出新分支探索方向，顶部显示三代血缘家族导航条并支持双栏对比 |
| **项目管理 & 便捷工作流** | 项目 `···` / 拖入窗口 | 自定义项目头像图标、临时隐藏闲置项目、Finder 拖放文件夹直开项目、OAuth 验证卡死救援横幅、配额恢复自动续跑 |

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
