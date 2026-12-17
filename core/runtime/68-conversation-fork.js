/**
 * Part 68: 对话开分支与分支家族导航（Conversation Fork & Lineage Switcher）
 *
 * 解决痛点：
 * - 聊到一半想回到上一个（或任意历史）AI 回答节点，在不破坏原对话的前提下开出新分支继续聊新方向
 * - 原生 `conversationView.conversationForking*` 默认被远端开关关闭，无法在页面中使用
 * - 即使开启原生开关，仍缺少：在父对话中查看分出的所有分支、兄弟分支横向跳转、每轮分叉计数徽标、模型状态继承与草稿同步
 *
 * 纯辅助函数（isForkWorktreeSupported / buildForkFamilyView / matchBranchesForTurn）置顶且无 DOM 依赖，便于单元测试。
 */
  function isForkWorktreeSupported(folderInfo) {
    if (!folderInfo || typeof folderInfo !== 'object') return false;
    const t = Number(folderInfo.type);
    const vcs = Number(folderInfo.vcsType);
    if (t === 1) return vcs === 4;
    if (t === 3) return vcs === 2 || vcs === 3;
    return false;
  }

  function buildForkFamilyView({ currentCid = '', edgeMap = new Map(), summariesMap = {} } = {}) {
    const cid = String(currentCid || '').trim();
    if (!cid) {
      return { parent: null, children: [], siblings: [] };
    }
    const readTitle = (id) => {
      const s = summariesMap && summariesMap[id];
      const raw = s?.summary || s?.title || '';
      return String(raw || '').trim() || '未命名对话';
    };
    const readUpdatedMs = (id) => {
      const s = summariesMap && summariesMap[id];
      if (!s) return 0;
      if (typeof s.updatedAtMs === 'number' && s.updatedAtMs > 0) return s.updatedAtMs;
      const sec = Number(s?.lastModifiedTime?.seconds || 0);
      if (sec > 0) return sec * 1000;
      const dt = s?.lastModifiedTime ? Date.parse(String(s.lastModifiedTime)) : 0;
      return Number.isFinite(dt) ? dt : 0;
    };

    const selfEdge = edgeMap && typeof edgeMap.get === 'function' ? edgeMap.get(cid) : edgeMap?.[cid];
    const parent =
      selfEdge && selfEdge.parentId && selfEdge.parentId !== cid
        ? {
            cid: selfEdge.parentId,
            title: readTitle(selfEdge.parentId),
            stepIndex: typeof selfEdge.stepIndex === 'number' ? selfEdge.stepIndex : -1
          }
        : null;

    const entries =
      edgeMap && typeof edgeMap.entries === 'function'
        ? Array.from(edgeMap.entries())
        : Object.entries(edgeMap || {});
    const children = [];
    const siblings = [];

    for (const [childCid, edge] of entries) {
      if (!edge || !edge.parentId || childCid === edge.parentId) continue;
      if (edge.parentId === cid) {
        children.push({
          cid: childCid,
          title: readTitle(childCid),
          stepIndex: typeof edge.stepIndex === 'number' ? edge.stepIndex : -1,
          updatedAtMs: readUpdatedMs(childCid) || Number(edge.createdAt || edge.mtimeMs || 0),
          isCurrent: false
        });
      }
      if (parent && edge.parentId === parent.cid) {
        siblings.push({
          cid: childCid,
          title: readTitle(childCid),
          stepIndex: typeof edge.stepIndex === 'number' ? edge.stepIndex : -1,
          updatedAtMs: readUpdatedMs(childCid) || Number(edge.createdAt || edge.mtimeMs || 0),
          isCurrent: childCid === cid
        });
      }
    }

    const sortBranches = (a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0) || a.cid.localeCompare(b.cid);
    children.sort(sortBranches);
    siblings.sort(sortBranches);

    return { parent, children, siblings };
  }

  function matchBranchesForTurn({ children = [], firstStepIdx = -1, lastStepIdx = -1, isLatest = false } = {}) {
    if (!Array.isArray(children) || children.length === 0) return [];
    return children.filter((ch) => {
      const si = typeof ch?.stepIndex === 'number' ? ch.stepIndex : -1;
      if (si < 0) return Boolean(isLatest);
      if (lastStepIdx >= 0 && firstStepIdx >= 0) {
        return si >= firstStepIdx && si <= lastStepIdx;
      }
      if (lastStepIdx >= 0) {
        return si === lastStepIdx;
      }
      return false;
    });
  }

  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.conversationFork !== false) {
    (() => {
      const STORAGE_KEY = 'isdou.forkLineageV1';
      const POPOVER_ID = 'isdou-fork-popover';
      const BRANCH_BAR_ID = 'isdou-branch-bar';
      const BRANCH_MENU_ID = 'isdou-branch-menu';
      const TOAST_ID = 'isdou-drop-toast';
      const MENU_ITEM_TESTID = 'isdou-conv-fork-item';
      const MAX_LOCAL_RECORDS = 400;
      const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      const FORK_SVG =
        '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<line x1="6" y1="3" x2="6" y2="15"></line>' +
        '<circle cx="18" cy="6" r="3"></circle>' +
        '<circle cx="6" cy="18" r="3"></circle>' +
        '<path d="M18 9a9 9 0 0 1-9 9"></path>' +
        '</svg>';

      const WORKTREE_SVG =
        '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M12 10v6"></path>' +
        '<path d="M9 13h6"></path>' +
        '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"></path>' +
        '</svg>';

      const SPLIT_SVG =
        '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<rect x="3" y="4" width="18" height="16" rx="2"></rect>' +
        '<line x1="12" y1="4" x2="12" y2="20"></line>' +
        '</svg>';

      const CHEVRON_SVG =
        '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="m6 9 6 6 6-6"></path>' +
        '</svg>';

      const EDIT_SVG =
        '<svg viewBox="0 0 24 24" width="11.5" height="11.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"></path>' +
        '</svg>';

      let disposed = false;
      let storeRef = null;
      let gCRef = null;
      let routerRef = null;
      let pmsRef = null;
      let eoaInstanceRef = null;
      let eoaProtoPatched = false;
      let origEoaProtoGet = null;
      let origEoaProtoRef = null;
      let storeUnsub = null;
      let bodyObs = null;
      let syncRaf = 0;
      let syncTimer = 0;
      let initPollTimer = 0;
      let toastTimer = 0;
      let isForking = false;
      let popoverAnchor = null;
      let popoverCtx = null;
      let branchMenuOpen = false;
      let isRenaming = false;
      let lastMenuConvCid = '';
      let lastMenuConvAt = 0;
      let lastQueriedCid = '';
      let lastQueriedAt = 0;
      let pendingDraft = null;
      let reqSeq = 1;

      const pendingReqs = new Map();
      const vcsSupportCache = new Map(); // uri -> { ok, at }
      const daemonSummariesMap = {};
      const daemonEdgeMap = new Map(); // childCid -> { parentId, stepIndex, referenceType, mtimeMs }

      function esc(str) {
        return String(str ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      function showForkToast(text, tone = 'info') {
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

      function formatRelTime(ms) {
        if (!ms || !Number.isFinite(ms)) return '';
        const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
        if (diffSec < 60) return '刚刚';
        const mins = Math.floor(diffSec / 60);
        if (mins < 60) return `${mins}m`;
        const hrs = Math.floor(mins / 60);
        if (hrs < 24) return `${hrs}h`;
        const days = Math.floor(hrs / 24);
        if (days < 30) return `${days}d`;
        return `${Math.floor(days / 30)}mo`;
      }

      function getFiber(el) {
        if (!el) return null;
        const k = Object.keys(el).find(
          (key) => key.startsWith('__reactFiber$') || key.startsWith('__reactInternalInstance$')
        );
        return k ? el[k] : null;
      }

      function isSideQuestionEl(el) {
        return Boolean(
          el &&
            typeof el.closest === 'function' &&
            el.closest('[data-testid="side-question-panel"], [data-testid="side-question-tab-content"], [class*="side-question"]')
        );
      }

      function getActiveMainCascadeId() {
        if (location.pathname.startsWith('/forked/')) return '';
        const m = location.pathname.match(/\/c\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
        if (m && m[1]) return m[1];
        const views = document.querySelectorAll('[data-testid="conversation-view"][data-cascade-id]');
        for (const v of views) {
          if (isSideQuestionEl(v)) continue;
          const cid = String(v.getAttribute('data-cascade-id') || '').trim();
          if (UUID_RE.test(cid)) return cid;
        }
        return '';
      }

      function resolveHandles() {
        if (storeRef && gCRef && routerRef && pmsRef && eoaInstanceRef) {
          return {
            store: storeRef,
            gC: gCRef,
            router: routerRef,
            pms: pmsRef,
            eoa: eoaInstanceRef
          };
        }
        const anchors = [
          document.querySelector('[data-testid="conversation-view"]'),
          document.querySelector('.surface-composer'),
          findConversationSidebar(),
          document.getElementById('root')?.firstElementChild
        ];
        for (const anchor of anchors) {
          let cur = getFiber(anchor);
          let guard = 0;
          while (cur && guard++ < 260) {
            let dep = cur.dependencies?.firstContext;
            while (dep) {
              const v = dep.memoizedValue;
              if (v && typeof v === 'object') {
                if (!storeRef && v.store && typeof v.store.getState === 'function') {
                  storeRef = v.store;
                }
                if (!gCRef && typeof v.forkConversation === 'function' && typeof v.updateConversationAnnotations === 'function') {
                  gCRef = v;
                }
                if (!routerRef && typeof v.navigate === 'function' && typeof v.buildLocation === 'function') {
                  routerRef = v;
                }
                if (!pmsRef && v.core?.projectManagementService) {
                  pmsRef = v.core.projectManagementService;
                }
                if (!eoaInstanceRef && typeof v.get === 'function' && v.getCache instanceof Map) {
                  eoaInstanceRef = v;
                }
              }
              dep = dep.next;
            }
            if (!eoaInstanceRef && cur.memoizedProps?.value && typeof cur.memoizedProps.value.get === 'function' && cur.memoizedProps.value.getCache instanceof Map) {
              eoaInstanceRef = cur.memoizedProps.value;
            }
            if (storeRef && gCRef && routerRef && pmsRef && eoaInstanceRef) break;
            cur = cur.return;
          }
          if (storeRef && gCRef && routerRef && pmsRef && eoaInstanceRef) break;
        }
        return {
          store: storeRef,
          gC: gCRef,
          router: routerRef,
          pms: pmsRef,
          eoa: eoaInstanceRef
        };
      }

      function applyForkFlagsToFeatureObj(obj) {
        if (!obj || typeof obj !== 'object') return obj;
        if (
          obj.conversationForkingEnabled === true &&
          obj.conversationForkingHistoricalStep === true &&
          obj.conversationForkingNewWorktree === true
        ) {
          return obj;
        }
        return Object.assign({}, obj, {
          conversationForkingEnabled: true,
          conversationForkingHistoricalStep: true,
          conversationForkingNewWorktree: true
        });
      }

      function patchEoaConfigFlags() {
        const { eoa } = resolveHandles();
        if (!eoa) return;
        const proto = Object.getPrototypeOf(eoa);
        if (proto && typeof proto.get === 'function' && !eoaProtoPatched) {
          origEoaProtoRef = proto;
          origEoaProtoGet = proto.get;
          eoaProtoPatched = true;
          proto.get = function (key) {
            const res = origEoaProtoGet.call(this, key);
            if (key === 'conversationView' && !disposed) {
              return applyForkFlagsToFeatureObj(res);
            }
            return res;
          };
        }
        try {
          if (eoa.getCache instanceof Map) {
            const cur = eoa.getCache.get('conversationView');
            if (cur) {
              eoa.getCache.set('conversationView', applyForkFlagsToFeatureObj(cur));
            }
          }
        } catch {}
      }

      function restoreEoaConfigFlags() {
        if (eoaProtoPatched && origEoaProtoRef && origEoaProtoGet) {
          try {
            origEoaProtoRef.get = origEoaProtoGet;
          } catch {}
        }
        if (eoaInstanceRef?.getCache instanceof Map) {
          try {
            eoaInstanceRef.getCache.delete('conversationView');
          } catch {}
        }
        eoaProtoPatched = false;
        origEoaProtoGet = null;
        origEoaProtoRef = null;
      }

      // ------------------------------------------------------------------------
      // 本地血缘缓存 + Daemon SQLite 血缘融合
      // ------------------------------------------------------------------------
      function readLocalLineage() {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (!raw) return {};
          const parsed = JSON.parse(raw);
          return parsed && typeof parsed === 'object' ? parsed : {};
        } catch {
          return {};
        }
      }

      function writeLocalLineage(map) {
        try {
          const entries = Object.entries(map || {})
            .filter(([k, v]) => UUID_RE.test(k) && v && UUID_RE.test(v.parentId || ''))
            .sort((a, b) => (Number(b[1]?.createdAt) || 0) - (Number(a[1]?.createdAt) || 0))
            .slice(0, MAX_LOCAL_RECORDS);
          const trimmed = {};
          for (const [k, v] of entries) trimmed[k] = v;
          localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
        } catch {}
      }

      function recordLocalForkEdge(childId, { parentId, stepIndex, title = '', workspaceMode = 1 } = {}) {
        if (!UUID_RE.test(String(childId || '')) || !UUID_RE.test(String(parentId || '')) || childId === parentId) {
          return;
        }
        const map = readLocalLineage();
        const prev = map[childId];
        map[childId] = {
          parentId,
          stepIndex: typeof stepIndex === 'number' ? stepIndex : prev?.stepIndex ?? -1,
          title: title || prev?.title || '',
          workspaceMode: workspaceMode || prev?.workspaceMode || 1,
          createdAt: prev?.createdAt || Date.now()
        };
        writeLocalLineage(map);
      }

      function buildTrajToCascadeMap(mergedSums) {
        const map = new Map();
        for (const [id, s] of Object.entries(mergedSums || {})) {
          const tid = s?.trajectoryId;
          if (UUID_RE.test(String(tid || '')) && UUID_RE.test(id)) {
            map.set(tid, id);
          }
        }
        return map;
      }

      function getMergedEdgeAndSummaryMaps() {
        const { store } = resolveHandles();
        const st = store?.getState?.() || {};
        const reduxSums = st?.trajectorySummaries?.summaries || {};
        const mergedSums = Object.assign({}, daemonSummariesMap);
        for (const [k, v] of Object.entries(reduxSums)) {
          if (v) mergedSums[k] = v;
        }
        const trajToCid = buildTrajToCascadeMap(mergedSums);

        const local = readLocalLineage();
        const edgeMap = new Map();
        for (const [childId, rec] of Object.entries(local)) {
          if (!rec?.parentId || childId === rec.parentId) continue;
          const resolvedParent = trajToCid.get(rec.parentId) || rec.parentId;
          if (childId === resolvedParent) continue;
          // 过滤已被删除的幽灵记录：仅当 Redux 尚未知全量，或该 ID 确实还存在于摘要或 Daemon 中时保留
          const existsInSummaries =
            Object.keys(reduxSums).length === 0 ||
            Boolean(reduxSums[childId] || daemonSummariesMap[childId] || Date.now() - (rec.createdAt || 0) < 15000);
          if (!existsInSummaries) continue;
          edgeMap.set(childId, {
            parentId: resolvedParent,
            stepIndex: typeof rec.stepIndex === 'number' ? rec.stepIndex : -1,
            createdAt: rec.createdAt || 0
          });
        }
        for (const [childId, edge] of daemonEdgeMap.entries()) {
          if (!edge?.parentId) continue;
          const resolvedParent = trajToCid.get(edge.parentId) || edge.parentId;
          if (childId === resolvedParent) continue;
          const prev = edgeMap.get(childId);
          edgeMap.set(childId, {
            parentId: resolvedParent,
            stepIndex: typeof edge.stepIndex === 'number' && edge.stepIndex >= 0 ? edge.stepIndex : prev?.stepIndex ?? edge.stepIndex,
            createdAt: prev?.createdAt || edge.mtimeMs || 0
          });
        }
        return { edgeMap, summariesMap: mergedSums, storeState: st };
      }

      window.__ag_on_fork_response = (reqId, payload) => {
        const cb = pendingReqs.get(String(reqId));
        if (!cb) return;
        pendingReqs.delete(String(reqId));
        cb(payload);
      };

      function callForkDaemon(payload) {
        return new Promise((resolve) => {
          if (typeof window.__agForkRequest !== 'function') {
            resolve({ ok: false });
            return;
          }
          const reqId = `fk_${Date.now()}_${reqSeq++}`;
          const timer = setTimeout(() => {
            if (pendingReqs.has(reqId)) {
              pendingReqs.delete(reqId);
              resolve({ ok: false });
            }
          }, 8000);
          pendingReqs.set(reqId, (res) => {
            clearTimeout(timer);
            resolve(res || { ok: false });
          });
          try {
            window.__agForkRequest(JSON.stringify(Object.assign({ reqId }, payload)));
          } catch {
            clearTimeout(timer);
            pendingReqs.delete(reqId);
            resolve({ ok: false });
          }
        });
      }

      async function refreshLineageFromDaemon(cid, force = false) {
        if (!UUID_RE.test(String(cid || ''))) return;
        const now = Date.now();
        if (!force && cid === lastQueriedCid && now - lastQueriedAt < 4500) return;
        lastQueriedCid = cid;
        lastQueriedAt = now;

        const { store } = resolveHandles();
        const st = store?.getState?.() || {};
        const sums = st?.trajectorySummaries?.summaries || {};
        const curSum = sums[cid];
        const curPid = curSum?.projectId || curSum?.trajectoryMetadata?.projectId || '';
        const candidateIds = [];
        for (const [id, s] of Object.entries(sums)) {
          if (!s) continue;
          const pid = s.projectId || s.trajectoryMetadata?.projectId || '';
          if (curPid && pid === curPid) candidateIds.push(id);
        }
        if (candidateIds.length < 40) {
          for (const id of Object.keys(sums)) {
            if (!candidateIds.includes(id)) candidateIds.push(id);
            if (candidateIds.length >= 120) break;
          }
        }

        const res = await callForkDaemon({ action: 'lineage', cascadeId: cid, candidateIds });
        if (!res || !res.ok || disposed) return;
        if (res.summaries && typeof res.summaries === 'object') {
          for (const [id, info] of Object.entries(res.summaries)) {
            if (info) daemonSummariesMap[id] = info;
          }
        }
        if (Array.isArray(res.edges)) {
          for (const edge of res.edges) {
            if (!edge?.childId || !edge?.parentId) continue;
            daemonEdgeMap.set(edge.childId, edge);
          }
        }
        syncToolbars();
        syncBranchBar();
        scheduleSync();
      }

      function syncCurrentAspParentReference() {
        const cid = getActiveMainCascadeId();
        if (!cid) return;
        const box = document.getElementById(SELECTORS.inputBoxId) || document.querySelector('.surface-composer');
        if (!box) return;
        let cur = getFiber(box);
        for (let i = 0; i < 40 && cur; i++, cur = cur.return) {
          let dep = cur.dependencies?.firstContext;
          while (dep) {
            const val = dep.memoizedValue;
            const asp =
              val?.cascadeContext?.state?.agentStateProvider ||
              val?.agentStateProvider;
            if (asp && typeof asp.getState === 'function') {
              const st = asp.getState();
              const refs = st?.trajectorySlice?.parentReferences;
              if (Array.isArray(refs) && refs.length > 0 && st.conversationId === cid) {
                for (let j = refs.length - 1; j >= 0; j--) {
                  const r = refs[j];
                  const rawRef = r?.conversationId || r?.trajectoryId || '';
                  if (
                    r &&
                    (r.referenceType === 2 || r.referenceType === 4) &&
                    r.trajectoryType !== 22 &&
                    UUID_RE.test(String(rawRef))
                  ) {
                    const reduxSums = resolveHandles().store?.getState?.()?.trajectorySummaries?.summaries || {};
                    const trajToCid = buildTrajToCascadeMap(Object.assign({}, daemonSummariesMap, reduxSums));
                    const resolvedParent = trajToCid.get(rawRef) || rawRef;
                    if (resolvedParent && resolvedParent !== cid) {
                      const existing = daemonEdgeMap.get(cid);
                      if (!existing || existing.parentId !== resolvedParent) {
                        daemonEdgeMap.set(cid, {
                          childId: cid,
                          parentId: resolvedParent,
                          stepIndex: typeof r.stepIndex === 'number' ? r.stepIndex : -1,
                          referenceType: r.referenceType,
                          mtimeMs: Date.now()
                        });
                      }
                    }
                    break;
                  }
                }
              }
              return;
            }
            dep = dep.next;
          }
        }
      }

      // ------------------------------------------------------------------------
      // 导航、工作区 Git 探测 & 开分支执行引擎
      // ------------------------------------------------------------------------
      function navigateToCascade(cascadeId, projectId = '') {
        if (!UUID_RE.test(String(cascadeId || ''))) return false;
        const { store, router, pms } = resolveHandles();
        let resolvedProjectId = String(projectId || '').trim();
        if (!resolvedProjectId) {
          const { summariesMap } = getMergedEdgeAndSummaryMaps();
          const s = summariesMap?.[cascadeId];
          resolvedProjectId = String(s?.projectId || s?.trajectoryMetadata?.projectId || '').trim();
        }
        if (resolvedProjectId && pms?.projectsStateProvider) {
          try {
            const proj = pms.projectsStateProvider.getState()?.find?.((p) => p?.project?.id === resolvedProjectId);
            if (proj?.project?.archived && typeof pms.updateProject === 'function') {
              // 仅依赖原生路由逻辑，不强行改归档
            }
          } catch {}
        }
        try {
          if (store?.dispatch) {
            store.dispatch({
              type: 'multiConvoLayout/setLayoutFromUrl',
              payload: { ids: [cascadeId], focusedId: cascadeId, savedLayout: null }
            });
            store.dispatch({
              type: 'conversation/setCascadeId',
              payload: { cascadeId }
            });
          }
          if (router && typeof router.navigate === 'function') {
            router.navigate({
              to: '/c/$cascadeId',
              params: { cascadeId },
              search: (prev) => {
                const next = Object.assign({}, prev || {});
                delete next.q;
                if (resolvedProjectId) next.project = resolvedProjectId;
                return next;
              }
            });
            return true;
          }
        } catch {}
        const row = document.querySelector(`[data-testid="conversation-row-sidebar"][data-cascade-id="${CSS.escape(cascadeId)}"] a, [data-testid="conversation-row-sidebar"][data-cascade-id="${CSS.escape(cascadeId)}"]`);
        if (row) {
          row.click();
          return true;
        }
        return false;
      }

      function navigateToSideBySideCompare(sourceCascadeId, newCascadeId) {
        if (!UUID_RE.test(String(sourceCascadeId || '')) || !UUID_RE.test(String(newCascadeId || ''))) return;
        patchEoaConfigFlags();
        const { router } = resolveHandles();
        if (router && typeof router.navigate === 'function') {
          try {
            router.navigate({
              to: '/forked/$sourceCascadeId/$newCascadeId',
              params: { sourceCascadeId, newCascadeId }
            });
          } catch {}
        }
      }

      function resolveWorkspaceUriForCascade(cascadeId) {
        const { store } = resolveHandles();
        const st = store?.getState?.() || {};
        const s = st?.trajectorySummaries?.summaries?.[cascadeId];
        const ws = (s?.workspaces && s.workspaces[0]) || (s?.trajectoryMetadata?.workspaces && s.trajectoryMetadata.workspaces[0]) || null;
        const uri =
          ws?.gitRootAbsoluteUri ||
          ws?.workspaceFolderAbsoluteUri ||
          (s?.trajectoryMetadata?.workspaceUris && s.trajectoryMetadata.workspaceUris[0]) ||
          '';
        if (uri) return String(uri);
        const rawDraftMap = st?.newConvoWorkspace?.projectIdsByCascadeId;
        const box = document.getElementById(SELECTORS.inputBoxId) || document.querySelector('.surface-composer');
        if (box) {
          let cur = getFiber(box);
          for (let i = 0; i < 40 && cur; i++, cur = cur.return) {
            let dep = cur.dependencies?.firstContext;
            while (dep) {
              const mv = dep.memoizedValue;
              const uris =
                mv?.cascadeContext?.state?.agentStateProvider?.getState?.()?.trajectorySlice?.metadata?.workspaceUris ||
                mv?.workspaceInfo?.workspaceUris;
              if (Array.isArray(uris) && uris[0]) return String(uris[0]);
              dep = dep.next;
            }
          }
        }
        if (rawDraftMap && cascadeId && rawDraftMap[cascadeId]) {
          const { pms } = resolveHandles();
          const proj = pms?.projectsStateProvider?.getState?.()?.find?.((p) => p?.project?.id === rawDraftMap[cascadeId]);
          const fUri = proj?.project?.folderUris?.[0];
          if (fUri) return String(fUri);
        }
        return '';
      }

      async function checkWorktreeSupportForCascade(cascadeId) {
        const uri = resolveWorkspaceUriForCascade(cascadeId);
        if (!uri) return false;
        const cached = vcsSupportCache.get(uri);
        if (cached && Date.now() - cached.at < 60000) return cached.ok;
        const { pms } = resolveHandles();
        if (!pms || typeof pms.resolveFolderOrThrow !== 'function') return false;
        try {
          const info = await pms.resolveFolderOrThrow(uri);
          const ok = isForkWorktreeSupported(info);
          vcsSupportCache.set(uri, { ok, at: Date.now() });
          return ok;
        } catch {
          vcsSupportCache.set(uri, { ok: false, at: Date.now() });
          return false;
        }
      }

      function readLiveComposerText() {
        const ed = document.querySelector(
          `#${CSS.escape(SELECTORS.inputBoxId)} [data-lexical-editor="true"], .surface-composer [data-lexical-editor="true"]`
        );
        if (!ed || isSideQuestionEl(ed)) return '';
        return String(ed.textContent || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
      }

      async function insertTextIntoEditor(editor, text) {
        if (!editor || !text) return;
        const isEmpty = () => !(editor.textContent || '').replace(/[\u200B-\u200D\uFEFF\n\r]/g, '').trim();
        editor.focus();
        if (!isEmpty()) return;
        const lex = editor.__lexicalEditor;
        let insertCmd = null;
        try {
          if (lex?._commands && typeof lex._commands.keys === 'function') {
            for (const k of lex._commands.keys()) {
              if (k && k.type === 'CONTROLLED_TEXT_INSERTION_COMMAND') {
                insertCmd = k;
                break;
              }
            }
          }
        } catch {}
        if (lex && typeof lex.dispatchCommand === 'function' && insertCmd) {
          try {
            lex.focus?.(undefined, { defaultSelection: 'rootEnd' });
            await new Promise((r) => requestAnimationFrame(r));
            if (isEmpty()) {
              lex.dispatchCommand(insertCmd, text);
              await new Promise((r) => setTimeout(r, 35));
            }
          } catch {}
        }
        if (isEmpty()) {
          try {
            const ev = new InputEvent('beforeinput', {
              inputType: 'insertText',
              data: text,
              bubbles: true,
              cancelable: true
            });
            editor.dispatchEvent(ev);
          } catch {}
          await new Promise((r) => setTimeout(r, 35));
        }
        if (isEmpty()) {
          try {
            editor.focus();
            document.execCommand('insertText', false, text);
          } catch {}
        }
      }

      function focusNewBranchComposer(targetCid) {
        let attempts = 0;
        const draft = pendingDraft && pendingDraft.cid === targetCid && Date.now() - pendingDraft.at < 8000 ? pendingDraft.text : '';
        const tick = () => {
          if (disposed || attempts++ > 18) return;
          const active = getActiveMainCascadeId();
          const ed = document.querySelector(
            `#${CSS.escape(SELECTORS.inputBoxId)} [data-lexical-editor="true"], .surface-composer [data-lexical-editor="true"]`
          );
          if (active === targetCid && ed && ed.isConnected) {
            if (draft) {
              pendingDraft = null;
              void insertTextIntoEditor(ed, draft);
            } else {
              try {
                ed.focus();
              } catch {}
            }
            return;
          }
          setTimeout(tick, 90);
        };
        setTimeout(tick, 80);
      }

      function copyModelSelectionToBranch(sourceCid, targetCid) {
        const { store } = resolveHandles();
        if (!store?.getState || !store?.dispatch || !sourceCid || !targetCid) return;
        try {
          const st = store.getState();
          const sel = st?.modelSelection?.byConversation?.[sourceCid];
          if (sel && sel.model !== undefined) {
            store.dispatch({
              type: 'modelSelection/conversationSeeded',
              payload: {
                conversationId: targetCid,
                model: sel.model,
                customLabel: sel.customLabel,
                contextWindow: sel.contextWindow,
                sourceConversationId: sourceCid
              }
            });
          }
        } catch {}
      }

      async function executeFork({ cascadeId, stepIndex = -1, targetWorkspace = 1 } = {}) {
        if (isForking || !UUID_RE.test(String(cascadeId || ''))) return false;
        const { gC } = resolveHandles();
        if (!gC || typeof gC.forkConversation !== 'function') {
          showForkToast('未能连接 Antigravity 分支接口，请稍后重试', 'error');
          return false;
        }
        closePopover();
        closeBranchMenu();
        isForking = true;
        syncToolbars();

        const isWorktree = targetWorkspace === 2;
        showForkToast(isWorktree ? '正在创建 Git Worktree 分支…' : '正在从该回答开分支…', 'info');
        const unsentDraft = readLiveComposerText();

        try {
          const resp = await gC.forkConversation({
            sourceCascadeId: cascadeId,
            forkAtStepIndex: typeof stepIndex === 'number' ? stepIndex : -1,
            targetForkWorkspace: targetWorkspace
          });
          const newCid = String(resp?.newCascadeId || '').trim();
          if (!UUID_RE.test(newCid)) {
            throw new Error('服务端未返回有效的新分支 ID');
          }
          const finalStep =
            typeof resp?.forkedAtStepIndex === 'number' && resp.forkedAtStepIndex >= 0
              ? resp.forkedAtStepIndex
              : typeof stepIndex === 'number'
                ? stepIndex
                : -1;

          recordLocalForkEdge(newCid, {
            parentId: cascadeId,
            stepIndex: finalStep,
            workspaceMode: targetWorkspace
          });
          daemonEdgeMap.set(newCid, {
            childId: newCid,
            parentId: cascadeId,
            stepIndex: finalStep,
            referenceType: 2,
            mtimeMs: Date.now()
          });

          copyModelSelectionToBranch(cascadeId, newCid);
          if (unsentDraft) {
            pendingDraft = { cid: newCid, text: unsentDraft, at: Date.now() };
          }
          patchEoaConfigFlags();
          navigateToCascade(newCid, resp?.newProjectId || '');
          focusNewBranchComposer(newCid);

          if (Array.isArray(resp?.warnings) && resp.warnings.length > 0) {
            showForkToast(`分支已创建（${resp.warnings[0]}）`, 'warn');
          } else {
            showForkToast(isWorktree ? '已创建 Git Worktree 分支' : '已切换至新分支，可直接继续对话', 'ok');
          }
          setTimeout(() => void refreshLineageFromDaemon(newCid, true), 450);
          return true;
        } catch (err) {
          const msg = err?.rawMessage || err?.message || '开分支失败';
          showForkToast(`开分支失败：${msg}`, 'error');
          return false;
        } finally {
          isForking = false;
          syncToolbars();
          syncBranchBar();
        }
      }

      async function renameConversation(cascadeId, newTitle) {
        const title = String(newTitle || '').trim();
        if (!title || !UUID_RE.test(String(cascadeId || ''))) return false;
        const { gC } = resolveHandles();
        if (!gC || typeof gC.updateConversationAnnotations !== 'function') return false;
        try {
          await gC.updateConversationAnnotations(cascadeId, { title }, true);
          if (daemonSummariesMap[cascadeId]) {
            daemonSummariesMap[cascadeId].title = title;
          }
          showForkToast('已更新分支名称', 'ok');
          syncBranchBar();
          return true;
        } catch (err) {
          showForkToast('重命名失败：' + (err?.message || '未知错误'), 'error');
          return false;
        }
      }

      // ------------------------------------------------------------------------
      // 每轮回答工具栏 Step 元信息解析
      // ------------------------------------------------------------------------
      function extractToolbarForkMeta(tb) {
        if (!tb || isSideQuestionEl(tb)) return null;
        try {
          const viewEl = tb.closest('[data-testid="conversation-view"]');
          const domCid = viewEl ? String(viewEl.getAttribute('data-cascade-id') || '').trim() : '';
          let cur = getFiber(tb);
          let i4cProps = null;
          let n4cProps = null;
          let sliceProps = null;
          for (let i = 0; i < 20 && cur; i++, cur = cur.return) {
            const p = cur.memoizedProps;
            if (!p || typeof p !== 'object') continue;
            if (!i4cProps && Array.isArray(p.steps) && typeof p.isLatest === 'boolean') {
              i4cProps = p;
            }
            if (!n4cProps && p.container && typeof p.cascadeId === 'string') {
              n4cProps = p;
            }
            if (!sliceProps && p.trajectorySlice && Array.isArray(p.trajectorySlice.stepsInSlice)) {
              sliceProps = p;
              break;
            }
          }
          const cid = UUID_RE.test(domCid)
            ? domCid
            : UUID_RE.test(String(n4cProps?.cascadeId || ''))
              ? String(n4cProps.cascadeId)
              : getActiveMainCascadeId();
          if (!cid || !i4cProps || !Array.isArray(i4cProps.steps) || i4cProps.steps.length === 0) return null;

          const tSteps = sliceProps?.trajectorySlice?.stepsInSlice || [];
          const base =
            sliceProps?.trajectorySlice && typeof sliceProps.trajectorySlice.totalStepsLength === 'number'
              ? sliceProps.trajectorySlice.totalStepsLength - tSteps.length
              : 0;

          const containerSteps = Array.isArray(n4cProps?.container?.steps) ? n4cProps.container.steps : i4cProps.steps;
          const resolveStepIndex = (step) => {
            const si = step?.metadata?.sourceTrajectoryStepInfo?.stepIndex;
            if (typeof si === 'number' && si >= 0) return si;
            if (tSteps.length > 0) {
              const pos = tSteps.indexOf(step);
              if (pos >= 0) return base + pos;
            }
            return -1;
          };

          let firstStepIdx = -1;
          let lastStepIdx = -1;
          for (const s of containerSteps) {
            const idx = resolveStepIndex(s);
            if (idx >= 0) {
              if (firstStepIdx < 0 || idx < firstStepIdx) firstStepIdx = idx;
              if (idx > lastStepIdx) lastStepIdx = idx;
            }
          }
          for (const s of i4cProps.steps) {
            const idx = resolveStepIndex(s);
            if (idx >= 0) {
              if (firstStepIdx < 0 || idx < firstStepIdx) firstStepIdx = idx;
              if (idx > lastStepIdx) lastStepIdx = idx;
            }
          }
          if (lastStepIdx < 0) return null;

          const turnEl = tb.closest('[data-turn-content]') || tb.closest('.flex.flex-col.w-full');
          const userEl = turnEl?.querySelector?.('[data-testid="user-message-content"], .agy-user-bubble');
          const turnPreview = String(userEl?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 32);

          return {
            cascadeId: cid,
            firstStepIdx,
            lastStepIdx,
            isLatest: Boolean(i4cProps.isLatest),
            turnPreview
          };
        } catch {
          return null;
        }
      }

      // ------------------------------------------------------------------------
      // Popover & Branch Menu
      // ------------------------------------------------------------------------
      function ensurePopoverEl() {
        let pop = document.getElementById(POPOVER_ID);
        if (!pop && document.body) {
          pop = document.createElement('div');
          pop.id = POPOVER_ID;
          pop.setAttribute('role', 'dialog');
          pop.setAttribute('aria-label', '开分支选项');
          pop.setAttribute('data-ag-i18n-exclude', 'true');
          pop.addEventListener('click', (e) => {
            const actBtn = e.target?.closest?.('[data-isdou-fork-action]');
            if (!actBtn || !popoverCtx) return;
            e.preventDefault();
            e.stopPropagation();
            const act = actBtn.getAttribute('data-isdou-fork-action');
            if (act === 'fork-in-place') {
              void executeFork({ cascadeId: popoverCtx.cascadeId, stepIndex: popoverCtx.lastStepIdx, targetWorkspace: 1 });
            } else if (act === 'fork-worktree') {
              void executeFork({ cascadeId: popoverCtx.cascadeId, stepIndex: popoverCtx.lastStepIdx, targetWorkspace: 2 });
            } else if (act === 'go-branch') {
              const targetCid = actBtn.getAttribute('data-cid') || '';
              closePopover();
              navigateToCascade(targetCid);
            } else if (act === 'compare-branch') {
              const targetCid = actBtn.getAttribute('data-cid') || '';
              closePopover();
              navigateToSideBySideCompare(popoverCtx.cascadeId, targetCid);
            }
          });
          document.body.appendChild(pop);
        }
        return pop;
      }

      function positionFloatingEl(el, anchorBtn, alignRight = false) {
        if (!el || !anchorBtn || !anchorBtn.isConnected) return;
        const rect = anchorBtn.getBoundingClientRect();
        const vw = document.documentElement.clientWidth || window.innerWidth || 1280;
        const vh = document.documentElement.clientHeight || window.innerHeight || 800;
        const w = el.offsetWidth || 286;
        const h = el.offsetHeight || 160;
        const gap = 6;
        const left = alignRight
          ? Math.max(10, Math.min(rect.right - w, vw - w - 10))
          : Math.max(10, Math.min(rect.left, vw - w - 10));
        const spaceAbove = rect.top - gap - 10;
        const spaceBelow = vh - rect.bottom - gap - 10;
        const showAbove = !alignRight && (spaceAbove >= h || spaceAbove >= spaceBelow);
        el.style.left = Math.round(left) + 'px';
        el.style.top = Math.round(showAbove ? Math.max(10, rect.top - gap - h) : Math.min(vh - h - 10, rect.bottom + gap)) + 'px';
      }

      function closePopover() {
        popoverAnchor = null;
        popoverCtx = null;
        const pop = document.getElementById(POPOVER_ID);
        if (pop) pop.removeAttribute('data-open');
      }

      function openPopoverForTurn(btn, meta, supportsWorktree, branches) {
        const pop = ensurePopoverEl();
        if (!pop) return;
        if (popoverAnchor === btn && pop.getAttribute('data-open') === 'true') {
          closePopover();
          return;
        }
        closeBranchMenu();
        popoverAnchor = btn;
        popoverCtx = meta;

        const headText = meta.turnPreview
          ? `从「${meta.turnPreview}${meta.turnPreview.length >= 32 ? '…' : ''}」开分支`
          : meta.isLatest
            ? '从当前回答开分支'
            : '从此历史回答开分支';

        let html = `<div class="isdou-fp-head">${esc(headText)}</div>`;
        html +=
          `<button type="button" class="isdou-fp-opt" data-isdou-fork-action="fork-in-place">` +
          `<span class="isdou-fp-opt-icon">${FORK_SVG}</span>` +
          `<span class="isdou-fp-opt-title">在当前目录开分支</span>` +
          `</button>`;

        if (supportsWorktree) {
          html +=
            `<button type="button" class="isdou-fp-opt" data-isdou-fork-action="fork-worktree">` +
            `<span class="isdou-fp-opt-icon">${WORKTREE_SVG}</span>` +
            `<span class="isdou-fp-opt-title">在新建 Git Worktree 中开分支</span>` +
            `</button>`;
        }

        if (branches && branches.length > 0) {
          html += `<div class="isdou-fp-sep"></div>`;
          html += `<div class="isdou-fp-head">从此轮已分出的分支（${branches.length}）</div>`;
          html += `<div class="isdou-fp-branch-list">`;
          for (const br of branches) {
            const tStr = formatRelTime(br.updatedAtMs);
            html +=
              `<div class="isdou-fp-branch-row">` +
              `<button type="button" class="isdou-fp-branch-go" data-isdou-fork-action="go-branch" data-cid="${esc(br.cid)}">` +
              `<span class="isdou-fp-branch-title">${esc(br.title)}</span>` +
              (tStr ? `<span class="isdou-fp-branch-time">${esc(tStr)}</span>` : '') +
              `</button>` +
              `<button type="button" class="isdou-fp-branch-cmp" data-isdou-fork-action="compare-branch" data-cid="${esc(br.cid)}" title="左右双栏对比" aria-label="左右双栏对比">${SPLIT_SVG}</button>` +
              `</div>`;
          }
          html += `</div>`;
        }

        pop.innerHTML = html;
        pop.setAttribute('data-open', 'true');
        positionFloatingEl(pop, btn, false);
      }

      async function onTurnForkButtonClick(btn, meta, ev) {
        if (isForking || !meta?.cascadeId) return;
        const { edgeMap, summariesMap } = getMergedEdgeAndSummaryMaps();
        const family = buildForkFamilyView({ currentCid: meta.cascadeId, edgeMap, summariesMap });
        const branches = matchBranchesForTurn({
          children: family.children,
          firstStepIdx: meta.firstStepIdx,
          lastStepIdx: meta.lastStepIdx,
          isLatest: meta.isLatest
        });
        const supportsWorktree = await checkWorktreeSupportForCascade(meta.cascadeId);
        if (!supportsWorktree && branches.length === 0 && !ev.altKey) {
          void executeFork({ cascadeId: meta.cascadeId, stepIndex: meta.lastStepIdx, targetWorkspace: 1 });
          return;
        }
        openPopoverForTurn(btn, meta, supportsWorktree, branches);
      }

      // ------------------------------------------------------------------------
      // 渲染：每轮工具栏「开分支」按钮
      // ------------------------------------------------------------------------
      function syncToolbars() {
        if (disposed) return;
        const toolbars = document.querySelectorAll('[data-testid="cascade-system-message-toolbar"]');
        if (!toolbars || toolbars.length === 0) return;

        const { edgeMap, summariesMap } = getMergedEdgeAndSummaryMaps();
        const familyCache = new Map();

        for (const tb of toolbars) {
          if (isSideQuestionEl(tb)) continue;
          const meta = extractToolbarForkMeta(tb);
          if (!meta) continue;

          // 接管原生 p4c 按钮以避免与主题「开分支」图标双按钮重复
          const nativeForkBtns = tb.querySelectorAll(
            'button[aria-label="Fork Conversation"], button[aria-label="Fork 对话"], button[aria-label="分叉此对话"], button[data-testid="fork-conversation-button"]'
          );
          for (const nb of nativeForkBtns) {
            if (!nb.classList.contains('isdou-fork-btn')) {
              nb.setAttribute('data-isdou-native-fork-hidden', '1');
            }
          }

          const btnGroup = tb.querySelector('.flex.shrink-0.items-center') || tb.querySelector(':scope > div.flex-wrap');
          if (!btnGroup) continue;

          if (!familyCache.has(meta.cascadeId)) {
            familyCache.set(
              meta.cascadeId,
              buildForkFamilyView({ currentCid: meta.cascadeId, edgeMap, summariesMap })
            );
          }
          const family = familyCache.get(meta.cascadeId);
          const branches = matchBranchesForTurn({
            children: family.children,
            firstStepIdx: meta.firstStepIdx,
            lastStepIdx: meta.lastStepIdx,
            isLatest: meta.isLatest
          });

          let btn = btnGroup.querySelector(':scope > .isdou-fork-btn');
          if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'isdou-fork-btn';
            btn.setAttribute('data-ag-i18n-exclude', 'true');
            btn.addEventListener('click', (e) => {
              e.preventDefault();
              e.stopPropagation();
              if (btn.__isdouForkMeta) {
                void onTurnForkButtonClick(btn, btn.__isdouForkMeta, e);
              }
            });
            btnGroup.appendChild(btn);
          } else if (btn.parentElement !== btnGroup) {
            btnGroup.appendChild(btn);
          }

          btn.__isdouForkMeta = meta;
          const count = branches.length;
          btn.classList.toggle('has-branches', count > 0);
          btn.classList.toggle('is-forking', isForking);
          const label = count > 0
            ? `从此回答开分支（已有 ${count} 个分支）`
            : meta.isLatest
              ? '从此处开分支'
              : '回到此回答开分支';
          if (btn.getAttribute('aria-label') !== label) btn.setAttribute('aria-label', label);
          if (btn.getAttribute('title') !== label) btn.setAttribute('title', label);

          const sig = `${count}|${isForking ? 1 : 0}`;
          if (btn.dataset.isdouForkSig !== sig) {
            btn.dataset.isdouForkSig = sig;
            btn.innerHTML = count > 0 ? `${FORK_SVG}<span class="isdou-fork-count">${count}</span>` : FORK_SVG;
          }
        }
      }

      // ------------------------------------------------------------------------
      // 渲染：对话顶部「分支家族导航条」与家族下拉菜单
      // ------------------------------------------------------------------------
      function ensureBranchMenuEl() {
        let menu = document.getElementById(BRANCH_MENU_ID);
        if (!menu && document.body) {
          menu = document.createElement('div');
          menu.id = BRANCH_MENU_ID;
          menu.setAttribute('role', 'dialog');
          menu.setAttribute('aria-label', '分支家族切换');
          menu.setAttribute('data-ag-i18n-exclude', 'true');
          menu.addEventListener('click', (e) => {
            const btn = e.target?.closest?.('[data-isdou-bm-action]');
            if (!btn) return;
            e.preventDefault();
            e.stopPropagation();
            const act = btn.getAttribute('data-isdou-bm-action');
            const targetCid = btn.getAttribute('data-cid') || '';
            const cmpParent = btn.getAttribute('data-parent-cid') || '';
            closeBranchMenu();
            if (act === 'go' && targetCid) {
              navigateToCascade(targetCid);
            } else if (act === 'compare' && cmpParent && targetCid) {
              navigateToSideBySideCompare(cmpParent, targetCid);
            }
          });
          document.body.appendChild(menu);
        }
        return menu;
      }

      function closeBranchMenu() {
        branchMenuOpen = false;
        const menu = document.getElementById(BRANCH_MENU_ID);
        if (menu) menu.removeAttribute('data-open');
      }

      function openBranchMenu(anchorBtn, currentCid, family) {
        const menu = ensureBranchMenuEl();
        if (!menu) return;
        if (branchMenuOpen && menu.getAttribute('data-open') === 'true') {
          closeBranchMenu();
          return;
        }
        closePopover();
        branchMenuOpen = true;

        const renderRow = (item, compareParentId) => {
          const tStr = formatRelTime(item.updatedAtMs);
          const metaLabel = [item.isCurrent ? '当前' : '', tStr].filter(Boolean).join(' · ');
          return (
            `<div class="isdou-bm-item${item.isCurrent ? ' is-current' : ''}">` +
            `<button type="button" class="isdou-bm-go" data-isdou-bm-action="go" data-cid="${esc(item.cid)}">` +
            `<span class="isdou-bm-title">${esc(item.title)}</span>` +
            (metaLabel ? `<span class="isdou-bm-meta">${esc(metaLabel)}</span>` : '') +
            `</button>` +
            (!item.isCurrent && compareParentId
              ? `<button type="button" class="isdou-bm-cmp" data-isdou-bm-action="compare" data-parent-cid="${esc(compareParentId)}" data-cid="${esc(item.cid)}" title="左右双栏对比">${SPLIT_SVG}</button>`
              : '') +
            `</div>`
          );
        };

        let html = '';
        if (family.parent) {
          html += `<div class="isdou-bm-sec">主线对话</div>`;
          html += renderRow({ cid: family.parent.cid, title: family.parent.title, updatedAtMs: 0, isCurrent: false }, '');
        }
        if (family.siblings.length > 0) {
          html += `<div class="isdou-bm-sec">同源分支（${family.siblings.length}）</div>`;
          for (const sib of family.siblings) {
            html += renderRow(sib, family.parent?.cid || '');
          }
        }
        if (family.children.length > 0) {
          html += `<div class="isdou-bm-sec">从当前对话分出的分支（${family.children.length}）</div>`;
          for (const ch of family.children) {
            html += renderRow(ch, currentCid);
          }
        }

        menu.innerHTML = html;
        menu.setAttribute('data-open', 'true');
        positionFloatingEl(menu, anchorBtn, true);
      }

      function hideNativeForkBannerInView(viewEl, shouldHide) {
        if (!viewEl) return;
        const rel = viewEl.querySelector(':scope > div.relative.self-stretch, div.relative.self-stretch.flex-grow');
        const scanRoot = rel || viewEl;
        const candidates = scanRoot.querySelectorAll(':scope > div.border-b');
        for (const el of candidates) {
          if (el.id === BRANCH_BAR_ID) continue;
          const txt = el.textContent || '';
          if (/\b(?:Forked from|派生自)\b/i.test(txt) && el.querySelector('svg')) {
            if (shouldHide) el.setAttribute('data-isdou-native-fork-bar-hidden', '1');
            else el.removeAttribute('data-isdou-native-fork-bar-hidden');
          }
        }
      }

      function syncBranchBar() {
        if (disposed) return;
        const cid = getActiveMainCascadeId();
        const views = Array.from(document.querySelectorAll('[data-testid="conversation-view"]')).filter(
          (v) => !isSideQuestionEl(v)
        );
        const viewEl = views[0] || null;
        if (!cid || !viewEl) {
          document.getElementById(BRANCH_BAR_ID)?.remove();
          return;
        }

        const { edgeMap, summariesMap } = getMergedEdgeAndSummaryMaps();
        const family = buildForkFamilyView({ currentCid: cid, edgeMap, summariesMap });
        const hasLineage = Boolean(family.parent || family.children.length > 0 || family.siblings.length > 1);

        if (!hasLineage) {
          hideNativeForkBannerInView(viewEl, false);
          document.getElementById(BRANCH_BAR_ID)?.remove();
          return;
        }

        hideNativeForkBannerInView(viewEl, true);
        let bar = document.getElementById(BRANCH_BAR_ID);
        if (!bar) {
          bar = document.createElement('div');
          bar.id = BRANCH_BAR_ID;
          bar.setAttribute('data-ag-i18n-exclude', 'true');
        }
        const relWrap = viewEl.querySelector(':scope > div.relative.self-stretch');
        if (relWrap && bar.nextElementSibling !== relWrap) {
          viewEl.insertBefore(bar, relWrap);
        } else if (!relWrap && bar.parentElement !== viewEl) {
          viewEl.prepend(bar);
        }

        if (isRenaming) return;

        const curTitle = String(summariesMap[cid]?.summary || summariesMap[cid]?.title || '当前分支').trim();
        const sig = JSON.stringify({
          cid,
          curTitle,
          parent: family.parent,
          children: family.children.map((c) => `${c.cid}:${c.title}`),
          siblings: family.siblings.map((s) => `${s.cid}:${s.title}:${s.isCurrent ? 1 : 0}`)
        });
        if (bar.dataset.isdouBbSig === sig) return;
        bar.dataset.isdouBbSig = sig;

        let leftHtml = `<span class="isdou-bb-icon">${FORK_SVG}</span>`;
        if (family.parent) {
          leftHtml +=
            `<span>派生自</span>` +
            `<button type="button" class="isdou-bb-parent-btn" data-bb-act="go-parent" title="切回主线：${esc(family.parent.title)}">` +
            `<span class="isdou-bb-parent-title">${esc(family.parent.title)}</span>` +
            `</button>`;
        } else {
          leftHtml += `<span>分支树 · 已分出 ${family.children.length} 条分支</span>`;
        }

        let rightHtml = '';
        if (family.parent) {
          rightHtml +=
            `<button type="button" class="isdou-bb-chip" data-bb-act="rename" title="给当前分支改个好记的名字">` +
            `${EDIT_SVG}<span>改名</span>` +
            `</button>` +
            `<button type="button" class="isdou-bb-chip" data-bb-act="compare-parent" title="左右双栏对比父对话与当前分支">` +
            `${SPLIT_SVG}<span>对比</span>` +
            `</button>`;
        }

        const totalSwitchable = (family.siblings.length > 1 ? family.siblings.length : 0) + family.children.length;
        if (totalSwitchable > 0) {
          const btnText = family.children.length > 0 ? `子分支 (${family.children.length})` : `兄弟分支 (${family.siblings.length})`;
          rightHtml +=
            `<button type="button" class="isdou-bb-chip is-primary" data-bb-act="open-menu">` +
            `<span>${esc(btnText)}</span>${CHEVRON_SVG}` +
            `</button>`;
        }

        bar.innerHTML = `<div class="isdou-bb-inner"><div class="isdou-bb-left">${leftHtml}</div><div class="isdou-bb-right">${rightHtml}</div></div>`;

        bar.querySelector('[data-bb-act="go-parent"]')?.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (family.parent?.cid) navigateToCascade(family.parent.cid);
        });
        bar.querySelector('[data-bb-act="compare-parent"]')?.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (family.parent?.cid) navigateToSideBySideCompare(family.parent.cid, cid);
        });
        bar.querySelector('[data-bb-act="open-menu"]')?.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          openBranchMenu(e.currentTarget, cid, family);
        });
        bar.querySelector('[data-bb-act="rename"]')?.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          startInlineRename(bar, cid, curTitle);
        });
      }

      function startInlineRename(bar, cid, curTitle) {
        if (!bar || isRenaming) return;
        isRenaming = true;
        const right = bar.querySelector('.isdou-bb-right');
        if (!right) {
          isRenaming = false;
          return;
        }
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'isdou-bb-rename-input';
        input.value = curTitle;
        input.placeholder = '输入分支名称，回车保存';
        right.replaceChildren(input);
        input.focus();
        input.select();

        let done = false;
        const finish = (save) => {
          if (done) return;
          done = true;
          const next = input.value.trim();
          isRenaming = false;
          bar.dataset.isdouBbSig = '';
          if (save && next && next !== curTitle) {
            void renameConversation(cid, next);
          } else {
            syncBranchBar();
          }
        };
        input.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            finish(true);
          } else if (ev.key === 'Escape') {
            ev.preventDefault();
            finish(false);
          }
        });
        input.addEventListener('blur', () => finish(true));
      }

      // ------------------------------------------------------------------------
      // 侧边栏会话菜单兜底（如果原生 Fork 子菜单未渲染时补充）
      // ------------------------------------------------------------------------
      function injectSidebarMenuForkFallback() {
        if (disposed || !lastMenuConvCid || Date.now() - lastMenuConvAt > 4000) return;
        const menus = document.querySelectorAll('[role="menu"]');
        for (const menu of menus) {
          const isConvMenu = Boolean(
            menu.querySelector('[data-testid="conversation-delete-menu-item"], [data-testid="conversation-rename-menu-item"]')
          );
          if (!isConvMenu) continue;
          const hasNativeFork = Boolean(
            Array.from(menu.querySelectorAll('[role="menuitem"]')).find((el) =>
              /\b(?:Fork|分叉)\b/i.test(el.textContent || '')
            )
          );
          if (hasNativeFork || menu.querySelector(`[data-testid="${MENU_ITEM_TESTID}"]`)) continue;

          const cid = lastMenuConvCid;
          const item = document.createElement('div');
          item.setAttribute('role', 'menuitem');
          item.setAttribute('tabindex', '-1');
          item.setAttribute('data-testid', MENU_ITEM_TESTID);
          item.setAttribute('data-ag-i18n-exclude', 'true');
          item.className =
            'agy-overlay-item group w-full pr-2 pl-2 text-left text-compact cursor-pointer outline-none no-focus-ring transition-colors select-none flex items-center rounded-md py-1 gap-1.5 hover:bg-secondary text-secondary-foreground';
          item.innerHTML = `${FORK_SVG}<span class="truncate">从此处开分支</span>`;
          item.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            try {
              menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
            } catch {}
            void executeFork({ cascadeId: cid, stepIndex: -1, targetWorkspace: 1 });
          });

          const anchor = menu.querySelector('[data-testid="conversation-archive-menu-item"], [data-testid="conversation-delete-menu-item"]');
          if (anchor && anchor.parentElement === menu) {
            menu.insertBefore(item, anchor);
          } else {
            menu.appendChild(item);
          }
        }
      }

      // ------------------------------------------------------------------------
      // 主同步与生命周期
      // ------------------------------------------------------------------------
      function syncAll() {
        syncRaf = 0;
        if (syncTimer) {
          clearTimeout(syncTimer);
          syncTimer = 0;
        }
        if (disposed) return;
        patchEoaConfigFlags();
        syncCurrentAspParentReference();
        syncToolbars();
        syncBranchBar();
        injectSidebarMenuForkFallback();
        const cid = getActiveMainCascadeId();
        if (cid) {
          void refreshLineageFromDaemon(cid, false);
        }
      }

      function scheduleSync() {
        if (disposed || syncRaf || syncTimer) return;
        if (document.visibilityState === 'hidden' || typeof requestAnimationFrame !== 'function') {
          syncTimer = setTimeout(syncAll, 16);
        } else {
          syncRaf = requestAnimationFrame(syncAll);
        }
      }

      function onDocPointerDown(ev) {
        const target = ev.target;
        if (target && typeof target.closest === 'function') {
          const convRow = target.closest('[data-testid="conversation-row-sidebar"][data-cascade-id]');
          if (convRow) {
            lastMenuConvCid = convRow.getAttribute('data-cascade-id') || '';
            lastMenuConvAt = Date.now();
            setTimeout(injectSidebarMenuForkFallback, 30);
          }
          if (!target.closest(`#${POPOVER_ID}, .isdou-fork-btn`)) {
            closePopover();
          }
          if (!target.closest(`#${BRANCH_MENU_ID}, [data-bb-act="open-menu"]`)) {
            closeBranchMenu();
          }
        } else {
          closePopover();
          closeBranchMenu();
        }
      }

      function onDocKeyDown(ev) {
        if (ev.key === 'Escape') {
          closePopover();
          closeBranchMenu();
        }
      }

      function onRouteChanged() {
        closePopover();
        closeBranchMenu();
        isRenaming = false;
        scheduleSync();
      }

      function ensureStoreSubscribed() {
        if (storeUnsub) return true;
        const { store } = resolveHandles();
        if (!store || typeof store.subscribe !== 'function') return false;
        storeUnsub = store.subscribe(() => {
          scheduleSync();
        });
        return true;
      }

      function mount() {
        if (disposed) return;
        patchEoaConfigFlags();
        if (typeof MutationObserver !== 'undefined' && document.body && !bodyObs) {
          bodyObs = new MutationObserver((mutations) => {
            for (const m of mutations) {
              const t = m.target;
              if (
                t &&
                t.nodeType === 1 &&
                (t.id === POPOVER_ID ||
                  t.id === BRANCH_BAR_ID ||
                  t.id === BRANCH_MENU_ID ||
                  t.id === TOAST_ID ||
                  t.closest?.(`#${POPOVER_ID}, #${BRANCH_BAR_ID}, #${BRANCH_MENU_ID}, #${TOAST_ID}, .isdou-fork-btn`))
              ) {
                continue;
              }
              scheduleSync();
              break;
            }
          });
          bodyObs.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['data-cascade-id']
          });
        }
        ensureStoreSubscribed();
        syncAll();
      }

      document.addEventListener('pointerdown', onDocPointerDown, true);
      document.addEventListener('contextmenu', onDocPointerDown, true);
      window.addEventListener('keydown', onDocKeyDown, true);
      window.addEventListener('popstate', onRouteChanged);

      if (document.body) {
        mount();
      } else {
        window.addEventListener('DOMContentLoaded', mount, { once: true });
      }

      let initTries = 0;
      initPollTimer = setInterval(() => {
        initTries++;
        const ok = ensureStoreSubscribed();
        if (document.body && !bodyObs) mount();
        patchEoaConfigFlags();
        syncAll();
        if ((ok && document.querySelector('[data-testid="conversation-view"]')) || initTries > 40) {
          clearInterval(initPollTimer);
          initPollTimer = 0;
        }
      }, 250);

      window.__isdouConversationFork = {
        forkAtStep: (cascadeId, stepIndex = -1, targetWorkspace = 1) =>
          executeFork({ cascadeId, stepIndex, targetWorkspace }),
        compare: navigateToSideBySideCompare,
        refreshLineage: () => {
          const cid = getActiveMainCascadeId();
          if (cid) return refreshLineageFromDaemon(cid, true);
          return Promise.resolve();
        }
      };

      window.__ag_cleanup_fns.push(() => {
        disposed = true;
        window.removeEventListener('DOMContentLoaded', mount);
        document.removeEventListener('pointerdown', onDocPointerDown, true);
        document.removeEventListener('contextmenu', onDocPointerDown, true);
        window.removeEventListener('keydown', onDocKeyDown, true);
        window.removeEventListener('popstate', onRouteChanged);
        if (bodyObs) bodyObs.disconnect();
        if (storeUnsub) {
          try {
            storeUnsub();
          } catch {}
        }
        if (syncRaf) cancelAnimationFrame(syncRaf);
        if (syncTimer) clearTimeout(syncTimer);
        if (initPollTimer) clearInterval(initPollTimer);
        if (toastTimer) clearTimeout(toastTimer);
        restoreEoaConfigFlags();
        document.getElementById(POPOVER_ID)?.remove();
        document.getElementById(BRANCH_BAR_ID)?.remove();
        document.getElementById(BRANCH_MENU_ID)?.remove();
        document.querySelectorAll('.isdou-fork-btn').forEach((el) => el.remove());
        document.querySelectorAll(`[data-testid="${MENU_ITEM_TESTID}"]`).forEach((el) => el.remove());
        document.querySelectorAll('[data-isdou-native-fork-hidden]').forEach((el) => el.removeAttribute('data-isdou-native-fork-hidden'));
        document.querySelectorAll('[data-isdou-native-fork-bar-hidden]').forEach((el) => el.removeAttribute('data-isdou-native-fork-bar-hidden'));
        delete window.__isdouConversationFork;
        delete window.__ag_on_fork_response;
      });
    })();
  }
