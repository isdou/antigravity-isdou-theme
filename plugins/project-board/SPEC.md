# Project Board MCP App & Theme Integration — 技术契约 (SPEC v1)

## 1. 目标与形态

打造一套**本地优先、与 Linny 双向打通**的项目看板系统，同时满足三种使用方式且共享**同一份单一数据源**：

1. **Antigravity MCP App 插件**（`plugins/project-board/`，安装/软链到 `~/.gemini/config/plugins/project-board/`）：
   - `global` 入口：Antigravity 左侧栏全屏看板
   - `aux_pane` 入口：右侧副面板看板
   - `inline` 卡片：对话内交互式看板摘要
   - AI 工具：模型可通过标准 MCP tools 查询项目、改状态、记想法/功能/下一步行动
2. **Antigravity 主题内置可选入口**（`antigravity-isdou-theme`）：
   - 左侧边栏 **「UI 资产库」** 正下方新增独立导航行 **「项目看板」**（模块开关 `projectBoard`）
   - 复用同一后端数据引擎与看板 UI，并支持将主题的侧栏自定义项目图标同步给看板展示
3. **Linny 数据打通**（`/Users/suxiaohan/Desktop/Linny`）：
   - 扩展 `LinnyMCPServer.swift`，为本地 HTTP MCP (`http://127.0.0.1:37654/mcp?token=...`) 增加仓库工作区读写工具
   - 看板端通过 `linnyMcpUrl` 可选连接 Linny，按 `owner/repo` 匹配项目，双向同步上线状态、产品补充信息与三类记录

---

## 2. 统一数据存储路径与 Schema

### 2.1 存储路径
- 默认数据目录：`process.env.PROJECT_BOARD_DATA_DIR || ~/.gemini/antigravity-project-board`
- 主状态文件：`<dataDir>/board.json`（必须原子写入：写 `.tmp` 后 `rename`）
- 配置文件：`<dataDir>/settings.json`（保存 `linnyMcpUrl` 等敏感配置，绝不回传 token 原文给模型）
- 图标缓存：`<dataDir>/project-icons.json`（可选，由主题侧同步 `{ [projectId]: { dataUrl, opaque } }`）

### 2.2 泳道状态定义（对齐 `LinnyRepositoryLaunchStatus`）
默认 5 列（有序数组）：
```json
[
  { "id": "unspecified",   "title": "想法中", "color": "#64748b", "linnyStatus": "unspecified" },
  { "id": "inDevelopment", "title": "开发中", "color": "#2563eb", "linnyStatus": "inDevelopment" },
  { "id": "beta",          "title": "测试中", "color": "#d97706", "linnyStatus": "beta" },
  { "id": "live",          "title": "已上线", "color": "#059669", "linnyStatus": "live" },
  { "id": "paused",        "title": "已暂停", "color": "#6b7280", "linnyStatus": "paused" }
]
```

### 2.3 `board.json` Schema
```json
{
  "version": 1,
  "columns": [
    { "id": "unspecified", "title": "想法中", "color": "#64748b", "linnyStatus": "unspecified" }
  ],
  "projects": {
    "<projectId>": {
      "projectId": "<projectId>",
      "status": "inDevelopment",
      "order": 0,
      "repoFullName": "isdou/antigravity-isdou-theme",
      "hiddenOnBoard": false,
      "supplementalInfo": {
        "productName": "",
        "websiteUrl": "",
        "appUrl": "",
        "notes": ""
      },
      "records": [
        {
          "id": "uuid",
          "kind": "feature | idea | action",
          "title": "字符串",
          "detail": "字符串",
          "isCompleted": false,
          "createdAt": "ISO8601",
          "updatedAt": "ISO8601"
        }
      ],
      "history": [
        {
          "id": "uuid",
          "fromStatus": "unspecified",
          "toStatus": "inDevelopment",
          "at": "ISO8601",
          "source": "ui | mcp | linny"
        }
      ],
      "updatedAt": "ISO8601"
    }
  },
  "linnySync": {
    "lastSyncedAt": null,
    "lastError": null
  }
}
```

