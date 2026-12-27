import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

function loadHeadSidebarHelpers(mockEnv) {
  const headSrc = fs.readFileSync(path.join(REPO_ROOT, 'core/runtime/00-head.js'), 'utf8');
  const start = headSrc.indexOf("const SIDEBAR_CONV_ATTR = 'data-isdou-conv-sidebar';");
  assert.ok(start > 0, '未找到 00-head.js 中的侧边栏识别辅助函数');
  const sandbox = {
    window: { innerWidth: mockEnv.innerWidth ?? 1366 },
    document: mockEnv.document,
    getComputedStyle: (el) => el._style || { display: 'flex', visibility: 'visible', flexDirection: 'column' }
  };
  vm.runInNewContext(
    `${headSrc.slice(start)}\nthis.__exports = { isConversationSidebarStructure, findConversationSidebar, findSidebarScrollArea };`,
    sandbox
  );
  return sandbox.__exports;
}

function makeMockEl(opts = {}) {
  const attrs = new Map(Object.entries(opts.attrs || {}));
  const matchesSelectors = new Set(opts.matches || []);
  const descendantSelectors = new Set(opts.descendants || []);
  return {
    nodeType: 1,
    id: opts.id || '',
    _style: opts.style || { display: 'flex', visibility: 'visible', flexDirection: 'column' },
    children: opts.children || [],
    classList: { contains: (cls) => Boolean(opts.classes?.includes(cls)) },
    hasAttribute: (k) => attrs.has(k),
    getAttribute: (k) => (attrs.has(k) ? String(attrs.get(k)) : null),
    closest: (sel) => (opts.closestMatches?.includes(sel) ? {} : null),
    matches: (sel) => matchesSelectors.has(sel),
    querySelector: (sel) => {
      for (const token of sel.split(',').map((s) => s.trim())) {
        if (descendantSelectors.has(token)) return {};
      }
      return null;
    },
    getBoundingClientRect: () => opts.rect || { top: 0, left: 0, width: 256, height: 730, bottom: 730, right: 256 }
  };
}

test('findConversationSidebar ignores Windows horizontal titlebar and full-window shells at 1366x768', () => {
  // 1. 模拟 Windows 顶部横向菜单标题栏（排在 DOM 最前面，带 .bg-sidebar 但横向 36px 高）
  const winTitlebar = makeMockEl({
    style: { display: 'flex', visibility: 'visible', flexDirection: 'row' },
    rect: { top: 0, left: 0, width: 1366, height: 36, bottom: 36, right: 1366 },
    descendants: ['[data-testid="sidebar-navigation-items"]']
  });
  // 2. 模拟包含主内容头部的整窗根节点
  const outerShell = makeMockEl({
    style: { display: 'flex', visibility: 'visible', flexDirection: 'column' },
    rect: { top: 0, left: 0, width: 1366, height: 768, bottom: 768, right: 1366 },
    descendants: ['[data-testid="conversation-list-sidebar"]', '[data-main-content-header="true"]']
  });
  // 3. 模拟系统设置左侧栏
  const settingsSidebar = makeMockEl({
    attrs: { 'data-testid': 'settings-sidebar' },
    rect: { top: 40, left: 40, width: 240, height: 600, bottom: 640, right: 280 },
    descendants: []
  });
  // 4. 真正的纵向对话侧栏
  const realSidebar = makeMockEl({
    style: { display: 'flex', visibility: 'visible', flexDirection: 'column' },
    rect: { top: 36, left: 0, width: 256, height: 732, bottom: 768, right: 256 },
    descendants: ['[data-testid="conversation-list-sidebar"]', '[data-testid="new-conversation-button"]']
  });

  const { findConversationSidebar, isConversationSidebarStructure } = loadHeadSidebarHelpers({
    innerWidth: 1366,
    document: {
      querySelectorAll: () => [winTitlebar, outerShell, settingsSidebar, realSidebar]
    }
  });

  assert.equal(isConversationSidebarStructure(winTitlebar), false);
  assert.equal(isConversationSidebarStructure(outerShell), false);
  assert.equal(isConversationSidebarStructure(settingsSidebar), false);
  assert.equal(isConversationSidebarStructure(realSidebar), true);
  assert.equal(findConversationSidebar(), realSidebar);

  // 折叠后仅剩顶部标题栏时，不得返回标题栏作为挂载目标
  const collapsedHelpers = loadHeadSidebarHelpers({
    innerWidth: 1366,
    document: {
      querySelectorAll: () => [winTitlebar, outerShell]
    }
  });
  assert.equal(collapsedHelpers.findConversationSidebar(), null);
});

test('10-sidebar.css scopes .bg-sidebar rules away from horizontal titlebar strips', () => {
  const css = fs.readFileSync(path.join(REPO_ROOT, 'core/styles/10-sidebar.css'), 'utf8');
  assert.equal(
    /^\s*\.bg-sidebar:not\(\[data-has-browser-hole="true"\]\)\s*,\s*$/m.test(css),
    false,
    '不允许存在未限定侧栏标志的无条件 .bg-sidebar 容器规则'
  );
  assert.equal(
    /body\[data-isdou-t3-sidebar="1"\]\s+\.bg-sidebar:not\(\[data-testid="settings-sidebar"\]\)\s*>/.test(css),
    false,
    '不允许对未限定标志的 .bg-sidebar 直接隐藏或压缩直接子元素'
  );
  assert.ok(css.includes(':not(:has([data-main-content-header="true"], [data-testid="conversation-view"]))'));
});

test('15-topbar.css keeps inset-shell main header transparent without bottom border', () => {
  const topbarCss = fs.readFileSync(path.join(REPO_ROOT, 'core/styles/15-topbar.css'), 'utf8');
  assert.match(
    topbarCss,
    /\.agy-inset-shell\s+\[data-main-content-header="true"\][\s\S]*?\.agy-sheet\[data-sheet-inset\]\s+\[data-main-content-header="true"\][\s\S]*?background-color:\s*transparent\s*!important[\s\S]*?border-bottom:\s*none\s*!important/
  );
  assert.match(
    topbarCss,
    /\.agy-inset-shell:not\(\[data-has-browser-hole="true"\]\)\s*\{[\s\S]*?background-color:\s*var\(--isdou-shell-bg\)\s*!important/,
    'browser-hole 激活时 .agy-inset-shell 不得强制不透明底色遮挡内嵌 WebContentsView'
  );
});

test('rail layout unifies icon rail and conversation drawer on --isdou-shell-bg from top: 0 without browser-hole white strip', () => {
  const sidebarCss = fs.readFileSync(path.join(REPO_ROOT, 'core/styles/10-sidebar.css'), 'utf8');
  assert.match(
    sidebarCss,
    /#isdou-t3-icon-rail\s*\{[\s\S]*?top:\s*0\s*!important[\s\S]*?background-color:\s*var\(--isdou-shell-bg/,
    '左侧图标轨必须从 top: 0 通顶铺设壳体底色，防止 browser-hole 模式露出顶部白条截断'
  );
  assert.match(
    sidebarCss,
    /html\[data-isdou-sidebar-layout="rail"\]\s+\.agy-inset-shell\s+\.bg-sidebar\[data-isdou-conv-sidebar="1"\]\s*\{[\s\S]*?background-color:\s*var\(--isdou-shell-bg\)\s*!important[\s\S]*?border-radius:\s*0\s*!important[\s\S]*?margin-top:\s*0\s*!important/,
    '双栏模式下的会话抽屉必须与图标轨共享 --isdou-shell-bg 且从顶边无缝延伸，不得出现半圆角中间色割裂框'
  );
});
