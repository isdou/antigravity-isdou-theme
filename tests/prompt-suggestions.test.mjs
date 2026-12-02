import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

function createPromptSuggestionsHarness({
  popups = [],
  initialEditorText = '',
  failInsertion = false
} = {}) {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'core/runtime/70-prompt-suggestions.js'), 'utf8');

  const windowListeners = new Map();
  const docListeners = new Map();
  const pendingTimers = [];
  let mutationCallback = null;
  let nowMs = 1_700_000_000_000;

  const addListener = (map, type, fn) => {
    if (!map.has(type)) map.set(type, new Set());
    map.get(type).add(fn);
  };
  const removeListener = (map, type, fn) => {
    map.get(type)?.delete(fn);
  };
  const dispatchTo = (map, type, ev) => {
    for (const fn of map.get(type) || []) {
      fn(ev);
    }
  };

  let insertedText = '';
  const requestLog = [];
  const hostAttrs = new Map();
  const overlayEl = {
    className: 'ag-prompt-ghost-overlay',
    hidden: true,
    style: {},
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      contains(c) { return this._set.has(c); }
    },
    textEl: { className: 'ag-prompt-ghost-text', textContent: '' },
    kbdEl: {
      className: 'ag-prompt-ghost-kbd',
      textContent: 'Tab',
      title: '',
      addEventListener() {}
    },
    querySelector(sel) {
      if (sel === '.ag-prompt-ghost-text') return this.textEl;
      if (sel === '.ag-prompt-ghost-kbd') return this.kbdEl;
      return null;
    },
    appendChild() {},
    remove() {}
  };

  const host = {
    style: { position: 'relative' },
    querySelector(sel) {
      if (sel === '.ag-prompt-ghost-overlay') return overlayEl;
      return null;
    },
    appendChild() {},
    setAttribute(k, v) { hostAttrs.set(k, String(v)); },
    removeAttribute(k) { hostAttrs.delete(k); },
    getAttribute(k) { return hostAttrs.has(k) ? hostAttrs.get(k) : null; }
  };

  const controlledCmd = { type: 'CONTROLLED_TEXT_INSERTION_COMMAND' };
  const editor = {
    tagName: 'DIV',
    isConnected: true,
    isContentEditable: true,
    innerText: initialEditorText,
    textContent: initialEditorText,
    parentElement: host,
    closest(sel) {
      if (sel.includes('[data-lexical-editor="true"]')) return editor;
      return null;
    },
    focus() {
      doc.activeElement = editor;
    },
    dispatchEvent() {},
    querySelector() {
      return null;
    },
    getBoundingClientRect() {
      return { top: 600, left: 300, width: 800, height: 44, bottom: 644, right: 1100 };
    },
    __lexicalEditor: {
      _commands: new Map([[controlledCmd, []]]),
      focus() {},
      dispatchCommand(cmd, text) {
        if (cmd === controlledCmd && !failInsertion) {
          insertedText = text;
          editor.innerText = text;
          editor.textContent = text;
        }
      }
    }
  };

  let userNodes = [
    {
      innerText: '帮我看下 Tab 补全为什么失效',
      closest: () => null,
      getBoundingClientRect: () => ({ width: 500, height: 24 }),
      compareDocumentPosition: () => 4
    }
  ];
  let assistantNodes = [
    {
      innerText: '已经定位到是空 listbox 导致 hasOpenPopupMenu 误判。',
      closest: () => null,
      getBoundingClientRect: () => ({ width: 500, height: 32 })
    }
  ];

  let popupList = popups;
  let generatingNow = false;
  const loc = { pathname: '/c/test-session' };
  const doc = {
    title: 'Test Conversation',
    body: {},
    activeElement: editor,
    getElementById() {
      return null;
    },
    execCommand() {
      return false;
    },
    querySelector(sel) {
      if (sel.includes('[data-lexical-editor="true"]')) return editor;
      return null;
    },
    querySelectorAll(sel) {
      if (sel.includes('input-cancel-button')) {
        return generatingNow ? [{ closest: () => null }] : [];
      }
      if (sel.includes('[data-lexical-editor="true"]')) return [editor];
      if (sel.includes('[role="listbox"]')) return popupList;
      if (sel.includes('user-message-content') || sel.includes('.agy-user-bubble')) return userNodes;
      if (sel.includes('[data-markdown-root]')) return assistantNodes;
      return [];
    },
    createElement(tag) {
      if (tag === 'kbd') return overlayEl.kbdEl;
      return { className: '', style: {}, appendChild() {}, addEventListener() {} };
    },
    createRange() {
      return { selectNodeContents() {}, collapse() {} };
    },
    addEventListener(type, fn) { addListener(docListeners, type, fn); },
    removeEventListener(type, fn) { removeListener(docListeners, type, fn); }
  };

  const win = {
    __ag_cleanup_fns: [],
    __agRequestPromptSuggestion(raw) {
      const parsed = JSON.parse(raw);
      requestLog.push(parsed);
    },
    addEventListener(type, fn) { addListener(windowListeners, type, fn); },
    removeEventListener(type, fn) { removeListener(windowListeners, type, fn); },
    getSelection() {
      return { removeAllRanges() {}, addRange() {} };
    }
  };

  class MockMutationObserver {
    constructor(cb) {
      mutationCallback = cb;
    }
    observe() {}
    disconnect() {}
  }

  let timerSeq = 1;
  const sandbox = {
    IS_SWARM_PLUGIN_FRAME: false,
    ENABLED: true,
    MODULES: { promptSuggestions: true },
    window: win,
    document: doc,
    location: loc,
    Node: { DOCUMENT_POSITION_FOLLOWING: 4 },
    MutationObserver: MockMutationObserver,
    getComputedStyle(el) {
      return (
        el?._computedStyle || {
          position: 'relative',
          display: 'block',
          visibility: 'visible',
          opacity: '1',
          paddingTop: '8px',
          paddingLeft: '12px',
          paddingRight: '12px',
          fontSize: '14px',
          lineHeight: '22px'
        }
      );
    },
    requestAnimationFrame(cb) {
      cb();
      return 1;
    },
    setTimeout(cb, ms = 0) {
      if (ms === 0) {
        cb();
        return 0;
      }
      const id = timerSeq++;
      pendingTimers.push({ id, dueAt: nowMs + ms, cb, cancelled: false });
      return id;
    },
    clearTimeout(id) {
      const t = pendingTimers.find((item) => item.id === id);
      if (t) t.cancelled = true;
    },
    Date: {
      now: () => nowMs
    }
  };

  vm.runInNewContext(src, sandbox);

  const advanceTime = (ms) => {
    nowMs += ms;
    while (true) {
      const idx = pendingTimers.findIndex((t) => !t.cancelled && t.dueAt <= nowMs);
      if (idx === -1) break;
      const [t] = pendingTimers.splice(idx, 1);
      t.cb();
    }
  };

  const triggerMutation = () => {
    if (mutationCallback) mutationCallback([]);
  };

  const pressKey = (opts = {}) => {
    const ev = {
      key: 'Tab',
      code: 'Tab',
      keyCode: 9,
      isComposing: false,
      shiftKey: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      defaultPrevented: false,
      stopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.stopped = true; },
      stopImmediatePropagation() { this.stopped = true; },
      ...opts
    };
    dispatchTo(windowListeners, 'keydown', ev);
    return ev;
  };

  return {
    win,
    doc,
    loc,
    editor,
    host,
    overlayEl,
    requestLog,
    getInsertedText: () => insertedText,
    setPopups: (next) => { popupList = next; },
    setGenerating: (val) => { generatingNow = Boolean(val); },
    setUserNodes: (nodes) => { userNodes = nodes; },
    setAssistantNodes: (nodes) => { assistantNodes = nodes; },
    dispatchDoc: (type, ev = {}) => dispatchTo(docListeners, type, ev),
    dispatchWin: (type, ev = {}) => dispatchTo(windowListeners, type, ev),
    advanceTime,
    triggerMutation,
    pressKey,
    cleanup: () => {
      for (const fn of win.__ag_cleanup_fns) fn();
    }
  };
}

