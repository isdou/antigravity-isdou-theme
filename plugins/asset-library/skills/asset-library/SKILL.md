---
name: asset-library
description: 在对话中直接检索、查看、调用和保存 UI 资产库（Asset Library）里的图片（参考图、截图、Logo、组件图）与代码产物（SVG、HTML、Markdown、代码片段）。当用户提到“资产库”、“调用某张图”、“按我存的设计图做”、“把这张图存进资产库”或引用 `@asset-library` 时使用。
---

# UI 资产库（Asset Library）调用指南

本插件与 Antigravity 主题侧栏的 UI 资产库共享同一本地存储目录，允许你在对话中直接检索并“看到”用户收藏的图片资产与代码产物。

## 常用工作流

1. **按名称/关键词直接调用图片（最常见）**
   - 当用户说“用资产库里的 XX 图”或“参考我存的首页设计图”时：
     - 如果已知大致名称，可直接调用 `get_asset`（传入 `name` 参数，支持精确与模糊匹配），该工具会直接返回图片内容（`image` content block，你可以直接视觉查看）以及原图绝对路径 `filePath`。
     - 如果不确定名称或有多个候选，先调用 `search_assets`（可按 `search`、`tag`、`collectionId`、`projectId`、`kind` 过滤）定位目标 `id`，再调用 `get_asset`。
2. **把资产库图片落地到当前代码项目**
   - 需要把资产库里的 Logo、背景图、图标放进项目源码时，调用 `copy_asset_to_path`，指定 `id`（或 `name`）和目标路径 `destPath`，一步复制到项目中并继续在代码里引用。
3. **浏览与管理分组/标签**
   - 调用 `list_collections` 快速查看用户现有的分组、常用标签和资产总数；
   - 需要新建分组时调用 `create_collection`；需要软删除资产到回收站时调用 `remove_asset`。
4. **把新图片或代码产物收入资产库**
   - 刚生成或找到的图片文件，可用 `save_image_asset`（传 `filePath`、`name`、`tags`、`projectName`）入库；
   - 产出的 SVG / HTML / Markdown / 代码组件，可用 `save_deliverable_asset` 入库。

## 注意事项

- 调用 `get_asset` 读取图片时，默认 `includeImage: true` 会返回 MCP `image` 块与原图绝对路径 `filePath`；如果当前宿主环境把 MCP 图片块 offload 到了本地临时文件（如提示 `Resource offloaded to file:///...`），请继续对该临时文件或 `filePath` 调用 `read_file` 以真正查看画面细节。
- 回复中若引用到落地文件或原图路径，请使用可点击的 `file://` 链接。
