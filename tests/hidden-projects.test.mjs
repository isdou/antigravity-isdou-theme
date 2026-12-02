import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import vm from 'node:vm';
import { test } from 'node:test';
import { applyHiddenProjectsAction, hiddenProjectsProfile } from '../core/daemon/hidden-projects.mjs';

const exec = promisify(execFile);
const storeUrl = new URL('../core/daemon/hidden-projects.mjs', import.meta.url).href;
const runtime = fs.readFileSync(new URL('../core/runtime/55-project-hider.js', import.meta.url), 'utf8');
const ids = snapshot => snapshot.items.map(item => item.id).sort();
function tempUser(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'theme-hidden-projects-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('hidden projects persist per client profile and stale legacy caches cannot undo a restore', t => {
  const dir = tempUser(t);
  const profile = (channel, folder) => hiddenProjectsProfile({ channel, portFile: path.join(dir, folder, 'DevToolsActivePort') });
  const stable = profile('stable', 'default');
  const act = (req, scope = stable) => applyHiddenProjectsAction(dir, scope, req);
  const legacy = [{ id: 'one', name: 'Folder', hiddenAt: 123 }, null, { id: 'two', name: 'Folder', hiddenAt: 256 }];
  const initial = act({ action: 'load', legacy });
  assert.deepEqual(ids(initial.snapshot), ['one', 'two']);
  assert.equal(initial.snapshot.items.find(p => p.id === 'one').hiddenAt, 123);
  assert.deepEqual(act({ action: 'load', legacy }), { changed: false, snapshot: initial.snapshot });
  assert.deepEqual(ids(act({ action: 'load' }, profile('insiders', 'default')).snapshot), []);
  assert.deepEqual(ids(act({ action: 'load' }, profile('stable', 'other')).snapshot), []);
  const restored = act({ action: 'restore', id: 'one' }).snapshot;
  assert.deepEqual(ids(restored), ['two']);
  assert.equal(act({ action: 'load', legacy }).snapshot.revision, restored.revision);
  assert.deepEqual(ids(act({ action: 'load', legacy: [{ id: 'third', name: 'Third' }] }).snapshot), ['third', 'two']);
  act({ action: 'restoreAll' });
  assert.deepEqual(ids(act({ action: 'load', legacy: [...legacy, { id: 'stranded' }] }).snapshot), []);
  assert.deepEqual(ids(act({ action: 'hide', id: 'one', name: 'Renamed' }).snapshot), ['one']);
  assert.throws(() => act({ action: 'hide', id: '' }));
});

test('separate daemon processes merge concurrent per-project changes', async t => {
  const dir = tempUser(t);
  const worker = "import {applyHiddenProjectsAction as apply} from " + JSON.stringify(storeUrl) +
    "; apply(process.argv[1], 'scope', {action:'hide', id:process.argv[2], name:'Same name'});";
  await Promise.all(['first', 'second', 'third'].map(id =>
    exec(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', worker, dir, id])));
  const { snapshot } = applyHiddenProjectsAction(dir, 'scope', { action: 'load' });
  assert.deepEqual(ids(snapshot), ['first', 'second', 'third']);
  assert.equal(snapshot.revision, 3);
});

// Each instance is a fresh renderer with its own localStorage, as on a new workbench port.
function openWindow({ dir, cached = [], emitter = true, deferProvider = false, failSave = false }) {
  const project = { id: 'p', name: 'Sample folder', archived: false };
  const rows = [{ project }];
  const original = new Map([['p', rows[0]]]);
  let drawn = original;
  let ready = !deferProvider;
  let savedProject;
  let tick;
  const rich = { state: original, getState() { return this.state; }, setState(value) { this.state = value; drawn = value; } };
  if (emitter) rich.__onDidChange = { fire(value) { drawn = value; } };
  const service = {
    projectsStateProvider: { getState: () => rows }, richProjectsProvider: rich,
    updateProject(p) { savedProject = p; }
  };
  const header = { __reactFiber$test: { dependencies: { firstContext: { memoizedValue: { core: { projectManagementService: service } } } } } };
  const window = {
    __ag_cleanup_fns: [], addEventListener() {}, removeEventListener() {},
    __agHiddenProjectsRequest(raw) {
      const req = JSON.parse(raw);
      queueMicrotask(() => {
        const reply = failSave && req.action !== 'load' ? { ok: false, error: 'storage unavailable' } :
          applyHiddenProjectsAction(dir, 'stable', req).snapshot;
        window.__ag_on_hidden_projects?.(req.reqId, reply);
      });
    }
  };
  const document = {
    body: null, addEventListener() {}, removeEventListener() {},
    querySelector: s => ready && s === '[data-testid="project-header"]' ? header : null,
    querySelectorAll: () => [], getElementById: () => null
  };
  vm.runInNewContext(runtime, {
    window, document, Map, ENABLED: true, IS_SWARM_PLUGIN_FRAME: false, MODULES: { projectHider: true },
    localStorage: { getItem: () => JSON.stringify(Object.fromEntries(cached.map(v => [v.id, v]))) },
    setTimeout, clearTimeout, setInterval(fn) { tick = fn; return 1; }, clearInterval() {}, findConversationSidebar: () => null
  });
  return { window, api: window.__isdouHiddenProjects, project,
    drawHidden: () => drawn.get('p').project.archived,
    projected: () => service.projectsStateProvider.getState()[0].project,
    saveProjected() { service.updateProject(this.projected()); return savedProject; },
    mountProvider() { ready = true; tick(); },
    close() { for (const fn of window.__ag_cleanup_fns) fn(); }
  };
}
const settled = () => new Promise(resolve => setImmediate(resolve));

for (const emitter of [true, false]) {
  test('a fresh workbench restores its hidden rows and badge data even with a late provider, emitter=' + emitter, async t => {
    const dir = tempUser(t);
    const first = openWindow({ dir, emitter });
    await settled();
    assert.equal(await first.api.hideProject('p', 'Sample folder'), true);
    assert.equal(first.drawHidden(), true);
    assert.equal(first.project.archived, false);
    assert.equal(first.saveProjected().archived, false);
    first.close();
    assert.equal(first.drawHidden(), false);

    const next = openWindow({ dir, emitter, deferProvider: true });
    await settled();
    assert.equal(next.api.getHiddenList().length, 1);
    next.mountProvider();
    assert.equal(next.drawHidden(), true);
    assert.equal(await next.api.unhideProject('p'), true);
    assert.equal(next.drawHidden(), false);
    next.window.__ag_on_hidden_projects(null, { ok: true, revision: 1, items: [{ id: 'p', name: 'stale', hiddenAt: 1 }] });
    assert.equal(next.projected().archived, false);
    next.close();

    const stale = openWindow({ dir, cached: [{ id: 'p', name: 'Old' }], emitter });
    await settled();
    assert.equal(stale.api.getHiddenList().length, 0);
    assert.equal(stale.projected().archived, false);
    stale.close();
  });
}

test('a failed save does not hide the row or report success', async t => {
  const w = openWindow({ dir: tempUser(t), failSave: true });
  await settled();
  assert.equal(await w.api.hideProject('p', 'Sample'), false);
  assert.equal(w.api.getHiddenList().length, 0);
  assert.equal(w.drawHidden(), false);
  w.close();
});
