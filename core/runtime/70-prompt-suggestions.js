/**
 * Part 70: Claude Code-style Prompt Suggestions (Ghost Text + Tab/RightArrow Accept + On-Demand Tab Trigger)
 */
  function cleanupPromptSuggestionsDom() {
    try {
      document.querySelectorAll('.ag-prompt-ghost-overlay').forEach((el) => {
        if (el.parentElement) el.parentElement.removeAttribute('data-ag-has-suggestion');
        el.remove();
      });
      document.querySelectorAll('[data-ag-has-suggestion]').forEach((el) => {
        el.removeAttribute('data-ag-has-suggestion');
      });
    } catch {}
    try {
      delete window.__ag_on_prompt_suggestion;
    } catch {
      window.__ag_on_prompt_suggestion = null;
    }
  }

  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.promptSuggestions) {
    const EDITOR_SELECTOR = '[data-lexical-editor="true"]';
    const COMPOSER_SELECTOR = '[id="antigravity.agentSidePanelInputBox"], .surface-composer, [data-testid="side-question-tab-composer"], [data-testid="agent-input-box"]';
    const SIDE_PANEL_SELECTOR = '[data-testid="side-question-tab-content"], [data-testid="side-question-panel"]';

    function sidePanel(el) {
      return el?.closest?.(SIDE_PANEL_SELECTOR) ||
        el?.closest?.('[data-testid="side-question-tab-composer"], [class*="side-question"]') || null;
    }

    function chatEditor(el) {
      const editor = el?.closest?.(EDITOR_SELECTOR);
      return editor?.closest(COMPOSER_SELECTOR) ? editor : null;
    }

    function visible(el) {
      if (!el?.isConnected || el.hidden || el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    }

    function findEditor(side, includeHidden = false) {
      const candidates = Array.from(document.querySelectorAll(EDITOR_SELECTOR))
        .filter((ed) => chatEditor(ed) && Boolean(sidePanel(ed)) === side);
      return candidates.find(visible) || (includeHidden ? candidates[0] : null) || null;
    }

    const IGNORED_LEXICAL_TYPES = new Set(['ghost-text', 'artificial']);

    function isAutoContextMentionNode(node) {
      return (
        (node?.type === 'contextScopeItemMention' || node?.type === 'beautifulMention') &&
        String(node?.data?.autoContext ?? '') === 'true'
      );
    }

    function draftText(node, { isRoot = false, ignoreAutoContext = false } = {}) {
      if (!node || IGNORED_LEXICAL_TYPES.has(node.type)) return '';
      if (ignoreAutoContext && isAutoContextMentionNode(node)) return '';
      if (Array.isArray(node.children)) {
        if (isRoot) {
          const parts = node.children.map((child) => draftText(child, { isRoot: false, ignoreAutoContext }));
          return parts.length > 1 ? parts.join('\n') : (parts[0] || '');
        }
        const meaningful = node.children.filter(
          (child) => child && !IGNORED_LEXICAL_TYPES.has(child.type) && !(ignoreAutoContext && isAutoContextMentionNode(child))
        );
        // Chromium / Lexical 在聚焦空 contenteditable 时常在单段落内生成占位 <br>（linebreak），不属于用户输入
        if (meaningful.length === 1 && meaningful[0].type === 'linebreak') return '';
        const hasSkippedAutoCtx =
          ignoreAutoContext && node.children.some((child) => isAutoContextMentionNode(child));
        const joined = meaningful.map((child) => draftText(child, { isRoot: false, ignoreAutoContext })).join('');
        // Antigravity auto-context 注入文件胶囊时会附带尾随单空格 gw(" ")，忽略自动上下文时一并剥离空白
        return hasSkippedAutoCtx && !/\S/.test(joined) ? '' : joined;
      }
      if (node.type === 'text' || typeof node.text === 'string') return node.text || '';
      if (node.type === 'linebreak') return '\n';
      if (node.type === 'tab') return '\t';
      // A mention, image or other atomic node is content even without a text label.
      return '\uFFFC';
    }

    const draftCache = new WeakMap();
    const userCommittedCache = new WeakMap();
    function committedDraft(state) {
      if (!state?.toJSON) return null;
      if (draftCache.has(state)) return draftCache.get(state);
      try {
        const root = state.toJSON().root;
        if (!root) return null;
        const text = draftText(root, { isRoot: true, ignoreAutoContext: false }).replace(/^[\u200B-\u200D\uFEFF]+$/, '');
        draftCache.set(state, text);
        return text;
      } catch {
        return null;
      }
    }

    function userCommittedDraft(state) {
      if (!state?.toJSON) return null;
      if (userCommittedCache.has(state)) return userCommittedCache.get(state);
      try {
        const root = state.toJSON().root;
        if (!root) return null;
        const text = draftText(root, { isRoot: true, ignoreAutoContext: true }).replace(/^[\u200B-\u200D\uFEFF]+$/, '');
        userCommittedCache.set(state, text);
        return text;
      } catch {
        return null;
      }
    }

    function readDraft(editor, { ignoreAutoContext = false } = {}) {
      // The host renders its own completion as a Lexical DecoratorNode. Its DOM
      // label is visible text, but the host excludes it from submitted drafts.
      try {
        const state = editor.__lexicalEditor?.getEditorState?.();
        const draft = ignoreAutoContext ? userCommittedDraft(state) : committedDraft(state);
        if (draft !== null) return draft;
      } catch {}
      const copy = editor.cloneNode(true);
      copy
        .querySelectorAll(
          '[data-lexical-placeholder], .ag-prompt-ghost-overlay, [aria-hidden="true"], [data-lexical-decorator-boundary]'
        )
        .forEach((el) => el.remove());
      for (const el of copy.querySelectorAll('[data-lexical-decorator]')) {
        const label = el.firstElementChild;
        const style = label?.style;
        const unselectable = style?.userSelect === 'none' || style?.webkitUserSelect === 'none' ||
          /(?:^|;)\s*(?:-webkit-)?user-select\s*:\s*none\b/i.test(label?.getAttribute('style') || '');
        if (style?.pointerEvents === 'none' && unselectable) el.remove();
        else el.replaceWith('\uFFFC');
      }
      return copy.textContent.replace(/^[\u200B-\u200D\uFEFF]+$/, '');
    }

    function isEditorEmpty(editor) {
      return Boolean(editor && !readDraft(editor));
    }

    function hasUserDraft(editor) {
      return Boolean(editor && readDraft(editor, { ignoreAutoContext: true }));
    }

    let reqSeq = 0;
    function initPaneSuggestions(side) {
      const OVERLAY_CLASS = 'ag-prompt-ghost-overlay';
      const HAS_SUGGESTION_ATTR = 'data-ag-has-suggestion';
      const MANUAL_AUTO_FILL_WINDOW_MS = 6000;
      const INFLIGHT_STALE_MS = 18000;
      const POST_GEN_STABLE_MS = 650;

      let disposed = false;
      let currentSuggestion = '';
      let currentFingerprint = '';
      let currentScopeKey = '';
      let settled = false;
      let inflight = null;
      let pendingTabEditor = null;
      let pendingTabAt = 0;
      let isComposing = false;
      let isAccepting = false;
      let wasGenerating = false;
      let postGenQuietUntil = 0;
      let retryCooldownUntil = 0;
      let scanTimer = null;
      let scanTimerDueAt = 0;
      let ownedEditor = null;
      let boundLexical = null;
      let unsubscribeDraft = null;
      let scopePath = '';
      let scopeCid = '';
      let overlay = null;
      let overlayHost = null;
      let lastUserNode = null;
      let lastUserStep = null;
      let lastAssistantNode = null;
      const localCache = new Map();
      const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
        if (currentSuggestion || pendingTabEditor) syncOverlay();
        scheduleTick(60);
      });

      function getTargetEditor() {
        if (!visible(ownedEditor) || !chatEditor(ownedEditor) || Boolean(sidePanel(ownedEditor)) !== side) {
          // Keep the semantic owner during a zero-sized layout frame. Its DOM
          // wrapper clips or hides the overlay naturally until layout returns.
          const next = findEditor(side, true);
          if (ownedEditor !== next) {
            if (ownedEditor) resizeObserver?.unobserve(ownedEditor);
            ownedEditor = next;
            if (next) resizeObserver?.observe(next);
          }
        }
        const lex = ownedEditor?.__lexicalEditor;
        if (lex !== boundLexical) {
          unsubscribeDraft?.();
          boundLexical = lex;
          // Lexical can consume beforeinput and commit without a native input
          // event. Observe every committed draft, including a type/delete pair
          // that finishes before the next DOM scan.
          unsubscribeDraft = lex?.registerUpdateListener?.(({ editorState, tags }) => {
            if (isComposing || isAccepting || (!currentSuggestion && !inflight)) return;
            if (tags?.has?.('auto-context') && !userCommittedDraft(editorState)) {
              syncOverlay();
              return;
            }
            if (userCommittedDraft(editorState)) dismiss();
            else if (currentSuggestion || pendingTabEditor) syncOverlay();
          });
        }
        return ownedEditor;
      }

      function getScopeRoot(editor) {
        return sidePanel(editor) || editor.closest('[data-testid="conversation-view"]') || document;
      }

      function isGenerating(editor) {
        const box = editor.closest(COMPOSER_SELECTOR);
        const stop = 'button[data-testid="input-cancel-button"], button[data-tooltip-id="input-send-button-cancel-tooltip"]';
        return Array.from(box.querySelectorAll(stop)).some((button) => {
          if (button.disabled || !visible(button)) return false;
          return button.checkVisibility
            ? button.checkVisibility({ opacityProperty: true, visibilityProperty: true })
            : getComputedStyle(button).opacity !== '0';
        });
      }

      function isVisibleOpenPopup(el) {
        if (!el || el.hidden) return false;
        if (el.getAttribute && (el.getAttribute('aria-hidden') === 'true' || el.getAttribute('data-state') === 'closed')) {
          return false;
        }
        // 忽略空的 Typeahead / Portal 占位容器（例如 Lexical 常驻的空 div[role="listbox"]）
        const hasInteractiveOrText = Boolean(
          (el.textContent && el.textContent.trim().length > 0) ||
            (typeof el.querySelector === 'function' &&
              el.querySelector(
                '[role="option"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], input, textarea, button, li, a'
              ))
        );
        if (!hasInteractiveOrText) return false;
        const rect = el.getBoundingClientRect();
        if (rect.width < 12 || rect.height < 12) return false;
        if (typeof getComputedStyle === 'function') {
          const cs = getComputedStyle(el);
          if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') <= 0)) {
            return false;
          }
        }
        return true;
      }

      function hasOpenPopupMenu() {
        const menus = document.querySelectorAll(
          '[role="listbox"], [role="menu"], .agy-fastpick, #isdou-assetlib-mention'
        );
        for (const m of menus) {
          if (isVisibleOpenPopup(m)) return true;
        }
        return false;
      }

      function isNonChatEditableFocused(activeEl) {
        if (!activeEl) return false;
        if (activeEl.closest && activeEl.closest('[role="dialog"], [role="menu"], [role="listbox"], .agy-fastpick')) {
          return true;
        }
        const tag = activeEl.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
        return Boolean(activeEl.isContentEditable && !chatEditor(activeEl));
      }

      function hashText(str) {
        let h = 2166136261;
        for (let i = 0; i < str.length; i++) {
          h ^= str.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        return (h >>> 0).toString(36);
      }

      function getEditorScopeKey(editor) {
        const path = location.pathname || '';
        const routeId = path.match(/\/c\/([^/]+)/)?.[1];
        const root = getScopeRoot(editor);
        const view = side ? root.querySelector('[data-testid="side-question-tab-conversation"]') :
          editor.closest('[data-testid="conversation-view"]');
        const viewId = view?.getAttribute('data-cascade-id');
        if (!side && routeId) {
          // pushState can run before React replaces the previous conversation.
          if (viewId && viewId !== 'conversation' && viewId !== routeId) return '';
          return 'main|' + routeId;
        }
        // A wrapper can be briefly absent during reconciliation. A mounted side
        // draft, in contrast, explicitly has no cascade id.
        if ((routeId || path) !== scopePath || view) scopeCid = viewId || '';
        scopePath = routeId || path;
        return JSON.stringify([side, scopePath, scopeCid]);
      }

      function getUserNodes(editor) {
        const root = getScopeRoot(editor);
        const visibleUsers = (selector) => Array.from(root.querySelectorAll(selector)).filter(
          (el) => Boolean(sidePanel(el)) === side && el.getBoundingClientRect().height > 0
        );
        const primary = visibleUsers('[data-testid="user-message-content"]');
        return primary.length ? primary : visibleUsers('.agy-user-bubble');
      }

      function userStep(node) {
        const index = node?.closest('[data-step-index]')?.getAttribute('data-step-index');
        return index != null && /^\d+$/.test(index) ? Number(index) : null;
      }

      function observeUserTurn(nodes, scopeKey, editor = ownedEditor) {
        const latest = nodes.at(-1);
        if (!latest) return;
        const step = userStep(latest);
        if (latest === lastUserNode && step === lastUserStep) return false;
        // Virtualization can temporarily remove the latest message or show an
        // older slice. Only a higher step or a witnessed append proves a new turn.
        if (step !== null && lastUserStep !== null && step < lastUserStep) return;
        const appended = latest !== lastUserNode && (nodes.includes(lastUserNode) ||
          (lastAssistantNode?.isConnected &&
           Boolean(lastAssistantNode.compareDocumentPosition(latest) & Node.DOCUMENT_POSITION_FOLLOWING)));
        const advanced = step !== null && lastUserStep !== null ? step > lastUserStep : appended;
        if (advanced) {
          resetConversationState(scopeKey);
          hideOverlay();
        }
        let remountedSameLatest = false;
        if (!advanced && !lastUserNode?.isConnected && latest.innerText === lastUserNode?.innerText) {
          if (lastAssistantNode?.isConnected) {
            remountedSameLatest = Boolean(
              latest.compareDocumentPosition(lastAssistantNode) & Node.DOCUMENT_POSITION_FOLLOWING
            );
          } else if (currentFingerprint && editor) {
            const turn = extractLatestTurn(editor, nodes);
            if (turn && turn.fingerprint === currentFingerprint) {
              remountedSameLatest = true;
              lastAssistantNode = turn.assistantNode;
            }
          }
        }
        if (!lastUserNode || advanced || step !== null || remountedSameLatest) {
          lastUserNode = latest;
          lastUserStep = step ?? lastUserStep;
        }
        return Boolean(advanced);
      }

      function extractLatestTurn(editor, userNodes = getUserNodes(editor)) {
        const scopeRoot = getScopeRoot(editor);
        const assistantNodes = Array.from(scopeRoot.querySelectorAll('[data-markdown-root]')).filter((el) => {
          if (Boolean(sidePanel(el)) !== side) return false;
          if (
            el.closest(
              '[data-testid="user-message-content"], .agy-user-bubble, [data-lexical-editor="true"], [data-testid*="thought"], [class*="thought"], details:not([open])'
            )
          ) {
            return false;
          }
          return el.getBoundingClientRect().height > 0 && (el.innerText || '').trim().length > 0;
        });

        if (assistantNodes.length === 0) return null;

        const lastUserEl = userNodes.length > 0 ? userNodes[userNodes.length - 1] : null;
        const postUserAssistant = lastUserEl
          ? assistantNodes.filter((el) => Boolean(lastUserEl.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))
          : [assistantNodes[assistantNodes.length - 1]];

        if (postUserAssistant.length === 0) return null;

        const lastAssistantFull = postUserAssistant
          .map((el) => (el.innerText || '').trim())
          .filter(Boolean)
          .join('\n\n')
          .trim();
        const lastUser = lastUserEl ? (lastUserEl.innerText || '').trim() : '';
        if (!lastAssistantFull) return null;

        // Keep the turn identity independent of the currently focused control or window title.
        const scopeKey = getEditorScopeKey(editor);
        const stableTurnSig = lastUser
          ? `${userStep(lastUserEl) ?? userNodes.length}|${lastUser.slice(-200)}`
          : `0|${lastAssistantFull.slice(0, 160)}`;
        const fingerprint = `${hashText(scopeKey)}_${hashText(stableTurnSig)}`;
        return {
          scopeKey,
          fingerprint,
          userNode: lastUserEl,
          assistantNode: postUserAssistant.at(-1),
          lastUser: lastUser.slice(-600),
          lastAssistant: lastAssistantFull.slice(-1400)
        };
      }

      function clearPendingTabState() {
        pendingTabEditor = null;
        pendingTabAt = 0;
      }

      function resetConversationState(nextScopeKey = '') {
        currentSuggestion = '';
        currentFingerprint = '';
        lastUserNode = null;
        lastUserStep = null;
        lastAssistantNode = null;
        inflight = null;
        settled = false;
        retryCooldownUntil = 0;
        currentScopeKey = nextScopeKey;
        clearPendingTabState();
      }

      function onReply(reqId, payload) {
        if (disposed || !reqId || reqId !== inflight?.id) return;
        const editor = getTargetEditor();
        if (editor && observeUserTurn(getUserNodes(editor), getEditorScopeKey(editor))) return;
        const { fingerprint: fp, scopeKey: reqScope } = inflight;
        const tabEditor = pendingTabEditor;
        const tabAt = pendingTabAt;

        inflight = null;
        clearPendingTabState();

        if (reqScope !== currentScopeKey || (editor && reqScope !== getEditorScopeKey(editor))) {
          syncOverlay();
          return;
        }
        if (editor && (isGenerating(editor) || hasUserDraft(editor))) {
          dismiss();
          return;
        }

        const transient = Boolean(payload && payload.transient);
        const text =
          payload && payload.ok && payload.suggestion ? String(payload.suggestion).trim() : '';

        if (!transient) {
          settled = true;
          retryCooldownUntil = 0;
          currentFingerprint = fp;
          currentSuggestion = text;
        } else {
          // 瞬态失败（超时/网络抖动）后不再因 DOM 变动自动重复消耗配额，仅允许用户主动按 Tab 手动重试
          retryCooldownUntil = Infinity;
        }

        if (
          text &&
          tabEditor &&
          visible(editor) && (tabEditor === editor || !tabEditor.isConnected) &&
          !isComposing &&
          (!chatEditor(document.activeElement) || chatEditor(document.activeElement) === editor) &&
          Date.now() - tabAt <= MANUAL_AUTO_FILL_WINDOW_MS &&
          !isNonChatEditableFocused(document.activeElement)
        ) {
          if (acceptSuggestion(editor)) return;
        }

        syncOverlay();
      }

      function getFiber(el) {
        if (!el) return null;
        const fk = Object.keys(el).find(
          (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
        );
        return fk ? el[fk] : null;
      }

      function findLsClient() {
        const anchors = [
          document.querySelector('.surface-composer'),
          document.querySelector('[data-testid="model-selector-trigger"]'),
          document.getElementById('root')?.firstElementChild,
          document.getElementById('root')
        ];
        for (const anchor of anchors) {
          let cur = getFiber(anchor);
          for (let i = 0; i < 80 && cur; i++, cur = cur.return) {
            let dep = cur.dependencies?.firstContext;
            while (dep) {
              const ls = dep.memoizedValue?.core?.authService?._lsClient;
              if (ls && typeof ls.getModelResponse === 'function') {
                return ls;
              }
              dep = dep.next;
            }
          }
        }
        return null;
      }

      function resolveSuggestModelId() {
        const btn = document.querySelector('[data-testid="model-selector-trigger"]');
        let cur = getFiber(btn);
        let opts = null;
        let selectedVal = 0;
        for (let i = 0; i < 40 && cur; i++, cur = cur.return) {
          const p = cur.memoizedProps;
          if (p && Array.isArray(p.modelOptions)) {
            opts = p.modelOptions;
            selectedVal = Number(p.selectedModel?.value) || 0;
            break;
          }
        }
        if (Array.isArray(opts) && opts.length > 0) {
          const isUsable = (o) => {
            if (!o || o.disabled || !o.value) return false;
            const frac = o.quotaInfo?.remainingFraction ?? o.quotaInfo?.remaining;
            return frac === undefined || frac > 0;
          };
          const pick =
            opts.find((o) => isUsable(o) && /gemini-3\.8-flash-low/i.test(String(o.modelId || ''))) ||
            opts.find((o) => isUsable(o) && /3\.8\s*flash.*low/i.test(String(o.label || ''))) ||
            opts.find(
              (o) =>
                isUsable(o) &&
                /flash/i.test(String(o.modelId || o.label || '')) &&
                /\blow\b/i.test(String(o.modelId || o.label || ''))
            ) ||
            opts.find(
              (o) =>
                isUsable(o) &&
                /flash|hydrogen/i.test(String(o.modelId || o.label || '')) &&
                /\blow\b/i.test(String(o.modelId || o.label || ''))
            ) ||
            opts.find((o) => isUsable(o) && /\blow\b/i.test(String(o.modelId || o.label || ''))) ||
            opts.find((o) => isUsable(o));
          if (pick && Number(pick.value) > 0) return Number(pick.value);
        }
        return selectedVal > 0 ? selectedVal : 1320;
      }

      function cleanSuggestionText(raw) {
        if (!raw) return '';
        let text = String(raw)
          .replace(/```[\s\S]*?```/g, '')
          .split(/\r?\n/)
          .map((s) => s.trim())
          .find(Boolean);
        if (!text) return '';
        text = text
          .replace(/^["'“”‘’`⟫>:\-\s]+/, '')
          .replace(/["'“”‘’`]+$/, '')
          .trim();
        if (!text || /^none$/i.test(text) || /^无$/i.test(text) || text.length < 2 || text.length > 60) {
          return '';
        }
        return text;
      }

      function requestSuggestion(turn, { force = false, autoAcceptEditor = null } = {}) {
        if (!turn || !turn.fingerprint) return;

        if (inflight && Date.now() - inflight.startedAt > INFLIGHT_STALE_MS) {
          inflight = null;
          clearPendingTabState();
        }

        if (inflight?.scopeKey === turn.scopeKey) {
          if (force && autoAcceptEditor) {
            pendingTabEditor = autoAcceptEditor;
            pendingTabAt = Date.now();
            syncOverlay();
          }
          return;
        }

        if (settled || (!force && Date.now() < retryCooldownUntil)) return;
        if (autoAcceptEditor) {
          pendingTabEditor = autoAcceptEditor;
          pendingTabAt = Date.now();
        }
        const reqId = `ps-${Date.now()}-${++reqSeq}`;
        inflight = { id: reqId, fingerprint: turn.fingerprint, scopeKey: turn.scopeKey, startedAt: Date.now() };
        currentScopeKey = turn.scopeKey || '';
        lastUserNode = turn.userNode;
        lastAssistantNode = turn.assistantNode;
        lastUserStep = userStep(lastUserNode);

        if (localCache.has(turn.fingerprint)) {
          const cached = localCache.get(turn.fingerprint);
          if (cached || !force) {
            Promise.resolve().then(() => {
              window.__ag_on_prompt_suggestion?.(reqId, {
                ok: true,
                suggestion: cached,
                transient: false
              });
            });
            return;
          }
        }

        const ls = findLsClient();
        if (ls) {
          const lead = force
            ? '用户刚按下 Tab 请求提示，请结合以下刚结束的对话片段，务必给出最贴切、最顺手的一句简短后续指令（4~28字，直接输出句子本身，不要引号、解释或换行，尽量不要输出 NONE）：'
            : '你是一个聊天输入框的「下一句提示词预测器」。请站在用户视角，结合以下刚结束的对话片段，输出用户下一步最可能发出的一句简短中文指令（4~28字，直接输出句子本身，不要引号、解释或换行；仅当对话彻底结束无后续动作时输出 NONE）：';
          const prompt = [
            lead,
            turn.lastUser ? `用户：${turn.lastUser}` : '',
            `助手：${turn.lastAssistant}`
          ]
            .filter(Boolean)
            .join('\n');
          const modelVal = resolveSuggestModelId();
          if (force) syncOverlay();
          ls.getModelResponse({ prompt, model: modelVal }, { timeoutMs: 12000 })
            .then((res) => {
              if (disposed || reqId !== inflight?.id) return;
              const suggestion = cleanSuggestionText(res?.response || '');
              if (turn.fingerprint) {
                if (localCache.size >= 80) {
                  localCache.delete(localCache.keys().next().value);
                }
                localCache.set(turn.fingerprint, suggestion);
              }
              window.__ag_on_prompt_suggestion?.(reqId, {
                ok: true,
                suggestion,
                transient: false
              });
            })
            .catch(() => {
              if (disposed || reqId !== inflight?.id) return;
              window.__ag_on_prompt_suggestion?.(reqId, {
                ok: false,
                suggestion: '',
                transient: true
              });
            });
          return;
        }

        if (typeof window.__agRequestPromptSuggestion !== 'function') {
          inflight = null;
          clearPendingTabState();
          return;
        }

        try {
          window.__agRequestPromptSuggestion(
            JSON.stringify({
              reqId,
              fingerprint: turn.fingerprint,
              lastUser: turn.lastUser,
              lastAssistant: turn.lastAssistant,
              force: Boolean(force)
            })
          );
          if (force) syncOverlay();
        } catch {
          inflight = null;
          clearPendingTabState();
        }
      }

      function moveCaretToEnd(editor) {
        try {
          const sel = window.getSelection();
          if (!sel) return;
          const range = document.createRange();
          const target = editor.querySelector('p') || editor;
          range.selectNodeContents(target);
          range.collapse(false);
          sel.removeAllRanges();
          sel.addRange(range);
        } catch {}
      }

      function findLexicalCommand(lex, typeName) {
        if (!lex || !lex._commands || typeof lex._commands.keys !== 'function') return null;
        try {
          for (const key of lex._commands.keys()) {
            if (key && key.type === typeName) return key;
          }
        } catch {}
        return null;
      }

      function insertTextIntoLexical(editor, text, isCurrent, onDone) {
        isAccepting = true;
        const finish = () => {
          const inserted = isCurrent() && readDraft(editor) === text;
          isAccepting = false;
          if (inserted) moveCaretToEnd(editor);
          onDone(inserted);
        };
        // Every fallback crosses a render boundary. A new draft, a remount or
        // navigation can invalidate the original empty editor during that frame.
        const whileEmpty = (fn) => {
          if (isCurrent() && isEditorEmpty(editor)) fn();
          else finish();
        };
        const afterCommit = (fn) => requestAnimationFrame(() => setTimeout(fn, 0));
        const fallback = () => whileEmpty(() => {
          editor.focus();
          moveCaretToEnd(editor);
          let handled = false;
          try {
            const event = new InputEvent('beforeinput', {
              inputType: 'insertText', data: text, bubbles: true, cancelable: true
            });
            editor.dispatchEvent(event);
            handled = event.defaultPrevented;
          } catch {}
          afterCommit(() => whileEmpty(() => {
            if (!handled) {
              try { document.execCommand('insertText', false, text); } catch {}
            }
            requestAnimationFrame(() => whileEmpty(() => {
              try {
                const dt = new DataTransfer();
                dt.setData('text/plain', text);
                editor.dispatchEvent(new ClipboardEvent('paste', {
                  clipboardData: dt, bubbles: true, cancelable: true
                }));
              } catch {}
              afterCommit(finish);
            }));
          }));
        });

        const lex = editor.__lexicalEditor;
        const command = findLexicalCommand(lex, 'CONTROLLED_TEXT_INSERTION_COMMAND');
        if (command && typeof lex.focus === 'function' && typeof lex.dispatchCommand === 'function') {
          editor.focus();
          try { lex.focus(undefined, { defaultSelection: 'rootEnd' }); } catch {}
          requestAnimationFrame(() => whileEmpty(() => {
            try { lex.dispatchCommand(command, text); } catch {}
            afterCommit(fallback);
          }));
        } else {
          fallback();
        }
      }

      function createOverlay() {
        const el = document.createElement('div');
        el.className = OVERLAY_CLASS;
        const text = document.createElement('div');
        text.className = 'ag-prompt-ghost-text';
        const kbd = document.createElement('kbd');
        kbd.className = 'ag-prompt-ghost-kbd';
        const keepFocus = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
        kbd.addEventListener('pointerdown', keepFocus);
        kbd.addEventListener('mousedown', keepFocus);
        kbd.addEventListener('click', (ev) => {
          keepFocus(ev);
          if (el.classList.contains('is-loading')) dismiss();
          else acceptSuggestion(getTargetEditor());
        });
        el.appendChild(text);
        el.appendChild(kbd);
        return el;
      }

      function hideOverlay() {
        if (overlay && !overlay.hidden) overlay.hidden = true;
        if (overlayHost) overlayHost.removeAttribute(HAS_SUGGESTION_ATTR);
        overlayHost = null;
      }

      function syncOverlay() {
        if (disposed) return;
        const editor = getTargetEditor();
        const loading = !currentSuggestion && Boolean(pendingTabEditor);
        if ((!currentSuggestion && !loading) || !editor || getEditorScopeKey(editor) !== currentScopeKey ||
            isGenerating(editor) || !isEditorEmpty(editor)) {
          hideOverlay();
          return;
        }
        const host = editor.parentElement;
        if (overlayHost && overlayHost !== host) overlayHost.removeAttribute(HAS_SUGGESTION_ATTR);
        overlayHost = host;
        overlay ??= createOverlay();
        if (overlay.parentElement !== host) host.appendChild(overlay);
        const cs = getComputedStyle(editor);
        for (const prop of ['paddingTop', 'paddingLeft', 'paddingRight', 'fontSize', 'lineHeight']) {
          if (overlay.style[prop] !== cs[prop]) overlay.style[prop] = cs[prop];
        }
        const text = overlay.querySelector('.ag-prompt-ghost-text');
        const kbd = overlay.querySelector('.ag-prompt-ghost-kbd');
        const label = loading ? '正在生成下一句提示…' : currentSuggestion;
        const key = loading ? 'Esc' : 'Tab';
        const title = loading ? '取消等待提示' : '按 Tab 或 → 填入预测输入';
        if (text.textContent !== label) text.textContent = label;
        if (kbd.textContent !== key) kbd.textContent = key;
        if (kbd.title !== title) kbd.title = title;
        overlay.classList.toggle('is-loading', loading);
        if (overlay.hidden) overlay.hidden = false;
        if (host.getAttribute(HAS_SUGGESTION_ATTR) !== 'true') host.setAttribute(HAS_SUGGESTION_ATTR, 'true');
      }

      function dismiss() {
        settled = true;
        currentSuggestion = '';
        inflight = null;
        clearPendingTabState();
        hideOverlay();
      }

      function acceptSuggestion(editor) {
        if (!editor || observeUserTurn(getUserNodes(editor), getEditorScopeKey(editor))) return false;
        const text = currentSuggestion;
        const fp = currentFingerprint;
        const scope = currentScopeKey;
        const isCurrent = () => !disposed && editor.isConnected && editor === getTargetEditor() &&
          scope === getEditorScopeKey(editor) && currentFingerprint === fp && currentSuggestion === text &&
          !isGenerating(editor);
        if (!text || isAccepting || !isCurrent() || !isEditorEmpty(editor)) return false;
        clearPendingTabState();
        insertTextIntoLexical(editor, text, isCurrent, (inserted) => {
          if (inserted || (isCurrent() && !isEditorEmpty(editor))) dismiss();
          else syncOverlay();
        });
        return true;
      }

      function tick() {
        if (disposed) return;
        const editor = getTargetEditor();
        if (!editor) {
          hideOverlay();
          return;
        }
        const scope = getEditorScopeKey(editor);
        if (scope !== currentScopeKey) {
          hideOverlay();
          resetConversationState(scope);
          wasGenerating = false;
          postGenQuietUntil = 0;
        }
        if (!scope) return;
        if (isGenerating(editor)) {
          if (!wasGenerating) {
            wasGenerating = true;
            postGenQuietUntil = 0;
            resetConversationState(scope);
            hideOverlay();
          }
          return;
        }
        if (wasGenerating) {
          wasGenerating = false;
          postGenQuietUntil = Date.now() + POST_GEN_STABLE_MS;
          scheduleTick(POST_GEN_STABLE_MS + 30, { forceReschedule: true });
          return;
        }
        if (Date.now() < postGenQuietUntil) {
          scheduleTick(postGenQuietUntil - Date.now() + 20, { forceReschedule: true });
          return;
        }
        postGenQuietUntil = 0;
        const users = getUserNodes(editor);
        observeUserTurn(users, scope);
        if ((currentSuggestion || inflight) && !isComposing && !isAccepting && hasUserDraft(editor)) {
          dismiss();
          return;
        }
        if (!settled && !isComposing && visible(editor) && activePane() === pane && isEditorEmpty(editor)) {
          const turn = extractLatestTurn(editor, users);
          if (turn) requestSuggestion(turn);
        }
        syncOverlay();
      }

      function scheduleTick(delayMs = 260, { forceReschedule = false } = {}) {
        if (disposed) return;
        const now = Date.now();
        const minRemain = postGenQuietUntil > now ? postGenQuietUntil - now + 20 : 0;
        const waitMs = Math.max(delayMs, minRemain);
        const targetDueAt = now + waitMs;
        // 已有未到期定时器且满足稳定期要求时直接复用，避免高频 DOM 变动把定时器饿死或提前打断稳定期
        if (scanTimer && !forceReschedule && scanTimerDueAt >= postGenQuietUntil) {
          return;
        }
        if (scanTimer) clearTimeout(scanTimer);
        scanTimerDueAt = targetDueAt;
        scanTimer = setTimeout(() => {
          scanTimer = null;
          scanTimerDueAt = 0;
          tick();
        }, waitMs);
      }

      function onKeyDown(e) {
        if (disposed) return;
        const isTab = e.key === 'Tab' || e.code === 'Tab';
        const isRight = e.key === 'ArrowRight';
        if (e.isComposing || e.keyCode === 229 || isNonChatEditableFocused(document.activeElement)) return;
        const focusedEditor = chatEditor(document.activeElement);
        const targetEditor = getTargetEditor();
        if (!visible(targetEditor) || (focusedEditor && focusedEditor !== targetEditor)) return;
        if (isComposing) {
          // Some IMEs omit compositionend. An empty draft and a non-IME key recover.
          if (!isEditorEmpty(targetEditor)) return;
          isComposing = false;
        }
        const editorScopeKey = getEditorScopeKey(targetEditor);
        if (!editorScopeKey || (currentScopeKey && editorScopeKey !== currentScopeKey)) {
          tick();
          return;
        }
        if (e.key === 'Escape') {
          if (currentSuggestion || inflight) dismiss();
          return;
        }
        if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
        if (hasOpenPopupMenu()) return;
        if (!isEditorEmpty(targetEditor) || isGenerating(targetEditor)) return;
        if (isRight && !focusedEditor) return;

        if (currentSuggestion) {
          if (isAccepting || acceptSuggestion(targetEditor)) {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation?.();
          }
          return;
        }

        // 若本轮唯一一次自动预测仍在请求中，按 Tab 拦截焦点跳转并等其返回后自动填入（不重发第二句）
        if (isTab && focusedEditor) {
          if (inflight?.scopeKey === editorScopeKey) {
            e.preventDefault();
            e.stopPropagation();
            if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
            pendingTabEditor = focusedEditor;
            pendingTabAt = Date.now();
            syncOverlay();
            return;
          }
          // 仅在本轮尚未锁定（尚未生成/采纳/关闭）时允许按 Tab 触发一次预测
          if (!settled) {
            const turn = extractLatestTurn(focusedEditor);
            if (!turn) return;
            e.preventDefault();
            e.stopPropagation();
            if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
            requestSuggestion(turn, { force: true, autoAcceptEditor: focusedEditor });
          }
        }
      }

      function onMutation() {
        // Mutation observers run before paint. Rebind a surviving prediction in
        // the same frame as a React replacement, without waiting for the scan timer.
        if (ownedEditor?.isConnected && currentScopeKey && getEditorScopeKey(ownedEditor) !== currentScopeKey) {
          tick();
          return;
        }
        if ((currentSuggestion || pendingTabEditor) &&
            (!ownedEditor?.isConnected || !overlay?.isConnected || overlay.parentElement !== ownedEditor.parentElement)) {
          syncOverlay();
        }
        scheduleTick(260);
      }

      function onInput(ev) {
        if (isAccepting || isComposing || ev.isComposing || (!currentSuggestion && !inflight)) return;
        if ((ev.data && (ev.type === 'compositionend' || ev.inputType?.startsWith('insert'))) ||
            hasUserDraft(ownedEditor)) dismiss();
        else scheduleTick(60);
      }

      const pane = {
        onReply, onKeyDown, onMutation,
        onNavigation() {
          if (currentScopeKey && (!ownedEditor?.isConnected || getEditorScopeKey(ownedEditor) !== currentScopeKey)) {
            resetConversationState();
            wasGenerating = false;
            postGenQuietUntil = 0;
            isComposing = false;
            hideOverlay();
          }
          scheduleTick(60, { forceReschedule: true });
        },
        onEvent(ev) {
          if (chatEditor(ev.target) !== getTargetEditor()) return;
          switch (ev.type) {
            case 'focusin':
              syncOverlay();
              scheduleTick(60);
              break;
            case 'compositionstart':
              isComposing = true;
              clearPendingTabState();
              syncOverlay();
              break;
            case 'compositionend':
              isComposing = false;
              if (ev.data) onInput(ev);
              else scheduleTick(0);
              break;
            case 'input': onInput(ev); break;
          }
        },
        onBlur() { isComposing = false; },
        onAccountSwitched() {
          resetConversationState();
          wasGenerating = false;
          postGenQuietUntil = 0;
          localCache.clear();
          hideOverlay();
          scheduleTick(450);
        },
        dispose() {
          disposed = true;
          unsubscribeDraft?.();
          resizeObserver?.disconnect();
          if (scanTimer) clearTimeout(scanTimer);
          hideOverlay();
          overlay?.remove();
        }
      };
      scheduleTick(400);
      return pane;
    }

    const main = initPaneSuggestions(false);
    const side = initPaneSuggestions(true);
    function activePane() {
      const focused = chatEditor(document.activeElement);
      if (sidePanel(document.activeElement)) return side;
      if (focused) return main;
      return findEditor(false) ? main : side;
    }
    window.__ag_on_prompt_suggestion = (reqId, payload) => {
      main.onReply(reqId, payload);
      side.onReply(reqId, payload);
    };
    const onKeyDown = (ev) => {
      if (ev.key === 'Tab' || ev.code === 'Tab' || ev.key === 'ArrowRight' || ev.key === 'Escape') {
        activePane().onKeyDown(ev);
      }
    };
    const onEditorEvent = (ev) => {
      const editor = chatEditor(ev.target);
      if (editor) (sidePanel(editor) ? side : main).onEvent(ev);
    };
    const onNavigation = () => { main.onNavigation(); side.onNavigation(); };
    const onBlur = () => { main.onBlur(); side.onBlur(); };
    const onAccount = () => { main.onAccountSwitched(); side.onAccountSwitched(); };
    const observer = typeof MutationObserver === 'undefined' ? null :
      new MutationObserver(() => { main.onMutation(); side.onMutation(); });
    observer?.observe(document.body || document.documentElement, {
      childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-cascade-id', 'data-testid']
    });
    const editorEvents = ['focusin', 'compositionstart', 'compositionend', 'input'];
    for (const event of editorEvents) document.addEventListener(event, onEditorEvent, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('popstate', onNavigation);
    window.navigation?.addEventListener('currententrychange', onNavigation);
    window.addEventListener('isdou:account-switched', onAccount);
    window.__ag_cleanup_fns.push(() => {
      observer?.disconnect();
      main.dispose();
      side.dispose();
      for (const event of editorEvents) document.removeEventListener(event, onEditorEvent, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('popstate', onNavigation);
      window.navigation?.removeEventListener('currententrychange', onNavigation);
      window.removeEventListener('isdou:account-switched', onAccount);
      cleanupPromptSuggestionsDom();
    });
  } else {
    cleanupPromptSuggestionsDom();
  }
