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
      const focused = chatEditor(document.activeElement);
      if (focused && Boolean(sidePanel(focused)) === side && (includeHidden || visible(focused))) {
        if (visible(focused)) return focused;
      }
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

    function hasDomPreeditText(editor) {
      if (!editor) return false;
      const copy = editor.cloneNode(true);
      copy
        .querySelectorAll?.(
          '[data-lexical-placeholder], .ag-prompt-ghost-overlay, [aria-hidden="true"], [data-lexical-decorator-boundary]'
        )
        ?.forEach((el) => el.remove());
      for (const el of copy.querySelectorAll?.('[data-lexical-decorator]') || []) {
        const label = el.firstElementChild;
        const style = label?.style;
        const unselectable =
          style?.userSelect === 'none' ||
          style?.webkitUserSelect === 'none' ||
          /(?:^|;)\s*(?:-webkit-)?user-select\s*:\s*none\b/i.test(label?.getAttribute?.('style') || '');
        if (style?.pointerEvents === 'none' && unselectable) el.remove();
      }
      const raw = (copy.textContent || '').replace(/[\u200B-\u200D\uFEFF]/g, '');
      return raw.length > 0;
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
      let lastHostStep = null;
      let lastHostTurnToken = '';
      let cachedReduxStore = null;
      const localCache = new Map();
      // Claude Code / Codex 式轮次持久仓：一旦某 (scopeKey, stepCount) 生成了预测词，
      // 除非用户采纳、聚焦按 Esc、提交新消息或进入新 stepCount，否则跨聚焦/重挂载/切回会话 0ms 瞬时直出，绝不闪烁消失
      const turnStore = new Map();
      const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
        if (currentSuggestion || pendingTabEditor) syncOverlay();
        scheduleTick(60);
      });

      function makeTurnStoreKey(scopeKey, hostState) {
        if (!scopeKey || typeof hostState?.stepCount !== 'number') return '';
        return `${scopeKey}|step:${hostState.stepCount}`;
      }

      function saveTurnStore(scopeKey, hostState, patch) {
        const key = makeTurnStoreKey(scopeKey, hostState);
        if (!key) return;
        const prev = turnStore.get(key) || { suggestion: '', settled: false, dismissed: false, fingerprint: '' };
        turnStore.delete(key);
        if (turnStore.size >= 120) {
          turnStore.delete(turnStore.keys().next().value);
        }
        turnStore.set(key, { ...prev, ...patch });
      }

      function hydrateFromTurnStore(scopeKey, hostState) {
        const key = makeTurnStoreKey(scopeKey, hostState);
        if (!key) return false;
        const entry = turnStore.get(key);
        if (!entry) return false;
        currentScopeKey = scopeKey;
        lastHostStep = hostState.stepCount;
        settled = Boolean(entry.settled || entry.dismissed);
        if (entry.fingerprint) currentFingerprint = entry.fingerprint;
        currentSuggestion = entry.dismissed ? '' : (entry.suggestion || '');
        return true;
      }

      function getTargetEditor() {
        const focused = chatEditor(document.activeElement);
        const focusedMatchesPane = Boolean(focused && Boolean(sidePanel(focused)) === side && visible(focused));
        if (
          (focusedMatchesPane && focused !== ownedEditor) ||
          !visible(ownedEditor) ||
          !chatEditor(ownedEditor) ||
          Boolean(sidePanel(ownedEditor)) !== side
        ) {
          // Keep the semantic owner during a zero-sized layout frame. Its DOM
          // wrapper clips or hides the overlay naturally until layout returns.
          const next = focusedMatchesPane ? focused : findEditor(side, true);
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
          unsubscribeDraft = lex?.registerUpdateListener?.(({ editorState }) => {
            if (isAccepting) return;
            if (userCommittedDraft(editorState)) clearPendingTabState();
            if (currentSuggestion || pendingTabEditor || overlayHost) syncOverlay();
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

      function readHostTurnState(editor) {
        if (!editor) return null;
        let cur = getFiber(editor);
        if (!cur) return null;
        let inputProps = null;
        for (let i = 0; i < 48 && cur; i++, cur = cur.return) {
          const p = cur.memoizedProps;
          if (
            !inputProps &&
            p &&
            typeof p === 'object' &&
            ('isRunning' in p || 'predictionTurnToken' in p || 'predictionStepCount' in p)
          ) {
            inputProps = p;
          }
          if (!cachedReduxStore && p?.store && typeof p.store.getState === 'function') {
            cachedReduxStore = p.store;
          }
          let dep = cur.dependencies?.firstContext;
          while (dep && !cachedReduxStore) {
            const s = dep.memoizedValue?.store;
            if (s && typeof s.getState === 'function') cachedReduxStore = s;
            dep = dep.next;
          }
          if (inputProps && cachedReduxStore) break;
        }
        if (!inputProps) return null;
        const cascadeId = typeof inputProps.cascadeId === 'string' && inputProps.cascadeId ? inputProps.cascadeId : '';
        let summary = null;
        try {
          summary = cascadeId && cachedReduxStore?.getState
            ? cachedReduxStore.getState()?.trajectorySummaries?.summaries?.[cascadeId] || null
            : null;
        } catch {}
        const stepCount = typeof summary?.stepCount === 'number'
          ? summary.stepCount
          : (typeof inputProps.predictionStepCount === 'number' ? inputProps.predictionStepCount : null);
        const turnToken = inputProps.predictionTurnToken != null ? String(inputProps.predictionTurnToken) : '';
        // 严格区分「真正生成运行中」与「历史分片懒加载 / 后台非空转脉冲」：
        // isConvoLoading 或 notFullyIdle 脉冲绝不能清空当前已锁定 stepCount 的预测词并触发 650ms 黑屏期
        const running = Boolean(
          inputProps.isRunning ||
          inputProps.isCanceling ||
          summary?.status === 2
        );
        return {
          cascadeId,
          stepCount,
          turnToken,
          running,
          convoLoading: Boolean(inputProps.isConvoLoading),
          canSendWithoutText: Boolean(inputProps.canSendWithoutText)
        };
      }

      function isTurnBusy(editor, hostState = readHostTurnState(editor)) {
        return Boolean(hostState?.running || (editor && isGenerating(editor)));
      }

      function getEditorScopeKey(editor, hostState = readHostTurnState(editor)) {
        const path = location.pathname || '';
        const routeId = path.match(/\/c\/([^/]+)/)?.[1];
        const root = getScopeRoot(editor);
        const view = side ? root.querySelector('[data-testid="side-question-tab-conversation"]') :
          editor.closest('[data-testid="conversation-view"]');
        const viewId = view?.getAttribute('data-cascade-id');
        const liveMainId = (!side && hostState?.cascadeId) || viewId || '';
        if (!side && routeId) {
          // pushState can run before React replaces the previous conversation.
          if (liveMainId && liveMainId !== 'conversation' && liveMainId !== routeId) return '';
          return 'main|' + routeId;
        }
        if (!side && !routeId && hostState?.cascadeId) {
          return 'main|' + hostState.cascadeId;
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
        if (!latest) return false;
        const step = userStep(latest);
        if (latest === lastUserNode && step === lastUserStep) return false;
        // Virtualization can temporarily remove the latest message or show an
        // older slice. Only a higher step or a witnessed append proves a new turn.
        if (step !== null && lastUserStep !== null && step < lastUserStep) return false;
        const followsAssistant = !lastAssistantNode?.isConnected ||
          Boolean(lastAssistantNode.compareDocumentPosition(latest) & Node.DOCUMENT_POSITION_FOLLOWING);
        const appended = latest !== lastUserNode && followsAssistant && (nodes.includes(lastUserNode) ||
          Boolean(lastAssistantNode?.isConnected &&
           (lastAssistantNode.compareDocumentPosition(latest) & Node.DOCUMENT_POSITION_FOLLOWING)));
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

      function observeTurnAdvance(editor, scopeKey, hostState = readHostTurnState(editor), users = null) {
        if (typeof hostState?.stepCount === 'number') {
          const stepChanged = lastHostStep !== null && hostState.stepCount > lastHostStep;
          if (stepChanged) {
            resetConversationState(scopeKey);
            hideOverlay();
            lastHostStep = hostState.stepCount;
            lastHostTurnToken = hostState.turnToken || '';
            hydrateFromTurnStore(scopeKey, hostState);
            return true;
          }
          lastHostStep = hostState.stepCount;
          if (hostState.turnToken) lastHostTurnToken = hostState.turnToken;
          return false;
        }
        return observeUserTurn(users ?? getUserNodes(editor), scopeKey, editor);
      }

      function hasVisibleCollapsedFloatingComposer() {
        if (side) return false;
        const pill = document.querySelector?.('[data-testid="aux-pane-floating-composer"][data-mode="collapsed"]');
        return Boolean(pill && visible(pill));
      }

      function extractLatestTurn(editor, userNodes = getUserNodes(editor), hostState = readHostTurnState(editor)) {
        const scopeRoot = getScopeRoot(editor);
        const collectAssistant = (requireHeight) =>
          Array.from(scopeRoot.querySelectorAll('[data-markdown-root]')).filter((el) => {
            if (Boolean(sidePanel(el)) !== side) return false;
            if (
              el.closest(
                '[data-testid="user-message-content"], .agy-user-bubble, [data-lexical-editor="true"], [data-testid*="thought"], [class*="thought"], details:not([open])'
              )
            ) {
              return false;
            }
            if (requireHeight && el.getBoundingClientRect().height <= 0) return false;
            return (el.innerText || '').trim().length > 0;
          });
        let assistantNodes = collectAssistant(true);
        if (assistantNodes.length === 0 && hasVisibleCollapsedFloatingComposer()) {
          assistantNodes = collectAssistant(false);
        }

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

        // Keep the turn identity anchored to host stepCount/turnToken when available so
        // virtualized autoscroll-viewport row mounts/unmounts never alter turn identity.
        const scopeKey = getEditorScopeKey(editor, hostState);
        const authoritativeStep = typeof hostState?.stepCount === 'number'
          ? hostState.stepCount
          : userStep(lastUserEl);
        const stableTurnSig = authoritativeStep !== null
          ? `step:${authoritativeStep}|${hostState?.turnToken || lastAssistantFull.slice(-160)}`
          : (lastUser
            ? `${userNodes.length}|${lastUser.slice(-200)}`
            : `0|${lastAssistantFull.slice(0, 160)}`);
        const fingerprint = `${hashText(scopeKey)}_${hashText(stableTurnSig)}`;
        return {
          scopeKey,
          fingerprint,
          hostStep: typeof hostState?.stepCount === 'number' ? hostState.stepCount : null,
          hostTurnToken: hostState?.turnToken || '',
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
        lastHostStep = null;
        lastHostTurnToken = '';
        inflight = null;
        settled = false;
        retryCooldownUntil = 0;
        currentScopeKey = nextScopeKey;
        clearPendingTabState();
      }

      function onReply(reqId, payload) {
        if (disposed || !reqId || reqId !== inflight?.id) return;
        const editor = getTargetEditor();
        const hostState = editor ? readHostTurnState(editor) : null;
        if (editor && observeTurnAdvance(editor, getEditorScopeKey(editor, hostState), hostState)) return;
        const { fingerprint: fp, scopeKey: reqScope } = inflight;
        const tabEditor = pendingTabEditor;
        const tabAt = pendingTabAt;

        inflight = null;
        clearPendingTabState();

        if (reqScope !== currentScopeKey || (editor && reqScope !== getEditorScopeKey(editor, hostState))) {
          syncOverlay();
          return;
        }
        if (editor && isTurnBusy(editor, hostState)) {
          syncOverlay();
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
          if (editor) {
            saveTurnStore(reqScope, hostState, {
              suggestion: text,
              settled: true,
              dismissed: false,
              fingerprint: fp
            });
          }
        } else {
          // 瞬态失败（超时/网络抖动）后不再因 DOM 变动自动重复消耗配额，仅允许用户主动按 Tab 手动重试
          retryCooldownUntil = Infinity;
        }

        if (
          text &&
          tabEditor &&
          visible(editor) && (tabEditor === editor || !tabEditor.isConnected) &&
          !isComposing &&
          !hostState?.canSendWithoutText &&
          isEditorEmpty(editor) &&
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
        if (typeof turn.hostStep === 'number') {
          lastHostStep = turn.hostStep;
          if (turn.hostTurnToken) lastHostTurnToken = turn.hostTurnToken;
        }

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
        const hostState = editor ? readHostTurnState(editor) : null;
        const editorScope = editor ? getEditorScopeKey(editor, hostState) : '';
        if (editor && editorScope && !currentSuggestion && !pendingTabEditor) {
          hydrateFromTurnStore(editorScope, hostState);
        }
        const loading = !currentSuggestion && Boolean(pendingTabEditor);
        // 注意：macOS 中文输入法在点击聚焦空 contenteditable 时会先触发空 compositionstart（无任何预编辑字符），
        // 绝不能仅凭 isComposing 就隐藏已生成的预测词；仅当真实存在可见预编辑字符（hasDomPreeditText）或已提交草稿时才隐藏
        const hasActivePreedit = isComposing && hasDomPreeditText(editor);
        if (
          (!currentSuggestion && !loading) ||
          !editor ||
          hasActivePreedit ||
          editorScope !== currentScopeKey ||
          isTurnBusy(editor, hostState) ||
          hostState?.canSendWithoutText ||
          !isEditorEmpty(editor)
        ) {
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
        const editor = ownedEditor || findEditor(side, true);
        if (editor) {
          const hs = readHostTurnState(editor);
          const sc = currentScopeKey || getEditorScopeKey(editor, hs);
          saveTurnStore(sc, hs, { suggestion: '', settled: true, dismissed: true });
        }
        settled = true;
        currentSuggestion = '';
        inflight = null;
        clearPendingTabState();
        hideOverlay();
      }

      function acceptSuggestion(editor) {
        if (!editor) return false;
        const hostState = readHostTurnState(editor);
        if (observeTurnAdvance(editor, getEditorScopeKey(editor, hostState), hostState)) return false;
        const text = currentSuggestion;
        const fp = currentFingerprint;
        const scope = currentScopeKey;
        const isCurrent = () => {
          if (disposed || !editor.isConnected || editor !== getTargetEditor()) return false;
          const hs = readHostTurnState(editor);
          return (
            scope === getEditorScopeKey(editor, hs) &&
            currentFingerprint === fp &&
            currentSuggestion === text &&
            !isTurnBusy(editor, hs) &&
            !hs?.canSendWithoutText
          );
        };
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
        const hostState = readHostTurnState(editor);
        const scope = getEditorScopeKey(editor, hostState);
        if (scope !== currentScopeKey) {
          hideOverlay();
          resetConversationState(scope);
          wasGenerating = false;
          postGenQuietUntil = 0;
        }
        if (!scope) return;
        if (isTurnBusy(editor, hostState)) {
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
        const users = typeof hostState?.stepCount === 'number' ? null : getUserNodes(editor);
        observeTurnAdvance(editor, scope, hostState, users);
        if (!settled && !inflight) {
          hydrateFromTurnStore(scope, hostState);
        }
        const canGenerateInBackground = visible(editor) || hasVisibleCollapsedFloatingComposer();
        if (
          !settled &&
          !(isComposing && hasDomPreeditText(editor)) &&
          !hostState?.convoLoading &&
          canGenerateInBackground &&
          activePane() === pane &&
          !hostState?.canSendWithoutText &&
          isEditorEmpty(editor)
        ) {
          const turn = extractLatestTurn(editor, users ?? getUserNodes(editor), hostState);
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
        const isEnter = e.key === 'Enter';
        if (e.isComposing || e.keyCode === 229 || isNonChatEditableFocused(document.activeElement)) return;
        const focusedEditor = chatEditor(document.activeElement);
        const targetEditor = getTargetEditor();
        if (!visible(targetEditor) || (focusedEditor && focusedEditor !== targetEditor)) return;
        if (isComposing) {
          // Some IMEs omit compositionend. An empty draft and a non-IME key recover.
          if (!isEditorEmpty(targetEditor)) return;
          isComposing = false;
        }
        const hostState = readHostTurnState(targetEditor);
        const editorScopeKey = getEditorScopeKey(targetEditor, hostState);
        if (!editorScopeKey || (currentScopeKey && editorScopeKey !== currentScopeKey)) {
          tick();
          return;
        }
        if (isEnter) {
          if (
            focusedEditor === targetEditor &&
            !e.shiftKey &&
            !e.altKey &&
            !hasOpenPopupMenu() &&
            (hasUserDraft(targetEditor) || hostState?.canSendWithoutText)
          ) {
            dismiss();
          }
          return;
        }
        if (e.key === 'Escape') {
          if ((focusedEditor === targetEditor || pendingTabEditor) && !hasOpenPopupMenu() && (currentSuggestion || inflight)) {
            dismiss();
          }
          return;
        }
        if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
        if (hasOpenPopupMenu()) return;
        if (!isEditorEmpty(targetEditor) || isTurnBusy(targetEditor, hostState) || hostState?.canSendWithoutText) return;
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
            const turn = extractLatestTurn(focusedEditor, getUserNodes(focusedEditor), hostState);
            if (!turn) return;
            e.preventDefault();
            e.stopPropagation();
            if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
            requestSuggestion(turn, { force: true, autoAcceptEditor: focusedEditor });
          }
        }
      }

      function onMutation() {
        // Mutation observers run before paint. Rebind or hydrate a surviving turnStore
        // prediction in the same frame as a React replacement, route switch, or floating-composer expand.
        if (ownedEditor?.isConnected && currentScopeKey && getEditorScopeKey(ownedEditor) !== currentScopeKey) {
          tick();
          return;
        }
        if (!currentSuggestion && !pendingTabEditor && turnStore.size > 0) {
          const ed = getTargetEditor();
          const hs = ed ? readHostTurnState(ed) : null;
          const sc = ed ? getEditorScopeKey(ed, hs) : '';
          const entry = turnStore.get(makeTurnStoreKey(sc, hs));
          if (entry && !entry.dismissed && entry.suggestion) {
            syncOverlay();
          }
        } else if (
          (currentSuggestion || pendingTabEditor) &&
          (!visible(ownedEditor) || !overlay?.isConnected || overlay.parentElement !== ownedEditor?.parentElement)
        ) {
          syncOverlay();
        }
        scheduleTick(260);
      }

      function onInput(ev) {
        if (isAccepting) return;
        if (isComposing || ev.isComposing) {
          if (ev.data || hasDomPreeditText(ownedEditor)) clearPendingTabState();
          if (currentSuggestion || pendingTabEditor || overlayHost) syncOverlay();
          return;
        }
        if (
          (ev.data && (ev.type === 'compositionend' || ev.inputType?.startsWith('insert'))) ||
          hasUserDraft(ownedEditor)
        ) {
          clearPendingTabState();
        }
        if (currentSuggestion || pendingTabEditor || overlayHost) syncOverlay();
        scheduleTick(60);
      }

      function onSubmitClick(ev) {
        const btn = ev.target?.closest?.(
          'button[data-testid="input-send-button"], button[data-tooltip-id="input-send-button-send-tooltip"]'
        );
        if (!btn || btn.disabled) return;
        const targetEditor = getTargetEditor();
        const box = targetEditor?.closest?.(COMPOSER_SELECTOR);
        if (box && box.contains(btn)) dismiss();
      }

      const pane = {
        onReply, onKeyDown, onMutation, onSubmitClick,
        onNavigation() {
          if (currentScopeKey && (!ownedEditor?.isConnected || getEditorScopeKey(ownedEditor) !== currentScopeKey)) {
            resetConversationState();
            wasGenerating = false;
            postGenQuietUntil = 0;
            isComposing = false;
            hideOverlay();
          }
          if (turnStore.size > 0) syncOverlay();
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
            case 'compositionupdate':
              isComposing = true;
              if (ev.data || hasDomPreeditText(ownedEditor)) clearPendingTabState();
              syncOverlay();
              break;
            case 'compositionend':
              isComposing = false;
              onInput(ev);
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
          turnStore.clear();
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
      if (
        ev.key === 'Tab' ||
        ev.code === 'Tab' ||
        ev.key === 'ArrowRight' ||
        ev.key === 'Escape' ||
        ev.key === 'Enter'
      ) {
        activePane().onKeyDown(ev);
      }
    };
    const onSubmitClick = (ev) => {
      main.onSubmitClick(ev);
      side.onSubmitClick(ev);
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
    const editorEvents = ['focusin', 'compositionstart', 'compositionupdate', 'compositionend', 'input'];
    for (const event of editorEvents) document.addEventListener(event, onEditorEvent, true);
    document.addEventListener('click', onSubmitClick, true);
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
      document.removeEventListener('click', onSubmitClick, true);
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
