/**
 * Part 80: 拖放本地文件夹直接变为 Antigravity 项目（全窗口直拖 + 零混淆类名依赖）
 *
 * - 支持从 Finder / Explorer / 桌面将任意文件夹拖入 Antigravity 窗口任意位置，直接创建并打开为项目
 * - 普通文件 / 图片拖入输入框仍 100% 保持 Antigravity 原生附件上传行为，互不干扰
 * - 若文件夹已存在于项目列表中（含隐藏/归档项目），自动恢复并直接跳转聚焦该项目，跳过重复弹窗
 * - 通过结构化特征扫描 core.projectManagementService、router 与 addWorkspaceFeatures，不依赖混淆组件名
 */
  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.folderDrop !== false) {
    (() => {
      const OVERLAY_ID = 'isdou-drop-overlay';
      const TOAST_ID = 'isdou-drop-toast';

      let dragDepth = 0;
      let dragKnownDir = false;
      let dragMaybeDir = false;
      let toastTimer = 0;
      let isOpening = false;

      function normalizeFsPath(raw) {
        if (!raw || typeof raw !== 'string') return '';
        let p = raw.trim().replace(/\\/g, '/');
        if (/^[A-Za-z]:$/.test(p)) return `${p.toLowerCase()}/`;
        if (p.length > 1 && !/^[A-Za-z]:\/$/.test(p)) {
          p = p.replace(/\/+$/, '');
        }
        if (/^[A-Za-z]:\//.test(p)) {
          p = p[0].toLowerCase() + p.slice(1);
        }
        return p;
      }

      function pathToFileUri(fsPath) {
        const norm = normalizeFsPath(fsPath);
        if (!norm) return '';
        if (norm === '/') return 'file:///';
        if (/^[a-z]:\//i.test(norm)) {
          const drive = norm.slice(0, 2);
          const rest = norm
            .slice(3)
            .split('/')
            .filter(Boolean)
            .map((seg) => encodeURIComponent(seg))
            .join('/');
          return rest ? `file:///${drive}/${rest}` : `file:///${drive}/`;
        }
        const encoded = norm
          .split('/')
          .filter(Boolean)
          .map((seg) => encodeURIComponent(seg))
          .join('/');
        return `file:///${encoded}`;
      }

      function uriToFsPath(uri) {
        if (!uri || typeof uri !== 'string') return '';
        try {
          if (uri.startsWith('file://')) {
            let pathname = decodeURIComponent(new URL(uri).pathname || '');
            if (/^\/[A-Za-z]:(\/|$)/.test(pathname)) {
              pathname = pathname.slice(1);
            }
            return normalizeFsPath(pathname);
          }
        } catch {}
        return normalizeFsPath(uri);
      }

      function getFolderBaseName(fsPath) {
        const norm = normalizeFsPath(fsPath);
        if (!norm || norm === '/') return fsPath || '';
        const parts = norm.split('/').filter(Boolean);
        return parts[parts.length - 1] || norm;
      }

      function showToast(text, tone = 'info') {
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
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
          toast.classList.remove('is-visible');
        }, 2800);
      }

      function ensureOverlay() {
        if (!document.body) return null;
        let el = document.getElementById(OVERLAY_ID);
        if (!el) {
          el = document.createElement('div');
          el.id = OVERLAY_ID;
          el.setAttribute('data-ag-i18n-exclude', 'true');
          el.innerHTML =
            '<div class="isdou-drop-card">' +
            '<div class="isdou-drop-icon" aria-hidden="true">' +
            '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>' +
            '</svg>' +
            '</div>' +
            '<div class="isdou-drop-title">松开即可创建 / 打开项目</div>' +
            '<div class="isdou-drop-sub">将文件夹直接变为 Antigravity 项目并切换至此目录</div>' +
            '</div>';
          document.body.appendChild(el);
        }
        return el;
      }

      function setOverlayVisible(visible) {
        const el = document.getElementById(OVERLAY_ID) || (visible ? ensureOverlay() : null);
        if (!el) return;
        el.classList.toggle('is-visible', Boolean(visible));
      }

      function isFileDrag(e) {
        const types = e?.dataTransfer?.types;
        if (!types) return false;
        return Array.from(types).includes('Files');
      }

      function inspectDragItems(dt) {
        let knownDir = false;
        let maybeDir = false;
        if (!dt?.items) return { knownDir, maybeDir };
        for (let i = 0; i < dt.items.length; i++) {
          const item = dt.items[i];
          if (!item || item.kind !== 'file') continue;
          try {
            const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
            if (entry) {
              if (entry.isDirectory) knownDir = true;
              continue;
            }
          } catch {}
          if (!item.type) {
            maybeDir = true;
          }
        }
        return { knownDir, maybeDir };
      }

      function isInsideSidebar(target) {
        return Boolean(
          target &&
            typeof target.closest === 'function' &&
            (target.closest('.bg-sidebar') || target.closest('[data-testid="conversation-sidebar"]'))
        );
      }

      function isInsideComposer(target) {
        return Boolean(target && typeof target.closest === 'function' && target.closest('.surface-composer'));
      }

      function resolveDroppedDirPaths(dt) {
        const paths = [];
        if (!dt) return paths;
        const getPath = typeof window.electronNative?.getPathForFile === 'function'
          ? (f) => window.electronNative.getPathForFile(f)
          : (f) => f?.path || '';

        if (dt.items && dt.items.length > 0) {
          for (let i = 0; i < dt.items.length; i++) {
            const item = dt.items[i];
            if (!item || item.kind !== 'file') continue;
            let entry = null;
            try {
              entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
            } catch {}
            if (!entry || !entry.isDirectory) continue;
            const file = typeof item.getAsFile === 'function' ? item.getAsFile() : dt.files?.[i];
            if (!file) continue;
            const rawPath = getPath(file);
            if (!rawPath) continue;
            const norm = normalizeFsPath(rawPath);
            if (norm && !paths.some((x) => normalizeFsPath(x) === norm)) {
              paths.push(rawPath.trim());
            }
          }
        }
        return paths;
      }

      function getFiberFromElement(el) {
        if (!el || typeof el !== 'object') return null;
        const key = Object.keys(el).find(
          (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
        );
        return key ? el[key] : null;
      }

      function inspectFiberNode(node, out) {
        if (!node || typeof node !== 'object') return;

        // 1. 扫描 Context 依赖链：提取 core.projectManagementService、store、router 与 featureMap
        let dep = node.dependencies?.firstContext;
        while (dep) {
          const val = dep.memoizedValue;
          if (val && typeof val === 'object') {
            if (!out.pms && val.core?.projectManagementService) {
              out.pms = val.core.projectManagementService;
            }
            if (!out.store && val.store && typeof val.store.getState === 'function') {
              out.store = val.store;
            }
            if (!out.router && typeof val.navigate === 'function' && typeof val.buildLocation === 'function') {
              out.router = val;
            }
            if (!out.fkMap && typeof val.get === 'function') {
              try {
                if (Array.isArray(val.get('addWorkspaceFeatures'))) out.fkMap = val;
              } catch {}
            }
          }
          dep = dep.next;
        }

        const propVal = node.memoizedProps?.value;
        if (!out.fkMap && propVal && typeof propVal === 'object' && typeof propVal.get === 'function') {
          try {
            if (Array.isArray(propVal.get('addWorkspaceFeatures'))) out.fkMap = propVal;
          } catch {}
        }
        if (!out.pms && node.memoizedProps?.projectManagementService) {
          out.pms = node.memoizedProps.projectManagementService;
        }

        // 2. 扫描 React Hooks 状态链：不依赖任何混淆组件名（如旧版 Uvd / 新版 X4d / JKd）
        let st = node.memoizedState;
        let guard = 0;
        while (st && guard++ < 180) {
          const val = st.memoizedState;
          if (Array.isArray(val) && val.length >= 1) {
            const first = val[0];
            if (typeof first === 'function') {
              const src = String(first);
              if (
                !out.osFolderPickerFn &&
                src.includes('addWorkspaceFeatures') &&
                src.includes('add-folder')
              ) {
                out.osFolderPickerFn = first;
              } else if (
                !out.selectProjectFn &&
                src.length < 240 &&
                /\(\{\s*project\s*:\s*[a-zA-Z_$][\w$]*\s*\}\)/.test(src)
              ) {
                out.selectProjectFn = first;
              }
            } else if (!out.newProjectOnClick && Array.isArray(first)) {
              const found = first.find(
                (x) => x && x.type === 'NEW_PROJECT' && !x.disabled && typeof x.onClick === 'function'
              );
              if (found) out.newProjectOnClick = found.onClick;
            }
          }
          st = st.next;
        }
      }

      function hasCompleteTriggerHandles(out) {
        return Boolean(
          out.fkMap &&
            (out.osFolderPickerFn || out.newProjectOnClick) &&
            (out.pms || out.store)
        );
      }

      function resolveDropHandles() {
        const out = {
          pms: null,
          store: null,
          router: null,
          fkMap: null,
          osFolderPickerFn: null,
          newProjectOnClick: null,
          selectProjectFn: null
        };

        const sidebarEl = typeof findConversationSidebar === 'function' ? findConversationSidebar() : null;
        const anchors = [
          document.querySelector('[data-testid="sidebar-add-project-button"]'),
          document.querySelector('[data-testid="project-header"]'),
          sidebarEl,
          document.querySelector('.surface-composer'),
          document.querySelector('[data-testid="conversation-view"]'),
          document.getElementById('root')?.firstElementChild,
          document.getElementById('root')
        ];

        for (const anchor of anchors) {
          let cur = getFiberFromElement(anchor);
          let guard = 0;
          while (cur && guard++ < 220) {
            inspectFiberNode(cur, out);
            if (hasCompleteTriggerHandles(out)) return out;
            cur = cur.return;
          }
        }

        // 若向上冒泡未找到触发句柄（如侧栏折叠或切在其他子视图），从根节点做一次有限广度扫描（可命中输入框项目选择器 JKd 等）
        const rootEl = document.getElementById('root') || document.body;
        const startFiber = getFiberFromElement(rootEl) || getFiberFromElement(rootEl?.firstElementChild);
        if (startFiber) {
          const queue = [startFiber];
          let visited = 0;
          while (queue.length > 0 && visited++ < 2200) {
            const node = queue.shift();
            if (!node) continue;
            inspectFiberNode(node, out);
            if (hasCompleteTriggerHandles(out)) return out;
            if (node.child) queue.push(node.child);
            if (node.sibling) queue.push(node.sibling);
          }
        }

        return out;
      }

      function collectProjectUris(proj) {
        const uris = [];
        if (!proj || typeof proj !== 'object') return uris;
        if (Array.isArray(proj.folderUris)) {
          for (const u of proj.folderUris) {
            if (typeof u === 'string' && u) uris.push(u);
          }
        }
        const resources = proj.projectResources?.resources;
        if (Array.isArray(resources)) {
          for (const r of resources) {
            const t = r?.type;
            if (t?.case === 'gitFolder' && t.value?.folderUri) {
              uris.push(t.value.folderUri);
            } else if (t?.case === 'folderUri' && typeof t.value === 'string') {
              uris.push(t.value);
            } else if (typeof r?.uri === 'string') {
              uris.push(r.uri);
            } else if (typeof r?.folderUri === 'string') {
              uris.push(r.folderUri);
            }
          }
        }
        return uris;
      }

      function findExistingProjectByPath(pms, store, fsPath) {
        const target = normalizeFsPath(fsPath);
        if (!target) return null;

        const candidates = [];
        const pspState = pms?.projectsStateProvider?.getState?.();
        if (Array.isArray(pspState)) {
          for (const item of pspState) {
            if (item?.project) candidates.push(item.project);
          }
        }
        const rppMap = pms?.richProjectsProvider?.getState?.();
        if (rppMap instanceof Map) {
          for (const item of rppMap.values()) {
            if (item?.project) candidates.push(item.project);
          }
        }
        const legacyProjects = store?.getState?.()?.sidebarProjects?.projects;
        if (legacyProjects) {
          const list = Array.isArray(legacyProjects) ? legacyProjects : Object.values(legacyProjects);
          for (const p of list) {
            if (p) candidates.push(p);
          }
        }

        const seenIds = new Set();
        for (const proj of candidates) {
          if (!proj || typeof proj !== 'object') continue;
          if (proj.id && seenIds.has(proj.id)) continue;
          if (proj.id) seenIds.add(proj.id);
          for (const uri of collectProjectUris(proj)) {
            if (uriToFsPath(uri) === target) {
              return proj;
            }
          }
        }
        return null;
      }

      function focusSidebarProject(projectName, projectId = '') {
        if (projectId) {
          const byId = document.querySelector(
            `[data-sidebar-section-drop-id="${CSS.escape(projectId)}"] [data-testid="project-header"], a[href*="project=${CSS.escape(projectId)}"]`
          );
          if (byId) {
            if (byId.getAttribute('aria-expanded') === 'false') byId.click();
            byId.scrollIntoView?.({ block: 'nearest' });
            return true;
          }
        }
        if (!projectName) return false;
        const headers = document.querySelectorAll('[data-testid="project-header"]');
        for (const el of headers) {
          const lbl = el.getAttribute('data-project-label') || el.textContent?.trim();
          if (lbl === projectName) {
            if (el.getAttribute('aria-expanded') === 'false') {
              el.click();
            }
            el.scrollIntoView?.({ block: 'nearest' });
            return true;
          }
        }
        return false;
      }

      function activateProjectRoute(handles, projectId, projectName = '') {
        let switched = false;
        if (typeof handles.selectProjectFn === 'function') {
          try {
            handles.selectProjectFn(projectId);
            switched = true;
          } catch {}
        }
        if (!switched && handles.router && typeof handles.router.navigate === 'function') {
          try {
            handles.router.navigate({
              to: '/',
              search: (prev) => {
                const next = Object.assign({}, prev || {});
                delete next.cascadeId;
                delete next.focused;
                next.project = projectId;
                return next;
              }
            });
            switched = true;
          } catch {}
        }
        const focused = focusSidebarProject(projectName, projectId);
        setTimeout(() => focusSidebarProject(projectName, projectId), 140);
        return switched || focused;
      }

      async function openFolderInAntigravity(rawFsPath) {
        const uri = pathToFileUri(rawFsPath);
        const baseName = getFolderBaseName(rawFsPath);
        if (!uri) {
          showToast('无法解析文件夹路径', 'error');
          return false;
        }

        const handles = resolveDropHandles();
        if (!handles.pms && !handles.store && !handles.fkMap) {
          showToast('请先切换到 Antigravity 主窗口再拖入文件夹', 'warn');
          return false;
        }

        const existing = findExistingProjectByPath(handles.pms, handles.store, rawFsPath);
        if (existing) {
          try {
            await window.__isdouHiddenProjects?.unhideProject?.(existing.id);
          } catch {}
          if (existing.archived && typeof handles.pms?.updateProject === 'function') {
            try {
              await handles.pms.updateProject({ ...existing, archived: false });
            } catch {}
          }
          activateProjectRoute(handles, existing.id, existing.name);
          showToast(`已打开项目 · ${existing.name || baseName}`, 'ok');
          return true;
        }

        const addFeatures = handles.fkMap?.get?.('addWorkspaceFeatures');
        const addFolderFeature = Array.isArray(addFeatures)
          ? addFeatures.find((w) => w && w.id === 'add-folder' && typeof w.addWorkspace === 'function')
          : null;
        const triggerCreateFlow = handles.osFolderPickerFn || handles.newProjectOnClick;

        if (!addFolderFeature || typeof triggerCreateFlow !== 'function') {
          showToast('未能定位 Antigravity 原生添加项目入口', 'error');
          return false;
        }

        const origAddWorkspace = addFolderFeature.addWorkspace;
        const restore = () => {
          try {
            addFolderFeature.addWorkspace = origAddWorkspace;
          } catch {}
        };

        const failsafe = setTimeout(restore, 4000);
        try {
          addFolderFeature.addWorkspace = async () => {
            restore();
            clearTimeout(failsafe);
            return { workspaceUri: uri };
          };
          showToast(`正在创建项目 · ${baseName}`, 'ok');
          await triggerCreateFlow();
          setTimeout(() => {
            const created = findExistingProjectByPath(handles.pms, handles.store, rawFsPath);
            if (created) {
              focusSidebarProject(created.name, created.id);
              showToast(`已创建并打开项目 · ${created.name || baseName}`, 'ok');
            }
          }, 220);
          return true;
        } catch (err) {
          console.error('[isdou-folder-drop] openFolder failed:', err);
          showToast(`打开文件夹失败: ${err?.message || '未知错误'}`, 'error');
          return false;
        } finally {
          clearTimeout(failsafe);
          restore();
        }
      }

      async function handleDroppedFolders(paths) {
        if (!paths.length || isOpening) return;
        isOpening = true;
        try {
          for (let i = 0; i < paths.length; i++) {
            await openFolderInAntigravity(paths[i]);
            if (i + 1 < paths.length) {
              await new Promise((r) => setTimeout(r, 180));
            }
          }
        } finally {
          isOpening = false;
        }
      }

      function resetDragState() {
        dragDepth = 0;
        dragKnownDir = false;
        dragMaybeDir = false;
        setOverlayVisible(false);
      }

      function onDragEnter(e) {
        if (!isFileDrag(e)) return;
        dragDepth++;
        const info = inspectDragItems(e.dataTransfer);
        if (info.knownDir) dragKnownDir = true;
        if (info.maybeDir) dragMaybeDir = true;
        if (dragKnownDir || (!isInsideComposer(e.target) && (dragMaybeDir || isInsideSidebar(e.target)))) {
          setOverlayVisible(true);
        }
      }

      function onDragOver(e) {
        if (!isFileDrag(e)) return;
        const info = inspectDragItems(e.dataTransfer);
        if (info.knownDir) dragKnownDir = true;
        if (info.maybeDir) dragMaybeDir = true;

        // 当明确拖入的是文件夹时，全窗口（含输入框区域）均接管为新建项目；
        // 普通文件/图片在输入框内保留 Antigravity 原生附件上传
        const overComposer = isInsideComposer(e.target);
        if ((dragKnownDir || !overComposer) && !e.defaultPrevented) {
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        }
        if (dragKnownDir || (!overComposer && (dragMaybeDir || isInsideSidebar(e.target)))) {
          setOverlayVisible(true);
        } else {
          setOverlayVisible(false);
        }
      }

      function onDragLeave(e) {
        if (!e.relatedTarget) {
          resetDragState();
          return;
        }
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) {
          resetDragState();
        }
      }

      function onDropCapture(e) {
        const dt = e?.dataTransfer;
        const dirPaths = dt ? resolveDroppedDirPaths(dt) : [];
        resetDragState();
        if (dirPaths.length === 0) return;

        // 仅当包含文件夹时截获，普通文件/图片拖放 100% 原样放行
        e.preventDefault();
        e.stopImmediatePropagation();
        void handleDroppedFolders(dirPaths);
      }

      window.addEventListener('dragenter', onDragEnter, true);
      window.addEventListener('dragover', onDragOver, false);
      window.addEventListener('dragleave', onDragLeave, true);
      window.addEventListener('drop', onDropCapture, true);
      window.addEventListener('dragend', resetDragState, true);
      window.addEventListener('blur', resetDragState, true);

      window.__ag_cleanup_fns.push(() => {
        window.removeEventListener('dragenter', onDragEnter, true);
        window.removeEventListener('dragover', onDragOver, false);
        window.removeEventListener('dragleave', onDragLeave, true);
        window.removeEventListener('drop', onDropCapture, true);
        window.removeEventListener('dragend', resetDragState, true);
        window.removeEventListener('blur', resetDragState, true);
        if (toastTimer) clearTimeout(toastTimer);
        document.getElementById(OVERLAY_ID)?.remove();
        document.getElementById(TOAST_ID)?.remove();
      });
    })();
  }
