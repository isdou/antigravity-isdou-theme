-- antigravity-theme-updates 匿名安装与活跃统计表（零明文 IP / 零个人身份信息）

-- 1. 每日去重活跃表：同一匿名客户端每天只占一行，支持高效计算 DAU / WAU / MAU 与留存
CREATE TABLE IF NOT EXISTS daily_clients (
  day TEXT NOT NULL,                 -- UTC 日期 YYYY-MM-DD
  client_hash TEXT NOT NULL,         -- 单向 SHA-256 截断哈希（来自随机 cid 或当日加盐 IP）
  id_source TEXT NOT NULL DEFAULT 'cid', -- 'cid'（客户端匿名 UUID）或 'daily_ip'（当日不可跨天哈希）
  version TEXT NOT NULL DEFAULT 'unknown',
  os TEXT NOT NULL DEFAULT 'unknown',
  arch TEXT NOT NULL DEFAULT 'unknown',
  channel TEXT NOT NULL DEFAULT 'auto',
  hits INTEGER NOT NULL DEFAULT 1,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (day, client_hash)
);

CREATE INDEX IF NOT EXISTS idx_daily_clients_day ON daily_clients(day);
CREATE INDEX IF NOT EXISTS idx_daily_clients_day_version ON daily_clients(day, version);
CREATE INDEX IF NOT EXISTS idx_daily_clients_day_os ON daily_clients(day, os);

-- 2. 累计匿名设备表：仅针对带持久随机 cid 的客户端累计总安装数、首见日、最近活跃日与最新版本
CREATE TABLE IF NOT EXISTS client_registry (
  client_hash TEXT PRIMARY KEY,
  first_day TEXT NOT NULL,
  last_day TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT 'unknown',
  os TEXT NOT NULL DEFAULT 'unknown',
  arch TEXT NOT NULL DEFAULT 'unknown',
  channel TEXT NOT NULL DEFAULT 'auto',
  total_hits INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_client_registry_first_day ON client_registry(first_day);
CREATE INDEX IF NOT EXISTS idx_client_registry_last_day ON client_registry(last_day);

-- 3. 资产下载与安装脚本触发聚合表（按天 × 事件 × 版本 × 文件名聚合）
CREATE TABLE IF NOT EXISTS download_events (
  day TEXT NOT NULL,
  event_type TEXT NOT NULL,          -- 'zip_download' | 'update_asset' | 'install_script'
  tag TEXT NOT NULL DEFAULT '',
  asset_name TEXT NOT NULL DEFAULT '',
  count INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (day, event_type, tag, asset_name)
);

CREATE INDEX IF NOT EXISTS idx_download_events_day ON download_events(day);
