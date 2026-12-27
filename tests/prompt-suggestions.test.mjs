import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';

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
  const observers = new Set();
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
  // Mount actual overlay children and event handlers. React can replace the editor,
  // keep its wrapper, replace the wrapper, or remove an unmanaged sibling.
  function element(tag = 'div') {
    const attrs = new Map(), listeners = new Map();
    let content = '';
    const el = {
      nodeType: 1, tagName: tag.toUpperCase(), className: '', children: [], parentElement: null,
      hidden: false, style: {},
      get isConnected() { return this === doc.body || Boolean(this.parentElement?.isConnected); },
      get firstElementChild() { return this.children[0] || null; },
      get textContent() { return content + this.children.map((child) => child.textContent).join(''); },
      set textContent(value) {
        this.textWrites = (this.textWrites || 0) + 1;
        for (const child of [...this.children]) child.remove();
        content = value;
      },
      get innerText() { return this.textContent; },
      set innerText(value) { this.textContent = value; },
      setAttribute(key, value) { attrs.set(key, String(value)); },
      getAttribute(key) { return attrs.get(key) ?? null; },
      hasAttribute(key) { return attrs.has(key); },
      removeAttribute(key) { attrs.delete(key); },
      matches(selectors) {
        return selectors.split(',').some((part) => {
          const sel = part.trim().replace(/^:scope > /, '');
          if (sel.startsWith('.')) return this.className.split(' ').includes(sel.slice(1));
          const attr = sel.match(/^(\w+)?\[([\w-]+)(?:="([^"]*)")?\]$/);
          if (attr) return (!attr[1] || this.tagName === attr[1].toUpperCase()) &&
            (attr[3] === undefined ? attrs.has(attr[2]) : attrs.get(attr[2]) === attr[3]);
          return sel.toUpperCase() === this.tagName;
        });
      },
      closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null; },
      contains(child) { return child === this || this.children.some((node) => node.contains(child)); },
      querySelectorAll(selector) {
        return this.children.flatMap((node) => [...(node.matches(selector) ? [node] : []), ...node.querySelectorAll(selector)]);
      },
      querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; },
      appendChild(child) { child.remove(); this.children.push(child); child.parentElement = this; return child; },
      cloneNode(deep) {
        const clone = element(tag);
        clone.textContent = content;
        clone.className = this.className;
        clone.style = { ...this.style };
        for (const [key, val] of attrs) clone.setAttribute(key, val);
        if (deep) for (const child of this.children) clone.appendChild(child.cloneNode(true));
        return clone;
      },
      replaceWith(value) {
        const replacement = element('span');
        replacement.textContent = value;
        const parent = this.parentElement;
        parent.children.splice(parent.children.indexOf(this), 1, replacement);
        replacement.parentElement = parent;
        this.parentElement = null;
      },
      remove() {
        if (this.parentElement) {
          const siblings = this.parentElement.children;
          siblings.splice(siblings.indexOf(this), 1);
          this.parentElement = null;
        }
      },
      focus() { doc.activeElement = this; },
      getBoundingClientRect() {
        return this.isConnected && !this.hidden ? { width: 800, height: 44 } : { width: 0, height: 0 };
      },
      addEventListener(type, fn) { addListener(listeners, type, fn); },
      dispatchEvent(ev) { dispatchTo(listeners, ev.type, ev); return !ev.defaultPrevented; }
    };
    el.classList = {
      contains: (cls) => el.className.split(' ').includes(cls),
      add(cls) { if (!this.contains(cls)) el.className = (el.className + ' ' + cls).trim(); },
      remove(cls) { el.className = el.className.split(' ').filter((c) => c !== cls).join(' '); },
      toggle(cls, force) { if (force) this.add(cls); else this.remove(cls); }
    };
    return el;
  }

  const controlledCmd = { type: 'CONTROLLED_TEXT_INSERTION_COMMAND' };
  function makeEditor(host, text = '') {
    const ed = host.appendChild(element());
    ed.isContentEditable = true;
    ed.setAttribute('data-lexical-editor', 'true');
    ed.textContent = text;
    ed.__lexicalEditor = {
      _commands: new Map([[controlledCmd, []]]),
      registerUpdateListener(listener) {
        ed.onLexicalUpdate = listener;
        return () => { ed.onLexicalUpdate = null; };
      },
      getEditorState: () => ({ toJSON: () => ({ root: { type: 'root', children: [
        { type: 'paragraph', children: ed.serializedChildren ?? [{ type: 'text', text: ed.textContent }] }
      ] } }) }),
      focus() {},
      dispatchCommand(cmd, value) {
        if (cmd === controlledCmd && !failInsertion) {
          insertedText = value;
          ed.serializedChildren = [{ type: 'text', text: value }];
          ed.textContent = value;
        }
      }
    };
    return ed;
  }
  const userMessage = (text) => ({
    innerText: text, closest: () => null, getBoundingClientRect: () => ({ height: 24 }),
    compareDocumentPosition: () => 4
  });
  let userNodes = [userMessage('帮我看下 Tab 补全为什么失效')];
  let assistantNodes = [userMessage('已经定位到是空 listbox 导致 hasOpenPopupMenu 误判。')];
  let popupList = popups;
  const loc = { pathname: '/c/test-session' };
  const doc = {
    title: 'Test Conversation', body: element('body'), activeElement: null,
    getElementById() { return null; },
    execCommand() { return false; },
    querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; },
    querySelectorAll(sel) {
      if (sel.includes('[role="listbox"]')) return popupList;
      if (sel.includes('user-message-content') || sel.includes('.agy-user-bubble')) return userNodes;
      if (sel.includes('[data-markdown-root]')) return assistantNodes;
      return this.body.querySelectorAll(sel);
    },
    createElement: element,
    createRange() {
      return { selectNodeContents() {}, collapse() {} };
    },
    addEventListener(type, fn) { addListener(docListeners, type, fn); },
    removeEventListener(type, fn) { removeListener(docListeners, type, fn); }
  };

  const composer = doc.body.appendChild(element());
  composer.className = 'surface-composer';
  let host = composer.appendChild(element());
  let editor = makeEditor(host, initialEditorText);
  editor.focus();
  const cancelButton = element('button');
  cancelButton.setAttribute('data-testid', 'input-cancel-button');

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
      this.callback = cb;
    }
    observe() { observers.add(this); }
    disconnect() { observers.delete(this); }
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
    for (const observer of observers) observer.callback([{ type: 'childList', target: host }]);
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
    composer, element, makeEditor, userMessage,
    get editor() { return editor; },
    get host() { return host; },
    get overlayEl() { return host.querySelector('.ag-prompt-ghost-overlay'); },
    remount(replaceHost) {
      if (replaceHost) { host.remove(); host = composer.appendChild(element()); }
      else editor.remove();
      editor = makeEditor(host);
      doc.activeElement = doc.body;
      triggerMutation();
    },
    requestLog,
    getInsertedText: () => insertedText,
    setPopups: (next) => { popupList = next; },
    setGenerating: (val) => { if (val) composer.appendChild(cancelButton); else cancelButton.remove(); },
    setUserNodes: (nodes) => { userNodes = nodes; },
    setAssistantNodes: (nodes) => { assistantNodes = nodes; },
    dispatchDoc: (type, ev = {}) => dispatchTo(docListeners, type, { type, ...ev }),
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
  assert.equal(h.overlayEl.querySelector('.ag-prompt-ghost-text').textContent, '帮我提交并发布补丁版本');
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
  assert.equal(h.overlayEl.querySelector('.ag-prompt-ghost-text').textContent, '帮我提交并发布补丁版本');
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
  assert.equal(h.overlayEl?.hidden ?? true, true);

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
  assert.equal(h.overlayEl?.hidden ?? true, true, '开始新一轮生成时应隐藏上一轮提示');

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
  assert.equal(h.overlayEl.querySelector('.ag-prompt-ghost-text').textContent, '写入失败应保留提示');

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

  h.dispatchDoc('compositionstart', { target: h.editor });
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

