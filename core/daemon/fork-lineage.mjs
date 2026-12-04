/**
 * core/daemon/fork-lineage.mjs — Local SQLite Conversation Fork Lineage Reader
 *
 * 从 Antigravity 本地 conversations/*.db（parent_references 表）与 conversation_summaries.db
 * 按需读取对话分叉血缘，使用 mtime+size 缓存避免重复全量扫描。
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseProto } from './protobuf.mjs';
import { prepareReadableSqlitePath } from '../installer/wsl.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REF_TYPE_FORK = 2;
const REF_TYPE_THOUGHT_REWRITE = 4;
const TRAJ_TYPE_SIDE_QUESTION = 22;
const MAX_CACHE_ENTRIES = 600;
const RECENT_SCAN_LIMIT = 80;
const RECENT_WINDOW_MS = 14 * 24 * 3600 * 1000;

function decodeSignedVarint32(val) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return -1;
  // 64-bit two's complement -1 decoded as JS float by parseProto -> treat huge ints as -1
  if (val > 0x7fffffff) return -1;
  return val | 0;
}

/**
 * 解析 parent_references.data（Protobuf wire 格式）
 * Field 1: parent conversationId (string)
 * Field 2: stepIndex (varint, -1 表示最新)
 * Field 3: trajectoryType (varint)
 * Field 5: referenceType (varint, 2=FORK, 4=THOUGHT_REWRITE)
 * Field 6: self conversationId (string)
 */
export function parseParentReferenceBlob(buf) {
  if (!buf || typeof buf.length !== 'number' || buf.length === 0) return null;
  try {
    const fields = parseProto(Buffer.from(buf));
    const rawParent = fields.get(1);
    const parentId = Buffer.isBuffer(rawParent) ? rawParent.toString('utf8').trim() : '';
    if (!UUID_RE.test(parentId)) return null;
    const stepIndex = fields.has(2) ? decodeSignedVarint32(fields.get(2)) : -1;
    const trajectoryType = Number(fields.get(3) || 0);
    const referenceType = Number(fields.get(5) || 0);
    const rawTarget = fields.get(6);
    const targetId = Buffer.isBuffer(rawTarget) ? rawTarget.toString('utf8').trim() : '';
    return {
      parentId,
      stepIndex,
      trajectoryType,
      referenceType,
      targetId
    };
  } catch {
    return null;
  }
}

