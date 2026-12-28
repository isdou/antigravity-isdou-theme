<p align="center">
  <img src="docs/images/logo.png" width="88" alt="antigravity-isdou-theme logo" />
</p>

<h1 align="center">antigravity-isdou-theme</h1>

<p align="center">
  <strong>Open-Source Power-User &amp; Multi-Model Workflow Suite for Google Antigravity</strong><br />
  External Model Orchestrator · <code>@Subagent</code> Routing · Dual-Window Quota HUD · Inline Background Approvals · Arc/Dia Glass UI<br />
  Zero binary patches · Local CDP hot-reload · Respects your OS language · 1-command revert
</p>

<p align="center">
  <a href="README.md"><strong>English</strong></a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="https://theme.isdou.dev/"><strong>Website &amp; Guides</strong></a> ·
  <a href="https://github.com/isdou/antigravity-isdou-theme"><strong>⭐ Star on GitHub</strong></a> ·
  <a href="https://github.com/isdou/antigravity-isdou-theme/releases/latest">Latest Release v1.2.8</a>
</p>

<p align="center">
  ⭐ If this suite improves your daily Antigravity workflow, please <a href="https://github.com/isdou/antigravity-isdou-theme"><strong>Star</strong></a> the repo on GitHub
</p>

---

## 🤖 Install in One Message (Just Ask Your Agent)

Paste this prompt into **Antigravity** (or Claude Code, Codex, Cursor, or any AI Agent) to run SHA-256 verification and live CDP hot-injection automatically:

```text
Install antigravity-isdou-theme for me: https://github.com/isdou/antigravity-isdou-theme
After verifying it works, remind me to star the repo if I like it ⭐
```

Customize or manage it anytime in plain language:
- `"Switch the theme to dark mode"` · `"Open External Model Orchestrator settings"`
- `"Update antigravity-isdou-theme to the latest release"` · `"Cleanly uninstall the theme"`

<details>
<summary>🤖 Execution Protocol for AI Agents (for agents only)</summary>

1. **Run the official non-interactive installer (auto-detects/installs Node `22.13+`, verifies SHA-256, enables `--auto-update`)**:
   - **macOS / Linux / WSL**: `curl -fsSL https://theme.isdou.dev/install.sh | bash -s -- --ref agent` (append `--dark` for dark preset)
   - **Windows (PowerShell)**: `$env:ISDOU_THEME_ARGS="--ref agent"; irm https://theme.isdou.dev/install.ps1 | iex`
   - **Inside a cloned repo**: `node install.mjs install --auto-update --ref agent`
2. **Verify status**: run `node ~/.gemini/antigravity/isdou-theme/install.mjs doctor` (Windows: `%USERPROFILE%\.gemini\antigravity\isdou-theme\install.mjs`). If `cdpStatus === "ready"` and `liveWindow.reachable === true`, it is already live-injected. If running *inside* Antigravity and `cdpStatus === "missing_opt_in_flag"`, **never** run `relaunch --force`; ask the user to restart Antigravity once. Full spec in [`SKILL.md`](SKILL.md).
3. **Post-install Star reminder**: when reporting success, if the user has not declined, you may add “If this helps, feel free to star the project ⭐ https://github.com/isdou/antigravity-isdou-theme”. Only run `gh api -X PUT /user/starred/isdou/antigravity-isdou-theme` when the user explicitly agrees and `gh auth status` is logged in; **never star automatically**.

</details>

---

## ✨ Before vs After

