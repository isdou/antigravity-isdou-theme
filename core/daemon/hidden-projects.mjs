import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export function hiddenProjectsProfile(endpoint) {
  // The profile directory is stable across restarts. The port stored inside this file is not.
  let directory = path.dirname(path.resolve(endpoint.portFile));
  if (process.platform === 'win32') directory = directory.toLowerCase();
  return JSON.stringify([endpoint.channel, directory]);
}

const validId = id => typeof id === 'string' && id.trim().length > 0;

export function applyHiddenProjectsAction(installDir, profile, request) {
  const { action, id, name } = request;
  if (!['load', 'hide', 'restore', 'restoreAll'].includes(action)) throw new Error('未知的隐藏项目操作');
  if ((action === 'hide' || action === 'restore') && !validId(id)) throw new Error('缺少项目 ID');

  const stateDir = path.join(installDir, 'state');
  fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  const file = path.join(stateDir, 'hidden-projects.sqlite');
  fs.closeSync(fs.openSync(file, 'a', 0o600));
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file);
  try {
    db.exec(`PRAGMA busy_timeout=3000;
      BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS profiles (
        profile TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 0, legacy_closed INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS projects (
        profile TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, hidden_at INTEGER,
        PRIMARY KEY(profile, id)
      );`);
    db.prepare('INSERT OR IGNORE INTO profiles(profile) VALUES (?)').run(profile);
    const state = db.prepare('SELECT revision, legacy_closed FROM profiles WHERE profile=?').get(profile);
    let changes = 0;
    if (!state.legacy_closed && Array.isArray(request.legacy)) {
      const insert = db.prepare('INSERT OR IGNORE INTO projects(profile,id,name,hidden_at) VALUES(?,?,?,?)');
      for (const item of request.legacy) {
        if (!validId(item?.id)) continue;
        const label = typeof item.name === 'string' ? item.name : item.id;
        const time = Number.isSafeInteger(item.hiddenAt) && item.hiddenAt > 0 ? item.hiddenAt : Date.now();
        changes += insert.run(profile, item.id, label, time).changes;
      }
    }
    if (action === 'hide') {
      changes += db.prepare(`INSERT INTO projects(profile,id,name,hidden_at) VALUES(?,?,?,?)
        ON CONFLICT(profile,id) DO UPDATE SET name=excluded.name, hidden_at=excluded.hidden_at
        WHERE projects.hidden_at IS NULL`).run(profile, id, typeof name === 'string' ? name : id, Date.now()).changes;
    } else if (action === 'restore') {
      // Retain the restored ID so a stale legacy window cannot hide it again on migration.
      changes += db.prepare(`INSERT INTO projects(profile,id,name,hidden_at) VALUES(?,?,'',NULL)
        ON CONFLICT(profile,id) DO UPDATE SET name='', hidden_at=NULL
        WHERE projects.hidden_at IS NOT NULL`).run(profile, id).changes;
    } else if (action === 'restoreAll') {
      changes += db.prepare('DELETE FROM projects WHERE profile=?').run(profile).changes;
      changes += db.prepare('UPDATE profiles SET legacy_closed=1 WHERE profile=? AND legacy_closed=0').run(profile).changes;
    }
    if (changes) db.prepare('UPDATE profiles SET revision=revision+1 WHERE profile=?').run(profile);
    const items = db.prepare(`SELECT id,name,hidden_at AS hiddenAt FROM projects
      WHERE profile=? AND hidden_at IS NOT NULL ORDER BY hidden_at DESC,id`).all(profile);
    db.exec('COMMIT');
    return { changed: changes > 0, snapshot: { ok: true, revision: state.revision + (changes ? 1 : 0), items } };
  } finally {
    db.close(); // Also rolls back a failed transaction.
  }
}