export function createForkLineageEngine({ getDatabaseSync }) {
  // dbPath -> { sig, edge }
  const dbEdgeCache = new Map();
  // summaryDbPath -> { sig, byCid, trajToCid }
  let summariesIndexCache = null;

  function setCache(key, val) {
    if (dbEdgeCache.has(key)) dbEdgeCache.delete(key);
    dbEdgeCache.set(key, val);
    if (dbEdgeCache.size > MAX_CACHE_ENTRIES) {
      const oldest = dbEdgeCache.keys().next().value;
      if (oldest) dbEdgeCache.delete(oldest);
    }
  }

  function readDirectForkParentFromDb(DatabaseSync, conversationsDir, cid) {
    if (!DatabaseSync || !conversationsDir || !UUID_RE.test(String(cid || ''))) return null;
    const dbPath = path.join(conversationsDir, `${cid}.db`);
    let st;
    try {
      st = fs.statSync(dbPath, { throwIfNoEntry: false });
      if (!st || !st.isFile()) return null;
    } catch {
      return null;
    }
    const wst = fs.statSync(`${dbPath}-wal`, { throwIfNoEntry: false });
    const sig = `${st.mtimeMs}:${st.size}|${wst ? `${wst.mtimeMs}:${wst.size}` : '0:0'}`;
    const cached = dbEdgeCache.get(dbPath);
    if (cached && cached.sig === sig) {
      return cached.edge;
    }

    let db = null;
    let edge = null;
    try {
      const openPath = prepareReadableSqlitePath(dbPath);
      db = new DatabaseSync(openPath, { readOnly: true, timeout: 150 });
      const hasTable = db
        .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='parent_references' LIMIT 1")
        .get();
      if (hasTable) {
        const rows = db.prepare('SELECT idx, data FROM parent_references ORDER BY idx ASC').all();
        for (let i = rows.length - 1; i >= 0; i--) {
          const parsed = parseParentReferenceBlob(rows[i]?.data);
          if (!parsed) continue;
          if (
            (parsed.referenceType === REF_TYPE_FORK || parsed.referenceType === REF_TYPE_THOUGHT_REWRITE) &&
            parsed.trajectoryType !== TRAJ_TYPE_SIDE_QUESTION &&
            parsed.parentId !== cid
          ) {
            edge = {
              childId: cid,
              rawParentId: parsed.parentId,
              parentId: parsed.parentId,
              stepIndex: parsed.stepIndex,
              referenceType: parsed.referenceType,
              mtimeMs: st.mtimeMs
            };
            break;
          }
        }
      }
    } catch {
      edge = null;
    } finally {
      if (db) {
        try {
          db.close();
        } catch {}
      }
    }

    setCache(dbPath, { sig, edge });
    return edge;
  }

  function readSummariesIndex(DatabaseSync, conversationsDir) {
    const empty = { byCid: new Map(), trajToCid: new Map() };
    if (!DatabaseSync || !conversationsDir) return empty;
    const summaryDbPath = path.join(path.dirname(conversationsDir), 'conversation_summaries.db');
    let st;
    try {
      st = fs.statSync(summaryDbPath, { throwIfNoEntry: false });
      if (!st || !st.isFile()) return empty;
    } catch {
      return empty;
    }
    const wst = fs.statSync(`${summaryDbPath}-wal`, { throwIfNoEntry: false });
    const sig = `${summaryDbPath}|${st.mtimeMs}:${st.size}|${wst ? `${wst.mtimeMs}:${wst.size}` : '0:0'}`;
    if (summariesIndexCache && summariesIndexCache.sig === sig) {
      return summariesIndexCache;
    }

    const byCid = new Map();
    const trajToCid = new Map();
    let db = null;
    try {
      const openSummaryPath = prepareReadableSqlitePath(summaryDbPath);
      db = new DatabaseSync(openSummaryPath, { readOnly: true, timeout: 200 });
      const cols = db.prepare('PRAGMA table_info(conversation_summaries)').all();
      const hasRawSummary = cols.some((c) => c?.name === 'raw_summary');
      const sql = hasRawSummary
        ? 'SELECT conversation_id, title, step_count, last_modified_time, project_id, parent_conversation_id, raw_summary FROM conversation_summaries'
        : 'SELECT conversation_id, title, step_count, last_modified_time, project_id, parent_conversation_id FROM conversation_summaries';
      const rows = db.prepare(sql).all();
      for (const row of rows) {
        const cid = String(row?.conversation_id || '').trim();
        if (!UUID_RE.test(cid)) continue;
        let trajectoryId = '';
        if (hasRawSummary && row.raw_summary) {
          try {
            const f = parseProto(Buffer.from(row.raw_summary));
            const rawTid = f.get(4);
            const tid = Buffer.isBuffer(rawTid) ? rawTid.toString('utf8').trim() : '';
            if (UUID_RE.test(tid)) {
              trajectoryId = tid;
              trajToCid.set(tid, cid);
            }
          } catch {}
        }
        const modMs = row.last_modified_time ? Date.parse(String(row.last_modified_time)) : 0;
        byCid.set(cid, {
          title: String(row.title || '').trim(),
          stepCount: Number(row.step_count || 0),
          updatedAtMs: Number.isFinite(modMs) ? modMs : 0,
          projectId: String(row.project_id || ''),
          trajectoryId,
          parentId: UUID_RE.test(String(row.parent_conversation_id || '')) ? String(row.parent_conversation_id) : ''
        });
      }
      summariesIndexCache = { sig, byCid, trajToCid };
      return summariesIndexCache;
    } catch {
      return empty;
    } finally {
      if (db) {
        try {
          db.close();
        } catch {}
      }
    }
  }

  function collectRecentDbIds(conversationsDir) {
    try {
      const entries = fs.readdirSync(conversationsDir, { withFileTypes: true });
      const cutoff = Date.now() - RECENT_WINDOW_MS;
      const candidates = [];
      for (const ent of entries) {
        if (!ent.isFile() || !ent.name.endsWith('.db')) continue;
        const cid = ent.name.slice(0, -3);
        if (!UUID_RE.test(cid)) continue;
        const st = fs.statSync(path.join(conversationsDir, ent.name), { throwIfNoEntry: false });
        if (!st || st.mtimeMs < cutoff) continue;
        candidates.push({ cid, mtimeMs: st.mtimeMs });
      }
      candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
      return candidates.slice(0, RECENT_SCAN_LIMIT).map((c) => c.cid);
    } catch {
      return [];
    }
  }

  function queryLineage({ cascadeId = '', candidateIds = [], conversationsDir = '' } = {}) {
    const DatabaseSync = getDatabaseSync();
    const cleanCid = UUID_RE.test(String(cascadeId || '')) ? String(cascadeId) : '';
    const candidateDirs = Array.isArray(conversationsDir)
      ? conversationsDir.filter(Boolean)
      : conversationsDir
      ? [conversationsDir]
      : [];
    const resolvedDir =
      (cleanCid && candidateDirs.find((d) => fs.existsSync(path.join(d, `${cleanCid}.db`)))) ||
      candidateDirs.find((d) => fs.existsSync(d)) ||
      '';
    if (!DatabaseSync || !resolvedDir) {
      return { ok: true, cascadeId: cleanCid, edges: [], summaries: {} };
    }
    conversationsDir = resolvedDir;

    const { byCid, trajToCid } = readSummariesIndex(DatabaseSync, conversationsDir);
    const resolveParentCascadeId = (rawParentId) => {
      if (!rawParentId) return '';
      if (trajToCid.has(rawParentId)) return trajToCid.get(rawParentId);
      return rawParentId;
    };

    const scanSet = new Set();
    if (cleanCid) scanSet.add(cleanCid);
    if (Array.isArray(candidateIds)) {
      for (const raw of candidateIds) {
        const s = String(raw || '').trim();
        if (UUID_RE.test(s)) scanSet.add(s);
        if (scanSet.size >= 180) break;
      }
    }
    for (const recentCid of collectRecentDbIds(conversationsDir)) {
      scanSet.add(recentCid);
      if (scanSet.size >= 240) break;
    }

    const rawEdges = [];
    const seenChild = new Set();
    const relatedIds = new Set();
    if (cleanCid) relatedIds.add(cleanCid);

    const pushEdge = (edge) => {
      if (!edge || seenChild.has(edge.childId)) return;
      const resolvedParent = resolveParentCascadeId(edge.rawParentId || edge.parentId);
      if (!resolvedParent || resolvedParent === edge.childId) return;
      const parentExists =
        byCid.has(resolvedParent) || fs.existsSync(path.join(conversationsDir, `${resolvedParent}.db`));
      seenChild.add(edge.childId);
      rawEdges.push({
        childId: edge.childId,
        parentId: resolvedParent,
        parentMissing: byCid.size > 0 && !parentExists,
        stepIndex: edge.stepIndex,
        referenceType: edge.referenceType,
        mtimeMs: edge.mtimeMs
      });
      relatedIds.add(edge.childId);
      if (parentExists) relatedIds.add(resolvedParent);
    };

    for (const id of scanSet) {
      pushEdge(readDirectForkParentFromDb(DatabaseSync, conversationsDir, id));
    }

    // 补充第二跳祖先与同家族关联的父会话，防止祖孙三代分支断链
    for (const relId of Array.from(relatedIds)) {
      if (scanSet.has(relId)) continue;
      pushEdge(readDirectForkParentFromDb(DatabaseSync, conversationsDir, relId));
    }

    const summaries = {};
    for (const id of relatedIds) {
      const info = byCid.get(id);
      if (info) summaries[id] = info;
    }

    return {
      ok: true,
      cascadeId: cleanCid,
      edges: rawEdges.filter((e) => !e.parentMissing),
      summaries
    };
  }

  return {
    queryLineage
  };
}
