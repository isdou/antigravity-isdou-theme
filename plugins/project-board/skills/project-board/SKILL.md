---
name: project-board
description: Manage all local Antigravity projects in an interactive Kanban & List workbench with drag-and-drop status lanes, Linny-style product details & records (Features / Ideas / Next Actions), and optional two-way Linny MCP sync.
---

# Project Board

Use the `project-board_project-board` MCP server whenever the user asks to view, organize, triage, update status, or record ideas/features/next actions across their Antigravity projects, or sync project status with Linny.

## Tool Selection

1. **Interactive Workbench (`open_project_board`)**: Call when the user wants to visually browse all projects, drag cards across status columns (`想法中 / 开发中 / 测试中 / 已上线 / 已暂停`), inspect Git/README readiness, or edit details in the full-page / side-pane / inline UI.
2. **Read-Only Inventory (`list_projects_board`, `get_project_detail`)**: Call when answering conversational questions like "哪些项目还在开发中？" or "最近哪些项目有未完成的下一步行动？" without forcing a UI launch.
3. **Mutations (`update_project_status`, `update_project_meta`, `add_project_record`, `toggle_project_record`)**: Call when the user explicitly asks to change a project's launch status, update product metadata (product name, website/App Store URL, notes), or capture a `feature`, `idea`, or `action` record.
4. **Linny Sync (`board_sync_linny`)**: Call when the user asks to pull or push project launch status, product details, and records with their local Linny app.

## Safety Rules

- Destructive or high-frequency UI operations (`delete_project_record`, `board_reorder_column`, `board_manage_columns`, `board_open_folder`, `board_configure_linny`) are restricted to `_meta.ui.visibility: ["app"]` so they are only triggered directly by the user inside the board UI.
- Never print or expose raw Linny MCP tokens.
