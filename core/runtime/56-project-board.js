/**
 * Part 56: 项目看板入口与主题内嵌桥接引擎
 *
 * - 入口：紧贴左侧边栏「UI 资产库」正下方注入同风格导航行「项目看板」（全局快捷键 ⌥⇧B）
 * - 单一真相：复用 plugins/project-board 同一套后端引擎与自包含单文件前端 UI
 * - 原生联动：自动把侧栏自定义项目图标同步给看板，并支持从看板卡片一键跳回项目对话或打开 UI 资产库
 */
  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.projectBoard !== false) {
    (() => {
      const SIDEBAR_ROW_ID = 'isdou-projectboard-sidebar-row';
      const BACKDROP_ID = 'isdou-projectboard-backdrop';
      const MODAL_ID = 'isdou-projectboard-modal';
      const IFRAME_ID = 'isdou-projectboard-iframe';
      const ICON_STORAGE_KEY = 'isdou.projectIconsV1';
      const SHORTCUT_LABEL = boot.platform === 'darwin' ? '⌥⇧B' : 'Alt+Shift+B';

      const BOARD_SVG =
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<rect x="3" y="3" width="5" height="18" rx="1.4"></rect>' +
        '<rect x="9.5" y="3" width="5" height="12" rx="1.4"></rect>' +
        '<rect x="16" y="3" width="5" height="15" rx="1.4"></rect>' +
        '</svg>';

      const CLOSE_SVG =
        '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
        '<path d="M18 6 6 18M6 6l12 12"></path>' +
        '</svg>';

      const prevCleanup = window.__ag_cleanup_project_board;
      if (typeof prevCleanup === 'function') {
        try {
          prevCleanup();
        } catch {}
      }

      let disposed = false;
      let isOpen = false;
      let cachedHtml = '';
      let reqSeq = 1;
      let lastIconsSig = '';
      let lastVisibleCount = Number.isFinite(window.__ag_pb_last_count) ? window.__ag_pb_last_count : null;
      let sidebarObs = null;
      let syncTimer = 0;
      let themeObs = null;
      const pendingReqs = new Map();

      window.__ag_on_project_board_response = (reqId, payload) => {
        const cb = pendingReqs.get(String(reqId));
        if (!cb) return;
        pendingReqs.delete(String(reqId));
        cb(payload);
      };

      function callProjectBoard(payload = {}) {
        return new Promise((resolve) => {
          if (typeof window.__agProjectBoardRequest !== 'function') {
            resolve({ ok: false, error: '项目看板守护进程未连接' });
            return;
          }
          const reqId = 'pb_' + Date.now() + '_' + reqSeq++;
          const timer = setTimeout(() => {
            if (pendingReqs.has(reqId)) {
              pendingReqs.delete(reqId);
              resolve({ ok: false, error: '请求超时' });
            }
          }, 25000);
          pendingReqs.set(reqId, (res) => {
            clearTimeout(timer);
            resolve(res || { ok: false, error: '空响应' });
          });
          try {
            window.__agProjectBoardRequest(JSON.stringify(Object.assign({ reqId }, payload)));
          } catch (err) {
            clearTimeout(timer);
            pendingReqs.delete(reqId);
            resolve({ ok: false, error: err?.message || '调用失败' });
          }
        });
      }

      function isHostDarkMode() {
        if (document.documentElement?.getAttribute('data-ag-theme-mode') === 'dark') return true;
        return Boolean(document.body?.classList?.contains('dark'));
      }

      function readHostThemePayload() {
        const dark = isHostDarkMode();
        const cs = document.documentElement ? getComputedStyle(document.documentElement) : null;
        const pick = (name, fallback) => {
          const v = cs?.getPropertyValue(name)?.trim();
          return v || fallback;
        };
        return {
          type: 'isdou-pb-theme',
          theme: dark ? 'dark' : 'light',
          variables: {
            '--color-background-primary': pick('--isdou-canvas-bg', dark ? '#111214' : '#ffffff'),
            '--color-background-secondary': pick('--isdou-sidebar-bg', dark ? '#17181c' : '#f7f8fa'),
            '--color-background-tertiary': pick('--isdou-chip-bg', dark ? '#1f2127' : '#f0f1f4'),
            '--color-text-primary': pick('--isdou-fg-primary', dark ? '#f4f4f6' : '#16171a'),
            '--color-text-secondary': pick('--isdou-fg-secondary', dark ? '#a1a5b0' : '#494e56'),
            '--color-text-tertiary': pick('--isdou-fg-muted', dark ? '#757a86' : '#656b75'),
            '--color-border-primary': pick('--isdou-sidebar-border', dark ? 'rgba(255,255,255,0.12)' : 'rgba(24,24,27,0.12)'),
            '--color-border-secondary': pick('--isdou-sidebar-divider', dark ? 'rgba(255,255,255,0.07)' : 'rgba(24,24,27,0.07)')
          }
        };
      }

      function pushThemeToIframe() {
        const iframe = document.getElementById(IFRAME_ID);
        if (!iframe || !iframe.contentWindow) return;
        try {
          iframe.contentWindow.postMessage(readHostThemePayload(), '*');
        } catch {}
      }

      function syncIconsToDaemon() {
        try {
          const raw = localStorage.getItem(ICON_STORAGE_KEY) || '';
          if (!raw || raw === lastIconsSig) return;
          const parsed = JSON.parse(raw);
          if (!parsed || typeof parsed !== 'object') return;
          lastIconsSig = raw;
          void callProjectBoard({ action: 'syncIcons', icons: parsed });
        } catch {}
      }

      function updateSidebarCount(count) {
        const numeric = Number(count);
        lastVisibleCount = Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : 0;
        window.__ag_pb_last_count = lastVisibleCount;
        const row = document.getElementById(SIDEBAR_ROW_ID);
        const badge = row?.querySelector('.pb-sb-count');
        if (!badge) return;
        badge.textContent = lastVisibleCount > 0 ? String(lastVisibleCount) : '';
      }

      function refreshSidebarSummary() {
        if (disposed) return;
        syncIconsToDaemon();
        void callProjectBoard({ action: 'summary' }).then((res) => {
          if (!disposed && res?.ok) {
            updateSidebarCount(res.visibleCount);
          }
        });
      }

      function syncSidebarRow() {
        if (disposed) return;
        const sidebar = findConversationSidebar();
        let row = document.getElementById(SIDEBAR_ROW_ID);
        if (!sidebar) {
          if (row && !isConversationSidebarStructure(row.parentElement)) row.remove();
          return;
        }
        if (!row) {
          row = document.createElement('button');
          row.id = SIDEBAR_ROW_ID;
          row.type = 'button';
          row.setAttribute('data-ag-i18n-exclude', 'true');
          row.title = `项目看板 (${SHORTCUT_LABEL})`;
          const initialCount = Number(lastVisibleCount) > 0 ? String(lastVisibleCount) : '';
          row.innerHTML =
            `<span class="pb-sb-left">${BOARD_SVG}<span>项目看板</span></span>` +
            `<span class="pb-sb-count">${initialCount}</span>`;
          row.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            void toggleModal();
          });
        }

        // 优先紧贴「UI 资产库」行正下方；若资产库未开启则跟在侧栏头后或滚动区前
        const assetRow = document.getElementById('isdou-assetlib-sidebar-row');
        const sbHeader = document.getElementById('isdou-t3-sidebar-header');
        const scrollArea = findSidebarScrollArea(sidebar);

        if (assetRow && assetRow.parentElement === sidebar) {
          if (row.previousElementSibling !== assetRow) assetRow.insertAdjacentElement('afterend', row);
        } else if (sbHeader && sbHeader.parentElement === sidebar) {
          if (row.previousElementSibling !== sbHeader) sbHeader.insertAdjacentElement('afterend', row);
        } else if (scrollArea && scrollArea.parentElement === sidebar) {
          if (row.nextElementSibling !== scrollArea) sidebar.insertBefore(row, scrollArea);
        } else if (row.parentElement !== sidebar || sidebar.firstElementChild !== row) {
          sidebar.prepend(row);
        }
      }

      function navigateToProjectConversation(projectId, conversationId) {
        closeModal();
        if (conversationId) {
          const link = document.querySelector(`a[href*="/c/${CSS.escape(conversationId)}"]`);
          if (link) {
            link.click();
            return;
          }
          try {
            window.history.pushState({}, '', `/c/${conversationId}`);
            window.dispatchEvent(new PopStateEvent('popstate'));
            return;
          } catch {}
        }
        if (projectId) {
          const projLink =
            document.querySelector(`a[href*="project=${CSS.escape(projectId)}"]`) ||
            document.querySelector(`[data-sidebar-section-drop-id="${CSS.escape(projectId)}"] button, [data-sidebar-section-drop-id="${CSS.escape(projectId)}"] a`);
          if (projLink) projLink.click();
        }
      }

      function handleIframeMessage(event) {
        const iframe = document.getElementById(IFRAME_ID);
        if (!iframe || event.source !== iframe.contentWindow) return;
        const msg = event.data;
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'isdou-pb-ready') {
          pushThemeToIframe();
          return;
        }

        if (msg.type === 'isdou-pb-call') {
          const reqId = String(msg.reqId || '');
          const tool = String(msg.tool || '');
          const args = msg.args && typeof msg.args === 'object' ? msg.args : {};
          void callProjectBoard({ action: 'callTool', tool, args }).then((res) => {
            if (!iframe.contentWindow) return;
            try {
              iframe.contentWindow.postMessage(
                {
                  type: 'isdou-pb-response',
                  reqId,
                  ok: Boolean(res?.ok),
                  data: res?.data,
                  error: res?.error || ''
                },
                '*'
              );
            } catch {}
            if (res?.ok && (tool === 'board_reorder_column' || tool === 'update_project_status' || tool === 'update_project_meta')) {
              refreshSidebarSummary();
            }
          });
          return;
        }

        if (msg.type === 'isdou-pb-host-action') {
          if (msg.action === 'openProject') {
            navigateToProjectConversation(msg.projectId, msg.conversationId);
          } else if (msg.action === 'openAssets') {
            if (typeof window.__isdouAssetLibrary?.open === 'function') {
              window.__isdouAssetLibrary.open({
                projectId: msg.projectId || '',
                projectName: msg.projectName || '',
                overBoard: true
              });
            } else {
              let toast = document.getElementById('isdou-drop-toast');
              if (!toast && document.body) {
                toast = document.createElement('div');
                toast.id = 'isdou-drop-toast';
                toast.setAttribute('data-ag-i18n-exclude', 'true');
                document.body.appendChild(toast);
              }
              if (toast) {
                toast.dataset.tone = 'error';
                toast.textContent = '请先在主题设置中开启「项目 UI 资产库」模块';
                toast.classList.add('is-visible');
                clearTimeout(toast.__pbTimer);
                toast.__pbTimer = setTimeout(() => toast.classList.remove('is-visible'), 2500);
              }
            }
          } else if (msg.action === 'openExternal' && typeof msg.url === 'string' && /^https?:\/\//i.test(msg.url)) {
            window.open(msg.url, '_blank', 'noopener,noreferrer');
          } else if (msg.action === 'close') {
            closeModal();
          }
        }
      }

      async function openModal() {
        if (disposed || isOpen) return;
        isOpen = true;
        syncIconsToDaemon();

        let backdrop = document.getElementById(BACKDROP_ID);
        if (!backdrop) {
          backdrop = document.createElement('div');
          backdrop.id = BACKDROP_ID;
          backdrop.setAttribute('data-ag-i18n-exclude', 'true');
          backdrop.innerHTML =
            `<div id="${MODAL_ID}" role="dialog" aria-modal="true" aria-label="项目看板">` +
            `<iframe id="${IFRAME_ID}" name="isdou-project-board" sandbox="allow-scripts allow-forms allow-popups" referrerpolicy="no-referrer"></iframe>` +
            `</div>`;
          backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) closeModal();
          });
          document.body.appendChild(backdrop);
        }

        const iframe = document.getElementById(IFRAME_ID);
        const res = await callProjectBoard({ action: 'getAppHtml' });
        if (res?.ok && typeof res.html === 'string') {
          cachedHtml = res.html;
        }
        if (iframe && cachedHtml) {
          // 每次打开刷新最新数据并附带主题变量
          iframe.onload = () => pushThemeToIframe();
          iframe.srcdoc = cachedHtml;
        }
        backdrop.classList.add('is-open');
      }

      function closeModal() {
        if (!isOpen) return;
        isOpen = false;
        const backdrop = document.getElementById(BACKDROP_ID);
        if (backdrop) {
          backdrop.classList.remove('is-open');
          backdrop.remove();
        }
        refreshSidebarSummary();
      }

      async function toggleModal() {
        if (isOpen) closeModal();
        else await openModal();
      }

      function onKeyDown(e) {
        if (disposed) return;
        if (e.key === 'Escape' && isOpen) {
          if (
            document.querySelector('#isdou-assetlib-backdrop[data-open="true"]') ||
            document.querySelector('#isdou-assetlib-lightbox[data-open="true"]') ||
            document.querySelector('dialog.rv-zoom[open]')
          ) {
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          closeModal();
          return;
        }
        const mod = e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey;
        if (mod && String(e.code || '').toUpperCase() === 'KEYB') {
          e.preventDefault();
          e.stopPropagation();
          void toggleModal();
        }
      }

      window.addEventListener('message', handleIframeMessage);
      document.addEventListener('keydown', onKeyDown, true);

      function scheduleSync() {
        if (disposed) return;
        if (syncTimer) clearTimeout(syncTimer);
        syncTimer = setTimeout(() => {
          syncTimer = 0;
          syncSidebarRow();
        }, 120);
      }

      syncSidebarRow();
      refreshSidebarSummary();

      sidebarObs = new MutationObserver(() => scheduleSync());
      if (document.body) {
        sidebarObs.observe(document.body, { childList: true, subtree: true });
      }

      themeObs = new MutationObserver(() => {
        if (isOpen) pushThemeToIframe();
      });
      if (document.documentElement) {
        themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ag-theme-mode', 'class', 'style'] });
      }

      const pollId = setInterval(() => {
        if (disposed) return;
        syncSidebarRow();
        if (!isOpen) refreshSidebarSummary();
      }, 15000);

      window.__ag_project_board_api = {
        open: openModal,
        close: closeModal,
        toggle: toggleModal
      };

      const cleanupProjectBoard = () => {
        if (window.__ag_cleanup_project_board === cleanupProjectBoard) {
          delete window.__ag_cleanup_project_board;
        }
        if (disposed) return;
        disposed = true;
        clearInterval(pollId);
        if (syncTimer) clearTimeout(syncTimer);
        sidebarObs?.disconnect();
        themeObs?.disconnect();
        pendingReqs.clear();
        window.removeEventListener('message', handleIframeMessage);
        document.removeEventListener('keydown', onKeyDown, true);
        document.getElementById(SIDEBAR_ROW_ID)?.remove();
        document.getElementById(BACKDROP_ID)?.remove();
        delete window.__ag_on_project_board_response;
        delete window.__ag_project_board_api;
      };
      window.__ag_cleanup_project_board = cleanupProjectBoard;
      if (Array.isArray(window.__ag_cleanup_fns)) {
        window.__ag_cleanup_fns.push(cleanupProjectBoard);
      }
    })();
  }
