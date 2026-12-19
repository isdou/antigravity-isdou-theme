# Asset Library MCP Server

**Zero-dependency local UI asset library MCP server for storing, searching, inspecting (with native MCP image blocks), and copying design images, SVGs, HTML, and code deliverables directly into active projects.**

[简体中文 README](./README.zh.md) · Part of [`antigravity-isdou-theme`](https://github.com/isdou/antigravity-isdou-theme) · [Official Theme Site](https://theme.isdou.dev/) · [MIT License](../../LICENSE)

## Highlights

- **Native Visual Inspection**: `get_asset` returns native MCP `image` content blocks alongside the absolute file path so multimodal agents can inspect design mockups, logos, and screenshots directly.
- **Full-Text Search & Collections**: Filter local visual assets and code deliverables (`svg`, `html`, `markdown`, `code`) by keyword, tag, collection, or project.
- **One-Call Project Export**: `copy_asset_to_path` copies logos, icons, screenshots, or SVG/HTML artifacts straight into any workspace path with automatic parent directory creation.
- **SHA-256 Deduplicated Storage & Safe Trash**: Imported PNG/JPEG/WebP/GIF images are automatically deduplicated; `remove_asset` moves items safely to a local trash folder instead of permanent deletion.
- **MCP Resources**: Exposes `asset://{id}` resources and resource templates for native MCP client references.

## MCP Tools

| Tool | Purpose |
| --- | --- |
| `search_assets` | Search saved images and code deliverables by keyword, tag, collection, project, or kind. |
| `get_asset` | Retrieve an asset by UUID or fuzzy name, returning native MCP `image` blocks for images or full source text for deliverables. |
| `list_collections` | List all collections, popular tags, and asset counts. |
| `save_image_asset` | Import a local PNG/JPEG/WebP/GIF image into the library with SHA-256 deduplication. |
| `save_deliverable_asset` | Save an SVG, HTML, Markdown, or code deliverable into the library. |
| `update_asset` | Update an asset's name, tags, collections, or associated project metadata. |
| `create_collection` | Create a new case-insensitive deduplicated collection. |
| `remove_asset` | Move an asset (or project bookmark) safely to the library trash folder. |
| `copy_asset_to_path` | Copy a stored image or deliverable directly to a target file path in your workspace. |

## Standalone MCP Configuration (`stdio`)

Requires **Node.js 20+** (zero external runtime dependencies):

```json
{
  "mcpServers": {
    "asset-library": {
      "command": "node",
      "args": ["plugins/asset-library/src/server.mjs"],
      "env": {
        "ISDOU_ASSET_LIBRARY_DATA_DIR": "/path/to/asset-library-data"
      }
    }
  }
}
```

## Shared Data Directory Resolution

1. `ISDOU_ASSET_LIBRARY_DATA_DIR` environment variable
2. `assetLibraryDir` in `~/.gemini/antigravity/isdou-theme/user/config.json`
3. `~/.dsh/plugin-data/isdou-asset-library` (if `index.json` already exists)
4. Default: `~/.gemini/antigravity/isdou-theme/user/asset-library`

## License

Released under the [MIT License](../../LICENSE).
