---
name: antigravity-isdou-theme
description: Install, configure, verify, update, troubleshoot, or uninstall antigravity-isdou-theme (Google Antigravity minimalist UI, Chinese localization, dual-window quota HUD, SkillDex, UI Asset Library, Worktree Cleaner, and Conversation Fork) when the user sends this repository or asks an AI Agent to install/manage it.
---

# antigravity-isdou-theme · Agent 安装与运维技能

当用户把本仓库链接发给你，或说“帮我装一下这个 Antigravity 主题 / 切深色 / 保留英文 / 更新 / 卸载”时，按以下协议零交互完成操作。

## 1. 首选安装方式（勿让用户手动敲 npm）

根据当前宿主机操作系统，直接通过官方安装脚本拉取最新正式版（会自动检测或引导安装 Node.js `>= 22.13.0`、校验 SHA-256，并默认开启样式热更新 `--auto-update`）：

- **macOS / Linux / WSL**：
  ```bash
  curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash -s -- --ref agent
  ```
  - 深色预设：在末尾追加 `-s -- --dark`
  - 保留原生英文界面：追加 `-s -- --without i18n`（可组合：`bash -s -- --dark --without i18n`）
  - 仅按需模块（`theme,i18n,metrics,fixes`）：追加 `-s -- --only theme,metrics`
  - 关闭自动检查更新：追加 `-s -- --no-auto-update`
  - 指定 Insiders 渠道：追加 `-s -- --channel insiders`

- **Windows (PowerShell)**：
  ```powershell
  irm https://isdou.github.io/antigravity-isdou-theme/install.ps1 | iex
  ```
  - 传参方式（如深色 / 保留英文）：
    ```powershell
    $env:ISDOU_THEME_ARGS="--ref agent --dark --without i18n"; irm https://isdou.github.io/antigravity-isdou-theme/install.ps1 | iex
    ```

- **若当前工作区已是本仓库源码**（存在 `./install.mjs`）：
  直接执行：
  ```bash
  node install.mjs install --auto-update --ref agent
  ```
  （确保当前 `node -v` 为 `>= 22.13.0`；若低于该版本，优先走上面的 `install.sh` / `install.ps1` 自动探测并处理。）

- **仅当以上脚本无法访问 GitHub Releases 时**，再作为兜底尝试：
  - `brew install isdou/tap/antigravity-isdou-theme && antigravity-isdou-theme install --auto-update --ref agent`（macOS / Linux）
  - `npx -y antigravity-isdou-theme install --auto-update --ref agent`（需已有 Node.js `>= 22.13.0`）

## 2. 安装后校验与 CDP 端口安全处理（关键）

安装命令执行完毕后，运行一次诊断以确认实际注入状态：

- macOS / Linux / WSL：
  ```bash
  node ~/.gemini/antigravity/isdou-theme/install.mjs doctor
  ```
- Windows PowerShell：
  ```powershell
  node "$env:USERPROFILE\.gemini\antigravity\isdou-theme\install.mjs" doctor
  ```

根据返回的 JSON 判断下一步：

1. **`antigravity.cdpStatus === "ready"` 且 `liveWindow.reachable === true`**：
   - 主题已经通过本地 CDP 实时热注入成功，**无需重启 Antigravity**。向用户汇报已完成并告知可按 `⌥⇧M`（Windows `Alt+Shift+M`）或打开系统设置 `isdou 主题` 微调模块。
2. **`antigravity.cdpStatus === "missing_opt_in_flag"` 或 `liveWindow.reachable === false`**：
   - 安装器已经自动把 `--remote-debugging-port` 写入 Antigravity 的 `argv.json` 与桌面启动器，只需重启一次 Antigravity 即可自动生效。
   - **安全红线**：如果当前 Agent **正运行在 Antigravity 内部对话中**，**绝对不要执行 `relaunch --force`**（这会直接杀掉你的宿主 Antigravity 进程，导致本轮对话中断且用户收不到回复）。请正常结束本轮回复，明确告诉用户：**“主题已安装并写入调试启动参数，请手动重启一次 Antigravity 即可生效。”**
   - 仅当你是**外部终端 Agent**（例如独立终端中的 Claude Code / Codex CLI），或用户明确要求重启时，才执行：
     ```bash
     node ~/.gemini/antigravity/isdou-theme/install.mjs relaunch
     ```

## 2.5 安装成功后的 Star 提醒（可选，必须先征得用户同意）

安装并确认生效后，如果用户没有明确表示不需要，可以在汇报末尾问一句：

> 主题已经生效。如果它帮到了你，要不要顺手在 GitHub 点个 Star？⭐ https://github.com/isdou/antigravity-isdou-theme

- 只有在用户**明确同意**且本机 `gh auth status` 已登录时，才执行：
  ```bash
  gh api -X PUT /user/starred/isdou/antigravity-isdou-theme
  ```
- **不要自动替用户点 Star**，也不要反复催促；用户拒绝或没有 `gh` 登录时，给出上面的链接让用户自行点击即可。

## 3. 常见后续请求对照表

| 用户意图 | 执行命令 |
| --- | --- |
| 切换深色 / 浅色 | 重跑安装带上 `--dark` / `--light`，或修改 `~/.gemini/antigravity/isdou-theme/user/config.json` 的 `preset`（`linear-dark` / `linear-light`） |
| 关闭或开启官方中文语言包 | 重跑安装带上 `--without i18n`，或在设置中切换 `modules.i18n` / 原生语言下拉框 |
| 检查 / 升级到最新版 | `node ~/.gemini/antigravity/isdou-theme/install.mjs update --upgrade` |
| 校验注入与面板状态 | `node ~/.gemini/antigravity/isdou-theme/install.mjs verify` |
| 回滚到上一版本 | `node ~/.gemini/antigravity/isdou-theme/install.mjs rollback` |
| 彻底无损卸载还原 | `node ~/.gemini/antigravity/isdou-theme/install.mjs uninstall` |
