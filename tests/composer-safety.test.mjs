import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { test } from 'node:test';
import { normalizeModulesConfig } from '../core/shared.mjs';
import { applyModuleConfigAction } from '../core/daemon/module-config.mjs';
import { parseFeatureSelection } from '../core/installer/features.mjs';

const runtime = name => fs.readFileSync(new URL('../core/runtime/' + name, import.meta.url), 'utf8');

test('resume sends once and preserves drafts, attachments, late edits and switched conversations', async () => {
  const source = runtime('85-quota-resume.js');
  const helpers = source.slice(source.indexOf('function isEditorTextEmpty'), source.indexOf('function cancelAutoCountdown'));
  async function exercise({ initial = '', duringInsert, attachment = false } = {}) {
    const sent = [];
    let cid = 'old';
    const composer = { querySelector(selector) {
      if (selector.includes('attachment-chip')) return attachment ? {} : null;
      return { click() { sent.push(editor.textContent); } };
    }, querySelectorAll: () => [] };
    const editor = { textContent: initial, closest: () => composer, querySelector: () => null, focus() {} };
    const command = { type: 'CONTROLLED_TEXT_INSERTION_COMMAND' };
    editor.__lexicalEditor = { _commands: new Map([[command, true]]), dispatchCommand(_c, text) { editor.textContent = text; } };
    const ctx = { inputBoxRef: { current: { lexicalRef: { current: { getRootElement: () => editor } } } } };
    const frame = r => {
      if (duringInsert === 'edit') editor.textContent = 'my new draft';
      if (duringInsert === 'switch') cid = 'new';
      r();
    };
    const ok = await vm.runInNewContext(helpers + '\ninsertAndSendPrompt(ctx, "继续", "old")', {
      ctx, getSnapshot: () => ({ cid, isIdle: true, ctx }), requestAnimationFrame: frame, setTimeout
    });
    return { ok, sent, remaining: editor.textContent };
  }
  assert.deepEqual((await exercise()).sent, ['继续']);
  assert.deepEqual(await exercise({ initial: 'unsent' }), { ok: false, sent: [], remaining: 'unsent' });
  assert.equal((await exercise({ attachment: true })).ok, false);
  assert.deepEqual((await exercise({ duringInsert: 'edit' })).sent, []);
  assert.deepEqual((await exercise({ duringInsert: 'switch' })).sent, []);
});

test('prompt suggestions require individual opt-in for new, upgraded, reset and theme-only profiles', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'theme-consent-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'config.json');
  const legacy = { modules: { promptSuggestions: true } };
  assert.equal(normalizeModulesConfig({}).promptSuggestions, false);
  assert.equal(normalizeModulesConfig(legacy).promptSuggestions, false);
  assert.equal(JSON.parse(fs.readFileSync(new URL('../user/config.json', import.meta.url))).modules.promptSuggestions, false);
  fs.writeFileSync(file, JSON.stringify(legacy));
  const apply = req => applyModuleConfigAction({ userDir: root, req }).snapshot.modules.promptSuggestions;
  assert.equal(apply({ action: 'setModulesBulk', mode: 'all' }), false);
  assert.equal(apply({ action: 'toggleModule', key: 'promptSuggestions', value: true }), true);
  const active = JSON.parse(fs.readFileSync(file));
  assert.equal(normalizeModulesConfig({ ...active, modules: { ...active.modules, ...parseFeatureSelection({ onlyArg: 'theme' }).modulesPatch } }).promptSuggestions, false);
  assert.equal(apply({ action: 'setModulesBulk', mode: 'reset' }), false);
});

test('DOM changes do not repeat automatic model requests, including after failure', async () => {
  async function render(enabled) {
    let observerCallback;
    const timers = new Map();
    let next = 0;
    const prompts = [];
    const model = { getModelResponse: async ({ prompt }) => { prompts.push(prompt); throw new Error('test timeout'); } };
    const composer = { __reactFiber$test: { dependencies: { firstContext: { memoizedValue: { core: { authService: { _lsClient: model } } } } } }, querySelectorAll: () => [] };
    const view = {
      isConnected: true,
      getBoundingClientRect: () => ({ width: 100, height: 20 }),
      closest: s => s.includes('data-lexical-editor') ? view : s.includes('surface-composer') ? composer : null,
      cloneNode: () => ({ querySelectorAll: () => [], textContent: '' })
    };
    const user = { isConnected: true, getBoundingClientRect: () => ({ width: 100, height: 20 }), closest: () => null, innerText: 'u'.repeat(700), compareDocumentPosition: () => 4 };
    const reply = { isConnected: true, getBoundingClientRect: () => ({ width: 100, height: 20 }), closest: () => null, innerText: 'a'.repeat(1500) };
    const document = {
      title: 'fixture', body: {}, addEventListener() {}, getElementById: () => null,
      querySelector: s => s === '.surface-composer' ? composer : null,
      querySelectorAll: s => s === '[data-lexical-editor="true"]' ? [view] : s.includes('user-message-content') ? [user] : s === '[data-markdown-root]' ? [reply] : []
    };
    const MutationObserver = class { constructor(fn) { observerCallback = fn; } observe() {} };
    vm.runInNewContext(runtime('70-prompt-suggestions.js'), {
      window: { addEventListener() {}, __ag_cleanup_fns: [] }, document, location: { pathname: '/fixture' }, Node: { DOCUMENT_POSITION_FOLLOWING: 4 },
      getComputedStyle: () => ({ visibility: 'visible', display: 'block', opacity: '1' }),
      IS_SWARM_PLUGIN_FRAME: false, ENABLED: true, MODULES: { promptSuggestions: enabled }, MutationObserver,
      setTimeout: fn => { timers.set(++next, fn); return next; }, clearTimeout: id => timers.delete(id)
    });
    for (let i = 0; i < 6; i++) {
      if (i) observerCallback?.();
      for (const [id, fn] of timers) { timers.delete(id); fn(); }
      await new Promise(resolve => setImmediate(resolve));
    }
    return prompts;
  }
  assert.deepEqual(await render(false), []);
  const sent = await render(true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].match(/u{2,}/)[0].length, 600);
  assert.equal(sent[0].match(/a{2,}/)[0].length, 1400);
});
