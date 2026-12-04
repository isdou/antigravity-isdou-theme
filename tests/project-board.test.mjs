import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createThemeProjectBoardEngine } from '../core/daemon/project-board.mjs';
import { BUILTIN_MODULES_CATALOG } from '../core/shared.mjs';

function makeMiniDom() {
  const byId = new Map();
  const listeners = { window: new Map(), document: new Map() };
  const makeEl = (tag) => {
    const attrs = new Map();
    const classes = new Set();
    const elListeners = new Map();
    const el = {
      tagName: tag.toUpperCase(),
      children: [],
      parentElement: null,
      contentWindow: {},
      style: {},
      dataset: {},
      _id: '',
      _innerHTML: '',
      get id() { return this._id; },
      set id(v) {
        if (this._id && byId.get(this._id) === this) byId.delete(this._id);
        this._id = String(v || '');
        if (this._id) byId.set(this._id, this);
      },
      setAttribute(k, v) {
        attrs.set(k, String(v));
        if (k === 'id') this.id = v;
      },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      removeAttribute(k) { attrs.delete(k); },
      hasAttribute(k) { return attrs.has(k); },
      classList: {
        add: (...names) => names.forEach((n) => classes.add(n)),
        remove: (...names) => names.forEach((n) => classes.delete(n)),
        contains: (n) => classes.has(n)
      },
      addEventListener: (ev, fn) => {
        if (!elListeners.has(ev)) elListeners.set(ev, []);
        elListeners.get(ev).push(fn);
      },
      removeEventListener: () => {},
      appendChild(child) {
        child.parentElement = this;
        this.children.push(child);
        if (child.id) byId.set(child.id, child);
        return child;
      },
      remove() {
        if (this.id && byId.get(this.id) === this) byId.delete(this.id);
        if (this.parentElement) {
          this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
          this.parentElement = null;
        }
      },
      querySelector(sel) {
        if (sel === '#isdou-assetlib-modal') return byId.get('isdou-assetlib-modal') || null;
        return null;
      },
      querySelectorAll() { return []; },
      closest() { return null; },
      set innerHTML(html) {
        this._innerHTML = String(html || '');
        const modalMatch = this._innerHTML.match(/id="(isdou-(?:projectboard|assetlib)-modal)"/);
        if (modalMatch) {
          const m = makeEl('div');
          m.id = modalMatch[1];
          this.appendChild(m);
        }
        const iframeMatch = this._innerHTML.match(/id="(isdou-projectboard-iframe)"/);
        if (iframeMatch) {
          const f = makeEl('iframe');
          f.id = iframeMatch[1];
          this.appendChild(f);
        }
      },
      get innerHTML() { return this._innerHTML; }
    };
    return el;
  };
  const body = makeEl('body');
  const docEl = makeEl('html');
  const document = {
    body,
    documentElement: docEl,
    activeElement: null,
    createElement: (tag) => makeEl(tag),
    getElementById: (id) => byId.get(id) || null,
    querySelector: (sel) => {
      const m = sel.match(/^#([a-zA-Z0-9_-]+)(?:\[data-open="true"\])?$/);
      if (!m) return null;
      const el = byId.get(m[1]) || null;
      if (!el) return null;
      if (sel.includes('[data-open="true"]') && el.getAttribute('data-open') !== 'true') return null;
      return el;
    },
    querySelectorAll: () => [],
    addEventListener: (ev, fn) => {
      if (!listeners.document.has(ev)) listeners.document.set(ev, []);
      listeners.document.get(ev).push(fn);
    },
    removeEventListener: () => {}
  };
  return { byId, listeners, document };
}

test('projectBoard module is registered in BUILTIN_MODULES_CATALOG and daemon bridge works', async () => {
  assert.ok(
    BUILTIN_MODULES_CATALOG.some((m) => m.id === 'projectBoard'),
    'projectBoard should exist in BUILTIN_MODULES_CATALOG'
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'theme-pb-test-'));
  try {
    const pb = createThemeProjectBoardEngine({ dataDir: tmpDir });
    const summary = await pb.handleRequest({ action: 'summary' });
    assert.equal(summary.ok, true);
    assert.equal(typeof summary.visibleCount, 'number');

    const iconRes = await pb.handleRequest({
      action: 'syncIcons',
      icons: {
        'demo-id': { dataUrl: 'data:image/png;base64,iVBORw0KGgo=', opaque: true },
        'bad-id': { dataUrl: 'javascript:alert(1)', opaque: false }
      }
    });
    assert.equal(iconRes.ok, true);
    assert.equal(iconRes.count, 1);

    const htmlRes = await pb.handleRequest({ action: 'getAppHtml' });
    assert.equal(htmlRes.ok, true);
    assert.match(htmlRes.html, /<!doctype html>/i);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('opening UI asset library from project board drawer stays over board and scopes to selected project', async () => {
  const { document, listeners } = makeMiniDom();
  const assetRequests = [];
  const windowObj = {
    document,
    location: { pathname: '/c/active-cid', search: '?project=active-project' },
    __ag_cleanup_fns: [],
    __agProjectBoardRequest: (raw) => {
      const req = JSON.parse(raw);
      queueMicrotask(() => {
        if (req.action === 'getAppHtml') {
          windowObj.__ag_on_project_board_response(req.reqId, { ok: true, html: '<!doctype html><html></html>' });
        } else {
          windowObj.__ag_on_project_board_response(req.reqId, { ok: true, visibleCount: 2 });
        }
      });
    },
    __agAssetRequest: (raw) => {
      const req = JSON.parse(raw);
      assetRequests.push(req);
      queueMicrotask(() => {
        windowObj.__ag_on_asset_response(req.reqId, {
          ok: true,
          assets: [],
          collections: [],
          counts: { totalAll: 5, totalProject: 2, totalGlobal: 1 },
          total: 2
        });
      });
    },
    addEventListener: (ev, fn) => {
      if (!listeners.window.has(ev)) listeners.window.set(ev, []);
      listeners.window.get(ev).push(fn);
    },
    removeEventListener: () => {}
  };

  const src56 = fs.readFileSync(new URL('../core/runtime/56-project-board.js', import.meta.url), 'utf8');
  const src57Reviews = fs.readFileSync(new URL('../core/runtime/57-ui-reviews.js', import.meta.url), 'utf8');
  const src57 = fs.readFileSync(new URL('../core/runtime/57-asset-library.js', import.meta.url), 'utf8');
  const prelude = `
    const IS_SWARM_PLUGIN_FRAME = false;
    const ENABLED = true;
    const MODULES = { projectBoard: true, assetLibrary: true };
    const boot = { platform: 'darwin' };
    const findConversationSidebar = () => null;
    const findSidebarScrollArea = () => null;
    const isConversationSidebarStructure = () => false;
  `;
  const context = {
    window: windowObj,
    location: windowObj.location,
    document,
    MutationObserver: class { observe() {} disconnect() {} },
    localStorage: { getItem: () => '', setItem: () => {} },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    CSS: { escape: (s) => String(s) },
    URLSearchParams,
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval: () => {}
  };
  vm.runInNewContext(`${prelude}\n${src56}\n${src57Reviews}\n${src57}`, context);

  await windowObj.__ag_project_board_api.open();
  const pbBackdrop = document.getElementById('isdou-projectboard-backdrop');
  const pbIframe = document.getElementById('isdou-projectboard-iframe');
  assert.ok(pbBackdrop && pbBackdrop.classList.contains('is-open'));

  for (const fn of listeners.window.get('message') || []) {
    fn({
      source: pbIframe.contentWindow,
      data: {
        type: 'isdou-pb-host-action',
        action: 'openAssets',
        projectId: 'proj-42',
        projectName: 'antigravity-isdou-theme'
      }
    });
  }
  await new Promise((r) => setTimeout(r, 15));

  const alBackdrop = document.getElementById('isdou-assetlib-backdrop');
  const alModal = document.getElementById('isdou-assetlib-modal');
  assert.ok(pbBackdrop.classList.contains('is-open'), 'Project Board must stay open behind Asset Library');
  assert.equal(alBackdrop.getAttribute('data-open'), 'true');
  assert.equal(alBackdrop.getAttribute('data-over-board'), 'true');
  assert.ok(alModal.innerHTML.includes('当前项目 · antigravity-isdou-theme'));
  assert.equal(assetRequests.at(-1).projectId, 'proj-42');
  assert.equal(assetRequests.at(-1).scope, 'project');

  const sendEscape = () => {
    let stopped = false;
    const ev = {
      key: 'Escape',
      isComposing: false,
      preventDefault() {},
      stopPropagation() { stopped = true; }
    };
    for (const fn of listeners.document.get('keydown') || []) {
      fn(ev);
      if (stopped) break;
    }
  };

  sendEscape();
  assert.equal(alBackdrop.getAttribute('data-open'), 'false', 'First Escape closes Asset Library');
  assert.equal(alBackdrop.hasAttribute('data-over-board'), false);
  assert.ok(pbBackdrop.classList.contains('is-open'), 'Project Board remains open after closing Asset Library');

  sendEscape();
  assert.equal(document.getElementById('isdou-projectboard-backdrop'), null, 'Second Escape closes Project Board');
});