const prediction = '验证下一步修改';

function predictedComposer(options) {
  const h = createPromptSuggestionsHarness(options);
  h.advanceTime(450);
  h.win.__ag_on_prompt_suggestion(h.requestLog[0].reqId, { ok: true, suggestion: prediction });
  assertVisible(h);
  return h;
}

function assertVisible(h) {
  assert.equal(h.overlayEl?.isConnected, true);
  assert.equal(h.overlayEl.hidden, false);
  assert.equal(h.overlayEl.querySelector('.ag-prompt-ghost-text').textContent, prediction);
  assert.equal(h.overlayEl.querySelector('.ag-prompt-ghost-kbd').textContent, 'Tab');
  assert.equal(h.host.getAttribute('data-ag-has-suggestion'), 'true');
}

test('hover and focus cannot turn a native Lexical ghost, placeholder or caret into a draft', () => {
  const h = predictedComposer();
  h.editor.textContent = '宿主原生补全';
  h.editor.serializedChildren = [{ type: 'ghost-text', text: h.editor.textContent }];
  for (const type of ['pointerover', 'mouseover', 'mousemove', 'pointerdown', 'focusin',
    'selectionchange', 'click', 'pointerout', 'mouseout', 'focusout']) {
    h.dispatchDoc(type, { target: h.editor });
    h.triggerMutation();
    h.advanceTime(300);
    assertVisible(h);
  }
  assert.equal(h.requestLog.length, 1);
  assert.equal(h.pressKey({ key: 'ArrowRight', code: 'ArrowRight' }).defaultPrevented, true);
  assert.equal(h.getInsertedText(), prediction);
  h.cleanup();
});

