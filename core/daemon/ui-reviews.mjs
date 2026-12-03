// Project-local structured reviews. The renderer never executes imported board HTML.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const choices = ['apply', 'keep', 'revise'];
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
function value(s, max = 12000) {
  if (typeof s !== 'string' || !s.trim() || s.length > max) throw Error('审阅字段缺失或过长');
  return s.trim();
}
function id(s) {
  if (typeof s !== 'string' || !/^[\w-]{1,160}$/.test(s)) throw Error('无效的审阅 ID');
  return s;
}
function unique(list) {
  if (!Array.isArray(list) || new Set(list.map((r) => id(r.id))).size !== list.length)
    throw Error('页面或问题 ID 重复');
  return list;
}
function httpLink(link) {
  const url = new URL(link);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
    throw Error('无效的参考来源');
  return url.href;
}

export function reviewAction(directory, req, inspectImage) {
  const project = value(req.projectId, 512);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = path.join(directory, 'ui-reviews.sqlite');
  fs.closeSync(fs.openSync(file, 'a', 0o600));
  const db = new (require('node:sqlite').DatabaseSync)(file);
  try {
    db.exec(`PRAGMA busy_timeout=3500; BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS images(hash TEXT PRIMARY KEY,mime TEXT NOT NULL,bytes BLOB NOT NULL);
      CREATE TABLE IF NOT EXISTS boards(project TEXT,id TEXT,title TEXT,cid TEXT,doc TEXT,updated INTEGER,PRIMARY KEY(project,id));`);
    function picture(obj) {
      const src = obj?.src;
      if (typeof src !== 'string' || src.length > 14 * 1024 * 1024) throw Error('请提供不超过 10 MB 的截图');
      const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(src);
      if (!match) throw Error('截图必须是内嵌 PNG、JPEG 或 WebP');
      const bytes = Buffer.from(match[2], 'base64');
      if (bytes.length > 10 * 1024 * 1024 || inspectImage(bytes).mimeType !== match[1])
        throw Error('截图格式不匹配');
      const hash = digest(bytes);
      db.prepare('INSERT OR IGNORE INTO images VALUES(?,?,?)').run(hash, match[1], bytes);
      return hash;
    }
    function handle() {
      if (req.action === 'review.list')
        return {
          boards: db
            .prepare('SELECT id,title,cid,updated FROM boards WHERE project=? ORDER BY updated DESC')
            .all(project),
        };
      const key = id(req.boardId);
      const record = db.prepare('SELECT * FROM boards WHERE project=? AND id=?').get(project, key);
      let doc = record ? JSON.parse(record.doc) : null;
      let cid = record?.cid;
      if (req.action === 'review.import') {
        const raw = req.board;
        if (
          raw?.kind !== 'ui-audit-board' ||
          raw.schemaVersion !== 1 ||
          raw.boardId !== key ||
          !raw.pages?.length ||
          raw.pages.length > 100
        )
          throw Error('不支持的审阅包');
        if (!cid) {
          cid = value(req.sourceCid, 64);
          if (!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(cid))
            throw Error('请在来源项目的对话内导入');
        }
        const title = value(raw.title, 250);
        const pages = unique(raw.pages).map((p) => {
          const previous = doc?.pages.find((v) => v.id === p.id);
          const page = { id: p.id, title: value(p.title, 250), before: picture(p.before) };
          if (p.proposal) page.proposal = picture(p.proposal);
          if (p.reference)
            page.reference = {
              hash: picture(p.reference),
              label: value(p.reference.label, 300),
              url: httpLink(p.reference.url),
            };
          page.issues = unique(p.issues).map((i) => {
            const issue = {
              id: i.id,
              title: value(i.title, 400),
              detail: value(i.detail),
              proposal: i.proposal ? value(i.proposal) : '',
            };
            if (Number.isFinite(i.x) && Number.isFinite(i.y) && [i.x, i.y].every((v) => v >= 0 && v <= 1)) {
              issue.x = i.x;
              issue.y = i.y;
            }
            const old = previous?.issues.find((v) => v.id === i.id);
            const same =
              old &&
              old.title === issue.title &&
              old.detail === issue.detail &&
              old.proposal === issue.proposal &&
              previous.before === page.before &&
              previous.proposal === page.proposal;
            if (same)
              Object.assign(issue, {
                decision: old.decision,
                note: old.note,
                evidence: old.evidence,
                verdict: old.verdict,
                reason: old.reason,
              });
            if (p.after && i.result) {
              const hash = picture(p.after),
                result = value(i.result);
              if (hash === page.proposal) throw Error('修后截图与提案相同，请上传运行实拍');
              if (issue.evidence?.hash !== hash || issue.evidence?.result !== result) {
                issue.evidence = { hash, result };
                delete issue.verdict;
              }
            }
            return issue;
          });
          const seenIssues = new Set(page.issues.map((i) => i.id));
          if (previous) {
            for (const prior of previous.issues.filter((i) => !seenIssues.has(i.id))) {
              const saved = { ...prior };
              if (previous.before !== page.before || previous.proposal !== page.proposal) {
                delete saved.decision;
                delete saved.evidence;
                delete saved.verdict;
                delete saved.reason;
              }
              page.issues.push(saved);
            }
          }
          return page;
        });
        // A later review may supply just the pages it changed.
        const changedPages = new Map(pages.map((p) => [p.id, p]));
        const merged = (doc?.pages || []).map((p) => changedPages.get(p.id) || p);
        const seen = new Set(merged.map((p) => p.id));
        merged.push(...pages.filter((p) => !seen.has(p.id)));
        doc = { id: key, title, pages: merged };
      } else {
        if (!doc) throw Error('当前项目找不到此审阅');
        if (req.action === 'review.get') return { board: doc, sourceCid: cid };
        if (req.action === 'review.image') {
          const used = doc.pages.some((p) =>
            [p.before, p.proposal, p.reference?.hash, ...p.issues.map((i) => i.evidence?.hash)].includes(
              req.hash,
            ),
          );
          if (!used) throw Error('截图不属于此审阅');
          const img = db.prepare('SELECT mime,bytes FROM images WHERE hash=?').get(req.hash);
          if (!img) throw Error('截图缺失');
          return { src: 'data:' + img.mime + ';base64,' + Buffer.from(img.bytes).toString('base64') };
        }
        if (req.action === 'review.feedback') {
          const entries = doc.pages.flatMap((p) =>
            p.issues
              .filter((i) => i.decision || i.note)
              .map((i) => ({
                pageId: p.id,
                issueId: i.id,
                decision: i.decision || null,
                note: i.note || '',
                verdict: i.verdict || null,
              })),
          );
          return { feedback: { schemaVersion: 1, boardId: key, entries } };
        }
        if (req.action === 'review.handoff') {
          const lines = ['界面审阅 · ' + doc.title + '（' + doc.id + '）'];
          let count = 0;
          for (const p of doc.pages)
            for (const i of p.issues) {
              if (!i.decision) continue;
              if (i.verdict === 'pass') continue;
              if (i.decision !== 'keep') count++;
              const description =
                i.decision === 'keep'
                  ? '保留现状'
                  : i.decision === 'revise'
                    ? '另改 · ' + i.note
                    : '按方案改 · ' + (i.proposal || i.title);
              lines.push(
                '[' +
                  p.id +
                  '/' +
                  i.id +
                  '] ' +
                  p.title +
                  ' / ' +
                  i.title +
                  ' — ' +
                  description +
                  (i.reason ? '。复核意见 · ' + i.reason : '') +
                  (i.note && i.decision !== 'revise' ? '（' + i.note + '）' : ''),
              );
            }
          if (!count) throw Error('请先选择需要改动的问题');
          lines.push('请只实施以上选中的改动，并按问题 ID 回填修后实拍。');
          return { text: lines.join('\n'), sourceCid: cid, count };
        }
        const page = doc.pages.find((p) => p.id === req.pageId),
          issue = page?.issues.find((i) => i.id === req.issueId);
        if (!issue) throw Error('问题不存在');
        if (req.action === 'review.decide') {
          if (!choices.includes(req.decision)) throw Error('请选择处理方式');
          const note = String(req.note || '').trim();
          if (note.length > 4000 || (!note && req.decision === 'revise'))
            throw Error('另改需要具体备注（最多 4000 字）');
          if (issue.decision && (issue.decision !== req.decision || issue.note !== note)) {
            delete issue.verdict;
            delete issue.evidence;
            delete issue.reason;
          }
          Object.assign(issue, { decision: req.decision, note });
        } else if (req.action === 'review.evidence' || req.action === 'review.verify') {
          if (!['apply', 'revise'].includes(issue.decision)) throw Error('请先确认改动方案');
          if (req.action === 'review.evidence') {
            const hash = picture(req.image);
            if (hash === page.proposal) throw Error('请上传修后实拍，提案不能作为验收证据');
            if (issue.verdict === 'rework' && issue.evidence?.hash === hash)
              throw Error('请补充调整后的新实拍');
            issue.evidence = { hash, result: value(req.result, 4000) };
            delete issue.reason;
            delete issue.verdict;
          } else {
            if (
              !issue.evidence ||
              issue.evidence.hash !== req.hash ||
              !['pass', 'rework'].includes(req.verdict)
            )
              throw Error('请先核对当前修后截图');
            if (req.verdict === 'rework') issue.reason = value(req.reason, 4000);
            if (req.verdict === 'pass' && issue.verdict === 'rework') throw Error('请先补充调整后的实拍');
            issue.verdict = req.verdict;
          }
        } else throw Error('未知的审阅操作');
      }
      db.prepare(
        'INSERT INTO boards VALUES(?,?,?,?,?,?) ON CONFLICT(project,id) DO UPDATE SET title=excluded.title,doc=excluded.doc,updated=excluded.updated',
      ).run(project, key, doc.title, cid, JSON.stringify(doc), Date.now());
      return { board: doc, sourceCid: cid };
    }
    const result = handle();
    db.exec('COMMIT');
    return { ok: true, ...result };
  } finally {
    db.close();
  }
}
