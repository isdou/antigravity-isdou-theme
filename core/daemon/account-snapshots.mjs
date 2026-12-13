import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MAX_ACCOUNTS = 10;

const cleanEmail = (value) => (typeof value === 'string' ? value.trim() : '');
const cleanTier = (value) => (typeof value === 'string' ? value.trim() : '');
const normPct = (value) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : null;
const normResetSec = (value) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
const normTimestamp = (value, fallback) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : fallback;

function normalizeAccountInput(raw, now) {
  if (!raw || typeof raw !== 'object') return null;
  const email = cleanEmail(raw.email);
  if (!email) return null;
  return {
    email,
    tier: cleanTier(raw.tier),
    pct: normPct(raw.pct),
    resetSec: normResetSec(raw.resetSec),
    updatedAt: normTimestamp(raw.updatedAt, now)
  };
}

/**
 * 持久化账号切号列表的非敏感展示元数据（邮箱、套餐名、上次剩余配额%、重置时间）。
 * Antigravity 每次重启都会更换 127.0.0.1 随机端口导致 renderer localStorage 隔离丢失，
 * 因此改由守护进程按 state/account-snapshots.sqlite 持久保存。
 */
export function applyAccountSnapshotsAction(installDir, request) {
  const { action } = request || {};
  if (!['load', 'upsert', 'remove'].includes(action)) {
    throw new Error('未知的账号快照操作');
  }

  const now = Date.now();
  const stateDir = path.join(installDir, 'state');
  fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  const file = path.join(stateDir, 'account-snapshots.sqlite');
  fs.closeSync(fs.openSync(file, 'a', 0o600));

  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file);
  try {
    db.exec(`PRAGMA busy_timeout=3000;
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS meta (
        id INTEGER PRIMARY KEY CHECK(id = 1),
        revision INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS accounts (
        email TEXT PRIMARY KEY,
        tier TEXT NOT NULL DEFAULT '',
        pct INTEGER,
        reset_sec REAL NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT 0,
        removed_at INTEGER
      );`);
    db.prepare('INSERT OR IGNORE INTO meta(id, revision) VALUES (1, 0)').run();
    const meta = db.prepare('SELECT revision FROM meta WHERE id = 1').get();
    let changes = 0;

    // 首次升级迁移当前窗口可读的 localStorage 旧记录；已显式移除（removed_at IS NOT NULL）的账号不会被旧缓存复活
    if (Array.isArray(request.legacy) && request.legacy.length > 0) {
      const insertLegacy = db.prepare(
        `INSERT OR IGNORE INTO accounts(email, tier, pct, reset_sec, updated_at, removed_at)
         VALUES (?, ?, ?, ?, ?, NULL)`
      );
      for (const raw of request.legacy) {
        const item = normalizeAccountInput(raw, now);
        if (!item) continue;
        changes += insertLegacy.run(item.email, item.tier, item.pct, item.resetSec, item.updatedAt).changes;
      }
    }

    if (action === 'upsert') {
      const item = normalizeAccountInput(request.account, now);
      if (!item) throw new Error('缺少账号邮箱');
      const existing = db
        .prepare('SELECT tier, pct, reset_sec AS resetSec, updated_at AS updatedAt, removed_at AS removedAt FROM accounts WHERE email = ?')
        .get(item.email);
      const nextTier = item.tier || (existing && existing.removedAt == null ? existing.tier : '');
      const nextPct = item.pct !== null ? item.pct : (existing && existing.removedAt == null ? existing.pct : null);
      const nextResetSec = item.resetSec > 0 ? item.resetSec : (existing && existing.removedAt == null ? existing.resetSec : 0);
      const changedRow =
        !existing ||
        existing.removedAt !== null ||
        existing.tier !== nextTier ||
        existing.pct !== nextPct ||
        existing.resetSec !== nextResetSec;

      if (changedRow) {
        changes += db
          .prepare(
            `INSERT INTO accounts(email, tier, pct, reset_sec, updated_at, removed_at)
             VALUES (?, ?, ?, ?, ?, NULL)
             ON CONFLICT(email) DO UPDATE SET
               tier = excluded.tier,
               pct = excluded.pct,
               reset_sec = excluded.reset_sec,
               updated_at = excluded.updated_at,
               removed_at = NULL`
          )
          .run(item.email, nextTier, nextPct, nextResetSec, now).changes;
      }
    } else if (action === 'remove') {
      const target = cleanEmail(request.email);
      if (!target) throw new Error('缺少账号邮箱');
      changes += db
        .prepare(
          `INSERT INTO accounts(email, tier, pct, reset_sec, updated_at, removed_at)
           VALUES (?, '', NULL, 0, ?, ?)
           ON CONFLICT(email) DO UPDATE SET
             removed_at = excluded.removed_at
           WHERE accounts.removed_at IS NULL`
        )
        .run(target, now, now).changes;
    }

    // 超出上限时裁剪最久未活跃的记录（仅裁剪活跃记录，保留显式移除标记避免旧缓存复活）
    const activeRows = db
      .prepare('SELECT email FROM accounts WHERE removed_at IS NULL ORDER BY updated_at DESC, email ASC')
      .all();
    if (activeRows.length > MAX_ACCOUNTS) {
      const del = db.prepare('DELETE FROM accounts WHERE email = ?');
      for (const row of activeRows.slice(MAX_ACCOUNTS)) {
        changes += del.run(row.email).changes;
      }
    }

    if (changes) {
      db.prepare('UPDATE meta SET revision = revision + 1 WHERE id = 1').run();
    }

    const items = db
      .prepare(
        `SELECT email, tier, pct, reset_sec AS resetSec, updated_at AS updatedAt
         FROM accounts
         WHERE removed_at IS NULL
         ORDER BY updated_at DESC, email ASC
         LIMIT ?`
      )
      .all(MAX_ACCOUNTS);

    db.exec('COMMIT');
    return {
      changed: changes > 0,
      snapshot: { ok: true, revision: meta.revision + (changes ? 1 : 0), items }
    };
  } finally {
    db.close();
  }
}
