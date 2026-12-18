-- 匿名安装来源归因：记录首次安装时传入的 --ref / ?ref= 渠道标识
-- 旧客户端未上报时统一落为 'direct'；后续收到非 direct 来源会覆盖 'direct'。

ALTER TABLE daily_clients ADD COLUMN ref TEXT NOT NULL DEFAULT 'direct';
ALTER TABLE client_registry ADD COLUMN ref TEXT NOT NULL DEFAULT 'direct';

CREATE INDEX IF NOT EXISTS idx_daily_clients_ref ON daily_clients(ref);
CREATE INDEX IF NOT EXISTS idx_client_registry_ref ON client_registry(ref);
