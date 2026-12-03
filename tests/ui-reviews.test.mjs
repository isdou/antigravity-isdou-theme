import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { createAssetLibraryEngine } from '../core/daemon/asset-library.mjs';

const cid = '11111111-1111-4111-8111-111111111111';
const second = '22222222-2222-4222-8222-222222222222';
const pic = (src) => ({ src: 'data:image/png;base64,' + src });
const images = [
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGP8zwACTGCSAQANHQEDgslx/wAAAABJRU5ErkJggg==',
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAE0lEQVR4nGNkaGBgYGBgAhEMDAAGKgCE2O/yUgAAAABJRU5ErkJggg==',
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGNkYPjPwMDAxAAGAAsfAQMU4wsAAAAAAElFTkSuQmCC',
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFElEQVR4nGP8/5+BgYGBCUQwMAAAGRECAh1OODsAAAAASUVORK5CYII=',
].map(pic);
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-reviews-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const engine = () => createAssetLibraryEngine({ userDir: path.join(dir, 'user') });
  const call = (action, fields = {}) =>
    engine().handleRequest({
      action: 'review.' + action,
      projectId: 'project-one',
      boardId: 'board',
      ...fields,
    });
  const issue = {
    id: 'row',
    title: 'Spacing',
    detail: 'Buttons collide',
    proposal: 'Increase spacing',
    x: 0.5,
    y: 0.25,
  };
  const page = {
    id: 'settings',
    title: 'Settings',
    before: images[0],
    proposal: images[1],
    reference: { ...images[1], label: 'Reference', url: 'https://example.com/design' },
    issues: [issue],
  };
  const board = {
    kind: 'ui-audit-board',
    schemaVersion: 1,
    boardId: 'board',
    title: 'Design review',
    pages: [page, { ...page, id: 'other' }],
  };
  return { call, board, keys: { pageId: 'settings', issueId: 'row' } };
}
test('reviews retain their source, deduplicate images, preserve incremental decisions and isolate projects', async (t) => {
  const { call, board, keys } = fixture(t);
  await call('import', { board, sourceCid: cid });
  const first = (await call('get')).board;
  assert.equal(first.pages[0].before, first.pages[1].before);
  assert.deepEqual((await call('list', { projectId: 'another' })).boards, []);
  await assert.rejects(call('image', { projectId: 'another', hash: first.pages[0].before }));
  assert.equal((await call('image', { hash: first.pages[0].before })).src, images[0].src);
  await call('decide', { ...keys, decision: 'revise', note: 'Use 8 px' });
  await call('decide', { ...keys, pageId: 'other', decision: 'keep' });
  await call('import', { board: { ...board, pages: [board.pages[0]] }, sourceCid: second });
  const out = await call('handoff');
  assert.equal(out.sourceCid, cid);
  assert.equal(out.count, 1);
  assert.match(out.text, /Use 8 px/);
  assert.match(out.text, /other\/row/);
  assert.doesNotMatch(out.text, /base64/);
  assert.equal((await call('get')).board.pages.length, 2);
  const bad = { ...board, pages: [{ ...board.pages[0], before: { src: 'data:text/html;base64,AA==' } }] };
  await assert.rejects(call('import', { board: bad, sourceCid: cid }));
  assert.equal((await call('handoff')).count, 1);
});
test('verification is tied to the selected issue and exact evidence; finished work leaves the next handoff', async (t) => {
  const { call, board, keys } = fixture(t);
  await call('import', { board, sourceCid: cid });
  await assert.rejects(call('evidence', { ...keys, image: images[2], result: 'before approval' }));
  await call('decide', { ...keys, decision: 'apply' });
  await assert.rejects(call('verify', { ...keys, verdict: 'pass' }));
  await assert.rejects(call('evidence', { ...keys, image: images[1], result: 'proposal reused' }));
  const added = await call('evidence', { ...keys, image: images[2], result: '8 px verified in running UI' });
  const hash = added.board.pages[0].issues[0].evidence.hash;
  await assert.rejects(call('verify', { ...keys, hash: 'old', verdict: 'pass' }));
  await call('verify', { ...keys, hash, verdict: 'rework', reason: 'Check keyboard focus' });
  assert.match((await call('handoff')).text, /Check keyboard focus/);
  await assert.rejects(call('verify', { ...keys, hash, verdict: 'pass' }));
  await assert.rejects(call('evidence', { ...keys, image: images[2], result: 'unchanged' }));
  const next = await call('evidence', { ...keys, image: images[3], result: 'Keyboard focus is visible' });
  await call('verify', { ...keys, hash: next.board.pages[0].issues[0].evidence.hash, verdict: 'pass' });
  await assert.rejects(call('handoff'));
  assert.equal((await call('feedback')).feedback.entries[0].verdict, 'pass');
  await call('decide', { ...keys, decision: 'revise', note: 'Change the layout' });
  await assert.rejects(call('verify', { ...keys, hash, verdict: 'pass' }));
});

test('standalone HTML import reads inert board JSON and reference metadata without running its scripts', async () => {
  const { runInNewContext } = await import('node:vm');
  const source = fs.readFileSync(new URL('../core/runtime/57-ui-reviews.js', import.meta.url), 'utf8');
  const original = { boardId: 'demo', title: 'Demo', pages: [{ id: 'one' }] };
  const html =
    '<script>\nconst data = ' +
    JSON.stringify(original) +
    ';\nconst referenceImages = {"t3":"data:image/png;base64,img"};\nconst reviewNotes = {"one":{"ref":"t3","area":"Settings","src":"https://example.com/settings"}};\nthrow Error("never execute");\n</script>';
  const parsed = runInNewContext(source + '\nparseAssetReviewFile(html,"demo.html")', { html });
  assert.equal(parsed.schemaVersion, 1);
  assert.equal(parsed.pages[0].reference.label, 'Settings');
  assert.throws(() => runInNewContext(source + '\nparseAssetReviewFile("<script>1</script>","demo.html")'));
});