function makePopupEl({
  width = 2,
  height = 2,
  textContent = '',
  hasOption = false,
  hidden = false,
  ariaHidden = null,
  dataState = null,
  display = 'block',
  visibility = 'visible',
  opacity = '1'
} = {}) {
  return {
    hidden,
    textContent,
    getAttribute(k) {
      if (k === 'aria-hidden') return ariaHidden;
      if (k === 'data-state') return dataState;
      return null;
    },
    querySelector() {
      return hasOption ? { tagName: 'DIV' } : null;
    },
    getBoundingClientRect() {
      return { width, height, top: 0, left: 0, right: width, bottom: height };
    },
    _computedStyle: { display, visibility, opacity }
  };
}

test('Tab intercepts and triggers/accepts prompt suggestion despite persistent 2x2 empty role=listbox containers', () => {
  const emptyTypeahead = makePopupEl({ width: 2, height: 2, textContent: '', hasOption: false });
  const h = createPromptSuggestionsHarness({ popups: [emptyTypeahead, emptyTypeahead] });

  const ev1 = h.pressKey({ key: 'Tab', code: 'Tab' });
  assert.equal(ev1.defaultPrevented, true, '存在空 2x2 listbox 时 Tab 仍应被拦截，不能把焦点切到下方按钮');
  assert.equal(h.requestLog.length, 1);
  assert.equal(h.requestLog[0].force, true);

  h.win.__ag_on_prompt_suggestion(h.requestLog[0].reqId, {
    ok: true,
    suggestion: '请同步修复并跑一遍单测',
    transient: false
  });
  assert.equal(h.getInsertedText(), '请同步修复并跑一遍单测');

  h.cleanup();
});