test('an unrelated cancel tooltip or hidden stop button is not a new assistant turn', () => {
  const h = predictedComposer();
  const tooltip = h.doc.body.appendChild(h.element('div'));
  tooltip.setAttribute('role', 'tooltip');
  tooltip.setAttribute('data-tooltip-id', 'input-send-button-cancel-tooltip');
  const hiddenStop = h.composer.appendChild(h.element('button'));
  hiddenStop.setAttribute('data-testid', 'input-cancel-button');
  hiddenStop.hidden = true;
  h.triggerMutation();
  h.advanceTime(500);
  assertVisible(h);
  assert.equal(h.requestLog.length, 1);
  h.cleanup();
});

test('React can replace the root, its wrapper, or the overlay without a missing frame or stale keycap', () => {
  const h = predictedComposer();
  const oldEditor = h.editor;
  h.remount(false);
  assertVisible(h);
  h.remount(true);
  assertVisible(h);
  h.overlayEl.remove();
  h.triggerMutation();
  assertVisible(h);
  const kbd = h.overlayEl.querySelector('.ag-prompt-ghost-kbd');
  for (const type of ['pointerdown', 'mousedown', 'click']) {
    kbd.dispatchEvent({ type, button: 0, preventDefault() {}, stopPropagation() {} });
  }
  assert.equal(oldEditor.textContent, '');
  assert.equal(h.editor.textContent, prediction);
  assert.equal(h.requestLog.length, 1);
  h.cleanup();
});

test('focusing side-question, an inline edit, or another control preserves the main prediction', () => {
  const h = predictedComposer();
  const side = h.doc.body.appendChild(h.element());
  side.setAttribute('data-testid', 'side-question-tab-content');
  const sideBox = side.appendChild(h.element());
  sideBox.setAttribute('data-testid', 'side-question-tab-composer');
  sideBox.className = 'surface-composer';
  const sideEditor = h.makeEditor(sideBox.appendChild(h.element()));
  const inline = h.makeEditor(h.doc.body.appendChild(h.element()));
  for (const ed of [sideEditor, inline]) {
    ed.focus();
    h.dispatchDoc('focusin', { target: ed });
    h.dispatchDoc('compositionstart', { target: ed });
    h.triggerMutation();
    h.advanceTime(400);
    assertVisible(h);
    assert.equal(h.pressKey({ key: 'ArrowRight', code: 'ArrowRight' }).defaultPrevented, false);
    ed.textContent = '别的草稿';
    h.dispatchDoc('input', { target: ed, inputType: 'insertText', data: '稿' });
    assertVisible(h);
  }
  h.editor.focus();
  h.dispatchDoc('focusin', { target: h.editor });
  assert.equal(h.pressKey().defaultPrevented, true);
  assert.equal(h.getInsertedText(), prediction);
  h.cleanup();
});

test('Claude Code derived visibility: committed input hides prediction while non-empty, restores it when cleared back to empty, and Escape permanently dismisses for the turn', () => {
  for (const [type, data] of [['insertText', ' '], ['insertFromPaste', '粘贴'], ['insertCompositionText', '字']]) {
    const h = predictedComposer();
    // macOS 中文输入法在点击聚焦空输入框时常先触发空 compositionstart（无任何预编辑字符），此时绝不能闪烁消失
    h.dispatchDoc('compositionstart', { target: h.editor });
    assertVisible(h);
    // 一旦真实敲入预编辑拼音字符，立即隐藏浮层防重叠
    h.editor.textContent = 'n';
    h.dispatchDoc('input', { target: h.editor, inputType: 'insertCompositionText', data: 'n', isComposing: true });
    assert.equal(h.overlayEl?.hidden ?? true, true, '存在真实 IME 预编辑字符时立即隐藏浮层防重叠');
    h.editor.textContent = '';
    h.dispatchDoc('compositionend', { target: h.editor, data: '' });
    h.dispatchDoc('beforeinput', { target: h.editor, inputType: type, data, defaultPrevented: true });
    h.dispatchDoc('input', { target: h.editor, inputType: 'deleteContentBackward', data: null });
    assertVisible(h);

    // 输入草稿期间隐藏浮层且不拦截 Tab
    h.editor.textContent = data;
    h.dispatchDoc('input', { target: h.editor, inputType: type, data });
    assert.equal(h.overlayEl?.hidden ?? true, true);
    assert.equal(h.pressKey().defaultPrevented, false);

    // 清空草稿回到空输入框后，同轮预测提示立即派生恢复，且绝不触发第二次请求（与 Claude Code al(e) 一致）
    h.editor.textContent = '';
    h.dispatchDoc('input', { target: h.editor, inputType: 'deleteContentBackward', data: null });
    h.triggerMutation();
    h.advanceTime(500);
    assertVisible(h);
    assert.equal(h.requestLog.length, 1);

    // 在聚焦输入框内主动按 Escape 后，本轮才彻底关闭预测
    h.editor.focus();
    h.pressKey({ key: 'Escape', code: 'Escape' });
    assert.equal(h.overlayEl?.hidden ?? true, true);
    assert.equal(h.pressKey().defaultPrevented, false);
    assert.equal(h.requestLog.length, 1);
    h.cleanup();
  }
});

