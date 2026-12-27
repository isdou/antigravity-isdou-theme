/**
 * Part 63: 双引擎外部模型 Subagent 工坊 & @子Agent 直呼交互
 *
 * - 像 Antigravity 原生 @conversation 一样在对话里直接 @子Agent（如「@逻辑kimi 帮我查这段逻辑漏洞」）
 * - 方式 ①：输入框敲 @ 自动在输入框上方浮出匹配的子 Agent 胶囊条，点一下替换成 @助手名（不抢官方 @ 键盘焦点）
 * - 方式 ②：点输入框左下角小机器人按钮打开毛玻璃浮层，点击任意助手直接把 @助手名 插入当前光标处，或原地「+ 新建」并 @他
 * - 快捷键 ⌥⇧S / Alt+Shift+S 或点「管理」可打开完整工坊管理来源、模板与调用记录
 */
  function filterSubagentListByTab(agents = [], filter = 'all') {
    const list = Array.isArray(agents) ? agents : [];
    if (filter === 'http') return list.filter((a) => a.engine === 'http');
    if (filter === 'cli') return list.filter((a) => a.engine === 'cli');
    return list;
  }

  function suggestAgentIdFromModelOrName(modelId, name) {
    const raw = String(modelId || name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36);
    if (raw && raw.length >= 2) return raw;
    return `agent-${Math.random().toString(36).slice(2, 6)}`;
  }

  function formatSubagentMentionToken(agent) {
    const label = String(agent?.name || agent?.id || '')
      .replace(/\s+/g, '')
      .replace(/^@+/, '');
    return label ? `@${label} ` : '';
  }

  function parseSubagentMentionQuery(textBeforeCaret) {
    const s = String(textBeforeCaret || '');
    // 排除 @@（资产库专用）和邮箱 user@domain
    const m = s.match(/(?:^|[\s,，。！？；;()（）])@([^\s@]{0,24})$/);
    if (!m) return null;
    return {
      query: m[1] || '',
      replaceLen: (m[1] || '').length + 1
    };
  }

  function matchSubagentsByMentionQuery(agents = [], query = '') {
    const ready = (Array.isArray(agents) ? agents : []).filter((a) => a && a.enabled && a.ready);
    const q = String(query || '').trim().toLowerCase();
    if (!q || q === 'sub' || q === 'subagent' || q === 'agent' || q === '助手') return ready;
    return ready.filter((a) => {
      const hay = `${a.name || ''} ${a.id || ''} ${a.model || ''} ${a.cliProvider || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }

  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.modelSubagents !== false) {
    (() => {
      const BACKDROP_ID = 'isdou-subagents-backdrop';
      const MODAL_ID = 'isdou-subagents-modal';
      const COMPOSER_BTN_ID = 'isdou-subagents-composer-btn';
      const PICKER_ID = 'isdou-subagents-picker';
      const MENTION_ID = 'isdou-subagents-mention';
      const MODEL_ROW_ID = 'isdou-orchestrator-model-row';
      const SETTINGS_ORCH_ID = 'isdou-settings-models-ext-orch';
      const ORCH_PILL_ID = 'isdou-orch-composer-pill';
      const ORCH_POP_ID = 'isdou-orch-usage-pop';
      const TOAST_ID = 'isdou-drop-toast';
      const L = (zh, en) => isdouText(zh, en);
      const ORCH_SVG =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
        '<circle cx="12" cy="7.5" r="4.2" fill="#3B82F6" fill-opacity="0.9"/>' +
        '<circle cx="8" cy="15" r="4.2" fill="#F97316" fill-opacity="0.88"/>' +
        '<circle cx="16" cy="15" r="4.2" fill="#10B981" fill-opacity="0.88"/>' +
        '</svg>';
      const CHECK_SVG =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<polyline points="20 6 9 17 4 12"></polyline>' +
        '</svg>';
      const GEAR_SVG =
        '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<circle cx="12" cy="12" r="3"></circle>' +
        '<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"></path>' +
        '</svg>';
      const BOT_SVG =
        '<svg width="14.5" height="14.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<rect x="3" y="5" width="18" height="12" rx="3.5"></rect>' +
        '<path d="M12 2v3"></path><path d="M8 21h8"></path><path d="M12 17v4"></path>' +
        '<circle cx="9" cy="11" r="1.1" fill="currentColor" stroke="none"></circle>' +
        '<circle cx="15" cy="11" r="1.1" fill="currentColor" stroke="none"></circle>' +
        '</svg>';
      const EDIT_SVG =
        '<svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"></path>' +
        '</svg>';

      let disposed = false;
      let isOpen = false;
      let pickerOpen = false;
      let pickerView = 'list'; // 'list' | 'quick-new' | 'quick-edit'
      let pickerAnchorBtn = null;
      let pendingMentionReplaceLen = 0;
      let quickNewDraft = {
        id: '',
        engine: 'http',
        providerId: 'magpie-local',
        cliProvider: 'codex',
        model: '',
        name: '',
        desc: '',
        systemPrompt: ''
      };
      let activeTab = 'agents'; // 'orchestrator' | 'agents' | 'providers' | 'audit'
      let engineFilter = 'all'; // 'all' | 'http' | 'cli'
      let modelMenuWatcher = 0;
      let snapshot = null;
      let lastSnapshotAt = 0;
      let lastSettingsProbeAt = 0;
      let settingsDomObs = null;
      let settingsSyncRaf = 0;
      let loading = false;
      let editingAgent = null; // null | object
      let customModelInput = false;
      let editingProvider = null; // null | object
      let expandedProviderId = 'magpie-local';
      let testingAgentId = '';
      let testResults = new Map();
      let reqSeq = 1;
      const pendingReqs = new Map();

      let backdropEl = null;
      let modalEl = null;
      let pickerEl = null;
      let orchPopEl = null;
      let orchPopOpen = false;
      let orchPopAnchor = null;
      let syncTimer = 0;
      let usagePollTimer = 0;
      let mentionRaf = 0;
      let activeMentionState = null; // { matches, replaceLen, query }

      function esc(str) {
        return String(str == null ? '' : str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      function formatTok(n) {
        const v = Number(n) || 0;
        if (v >= 1000000) return `${(v / 1000000).toFixed(2)}M`;
        if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
        return String(Math.round(v));
      }

      function formatUsageInline(u) {
        if (!u || !Number(u.totalTokens)) return '';
        const pre = u.estimated ? '~' : '';
        const parts = [`${pre}${formatTok(u.totalTokens)} tok (${pre}${formatTok(u.inputTokens || 0)}↑ / ${pre}${formatTok(u.outputTokens || 0)}↓)`];
        if (u.tokensPerSec) parts.push(`${u.tokensPerSec} tok/s`);
        return parts.join(' · ');
      }

      function showToast(text, tone = 'ok') {
        if (!document.body || !text) return;
        let toast = document.getElementById(TOAST_ID);
        if (!toast) {
          toast = document.createElement('div');
          toast.id = TOAST_ID;
          toast.setAttribute('data-ag-i18n-exclude', 'true');
          document.body.appendChild(toast);
        }
        toast.dataset.tone = tone;
        toast.textContent = text;
        toast.classList.add('is-visible');
        clearTimeout(toast.__msTimer);
        toast.__msTimer = setTimeout(() => toast.classList.remove('is-visible'), 2400);
      }

      function nextFrame() {
        return new Promise((r) => requestAnimationFrame(r));
      }

      function findActiveComposer() {
        return (
          document.querySelector('.surface-composer') ||
          document.querySelector('#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"]')
        );
      }

      function findComposerEditor(composer) {
        if (!composer) return null;
        return composer.querySelector('[data-lexical-editor="true"], [contenteditable="true"]');
      }

      function getTextBeforeCaretInEditor(editor) {
        if (!editor) return null;
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return null;
        const range = sel.getRangeAt(0);
        if (!editor.contains(range.endContainer)) return null;
        try {
          const pre = document.createRange();
          pre.selectNodeContents(editor);
          pre.setEnd(range.endContainer, range.endOffset);
          return pre.toString();
        } catch {
          return null;
        }
      }

      /**
       * 将 `@助手名 ` 精准插入到输入框当前光标处（或替换光标前正在输入的 `@关键词`）。
       * 每步后等待下一帧核验 editor.textContent 变更，彻底避免重复插入。
       */
      async function insertMentionIntoComposer(agent, replaceLen = 0) {
        const token = formatSubagentMentionToken(agent);
        if (!token) return;
        const composer = findActiveComposer();
        const editor = findComposerEditor(composer);
        if (!editor) {
          try {
            await navigator.clipboard.writeText(token);
            showToast(`已复制 ${token.trim()}，粘贴到输入框即可`, 'ok');
          } catch {}
          return;
        }

        const beforeText = editor.textContent || '';
        editor.focus();

        // 若光标不在 editor 内，默认落到末尾
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || !editor.contains(sel.getRangeAt(0).endContainer)) {
          const r = document.createRange();
          r.selectNodeContents(editor);
          r.collapse(false);
          sel?.removeAllRanges();
          sel?.addRange(r);
        }

        // 若是替换刚敲的 `@关键词`，选中光标前 replaceLen 个字符
        if (replaceLen > 0 && sel && sel.rangeCount > 0) {
          const r = sel.getRangeAt(0);
          if (r.endContainer.nodeType === 3 && r.endOffset >= replaceLen) {
            const delRange = document.createRange();
            delRange.setStart(r.endContainer, r.endOffset - replaceLen);
            delRange.setEnd(r.endContainer, r.endOffset);
            sel.removeAllRanges();
            sel.addRange(delRange);
          }
        }

        const expectedDelta = token.length - replaceLen;
        const changed = () => {
          const cur = editor.textContent || '';
          return cur !== beforeText && (cur.includes(token.trim()) || cur.length >= beforeText.length + expectedDelta);
        };

        try {
          const lex = editor.__lexicalEditor;
          const cmd = Array.from(lex?._commands?.keys?.() || []).find(
            (k) => k.type === 'CONTROLLED_TEXT_INSERTION_COMMAND'
          );
          if (cmd && replaceLen === 0) {
            lex.dispatchCommand(cmd, token);
            await nextFrame();
            if (changed()) {
              hideMentionBar();
              return;
            }
          }

          const ev = new InputEvent('beforeinput', {
            inputType: 'insertText',
            data: token,
            bubbles: true,
            cancelable: true
          });
          editor.dispatchEvent(ev);
          await nextFrame();
          if (changed()) {
            hideMentionBar();
            return;
          }

          if (!ev.defaultPrevented) {
            document.execCommand('insertText', false, token);
            await nextFrame();
            if (changed()) {
              hideMentionBar();
              return;
            }
          }

          const dt = new DataTransfer();
          dt.setData('text/plain', token);
          editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
          await nextFrame();
        } catch {}
        hideMentionBar();
        // 顺手收起可能滞留的原生 @ 菜单（派发 Escape 仅在菜单仍存在时）
        if (findNativeMentionMenu(composer)) {
          try {
            editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
          } catch {}
        }
      }

      function findNativeMentionMenu(composer) {
        if (!composer) return null;
        const compRect = composer.getBoundingClientRect();
        const candidates = document.querySelectorAll(
          '[role="listbox"], [role="menu"], [data-radix-popper-content-wrapper], [data-testid*="mention"], [class*="typeahead"]'
        );
        let best = null;
        let bestTop = Infinity;
        for (const el of candidates) {
          if (!el || !el.isConnected) continue;
          if (el.closest(`#${MENTION_ID}, #${PICKER_ID}, #${BACKDROP_ID}, #isdou-assetlib-mention`)) continue;
          const r = el.getBoundingClientRect();
          if (r.width < 120 || r.height < 36) continue;
          // 必须位于输入框附近（横向重叠且底部靠近或高于输入框底边）
          const horizOverlap = r.right > compRect.left - 40 && r.left < compRect.right + 40;
          const aboveComposer = r.bottom <= compRect.bottom + 20 && r.top >= 16;
          if (horizOverlap && aboveComposer && r.top < bestTop) {
            bestTop = r.top;
            best = r;
          }
        }
        return best;
      }

      function positionMentionBar(bar, composer) {
        if (!bar || !composer) return;
        const compRect = composer.getBoundingClientRect();
        const nativeRect = findNativeMentionMenu(composer);
        const anchorLeft = nativeRect ? nativeRect.left : compRect.left;
        const anchorTop = nativeRect ? Math.min(nativeRect.top, compRect.top) : compRect.top;
        const left = Math.max(12, Math.min(anchorLeft, window.innerWidth - 320));
        const bottom = Math.max(12, window.innerHeight - anchorTop + 6);
        bar.style.left = `${Math.round(left)}px`;
        bar.style.bottom = `${Math.round(bottom)}px`;
        bar.style.top = 'auto';
      }

      function hideMentionBar() {
        activeMentionState = null;
        document.getElementById(MENTION_ID)?.remove();
      }

      function scheduleSyncMentionBar() {
        if (mentionRaf) cancelAnimationFrame(mentionRaf);
        mentionRaf = requestAnimationFrame(() => {
          mentionRaf = 0;
          syncMentionBar();
        });
      }

      function syncMentionBar() {
        if (disposed || pickerOpen || isOpen) {
          hideMentionBar();
          return;
        }
        const composer = findActiveComposer();
        const editor = findComposerEditor(composer);
        if (!composer || !editor || (document.activeElement !== editor && !editor.contains(document.activeElement))) {
          hideMentionBar();
          return;
        }
        const preText = getTextBeforeCaretInEditor(editor);
        const parsed = preText !== null ? parseSubagentMentionQuery(preText) : null;
        if (!parsed) {
          hideMentionBar();
          return;
        }

        if (!snapshot && !loading) {
          void refreshSnapshot(false);
          return;
        }
        const matches = matchSubagentsByMentionQuery(snapshot?.agents || [], parsed.query);
        if (matches.length === 0) {
          hideMentionBar();
          return;
        }

        activeMentionState = { matches, replaceLen: parsed.replaceLen, query: parsed.query };

        let bar = document.getElementById(MENTION_ID);
        if (!bar) {
          bar = document.createElement('div');
          bar.id = MENTION_ID;
          bar.setAttribute('data-ag-i18n-exclude', 'true');
          document.body.appendChild(bar);
        }
        const sig = `${parsed.replaceLen}|${parsed.query ? 1 : 0}|` + matches.map((a) => `${a.id}:${a.name}`).join('|');
        if (bar.dataset.sig !== sig) {
          bar.dataset.sig = sig;
          bar.innerHTML =
            `<span class="msa-mn-label">子 Agent</span>` +
            matches
              .slice(0, 6)
              .map((a, idx) => {
                const shortModel = a.engine === 'cli' ? a.cliProvider : (a.model || '').split('/').pop();
                return (
                  `<button type="button" class="msa-mn-chip" data-mn-pick="${esc(a.id)}" title="${esc(a.description || a.model || '')}">` +
                  `<span>@${esc(a.name)}</span>` +
                  (shortModel ? `<small>${esc(shortModel)}</small>` : '') +
                  (idx === 0 && parsed.query ? `<kbd class="msa-mn-kbd">Tab</kbd>` : '') +
                  `</button>`
                );
              })
              .join('') +
            `<button type="button" class="msa-mn-new" data-mn-new="1">+ 新建</button>`;

          bar.querySelectorAll('[data-mn-pick]').forEach((btn) => {
            btn.addEventListener('mousedown', (e) => e.preventDefault());
            btn.addEventListener('click', (e) => {
              e.preventDefault();
              e.stopPropagation();
              const id = btn.getAttribute('data-mn-pick');
              const hit = (snapshot?.agents || []).find((x) => x.id === id);
              if (hit) void insertMentionIntoComposer(hit, activeMentionState?.replaceLen ?? parsed.replaceLen);
            });
          });
          bar.querySelector('[data-mn-new]')?.addEventListener('mousedown', (e) => e.preventDefault());
          bar.querySelector('[data-mn-new]')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            pendingMentionReplaceLen = activeMentionState?.replaceLen ?? parsed.replaceLen;
            hideMentionBar();
            openPicker(document.getElementById(COMPOSER_BTN_ID), 'quick-new');
          });
        }
        positionMentionBar(bar, composer);
        // 原生 @ 菜单可能在 50-120ms 后才挂载完成，补一次重定位吸附到它正上方
        setTimeout(() => {
          const liveBar = document.getElementById(MENTION_ID);
          if (liveBar && !disposed) positionMentionBar(liveBar, findActiveComposer());
        }, 90);
      }

      window.__ag_on_subagents_response = (reqId, payload) => {
        const cb = pendingReqs.get(String(reqId));
        if (!cb) return;
        pendingReqs.delete(String(reqId));
        cb(payload);
      };

      function callSubagents(payload = {}, timeoutMs = 15000) {
        return new Promise((resolve) => {
          if (typeof window.__agSubagentsRequest !== 'function') {
            resolve({ ok: false, error: 'Subagent 工坊服务未连接' });
            return;
          }
          const reqId = `msa_${Date.now()}_${reqSeq++}`;
          const timer = setTimeout(() => {
            if (pendingReqs.has(reqId)) {
              pendingReqs.delete(reqId);
              resolve({ ok: false, error: '请求超时' });
            }
          }, timeoutMs);
          pendingReqs.set(reqId, (res) => {
            clearTimeout(timer);
            resolve(res || { ok: false, error: '空响应' });
          });
          try {
            window.__agSubagentsRequest(JSON.stringify(Object.assign({ reqId }, payload)));
          } catch (err) {
            clearTimeout(timer);
            pendingReqs.delete(reqId);
            resolve({ ok: false, error: err?.message || '调用失败' });
          }
        });
      }

      function ensureModalDom() {
        if (backdropEl && backdropEl.isConnected && modalEl && modalEl.isConnected) return;
        if (!document.body) return;
        document.getElementById(BACKDROP_ID)?.remove();

        backdropEl = document.createElement('div');
        backdropEl.id = BACKDROP_ID;
        backdropEl.setAttribute('data-ag-i18n-exclude', 'true');
        backdropEl.setAttribute('data-open', 'false');

        modalEl = document.createElement('div');
        modalEl.id = MODAL_ID;
        modalEl.setAttribute('role', 'dialog');
        modalEl.setAttribute('aria-modal', 'true');
        modalEl.setAttribute('aria-label', '外部模型 Subagent 工坊');

        backdropEl.appendChild(modalEl);
        document.body.appendChild(backdropEl);

        backdropEl.addEventListener('click', (e) => {
          if (e.target === backdropEl) closeModal();
        });
      }

      function ensurePickerDom() {
        if (pickerEl && pickerEl.isConnected) return;
        if (!document.body) return;
        document.getElementById(PICKER_ID)?.remove();
        pickerEl = document.createElement('div');
        pickerEl.id = PICKER_ID;
        pickerEl.setAttribute('data-ag-i18n-exclude', 'true');
        pickerEl.setAttribute('data-open', 'false');
        pickerEl.setAttribute('role', 'dialog');
        pickerEl.setAttribute('aria-label', '选择 @子Agent');
        document.body.appendChild(pickerEl);
      }

      function positionPicker() {
        if (!pickerEl || !pickerOpen) return;
        const anchor =
          (pickerAnchorBtn && pickerAnchorBtn.isConnected ? pickerAnchorBtn : null) ||
          document.getElementById(COMPOSER_BTN_ID) ||
          findActiveComposer();
        if (!anchor) return;
        const r = anchor.getBoundingClientRect();
        const pw = Math.min(348, window.innerWidth - 24);
        const left = Math.min(Math.max(12, r.left), Math.max(12, window.innerWidth - pw - 12));
        const bottom = Math.max(12, window.innerHeight - r.top + 8);
        pickerEl.style.left = `${Math.round(left)}px`;
        pickerEl.style.bottom = `${Math.round(bottom)}px`;
        pickerEl.style.top = 'auto';
      }

      async function refreshSnapshot(probe = true) {
        loading = true;
        if (isOpen) renderModal();
        if (pickerOpen) renderPicker();
        const res = await callSubagents({ action: 'getSnapshot', probe }, 12000);
        loading = false;
        if (res?.ok) {
          snapshot = res;
          lastSnapshotAt = Date.now();
          if (probe) lastSettingsProbeAt = lastSnapshotAt;
          syncComposerButton();
          injectOrchestratorIntoModelMenu();
          syncNativeModelsSettingsCard();
        } else if (res?.error && (isOpen || pickerOpen)) {
          showToast(res.error, 'warn');
        }
        if (isOpen) renderModal();
        if (pickerOpen) renderPicker();
      }

      function openPicker(anchorBtn, view = 'list') {
        if (disposed) return;
        hideMentionBar();
        ensurePickerDom();
        if (!pickerEl) return;
        pickerAnchorBtn = anchorBtn || document.getElementById(COMPOSER_BTN_ID);
        pickerView = view;
        pickerOpen = true;
        pickerEl.setAttribute('data-open', 'true');
        positionPicker();
        renderPicker();
        if (!snapshot || Date.now() - lastSnapshotAt > 15000) {
          void refreshSnapshot(true);
        }
      }

      function closePicker() {
        pickerOpen = false;
        pickerView = 'list';
        pendingMentionReplaceLen = 0;
        if (pickerEl) pickerEl.setAttribute('data-open', 'false');
      }

      function openModal(tab) {
        if (disposed) return;
        closePicker();
        hideMentionBar();
        if (tab) activeTab = tab;
        ensureModalDom();
        if (!backdropEl) return;
        isOpen = true;
        backdropEl.setAttribute('data-open', 'true');
        void refreshSnapshot(true);
      }

      function closeModal() {
        isOpen = false;
        editingAgent = null;
        editingProvider = null;
        customModelInput = false;
        if (backdropEl) backdropEl.setAttribute('data-open', 'false');
      }

      function renderGroupedModelOptions(models, selectedModel) {
        const groups = new Map();
        for (const m of models) {
          const id = String(m.id || '');
          const g = m.ownedBy || (id.includes('/') ? id.split('/')[0] : '其他');
          if (!groups.has(g)) groups.set(g, []);
          groups.get(g).push(m);
        }
        let html = `<option value="">请选择一个模型…</option>`;
        for (const [groupName, list] of groups.entries()) {
          html += `<optgroup label="${esc(groupName)}">`;
          for (const m of list) {
            const sel = m.id === selectedModel ? ' selected' : '';
            html += `<option value="${esc(m.id)}"${sel}>${esc(m.id)}</option>`;
          }
          html += `</optgroup>`;
        }
        return html;
      }

      /* ----------------------------------------------------------------------
       * 输入框底部小机器人入口按钮 + 毛玻璃 @子Agent 选择/快速新建浮层
       * ---------------------------------------------------------------------- */
      function syncComposerButton() {
        if (disposed || !document.body) return;
        const boxes = document.querySelectorAll(
          '#antigravity\\.agentSidePanelInputBox, [id="antigravity.agentSidePanelInputBox"], .surface-composer'
        );
        for (const box of boxes) {
          const ctxBtn = box.querySelector(
            'button[aria-label="添加上下文"], button[aria-label="添加内容"], button[aria-label*="上下文"], button[aria-label*="context" i]'
          );
          const host = ctxBtn?.parentElement;
          if (!host) continue;
          let btn = host.querySelector(`#${COMPOSER_BTN_ID}`);
          if (!btn) {
            btn = document.createElement('button');
            btn.id = COMPOSER_BTN_ID;
            btn.type = 'button';
            btn.setAttribute('data-ag-i18n-exclude', 'true');
            btn.setAttribute('aria-label', '@ 外部模型子 Agent');
            btn.title = '点选或新建 @子Agent（输入框敲 @ 也可触发 · ⌥⇧S）';
            btn.innerHTML = BOT_SVG;
            btn.addEventListener('mousedown', (e) => e.preventDefault());
            btn.addEventListener('click', (e) => {
              e.preventDefault();
              e.stopPropagation();
              if (pickerOpen && pickerAnchorBtn === btn) closePicker();
              else openPicker(btn, 'list');
            });
            const assetBtn = host.querySelector('#isdou-assetlib-composer-btn');
            const afterNode = assetBtn || ctxBtn;
            if (afterNode.nextSibling) host.insertBefore(btn, afterNode.nextSibling);
            else host.appendChild(btn);
          }
          btn.setAttribute('data-active', pickerOpen ? 'true' : 'false');
          const orch = snapshot?.orchestrator || null;
          const orchActive = Boolean(orch?.enabled && orch?.activeCount > 0);
          btn.setAttribute('data-orchestrating', orchActive ? 'true' : 'false');
          btn.title = orchActive
            ? L(
                `外部模型编排已开启 (${orch.executorLabel || orch.reviewerLabel}) · 点击 @子Agent (⌥⇧S)`,
                `External Orchestrator active (${orch.executorLabel || orch.reviewerLabel}) · Click for @Subagents (⌥⇧S)`
              )
            : L('点选或新建 @子Agent（输入框敲 @ 也可触发 · ⌥⇧S）', 'Pick or create @Subagents (or type @ in composer · ⌥⇧S)');

          // 在模型按钮紧右侧同步展示「编排 · <短模型名> ×」状态胶囊，让当前模式一目了然且可一键退出
          const modelTrigger = box.querySelector('button[data-testid="model-selector-trigger"]');
          const modelSlot = modelTrigger?.closest?.('.agy-composer-footer > div:first-child > div') || modelTrigger?.parentElement;
          const footerLeft = modelSlot?.parentElement;
          const existingPill = box.querySelector(`#${ORCH_PILL_ID}`);
          if (orchActive && footerLeft && modelSlot) {
            const rawLabel = orch.executorLabel || orch.reviewerLabel || '';
            const innerMatch = rawLabel.match(/\(([^)]+)\)/);
            const baseName = innerMatch ? innerMatch[1] : rawLabel;
            const shortModel = (baseName.includes('/') ? baseName.split('/').pop() : baseName).replace(/[()]+/g, '').trim();
            const fullDetail = [
              orch.executorLabel ? `${L('执行器', 'Executor')}: ${orch.executorLabel}` : '',
              orch.reviewerLabel ? `${L('审核', 'Reviewer')}: ${orch.reviewerLabel}` : ''
            ]
              .filter(Boolean)
              .join(' · ');
            let pill = existingPill;
            if (!pill) {
              pill = document.createElement('div');
              pill.id = ORCH_PILL_ID;
              pill.setAttribute('data-ag-i18n-exclude', 'true');
            }
            const anchorNode = modelSlot;
            if (pill.parentElement !== footerLeft || pill.previousElementSibling !== anchorNode) {
              if (anchorNode.nextSibling) footerLeft.insertBefore(pill, anchorNode.nextSibling);
              else footerLeft.appendChild(pill);
            }
            const sum = snapshot?.usageSummary || null;
            const totalTok = Number(sum?.totalTokens || 0);
            const tokStr = totalTok > 0 ? `${sum?.hasEstimated ? '~' : ''}${formatTok(totalTok)}` : '';
            const pillLabel = L('编排', 'Orch');
            const sig = `${pillLabel}|${shortModel}|${tokStr}|${fullDetail}`;
            if (pill.dataset.sig !== sig) {
              pill.dataset.sig = sig;
              pill.innerHTML =
                `<button type="button" class="isdou-orch-pill-btn is-open" title="${esc(L(`外部模型编排运行中（${fullDetail}）· 点击更换模型`, `External Orchestrator active (${fullDetail}) · Click to configure`))}">` +
                `${ORCH_SVG}` +
                `<span class="isdou-orch-pill-label">${esc(pillLabel)}</span>` +
                `<span class="isdou-orch-pill-model">${esc(shortModel)}</span>` +
                `</button>` +
                (tokStr
                  ? `<button type="button" class="isdou-orch-pill-btn is-usage" title="${esc(L('外部模型累计消耗（点击展开明细）', 'External model token usage (click for breakdown)'))}">↗ ${esc(tokStr)}</button>`
                  : '') +
                `<button type="button" class="isdou-orch-pill-btn is-close" title="${esc(L('切回单模型模式', 'Switch back to single-model mode'))}" aria-label="${esc(L('退出外部模型编排', 'Exit External Orchestrator'))}">×</button>`;
              pill.querySelector('.is-open')?.addEventListener('mousedown', (e) => e.preventDefault());
              pill.querySelector('.is-open')?.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                closeOrchUsagePopover();
                openModal('orchestrator');
              });
              const usageBtn = pill.querySelector('.is-usage');
              usageBtn?.addEventListener('mousedown', (e) => e.preventDefault());
              usageBtn?.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (orchPopOpen && orchPopAnchor === usageBtn) closeOrchUsagePopover();
                else openOrchUsagePopover(usageBtn);
              });
              pill.querySelector('.is-close')?.addEventListener('mousedown', (e) => e.preventDefault());
              pill.querySelector('.is-close')?.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                closeOrchUsagePopover();
                void setOrchestratorEnabled(false);
              });
            }
          } else if (existingPill) {
            existingPill.remove();
          }
        }
        if (orchPopOpen) renderOrchUsagePopover();
      }

      function ensureOrchPopDom() {
        if (orchPopEl && orchPopEl.isConnected) return orchPopEl;
        if (!document.body) return null;
        document.getElementById(ORCH_POP_ID)?.remove();
        orchPopEl = document.createElement('div');
        orchPopEl.id = ORCH_POP_ID;
        orchPopEl.setAttribute('data-ag-i18n-exclude', 'true');
        orchPopEl.setAttribute('data-open', 'false');
        orchPopEl.setAttribute('role', 'dialog');
        orchPopEl.setAttribute('aria-label', L('外部模型 Token 消耗明细', 'External Model Token Usage'));
        document.body.appendChild(orchPopEl);
        return orchPopEl;
      }

      function positionOrchPop() {
        if (!orchPopEl || !orchPopOpen) return;
        const anchor = (orchPopAnchor && orchPopAnchor.isConnected ? orchPopAnchor : null) || document.getElementById(ORCH_PILL_ID);
        if (!anchor) return;
        const r = anchor.getBoundingClientRect();
        const pw = Math.min(312, window.innerWidth - 24);
        const left = Math.min(Math.max(12, r.left - 36), Math.max(12, window.innerWidth - pw - 12));
        const bottom = Math.max(12, window.innerHeight - r.top + 8);
        orchPopEl.style.left = `${Math.round(left)}px`;
        orchPopEl.style.bottom = `${Math.round(bottom)}px`;
        orchPopEl.style.top = 'auto';
      }

      function openOrchUsagePopover(anchorEl) {
        if (disposed) return;
        closePicker();
        hideMentionBar();
        ensureOrchPopDom();
        if (!orchPopEl) return;
        orchPopAnchor = anchorEl;
        orchPopOpen = true;
        orchPopEl.setAttribute('data-open', 'true');
        positionOrchPop();
        renderOrchUsagePopover();
        void refreshSnapshot(false);
      }

      function closeOrchUsagePopover() {
        orchPopOpen = false;
        if (orchPopEl) orchPopEl.setAttribute('data-open', 'false');
      }

      function renderOrchUsagePopover() {
        if (!orchPopEl || !orchPopOpen) return;
        positionOrchPop();
        const sum = snapshot?.usageSummary || { totalCalls: 0, totalInputTokens: 0, totalOutputTokens: 0, totalTokens: 0 };
        const audit = (snapshot?.audit || []).filter((r) => r && r.ok);
        const byModel = new Map();
        for (const r of audit) {
          const key = r.model || r.agentName || r.agentId || 'unknown';
          const prev = byModel.get(key) || { model: key, calls: 0, inTok: 0, outTok: 0, cacheTok: 0, totalTok: 0, tpsSum: 0, tpsCount: 0 };
          prev.calls += 1;
          prev.inTok += Number(r.inputTokens || 0);
          prev.outTok += Number(r.outputTokens || 0);
          prev.cacheTok += Number(r.cachedTokens || 0);
          prev.totalTok += Number(r.totalTokens || 0) || Number(r.inputTokens || 0) + Number(r.outputTokens || 0);
          if (r.tokensPerSec) {
            prev.tpsSum += Number(r.tokensPerSec);
            prev.tpsCount += 1;
          }
          byModel.set(key, prev);
        }
        const rows = [...byModel.values()].sort((a, b) => b.totalTok - a.totalTok).slice(0, 5);
        const maxTok = rows[0]?.totalTok || 1;
        const pre = sum.hasEstimated ? '~' : '';
        const latest = audit[0] || null;
        const rowsHtml = rows.length
          ? rows
              .map((m) => {
                const shortM = m.model.includes('/') ? m.model.split('/').pop() : m.model;
                const pct = Math.max(8, Math.round((m.totalTok / maxTok) * 100));
                const avgTps = m.tpsCount > 0 ? ` · ${(m.tpsSum / m.tpsCount).toFixed(0)} tok/s` : '';
                return (
                  `<div class="msa-up-row">` +
                  `<div class="msa-up-row-top">` +
                  `<span class="msa-up-model" title="${esc(m.model)}">${esc(shortM)}</span>` +
                  `<span class="msa-up-tok">${formatTok(m.totalTok)} tok</span>` +
                  `</div>` +
                  `<div class="msa-up-bar"><span style="width:${pct}%"></span></div>` +
                  `<div class="msa-up-sub">${L('输入', 'In')} ${formatTok(m.inTok)} · ${L('输出', 'Out')} ${formatTok(m.outTok)}${m.cacheTok > 0 ? ` · ${L('缓存', 'Cache')} ${formatTok(m.cacheTok)}` : ''}${avgTps} · ${m.calls}${L('次', 'x')}</div>` +
                  `</div>`
                );
              })
              .join('')
          : `<div class="msa-up-empty">${esc(L('暂无外部执行器消耗记录', 'No external model usage recorded yet'))}</div>`;

        const latestHtml = latest
          ? `<div class="msa-up-latest">` +
            `<span>${esc(L('最近一次', 'Latest'))}</span>` +
            `<span>${((latest.durationMs || 0) / 1000).toFixed(1)}s · ↗ ${formatTok(latest.totalTokens || 0)} tok</span>` +
            `</div>`
          : '';

        orchPopEl.innerHTML =
          `<div class="msa-up-head">` +
          `<div>` +
          `<div class="msa-up-total">↗ ${pre}${formatTok(sum.totalTokens || 0)} <span>tok</span></div>` +
          `<div class="msa-up-note">${esc(L(`${sum.totalCalls || 0} 次外部调用 · 独立计费，不计入主额度`, `${sum.totalCalls || 0} external calls · billed separately from primary quota`))}</div>` +
          `</div>` +
          `</div>` +
          `<div class="msa-up-list">${rowsHtml}</div>` +
          `${latestHtml}` +
          `<div class="msa-up-foot">` +
          `<button type="button" class="msa-pk-link" data-up-act="orch">${esc(L('编排设置', 'Settings'))}</button>` +
          `<button type="button" class="msa-pk-link" data-up-act="audit">${esc(L('完整记录', 'Full log'))}</button>` +
          (sum.totalCalls > 0
            ? `<button type="button" class="msa-pk-link is-muted" data-up-act="clear">${esc(L('清空', 'Clear'))}</button>`
            : '') +
          `</div>`;

        orchPopEl.querySelector('[data-up-act="orch"]')?.addEventListener('click', () => {
          closeOrchUsagePopover();
          openModal('orchestrator');
        });
        orchPopEl.querySelector('[data-up-act="audit"]')?.addEventListener('click', () => {
          closeOrchUsagePopover();
          openModal('audit');
        });
        orchPopEl.querySelector('[data-up-act="clear"]')?.addEventListener('click', async () => {
          const res = await callSubagents({ action: 'clearAudit' });
          if (res?.ok) {
            snapshot = res;
            lastSnapshotAt = Date.now();
            syncComposerButton();
            closeOrchUsagePopover();
            showToast(L('已清空外部模型调用统计', 'Cleared external model usage log'), 'ok');
          }
        });
      }

      async function setOrchestratorEnabled(nextEnabled) {
        const orch = snapshot?.orchestrator || null;
        const hasModel = Boolean(orch?.activeCount > 0);
        if (nextEnabled && !hasModel) {
          openModal('orchestrator');
          return;
        }
        const nextPayload = {
          enabled: Boolean(nextEnabled),
          executor: orch?.executor || { kind: '' },
          reviewer: orch?.reviewer || { kind: '' }
        };
        const res = await callSubagents({ action: 'saveOrchestrator', orchestrator: nextPayload });
        if (res?.ok) {
          snapshot = res;
          lastSnapshotAt = Date.now();
          syncComposerButton();
          injectOrchestratorIntoModelMenu();
          syncNativeModelsSettingsCard();
          if (isOpen) renderModal();
          const label = [res.orchestrator?.executorLabel, res.orchestrator?.reviewerLabel].filter(Boolean).join(' · ');
          showToast(
            nextEnabled
              ? L(`已切入外部模型编排${label ? ` · ${label}` : ''}`, `Switched to External Orchestrator${label ? ` · ${label}` : ''}`)
              : L('已切回单模型模式', 'Switched back to single-model mode'),
            'ok'
          );
        } else {
          showToast(res?.error || L('切换失败', 'Failed to switch'), 'warn');
        }
      }

      function dismissNativeModelMenu(menuEl) {
        try {
          const ev = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true });
          const target = (menuEl && menuEl.isConnected ? menuEl : null) || document.activeElement || document;
          target.dispatchEvent(ev);
          if (target !== document) {
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
          }
        } catch {}
      }

      /* ----------------------------------------------------------------------
       * 官方模型下拉菜单直嵌「外部模型编排」模式项（紧跟原生 Orchestrator，点击即切换 ✓，右侧齿轮配模型）
       * ---------------------------------------------------------------------- */
      function findOpenModelMenuContainer() {
        const candidates = document.querySelectorAll(
          '[role="menu"], [role="listbox"], [data-radix-popper-content-wrapper], [data-side]'
        );
        for (const el of candidates) {
          if (!el || !el.isConnected) continue;
          if (el.closest(`#${PICKER_ID}, #${BACKDROP_ID}, #${MENTION_ID}, #isdou-assetlib-mention`)) continue;
          const r = el.getBoundingClientRect();
          if (r.width < 180 || r.height < 120) continue;
          const txt = el.textContent || '';
          if (!/Orchestrator|Gemini\s+(?:Neon|Carbon|Helium|Hydrogen|3|2\.5)/i.test(txt)) continue;
          const role = el.getAttribute('role');
          if (role === 'menu' || role === 'listbox') return el;
          return el.querySelector('[role="menu"], [role="listbox"]') || el.firstElementChild || el;
        }
        return null;
      }

      function findNativeOrchestratorRow(container) {
        if (!container) return null;
        const items = container.querySelectorAll('[role="menuitem"], [role="option"], [role="menuitemradio"], button, div[tabindex]');
        for (const item of items) {
          if (!item || item.id === MODEL_ROW_ID || item.closest?.(`#${MODEL_ROW_ID}`)) continue;
          const t = (item.textContent || '').trim();
          if (/^Orchestrator\b/i.test(t) && t.length < 120) {
            return item;
          }
        }
        return null;
      }

      function injectOrchestratorIntoModelMenu() {
        if (disposed) return false;
        const container = findOpenModelMenuContainer();
        if (!container) return false;

        const orch = snapshot?.orchestrator || null;
        const hasModel = Boolean(orch?.activeCount > 0);
        const isOn = Boolean(orch?.enabled && hasModel);
        const subText = hasModel
          ? [orch.executorLabel, orch.reviewerLabel].filter(Boolean).join(' · ')
          : L('先选择执行器模型', 'Select an executor model');
        const titleText = L('外部模型编排', 'External Orchestrator');
        const enableHint = L('启用', 'Enable');

        let row = container.querySelector(`#${MODEL_ROW_ID}`);
        if (!row) {
          row = document.createElement('div');
          row.id = MODEL_ROW_ID;
          row.setAttribute('data-ag-i18n-exclude', 'true');
          row.addEventListener('mousedown', (e) => e.stopPropagation());

          const nativeOrch = findNativeOrchestratorRow(container);
          if (nativeOrch && nativeOrch.parentElement) {
            row.classList.add('is-inline');
            nativeOrch.parentElement.insertBefore(row, nativeOrch.nextSibling);
          } else {
            container.appendChild(row);
          }
        }
        row.setAttribute('data-active', isOn ? 'true' : 'false');
        const sig = `${isOn ? 1 : 0}|${hasModel ? 1 : 0}|${titleText}|${subText}|${enableHint}`;
        if (row.dataset.sig !== sig) {
          row.dataset.sig = sig;
          row.innerHTML =
            `<button type="button" class="msa-omr-main" title="${esc(isOn ? L('点击切回单模型模式', 'Click to switch back to single-model mode') : hasModel ? L('点击切入外部模型编排模式', 'Click to enable External Orchestrator') : L('点击配置外部编排模型', 'Click to configure external models'))}">` +
            `<span class="msa-omr-left">` +
            `${ORCH_SVG}` +
            `<span class="msa-omr-title">${esc(titleText)}</span>` +
            `<span class="msa-omr-sub">${esc(subText)}</span>` +
            `</span>` +
            `<span class="msa-omr-state">${isOn ? CHECK_SVG : hasModel ? `<span class="msa-omr-hint">${esc(enableHint)}</span>` : ''}</span>` +
            `</button>` +
            `<button type="button" class="msa-omr-cfg" title="${esc(L('更换执行器 / 审核模型', 'Configure executor / reviewer models'))}" aria-label="${esc(L('配置外部编排模型', 'Configure External Orchestrator'))}">${GEAR_SVG}</button>`;

          row.querySelector('.msa-omr-main')?.addEventListener('click', async (e) => {
            e.preventDefault();
            e.stopPropagation();
            const curOn = Boolean(snapshot?.orchestrator?.enabled && snapshot?.orchestrator?.activeCount > 0);
            dismissNativeModelMenu(container);
            await setOrchestratorEnabled(!curOn);
          });
          row.querySelector('.msa-omr-cfg')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            dismissNativeModelMenu(container);
            openModal('orchestrator');
          });
        }
        return true;
      }

      function scheduleModelMenuInjection() {
        if (modelMenuWatcher) clearInterval(modelMenuWatcher);
        let tries = 0;
        const tick = () => {
          tries += 1;
          if (injectOrchestratorIntoModelMenu() || tries >= 14) {
            clearInterval(modelMenuWatcher);
            modelMenuWatcher = 0;
          }
        };
        setTimeout(tick, 40);
        modelMenuWatcher = setInterval(tick, 90);
      }

      /* ----------------------------------------------------------------------
       * 系统设置 -> 「智能体 · 模型」页原生同卡直嵌「外部模型编排」选项行
       * （直接长在原生 Orchestrator 设置卡片内部最底下，作为它的第 3/4 行；无原生卡时自动兜底成卡）
       * ---------------------------------------------------------------------- */
      function findNativeModelsSettingsOrchestratorAnchor() {
        const modal = document.querySelector('.settings-modal-container');
        if (!modal) return null;

        // 确认左侧导航中「模型 / Models」当前处于激活页（aria-current="page"）
        const modelsNav = modal.querySelector('[data-testid="settings-nav-item-Models"]');
        const isModelsNavActive = Boolean(modelsNav && modelsNav.getAttribute('aria-current') === 'page');
        if (modelsNav && !isModelsNavActive) return null;

        // 情况 A：原生 Orchestrator 设置卡片存在时，直接锚定进它自己的 .agy-card 内部底部（同卡无缝续行）
        const execRow =
          modal.querySelector('#models-executor-model') ||
          modal.querySelector('[data-testid="orchestrator-executor-model"]')?.closest?.('#models-executor-model') ||
          modal.querySelector('#models-orchestrator-model') ||
          modal.querySelector('#models-orchestrator-mode') ||
          modal.querySelector('[data-testid="orchestrator-model"]')?.parentElement;
        if (execRow) {
          const nativeScreen = execRow.closest('.max-w-2xl')?.parentElement;
          if (nativeScreen && nativeScreen.style.display === 'none') return null;
          const agyCard = execRow.closest('.agy-card') || execRow.parentElement;
          if (agyCard) {
            return { modal, mode: 'inside-card', cardHost: agyCard, hostStack: null, beforeEl: null };
          }
        }

        // 情况 B：自带 Gemini API Key 导致原生 Orchestrator 卡片被官方隐藏时，在原位置兜底渲染同款卡片
        if (!isModelsNavActive) return null;
        const apiKeysSec = modal.querySelector('[data-testid="api-keys-section"]');
        if (apiKeysSec && apiKeysSec.parentElement) {
          const nativeScreen = apiKeysSec.closest('.max-w-2xl')?.parentElement;
          if (nativeScreen && nativeScreen.style.display === 'none') return null;
          return { modal, mode: 'standalone-section', cardHost: null, hostStack: apiKeysSec.parentElement, beforeEl: apiKeysSec };
        }

        const mainWrap = modal.querySelector('[data-testid="settings-main-scroller"] .max-w-2xl > .flex.flex-col.gap-8');
        if (mainWrap) {
          const nativeScreen = mainWrap.closest('.max-w-2xl')?.parentElement;
          if (nativeScreen && nativeScreen.style.display === 'none') return null;
          return { modal, mode: 'standalone-section', cardHost: null, hostStack: mainWrap, beforeEl: mainWrap.firstElementChild || null };
        }
        return null;
      }

      function syncNativeModelsSettingsCard() {
        if (disposed) return false;
        const found = findNativeModelsSettingsOrchestratorAnchor();
        if (!found) {
          document.getElementById(SETTINGS_ORCH_ID)?.remove();
          return false;
        }
        const { mode, cardHost, hostStack, beforeEl } = found;
        const isInsideCard = mode === 'inside-card';

        // 进入设置 -> 模型页或超过 20s 未探测网关时，自动静默刷新最新外部模型列表
        const now = Date.now();
        if (!loading && (!snapshot || now - lastSettingsProbeAt > 20000)) {
          lastSettingsProbeAt = now;
          void refreshSnapshot(true);
        }

        let block = document.getElementById(SETTINGS_ORCH_ID);
        if (!block) {
          block = document.createElement('div');
          block.id = SETTINGS_ORCH_ID;
          block.setAttribute('data-ag-i18n-exclude', 'true');
        }
        block.setAttribute('data-mode', mode);
        block.className = isInsideCard ? 'w-full is-inside-card' : 'space-y-2 is-standalone';

        if (isInsideCard && cardHost) {
          if (block.parentElement !== cardHost || cardHost.lastElementChild !== block) {
            cardHost.appendChild(block);
          }
        } else if (hostStack) {
          if (beforeEl) {
            if (block.parentElement !== hostStack || block.nextElementSibling !== beforeEl) {
              hostStack.insertBefore(block, beforeEl);
            }
          } else if (block.parentElement !== hostStack) {
            hostStack.appendChild(block);
          }
        }

        const orch = snapshot?.orchestrator || { enabled: false, executor: {}, reviewer: {}, activeCount: 0 };
        const isOn = Boolean(orch.enabled);
        const execOpts = renderOrchestratorModelOptions(orch.executor);
        const revOpts = renderOrchestratorModelOptions(orch.reviewer);
        const hasReviewer = Boolean(orch.reviewer?.kind);

        const sig = [
          mode,
          getIsdouLocale(),
          isOn ? '1' : '0',
          loading ? '1' : '0',
          hasReviewer ? '1' : '0',
          orch.activeCount || 0,
          execOpts,
          revOpts
        ].join('||');

        if (block.dataset.sig === sig) return true;
        block.dataset.sig = sig;

        const rowsHtml =
          `<div class="isdou-smo-row">` +
          `<div class="isdou-smo-copy">` +
          `<div class="isdou-smo-title-line">` +
          `<span class="isdou-smo-row-title">${esc(L('外部模型编排', 'External Orchestrator'))}</span>` +
          (isOn && orch.activeCount > 0
            ? `<span class="isdou-smo-badge is-on">${esc(L('已启用', 'Active'))}</span>`
            : '') +
          `</div>` +
          `<div class="isdou-smo-row-desc">${esc(
            L(
              '将检索、实现起草与排查子任务分流到 Magpie、本机 CLI 或自定义网关模型（独立计费，不占主模型额度）。',
              'Route search, drafting, and debugging subtasks to Magpie, local CLIs, or custom API models without using primary quota.'
            )
          )}</div>` +
          `</div>` +
          `<div class="isdou-smo-ctrl">` +
          `<div class="isdou-smo-select-wrap">` +
          `<select class="isdou-smo-select" data-smo-slot="executor" aria-label="${esc(L('外部模型编排', 'External Orchestrator'))}">${execOpts}</select>` +
          `<span class="isdou-smo-chevron" aria-hidden="true"></span>` +
          `</div>` +
          `<button type="button" class="isdou-smo-gear" data-smo-act="open-studio" title="${esc(L('配置模型来源、API 网关与二审模型…', 'Configure providers, API gateways & reviewer model…'))}" aria-label="${esc(L('打开外部模型设置', 'Open External Model Settings'))}">${GEAR_SVG}</button>` +
          `</div>` +
          `</div>` +
          ((isOn || hasReviewer)
            ? `<div class="isdou-smo-row is-sub">` +
              `<div class="isdou-smo-copy">` +
              `<div class="isdou-smo-title-line"><span class="isdou-smo-row-title">${esc(L('外部审核模型（可选）', 'External Reviewer (optional)'))}</span></div>` +
              `<div class="isdou-smo-row-desc">${esc(L('关键方案或较大改动完成前做跨模型独立二审与边界挑刺。', 'Independent cross-model second opinion and edge-case review before major changes.'))}</div>` +
              `</div>` +
              `<div class="isdou-smo-ctrl">` +
              `<div class="isdou-smo-select-wrap">` +
              `<select class="isdou-smo-select" data-smo-slot="reviewer" aria-label="${esc(L('外部审核模型（可选）', 'External Reviewer (optional)'))}">${revOpts}</select>` +
              `<span class="isdou-smo-chevron" aria-hidden="true"></span>` +
              `</div>` +
              `</div>` +
              `</div>`
            : '');

        if (isInsideCard) {
          block.innerHTML = rowsHtml;
        } else {
          block.innerHTML =
            `<div class="flex flex-col gap-1">` +
            `<div class="flex items-center justify-between"><h3 class="m-0 font-medium">${esc(L('Orchestrator 设置', 'Orchestrator settings'))}</h3></div>` +
            `<div class="text-sm text-muted-foreground leading-relaxed">${esc(
              L(
                '选择与当前主模型搭配协同的外部执行器或二审模型，用更少的主模型额度获得高质量结果。',
                'Pair your primary model with faster or specialized external models to save primary quota while keeping high quality.'
              )
            )}</div>` +
            `</div>` +
            `<div class="agy-card isdou-smo-card">${rowsHtml}</div>`;
        }

        block.querySelector('[data-smo-act="open-studio"]')?.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          openModal('orchestrator');
        });

        block.querySelectorAll('select[data-smo-slot]').forEach((sel) => {
          sel.addEventListener('change', () => {
            const slotKey = sel.getAttribute('data-smo-slot') === 'reviewer' ? 'reviewer' : 'executor';
            const nextSlot = decodeOrchSlotValue(sel.value);
            const cur = snapshot?.orchestrator || { enabled: false, executor: {}, reviewer: {} };
            const updated = { ...cur, [slotKey]: nextSlot };
            const nextHasAny = Boolean(updated.executor?.kind || updated.reviewer?.kind);
            void persistOrchestrator(
              { ...updated, enabled: nextHasAny },
              nextHasAny
                ? L('已切换至外部模型编排', 'External Orchestrator updated')
                : L('已关闭外部模型编排', 'External Orchestrator disabled')
            );
          });
        });

        return true;
      }

      function scheduleSettingsModelsSync() {
        if (settingsSyncRaf || disposed) return;
        settingsSyncRaf = requestAnimationFrame(() => {
          settingsSyncRaf = 0;
          syncNativeModelsSettingsCard();
        });
      }

      function renderPicker() {
        if (!pickerEl || !pickerOpen) return;
        positionPicker();

        if (pickerView === 'quick-new' || pickerView === 'quick-edit') {
          const isEditMode = pickerView === 'quick-edit';
          const providers = snapshot?.providers || [];
          const clis = snapshot?.clis || [];
          const isCli = quickNewDraft.engine === 'cli';
          const activeProv =
            providers.find((p) => p.id === (quickNewDraft.providerId || 'magpie-local')) || providers[0] || null;
          const models = activeProv?.models || [];

          const provOptions = providers
            .map(
              (p) =>
                `<option value="${esc(p.id)}"${p.id === (activeProv?.id || '') ? ' selected' : ''}>${esc(p.name)}${p.online ? ` (${p.models.length})` : ' (离线)'}</option>`
            )
            .join('');
          const cliOptions = clis
            .map(
              (c) =>
                `<option value="${esc(c.id)}"${c.id === quickNewDraft.cliProvider ? ' selected' : ''}>${esc(c.name)}${c.installed ? '' : ' (未安装)'}</option>`
            )
            .join('');

          pickerEl.innerHTML =
            `<div class="msa-pk-head">` +
            `<span class="msa-pk-title">${isEditMode ? `编辑 @${esc(quickNewDraft.name || quickNewDraft.id)}` : '新建子 Agent'}</span>` +
            `<div class="msa-pk-head-ops"><button type="button" class="msa-pk-link" data-pk-act="back">返回</button></div>` +
            `</div>` +
            `<div class="msa-pk-body"><div class="msa-pk-form">` +
            `<div class="msa-seg">` +
            `<button type="button" class="msa-seg-btn${!isCli ? ' is-active' : ''}" data-pk-eng="http">Magpie / API</button>` +
            `<button type="button" class="msa-seg-btn${isCli ? ' is-active' : ''}" data-pk-eng="cli">本机 CLI</button>` +
            `</div>` +
            (isCli
              ? `<label class="msa-pk-field"><span>选择 CLI</span><select id="msa-pk-cli">${cliOptions}</select></label>` +
                `<label class="msa-pk-field"><span>指定模型（可选）</span><input type="text" id="msa-pk-model" value="${esc(quickNewDraft.model)}" placeholder="留空使用默认模型" /></label>`
              : `<label class="msa-pk-field"><span>模型来源</span><select id="msa-pk-prov">${provOptions}</select></label>` +
                `<label class="msa-pk-field"><span>选择模型</span>` +
                (models.length > 0
                  ? `<select id="msa-pk-model">${renderGroupedModelOptions(models, quickNewDraft.model)}</select>`
                  : `<input type="text" id="msa-pk-model" value="${esc(quickNewDraft.model)}" placeholder="输入模型 ID" />`) +
                `</label>`) +
            `<label class="msa-pk-field"><span>称呼（即 @ 的名字）</span><input type="text" id="msa-pk-name" value="${esc(quickNewDraft.name)}" placeholder="如 逻辑kimi / GPT二审" /></label>` +
            `<label class="msa-pk-field"><span>专属提示词（System Prompt）</span><textarea id="msa-pk-prompt" rows="3" placeholder="如：你专门负责逻辑挑刺和边界检查，直接列漏洞">${esc(quickNewDraft.systemPrompt || '')}</textarea></label>` +
            `</div></div>` +
            `<div class="msa-pk-foot">` +
            `<button type="button" class="msa-pk-link" data-pk-act="open-studio">完整工坊…</button>` +
            `<button type="button" class="msa-btn is-primary" data-pk-act="create-and-mention">${isEditMode ? '保存并 @他' : '创建并 @他'}</button>` +
            `</div>`;

          pickerEl.querySelector('[data-pk-act="back"]')?.addEventListener('click', () => {
            pickerView = 'list';
            renderPicker();
          });
          pickerEl.querySelector('[data-pk-act="open-studio"]')?.addEventListener('click', () => openModal('agents'));
        pickerEl.querySelector('[data-pk-act="open-orch"]')?.addEventListener('click', () => openModal('orchestrator'));
        pickerEl.querySelector('[data-pk-act="open-audit"]')?.addEventListener('click', () => openModal('audit'));
          pickerEl.querySelectorAll('[data-pk-eng]').forEach((b) => {
            b.addEventListener('click', () => {
              quickNewDraft.name = pickerEl.querySelector('#msa-pk-name')?.value || quickNewDraft.name;
              quickNewDraft.systemPrompt = pickerEl.querySelector('#msa-pk-prompt')?.value || quickNewDraft.systemPrompt;
              quickNewDraft.engine = b.getAttribute('data-pk-eng') === 'cli' ? 'cli' : 'http';
              quickNewDraft.model = '';
              renderPicker();
            });
          });
          pickerEl.querySelector('#msa-pk-prov')?.addEventListener('change', (e) => {
            quickNewDraft.providerId = e.target.value;
            quickNewDraft.model = '';
            renderPicker();
          });
          pickerEl.querySelector('#msa-pk-model')?.addEventListener('change', (e) => {
            quickNewDraft.model = e.target.value;
            const nameInput = pickerEl.querySelector('#msa-pk-name');
            if (nameInput && !nameInput.value.trim() && quickNewDraft.model) {
              const short = quickNewDraft.model.includes('/') ? quickNewDraft.model.split('/').pop() : quickNewDraft.model;
              nameInput.value = short;
              quickNewDraft.name = short;
            }
          });
          pickerEl.querySelector('[data-pk-act="create-and-mention"]')?.addEventListener('click', async () => {
            const isCliNow = quickNewDraft.engine === 'cli';
            const model = (pickerEl.querySelector('#msa-pk-model')?.value || '').trim();
            const cliProvider = pickerEl.querySelector('#msa-pk-cli')?.value || quickNewDraft.cliProvider || 'codex';
            const providerId = pickerEl.querySelector('#msa-pk-prov')?.value || quickNewDraft.providerId || 'magpie-local';
            if (!isCliNow && !model) {
              showToast('请先选择一个模型', 'warn');
              return;
            }
            const rawName = (pickerEl.querySelector('#msa-pk-name')?.value || '').trim().replace(/^@+/, '');
            const fallbackName = isCliNow
              ? `${cliProvider.toUpperCase()}助手`
              : model.includes('/') ? model.split('/').pop() : model;
            const name = rawName || fallbackName;
            const systemPrompt =
              (pickerEl.querySelector('#msa-pk-prompt')?.value || '').trim() ||
              '请作为独立技术顾问直接分析问题与给定上下文，给出清晰结论、风险与可执行建议。';
            const desc = quickNewDraft.desc || systemPrompt.slice(0, 48);
            const id = isEditMode && quickNewDraft.id ? quickNewDraft.id : suggestAgentIdFromModelOrName(model || cliProvider, name);
            const res = await callSubagents({
              action: 'upsertAgent',
              agent: {
                id,
                name,
                description: desc,
                engine: isCliNow ? 'cli' : 'http',
                providerId,
                cliProvider,
                model,
                permissionMode: 'read-only',
                timeoutSec: 120,
                systemPrompt,
                enabled: true
              }
            });
            if (res?.ok) {
              snapshot = res;
              lastSnapshotAt = Date.now();
              const saved = (res.agents || []).find((a) => a.id === id) || { id, name };
              const replaceLen = pendingMentionReplaceLen;
              quickNewDraft = {
                id: '',
                engine: 'http',
                providerId: 'magpie-local',
                cliProvider: 'codex',
                model: '',
                name: '',
                desc: '',
                systemPrompt: ''
              };
              closePicker();
              await insertMentionIntoComposer(saved, replaceLen);
            } else {
              showToast(res?.error || '保存失败', 'warn');
            }
          });
          return;
        }

        // 列表点选模式：点击即往输入框光标处插入 `@助手名 `
        const allAgents = snapshot?.agents || [];
        const rowsHtml =
          loading && !snapshot
            ? `<div class="msa-pk-empty">正在读取可用子 Agent…</div>`
            : allAgents.length
              ? allAgents
                  .map((a) => {
                    const disabled = !a.enabled || !a.ready;
                    const provLabel = a.providerId === 'magpie-local' ? 'Magpie' : a.providerId;
                    const sub =
                      a.engine === 'cli'
                        ? `${a.cliProvider.toUpperCase()} CLI${a.model ? ` · ${a.model}` : ''}`
                        : `${provLabel} · ${a.model || '未选模型'}`;
                    return (
                      `<div class="msa-pk-row">` +
                      `<button type="button" class="msa-pk-item" data-pk-pick="${esc(a.id)}"${disabled ? ' disabled' : ''}>` +
                      `<span class="msa-dot ${disabled ? 'is-warn' : 'is-ready'}"></span>` +
                      `<span class="msa-pk-info">` +
                      `<span class="msa-pk-name-row"><span class="msa-pk-name">@${esc(a.name)}</span></span>` +
                      `<span class="msa-pk-sub">${disabled && a.unavailableReason ? esc(a.unavailableReason) : esc(sub)}</span>` +
                      `</span>` +
                      `</button>` +
                      `<button type="button" class="msa-pk-edit-btn" data-pk-edit="${esc(a.id)}" title="编辑名称、模型与专属提示词">${EDIT_SVG}</button>` +
                      `</div>`
                    );
                  })
                  .join('')
              : `<div class="msa-pk-empty">还没有子 Agent，点右上「+ 新建」挑个 Magpie 模型或 CLI，之后随时 @他 说话。</div>`;

        const sum = snapshot?.usageSummary || null;
        const sumHint =
          sum && sum.totalTokens > 0
            ? `<button type="button" class="msa-pk-link" data-pk-act="open-audit" title="查看子 Agent Token 消耗明细">外援累计 ${sum.hasEstimated ? '~' : ''}${formatTok(sum.totalTokens)} tok</button>`
            : '';

        const orchOn = Boolean(snapshot?.orchestrator?.enabled && snapshot?.orchestrator?.activeCount > 0);
        pickerEl.innerHTML =
          `<div class="msa-pk-head">` +
          `<span class="msa-pk-title">${esc(L('@ 子 Agent', '@ Subagents'))}</span>` +
          `<div class="msa-pk-head-ops">` +
          `<button type="button" class="msa-pk-link" data-pk-act="open-orch">${esc(orchOn ? L('编排中', 'Orch On') : L('编排', 'Orch'))}</button>` +
          `<button type="button" class="msa-pk-link is-accent" data-pk-act="quick-new">${esc(L('+ 新建', '+ New'))}</button>` +
          `<button type="button" class="msa-pk-link" data-pk-act="open-studio">${esc(L('管理', 'Manage'))}</button>` +
          `</div></div>` +
          `<div class="msa-pk-body">${rowsHtml}</div>` +
          `<div class="msa-pk-foot">` +
          `<span>${esc(L('点选插入 @名字 · 后面直接跟它说话', 'Click to insert @name · then write your task'))}</span>` +
          `${sumHint}` +
          `</div>`;

        pickerEl.querySelector('[data-pk-act="quick-new"]')?.addEventListener('click', () => {
          quickNewDraft = {
            id: '',
            engine: 'http',
            providerId: 'magpie-local',
            cliProvider: 'codex',
            model: '',
            name: '',
            desc: '',
            systemPrompt: ''
          };
          pickerView = 'quick-new';
          renderPicker();
        });
        pickerEl.querySelectorAll('[data-pk-edit]').forEach((b) => {
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = b.getAttribute('data-pk-edit');
            const hit = (snapshot?.agents || []).find((x) => x.id === id);
            if (!hit) return;
            quickNewDraft = {
              id: hit.id,
              engine: hit.engine || 'http',
              providerId: hit.providerId || 'magpie-local',
              cliProvider: hit.cliProvider || 'codex',
              model: hit.model || '',
              name: hit.name || '',
              desc: hit.description || '',
              systemPrompt: hit.systemPrompt || ''
            };
            pickerView = 'quick-edit';
            renderPicker();
          });
        });
        pickerEl.querySelector('[data-pk-act="open-studio"]')?.addEventListener('click', () => openModal('agents'));
        pickerEl.querySelector('[data-pk-act="open-orch"]')?.addEventListener('click', () => openModal('orchestrator'));
        pickerEl.querySelector('[data-pk-act="open-audit"]')?.addEventListener('click', () => openModal('audit'));
        pickerEl.querySelectorAll('[data-pk-pick]').forEach((b) => {
          b.addEventListener('mousedown', (e) => e.preventDefault());
          b.addEventListener('click', () => {
            const id = b.getAttribute('data-pk-pick');
            const hit = (snapshot?.agents || []).find((x) => x.id === id);
            if (!hit) return;
            const replaceLen = pendingMentionReplaceLen;
            closePicker();
            void insertMentionIntoComposer(hit, replaceLen);
          });
        });
      }

      /* ----------------------------------------------------------------------
       * 完整工坊模态弹窗（⌥⇧S 或浮层点「管理」）
       * ---------------------------------------------------------------------- */
      function renderAgentEditor() {
        const a = editingAgent;
        const providers = snapshot?.providers || [];
        const clis = snapshot?.clis || [];
        const activeProv = providers.find((p) => p.id === (a.providerId || 'magpie-local')) || providers[0] || null;
        const models = activeProv?.models || [];
        const isCli = a.engine === 'cli';
        const hasModelInList = Boolean(a.model && models.some((m) => m.id === a.model));
        const useManualModel = customModelInput || models.length === 0 || (Boolean(a.model) && !hasModelInList);

        const provOptions = providers
          .map(
            (p) =>
              `<option value="${esc(p.id)}"${p.id === a.providerId ? ' selected' : ''}>${esc(p.name)}${p.online ? ` (${p.models.length} 个模型)` : ' (未连接)'}</option>`
          )
          .join('');
        const cliOptions = clis
          .map(
            (c) =>
              `<option value="${esc(c.id)}"${c.id === a.cliProvider ? ' selected' : ''}>${esc(c.name)}${c.installed ? '' : ' (未安装)'}</option>`
          )
          .join('');

        return (
          `<div class="msa-editor">` +
          `<div class="msa-editor-head"><span>${a._isNew ? '新建外部模型助手' : `编辑助手 · ${esc(a.name)}`}</span>` +
          `<button type="button" class="msa-btn is-ghost" data-msa-act="cancel-agent">返回列表</button></div>` +
          `<div class="msa-form-grid">` +
          `<label class="msa-field"><span>助手称呼（用于 @ 呼出）</span><input type="text" id="msa-f-name" value="${esc(a.name || '')}" placeholder="如 逻辑kimi / GPT二审" /></label>` +
          `<label class="msa-field"><span>英文 ID（留空自动生成）</span><input type="text" id="msa-f-id" value="${esc(a.id || '')}" placeholder="如 gpt-reviewer" ${a._isNew ? '' : 'readonly'} /></label>` +
          `<div class="msa-field"><span>接入方式</span>` +
          `<div class="msa-seg"><button type="button" class="msa-seg-btn${!isCli ? ' is-active' : ''}" data-msa-engine="http">Magpie / API 网关</button>` +
          `<button type="button" class="msa-seg-btn${isCli ? ' is-active' : ''}" data-msa-engine="cli">本机 CLI</button></div></div>` +
          (isCli
            ? `<label class="msa-field"><span>本机 CLI</span><select id="msa-f-cli">${cliOptions}</select></label>` +
              `<label class="msa-field"><span>指定模型（留空用默认）</span><input type="text" id="msa-f-model" value="${esc(a.model || '')}" placeholder="如 gpt-5.3-codex / sonnet" /></label>` +
              `<label class="msa-field"><span>文件权限</span><select id="msa-f-perm">` +
              `<option value="read-only"${a.permissionMode !== 'workspace-write' ? ' selected' : ''}>只读沙箱（推荐）</option>` +
              `<option value="workspace-write"${a.permissionMode === 'workspace-write' ? ' selected' : ''}>允许修改工作区文件</option>` +
              `</select></label>`
            : `<label class="msa-field"><span>模型来源</span><select id="msa-f-provider">${provOptions}</select></label>` +
              `<label class="msa-field msa-span-2"><span>选择模型</span>` +
              `<div class="msa-model-row">` +
              (useManualModel
                ? `<input type="text" id="msa-f-model" value="${esc(a.model || '')}" placeholder="输入模型 ID（自动拦截 antigravity/*）" />`
                : `<select id="msa-f-model">${renderGroupedModelOptions(models, a.model || '')}</select>`) +
              (models.length > 0
                ? `<button type="button" class="msa-btn is-ghost" data-msa-act="toggle-manual-model">${useManualModel ? '选列表' : '手填'}</button>`
                : '') +
              `</div></label>` +
              `<label class="msa-field"><span>推理深度（可选）</span><select id="msa-f-effort">` +
              `<option value=""${!a.reasoningEffort ? ' selected' : ''}>跟随模型默认</option>` +
              `<option value="low"${a.reasoningEffort === 'low' ? ' selected' : ''}>Low</option>` +
              `<option value="medium"${a.reasoningEffort === 'medium' ? ' selected' : ''}>Medium</option>` +
              `<option value="high"${a.reasoningEffort === 'high' ? ' selected' : ''}>High</option>` +
              `<option value="xhigh"${a.reasoningEffort === 'xhigh' ? ' selected' : ''}>XHigh</option>` +
              `</select></label>`) +
          `<label class="msa-field"><span>超时（秒）</span><input type="number" id="msa-f-timeout" min="15" max="300" value="${Number(a.timeoutSec) || 120}" /></label>` +
          `<label class="msa-field msa-span-2"><span>擅长什么（一句话简介）</span><input type="text" id="msa-f-desc" value="${esc(a.description || '')}" placeholder="如：负责代码二审、抓边界 Bug 与安全风险" /></label>` +
          `<label class="msa-field msa-span-2"><span>人设指令（System Prompt）</span><textarea id="msa-f-prompt" rows="3" placeholder="定义该助手的评审视角与输出风格">${esc(a.systemPrompt || '')}</textarea></label>` +
          `</div>` +
          `<div class="msa-editor-foot">` +
          `<button type="button" class="msa-btn is-ghost" data-msa-act="cancel-agent">取消</button>` +
          `<button type="button" class="msa-btn is-primary" data-msa-act="save-agent">保存助手</button>` +
          `</div></div>`
        );
      }

      function renderProviderEditor() {
        const p = editingProvider;
        return (
          `<div class="msa-editor">` +
          `<div class="msa-editor-head"><span>${p._isNew ? '新增 OpenAI 兼容网关' : `编辑来源 · ${esc(p.name)}`}</span>` +
          `<button type="button" class="msa-btn is-ghost" data-msa-act="cancel-provider">返回</button></div>` +
          `<div class="msa-form-grid">` +
          `<label class="msa-field"><span>名称</span><input type="text" id="msa-p-name" value="${esc(p.name || '')}" placeholder="如 DeepSeek 官方 API" /></label>` +
          `<label class="msa-field"><span>标识 ID</span><input type="text" id="msa-p-id" value="${esc(p.id || '')}" placeholder="如 deepseek" ${p._isNew ? '' : 'readonly'} /></label>` +
          `<label class="msa-field msa-span-2"><span>Base URL（含 /v1）</span><input type="text" id="msa-p-url" value="${esc(p.baseUrl || '')}" placeholder="如 http://127.0.0.1:3425/v1 或 https://api.deepseek.com/v1" /></label>` +
          `<label class="msa-field"><span>认证方式</span><select id="msa-p-auth">` +
          `<option value="none"${p.authMode !== 'bearer' ? ' selected' : ''}>无需密钥（本地网关）</option>` +
          `<option value="bearer"${p.authMode === 'bearer' ? ' selected' : ''}>Bearer API Key</option>` +
          `</select></label>` +
          `<label class="msa-field"><span>API Key 或 \${ENV_VAR}（0600 隔离保存）</span><input type="password" id="msa-p-key" value="" placeholder="${p.hasKey ? `已保存 ${esc(p.keyPreview)}，留空保持不变` : '如 ${DEEPSEEK_API_KEY} 或 sk-...'}" /></label>` +
          `</div>` +
          `<div class="msa-editor-foot">` +
          `<button type="button" class="msa-btn is-ghost" data-msa-act="cancel-provider">取消</button>` +
          `<button type="button" class="msa-btn is-primary" data-msa-act="save-provider">保存并测连通</button>` +
          `</div></div>`
        );
      }

      function renderAgentsTab() {
        if (editingAgent) return renderAgentEditor();
        const allAgents = snapshot?.agents || [];
        const agents = filterSubagentListByTab(allAgents, engineFilter);
        const presets = snapshot?.presets || [];

        const byAgent = snapshot?.usageSummary?.byAgent || {};
        const cardsHtml = agents.length
          ? agents
              .map((a) => {
                const provLabel = a.providerId === 'magpie-local' ? 'Magpie' : a.providerId;
                const modelChip =
                  a.engine === 'cli'
                    ? `${a.cliProvider.toUpperCase()} CLI${a.model ? ` · ${a.model}` : ''}`
                    : `${provLabel} · ${a.model || '未选模型'}`;
                const stat = byAgent[a.id];
                const statText = stat && stat.calls > 0 ? `${stat.calls} 次 · ${formatTok(stat.totalTokens)} tok` : a.id;
                const testRec = testResults.get(a.id);
                const isTesting = testingAgentId === a.id;
                const testUsageStr = testRec?.usage ? ` · ${formatUsageInline(testRec.usage)}` : '';
                const testBox = testRec
                  ? `<div class="msa-test-out${testRec.ok ? '' : ' is-err'}">` +
                    `<div class="msa-test-meta">${testRec.ok ? `试跑通过 · ${(testRec.durationMs / 1000).toFixed(1)}s · ${esc(testRec.model || '')}${esc(testUsageStr)}` : `试跑失败 · ${esc(testRec.error || '')}`}</div>` +
                    (testRec.output ? `<div class="msa-test-body">${esc(testRec.output.slice(0, 320))}</div>` : '') +
                    `</div>`
                  : '';
                return (
                  `<div class="msa-card${a.enabled ? '' : ' is-off'}">` +
                  `<div class="msa-card-top">` +
                  `<div class="msa-card-identity">` +
                  `<span class="msa-dot ${a.ready ? 'is-ready' : 'is-warn'}" title="${esc(a.ready ? '就绪' : a.unavailableReason || '未就绪')}"></span>` +
                  `<span class="msa-card-name">@${esc(a.name)}</span>` +
                  `<span class="msa-model-tag" title="${esc(modelChip)}">${esc(modelChip)}</span>` +
                  (a.permissionMode === 'workspace-write' ? `<span class="msa-badge is-write">可写</span>` : '') +
                  `</div>` +
                  `<div class="msa-card-ops">` +
                  `<button type="button" class="msa-btn is-primary" data-msa-use="${esc(a.id)}"${!a.enabled || !a.ready ? ' disabled' : ''}>去 @他</button>` +
                  `<button type="button" class="msa-btn is-ghost" data-msa-test="${esc(a.id)}"${isTesting || !a.enabled ? ' disabled' : ''}>${isTesting ? '试跑中…' : '试跑'}</button>` +
                  `<button type="button" class="msa-btn is-ghost" data-msa-edit="${esc(a.id)}">编辑</button>` +
                  `<button type="button" class="msa-btn is-ghost" data-msa-toggle="${esc(a.id)}">${a.enabled ? '停用' : '启用'}</button>` +
                  `<button type="button" class="msa-btn is-danger-ghost" data-msa-del="${esc(a.id)}" aria-label="删除" title="删除">×</button>` +
                  `</div></div>` +
                  `<div class="msa-card-desc">` +
                  `<span>${!a.ready && a.unavailableReason ? `<span class="msa-warn-txt">${esc(a.unavailableReason)}</span>` : esc(a.description || '在聊天里直接 @他 说话即可')}</span>` +
                  `<span class="msa-id-hint" title="外部子 Agent 独立消耗，不计入主 Agent 模型额度">${esc(statText)}</span>` +
                  `</div>` +
                  `${testBox}` +
                  `</div>`
                );
              })
              .join('')
          : `<div class="msa-empty">还没有外部模型助手 · 点下方模板或切到「模型来源」挑个 Magpie 模型一键添加</div>`;

        const presetsHtml = presets
          .map(
            (p) =>
              `<button type="button" class="msa-preset" data-msa-preset="${esc(p.id)}">` +
              `<span class="msa-preset-top"><span>${esc(p.name)}</span><span class="msa-badge is-${p.engine}">${p.engine === 'cli' ? p.cliProvider : 'Magpie'}</span></span>` +
              `<span class="msa-preset-desc">${esc(p.description)}</span>` +
              `</button>`
          )
          .join('');

        return (
          `<div class="msa-toolbar">` +
          `<div class="msa-seg">` +
          `<button type="button" class="msa-seg-btn${engineFilter === 'all' ? ' is-active' : ''}" data-msa-filter="all">全部 ${allAgents.length}</button>` +
          `<button type="button" class="msa-seg-btn${engineFilter === 'http' ? ' is-active' : ''}" data-msa-filter="http">网关</button>` +
          `<button type="button" class="msa-seg-btn${engineFilter === 'cli' ? ' is-active' : ''}" data-msa-filter="cli">CLI</button>` +
          `</div>` +
          `<div class="msa-toolbar-right">` +
          `<button type="button" class="msa-btn is-ghost" data-msa-act="refresh">${loading ? '探测中…' : '刷新'}</button>` +
          `<button type="button" class="msa-btn is-primary" data-msa-act="new-agent">+ 新建助手</button>` +
          `</div></div>` +
          `<div class="msa-list">${cardsHtml}</div>` +
          `<div class="msa-section-head"><span class="msa-section-title">一键预设模板</span></div>` +
          `<div class="msa-preset-grid">${presetsHtml}</div>`
        );
      }

      function renderProvidersTab() {
        if (editingProvider) return renderProviderEditor();
        const providers = snapshot?.providers || [];
        const clis = snapshot?.clis || [];

        const httpRows = providers
          .map((p) => {
            const models = Array.isArray(p.models) ? p.models : [];
            const isExpanded = expandedProviderId === p.id && models.length > 0;
            const quickModelsHtml = isExpanded
              ? `<div class="msa-quick-models">` +
                models
                  .slice(0, 24)
                  .map(
                    (m) =>
                      `<button type="button" class="msa-model-chip" data-msa-quick-model="${esc(m.id)}" data-msa-quick-prov="${esc(p.id)}" title="点击立即将该模型设为 Subagent 助手">+ ${esc(m.id)}</button>`
                  )
                  .join('') +
                (models.length > 24 ? `<span class="msa-id-hint">其余 ${models.length - 24} 个可在新建助手下拉中选用</span>` : '') +
                `</div>`
              : '';
            return (
              `<div class="msa-card">` +
              `<div class="msa-card-top">` +
              `<div class="msa-card-identity">` +
              `<span class="msa-dot ${p.online ? 'is-ready' : 'is-warn'}"></span>` +
              `<span class="msa-card-name">${esc(p.name)}</span>` +
              `<span class="msa-model-tag">${esc(p.baseUrl)}</span>` +
              `</div>` +
              `<div class="msa-card-ops">` +
              (models.length > 0
                ? `<button type="button" class="msa-btn is-ghost" data-msa-expand-prov="${esc(p.id)}">${isExpanded ? '收起模型' : `选模型 (${models.length})`}</button>`
                : '') +
              `<button type="button" class="msa-btn is-ghost" data-msa-probe="${esc(p.id)}">测连通</button>` +
              `<button type="button" class="msa-btn is-ghost" data-msa-edit-prov="${esc(p.id)}">编辑</button>` +
              (!p.builtin ? `<button type="button" class="msa-btn is-danger-ghost" data-msa-del-prov="${esc(p.id)}" aria-label="删除">×</button>` : '') +
              `</div></div>` +
              `<div class="msa-provider-note">` +
              (p.online
                ? `已连接 · ${models.length} 个模型可直接点选设为助手` +
                  (p.id === 'magpie-local' ? '（无需在 Magpie 中打开 Antigravity 开关）' : '') +
                  (p.blockedLoopbackCount > 0 ? ` · 已拦截 ${p.blockedLoopbackCount} 个回环模型` : '')
                : `未连接 · ${esc(p.probeError || '请先启动对应服务')}`) +
              (p.hasKey ? ` · 密钥 ${esc(p.keyPreview)}` : '') +
              `</div>${quickModelsHtml}</div>`
            );
          })
          .join('');

        const cliRows = clis
          .map(
            (c) =>
              `<div class="msa-cli-item">` +
              `<span class="msa-dot ${c.installed ? 'is-ready' : 'is-warn'}"></span>` +
              `<strong>${esc(c.name)}</strong>` +
              `<span class="msa-cli-meta">${c.installed ? esc(c.version || '已就绪') : '未安装'}</span>` +
              `</div>`
          )
          .join('');

        return (
          `<div class="msa-toolbar">` +
          `<span class="msa-section-title">网关与模型发现</span>` +
          `<div class="msa-toolbar-right">` +
          `<button type="button" class="msa-btn is-ghost" data-msa-act="refresh">${loading ? '探测中…' : '刷新'}</button>` +
          `<button type="button" class="msa-btn is-primary" data-msa-act="new-provider">+ 添加 API 网关</button>` +
          `</div></div>` +
          `<div class="msa-list">${httpRows}</div>` +
          `<div class="msa-section-head"><span class="msa-section-title">本机官方 CLI（默认只读沙箱）</span></div>` +
          `<div class="msa-list-table">${cliRows}</div>`
        );
      }

      function encodeOrchSlotValue(slot) {
        if (!slot || !slot.kind) return '';
        if (slot.kind === 'agent') return `agent:${slot.agentId}`;
        if (slot.kind === 'cli') return `cli:${slot.cliProvider}`;
        if (slot.kind === 'http') return `http:${slot.providerId || 'magpie-local'}:${slot.model}`;
        return '';
      }

      function decodeOrchSlotValue(val) {
        const s = String(val || '');
        if (!s) return { kind: '', providerId: 'magpie-local', model: '', cliProvider: '', agentId: '' };
        if (s.startsWith('agent:')) {
          return { kind: 'agent', providerId: '', model: '', cliProvider: '', agentId: s.slice(6) };
        }
        if (s.startsWith('cli:')) {
          return { kind: 'cli', providerId: '', model: '', cliProvider: s.slice(4), agentId: '' };
        }
        if (s.startsWith('http:')) {
          const rest = s.slice(5);
          const idx = rest.indexOf(':');
          const providerId = idx > 0 ? rest.slice(0, idx) : 'magpie-local';
          const model = idx > 0 ? rest.slice(idx + 1) : rest;
          return { kind: 'http', providerId, model, cliProvider: '', agentId: '' };
        }
        return { kind: '', providerId: 'magpie-local', model: '', cliProvider: '', agentId: '' };
      }

      function renderOrchestratorModelOptions(selectedSlot) {
        const curVal = encodeOrchSlotValue(selectedSlot);
        const providers = (snapshot?.providers || []).filter((p) => p.enabled && p.online && Array.isArray(p.models) && p.models.length > 0);
        const clis = (snapshot?.clis || []).filter((c) => c.installed);
        const agents = (snapshot?.agents || []).filter((a) => a.enabled);

        let html = `<option value="">${esc(L('不启用（仅用主模型）', 'Disabled (main model only)'))}</option>`;
        let matched = curVal === '';

        // 1. 直接选 Magpie / 网关模型（按上游来源分组）
        for (const p of providers) {
          const groups = new Map();
          for (const m of p.models) {
            const g = m.ownedBy || (String(m.id).includes('/') ? String(m.id).split('/')[0] : p.name);
            const label = `${p.id === 'magpie-local' ? 'Magpie' : p.name} · ${g}`;
            if (!groups.has(label)) groups.set(label, []);
            groups.get(label).push(m);
          }
          for (const [groupLabel, list] of groups.entries()) {
            html += `<optgroup label="${esc(groupLabel)}">`;
            for (const m of list) {
              const v = `http:${p.id}:${m.id}`;
              if (v === curVal) matched = true;
              html += `<option value="${esc(v)}"${v === curVal ? ' selected' : ''}>${esc(m.id)}</option>`;
            }
            html += `</optgroup>`;
          }
        }

        // 2. 本机官方 CLI
        if (clis.length > 0) {
          html += `<optgroup label="本机官方 CLI（只读沙箱）">`;
          for (const c of clis) {
            const v = `cli:${c.id}`;
            if (v === curVal) matched = true;
            html += `<option value="${esc(v)}"${v === curVal ? ' selected' : ''}>${esc(c.name)}</option>`;
          }
          html += `</optgroup>`;
        }

        // 3. 已自定义人设的助手
        if (agents.length > 0) {
          html += `<optgroup label="我的自定义助手">`;
          for (const a of agents) {
            const v = `agent:${a.id}`;
            if (v === curVal) matched = true;
            html += `<option value="${esc(v)}"${v === curVal ? ' selected' : ''}>@${esc(a.name)}</option>`;
          }
          html += `</optgroup>`;
        }

        // 兜底保留已保存但当前离线的模型选项，避免被静默重置
        if (!matched && curVal) {
          const fallbackLabel = selectedSlot.model || selectedSlot.cliProvider || selectedSlot.agentId || curVal;
          html += `<option value="${esc(curVal)}" selected>${esc(fallbackLabel)}（当前离线）</option>`;
        }
        return html;
      }

      function renderOrchestratorTab() {
        const orch = snapshot?.orchestrator || { enabled: false, executor: {}, reviewer: {}, activeCount: 0 };
        const isOn = Boolean(orch.enabled);
        const footNote = !isOn
          ? L('未开启 · 零常驻规则开销（随时可在聊天中手动 @子Agent）', 'Disabled · zero Always-On rule overhead (you can still @mention subagents anytime)')
          : orch.activeCount > 0
            ? L('已同步至插件 Always-On 规则 · 外部模型消耗单独统计，不计入 Antigravity 主模型额度', 'Synced to Always-On rules · external model usage is tracked separately from Antigravity quota')
            : L('请先在下方为「执行器模型」或「审核模型」选择一个外部模型', 'Select an external model for Executor or Reviewer below to activate');

        return (
          `<div class="msa-orch-head">` +
          `<div>` +
          `<div class="msa-orch-heading">${esc(L('Orchestrator 外部模型设置', 'External Orchestrator Settings'))}</div>` +
          `<div class="msa-orch-lead">${esc(L('选择外部模型与当前主模型搭配协同，将重执行或二审分流到 Magpie / 本机 CLI，用更少的主模型额度获得高质量结果。', 'Pair your primary model with faster or specialized external models via Magpie / local CLIs to save primary quota while keeping high quality.'))}</div>` +
          `</div>` +
          `<button type="button" class="msa-switch" role="switch" aria-checked="${isOn ? 'true' : 'false'}" data-orch-act="toggle-enabled" aria-label="${esc(L('开启或关闭外部模型编排', 'Toggle External Orchestrator'))}"></button>` +
          `</div>` +
          `<div class="msa-orch-card">` +
          `<div class="msa-orch-row">` +
          `<div class="msa-orch-row-copy">` +
          `<div class="msa-orch-row-title">${esc(L('Orchestrator 主模型', 'Orchestrator model'))}</div>` +
          `<div class="msa-orch-row-desc">${esc(L('负责规划任务、制定设计决策并整合最终结果。请在输入框左下角选择顶级模型。', 'Plans tasks, makes architectural decisions, and integrates results. Pick your top model in the composer selector.'))}</div>` +
          `</div>` +
          `<span class="msa-orch-pill-static">${esc(L('✦ 当前对话主模型', '✦ Active chat model'))}</span>` +
          `</div>` +
          `<div class="msa-orch-row">` +
          `<div class="msa-orch-row-copy">` +
          `<div class="msa-orch-row-title">${esc(L('执行器模型', 'Executor model'))}</div>` +
          `<div class="msa-orch-row-desc">${esc(L('负责执行计划：检索分析、实现起草、排查与测试。直接选择速度更快、成本更低的外部模型。', 'Executes scoped subtasks: code search, drafting, debugging, and checks. Pick a faster or lower-cost external model.'))}</div>` +
          `</div>` +
          `<select class="msa-orch-select" data-orch-slot="executor">${renderOrchestratorModelOptions(orch.executor)}</select>` +
          `</div>` +
          `<div class="msa-orch-row">` +
          `<div class="msa-orch-row-copy">` +
          `<div class="msa-orch-row-title">${esc(L('审核模型（可选）', 'Reviewer model (optional)'))}</div>` +
          `<div class="msa-orch-row-desc">${esc(L('负责在关键方案或较大改动前做独立二审与边界挑刺，不需要时保持“不启用”即可。', 'Provides independent second opinions and edge-case reviews before major changes. Leave disabled if not needed.'))}</div>` +
          `</div>` +
          `<select class="msa-orch-select" data-orch-slot="reviewer">${renderOrchestratorModelOptions(orch.reviewer)}</select>` +
          `</div>` +
          `</div>` +
          `<div class="msa-orch-foot-note">${esc(footNote)}</div>`
        );
      }

      function renderAuditTab() {
        const audit = snapshot?.audit || [];
        const sum = snapshot?.usageSummary || { totalCalls: 0, totalInputTokens: 0, totalOutputTokens: 0, totalTokens: 0 };
        if (!audit.length) {
          return `<div class="msa-empty">暂无调用记录 · 在输入框里 @ 任意助手直接跟他说话试试</div>`;
        }
        const pre = sum.hasEstimated ? '~' : '';
        const summaryHtml =
          `<div class="msa-usage-grid">` +
          `<div class="msa-usage-card">` +
          `<span class="msa-usage-k">子 Agent 累计总消耗</span>` +
          `<span class="msa-usage-v">${pre}${formatTok(sum.totalTokens)} tok</span>` +
          `<span class="msa-usage-sub">输入 ${pre}${formatTok(sum.totalInputTokens)} · 输出 ${pre}${formatTok(sum.totalOutputTokens)}</span>` +
          `</div>` +
          `<div class="msa-usage-card">` +
          `<span class="msa-usage-k">外援分担次数</span>` +
          `<span class="msa-usage-v">${sum.totalCalls} 次</span>` +
          `<span class="msa-usage-sub">近 ${audit.length} 条记录汇总</span>` +
          `</div>` +
          `<div class="msa-usage-card">` +
          `<span class="msa-usage-k">额度归属</span>` +
          `<span class="msa-usage-v is-ok">外部模型独立计费</span>` +
          `<span class="msa-usage-sub">不计入 Antigravity 主模型额度</span>` +
          `</div>` +
          `</div>`;

        return (
          `${summaryHtml}` +
          `<div class="msa-list-table">` +
          audit
            .map((r) => {
              const tokStr = Number(r.totalTokens) > 0
                ? `${r.estimated ? '~' : ''}${formatTok(r.totalTokens)} tok (${formatTok(r.inputTokens || 0)}↑ / ${formatTok(r.outputTokens || 0)}↓)`
                : r.ok
                  ? '—'
                  : r.error || '失败';
              const spdStr = r.tokensPerSec ? `${r.tokensPerSec} tok/s` : '';
              return (
                `<div class="msa-audit-row">` +
                `<span class="msa-dot ${r.ok ? 'is-ready' : 'is-err'}"></span>` +
                `<strong class="msa-audit-who">@${esc(r.agentName || r.agentId)}</strong>` +
                `<span class="msa-model-tag">${esc(r.model || r.engine)}</span>` +
                `<span class="msa-audit-tok">${esc(tokStr)}</span>` +
                (spdStr ? `<span class="msa-audit-spd">${esc(spdStr)}</span>` : '') +
                `<span class="msa-audit-time">${(Number(r.durationMs || 0) / 1000).toFixed(1)}s</span>` +
                `</div>`
              );
            })
            .join('') +
          `</div>`
        );
      }

      async function persistOrchestrator(nextOrch, toastMsg) {
        const res = await callSubagents({ action: 'saveOrchestrator', orchestrator: nextOrch });
        if (res?.ok) {
          snapshot = res;
          lastSnapshotAt = Date.now();
          syncComposerButton();
          injectOrchestratorIntoModelMenu();
          syncNativeModelsSettingsCard();
          if (isOpen) renderModal();
          if (toastMsg) showToast(toastMsg, 'ok');
        } else {
          showToast(res?.error || '保存编排失败', 'warn');
        }
      }

      function wireModalEvents() {
        if (!modalEl) return;
        modalEl.querySelector('[data-msa-act="close"]')?.addEventListener('click', closeModal);

        // 外部模型编排面板交互（极简模型直选）
        modalEl.querySelector('[data-orch-act="toggle-enabled"]')?.addEventListener('click', () => {
          const cur = snapshot?.orchestrator || { enabled: false, executor: {}, reviewer: {} };
          const nextEnabled = !cur.enabled;
          void persistOrchestrator(
            { ...cur, enabled: nextEnabled },
            nextEnabled ? '外部模型编排已开启' : '已关闭外部模型编排'
          );
        });
        modalEl.querySelectorAll('[data-orch-slot]').forEach((sel) => {
          sel.addEventListener('change', () => {
            const slotKey = sel.getAttribute('data-orch-slot') === 'reviewer' ? 'reviewer' : 'executor';
            const nextSlot = decodeOrchSlotValue(sel.value);
            const cur = snapshot?.orchestrator || { enabled: false, executor: {}, reviewer: {} };
            const hadAny = Boolean(cur.executor?.kind || cur.reviewer?.kind);
            const autoEnable = !cur.enabled && !hadAny && Boolean(nextSlot.kind);
            void persistOrchestrator(
              { ...cur, [slotKey]: nextSlot, enabled: autoEnable ? true : cur.enabled },
              autoEnable ? '已配置并开启外部模型编排' : '编排模型已更新'
            );
          });
        });
        modalEl.querySelectorAll('[data-msa-tab]').forEach((btn) => {
          btn.addEventListener('click', () => {
            activeTab = btn.getAttribute('data-msa-tab') || 'agents';
            editingAgent = null;
            editingProvider = null;
            customModelInput = false;
            renderModal();
          });
        });
        modalEl.querySelectorAll('[data-msa-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            engineFilter = btn.getAttribute('data-msa-filter') || 'all';
            renderModal();
          });
        });
        modalEl.querySelector('[data-msa-act="refresh"]')?.addEventListener('click', () => void refreshSnapshot(true));
        modalEl.querySelector('[data-msa-act="new-agent"]')?.addEventListener('click', () => {
          customModelInput = false;
          editingAgent = {
            _isNew: true,
            id: '',
            name: '',
            description: '',
            engine: 'http',
            providerId: 'magpie-local',
            cliProvider: 'codex',
            model: '',
            permissionMode: 'read-only',
            reasoningEffort: '',
            timeoutSec: 120,
            systemPrompt: ''
          };
          renderModal();
        });
        modalEl.querySelector('[data-msa-act="new-provider"]')?.addEventListener('click', () => {
          editingProvider = {
            _isNew: true,
            id: '',
            name: '',
            baseUrl: '',
            authMode: 'bearer',
            enabled: true
          };
          renderModal();
        });

        modalEl.querySelectorAll('[data-msa-preset]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const presetId = btn.getAttribute('data-msa-preset');
            const res = await callSubagents({ action: 'addPreset', presetId });
            if (res?.ok) {
              snapshot = res;
              lastSnapshotAt = Date.now();
              showToast('已添加助手，聊天里随时 @他 即可', 'ok');
              renderModal();
            } else {
              showToast(res?.error || '添加失败', 'warn');
            }
          });
        });

        modalEl.querySelectorAll('[data-msa-quick-model]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const modelId = btn.getAttribute('data-msa-quick-model') || '';
            const providerId = btn.getAttribute('data-msa-quick-prov') || 'magpie-local';
            const shortName = modelId.includes('/') ? modelId.split('/').pop() : modelId;
            customModelInput = false;
            activeTab = 'agents';
            editingAgent = {
              _isNew: true,
              id: suggestAgentIdFromModelOrName(modelId, shortName),
              name: shortName,
              description: `使用 ${modelId} 提供独立视角分析与评审`,
              engine: 'http',
              providerId,
              cliProvider: 'codex',
              model: modelId,
              permissionMode: 'read-only',
              reasoningEffort: '',
              timeoutSec: 120,
              systemPrompt: '请作为独立技术顾问直接分析问题与代码，给出明确结论、风险点和可执行建议。'
            };
            renderModal();
          });
        });

        modalEl.querySelectorAll('[data-msa-expand-prov]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-msa-expand-prov') || '';
            expandedProviderId = expandedProviderId === id ? '' : id;
            renderModal();
          });
        });

        modalEl.querySelectorAll('[data-msa-use]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-msa-use');
            const hit = (snapshot?.agents || []).find((a) => a.id === id);
            if (!hit) return;
            closeModal();
            void insertMentionIntoComposer(hit, 0);
          });
        });
        modalEl.querySelectorAll('[data-msa-edit]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-msa-edit');
            const hit = (snapshot?.agents || []).find((a) => a.id === id);
            if (hit) {
              customModelInput = false;
              editingAgent = Object.assign({ _isNew: false }, hit);
              renderModal();
            }
          });
        });
        modalEl.querySelectorAll('[data-msa-toggle]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-msa-toggle');
            const res = await callSubagents({ action: 'toggleAgent', id });
            if (res?.ok) {
              snapshot = res;
              renderModal();
            }
          });
        });
        modalEl.querySelectorAll('[data-msa-del]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-msa-del');
            const res = await callSubagents({ action: 'deleteAgent', id });
            if (res?.ok) {
              snapshot = res;
              testResults.delete(id);
              showToast(`已移除助手 ${id}`, 'ok');
              renderModal();
            }
          });
        });
        modalEl.querySelectorAll('[data-msa-test]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-msa-test');
            testingAgentId = id;
            renderModal();
            const res = await callSubagents({ action: 'testAgent', id }, 90000);
            testingAgentId = '';
            testResults.set(id, res);
            renderModal();
          });
        });

        modalEl.querySelectorAll('[data-msa-engine]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (!editingAgent) return;
            editingAgent.id = modalEl.querySelector('#msa-f-id')?.value || editingAgent.id;
            editingAgent.name = modalEl.querySelector('#msa-f-name')?.value || editingAgent.name;
            editingAgent.description = modalEl.querySelector('#msa-f-desc')?.value || editingAgent.description;
            editingAgent.systemPrompt = modalEl.querySelector('#msa-f-prompt')?.value || editingAgent.systemPrompt;
            editingAgent.engine = btn.getAttribute('data-msa-engine') === 'cli' ? 'cli' : 'http';
            renderModal();
          });
        });
        modalEl.querySelector('#msa-f-provider')?.addEventListener('change', (e) => {
          if (!editingAgent) return;
          editingAgent.providerId = e.target.value;
          customModelInput = false;
          renderModal();
        });
        modalEl.querySelector('[data-msa-act="toggle-manual-model"]')?.addEventListener('click', () => {
          if (!editingAgent) return;
          editingAgent.model = modalEl.querySelector('#msa-f-model')?.value || editingAgent.model;
          customModelInput = !customModelInput;
          renderModal();
        });
        modalEl.querySelector('[data-msa-act="cancel-agent"]')?.addEventListener('click', () => {
          editingAgent = null;
          customModelInput = false;
          renderModal();
        });
        modalEl.querySelector('[data-msa-act="save-agent"]')?.addEventListener('click', async () => {
          const name = (modalEl.querySelector('#msa-f-name')?.value || '').trim().replace(/^@+/, '');
          const model = (modalEl.querySelector('#msa-f-model')?.value || '').trim();
          const rawId = (modalEl.querySelector('#msa-f-id')?.value || '').trim();
          const id = rawId || suggestAgentIdFromModelOrName(model, name);
          const payload = {
            id,
            name: name || id,
            description: modalEl.querySelector('#msa-f-desc')?.value || '',
            engine: editingAgent.engine,
            providerId: modalEl.querySelector('#msa-f-provider')?.value || editingAgent.providerId || 'magpie-local',
            cliProvider: modalEl.querySelector('#msa-f-cli')?.value || editingAgent.cliProvider || 'codex',
            model,
            permissionMode: modalEl.querySelector('#msa-f-perm')?.value || 'read-only',
            reasoningEffort: modalEl.querySelector('#msa-f-effort')?.value || '',
            timeoutSec: Number(modalEl.querySelector('#msa-f-timeout')?.value || 120),
            systemPrompt: modalEl.querySelector('#msa-f-prompt')?.value || '',
            enabled: editingAgent.enabled !== false
          };
          const res = await callSubagents({ action: 'upsertAgent', agent: payload });
          if (res?.ok) {
            snapshot = res;
            lastSnapshotAt = Date.now();
            editingAgent = null;
            customModelInput = false;
            showToast(`已保存，聊天里直接 @${payload.name} 说话即可`, 'ok');
            renderModal();
          } else {
            showToast(res?.error || '保存失败', 'warn');
          }
        });

        modalEl.querySelectorAll('[data-msa-probe]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-msa-probe');
            const res = await callSubagents({ action: 'probeProvider', id });
            if (res?.ok) {
              showToast(`连接成功：发现 ${res.models?.length || 0} 个模型`, 'ok');
              void refreshSnapshot(true);
            } else {
              showToast(res?.error || '连接失败', 'warn');
            }
          });
        });
        modalEl.querySelectorAll('[data-msa-edit-prov]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = btn.getAttribute('data-msa-edit-prov');
            const hit = (snapshot?.providers || []).find((p) => p.id === id);
            if (hit) {
              editingProvider = Object.assign({ _isNew: false }, hit);
              renderModal();
            }
          });
        });
        modalEl.querySelectorAll('[data-msa-del-prov]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const id = btn.getAttribute('data-msa-del-prov');
            const res = await callSubagents({ action: 'deleteProvider', id });
            if (res?.ok) {
              snapshot = res;
              showToast(`已移除来源 ${id}`, 'ok');
              renderModal();
            } else {
              showToast(res?.error || '移除失败', 'warn');
            }
          });
        });
        modalEl.querySelector('[data-msa-act="cancel-provider"]')?.addEventListener('click', () => {
          editingProvider = null;
          renderModal();
        });
        modalEl.querySelector('[data-msa-act="save-provider"]')?.addEventListener('click', async () => {
          const name = (modalEl.querySelector('#msa-p-name')?.value || '').trim();
          const rawId = (modalEl.querySelector('#msa-p-id')?.value || '').trim();
          const payload = {
            id: rawId || suggestAgentIdFromModelOrName('', name),
            name: name || rawId,
            baseUrl: modalEl.querySelector('#msa-p-url')?.value || '',
            authMode: modalEl.querySelector('#msa-p-auth')?.value || 'none',
            apiKey: modalEl.querySelector('#msa-p-key')?.value || '',
            enabled: true
          };
          const res = await callSubagents({ action: 'upsertProvider', provider: payload });
          if (res?.ok) {
            snapshot = res;
            editingProvider = null;
            showToast('来源已保存', 'ok');
            renderModal();
          } else {
            showToast(res?.error || '保存失败', 'warn');
          }
        });
      }

      function renderModal() {
        if (!modalEl || !isOpen) return;
        const bodyHtml =
          activeTab === 'orchestrator'
            ? renderOrchestratorTab()
            : activeTab === 'providers'
              ? renderProvidersTab()
              : activeTab === 'audit'
                ? renderAuditTab()
                : renderAgentsTab();

        modalEl.innerHTML =
          `<div class="msa-header">` +
          `<div class="msa-title-row"><span class="msa-title-icon">${BOT_SVG}</span><span class="msa-title-text">${esc(L('外部模型 Subagent', 'External Subagents'))}</span><kbd>⌥⇧S</kbd></div>` +
          `<div class="msa-tabs">` +
          `<button type="button" class="msa-tab${activeTab === 'orchestrator' ? ' is-active' : ''}" data-msa-tab="orchestrator">${esc(L('编排模型', 'Orchestrator'))}</button>` +
          `<button type="button" class="msa-tab${activeTab === 'agents' ? ' is-active' : ''}" data-msa-tab="agents">${esc(L('我的助手', 'Subagents'))}</button>` +
          `<button type="button" class="msa-tab${activeTab === 'providers' ? ' is-active' : ''}" data-msa-tab="providers">${esc(L('模型来源', 'Providers'))}</button>` +
          `<button type="button" class="msa-tab${activeTab === 'audit' ? ' is-active' : ''}" data-msa-tab="audit">${esc(L('调用记录', 'Usage'))}</button>` +
          `</div>` +
          `<button type="button" class="msa-close" data-msa-act="close" aria-label="${esc(L('关闭', 'Close'))}">×</button>` +
          `</div>` +
          `<div class="msa-body">${bodyHtml}</div>`;

        wireModalEvents();
      }

      /* ----------------------------------------------------------------------
       * 全局键盘、@ 输入监听与点击关闭
       * ---------------------------------------------------------------------- */
      const onKeyDown = (e) => {
        if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyS') {
          e.preventDefault();
          if (isOpen) closeModal();
          else openModal();
          return;
        }
        // 已敲 @关键词 并匹配到子 Agent 时，按 Tab 一键上屏第一个匹配项
        if (
          e.key === 'Tab' &&
          !e.shiftKey &&
          !e.metaKey &&
          !e.ctrlKey &&
          !e.altKey &&
          !e.isComposing &&
          activeMentionState &&
          activeMentionState.query &&
          activeMentionState.matches?.length > 0
        ) {
          e.preventDefault();
          e.stopPropagation();
          const first = activeMentionState.matches[0];
          const replaceLen = activeMentionState.replaceLen;
          void insertMentionIntoComposer(first, replaceLen);
          return;
        }
        if (e.key === 'Escape') {
          if (orchPopOpen) {
            e.preventDefault();
            closeOrchUsagePopover();
            return;
          }
          if (pickerOpen) {
            e.preventDefault();
            closePicker();
            return;
          }
          if (isOpen) {
            e.preventDefault();
            closeModal();
            return;
          }
          hideMentionBar();
        }
      };

      const onInputOrCaret = () => {
        scheduleSyncMentionBar();
      };

      const onDocClickCapture = (e) => {
        if (e.target?.closest?.('[data-testid="model-selector-trigger"]')) {
          scheduleModelMenuInjection();
        }
        if (orchPopOpen && orchPopEl && !orchPopEl.contains(e.target) && !e.target?.closest?.(`#${ORCH_PILL_ID}`)) {
          closeOrchUsagePopover();
        }
        if (pickerOpen && pickerEl && !pickerEl.contains(e.target) && !e.target?.closest?.(`#${COMPOSER_BTN_ID}`)) {
          closePicker();
        }
        if (document.getElementById(MENTION_ID) && !e.target?.closest?.(`#${MENTION_ID}, .surface-composer`)) {
          hideMentionBar();
        }
      };

      const onResize = () => {
        if (pickerOpen) positionPicker();
        if (orchPopOpen) positionOrchPop();
        const liveBar = document.getElementById(MENTION_ID);
        if (liveBar) positionMentionBar(liveBar, findActiveComposer());
      };

      const onLocaleChanged = () => {
        if (disposed) return;
        syncComposerButton();
        syncNativeModelsSettingsCard();
        if (isOpen) renderModal();
        if (orchPopOpen) renderOrchUsagePopover();
        if (pickerOpen) renderPicker();
      };

      document.addEventListener('keydown', onKeyDown, true);
      document.addEventListener('input', onInputOrCaret, true);
      document.addEventListener('keyup', onInputOrCaret, true);
      document.addEventListener('selectionchange', onInputOrCaret);
      document.addEventListener('click', onDocClickCapture, true);
      window.addEventListener('resize', onResize);
      window.addEventListener('isdou:locale-changed', onLocaleChanged);

      if (document.body && typeof MutationObserver !== 'undefined') {
        settingsDomObs = new MutationObserver((mutations) => {
          if (document.querySelector('.settings-modal-container')) {
            for (let i = 0; i < mutations.length; i++) {
              const t = mutations[i].target;
              if (t && t.nodeType === 1 && t.closest?.(`#${SETTINGS_ORCH_ID}`)) continue;
              scheduleSettingsModelsSync();
              return;
            }
          } else if (document.getElementById(SETTINGS_ORCH_ID)) {
            document.getElementById(SETTINGS_ORCH_ID)?.remove();
          }
        });
        settingsDomObs.observe(document.body, { childList: true, subtree: true });
      }

      syncTimer = setInterval(() => {
        syncComposerButton();
        syncNativeModelsSettingsCard();
      }, 1400);
      usagePollTimer = setInterval(() => {
        if (!disposed && snapshot?.orchestrator?.enabled && document.visibilityState !== 'hidden') {
          void refreshSnapshot(false);
        }
      }, 12000);
      setTimeout(() => {
        syncComposerButton();
        syncNativeModelsSettingsCard();
        void refreshSnapshot(false);
      }, 650);

      window.__isdouModelSubagents = {
        open: openModal,
        close: closeModal,
        openPicker: (view) => openPicker(document.getElementById(COMPOSER_BTN_ID), view || 'list'),
        closePicker,
        syncSettingsCard: syncNativeModelsSettingsCard,
        isOpen: () => isOpen
      };

      window.__ag_cleanup_fns.push(() => {
        disposed = true;
        if (syncTimer) clearInterval(syncTimer);
        if (usagePollTimer) clearInterval(usagePollTimer);
        if (mentionRaf) cancelAnimationFrame(mentionRaf);
        if (settingsSyncRaf) cancelAnimationFrame(settingsSyncRaf);
        if (settingsDomObs) settingsDomObs.disconnect();
        if (modelMenuWatcher) clearInterval(modelMenuWatcher);
        document.removeEventListener('keydown', onKeyDown, true);
        document.removeEventListener('input', onInputOrCaret, true);
        document.removeEventListener('keyup', onInputOrCaret, true);
        document.removeEventListener('selectionchange', onInputOrCaret);
        document.removeEventListener('click', onDocClickCapture, true);
        window.removeEventListener('resize', onResize);
        window.removeEventListener('isdou:locale-changed', onLocaleChanged);
        document
          .querySelectorAll(`#${COMPOSER_BTN_ID}, #${MODEL_ROW_ID}, #${SETTINGS_ORCH_ID}, #${ORCH_PILL_ID}`)
          .forEach((el) => el.remove());
        hideMentionBar();
        document.getElementById(ORCH_POP_ID)?.remove();
        document.getElementById(PICKER_ID)?.remove();
        document.getElementById(BACKDROP_ID)?.remove();
        delete window.__ag_on_subagents_response;
        delete window.__isdouModelSubagents;
      });
    })();
  }