test('Generated suggestion stays visible across focus click, title changes, DOM mutations, and never regenerates a second sentence in the same turn', () => {
  const emptyTypeahead = makePopupEl({ width: 2, height: 2, textContent: '', hasOption: false });
  const h = createPromptSuggestionsHarness({ popups: [emptyTypeahead] });

  // 1. 初始 tick 触发本轮唯一一次自动预测
  h.advanceTime(450);
  assert.equal(h.requestLog.length, 1);
  assert.equal(h.requestLog[0].force, false);

  h.win.__ag_on_prompt_suggestion(h.requestLog[0].reqId, {
    ok: true,
    suggestion: '帮我提交并发布补丁版本',
    transient: false
  });
  assert.equal(h.overlayEl.hidden, false);
  assert.equal(h.overlayEl.textEl.textContent, '帮我提交并发布补丁版本');
  assert.equal(h.host.getAttribute('data-ag-has-suggestion'), 'true');

  // 2. 鼠标点到输入框（focusin）、切换右侧文件导致 document.title 改变、助手回复 DOM 发生 hover/滚动变化
  h.dispatchDoc('focusin', { target: h.editor });
  h.doc.title = '70-prompt-suggestions.js - antigravity-isdou-theme - Antigravity Insiders';
  h.setAssistantNodes([
    {
      innerText: '已经定位到是空 listbox 导致 hasOpenPopupMenu 误判。\n已复制',
      closest: () => null,
      getBoundingClientRect: () => ({ width: 500, height: 32 })
    }
  ]);
  h.triggerMutation();
  h.advanceTime(500);

  // 提示词必须纹丝不动，且绝不能发起第二次预测请求
  assert.equal(h.overlayEl.hidden, false, '点击输入框或标题/DOM 变化后已生成提示词不得消失');
  assert.equal(h.overlayEl.textEl.textContent, '帮我提交并发布补丁版本');
  assert.equal(h.requestLog.length, 1, '同一轮对话绝不得重复生成下一句预测');

  // 3. 即使因虚拟滚动临时找不到消息节点，已生成提示词也不得消失
  h.setAssistantNodes([]);
  h.triggerMutation();
  h.advanceTime(500);
  assert.equal(h.overlayEl.hidden, false);
  assert.equal(h.requestLog.length, 1);

  // 4. 按 Tab 采纳填入
  const evAccept = h.pressKey({ key: 'Tab', code: 'Tab' });
  assert.equal(evAccept.defaultPrevented, true);
  assert.equal(h.getInsertedText(), '帮我提交并发布补丁版本');
  assert.equal(h.overlayEl.hidden, true);

  // 5. 采纳后即便清空输入框再按 Tab 或 DOM 变动，本轮也绝不会再重新生成第二句
  h.editor.innerText = '';
  h.editor.textContent = '';
  h.triggerMutation();
  h.advanceTime(500);
  h.pressKey({ key: 'Tab', code: 'Tab' });
  assert.equal(h.requestLog.length, 1, '采纳后同一轮不得再次生成下一句');

  h.cleanup();
});

