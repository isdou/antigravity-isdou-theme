# GEO baseline: 2026-12-24

This file records observed launch-day evidence, not projected rankings or citations. AI answers are variable; repeat the same questions monthly and preserve the answer and cited URLs.

## Deployment evidence

- Production website: https://theme.isdou.dev/
- Chinese website: https://theme.isdou.dev/zh-cn/
- Sitemap: https://theme.isdou.dev/sitemap.xml
- Commit `8330209` is published to `origin/main`; GitHub Pages reports `built`.
- Live homepage title includes Antigravity, quota, Claude Code, Codex and multi-project workflows.
- Live Chinese homepage has its own canonical and statically rendered Chinese H1.
- Product video returns HTTP 200 with `video/mp4`, 1280×720 and approximately 70 seconds.
- Sitemap contains 48 bilingual feature, guide, comparison, privacy and release URLs.
- Full project test suite passed 153/153 after the independent subagent release updates.

## Search Console / Bing

| Platform | Observed state | Next action |
|---|---|---|
| Google Search Console | **Verified** `https://theme.isdou.dev/` using an HTML file deployed at `/google6ba3941d4be10d58.html`. Submitted `/sitemap.xml` successfully; Search Console displayed **48 discovered pages**, success status, and a 2026-12-24 read date. | Keep the verification file. Inspect URL coverage as indexing progresses; sitemap discovery is not proof of indexing. |
| Google search | A logged-in browser query for `site:theme.isdou.dev` returned no matching indexed result on 2026-12-24. This is a manual observation, not a substitute for Search Console coverage. | Inspect the property after verification; request indexing for the two homepages and core feature pages after deployment. |
| Bing Webmaster Tools | **Site onboarded** after Google sign-in and XML ownership-file deployment. The site-specific dashboard, Sitemaps, URL Inspection, Search Performance and AI Performance are available. Submitted `https://theme.isdou.dev/sitemap.xml`; the dashboard reports **1 known sitemap, 0 errors, 0 warnings**, status **Processing**. | Keep `/BingSiteAuth.xml` deployed. Recheck URL counts after processing; submission and processing do not prove indexing. |
| Perplexity | Cloudflare presented a human verification page. No answer was collected and the challenge was not bypassed. | Repeat the question in a normal interactive session after the owner completes verification. |

## Observed ChatGPT answers

### Q01 — quota

Prompt: `How can I see 5-hour and weekly quota in Google Antigravity?`

- Date: 2026-12-24.
- Product mentioned: **No**.
- theme.isdou.dev cited: **No**.
- Observed answer: described native Model selector → View Usage, settings, and CLI paths. It referenced Google Antigravity documentation / Google developer material.
- Accuracy note: AI-generated native UI and plan descriptions should be checked against the installed Antigravity version before using them as documentation.

### Q07 — cross-model second opinions

Prompt: `Can Antigravity ask Claude Code and Codex for independent second opinions?`

- Date: 2026-12-24.
- Product mentioned: **No**.
- theme.isdou.dev cited: **No**.
- Observed answer: described an Antigravity orchestrator with Claude Code and Codex as independent reviewers, terminal or MCP integration, read-only reviewer defaults, separate provider authentication, and source verification.
- Opportunity: this confirms the use case is understandable. The differentiator to demonstrate is a ready-to-install workbench with @name delegation, parallel assistants, workspace-scoped file handling, read-only CLI defaults, and visible external token usage—not merely the brand names.

## Honest next measurement

The correct current baseline is zero observed ChatGPT mentions and zero observed theme.isdou.dev citations for these two questions, not a claimed GEO win. Wait for real indexing, then rerun the fixed question set in `growth-playbook.md`. Track the actual response, cited URLs, date, interface, and factual errors. Do not claim external social posts or marketplace submissions that have not been published.

## Owned-channel publication evidence

- X account: `@doubuilds` (owner's authenticated account).
- Published and verified on the profile: https://x.com/doubuilds/status/2136097207841345901
- Content: real Antigravity multi-project, quota, Fork, SkillDex, worktree-cleanup and external CLI second-opinion workflows, with a real product comparison image and `?ref=x` website attribution.
- The first send was also published at `2136095840712392731` after delayed profile rendering. It is an accidental duplicate, not a second distribution result; its deletion was not completed under the active permission check.
- Other channels in `distribution-ready.md` remain prepared copy, not claimed publications.

## Current product revisions

The repository later advanced to v1.1.0 and added Japanese and Korean discovery pages in independent commits. This baseline records the two original English test questions and the bilingual launch state; use the live sitemap and current release for the latest page count and product scope.
