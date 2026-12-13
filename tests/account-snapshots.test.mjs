import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { test } from 'node:test';
import { applyAccountSnapshotsAction } from '../core/daemon/account-snapshots.mjs';

const runtime = fs.readFileSync(new URL('../core/runtime/62-account-switcher.js', import.meta.url), 'utf8');
const emails = (snapshot) => snapshot.items.map((item) => item.email);

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'theme-account-snapshots-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('account snapshots persist across restarts and prevent stale legacy caches from resurrecting removed accounts', (t) => {
  const dir = tempDir(t);
  const act = (req) => applyAccountSnapshotsAction(dir, req);
  const legacy = [
    { email: 'a@gmail.com', tier: 'PRO', pct: 80, resetSec: 0, updatedAt: 100 },
    null,
    { email: 'b@gmail.com', tier: 'ULTRA', pct: 97, resetSec: 1800000000, updatedAt: 200 }
  ];

  const initial = act({ action: 'load', legacy });
  assert.equal(initial.changed, true);
  assert.deepEqual(emails(initial.snapshot), ['b@gmail.com', 'a@gmail.com']);

  // Repeated load with same legacy is a no-op
  const second = act({ action: 'load', legacy });
  assert.equal(second.changed, false);
  assert.equal(second.snapshot.revision, initial.snapshot.revision);

  // Upsert preserves existing tier/pct when omitted
  const updated = act({ action: 'upsert', account: { email: 'a@gmail.com', pct: 65 } });
  assert.equal(updated.changed, true);
  const itemA = updated.snapshot.items.find((x) => x.email === 'a@gmail.com');
  assert.equal(itemA.tier, 'PRO');
  assert.equal(itemA.pct, 65);

  // Removing an account persists and blocks legacy resurrection
  const removed = act({ action: 'remove', email: 'b@gmail.com' });
  assert.equal(removed.changed, true);
  assert.deepEqual(emails(removed.snapshot), ['a@gmail.com']);

  const afterLegacy = act({ action: 'load', legacy });
  assert.equal(afterLegacy.changed, false);
  assert.deepEqual(emails(afterLegacy.snapshot), ['a@gmail.com']);

  // Re-adding a previously removed account works
  const readded = act({ action: 'upsert', account: { email: 'b@gmail.com', tier: 'ULTRA', pct: 100 } });
  assert.equal(readded.changed, true);
  assert.deepEqual(emails(readded.snapshot).sort(), ['a@gmail.com', 'b@gmail.com']);

  assert.throws(() => act({ action: 'remove', email: '' }));
});

function openWindow({ dir, cached = {} }) {
  const localMap = new Map();
  if (Object.keys(cached).length) {
    localMap.set('isdou.accountSnapshotsV1', JSON.stringify(cached));
  }
  const events = [];
  const window = {
    __ag_cleanup_fns: [],
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent(ev) {
      events.push(ev.type);
    },
    __agAccountSnapshotsRequest(raw) {
      const req = JSON.parse(raw);
      queueMicrotask(() => {
        const reply = applyAccountSnapshotsAction(dir, req).snapshot;
        window.__ag_on_account_snapshots?.(req.reqId, reply);
      });
    }
  };
  const document = {
    body: null,
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null
  };
  const localStorage = {
    getItem: (k) => (localMap.has(k) ? localMap.get(k) : null),
    setItem: (k, v) => localMap.set(k, String(v))
  };
  vm.runInNewContext(runtime, {
    window,
    document,
    localStorage,
    CustomEvent: class CustomEvent {
      constructor(type) {
        this.type = type;
      }
    },
    Map,
    ENABLED: true,
    IS_SWARM_PLUGIN_FRAME: false,
    MODULES: { accountSwitcher: true },
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {}
  });
  return {
    window,
    api: window.__isdouAccountSwitcher,
    events,
    close() {
      for (const fn of window.__ag_cleanup_fns) fn();
    }
  };
}

const settled = () => new Promise((resolve) => setImmediate(resolve));

test('a fresh workbench on a new random port restores saved accounts from daemon SQLite', async (t) => {
  const dir = tempDir(t);

  // First launch records two accounts
  const first = openWindow({ dir });
  await settled();
  first.api.recordAccountSnapshot({ email: 'hannahsu07@gmail.com', tier: 'PRO', pct: 100 });
  first.api.recordAccountSnapshot({ email: 'kidnaptheapple@gmail.com', tier: 'ULTRA', pct: 97 });
  await settled();
  assert.deepEqual(
    [...first.api.getKnownAccounts('hannahsu07@gmail.com').map((a) => a.email)],
    ['kidnaptheapple@gmail.com']
  );
  first.close();

  // Restart on a new port: empty localStorage, restores from daemon
  const restarted = openWindow({ dir });
  await settled();
  assert.deepEqual(
    [...restarted.api.getKnownAccounts('hannahsu07@gmail.com').map((a) => a.email)],
    ['kidnaptheapple@gmail.com']
  );
  assert.ok(restarted.events.includes('isdou:account-snapshots-updated'));
  assert.ok(!restarted.events.includes('isdou:account-switched'));

  // Remove persists across next restart
  assert.equal(restarted.api.removeKnownAccount('kidnaptheapple@gmail.com'), true);
  await settled();
  restarted.close();

  const third = openWindow({
    dir,
    cached: { 'kidnaptheapple@gmail.com': { email: 'kidnaptheapple@gmail.com', tier: 'ULTRA', pct: 97 } }
  });
  await settled();
  assert.deepEqual([...third.api.getKnownAccounts('hannahsu07@gmail.com')], []);
  third.close();
});
