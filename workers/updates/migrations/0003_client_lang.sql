-- 匿名语言分布：客户端仅上报系统语言主代码（zh/en/ja/ko...），不含国家、地区或 IP。
-- 旧客户端未上报时统一记为 'unknown'。

ALTER TABLE daily_clients ADD COLUMN lang TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE client_registry ADD COLUMN lang TEXT NOT NULL DEFAULT 'unknown';

CREATE INDEX IF NOT EXISTS idx_daily_clients_lang ON daily_clients(lang);
CREATE INDEX IF NOT EXISTS idx_client_registry_lang ON client_registry(lang);
