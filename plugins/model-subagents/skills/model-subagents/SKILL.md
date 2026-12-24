---
name: model-subagents
description: Delegate scoped analysis, code reviews, second opinions, or parallel cross-model critiques to user-configured external model subagents (Magpie / OpenAI-compatible HTTP gateways or local official CLIs like Codex, Claude Code, and Gemini CLI). Use when the user asks to consult Codex/Claude/Magpie/external models as a subagent or run multi-model cross-checks.
---

# 外部模型 Subagent 工坊（`model-subagents`）

当用户要求把任务委派给自己在「Subagent 工坊（`⌥⇧S`）」里配置的外部模型或本机官方 CLI（如 Codex、Claude Code、Magpie 接入的外部模型）时，按以下流程执行：

1. **先盘点可用角色**：调用 `list_model_subagents` 查看已启用且就绪的角色 ID、绑定模型及权限模式（`read-only` / `workspace-write`）。若用户尚未配置角色，提醒用户按 `⌥⇧S` 在「Subagent 工坊」一键添加预设模板。
2. **精准派发任务**：
   - 单角色委派：调用 `run_model_subagent({ agent, task, cwd, files })`。
   - 多模型背靠背交叉评审：调用 `run_model_subagents_parallel({ tasks, cwd })`，并发派发给 2–4 个不同模型角色，再由你汇总异同并给出最终判断。
3. **上下文传递规范**：
   - 对于 HTTP 引擎角色，务必把与任务直接相关的相对文件路径传入 `files`（系统会自动校验工作区边界并过滤 `.env`/密钥文件）。
   - 对于 CLI 引擎角色，务必传入当前工作区根目录 `cwd`，CLI 会直接在只读沙箱内自主阅读仓库文件。
4. **结果核验**：将外部 Subagent 的输出视为独立二审意见，结合当前工作区真实源码核验后再向用户汇报，不盲从也不编造。