test('Escape, typing, or changing route defeats late manual Tab auto-insertion', () => {
  for (const action of ['escape', 'type-keep', 'type-clear', 'route']) {
    const h = createPromptSuggestionsHarness();
    h.pressKey();
    if (action === 'escape') h.pressKey({ key: 'Escape', code: 'Escape' });
    if (action === 'type-keep') {
      h.editor.textContent = '自';
      h.dispatchDoc('input', { target: h.editor, inputType: 'insertText', data: '自' });
    }
    if (action === 'type-clear') {
      h.editor.textContent = '自';
      h.dispatchDoc('input', { target: h.editor, inputType: 'insertText', data: '自' });
      h.editor.textContent = '';
      h.dispatchDoc('input', { target: h.editor, inputType: 'deleteContentBackward', data: null });
    }
    if (action === 'route') h.loc.pathname = '/c/another';
    h.win.__ag_on_prompt_suggestion(h.requestLog[0].reqId, { ok: true, suggestion: prediction });
    assert.equal(h.getInsertedText(), '', `${action}: 迟到响应绝不得擅自写入编辑器`);
    if (action === 'type-clear') {
      assertVisible(h);
    } else {
      assert.equal(h.overlayEl?.hidden ?? true, true, action);
    }
    h.cleanup();
  }
});

test('a new posted user message invalidates the old prediction even if the stop button never mounted', () => {
  const h = predictedComposer();
  h.setUserNodes([...h.doc.querySelectorAll('[data-testid="user-message-content"]'), h.userMessage('第二轮')]);
  h.setAssistantNodes([]);
  h.triggerMutation();
  h.advanceTime(300);
  assert.equal(h.overlayEl?.hidden ?? true, true);
  assert.equal(h.requestLog.length, 1);
  h.setAssistantNodes([h.userMessage('第二轮回复')]);
  h.triggerMutation();
  h.advanceTime(1000);
  assert.equal(h.requestLog.length, 2);
  h.cleanup();
});

test('Lexical commits derive overlay visibility synchronously across transient nodes without permanently killing the turn suggestion', () => {
  const h = predictedComposer();
  const commit = (children) => {
    h.editor.serializedChildren = children;
    h.editor.onLexicalUpdate({ editorState: h.editor.__lexicalEditor.getEditorState() });
  };
  commit([{ type: 'ghost-text', text: 'native' }]);
  assertVisible(h);
  commit([{ type: 'mention', data: { id: 'file' } }]);
  assert.equal(h.overlayEl?.hidden ?? true, true);
  commit([]);
  h.advanceTime(300);
  assertVisible(h);
  assert.equal(h.requestLog.length, 1);
  h.cleanup();
  assert.equal(h.editor.onLexicalUpdate, null);
});

test('DOM-only editor distinguishes a native ghost, a filler, and a real atomic mention', () => {
  const h = createPromptSuggestionsHarness();
  delete h.editor.__lexicalEditor;
  const paragraph = h.editor.appendChild(h.element('p'));
  paragraph.textContent = '\u200b';
  const decorator = paragraph.appendChild(h.element('span'));
  decorator.setAttribute('data-lexical-decorator', 'true');
  const decoration = decorator.appendChild(h.element('span'));
  // Some renderers expose the unprefixed user-select declaration only in the
  // raw attribute. This is the host's inline markup on a native ghost.
  decoration.style = { pointerEvents: 'none' };
  decoration.setAttribute('style', 'opacity:.5;pointer-events:none;user-select:none');
  decoration.textContent = 'native ghost';
  h.advanceTime(450);
  h.win.__ag_on_prompt_suggestion(h.requestLog[0].reqId, { ok: true, suggestion: prediction });
  assertVisible(h);
  decoration.style = {};
  decoration.removeAttribute('style');
  decoration.textContent = '';
  h.dispatchDoc('input', { target: h.editor });
  assert.equal(h.overlayEl?.hidden ?? true, true);
  h.cleanup();
});

