# `updates.isdou.dev` — 边缘更新分发与匿名活跃统计 Worker

用于给 `antigravity-isdou-theme` 提供：
1. **GitHub Release 边缘缓存代理**（免除 GitHub 60 次/小时匿名 API 限流，加速国内访问）
2. **Release 资产流式下载加速**（仅放行白名单 `theme-update.json` 与 `antigravity-isdou-theme-v*.zip`）
3. **零隐私匿名活跃与下载统计**（DAU / WAU / MAU、版本分布、系统平台分布、安装包下载数）
4. **一键安装脚本分发**（`curl -fsSL https://updates.isdou.dev/antigravity-theme/install.sh | bash`）

---

## 接口清单

| 路径 | 用途 |
| :--- | :--- |
| `GET /health` | 健康检查 |
| `GET /antigravity-theme/latest.json` | 获取最新正式版本元数据（支持 `?v=0.3.0&os=darwin&arch=arm64&ch=auto&cid=<匿名UUID>`） |
| `GET /antigravity-theme/releases/:tag/:asset` | 流式拉取白名单 Release 资产并计数 |
| `GET /antigravity-theme/install.sh` | macOS / Linux 一键安装脚本 |
| `GET /stats` | 管理员统计 JSON（需 `Authorization: Bearer <STATS_TOKEN>` 或 `?token=<STATS_TOKEN>`） |
| `GET /stats?format=html&token=<STATS_TOKEN>` | 浏览器直接打开的暗黑极简统计看板 |

---

## 首次部署步骤（4 步搞定）

在 `workers/updates/` 目录下执行（无需预先全局安装 Wrangler，`npx wrangler` 即可）：

```bash
cd workers/updates

# 1. 登录 Cloudflare（若未登录）
npx wrangler login

# 2. 创建 D1 数据库，把返回的 database_id 填入 wrangler.jsonc
npx wrangler d1 create antigravity-theme-stats

# 3. 执行远程建表迁移
npx wrangler d1 migrations apply antigravity-theme-stats --remote

# 4. 写入生产密钥（绝不写进 git）
npx wrangler secret put STATS_TOKEN   # 查看 /stats 用的管理员口令，建议 openssl rand -hex 24
npx wrangler secret put HASH_SALT     # 匿名哈希盐，建议 openssl rand -hex 24
npx wrangler secret put GITHUB_TOKEN  # 可选：GitHub 公开只读 PAT，防 Worker 回源 60/h 限流

# 5. 部署并自动绑定 custom_domain: updates.isdou.dev
npx wrangler deploy
```

> `wrangler.jsonc` 已配置 `"custom_domain": true`，只要 `isdou.dev` 托管在当前 Cloudflare 账号下，`wrangler deploy` 会自动创建 DNS 记录与 SSL 证书，无需手动配 CNAME。

---

## 本地测试

```bash
node --test workers/updates/test/worker.test.mjs
```

## 隐私边界说明

- **绝不采集**：邮箱、用户名、项目路径、对话内容、明文 IP。
- **匿名去重**：优先对客户端本地随机生成的无特征 UUID（`cid`）做服务端加盐单向 `SHA-256`；未传 `cid` 时仅使用当日加盐 IP 哈希（无法跨天关联个人）。
