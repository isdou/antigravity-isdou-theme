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
  <a href="https://github.com/isdou/antigravity-isdou-theme/releases/latest">Latest Release v0.6.4</a>
</p>

---

## 🤖 Recommended: Just Ask Your AI Agent to Install It

Most users don't want to mess with `npm` or terminal flags. Simply paste the prompt below into **Antigravity** (or Claude Code, Codex, Cursor, or any terminal-capable AI Agent) — the repository ships a built-in [`SKILL.md`](SKILL.md) so your Agent handles everything automatically:

```text
Install this Google Antigravity theme for me (keep native English UI): https://github.com/isdou/antigravity-isdou-theme
```

> Feel free to ask in plain language too — e.g. *"use dark mode"*, *"enable Chinese localization"*, *"diagnose why it didn't load"*, *"update to latest"*, or *"cleanly uninstall it"*.

<details>
<summary>🤖 Execution Protocol for AI Agents (follow these exact steps when installing for a user)</summary>

1. **Prefer the official non-interactive installer (auto-installs/detects Node `22.13+`, verifies SHA-256, enables `--auto-update`; do not force users through manual npm setup)**:
   - **macOS / Linux**:
     ```bash
     curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash -s -- --without i18n
     ```
     (Add `--dark` for dark preset, omit `--without i18n` for Chinese UI, or add `--no-auto-update` to disable update checks.)
   - **Windows (PowerShell)**:
     ```powershell
     $env:ISDOU_THEME_ARGS="--without i18n"; irm https://isdou.github.io/antigravity-isdou-theme/install.ps1 | iex
     ```
   - **Inside an already-cloned repo**: run `node install.mjs install --without i18n --auto-update`.
2. **Verify installation & CDP status**:
   ```bash
   node ~/.gemini/antigravity/isdou-theme/install.mjs doctor
   ```
   (Windows: `node "$env:USERPROFILE\.gemini\antigravity\isdou-theme\install.mjs" doctor`)
   - If `cdpStatus === "ready"` and `liveWindow.reachable === true`: live-injected already, no restart needed.
   - If `cdpStatus === "missing_opt_in_flag"`: launch flags have already been written to `argv.json` and shortcuts. **Safety rule**: if you are an Agent running *inside* Antigravity, **never** run `relaunch --force` (it kills your own host process mid-turn); finish replying and ask the user to restart Antigravity once. Only external terminal Agents should run `relaunch`.
3. **Follow-up subcommands**: `verify`, `update --upgrade`, `rollback`, `uninstall`. Full spec in [`SKILL.md`](SKILL.md).

</details>

> **Safety guarantee**: The theme uses local CDP and a local daemon, with silent style hot-updates enabled by default (pass `--no-auto-update` to disable). Tab prompt suggestions are off by default, including after upgrading from older versions. Enabling this individual setting sends up to the last 600 characters of the user message and 1,400 characters of the assistant reply to the Antigravity model and may consume account quota.

---

## ⌨️ Manual Terminal Install (Alternative)

If you prefer running commands directly in your terminal:

**macOS / Linux (`curl` — auto-detects or installs Node `22.13+` via Homebrew, verifies SHA-256):**

```bash
curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash -s -- --without i18n
```

**Windows (PowerShell — auto-checks Node `22.13+`, verifies SHA-256):**

```powershell
$env:ISDOU_THEME_ARGS="--without i18n"; irm https://isdou.github.io/antigravity-isdou-theme/install.ps1 | iex
```

<details>
<summary>Homebrew, npx & handy flags (Dark preset / Chinese localization / Relaunch / Clean Uninstall)</summary>

```bash
# Homebrew (macOS / Linux — automatically manages node@22)
brew install isdou/tap/antigravity-isdou-theme && antigravity-isdou-theme install --without i18n --auto-update

# npx (only if Node.js >= 22.13.0 is already installed)
npx -y antigravity-isdou-theme install --without i18n --auto-update

# Enable dark preset or Chinese UI localization anytime
curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash -s -- --dark --without i18n
curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash

# If Antigravity wasn't started with the CDP debugging port yet, run once:
node ~/.gemini/antigravity/isdou-theme/install.mjs relaunch

# Full non-destructive uninstall (keeps your personal settings)
node ~/.gemini/antigravity/isdou-theme/install.mjs uninstall
```

