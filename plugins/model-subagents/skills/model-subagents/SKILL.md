---
name: model-subagents
description: Delegate scoped analysis, code reviews, second opinions, or parallel cross-model critiques to user-configured external model subagents (Magpie / OpenAI-compatible HTTP gateways or local official CLIs like Codex, Claude Code, and Gemini CLI). Use whenever the user mentions a configured subagent with @Name / @id (e.g., "@逻辑kimi ...") or asks to consult external models / run multi-model cross-checks.
---

# 外部模型 Subagent 工坊（`model-subagents`）

当用户在对话中直接用 **`@助手名` / `@agentId`** 点名外部模型子 Agent（例如 `@逻辑kimi 帮我检查这个状态机有没有漏洞`），或要求把任务委派给自己在「Subagent 工坊（`⌥⇧S`）」里配置的外部模型 / 本机官方 CLI 时，按以下流程执行：

1. **先识别 `@点名` 与盘点可用角色**：
   - 只要消息中出现 `@<名称>` 且疑似指向用户配置的外部模型子 Agent，先调用 `list_model_subagents` 核对已就绪的角色列表（同时匹配 `id` 与 `name`）。
   - **把 `@助手名` 之后紧跟的那段话直接理解为对该子 Agent 下达的任务**；若同一条消息里点名了多个 `@助手A ... @助手B ...`，分别提取各自对应的那段指令。
2. **精准派发任务**：
   - 单角色委派：调用 `run_model_subagent({ agent, task, cwd, files })`（`agent` 可传角色 `id` 或显示名）。
   - 多角色并行委派：调用 `run_model_subagents_parallel({ tasks, cwd })`，把对应指令并发派发给 2–4 个不同模型角色，再汇总异同与最终结论。
3. **上下文传递规范**：
   - 对于 HTTP 引擎角色，把与该问题直接相关的相对文件路径传入 `files`（系统会自动校验工作区边界并过滤 `.env`/密钥文件）。
   - 对于 CLI 引擎角色，务必传入当前工作区根目录 `cwd`，CLI 会直接在只读沙箱内自主阅读仓库文件。
4. **结果呈现、Token 透明标注与核验**：清楚标出是哪位外部模型子 Agent 的回复，并在回复中一并展示该子 Agent 本次消耗的模型名、耗时与 Token 明细（如 `子Agent消耗 1.2k tok · 输入 320 / 输出 880 · 不计入主Agent额度`），结合当前工作区真实源码核验后再呈现给用户，不盲从也不编造。