test('steady hover or selection scans perform no text writes to the ghost or keycap', () => {
  const h = predictedComposer();
  const text = h.overlayEl.querySelector('.ag-prompt-ghost-text');
  const cap = h.overlayEl.querySelector('kbd');
  const before = [text.textWrites, cap.textWrites];
  for (let i = 0; i < 4; i++) {
    h.triggerMutation();
    h.advanceTime(300);
  }
  assert.deepEqual([text.textWrites, cap.textWrites], before);
  h.cleanup();
});

test('sidebar turns own their replies, completions and Escape independently of the main composer', () => {
  const h = predictedComposer();
  const side = h.doc.body.appendChild(h.element());
  side.setAttribute('data-testid', 'side-question-tab-content');
  const thread = side.appendChild(h.element());
  thread.setAttribute('data-testid', 'side-question-tab-conversation');
  thread.setAttribute('data-cascade-id', 'side-one');
  const question = thread.appendChild(h.element());
  question.setAttribute('data-testid', 'user-message-content');
  question.textContent = '侧栏问题';
  question.compareDocumentPosition = () => 4;
  const reply = thread.appendChild(h.element());
  reply.setAttribute('data-markdown-root', '');
  reply.textContent = '侧栏回复';
  const box = side.appendChild(h.element());
  box.className = 'surface-composer';
  const ed = h.makeEditor(box.appendChild(h.element()));
  ed.focus();
  h.dispatchDoc('focusin', { target: ed });
  h.advanceTime(500);
  assert.equal(h.requestLog.length, 2);
  assert.equal(h.requestLog[1].lastUser, '侧栏问题');
  h.editor.focus();
  h.win.__ag_on_prompt_suggestion(h.requestLog[1].reqId, { ok: true, suggestion: '侧栏建议' });
  assert.equal(box.querySelector('.ag-prompt-ghost-text').textContent, '侧栏建议');
  assertVisible(h);
  ed.focus();
  h.pressKey({ key: 'Escape', code: 'Escape' });
  assert.equal(box.querySelector('.ag-prompt-ghost-overlay')?.hidden ?? true, true);
  assertVisible(h);
  thread.setAttribute('data-cascade-id', 'side-two');
  h.triggerMutation();
  h.advanceTime(400);
  assert.equal(h.requestLog.length, 3);
  assertVisible(h);
  h.cleanup();
});

test('missed generation edges cannot insert the previous turn on a fast keypress or late reply', () => {
  for (const waiting of [false, true]) {
    const h = waiting ? createPromptSuggestionsHarness() : predictedComposer();
    if (waiting) h.pressKey();
    const users = h.doc.querySelectorAll('[data-testid="user-message-content"]');
    h.setUserNodes([...users, h.userMessage('追加的消息')]);
    h.setAssistantNodes([]);
    if (waiting) h.win.__ag_on_prompt_suggestion(h.requestLog[0].reqId, { ok: true, suggestion: prediction });
    else h.pressKey();
    assert.equal(h.getInsertedText(), '');
    assert.equal(h.overlayEl?.hidden ?? true, true);
    h.cleanup();
  }
});

test('route changes clear the ghost before accepting keys or requesting from the old React view', () => {
  const h = createPromptSuggestionsHarness();
  const view = h.doc.body.appendChild(h.element());
  view.setAttribute('data-testid', 'conversation-view');
  view.setAttribute('data-cascade-id', 'test-session');
  view.appendChild(h.composer);
  const message = view.appendChild(h.element());
  message.setAttribute('data-testid', 'user-message-content');
  message.textContent = '原会话';
  message.compareDocumentPosition = () => 4;
  const reply = view.appendChild(h.element());
  reply.setAttribute('data-markdown-root', '');
  reply.textContent = '原答复';
  h.advanceTime(450);
  h.win.__ag_on_prompt_suggestion(h.requestLog[0].reqId, { ok: true, suggestion: prediction });
  h.loc.pathname = '/c/test-session/files';
  h.dispatchWin('popstate');
  assertVisible(h);
  h.loc.pathname = '/c/next';
  h.dispatchWin('popstate');
  assert.equal(h.overlayEl?.hidden ?? true, true);
  assert.equal(h.pressKey().defaultPrevented, false);
  h.triggerMutation();
  h.advanceTime(350);
  assert.equal(h.requestLog.length, 1);
  view.setAttribute('data-cascade-id', 'next');
  message.textContent = '新会话';
  reply.textContent = '新答复';
  h.triggerMutation();
  h.advanceTime(350);
  assert.equal(h.requestLog.length, 2);
  assert.equal(h.requestLog[1].lastUser, '新会话');
  h.cleanup();
});