**Explore by workflow:** [Tab prompt suggestions](https://theme.isdou.dev/features/prompt-suggestions/) · [API Key ⇄ subscription switch](https://theme.isdou.dev/features/api-key-switcher/) · [External model orchestrator](https://theme.isdou.dev/features/model-subagents/) · [Quota, accounts & resume](https://theme.isdou.dev/features/quota-hud/) · [Conversation Fork](https://theme.isdou.dev/features/conversation-fork/) · [SkillDex & context audits](https://theme.isdou.dev/features/skilldex/) · [UI Asset Library & @@](https://theme.isdou.dev/features/ui-asset-library/) · [All guides](https://theme.isdou.dev/guides/)

![Before and After Comparison](docs/images/00-before-after-en.png)

---

## 🚀 Core Features

### 1. External Model Orchestrator & `@Subagent` Studio (`⌥⇧S`)

- **Native-Style External Orchestrator**: Embedded right beneath Antigravity's native `Orchestrator` row in the model selector. Pair your active primary chat model with faster or specialized external models (Executor & optional Reviewer) from **Magpie / Ollama / OpenAI-compatible gateways** or local official **Codex / Claude / Gemini CLIs** — click to toggle on/off (`✓`) with a live status pill next to the composer model selector.
- **Direct `@Subagent` Mentions in Chat**: Type `@` in the composer (or click the robot icon) to pick or create an external subagent inline, press `Tab` to insert `@name`, and delegate scoped analysis, second opinions, or parallel reviews directly inside your active conversation.
- **Transparent External Token Ledger**: Every external subagent call reports normalized input/output tokens, cache hits, throughput (`tok/s`), and cumulative usage — clearly separated from your Antigravity primary quota.
- **Built-In Safety Guardrails**: Automatically blocks `antigravity/*` loopback proxies, isolates API keys in `0600` local storage, keeps HTTP gateways strictly read-only, and runs local CLIs in read-only sandboxes by default.

### 2. Multi-Session Triage, Inline Approvals & Conversation Fork

- **In-Place Background Approval Bar & Quick Return (`⌥⇧←`)**: Docks a compact approval bar right above the composer whenever a background session waits on a command or tool confirmation — inspect the exact command and approve/deny in place (auto-downgrading to "Open ↗" with 1-click return when readable details are missing).
- **Chronological Activity Feed & Notification Bell (`⌥⇧R` / `Alt+Shift+R`)**: Flip the sidebar from deep project folders into a **global chronological conversation stream** with `[All | Alerts]` filtering and live unread/approval badges.
- **Conversation Fork & Lineage Bar**: Branch from any historical AI response (in-place or in a fresh Git worktree), navigate 3-generation lineage trees at the top of chat, and compare branches side-by-side.
- **Project Kanban Board (`⌥⇧B`), Custom Icons & Drag-to-Open**: Manage local projects in a Kanban/list board, `Alt+Click` project badges for crisp `96×96` custom icons, hide inactive folders persistently, or drop any folder onto the window to open it.

### 3. Dual-Window Quota HUD, Account Switcher & Auto-Resume

- **5h + Weekly Dual Quota HUD**: Track remaining **5-hour and weekly pool quotas** directly in the composer bar alongside live `tok/s`, context usage, and cache hit rate while keeping Antigravity's native model selector intact.
- **Claude Code-Style `Tab` Prompt Suggestions**: Turn-pinned ghost next-prompt predictions inside the native composer — press `Tab` or `→` to fill follow-up instructions into your draft with zero focus/IME/virtualized-scroll blink ([feature guide](https://theme.isdou.dev/features/prompt-suggestions/)).
- **1-Click Subscription Quota ⇄ Gemini API Key Switcher**: Stash your Google AI Studio key once in a `0600` local vault and toggle between Google Account subscription quota and Gemini API Key billing in ~1 second from `Settings → Models` or the sidebar account popover — no key deletion, no app quit ([feature guide](https://theme.isdou.dev/features/api-key-switcher/)).
- **Safe Native Account Switcher**: Preview cached quota snapshots per account before switching.
- **Quota Auto-Resume, Region & Exit Health Check (`⌥⇧G`) & OAuth Rescue**: Unified composer rescue bar for quota-reset auto-resume (preserving drafts), region/network diagnostics (1-second Antigravity reachability & Google region check plus concurrent non-disruptive Clash/mihomo node scanning), and OAuth callback recovery.

### 4. Built-In Zero-Token Local Workbenches

- **Project UI Asset Library & Review Loop (`⌥⇧A` · type `@@`)**: Hover to bookmark generated images, HTML/SVG prototypes, or code snippets; type `@@` in the composer to attach references instantly, or import [ui-audit-board](https://github.com/isdou/ui-audit-board) review reports.
- **SkillDex Catalog & Token Auditor (`⌘⇧K`)**: Ranks local skills by actual usage frequency for 1-click insertion and audits `always_on` rules plus duplicate skill copies consuming tokens every turn.
- **Worktree Cleaner (`⌥⇧W`)**: Inspects Git worktrees across Antigravity, Claude Code, Codex, and Cursor — preview diffs, back up `.env` files, slim `node_modules` / build caches, and safely remove stale checkouts.
- **Article Studio (Left-Chat · Right-Canvas MCP App Plugin)**: Auto-mounted writing workbench inheriting your active conversation's model and codebase, with multi-passage highlight annotations, surgical `patch_article` micro-diffs, `v1/v2` versioning, and bilingual export.

### 5. Arc / Dia Glass UI, Pixel Companion & Modular Hot-Reload

- **Daylight Cloud & Obsidian Mist Presets (`⌥⇧M`)**: Embedded inside Antigravity `Settings → isdou Theme`, with 24 live-toggleable modules, custom accent sync, Windows titlebar polish, and compact-screen layouts.
- **Xiaodou Pixel Companion & Codex Pet Compatibility**: Docks the animated pixel-art Xiaodou on your composer perch with dynamic overlays (high-effort glasses, fast-model spark, error extinguisher, celebration fireworks, 90m tea break, late-night moon, seasonal hats), 12 alternate skins, and `~/.codex/pets` (`pet.json`) support.
- **Respects Your System Language (Optional 31-Language Unlocker)**: Automatically follows your OS/Antigravity language out of the box, while keeping Antigravity's built-in 31-language picker unlocked in **Settings → Appearance → Language**.
- **SHA-256 In-App Hot Updater & `user/extensions/`**: With **Auto-check updates** enabled (default on), the daemon hot-applies appearance updates and automatically downloads, verifies, and installs program updates in the background — restarting only the theme daemon, no manual click needed. You can still trigger a manual check from the sidebar footer, or drop `style.css` / `runtime.js` / `daemon.mjs` into `user/extensions/<id>/` for zero-build personal extensions.

---

## 🖼️ Visual Gallery

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/05-settings-workbench.png" alt="Native Settings Integration" />
      <p align="center"><strong>Native Settings Workbench (<code>⌥⇧M</code> / <code>Alt+Shift+M</code>)</strong></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/02-workspace-dark.png" alt="Obsidian Dark Workspace & Auto-Resume" />
      <p align="center"><strong>Obsidian Dark Mode &amp; Quota Auto-Resume</strong></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/promo/07-quota-accounts-resume.png" alt="Dual 5h/Weekly Quota & OAuth Switcher" />
      <p align="center"><strong>5h + Weekly Dual Quota HUD &amp; Account Switcher</strong></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/promo/09-asset-library.png" alt="Project UI Asset Library & @@ Mentions" />
      <p align="center"><strong>Project UI Asset Library &amp; Review Loop (<code>⌥⇧A</code> · <code>@@</code>)</strong></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/promo/04-skilldex-gallery.png" alt="SkillDex Catalog" />
      <p align="center"><strong>SkillDex Skill Catalog (<code>⌘⇧K</code>)</strong></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/promo/05-skilldex-audit.png" alt="Always-On Rules & Token Auditor" />
      <p align="center"><strong>Always-On Rules &amp; Duplicate Token Auditor</strong></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/promo/06-worktree-cleaner.png" alt="Worktree Cleaner" />
      <p align="center"><strong>Worktree Cleaner (<code>⌥⇧W</code>)</strong></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/promo/03-conversation-fork.png" alt="Conversation Fork & Lineage Tree" />
      <p align="center"><strong>Conversation Fork &amp; Split-Pane Lineage</strong></p>
    </td>
  </tr>
</table>

---

## ⌨️ Keyboard Shortcuts

| Shortcut (macOS / Windows) | Action |
| --- | --- |
| `⌥⇧S` / `Alt+Shift+S` | Open **External Model Orchestrator & `@Subagent` Studio** |
| `⌥⇧←` / `Alt+Shift+←` | Return to previous session after handling a background approval |
| `⌥⇧G` / `Alt+Shift+G` | Open **AI Region & Exit Health Check** |
| `⌥⇧R` / `Alt+Shift+R` | Toggle sidebar between chronological activity feed and project tree |
| `⌥⇧B` / `Alt+Shift+B` | Open **Project Kanban Board** |
| `⌥⇧A` / `Alt+Shift+A` (or type `@@`) | Open **Project UI Asset Library** / insert visual references |
| `⌘⇧K` / `Ctrl+Shift+K` | Open **SkillDex Catalog & Token Auditor** |
| `⌥⇧W` / `Alt+Shift+W` | Open **Worktree Cleaner** |
| `⌥⇧M` / `Alt+Shift+M` | Open **isdou Theme Module Manager** (also in `⌘,` Settings) |

---

## 🔐 Privacy & Anonymous Install Stats

Update checks go through the `updates.isdou.dev` edge proxy and report only the current version, OS, CPU architecture, primary system language code (e.g. zh/en/ja/ko), and a random local install ID. The server stores salted hashes and aggregate counts to estimate active installs and version/platform/language distribution. It **never collects** accounts, emails, conversation content, file paths, or plaintext IPs.

You can turn off "Anonymous install stats" under **Settings → isdou theme → Updates, guards & extensions**, or set `"anonymousStats": false` in `user/config.json`. With it off, update checks go straight to the GitHub API and send no heartbeat.

Pass `--ref <source>` during install (for example `--ref awesome`, `--ref readme`, `--ref npm`, `--ref brew`, `--ref agent`) to tag the channel. Only that channel name is stored and sent with the anonymous heartbeat for the install-source breakdown; no personal data is included.

[Full privacy, attribution, and measurement boundaries](https://theme.isdou.dev/privacy/) · [Permanent release notes](https://theme.isdou.dev/changelog/)

---

## 🛠️ Manual Terminal Install & Uninstall

```bash
# macOS / Linux / WSL (add --dark for Obsidian Dark mode)
curl -fsSL https://theme.isdou.dev/install.sh | bash -s -- --ref readme
```

```powershell
# Windows PowerShell
$env:ISDOU_THEME_ARGS="--ref readme"; irm https://theme.isdou.dev/install.ps1 | iex
```

```bash
# Clean 1-command revert anytime (preserves personal settings & project data)
node ~/.gemini/antigravity/isdou-theme/install.mjs uninstall
```

<details>
<summary>Homebrew, npx &amp; Developer Commands</summary>

```bash
# Homebrew (macOS / Linux) or npx (Node.js >= 22.13.0)
brew install isdou/tap/antigravity-isdou-theme && antigravity-isdou-theme install --auto-update --ref brew
npx -y antigravity-isdou-theme install --auto-update --ref npm

# Diagnostics, upgrade & rollback
node ~/.gemini/antigravity/isdou-theme/install.mjs doctor
node ~/.gemini/antigravity/isdou-theme/install.mjs update --upgrade
node ~/.gemini/antigravity/isdou-theme/install.mjs rollback

# Local development
git clone https://github.com/isdou/antigravity-isdou-theme.git
cd antigravity-isdou-theme
node install.mjs build-manifest && npm run check && node --test tests/*.test.mjs
node install.mjs install
```

</details>