### 2.4 聚合后的项目视图对象 (`BoardProjectView`)
后端返回给 UI 和工具的统一项目结构：
```json
{
  "id": "project-uuid",
  "name": "Antigravity Theme",
  "displayName": "对外产品名或项目原名",
  "folderPath": "/Users/.../antigravity-isdou-theme",
  "repoFullName": "isdou/antigravity-isdou-theme",
  "status": "inDevelopment",
  "order": 0,
  "archived": false,
  "hiddenOnBoard": false,
  "iconDataUrl": null,
  "conversationCount": 18,
  "activeConversationCount": 1,
  "latestConversationId": "uuid",
  "latestConversationTitle": "最近对话标题",
  "lastActiveAt": "ISO8601",
  "git": {
    "branch": "main",
    "dirtyCount": 2,
    "lastCommitSubject": "feat: ...",
    "lastCommitAt": "ISO8601",
    "remoteUrl": "https://github.com/..."
  },
  "readmeSummary": "从 README.md 提取的首段简介（最多 220 字）",
  "readiness": {
    "hasReadme": true,
    "hasManifest": true,
    "hasTests": true,
    "hasWorkflow": true
  },
  "supplementalInfo": {
    "productName": "",
    "websiteUrl": "",
    "appUrl": "",
    "notes": ""
  },
  "records": [],
  "openRecordCount": 0,
  "history": [],
  "linnyLinked": false
}
```

---

## 3. Antigravity 本地项目发现规则（只读）

1. 扫描 `~/.gemini/config/projects/*.json`（忽略 `outside-of-project.json`、`default-cli-project.json`）。
   - 解析 `id`、`name`、`archived`、`updatedAt`、`projectResources.resources[].gitFolder.folderUri`（`file://` 转本地路径）。
2. 只读读取 `~/.gemini/antigravity-insiders/conversation_summaries.db`（若不存在则回退 `~/.gemini/antigravity/conversation_summaries.db`）：
   - 使用 Node 22 内置 `node:sqlite` 的 `DatabaseSync(dbPath, { readOnly: true, timeout: 300 })`。
   - 按 `project_id` 聚合 `COUNT(*)`、`SUM(CASE WHEN not_fully_idle != 0 THEN 1 ELSE 0 END)`、`MAX(last_modified_time)`，并取最新一条记录的 `conversation_id`、`title`、`workspace_uris`。
   - 若某 `project_id` 只出现在 SQLite 但没有 JSON（或 JSON 缺少 `folderPath`），从 `workspace_uris` 补全路径和名称。
3. 本地 Git & README 探测（带 30 秒内存缓存，单项目超时 800ms，不阻塞启动）：
   - 读取 `.git/HEAD` 或 `git status --porcelain=v1 -b` / `git log -1` / `git remote get-url origin`。
   - 解析 `owner/repo` 作为 `repoFullName`。
   - 读取项目根目录 `README.md` / `readme.md` 首个非标题、非徽章正文段落。

---

## 4. MCP Server 工具与资源契约

### 4.1 UI Resource
- URI: `ui://project-board/app.html`
- MIME: `text/html;profile=mcp-app`
- `_meta`: `{ "ui": { "prefersBorder": false } }`

### 4.2 MCP Tools