test('older virtualized steps and selection-only Lexical updates retain the same prediction', () => {
  const h = createPromptSuggestionsHarness();
  const messageAt = (step) => ({
    ...h.userMessage('重复的消息'),
    closest: (sel) => sel === '[data-step-index]' ? { getAttribute: () => String(step) } : null
  });
  h.setUserNodes([messageAt(5)]);
  h.advanceTime(450);
  h.setUserNodes([messageAt(1), messageAt(5)]);
  h.triggerMutation();
  h.advanceTime(300);
  assert.equal(h.requestLog.length, 1, 'a changed mounted count cannot duplicate an in-flight request');
  h.win.__ag_on_prompt_suggestion(h.requestLog[0].reqId, { ok: true, suggestion: prediction });
  for (const step of [3, 1, 5]) {
    h.setUserNodes([messageAt(step)]);
    h.editor.onLexicalUpdate({ editorState: h.editor.__lexicalEditor.getEditorState() });
    h.triggerMutation();
    h.advanceTime(300);
    assertVisible(h);
  }
  h.setUserNodes([messageAt(8)]);
  h.setAssistantNodes([]);
  h.triggerMutation();
  h.advanceTime(300);
  assert.equal(h.overlayEl?.hidden ?? true, true);
  h.cleanup();
});