test('Next prediction only triggers after a genuine new assistant turn settles', () => {
  const h = createPromptSuggestionsHarness({ popups: [] });
  h.advanceTime(450);
  assert.equal(h.requestLog.length, 1);
  h.win.__ag_on_prompt_suggestion(h.requestLog[0].reqId, {
    ok: true,
    suggestion: '第一轮建议',
    transient: false
  });
  assert.equal(h.overlayEl.hidden, false);

  // 模拟用户发送第二轮消息，进入生成中
  h.setGenerating(true);
  h.triggerMutation();
  h.advanceTime(300);
  assert.equal(h.overlayEl.hidden, true, '开始新一轮生成时应隐藏上一轮提示');

  // 第二轮回复刚结束：需等待稳定期（650ms），避免流式/工具间隙抢跑
  h.setGenerating(false);
  h.setUserNodes([
    {
      innerText: '第一条消息',
      closest: () => null,
      getBoundingClientRect: () => ({ width: 500, height: 24 }),
      compareDocumentPosition: () => 4
    },
    {
      innerText: '第二条消息',
      closest: () => null,
      getBoundingClientRect: () => ({ width: 500, height: 24 }),
      compareDocumentPosition: () => 4
    }
  ]);
  // 回复结束后的 650ms 稳定期内持续高频触发 DOM 变动，定时器不得被冲掉或饿死
  h.triggerMutation();
  h.advanceTime(300);
  assert.equal(h.requestLog.length, 1, '生成刚结束稳定期内不得抢跑请求');

  for (let i = 0; i < 4; i++) {
    h.triggerMutation();
    h.advanceTime(100);
  }
  h.advanceTime(350);
  assert.equal(h.requestLog.length, 2, '稳定期内即便高频 DOM 变动，到期后也必须准时触发本轮唯一一次预测');

  h.cleanup();
});

test('Transient failure does not permanently lock out prompt suggestions', () => {
  const h = createPromptSuggestionsHarness({ popups: [] });
  h.advanceTime(450);
  assert.equal(h.requestLog.length, 1);

  // 第一次自动请求超时/网络抖动返回 transient: true
  h.win.__ag_on_prompt_suggestion(h.requestLog[0].reqId, {
    ok: false,
    suggestion: '',
    transient: true
  });

  // 冷却期内普通 DOM 变动不会刷屏重试
  h.triggerMutation();
  h.advanceTime(500);
  assert.equal(h.requestLog.length, 1);

  // Further DOM changes after the cooldown must not spend quota on another automatic request.
  h.advanceTime(11000);
  h.triggerMutation();
  h.advanceTime(500);
  assert.equal(h.requestLog.length, 1);

  // 但用户主动按 Tab 可立即补触发一次预测并自动填入
  const ev = h.pressKey({ key: 'Tab', code: 'Tab' });
  assert.equal(ev.defaultPrevented, true);
  assert.equal(h.requestLog.length, 2);

  h.win.__ag_on_prompt_suggestion(h.requestLog[1].reqId, {
    ok: true,
    suggestion: '重试后的有效预测',
    transient: false
  });
  assert.equal(h.getInsertedText(), '重试后的有效预测');

  h.cleanup();
});

test('Failed Lexical insertion restores visible suggestion instead of vanishing', () => {
  const h = createPromptSuggestionsHarness({ popups: [], failInsertion: true });
  h.advanceTime(450);
  h.win.__ag_on_prompt_suggestion(h.requestLog[0].reqId, {
    ok: true,
    suggestion: '写入失败应保留提示',
    transient: false
  });
  assert.equal(h.overlayEl.hidden, false);

  h.pressKey({ key: 'Tab', code: 'Tab' });
  assert.equal(h.overlayEl.hidden, false, '若 Lexical 写入未生效，提示词应自动恢复显示而非凭空消失');
  assert.equal(h.overlayEl.textEl.textContent, '写入失败应保留提示');

  h.cleanup();
});

test('Tab yields to genuinely open popup menus with visible options', () => {
  const realOpenMenu = makePopupEl({
    width: 260,
    height: 180,
    textContent: 'Gemini 4 Neon',
    hasOption: true
  });
  const h = createPromptSuggestionsHarness({ popups: [realOpenMenu] });

  const ev = h.pressKey({ key: 'Tab', code: 'Tab' });
  assert.equal(ev.defaultPrevented, false, '真正打开的弹出菜单应优先响应 Tab');
  assert.equal(h.requestLog.length, 0);

  h.cleanup();
});

test('Tab recovers if macOS IME misses compositionend while editor is empty', () => {
  const h = createPromptSuggestionsHarness({ popups: [] });

  h.dispatchDoc('compositionstart', {});
  const ev = h.pressKey({ key: 'Tab', code: 'Tab', isComposing: false, keyCode: 9 });
  assert.equal(ev.defaultPrevented, true, '输入框已空且非合成态按键时不应被残留 isComposing 卡死');
  assert.equal(h.requestLog.length, 1);

  h.cleanup();
});

test('30-composer.css scopes popup menu border/surface styling with :not(:empty)', () => {
  const css = fs.readFileSync(path.join(REPO_ROOT, 'core/styles/30-composer.css'), 'utf8');
  assert.match(css, /\[role="listbox"\]:not\(:empty\)/);
  assert.match(css, /\[role="menu"\]:not\(:empty\)/);
  assert.equal(/^\s*\[role="listbox"\],\s*$/m.test(css), false, '不允许对空 [role="listbox"] 施加边框样式');
});
