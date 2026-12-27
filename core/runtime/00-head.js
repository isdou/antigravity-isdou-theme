/**
 * antigravity-codex-theme · Browser Runtime Bundle
 * Part 00: Bootstrap, Lifecycle Cleanup, Theme Variables & Stylesheet Injection
 */
((boot) => {
  const IS_SWARM_PLUGIN_FRAME = Boolean(
    window.top !== window &&
      window.location &&
      window.location.protocol === 'plugin:' &&
      /^swarm--/i.test(window.location.hostname || '')
  );
  if (window.top !== window && !IS_SWARM_PLUGIN_FRAME) return;
  if (!boot || typeof boot !== 'object') return;

  const PATCH_VERSION = boot.version || '1.2.0';
  const ENABLED = boot.enabled !== false;
  const CSS_TEXT = boot.cssText || '';
  const CUSTOM_CSS_TEXT = boot.customCss || '';
  const THEME_VARS = boot.themeVars && typeof boot.themeVars === 'object' ? boot.themeVars : {};
  const MODULES = Object.assign(
    {
      theme: true,
      composerBar: true,
      companion: true,
      metrics: true,
      promptSuggestions: false,
      projectHider: true,
      assetLibrary: true,
      filePreview: true,
      skillDex: true,
      worktreeCleaner: true,
      articleStudio: true,
      accountSwitcher: true,
      conversationFork: true,
      folderDrop: true,
      approvalBar: true,
      modelSubagents: true,
      nodeScanner: true,
      quotaResume: true,
      deadlockHealer: true,
      zoomShortcuts: true,
      cdpAutoRelaunch: true,
      customCss: true,
      customJs: true
    },
    boot.modules || {}
  );

  const DEFAULT_PRESET = boot.preset || 'linear-light';
  function isIsdouZhUI() {
    const docLang = String(document.documentElement?.lang || '').trim();
    if (docLang) return /^zh(?:-|_|$)/i.test(docLang);
    const navLang = String(typeof navigator !== 'undefined' ? navigator.language || '' : '').trim();
    return /^zh(?:-|_|$)/i.test(navLang);
  }
  let isdouText = function isdouTextDefault(zh, en) {
    return isIsdouZhUI() ? zh : en;
  };
  const DEFAULT_EXCLUDE_I18N =
    'code, pre, kbd, samp, textarea, input, style, script, noscript, [contenteditable="true"], [data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, .monaco-editor, .monaco-diff-editor, .xterm, [class*="onyx-key"], .prose, .markdown, [class*="chat-message"], [class*="group/file-title"], [data-testid="conversation-row-sidebar"] a[href^="/c/"], [data-testid="conversation-row-sidebar"] span.truncate, [data-testid="conversation-row-history"] a[href^="/c/"], [data-testid="conversation-row-history"] span.truncate, [data-testid="conversation-navigator-turn"], #ag-live-metrics-pill, .ag-live-metrics-pill, #ag-live-metrics-tooltip, #ag-turn-metrics-tooltip, .ag-turn-metrics, .ag-prompt-ghost-overlay, .ag-prompt-ghost-text, .ag-prompt-ghost-kbd, #isdou-effort-seg, #isdou-usage-badge, .isdou-usage-controls, #isdou-usage-popover, #isdou-drop-overlay, #isdou-drop-toast, #isdou-resume-bar, #isdou-auth-banner-actions, #isdou-api-key-mode-bar, #isdou-hidden-projects-btn, #isdou-hidden-projects-popover, [data-testid="isdou-project-hide-item"], [data-testid="isdou-project-icon-set-item"], [data-testid="isdou-project-icon-reset-item"], #isdou-t3-sidebar-header, #isdou-t3-feed-panel, #isdou-t3-sidebar-footer, #isdou-modmgr-backdrop, #isdou-modmgr-modal, #isdou-modmgr-fallback-btn, #isdou-settings-nav-wrap, #isdou-settings-nav-item, #isdou-settings-pane, #isdou-assetlib-sidebar-row, #isdou-assetlib-backdrop, #isdou-assetlib-modal, #isdou-assetlib-lightbox, #isdou-assetlib-mention, #isdou-assetlib-strip, #isdou-assetlib-composer-btn, #isdou-assetlib-img-hover-btn, #isdou-assetlib-pre-hover-btn, .isdou-save-turn-btn, #isdou-skilldex-backdrop, #isdou-skilldex-modal, #isdou-wtc-backdrop, #isdou-wtc-modal, #isdou-as-backdrop, #isdou-as-modal, .isdou-t3-card-top, .isdou-t3-card-bottom, .isdou-t3-inline-meta, .isdou-t3-status-pill, .isdou-fork-btn, #isdou-fork-popover, #isdou-branch-bar, #isdou-branch-menu, [data-testid="isdou-conv-fork-item"], #isdou-companion-layer, #isdou-companion-menu, #isdou-approval-bar, #isdou-subagents-backdrop, #isdou-subagents-modal, #isdou-subagents-composer-btn, #isdou-subagents-picker, #isdou-subagents-mention, #isdou-orchestrator-model-row, #isdou-settings-models-ext-orch, #isdou-orch-composer-pill, #isdou-orch-usage-pop, #isdou-nodescan-backdrop, #isdou-nodescan-modal, #isdou-nodescan-bar, .mm-pet-gallery, #isdou-fp-overlay, #isdou-fp-bar, #isdou-fp-stage';

  const SELECTORS = Object.assign(
    {
      inputBoxId: 'antigravity.agentSidePanelInputBox',
      branchPillInBox:
        '[data-testid="branch-pill-trigger"], [data-testid="project-branch-picker"], [data-testid="project-selector-trigger"], [data-testid="location-selector-trigger"], [aria-label^="Select project"], [aria-label^="选择项目"]',
      homeGreeting: '[data-testid="home-greeting"], [data-testid="home-splash-content"]',
      excludeI18n: DEFAULT_EXCLUDE_I18N
    },
    boot.selectors || {}
  );

  if (Array.isArray(window.__ag_cleanup_fns) && window.__ag_cleanup_fns.length > 0) {
    const prevCleanups = window.__ag_cleanup_fns.splice(0, window.__ag_cleanup_fns.length);
    for (let i = 0; i < prevCleanups.length; i++) {
      try {
        if (typeof prevCleanups[i] === 'function') prevCleanups[i]();
      } catch (e) {}
    }
  }
  window.__ag_cleanup_fns = [];
  if (window.__ag_dcl_handler) {
    try {
      window.removeEventListener('DOMContentLoaded', window.__ag_dcl_handler);
    } catch (e) {}
    window.__ag_dcl_handler = null;
  }
  if (window.__ag_turn_metrics_observer) {
    try {
      window.__ag_turn_metrics_observer.disconnect();
    } catch (e) {}
    window.__ag_turn_metrics_observer = null;
  }

  if (!window.__ag_orig_text_map) {
    window.__ag_orig_text_map = new WeakMap();
  }
  const origTextMap = window.__ag_orig_text_map;

  function restoreAllTranslations(root = document.body) {
    if (!root) return;
    try {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        const rec = origTextMap.get(node);
        if (rec) {
          if (node.nodeValue === rec.lastVal) {
            node.nodeValue = rec.origRaw;
          }
          origTextMap.delete(node);
        }
      }
      const attrNames = ['title', 'placeholder', 'aria-label'];
      const attrEls = root.querySelectorAll
        ? root.querySelectorAll(
            '[data-ag-orig-title], [data-ag-orig-title-last], [data-ag-orig-placeholder], [data-ag-orig-placeholder-last], [data-ag-orig-aria-label], [data-ag-orig-aria-label-last]'
          )
        : [];
      for (let i = 0; i < attrEls.length; i++) {
        const el = attrEls[i];
        for (let j = 0; j < attrNames.length; j++) {
          const attr = attrNames[j];
          const origAttr = 'data-ag-orig-' + attr;
          const lastAttr = origAttr + '-last';
          if (el.hasAttribute(origAttr) || el.hasAttribute(lastAttr)) {
            const savedOrig = el.getAttribute(origAttr);
            const savedLast = el.getAttribute(lastAttr);
            const cur = el.getAttribute(attr);
            if (savedOrig !== null && (savedLast === null || cur === savedLast)) {
              el.setAttribute(attr, savedOrig);
            }
            el.removeAttribute(origAttr);
            el.removeAttribute(lastAttr);
            delete el['__ag_attr_ver_' + attr];
          }
        }
        delete el.__ag_attr_ver;
      }
    } catch (e) {}
  }

  function applyThemeVars(varsObj) {
    const prevKeys = Array.isArray(window.__ag_applied_theme_vars) ? window.__ag_applied_theme_vars : [];
    for (let i = 0; i < prevKeys.length; i++) {
      const k = prevKeys[i];
      document.documentElement.style.removeProperty(k);
      if (document.body) document.body.style.removeProperty(k);
    }
    window.__ag_applied_theme_vars = [];

    const keys = Object.keys(varsObj || {});
    const globalDecls = [];
    const lightDecls = [];
    const darkDecls = [];

    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = varsObj[k];
      if (!k.startsWith('--') || v === null || v === undefined || String(v).trim() === '') continue;
      const cleanVal = String(v).trim().replace(/[;{}]/g, '');
      if (k.startsWith('--ag-dark-')) {
        darkDecls.push(`${k}: ${cleanVal} !important;`);
      } else if (k.startsWith('--ag-')) {
        globalDecls.push(`${k}: ${cleanVal} !important;`);
      } else {
        lightDecls.push(`${k}: ${cleanVal} !important;`);
      }
    }

    let varStyle = document.getElementById('ag-user-theme-vars');
    if (globalDecls.length === 0 && lightDecls.length === 0 && darkDecls.length === 0) {
      if (varStyle) varStyle.remove();
    } else {
      const head = document.head || document.getElementsByTagName('head')[0] || document.documentElement;
      if (!varStyle) {
        varStyle = document.createElement('style');
        varStyle.id = 'ag-user-theme-vars';
      }
      if (head) {
        const customStyleEl = document.getElementById('ag-user-custom-style');
        if (customStyleEl && customStyleEl.parentNode === head) {
          head.insertBefore(varStyle, customStyleEl);
        } else if (varStyle.parentNode !== head) {
          head.appendChild(varStyle);
        }
      }
      const blocks = [];
      if (globalDecls.length > 0) {
        blocks.push(
          `:root, html[data-ag-os]:not([data-ag-disabled]), html[data-ag-os]:not([data-ag-disabled]) body { ${globalDecls.join(' ')} }`
        );
      }
      if (lightDecls.length > 0) {
        blocks.push(
          `html[data-ag-os]:not([data-ag-theme-mode="dark"]):not(:has(> body.dark)), html[data-ag-os]:not([data-ag-theme-mode="dark"]) body:not(.dark) { ${lightDecls.join(' ')} }`
        );
      }
      if (darkDecls.length > 0) {
        blocks.push(
          `html[data-ag-os]:not([data-ag-disabled])[data-ag-theme-mode="dark"], html[data-ag-os]:not([data-ag-disabled])[data-ag-theme-mode="dark"] body, html[data-ag-os]:not([data-ag-disabled]):has(> body.dark), html[data-ag-os]:not([data-ag-disabled]) body.dark { ${darkDecls.join(' ')} }`
        );
      }
      const nextCss = blocks.join('\n');
      if (varStyle.textContent !== nextCss) {
        varStyle.textContent = nextCss;
      }
    }

    if (varsObj && varsObj['--ag-chat-font-size']) {
      document.documentElement.setAttribute('data-ag-custom-font-size', 'true');
    } else {
      document.documentElement.removeAttribute('data-ag-custom-font-size');
    }
  }

  if (!ENABLED) {
    for (const id of ['ag-codex-theme', 'ag-user-theme-vars', 'ag-user-custom-style', 'ag-live-metrics-pill', 'ag-side-metrics-pill', 'ag-live-metrics-tooltip', 'ag-turn-metrics-tooltip', 'isdou-companion-layer', 'isdou-companion-menu', 'isdou-approval-bar', 'isdou-api-key-mode-bar', 'isdou-subagents-backdrop', 'isdou-subagents-composer-btn', 'isdou-subagents-picker', 'isdou-subagents-mention', 'isdou-orchestrator-model-row', 'isdou-settings-models-ext-orch', 'isdou-orch-composer-pill', 'isdou-orch-usage-pop', 'isdou-nodescan-backdrop', 'isdou-nodescan-bar']) {
      const el = document.getElementById(id);
      if (el) el.remove();
    }
    document.querySelectorAll('.ag-turn-metrics, .ag-live-metrics-pill').forEach((el) => el.remove());
    if (window.__ag_native_i18n_bridge?.retryTimer) {
      try { clearTimeout(window.__ag_native_i18n_bridge.retryTimer); } catch {}
      window.__ag_native_i18n_bridge.retryTimer = null;
    }
    if (window.__ag_i18n_observer) {
      try { window.__ag_i18n_observer.disconnect(); } catch (e) {}
      window.__ag_i18n_observer = null;
    }
    if (window.__ag_metrics_ro) {
      try { window.__ag_metrics_ro.disconnect(); } catch (e) {}
      window.__ag_metrics_ro = null;
      window.__ag_metrics_ro_target = null;
      window.__ag_metrics_ro_observed = null;
      window.__ag_last_metrics_layout_sig = '';
    }
    if (window.__ag_metrics_route_watcher) {
      try { clearInterval(window.__ag_metrics_route_watcher); } catch (e) {}
      window.__ag_metrics_route_watcher = null;
    }
    if (window.__ag_pending_wait_timer) {
      try { clearInterval(window.__ag_pending_wait_timer); } catch (e) {}
      window.__ag_pending_wait_timer = null;
    }
    if (window.__ag_live_probe_timer) {
      try { clearInterval(window.__ag_live_probe_timer); } catch (e) {}
      window.__ag_live_probe_timer = null;
    }
    if (window.__ag_theme_mode_observer) {
      try { window.__ag_theme_mode_observer.disconnect(); } catch (e) {}
      window.__ag_theme_mode_observer = null;
    }
    window.__ag_zoom_keydown_fn = null;
    window.__ag_settings_click_fn = null;
    window.__ag_body_ready = false;
    applyThemeVars({});
    for (const attr of ['data-ag-preset', 'data-ag-theme-mode', 'data-ag-page-type', 'data-ag-os', 'data-ag-custom-font-size']) {
      document.documentElement.removeAttribute(attr);
    }
    restoreAllTranslations(document.body);
    if (typeof window.__ag_native_i18n_disable === 'function') {
      try { window.__ag_native_i18n_disable(); } catch (e) {}
    }
    document.getElementById('isdou-disabled-resume-btn')?.remove();
    if (!IS_SWARM_PLUGIN_FRAME && document.body && typeof window.__agConfigRequest === 'function') {
      const btn = document.createElement('button');
      btn.id = 'isdou-disabled-resume-btn';
      btn.type = 'button';
      btn.setAttribute('data-ag-i18n-exclude', 'true');
      btn.textContent = '扩展已暂停 · 恢复';
      btn.style.cssText =
        'position:fixed;bottom:10px;left:12px;z-index:2147483100;height:26px;padding:0 10px;border-radius:7px;border:1px solid rgba(128,132,142,0.28);background:rgba(128,132,142,0.12);backdrop-filter:blur(8px);color:inherit;font:500 11.5px/1 -apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC",sans-serif;cursor:pointer;opacity:0.78;';
      btn.addEventListener('click', () => {
        try {
          window.__agConfigRequest(JSON.stringify({ reqId: 'resume_' + Date.now(), action: 'setGlobalEnabled', value: true }));
        } catch {}
      });
      document.body.appendChild(btn);
      window.__ag_cleanup_fns.push(() => btn.remove());
    }
    window.__ag_patch_version = PATCH_VERSION + '-disabled';
    return;
  }
  document.getElementById('isdou-disabled-resume-btn')?.remove();

  const headTarget = document.head || document.getElementsByTagName('head')[0] || document.documentElement;
  let style = document.getElementById('ag-codex-theme');
  if (!style) {
    style = document.createElement('style');
    style.id = 'ag-codex-theme';
    if (headTarget) headTarget.appendChild(style);
  }
  const nextCssText = CSS_TEXT || '/* antigravity-codex-theme active */';
  if (style && style.textContent !== nextCssText) {
    style.textContent = nextCssText;
  }

  const detectedOs =
    boot.platform || (/Win/i.test(navigator.platform || '') ? 'win32' : /Mac/i.test(navigator.platform || '') ? 'darwin' : 'linux');
  document.documentElement.setAttribute('data-ag-os', detectedOs);
  if (IS_SWARM_PLUGIN_FRAME) {
    document.documentElement.setAttribute('data-ag-page-type', 'plugin');
  }
  if (MODULES.theme !== false) {
    applyThemeVars(THEME_VARS);
  } else {
    applyThemeVars({});
    for (const attr of ['data-ag-preset', 'data-ag-theme-mode', 'data-ag-custom-font-size']) {
      document.documentElement.removeAttribute(attr);
    }
  }

  let userStyle = document.getElementById('ag-user-custom-style');
  if (MODULES.customCss && CUSTOM_CSS_TEXT.trim()) {
    if (!userStyle) {
      userStyle = document.createElement('style');
      userStyle.id = 'ag-user-custom-style';
      if (headTarget) headTarget.appendChild(userStyle);
    }
    if (userStyle.textContent !== CUSTOM_CSS_TEXT) {
      userStyle.textContent = CUSTOM_CSS_TEXT;
    }
  } else if (userStyle) {
    userStyle.remove();
  }

  function ensureStylesAtEndOfHead() {
    const h = document.head || document.getElementsByTagName('head')[0];
    if (!h) return;
    const base = document.getElementById('ag-codex-theme');
    if (!base) return;
    let needsMove = base.parentNode !== h;
    if (!needsMove) {
      for (let sib = base.nextElementSibling; sib; sib = sib.nextElementSibling) {
        if (
          sib.id !== 'ag-user-theme-vars' &&
          sib.id !== 'ag-user-custom-style' &&
          (sib.tagName === 'LINK' || sib.tagName === 'STYLE')
        ) {
          needsMove = true;
          break;
        }
      }
    }
    if (needsMove) {
      for (const id of ['ag-codex-theme', 'ag-user-theme-vars', 'ag-user-custom-style']) {
        const el = document.getElementById(id);
        if (el) h.appendChild(el);
      }
    }
  }
  ensureStylesAtEndOfHead();

  // 扩展插件前端 -> Daemon 统一 RPC 桥（供 user/extensions/<id>/runtime.js 调用）
  if (!IS_SWARM_PLUGIN_FRAME) {
    let extReqSeq = 1;
    const extPendingReqs = new Map();
    window.__ag_on_extension_response = (reqId, payload) => {
      const cb = extPendingReqs.get(String(reqId));
      if (!cb) return;
      extPendingReqs.delete(String(reqId));
      cb(payload);
    };
    window.__agCallExtension = (extId, payload = {}, timeoutMs = 30000) =>
      new Promise((resolve) => {
        if (typeof window.__agExtensionRequest !== 'function') {
          resolve({ ok: false, error: '主题守护进程未连接扩展桥' });
          return;
        }
        const cleanId = String(extId || '').trim();
        if (!cleanId) {
          resolve({ ok: false, error: 'Missing extension id' });
          return;
        }
        const reqId = 'ext_' + Date.now() + '_' + extReqSeq++;
        const timer = setTimeout(() => {
          if (extPendingReqs.has(reqId)) {
            extPendingReqs.delete(reqId);
            resolve({ ok: false, error: '扩展调用超时' });
          }
        }, Math.max(1000, Number(timeoutMs) || 30000));
        extPendingReqs.set(reqId, (res) => {
          clearTimeout(timer);
          resolve(res || { ok: false, error: '空响应' });
        });
        try {
          window.__agExtensionRequest(JSON.stringify({ reqId, extId: cleanId, payload }));
        } catch (err) {
          clearTimeout(timer);
          extPendingReqs.delete(reqId);
          resolve({ ok: false, error: err?.message || '扩展调用失败' });
        }
      });
    window.__ag_cleanup_fns.push(() => {
      extPendingReqs.clear();
      delete window.__agCallExtension;
      delete window.__ag_on_extension_response;
    });
  }

  const SIDEBAR_CONV_ATTR = 'data-isdou-conv-sidebar';
  const SIDEBAR_LANDMARK_SELECTOR =
    '[data-testid="conversation-list-sidebar"], [data-testid="sidebar-navigation-items"], [data-testid="new-conversation-button"], [data-testid="project-header"]';

  /** 判断元素是否为纵向对话侧边栏（严格排除 Windows 顶部横向菜单标题栏、设置侧栏与包含主内容区的根节点） */
  function isConversationSidebarStructure(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.hasAttribute('data-has-browser-hole')) return false;
    if (el.getAttribute('data-testid') === 'settings-sidebar') return false;
    if (el.closest?.('[data-main-content-header="true"]')) return false;
    if (!el.querySelector?.(SIDEBAR_LANDMARK_SELECTOR)) return false;
    if (el.querySelector?.('[data-main-content-header="true"], [data-testid="conversation-view"]')) return false;
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
    if (cs) {
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      if (cs.flexDirection === 'row' || cs.flexDirection === 'row-reverse') return false;
    }
    return true;
  }

  /** 查找当前可见且有效展开的纵向对话侧边栏容器 */
  function findConversationSidebar() {
    if (typeof document === 'undefined') return null;
    const candidates = document.querySelectorAll(
      '.bg-sidebar:not([data-has-browser-hole="true"]):not([data-testid="settings-sidebar"])'
    );
    const winW = typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 1280;
    for (const el of candidates) {
      if (!isConversationSidebarStructure(el)) continue;
      const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
      if (!rect) continue;
      if (rect.height < 120) continue;
      if (rect.width < 120 || rect.width > Math.max(560, winW * 0.65)) continue;
      return el;
    }
    return null;
  }

  /** 查找对话侧边栏内部的滚动列表子节点 */
  function findSidebarScrollArea(sidebarEl) {
    if (!sidebarEl) return null;
    return (
      Array.from(sidebarEl.children).find(
        (ch) =>
          ch.classList?.contains('overflow-y-auto') ||
          ch.querySelector?.('[data-testid="conversation-list-sidebar"], [data-testid="project-header"]')
      ) || null
    );
  }