| Tool Name | Visibility | 说明 |
| --- | --- | --- |
| `open_project_board` | `model`, `app` | 打开项目看板 UI；`_meta` 声明 `ui.resourceUri = "ui://project-board/app.html"` 和 `com.google.antigravity/ui.entrypoints = [{type:"global",title:"项目看板"}, {type:"aux_pane",title:"项目看板"}]`。所有入参均可选（entrypoint 启动时传 `{}`）。返回 `content` 文本摘要 + `structuredContent` 完整看板快照。 |
| `list_projects_board` | `model`, `app` | 按状态/关键词/是否包含隐藏项筛选并返回项目列表（纯数据，模型问答首选）。 |
| `get_project_detail` | `model`, `app` | 返回单个项目的完整详情（含 README 正文节选、Git 状态、产品补充信息、全部记录、时间线）。 |
| `update_project_status` | `model`, `app` | 切换项目状态（支持指定目标泳道 `status` 和列内 `order`），写盘并尝试同步到 Linny。 |
| `update_project_meta` | `model`, `app` | 更新项目对外产品名、官网、App 链接、备注、自定义 `repoFullName`、`hiddenOnBoard`。 |
| `add_project_record` | `model`, `app` | 给项目新增一条 `feature` / `idea` / `action` 记录。 |
| `toggle_project_record` | `model`, `app` | 切换记录的完成状态或更新标题/详情。 |
| `delete_project_record` | `app` | 删除一条记录（仅 UI 调用，防止模型误删）。 |
| `board_reorder_column` | `app` | 拖拽落位时一次性更新 `projectId`、`targetStatus` 与目标列 `orderedIds`。 |
| `board_manage_columns` | `app` | 新增/重命名/排序自定义泳道列。 |
| `board_open_folder` | `app` | 在 Finder / 系统文件管理器中打开项目目录。 |
| `board_configure_linny` | `app` | 保存/清除 `linnyMcpUrl` 并测试连通性（不回传 token）。 |
| `board_sync_linny` | `model`, `app` | 手动触发与 Linny 本地 MCP 的双向同步，返回匹配数与更新摘要。 |

---

## 5. Linny Swift 侧 MCP 扩展契约

在 `/Users/suxiaohan/Desktop/Linny/Linny/LinnyMCPServer.swift` 新增以下 5 个工具（保留现有 6 个工具零破坏）：

1. `linny_list_repository_workspaces`：返回所有 GitHub 仓库及其 `supplemental_info`（`product_name`, `launch_status`, `website_url`, `app_url`, `notes`）和 `records` 列表。
2. `linny_upsert_repository_supplemental_info`：入参 `repository` (`owner/repo`) + 可选 `product_name`, `launch_status`, `website_url`, `app_url`, `notes`，调用 `store.saveRepositorySupplementalInfo(...)` 持久化。
3. `linny_add_repository_record`：入参 `repository`, `kind` (`feature|idea|action`), `title`, 可选 `detail`，调用 `store.addRepositoryRecord(...)`。
4. `linny_toggle_repository_record`：入参 `repository`, `record_id`，切换完成状态并持久化。
5. `linny_list_features`：返回 `store.features` 摘要列表（`id`, `key`, `title`, `status`, `repository_full_name`, `updated_at`）。

---

## 6. 主题侧可选集成契约 (`antigravity-isdou-theme`)

- 新增模块键 `projectBoard` 到 `core/shared.mjs` (`BUILTIN_MODULES_CATALOG`) 与 `core/runtime/54-module-manager.js`。
- `core/daemon/project-board.mjs` 直接复用 `plugins/project-board/src/engine.mjs`，通过 `cdp-bridge.mjs` 暴露 `window.__agProjectBoardRequest` / `window.__ag_on_project_board_response`。
- `core/runtime/56-project-board.js` + `core/styles/49-project-board.css`：
  - 在左侧边栏 `#isdou-assetlib-sidebar-row`（UI 资产库）**正下方**注入 `#isdou-projectboard-sidebar-row`（「项目看板」+ 项目计数 + 快捷键 `⌥⇧B`）。
  - 定期将 `localStorage['isdou.projectIconsV1']` 同步给 daemon 写入 `project-icons.json`。
  - 点击打开全屏模态工作台，直接加载/渲染同一份单文件看板前端（通过 `postMessage` 适配 MCP App 协议桥接到 `__agProjectBoardRequest`，零双份 UI 维护成本！），并支持从卡片上**直接跳转回 Antigravity 对应项目对话**或**打开该项目的 UI 资产库**！
