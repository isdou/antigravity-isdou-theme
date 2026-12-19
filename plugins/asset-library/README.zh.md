# UI 资产库（Asset Library）Antigravity 插件

[English README](./README.md) · [antigravity-isdou-theme](../../README.md)

将 `antigravity-isdou-theme` 内置的 UI 资产库以原生 Antigravity 插件（MCP Server + Skill）形式开放给对话里的 Agent，解决无法在对话中直接调用本地收藏图片与视觉产物的问题。

## 核心能力

- **直接看图**：调用 `get_asset`（支持按 `id` 或模糊 `name` 匹配）时，自动返回 MCP 原生 `image` 块与原图绝对路径，Agent 无需额外读文件即可直接看到图片细节。
- **全文检索与分组浏览**：`search_assets`、`list_collections` 支持按关键词、标签、分组、项目名与类型过滤。
- **一键落地到项目**：`copy_asset_to_path` 直接把资产库里的 Logo/设计图/SVG 复制到当前代码仓库的指定路径。
- **对话产物回流**：`save_image_asset`、`save_deliverable_asset`、`update_asset` 支持把新图或代码片段直接收入资产库。
- **MCP Resources**：自动暴露 `asset://{id}` 资源列表与模板，支持客户端原生资源引用。

## 数据目录共享

与主题侧栏 UI 资产库 100% 共享同一目录，解析顺序完全一致：
1. 环境变量 `ISDOU_ASSET_LIBRARY_DATA_DIR`
2. `~/.gemini/antigravity/isdou-theme/user/config.json` 中的 `assetLibraryDir`
3. `~/.dsh/plugin-data/isdou-asset-library`（若已存在 `index.json`）
4. 默认 `~/.gemini/antigravity/isdou-theme/user/asset-library`
