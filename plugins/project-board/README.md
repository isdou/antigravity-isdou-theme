# Project Board

**Local-first Kanban & List MCP server and interactive MCP App for managing multi-repo projects inside Google Antigravity.**

Part of [`antigravity-isdou-theme`](https://github.com/isdou/antigravity-isdou-theme) · [Official Theme Site](https://theme.isdou.dev/) · [MIT License](../../LICENSE)

## Highlights

- **Interactive MCP App (`global` & `aux_pane`)**: Drag and drop local workspaces across lifecycle columns (`Idea / Unspecified`, `In Development`, `Testing / Beta`, `Live`, `Paused`) or switch to a dense table view via `ui://project-board/app.html`.
- **Zero-Config Local Discovery & Live Git Probing**: Automatically discovers Antigravity workspaces, inspects current Git branch, dirty file counts, recent conversation activity, and `README.md` summaries.
- **Product Records**: Track structured **Features**, **Ideas**, and **Next Actions** right alongside each codebase without leaving your coding flow.
- **Optional Two-Way Linny Sync**: Connect an optional Linny local HTTP MCP endpoint when you want cloud portfolio sync while keeping 100% local SQLite/JSON ownership by default.

## MCP Tools

| Tool | Purpose |
| --- | --- |
| `open_project_board` | Open the interactive Kanban / List project board UI with optional status or keyword filtering. |
| `list_projects_board` | Query read-only summaries of local projects, lifecycle columns, Git branches, and open records. |
| `get_project_detail` | Fetch full details for one project including README excerpt, Git status, product metadata, and records. |
| `update_project_status` | Move a project to a target lifecycle column and optionally sync with Linny. |
| `update_project_meta` | Update product name, website URL, App Store / TestFlight URL, notes, GitHub `owner/repo`, or board visibility. |
| `add_project_record` | Add a structured `feature`, `idea`, or `action` record to a project. |
| `toggle_project_record` | Toggle completion state or edit the title/details of an existing project record. |
| `board_sync_linny` | Run an on-demand two-way sync with a configured local Linny MCP endpoint. |

*UI-only helper tools (`delete_project_record`, `board_reorder_column`, `board_manage_columns`, `board_open_folder`, `board_configure_linny`) are scoped to the interactive MCP App view.*

## Requirements

- **Node.js `22.13+`** (uses built-in `node:sqlite` with zero external runtime npm dependencies).

## Standalone MCP Configuration (`stdio`)

```json
{
  "mcpServers": {
    "project-board": {
      "command": "node",
      "args": ["--no-warnings=ExperimentalWarning", "plugins/project-board/src/server.mjs"],
      "env": {
        "PROJECT_BOARD_DATA_DIR": "/path/to/project-board-data"
      }
    }
  }
}
```

## Quick Start

Ask Antigravity in chat:

- `"Open Project Board to organize all my local projects by launch stage"`
- `"List all projects currently in development and their open Next Actions"`

## License

Released under the [MIT License](../../LICENSE).