Uninstall uses installation receipts to restore launch arguments and Linux desktop entries. Existing settings from an older installation without a receipt and subsequent user edits are preserved.

</details>

---

## ✨ Before vs After

![Before and After Comparison](docs/images/00-before-after-en.png)

---

## 🎯 Visual Feature Gallery

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/05-settings-workbench.png" alt="Native Settings Integration" />
      <p align="center"><strong>Native Settings Workbench (<code>⌥⇧M</code> / <code>Alt+Shift+M</code>)</strong><br />Embedded inside Antigravity Settings: Daylight / Obsidian presets, host accent sync, and 18 live-toggleable modules.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/02-workspace-dark.png" alt="Obsidian Dark Workspace & Auto-Resume" />
      <p align="center"><strong>Obsidian Dark Mode & Quota Auto-Resume</strong><br />Crisp card sidebar with monograms, git branches, live status pills, and seamless auto-resume after quota recovery.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/promo/07-quota-accounts-resume.png" alt="Dual 5h/Weekly Quota & OAuth Switcher" />
      <p align="center"><strong>5h + Weekly Dual Quota HUD & OAuth Account Switcher</strong><br />Inspect remaining pool quotas and cache telemetry right in the composer; check account balances before switching.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/promo/09-asset-library.png" alt="Project UI Asset Library & @@ Mentions" />
      <p align="center"><strong>Project UI Asset Library (<code>⌥⇧A</code> · <code>@@</code>)</strong><br />Hover to archive images, HTML/SVG prototypes, or code blocks; type <code>@@</code> to attach references in chat.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/promo/04-skilldex-gallery.png" alt="SkillDex Catalog" />
      <p align="center"><strong>SkillDex Skill Catalog (<code>⌘⇧K</code>)</strong><br />Ranked by real local usage frequency across tools — insert skill triggers directly into the composer in one click.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/promo/05-skilldex-audit.png" alt="Always-On Rules & Token Auditor" />
      <p align="center"><strong>Always-On Rules & Duplicate Token Auditor</strong><br />Spot bloated always-on rules and duplicate skill files eating context tokens; safely archive without deleting originals.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/promo/06-worktree-cleaner.png" alt="Worktree Cleaner" />
      <p align="center"><strong>Worktree Cleaner (<code>⌥⇧W</code> · Zero MCP Overhead)</strong><br />Cross-tool worktree scanner with live diffs, <code>.env</code> secret backup to main, cache slimming & safe trash removal.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/promo/03-conversation-fork.png" alt="Conversation Fork & Lineage Tree" />
      <p align="center"><strong>Conversation Fork & Split-Pane Lineage</strong><br />Branch from any historical AI turn without breaking original context, preserving drafts and git worktree mapping.</p>
    </td>
  </tr>
</table>

<details>
<summary>More UI Previews (Light Full View / Custom Icons & Hide / Live Update & Extensions)</summary>

<br />

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/01-workspace-light.png" alt="Daylight Light Workspace" />
      <p align="center"><strong>Daylight Light Workspace</strong></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/promo/02-sidebar-icons-hide.png" alt="Custom Project Icons & Folder Hide" />
      <p align="center"><strong>Custom Project Icons, Folder Hiding & Drag-to-Open</strong></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/promo/08-updater-extensions.png" alt="In-App Updater & User Extensions" />
      <p align="center"><strong>SHA-256 Verified In-App Updater & <code>user/extensions/</code></strong></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/promo/10-native-settings-logo.png" alt="Native Settings Integration Poster" />
      <p align="center"><strong>Modular Control Center</strong></p>
    </td>
  </tr>
</table>

</details>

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

Use the project menu to hide a sidebar folder. It stays hidden across restarts of the same client profile. The hidden count opens the list for individual or bulk restore. Preferences are kept in `state/hidden-projects.sqlite` under the theme installation, with existing entries imported from the current window on upgrade.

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

### Reviewing a UI in the asset library

In the source project conversation, open **UI Asset Library → 审阅** and import the JSON bundle or offline HTML from [UI Audit Board](https://github.com/isdou/ui-audit-board). A conversation link named `<boardId>.ui-audit.json` exposes an Open review card. Decisions and screenshots stay local to the project. Fill selected changes and constraints into the original conversation as an unsent draft. Attach a capture from the running implementation to accept an issue or request another change.
