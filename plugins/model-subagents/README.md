# model-subagents

Dual-engine external model Subagent studio MCP plugin bundled with `antigravity-isdou-theme`:

- **Engine 1 (HTTP)**: Connect Magpie (`http://127.0.0.1:3425/v1`), Ollama, or any OpenAI-compatible API endpoint with isolated secrets (`0600`) and strict read-only workspace file packing.
- **Engine 2 (Official CLI)**: Delegate headlessly to locally installed `codex`, `claude`, or `gemini` CLIs in read-only sandbox mode by default.
- **Safety Guardrails**: Blocks `antigravity/*` loopback proxying by default, filters `.env` and credential files, enforces process-group timeouts, and caps output size.
