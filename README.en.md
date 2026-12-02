<p align="center">
  <img src="docs/images/logo.png" width="92" alt="antigravity-isdou-theme logo" />
</p>

<h1 align="center">antigravity-isdou-theme</h1>

<p align="center">
  <strong>Minimalist UI Overhaul, Dual-Window Quota HUD & Workflow Suite for Google Antigravity</strong><br />
  Zero binary patches · Local CDP hot-reload · Zero telemetry · 1-command revert
</p>

<p align="center">
  <a href="README.md">简体中文</a> ·
  <a href="README.en.md"><strong>English</strong></a> ·
  <a href="https://isdou.github.io/antigravity-isdou-theme/"><strong>Interactive Showcase</strong></a> ·
  <a href="https://github.com/isdou/antigravity-isdou-theme/releases/latest">Latest Release v0.5.6</a>
</p>

---

## ⚡ 10-Second One-Line Install

> Just install and try it right away. Includes silent style hot-updates by default (pass `--no-auto-update` to disable, or `--without i18n` to keep native English labels).  
> **Safety guarantee**: Injects only CSS & frontend scripts via local Chrome DevTools Protocol (CDP). **Never touches signed Antigravity binaries**, sends zero telemetry, and cleans up completely with `uninstall`.

**macOS / Linux (`curl` — auto-detects or installs Node `22.13+` via Homebrew, verifies SHA-256):**

```bash
curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash -s -- --without i18n
```

**Windows (PowerShell — auto-checks Node `22.13+`, verifies SHA-256):**

```powershell
$env:ISDOU_THEME_ARGS="--without i18n"; irm https://isdou.github.io/antigravity-isdou-theme/install.ps1 | iex
```

**Homebrew (macOS / Linux — automatically manages `node@22`):**

```bash
brew install isdou/tap/antigravity-isdou-theme && antigravity-isdou-theme install --without i18n --auto-update
```

**npx (if Node.js `>= 22.13.0` is already installed):**

```bash
npx -y antigravity-isdou-theme install --without i18n --auto-update
```

<details>
<summary>Handy flags (Dark preset / Chinese localization / Relaunch / Clean Uninstall)</summary>

```bash
# Enable dark preset or Chinese UI localization anytime
curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash -s -- --dark --without i18n
curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash

# If Antigravity wasn't started with the CDP debugging port yet, run once:
node ~/.gemini/antigravity/isdou-theme/install.mjs relaunch

# Full non-destructive uninstall (keeps your personal settings)
node ~/.gemini/antigravity/isdou-theme/install.mjs uninstall
```

</details>

---

## ✨ Before vs After

![Before and After Comparison](docs/images/00-before-after-en.png)

---

## 🎯 Key Features

- **Native Settings Workbench (`⌥⇧M` / `Alt+Shift+M`)**  
  ![Native Settings Integration](docs/images/05-settings-workbench.png)  
  Embedded directly in Antigravity System Settings (`⌘,` -> `isdou Theme`). Switch between Daylight / Obsidian presets, sync with your host accent color, and toggle any of the **18 modular features** live without touching JSON.
- **Dual-Window Quota HUD & Inline Effort Switcher**  
  Track both your **5-hour rolling pool** and **weekly pool** percentages at a glance inside the composer footer alongside live `tok/s`, context usage, prompt cache hit rate, inline reasoning effort buttons (`Low / Med / High / Max`), and automatic resume prompts after quota recovery.
- **Project UI Asset Library (`⌥⇧A` · `@@`)**  
  Hover any generated image, HTML/SVG mockup, or code block to save it into a project-scoped library; type `@@` in the composer to search and attach visual assets instantly.
- **SkillDex Catalog & Token Auditor (`⌘⇧K`)**  
  Browse active skills ranked by real local usage frequency, insert prompts in one click, and audit always-on rules for duplicate files or wasted context tokens — archive unused skills non-destructively.
- **Worktree Cleaner (`⌥⇧W` / `Alt+Shift+W`)**  
  Zero MCP token overhead. Scan stale Git worktrees across tools, inspect diffs, back up untracked `.env` / secrets to main, slim `node_modules`/`DerivedData`/build caches, and safely trash unused worktrees.
- **Conversation Fork & Sidebar Customization**  
  Branch from any historical AI turn with top lineage navigation, upload custom project app icons (`Alt+Click`), temporarily hide clutter folders locally, and drag folders from Finder straight into Antigravity.

---

<details>
<summary>🛠️ CLI Commands, Source Build & Directory Layout</summary>

### Maintenance Commands

```bash
# Diagnostics & verification
node ~/.gemini/antigravity/isdou-theme/install.mjs doctor
node ~/.gemini/antigravity/isdou-theme/install.mjs verify

# Check & apply updates / rollback / uninstall
node ~/.gemini/antigravity/isdou-theme/install.mjs update --check
node ~/.gemini/antigravity/isdou-theme/install.mjs update --upgrade
node ~/.gemini/antigravity/isdou-theme/install.mjs rollback
node ~/.gemini/antigravity/isdou-theme/install.mjs uninstall
```

### Build From Source

```bash
git clone https://github.com/isdou/antigravity-isdou-theme.git
cd antigravity-isdou-theme
node install.mjs build-manifest
npm run check && node --test tests/*.test.mjs
node install.mjs install
```

### Maintainer One-Line Release Sync

```bash
npm run release -- --dry-run patch   # Preview version bump & run full verification
npm run release -- patch             # Bump -> test -> GitHub Release -> Homebrew Tap -> npm -> local sync
```

### Repository Structure

- `core/styles/` — Layered design tokens, card sidebar, inset-compatible topbar, chat bubbles, composer quota HUD, Settings pane, SkillDex, Worktree Cleaner, Asset Library & Fork styles
- `core/runtime/` — Browser runtime enhancements & shared DOM helpers
- `core/daemon/` — Background Node.js CDP injector, SQLite metrics & fork lineage engine, Asset Library, SkillDex, Worktree Cleaner & SHA-256 verified auto-updater
- `core/installer/` — Cross-platform Node/Antigravity detector, LaunchAgent/scheduled task setup & packager
- `user/extensions/` — Drop-in extension plugins with live CSS/JS/Daemon hot-reload

</details>