test('the runtime ships pointer-transparent prediction styles when the theme is disabled', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-suggestions-bundle-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const entry of ['core', 'user', 'package.json']) {
    fs.cpSync(path.join(REPO_ROOT, entry), path.join(dir, entry), { recursive: true });
  }
  fs.writeFileSync(path.join(dir, 'user/config.json'), JSON.stringify({
    promptSuggestionsOptIn: true,
    modules: { theme: false, composerBar: false, promptSuggestions: true }
  }));
  const { createBundleController } = await import(pathToFileURL(path.join(dir, 'core/daemon/paths.mjs')));
  const loader = createBundleController();
  loader.rebuildBundleIfNeeded();
  const injected = loader.getState().cachedInjectScript;
  const css = fs.readFileSync(path.join(dir, 'core/styles/32-prompt-suggestions.css'), 'utf8');
  assert.ok(injected.includes(JSON.stringify(css).slice(1, -1)), 'the built bundle must contain the prediction stylesheet');
  assert.match(css, /\.ag-prompt-ghost-overlay\s*\{[^}]*pointer-events:\s*none/);
  assert.match(css, /\.ag-prompt-ghost-kbd\s*\{[^}]*pointer-events:\s*auto/);
  assert.match(css, /\[data-ag-has-suggestion="true"\]\s*>\s*:is\(\[data-lexical-placeholder\]/);
  assert.doesNotMatch(css, /\.surface-composer-card:has\(\[data-ag-has-suggestion/);
});

test('an empty layout frame during focus cannot unlatch a settled suggestion', () => {
  const h = predictedComposer();
  const measure = h.editor.getBoundingClientRect;
  h.editor.getBoundingClientRect = () => ({ width: 0, height: 0 });
  h.dispatchDoc('focusin', { target: h.editor });
  h.triggerMutation();
  h.advanceTime(300);
  h.editor.getBoundingClientRect = measure;
  // Layout can return without any DOM mutation or further user event.
  assertVisible(h);
  assert.equal(h.requestLog.length, 1);
  h.cleanup();
});

test('moving focus from outside into composer preserves prediction across Lexical artificial anchor, empty linebreak, and auto-context updates', () => {
  const h = predictedComposer();

  // 1. 模拟光标从外部（如右侧浏览器面板）移入并点击空输入框：
  //    宿主原生补全与 Lexical 选区锚点插入 { type: "artificial" } + { type: "ghost-text" }，以及空段落占位 { type: "linebreak" }
  h.doc.activeElement = h.doc.body;
  h.editor.focus();
  h.dispatchDoc('focusin', { target: h.editor });
  h.editor.serializedChildren = [{ type: 'linebreak', version: 1 }];
  h.editor.onLexicalUpdate({
    editorState: h.editor.__lexicalEditor.getEditorState(),
    tags: new Set(['skip-scroll-into-view', 'focus'])
  });
  assertVisible(h);

  h.editor.serializedChildren = [
    { type: 'artificial', version: 1 },
    { type: 'ghost-text', text: '宿主原生聚焦补全', version: 1 }
  ];
  h.editor.onLexicalUpdate({
    editorState: h.editor.__lexicalEditor.getEditorState(),
    tags: new Set()
  });
  h.advanceTime(350);
  assertVisible(h);

  // 2. 模拟切换右侧标签页时宿主 auto-context 临时注入自动上下文胶囊并在回到输入框时清空，不得永久销毁已生成的预测
  h.editor.serializedChildren = [
    { type: 'contextScopeItemMention', data: { autoContext: 'true', id: 'browser-tab' }, version: 1 },
    { type: 'text', text: ' ', version: 1 }
  ];
  h.editor.onLexicalUpdate({
    editorState: h.editor.__lexicalEditor.getEditorState(),
    tags: new Set(['auto-context', 'history-merge'])
  });
  assert.equal(h.overlayEl.hidden, true, '存在可见自动上下文胶囊时暂时隐藏浮层防重叠');

  // 回到输入框清空自动上下文胶囊后，原预测提示词立即恢复，无需重发请求
  h.editor.serializedChildren = [{ type: 'artificial', version: 1 }];
  h.editor.onLexicalUpdate({
    editorState: h.editor.__lexicalEditor.getEditorState(),
    tags: new Set(['auto-context', 'history-merge'])
  });
  assertVisible(h);
  assert.equal(h.requestLog.length, 1);

  // 3. 按 Tab 依然可正常一键填入
  assert.equal(h.pressKey({ key: 'Tab', code: 'Tab' }).defaultPrevented, true);
  assert.equal(h.getInsertedText(), prediction);
  h.cleanup();
});

test('virtualized scrollback with duplicate short user messages without data-step-index does not wipe prediction when returning to composer', () => {
  const h = createPromptSuggestionsHarness();
  const makeConnectedMsg = (text, connected = true) => ({
    isConnected: connected,
    innerText: text,
    closest: () => null,
    getBoundingClientRect: () => ({ width: 500, height: 24 }),
    compareDocumentPosition: () => 4
  });
  const olderContinue = makeConnectedMsg('继续', true);
  const latestContinue = makeConnectedMsg('继续', true);
  const latestReply = makeConnectedMsg('已完成重构并通过校验。', true);

  h.setUserNodes([olderContinue, latestContinue]);
  h.setAssistantNodes([latestReply]);
  h.advanceTime(450);
  h.win.__ag_on_prompt_suggestion(h.requestLog[0].reqId, { ok: true, suggestion: prediction });
  assertVisible(h);

  // 模拟用户往上翻阅历史记录：底部最新一轮被虚拟列表卸载，仅剩早先同文“继续”在视口内
  latestContinue.isConnected = false;
  latestReply.isConnected = false;
  h.setUserNodes([olderContinue]);
  h.setAssistantNodes([]);
  h.triggerMutation();
  h.advanceTime(300);
  assertVisible(h);

  // 模拟用户滚回底部将光标移入输入框：最新消息重新挂载，绝不能误判为新发送了一轮消息
  latestContinue.isConnected = true;
  latestReply.isConnected = true;
  h.setUserNodes([olderContinue, latestContinue]);
  h.setAssistantNodes([latestReply]);
  h.dispatchDoc('focusin', { target: h.editor });
  h.triggerMutation();
  h.advanceTime(300);
  assertVisible(h);
  assert.equal(h.requestLog.length, 1);
  h.cleanup();
});

test('214-step virtualized conversation with AgentInputBox Fiber + Redux trajectorySummaries survives scroll-to-bottom mount, unfocused Escape, IME flicker, and cursor focus into composer', () => {
  const h = createPromptSuggestionsHarness();
  let reduxState = {
    trajectorySummaries: {
      summaries: {
        'test-session': { stepCount: 214, status: 1, notFullyIdle: false }
      }
    }
  };
  const fiberProps = {
    cascadeId: 'test-session',
    isRunning: false,
    isCanceling: false,
    isConvoLoading: false,
    canSendWithoutText: false,
    predictionStepCount: 214,
    predictionTurnToken: 'turn-214'
  };
  h.editor.__reactFiber$test = {
    memoizedProps: {},
    return: {
      memoizedProps: fiberProps,
      dependencies: {
        firstContext: {
          memoizedValue: { store: { getState: () => reduxState } },
          next: null
        }
      },
      return: null
    }
  };

  // 1. 生成完成时用户正停留在略靠上的位置（视口仅挂载倒数第二条用户气泡 U_211，最底部 U_213 尚未挂载）
  const u211 = h.userMessage('先梳理 2027 Q1 重点');
  const u213 = h.userMessage('确定最终优先级并准备新版');
  const a214 = h.userMessage('已为你整理好 2027 年核心项目优先级清单。');
  h.setUserNodes([u211]);
  h.setAssistantNodes([a214]);
  h.doc.activeElement = h.doc.body;

  h.advanceTime(450);
  assert.equal(h.requestLog.length, 1);
  h.win.__ag_on_prompt_suggestion(h.requestLog[0].reqId, {
    ok: true,
    suggestion: prediction,
    transient: false
  });
  assertVisible(h);

  // 2. 光标在输入框外部时按 Escape（如关闭弹窗/取消选区），绝不能在全局捕获阶段误杀未聚焦输入框的预测提示
  h.pressKey({ key: 'Escape', code: 'Escape' });
  assertVisible(h);

  // 3. 用户滚到底部并把鼠标移入点击输入框：虚拟列表同时挂载 [u211, u213]，且触发 focusin + 空 compositionstart（macOS 输入法附着）+ isConvoLoading/notFullyIdle 脉冲
  h.setUserNodes([u211, u213]);
  fiberProps.isConvoLoading = true;
  reduxState.trajectorySummaries.summaries['test-session'].notFullyIdle = true;
  h.triggerMutation();
  h.editor.focus();
  h.dispatchDoc('focusin', { target: h.editor });
  h.dispatchDoc('compositionstart', { target: h.editor });
  // 点击聚焦当帧（甚至在 compositionend 之前）绝不能消失哪怕 1 帧！
  assertVisible(h);
  h.dispatchDoc('compositionend', { target: h.editor, data: '' });
  fiberProps.isConvoLoading = false;
  reduxState.trajectorySummaries.summaries['test-session'].notFullyIdle = false;
  h.advanceTime(400);

  // stepCount 仍为 214，预测输入全程 0 帧隐藏，绝不发生“先消失、过 650ms 一会儿才出现”
  assertVisible(h);
  assert.equal(h.requestLog.length, 1);

  // 3b. 模拟切换到别的会话再切回本会话（或悬浮输入框折叠再展开挂载新 editor）：TurnStore 在首帧 0ms 同步直出，无需等待定时器
  h.loc.pathname = '/c/other-session';
  fiberProps.cascadeId = 'other-session';
  reduxState.trajectorySummaries.summaries['other-session'] = { stepCount: 12, status: 1, notFullyIdle: false };
  h.dispatchWin('popstate');
  assert.equal(h.overlayEl.hidden, true);

  h.loc.pathname = '/c/test-session';
  fiberProps.cascadeId = 'test-session';
  h.triggerMutation();
  // 0ms（advanceTime(0) 之前）立即恢复同一轮已生成预测词！
  assertVisible(h);
  assert.equal(h.requestLog.length, 1);

  // 4. 当附件存在（canSendWithoutText = true）时隐藏浮层，移除附件后自动恢复
  fiberProps.canSendWithoutText = true;
  h.triggerMutation();
  h.advanceTime(300);
  assert.equal(h.overlayEl.hidden, true);
  fiberProps.canSendWithoutText = false;
  h.triggerMutation();
  h.advanceTime(300);
  assertVisible(h);

  // 5. 用户输入自己的新消息并按 Enter 提交：立即收起旧预测，绝不回闪上一轮提示词，待 stepCount 推进到 216 后再生成新一轮
  h.editor.textContent = '开始执行第一项';
  h.dispatchDoc('input', { target: h.editor, inputType: 'insertText', data: '项' });
  assert.equal(h.overlayEl.hidden, true);
  h.pressKey({ key: 'Enter', code: 'Enter' });
  // Lexical 提交后先清空草稿，此时即便 Redux 尚未在同帧翻转 isRunning，旧预测也已被消费不会回闪
  h.editor.textContent = '';
  h.dispatchDoc('input', { target: h.editor, inputType: 'deleteContentBackward', data: null });
  assert.equal(h.overlayEl.hidden, true);

  // Redux 进入运行态并在 stepCount: 216 结束新一轮回复
  fiberProps.isRunning = true;
  reduxState.trajectorySummaries.summaries['test-session'] = { stepCount: 215, status: 2, notFullyIdle: true };
  h.triggerMutation();
  h.advanceTime(300);

  fiberProps.isRunning = false;
  fiberProps.predictionStepCount = 216;
  fiberProps.predictionTurnToken = 'turn-216';
  reduxState.trajectorySummaries.summaries['test-session'] = { stepCount: 216, status: 1, notFullyIdle: false };
  h.setAssistantNodes([h.userMessage('第一项已执行完毕。')]);
  h.triggerMutation();
  h.advanceTime(300);
  h.advanceTime(750);
  assert.equal(h.requestLog.length, 2, 'stepCount 推进并稳定后正常生成下一轮预测');

  h.cleanup();
});
