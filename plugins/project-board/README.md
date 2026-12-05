# Project Board

**Local-first Kanban & List workbench for managing multi-repo projects inside Google Antigravity.**

## Highlights

- **Interactive MCP App (`global` & `aux_pane`)**: Drag and drop local workspaces across lifecycle columns (`Idea / Unspecified`, `In Development`, `Testing / Beta`, `Live`, `Paused`) or switch to a dense table view.
- **Zero-Config Local Discovery & Live Git Probing**: Automatically discovers Antigravity workspaces, inspects current Git branch, dirty file counts, recent conversation activity, and `README.md` summaries.
- **Product Records**: Track structured **Features**, **Ideas**, and **Next Actions** right alongside each codebase without leaving your coding flow.
- **Optional Two-Way Linny Sync**: Connect an optional Linny MCP endpoint when you want cloud portfolio sync while keeping 100% local SQLite/JSON ownership by default.

## Requirements

- **Node.js `22.13+`** (uses built-in `node:sqlite` with zero external runtime npm dependencies).

## Quick Start

Ask Antigravity in chat:

- `"Open Project Board to organize all my local projects by launch stage"`
- `"List all projects currently in development and their open Next Actions"`
