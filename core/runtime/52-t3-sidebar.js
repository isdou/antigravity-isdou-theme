/**
 * Part 52: 紧凑卡片式侧边栏结构与元数据增强 + 全局时间流与消息提醒
 *
 * - 顶部收拢为「搜索框 + 动态时间流(消息提醒) / 显示选项 / 新建项目 / 新建对话」紧凑工具栏
 * - 支持一键切换「全局最近活跃时间流」（⌥⇧R），打破长项目列表遮挡底部新对话的痛点
 * - 底部收敛为「系统设置 / 自动化任务 / 技能与自定义」横向图标栏
 * - 为项目文件夹生成彩色缩写徽标，同首字项目用双字区分，折叠时附带计数和状态点
 * - 支持在项目菜单中上传自定义项目图标（自动归一化压缩，同步作用于项目行与会话卡片，随时恢复默认）
 * - 为会话行按需补充所属项目徽标、Git 分支与 PR 编号、模型厂商图标与状态胶囊（零造假元数据）
 * - 通过签名前置短路 + 零破坏原生 React 子节点的追加顺序，确保虚拟列表 ResizeObserver 精确对齐
 */
  const SIDEBAR_FEED_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  function extractSidebarSummaryUpdatedMs(s) {
    if (!s || typeof s !== 'object') return 0;
    const modSec = Number(s?.lastModifiedTime?.seconds || 0);
    const modNano = Number(s?.lastModifiedTime?.nanos || 0);
    if (modSec > 0) {
      return modSec * 1000 + Math.max(0, Math.floor(modNano / 1e6));
    }
    if (typeof s.updatedAtMs === 'number' && Number.isFinite(s.updatedAtMs) && s.updatedAtMs > 0) {
      return s.updatedAtMs;
    }
    const createSec = Number(s?.createdTime?.seconds || s?.creationTime?.seconds || 0);
    const createNano = Number(s?.createdTime?.nanos || s?.creationTime?.nanos || 0);
    if (createSec > 0) {
      return createSec * 1000 + Math.max(0, Math.floor(createNano / 1e6));
    }
    if (typeof s.lastModifiedTime === 'string' && s.lastModifiedTime) {
      const parsed = Date.parse(s.lastModifiedTime);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    if (typeof s.createdTime === 'string' && s.createdTime) {
      const parsed = Date.parse(s.createdTime);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    return 0;
  }

  function isSummaryExcludedFromActivityFeed(s) {
    if (!s || typeof s !== 'object') return true;
    if (
      s.archived === true ||
      s.isArchived === true ||
      s.annotations?.archived === true ||
      s.annotations?.isArchived === true ||
      Number(s.archivedTime?.seconds || 0) > 0
    ) {
      return true;
    }
    if (
      s.isSideQuestion === true ||
      s.isSubagent === true ||
      Boolean(s.subagentMetadata) ||
      Number(s.trajectoryType) === 22 ||
      Number(s.trajectoryMetadata?.trajectoryType) === 22
    ) {
      return true;
    }
    return false;
  }

  function computeSidebarConversationState(s, opts = {}) {
    if (!s || typeof s !== 'object') return 'settled';
    if (Array.isArray(s.waitingSteps) && s.waitingSteps.length > 0) return 'approval';
    if (Number(s.openCardCount) > 0) return 'input';
    if (s.status === 2 || s.notFullyIdle || s.hasActivity || s.hasRunningSubagents) return 'working';
    const cid = String(opts.cid || '');
    const activeCid = String(opts.activeCid || '');
    if (activeCid && cid && cid === activeCid) return 'settled';
    const modSec = Number(s.lastModifiedTime?.seconds || 0);
    const viewSec = Number(s.annotations?.lastUserViewTime?.seconds || 0);
    const ackSec = cid && opts.ackMap ? Number(opts.ackMap[cid] || 0) : 0;
    const effectiveViewSec = Math.max(viewSec, ackSec);
    const wasWorking = Boolean(
      cid && opts.seenWorkingSet && typeof opts.seenWorkingSet.has === 'function' && opts.seenWorkingSet.has(cid)
    );
    if (
      s.status === 1 &&
      modSec > 0 &&
      ((effectiveViewSec > 0 && modSec > effectiveViewSec + 2) || (wasWorking && modSec > ackSec))
    ) {
      return 'done';
    }
    return 'settled';
  }

  function normalizeFeedFolderKey(rawUri) {
    if (!rawUri || typeof rawUri !== 'string') return '';
    let s = rawUri.trim();
    if (/^file:\/\//i.test(s)) {
      s = s.replace(/^file:\/\/(?:localhost)?/i, '').split(/[?#]/)[0];
      try {
        s = decodeURIComponent(s);
      } catch {}
    }
    return s.replace(/\/+$/, '');
  }

  function buildSidebarActivityFeedModel({
    summaries = {},
    activeCid = '',
    activeUrlProjectId = '',
    draftProjectByCid = {},
    projectsById = new Map(),
    projectsByName = new Map(),
    projectsByPath = new Map(),
    computeProjectFallback = null,
    resolveProvider = null,
    ackMap = null,
    seenWorkingSet = null,
    firstSeenMsMap = null,
    nowMs = Date.now()
  } = {}) {
    const cleanActiveCid = SIDEBAR_FEED_UUID_RE.test(String(activeCid || '').trim())
      ? String(activeCid).trim()
      : '';
    const allItems = [];
    const seenCids = new Set();

    const resolveProjectCard = (pid, s) => {
      const ws =
        (s?.workspaces && s.workspaces[0]) ||
        (s?.trajectoryMetadata?.workspaces && s.trajectoryMetadata.workspaces[0]) ||
        null;
      const repoBase = ws?.repository?.computedName
        ? String(ws.repository.computedName).split('/').filter(Boolean).pop() || ''
        : '';
      let folderBase = '';
      const rawUri =
        ws?.workspaceFolderAbsoluteUri ||
        ws?.gitRootAbsoluteUri ||
        (s?.trajectoryMetadata?.workspaceUris && s.trajectoryMetadata.workspaceUris[0]) ||
        '';
      const normPath = normalizeFeedFolderKey(rawUri);
      if (rawUri) {
        try {
          folderBase = decodeURIComponent(String(rawUri).split('/').filter(Boolean).pop() || '');
        } catch {
          folderBase = String(rawUri).split('/').filter(Boolean).pop() || '';
        }
      }

      if (pid && pid !== 'outside-of-project' && pid !== 'standalone' && projectsById.has(pid)) {
        return projectsById.get(pid);
      }
      if (normPath && projectsByPath && typeof projectsByPath.get === 'function' && projectsByPath.has(normPath)) {
        return projectsByPath.get(normPath);
      }
      const derivedName = repoBase || folderBase;
      if (derivedName) {
        if (projectsByName.has(derivedName)) {
          return projectsByName.get(derivedName);
        }
        if (typeof computeProjectFallback === 'function') {
          return computeProjectFallback(derivedName);
        }
        return { id: derivedName, name: derivedName, mono: derivedName.slice(0, 2).toUpperCase(), cjk: false, tone: 'blue' };
      }
      return null;
    };

    for (const [rawCid, s] of Object.entries(summaries || {})) {
      const cid = String(rawCid || '').trim();
      if (!cid || !SIDEBAR_FEED_UUID_RE.test(cid)) continue;
      if (isSummaryExcludedFromActivityFeed(s)) continue;
      seenCids.add(cid);

      const isWorkingRaw = Boolean(
        s.status === 2 || s.notFullyIdle || s.hasActivity || s.hasRunningSubagents
      );
      if (isWorkingRaw && seenWorkingSet && typeof seenWorkingSet.add === 'function') {
        seenWorkingSet.add(cid);
      }

      const isSelected = Boolean(cleanActiveCid && cid === cleanActiveCid);
      const state = computeSidebarConversationState(s, {
        cid,
        activeCid: cleanActiveCid,
        ackMap,
        seenWorkingSet
      });
      const rawTitle = String(s?.annotations?.title || s?.title || s?.summary || '').trim();
      // 过滤未发过消息即离开的历史空白会话壳，仅保留当前正在查看的新对话或活跃会话
      if (!rawTitle && !isSelected && !isWorkingRaw && state === 'settled') {
        continue;
      }

      const modSec = Number(s?.lastModifiedTime?.seconds || 0);
      const updatedAtMs = extractSidebarSummaryUpdatedMs(s);
      let sortMs = updatedAtMs;
      if (sortMs <= 0) {
        if (firstSeenMsMap && typeof firstSeenMsMap.get === 'function') {
          if (!firstSeenMsMap.has(cid)) firstSeenMsMap.set(cid, nowMs);
          sortMs = firstSeenMsMap.get(cid) || nowMs;
        } else if (isSelected) {
          sortMs = nowMs;
        }
      }

      const rawPid =
        s?.projectId ||
        s?.trajectoryMetadata?.projectId ||
        draftProjectByCid?.[cid] ||
        (isSelected ? activeUrlProjectId : '') ||
        '';
      const cleanPid =
        rawPid && rawPid !== 'outside-of-project' && rawPid !== 'standalone' ? String(rawPid).trim() : '';
      const project = resolveProjectCard(cleanPid, s);

      const ws =
        (s?.workspaces && s.workspaces[0]) ||
        (s?.trajectoryMetadata?.workspaces && s.trajectoryMetadata.workspaces[0]) ||
        null;
      const branch = ws?.branchName ? String(ws.branchName) : '';
      const prRaw = Array.isArray(s?.codeReviewIds)
        ? s.codeReviewIds.find((x) => typeof x === 'string' && /\/pull\/\d+/.test(x))
        : '';
      const prNum = prRaw ? prRaw.match(/\/pull\/(\d+)/)?.[1] || '' : '';
      const provider = typeof resolveProvider === 'function' ? resolveProvider(cid) || '' : '';
      const title = rawTitle || '新对话';

      allItems.push({
        cid,
        title,
        state,
        modSec,
        updatedAtMs,
        sortMs,
        isSelected,
        projectId: cleanPid || (project && projectsById.has(project.id) ? project.id : ''),
        project,
        branch,
        prNum,
        provider
      });
    }

    // 刚点「新建对话」尚未写入 trajectorySummaries 的活跃会话立即置顶展示
    if (cleanActiveCid && !seenCids.has(cleanActiveCid)) {
      const rawPid = draftProjectByCid?.[cleanActiveCid] || activeUrlProjectId || '';
      const cleanPid =
        rawPid && rawPid !== 'outside-of-project' && rawPid !== 'standalone' ? String(rawPid).trim() : '';
      const project = cleanPid && projectsById.has(cleanPid) ? projectsById.get(cleanPid) : null;
      let sortMs = nowMs;
      if (firstSeenMsMap && typeof firstSeenMsMap.get === 'function') {
        if (!firstSeenMsMap.has(cleanActiveCid)) firstSeenMsMap.set(cleanActiveCid, nowMs);
        sortMs = firstSeenMsMap.get(cleanActiveCid) || nowMs;
      }
      allItems.push({
        cid: cleanActiveCid,
        title: '新对话',
        state: 'settled',
        modSec: Math.floor(sortMs / 1000),
        updatedAtMs: sortMs,
        sortMs,
        isSelected: true,
        projectId: cleanPid,
        project,
        branch: '',
        prNum: '',
        provider: typeof resolveProvider === 'function' ? resolveProvider(cleanActiveCid) || '' : ''
      });
    }

    allItems.sort(
      (a, b) =>
        (b.sortMs || 0) - (a.sortMs || 0) ||
        (a.isSelected === b.isSelected ? 0 : a.isSelected ? -1 : 1) ||
        a.cid.localeCompare(b.cid)
    );

    let approvalCount = 0;
    let unreadDoneCount = 0;
    let bgWorkingCount = 0;
    let workingCount = 0;
    const attentionItems = [];

    for (const item of allItems) {
      if (item.state === 'approval' || item.state === 'input') {
        approvalCount++;
        attentionItems.push(item);
      } else if (item.state === 'done') {
        unreadDoneCount++;
        attentionItems.push(item);
      } else if (item.state === 'working') {
        workingCount++;
        if (!item.isSelected) bgWorkingCount++;
        attentionItems.push(item);
      }
    }

    const badgeCount = approvalCount + unreadDoneCount;
    const badgeTone =
      approvalCount > 0
        ? 'approval'
        : unreadDoneCount > 0
          ? 'done'
          : bgWorkingCount > 0
            ? 'working'
            : '';

    return {
      allItems,
      attentionItems,
      approvalCount,
      unreadDoneCount,
      bgWorkingCount,
      workingCount,
      badgeCount,
      badgeTone
    };
  }

  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.theme !== false) {
    (() => {
      const BODY_ATTR = 'data-isdou-t3-sidebar';
      const LAYOUT_ATTR = 'data-isdou-sidebar-layout';
      const SIDEBAR_LAYOUT = boot.sidebarLayout === 'classic' ? 'classic' : 'rail';
      const IS_RAIL_LAYOUT = SIDEBAR_LAYOUT === 'rail';
      const RAIL_ID = 'isdou-t3-icon-rail';
      const RAIL_MORE_POP_ID = 'isdou-t3-rail-more-pop';
      const HEADER_ID = 'isdou-t3-sidebar-header';
      const FEED_PANEL_ID = 'isdou-t3-feed-panel';
      const FEED_MODE_ATTR = 'data-isdou-feed-mode';
      const FEED_MODE_STORAGE_KEY = 'isdou.sidebarFeedModeV1';
      const FEED_ACK_STORAGE_KEY = 'isdou.sidebarFeedAckV1';
      const FEED_PAGE_STEP = 80;
      const FEED_SHORTCUT_LABEL = boot.platform === 'darwin' ? '⌥⇧R' : 'Alt+Shift+R';
      const ACCOUNT_BAR_ID = 'isdou-t3-sidebar-account';
      const ACCOUNT_POPOVER_ID = 'isdou-sidebar-account-popover';
      const FOOTER_ID = 'isdou-t3-sidebar-footer';
      const ICON_STORAGE_KEY = 'isdou.projectIconsV1';
      const PROVIDER_CACHE_STORAGE_KEY = 'isdou.convProviderMapV1';
      const MAX_PROVIDER_CACHE = 600;
      const ICON_SET_MENU_TESTID = 'isdou-project-icon-set-item';
      const ICON_RESET_MENU_TESTID = 'isdou-project-icon-reset-item';
      const ICON_INPUT_ID = 'isdou-project-icon-file-input';
      const TOAST_ID = 'isdou-drop-toast';
      const SAFE_DATA_URL_RE = /^data:image\/(?:png|webp|jpeg|gif);base64,[A-Za-z0-9+/=]+$/;
      const MAX_ICON_FILE_BYTES = 15 * 1024 * 1024;
      const ICON_CANVAS_SIZE = 96;

      const PALETTE = [
        'violet',
        'teal',
        'emerald',
        'blue',
        'amber',
        'rose',
        'indigo',
        'cyan',
        'orange',
        'fuchsia'
      ];

      const CJK_RE = /[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u30FF\uAC00-\uD7AF]/;

      const DOT_PRIORITY = {
        approval: 3,
        input: 3,
        working: 2,
        done: 1,
        settled: 0
      };

      const SVG_ICONS = {
        search:
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"></circle><path d="m21 21-4.3-4.3"></path></svg>',
        bell:
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"></path><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"></path></svg>',
        folder:
          '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"></path></svg>',
        checkRead:
          '<svg width="12.5" height="12.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 7 17l-5-5"></path><path d="m22 10-7.5 7.5L13 16"></path></svg>',
        filter:
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"></path><path d="M7 12h10"></path><path d="M10 18h4"></path></svg>',
        folderPlus:
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 10v6"></path><path d="M9 13h6"></path><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"></path></svg>',
        squarePen:
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"></path></svg>',
        settings:
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"></path><circle cx="12" cy="12" r="3"></circle></svg>',
        clock:
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>',
        blocks:
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="7" height="7" x="14" y="3" rx="1"></rect><path d="M10 21V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H3"></path></svg>',
        chevronDown:
          '<svg class="isdou-t3-folder-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>',
        branch:
          '<svg width="11.5" height="11.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="6" x2="6" y1="3" y2="15"></line><circle cx="18" cy="6" r="3"></circle><circle cx="6" cy="18" r="3"></circle><path d="M18 9a9 9 0 0 1-9 9"></path></svg>',
        approval:
          '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"></path><path d="M9.1 9a3 3 0 0 1 5.82 1c0 2-3 3-3 3"></path><path d="M12 17h.01"></path></svg>',
        input:
          '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"></path><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><path d="M12 17h.01"></path></svg>',
        done:
          '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="m9 12 2 2 4-4"></path></svg>',
        working:
          '<svg class="isdou-t3-spin" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.219-8.56"></path></svg>',
        imageIcon:
          '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="shrink-0 text-secondary-foreground"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"></rect><circle cx="9" cy="9" r="2"></circle><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"></path></svg>',
        rotateCcw:
          '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="shrink-0 text-secondary-foreground"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path></svg>',
        skilldex:
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"></path><path d="M20 3v4"></path><path d="M22 5h-4"></path></svg>',
        update:
          '<svg width="14.5" height="14.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 3v5h5"></path><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"></path><path d="M16 16h5v5"></path></svg>',
        chevronsUpDown:
          '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 15 5 5 5-5"></path><path d="m7 9 5-5 5 5"></path></svg>',
        plusUser:
          '<svg width="13.5" height="13.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><line x1="19" x2="19" y1="8" y2="14"></line><line x1="22" x2="16" y1="11" y2="11"></line></svg>',
        close:
          '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>',
        railHome:
          '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11.3 2.5a1.1 1.1 0 0 1 1.4 0l8.2 7.1a1 1 0 0 1-.65 1.76H19v8.14a1.5 1.5 0 0 1-1.5 1.5h-3.6a.9.9 0 0 1-.9-.9v-4.6a1 1 0 0 0-1-1h-0a1 1 0 0 0-1 1v4.6a.9.9 0 0 1-.9.9H6.5A1.5 1.5 0 0 1 5 19.5v-8.14H3.75a1 1 0 0 1-.65-1.76l8.2-7.1Z"/></svg>',
        railAssets:
          '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="14" height="13" rx="2.5"></rect><circle cx="7.5" cy="8.5" r="1.2"></circle><path d="m17 13-3.2-3.2a1.4 1.4 0 0 0-2 0L6.5 15"></path><path d="M9 20h9.5A2.5 2.5 0 0 0 21 17.5V9"></path></svg>',
        railClock:
          '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15.5 13.8"></polyline></svg>',
        railBooks:
          '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4.5h3v15H5z"></path><path d="M10.5 4.5h3v15h-3z"></path><path d="m15.8 5.2 2.9-.7 2.8 14.3-2.9.7z"></path></svg>',
        railPlugins:
          '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"></circle><path d="M9.5 9.5a2.5 2.5 0 1 1 5 0c0 1.4-1.1 2-1.8 2.6-.5.4-.7.9-.7 1.4"></path><path d="M12 16.8h.01"></path></svg>',
        railMore:
          '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.65"></circle><circle cx="12" cy="12" r="1.65"></circle><circle cx="18.5" cy="12" r="1.65"></circle></svg>',
        railWorktree:
          '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6.5" cy="6.5" r="2.5"></circle><circle cx="17.5" cy="6.5" r="2.5"></circle><circle cx="6.5" cy="17.5" r="2.5"></circle><path d="M6.5 9v6"></path><path d="M17.5 9a5 5 0 0 1-5 5H9"></path></svg>',
        railDownload:
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"></path><path d="m7.5 11.5 4.5 4.5 4.5-4.5"></path><path d="M5 19.5h14"></path></svg>'
      };

      const PROVIDER_SVGS = {
        claude:
          '<svg class="isdou-t3-provider-svg is-claude" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" aria-hidden="true"><path d="M8 2v12M2 8h12M3.76 3.76l8.48 8.48M12.24 3.76l-8.48 8.48M5.7 2.45l4.6 11.1M13.55 5.7l-11.1 4.6"></path></svg>',
        openai:
          '<svg class="isdou-t3-provider-svg is-openai" width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22.28 9.82a5.98 5.98 0 0 0-.52-4.91 6.05 6.05 0 0 0-6.51-2.9A6.07 6.07 0 0 0 4.98 4.18a5.98 5.98 0 0 0-4 2.9 6.05 6.05 0 0 0 .74 7.1 5.98 5.98 0 0 0 .51 4.91 6.05 6.05 0 0 0 6.51 2.9A5.98 5.98 0 0 0 13.26 24a6.06 6.06 0 0 0 5.77-4.21 5.99 5.99 0 0 0 4-2.9 6.06 6.06 0 0 0-.75-7.07ZM13.26 22.43a4.48 4.48 0 0 1-2.88-1.04l.14-.08 4.78-2.76a.8.8 0 0 0 .4-.68v-6.74l2.02 1.17a.07.07 0 0 1 .04.05v5.58a4.5 4.5 0 0 1-4.5 4.5ZM3.6 18.3a4.47 4.47 0 0 1-.54-3.01l.14.09 4.78 2.76a.77.77 0 0 0 .78 0l5.84-3.37v2.33a.08.08 0 0 1-.03.06L9.74 19.95a4.5 4.5 0 0 1-6.14-1.65ZM2.34 7.9a4.49 4.49 0 0 1 2.37-1.97V11.6a.77.77 0 0 0 .39.68l5.81 3.35-2.02 1.17a.08.08 0 0 1-.07 0l-4.83-2.79A4.5 4.5 0 0 1 2.34 7.9Zm16.6 3.85-5.84-3.37 2.02-1.16a.08.08 0 0 1 .07 0l4.83 2.79a4.49 4.49 0 0 1-.68 8.1v-5.68a.79.79 0 0 0-.41-.68Zm2.01-3.02-.14-.09-4.77-2.78a.78.78 0 0 0-.79 0L9.41 9.23V6.9a.07.07 0 0 1 .03-.06l4.83-2.79a4.5 4.5 0 0 1 6.68 4.66ZM8.31 12.86l-2.02-1.16a.08.08 0 0 1-.04-.06V6.07a4.5 4.5 0 0 1 7.38-3.45l-.14.08-4.78 2.76a.8.8 0 0 0-.4.68v6.72Zm1.1-2.37 2.6-1.5 2.6 1.5v3l-2.6 1.5-2.6-1.5v-3Z"></path></svg>',
        gemini:
          '<svg class="isdou-t3-provider-svg is-gemini" width="12.5" height="12.5" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 1.25c.35 3.16 1.59 4.4 4.75 4.75-3.16.35-4.4 1.59-4.75 4.75-.35-3.16-1.59-4.4-4.75-4.75 3.16-.35 4.4-1.59 4.75-4.75Z" transform="translate(0 2)"></path></svg>'
      };

      const STATUS_LABELS = {
        approval: '待确认',
        input: '待输入',
        working: '运行中',
        done: '已完成'
      };

      let disposed = false;
      let storeRef = null;
      let pmsRef = null;
      let routerRef = null;
      let gCRef = null;
      let storeUnsub = null;
      let bodyObs = null;
      let scrollElRef = null;
      let syncRaf = 0;
      let syncTimer = 0;
      let initPollTimer = 0;
      let toastTimer = 0;
      let modelEnumMapCache = null;
      let providerCacheMap = null;
      let providerCacheFlushTimer = 0;
      let iconMapCache = null;
      let ackMapCache = null;
      let feedMode = 'projects';
      try {
        if (localStorage.getItem(FEED_MODE_STORAGE_KEY) === 'recent') {
          feedMode = 'recent';
        }
      } catch {}
      let feedFilter = 'all';
      let feedLimit = FEED_PAGE_STEP;
      const seenWorkingSet = new Set();
      const firstSeenMsMap = new Map();
      let lastFeedModelRef = null;
      let lastProjectMenuTarget = null;
      let pendingIconTarget = null;
      let pendingUpdateNotice = boot.updateNotice || null;
      let updateBusy = false;
      let updateReqSeq = 1;
      const pendingUpdateReqs = new Map();

      window.__ag_on_update_response = (reqId, payload) => {
        const cb = pendingUpdateReqs.get(String(reqId));
        if (!cb) return;
        pendingUpdateReqs.delete(String(reqId));
        cb(payload);
      };

      function callUpdateDaemon(payload, timeoutMs = 45000) {
        return new Promise((resolve) => {
          if (typeof window.__agUpdateRequest !== 'function') {
            resolve({ ok: false, error: '当前守护进程暂不支持内置检查更新，请拉取最新版重新运行 node install.mjs install' });
            return;
          }
          const reqId = `upd_${Date.now()}_${updateReqSeq++}`;
          const timer = setTimeout(() => {
            if (pendingUpdateReqs.has(reqId)) {
              pendingUpdateReqs.delete(reqId);
              resolve({ ok: false, error: '检查更新超时，请检查 GitHub 网络连接' });
            }
          }, timeoutMs);
          pendingUpdateReqs.set(reqId, (res) => {
            clearTimeout(timer);
            resolve(res || { ok: false, error: '无响应' });
          });
          try {
            window.__agUpdateRequest(JSON.stringify(Object.assign({ reqId }, payload)));
          } catch (err) {
            clearTimeout(timer);
            pendingUpdateReqs.delete(reqId);
            resolve({ ok: false, error: err?.message || '发送更新请求失败' });
          }
        });
      }

      function renderUpdateButton(btn) {
        if (!btn) return;
        const isRailBtn = btn.classList.contains('isdou-rail-upd-btn');
        const hasPending = Boolean(pendingUpdateNotice && pendingUpdateNotice.version);
        btn.classList.toggle('is-busy', updateBusy);
        if (hasPending) {
          btn.hidden = false;
          btn.classList.add('has-update');
          const verLabel = `v${pendingUpdateNotice.version}`;
          btn.innerHTML = isRailBtn
            ? SVG_ICONS.railDownload
            : `${SVG_ICONS.update}<span class="isdou-t3-upd-ver">升级 ${escapeHtml(verLabel)}</span>`;
          btn.setAttribute('aria-label', `升级主题至 ${verLabel}`);
          btn.setAttribute(
            'title',
            boot.isDevTree
              ? `发现新版本 ${verLabel}（开发目录，点击前往 Release 页）`
              : `发现新版本 ${verLabel}，点击原地升级并保留配置`
          );
        } else {
          // 已经是最新版时彻底收起侧边栏下载升级圆钮（手动检查更新入口统一在设置 -> isdou 主题）
          btn.classList.remove('has-update');
          btn.hidden = !updateBusy;
        }
      }

      async function handleUpdateAction(mode = 'auto') {
        if (disposed || updateBusy) return;
        const syncAllUpdBtns = () => {
          document.querySelectorAll('[data-isdou-action="theme-update"]').forEach(renderUpdateButton);
        };
        const wantUpgrade = mode === 'upgrade' || (mode === 'auto' && Boolean(pendingUpdateNotice?.version));

        if (wantUpgrade && boot.isDevTree && pendingUpdateNotice?.url) {
          showToast(`当前为源码开发目录，请 git pull 更新（新版 v${pendingUpdateNotice.version}）`, 'info');
          window.open(pendingUpdateNotice.url, '_blank', 'noopener,noreferrer');
          return;
        }

        updateBusy = true;
        syncAllUpdBtns();
        showToast(wantUpgrade ? `正在下载并校验 v${pendingUpdateNotice?.version || ''}…` : '正在检查主题更新…', 'info');

        try {
          const res = await callUpdateDaemon({ action: wantUpgrade ? 'upgrade' : 'check' });
          if (disposed) return;
          if (!res || res.ok === false) {
            if (res?.status === 'development' && res?.release) {
              showToast('当前为源码开发目录，请直接 git pull 更新', 'info');
            } else {
              showToast(res?.error || '检查更新失败，请稍后重试', 'error');
            }
            return;
          }
          if (res.status === 'current') {
            pendingUpdateNotice = null;
            const ver = res.version || res.currentVersion || boot.programVersion || '';
            showToast(ver ? `当前已是最新版 v${ver}` : '当前已是最新版', 'ok');
            return;
          }
          if (res.status === 'no-release') {
            showToast('暂无正式发布版本', 'info');
            return;
          }
          if (res.status === 'applied') {
            pendingUpdateNotice = null;
            showToast(`已热更新外观至 v${res.version}，无需重启`, 'ok');
            return;
          }
          if (res.status === 'requires-install' && res.version) {
            pendingUpdateNotice = { version: res.version, url: res.release || '' };
            showToast(
              res.isDevTree
                ? `发现新版本 v${res.version}（源码目录请 git pull）`
                : `发现新版本 v${res.version}，再点一次「升级 v${res.version}」立即自动升级`,
              'info'
            );
            return;
          }
          if (res.status === 'upgrading') {
            pendingUpdateNotice = null;
            showToast(`校验通过，正在原地升级至 v${res.version}，即将自动热重载…`, 'ok');
          }
        } finally {
          updateBusy = false;
          syncAllUpdBtns();
        }
      }

      window.__isdouThemeUpdater = {
        check: () => handleUpdateAction('check'),
        upgrade: () => handleUpdateAction('upgrade'),
        hasPending: () => Boolean(pendingUpdateNotice && pendingUpdateNotice.version)
      };

      function escapeHtml(str) {
        return String(str ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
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
        }, 2600);
      }

      function isSafeIconDataUrl(url) {
        return typeof url === 'string' && SAFE_DATA_URL_RE.test(url);
      }

      function normalizeIconRecord(raw) {
        if (!raw) return null;
        if (typeof raw === 'string') {
          return isSafeIconDataUrl(raw) ? { dataUrl: raw, opaque: false, updatedAt: 1 } : null;
        }
        if (typeof raw === 'object' && isSafeIconDataUrl(raw.dataUrl)) {
          return {
            dataUrl: raw.dataUrl,
            opaque: Boolean(raw.opaque),
            updatedAt: Number(raw.updatedAt) || 1
          };
        }
        return null;
      }

      function readCustomIconMap(forceReload = false) {
        if (iconMapCache && !forceReload) return iconMapCache;
        const clean = {};
        try {
          const raw = localStorage.getItem(ICON_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
              for (const [k, v] of Object.entries(parsed)) {
                const rec = normalizeIconRecord(v);
                if (k && rec) clean[k] = rec;
              }
            }
          }
        } catch {}
        iconMapCache = clean;
        return clean;
      }

      function writeCustomIconMap(map) {
        try {
          localStorage.setItem(ICON_STORAGE_KEY, JSON.stringify(map));
          iconMapCache = map;
          return true;
        } catch (err) {
          console.error('[isdou-project-icons] Failed to persist icon map:', err);
          return false;
        }
      }

      function getCustomIconForProject(projectId, projectName = '') {
        const map = readCustomIconMap();
        if (projectId && map[projectId]) return map[projectId];
        if (projectName && map[projectName]) return map[projectName];
        return null;
      }

      function setCustomIconRecord(projectId, rec, projectName = '') {
        if (!projectId || !rec || !isSafeIconDataUrl(rec.dataUrl)) return false;
        const map = Object.assign({}, readCustomIconMap(true));
        map[projectId] = {
          dataUrl: rec.dataUrl,
          opaque: Boolean(rec.opaque),
          updatedAt: Date.now()
        };
        if (!writeCustomIconMap(map)) {
          showToast('图标保存失败：本地存储空间不足', 'error');
          return false;
        }
        syncAll();
        showToast(`已更新项目图标 · ${projectName || projectId}`, 'ok');
        return true;
      }

      function clearCustomIcon(projectId, projectName = '') {
        if (!projectId) return false;
        const map = Object.assign({}, readCustomIconMap(true));
        if (!Object.prototype.hasOwnProperty.call(map, projectId)) return false;
        delete map[projectId];
        writeCustomIconMap(map);
        syncAll();
        showToast(`已恢复默认图标 · ${projectName || projectId}`, 'info');
        return true;
      }

      function loadImageFromDataUrl(dataUrl) {
        return new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error('无法解码图片文件'));
          img.src = dataUrl;
        });
      }

      function readFileAsDataUrl(file) {
        return new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('读取图片文件失败'));
          reader.readAsDataURL(file);
        });
      }

      async function normalizeIconFile(file) {
        if (!file) throw new Error('未选择图片文件');
        if (file.size > MAX_ICON_FILE_BYTES) {
          throw new Error('图片文件过大（上限 15MB）');
        }
        const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '');
        let source = null;
        let bitmap = null;

        try {
          if (!isSvg && typeof createImageBitmap === 'function') {
            try {
              bitmap = await createImageBitmap(file);
              source = bitmap;
            } catch {}
          }
          if (!source) {
            const rawUrl = await readFileAsDataUrl(file);
            source = await loadImageFromDataUrl(rawUrl);
          }

          const srcW = Number(source.naturalWidth || source.width || 0);
          const srcH = Number(source.naturalHeight || source.height || 0);
          if (!srcW || !srcH) {
            throw new Error('不支持该图片格式，请选择 PNG / JPG / WebP / SVG 图标');
          }

          const size = ICON_CANVAS_SIZE;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('无法初始化画布');
          ctx.clearRect(0, 0, size, size);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';

          const ratio = srcW / srcH;
          if (ratio >= 0.85 && ratio <= 1.18) {
            // 接近正方形（如 App Icon）居中 cover 填满，避免边缘留白
            const side = Math.min(srcW, srcH);
            const sx = (srcW - side) / 2;
            const sy = (srcH - side) / 2;
            ctx.drawImage(source, sx, sy, side, side, 0, 0, size, size);
          } else {
            // 非正方形 Logo 等比 contain 居中，保留透明背景不裁切图形
            const scale = Math.min(size / srcW, size / srcH);
            const dw = srcW * scale;
            const dh = srcH * scale;
            const dx = (size - dw) / 2;
            const dy = (size - dh) / 2;
            ctx.drawImage(source, 0, 0, srcW, srcH, dx, dy, dw, dh);
          }

          // 检测四角不透明度：满幅不透明 App Icon 启用微弱描边，透明底图标保持通透无边框
          let opaque = false;
          try {
            const inset = 4;
            const pts = [
              [inset, inset],
              [size - 1 - inset, inset],
              [inset, size - 1 - inset],
              [size - 1 - inset, size - 1 - inset]
            ];
            opaque = pts.every(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3] >= 230);
          } catch {}

          let dataUrl = '';
          try {
            const webp = canvas.toDataURL('image/webp', 0.9);
            if (webp.startsWith('data:image/webp;base64,')) {
              dataUrl = webp;
            }
          } catch {}
          if (!dataUrl) {
            dataUrl = canvas.toDataURL('image/png');
          }
          if (!isSafeIconDataUrl(dataUrl)) {
            throw new Error('图片编码失败');
          }
          return { dataUrl, opaque };
        } finally {
          if (bitmap && typeof bitmap.close === 'function') {
            try {
              bitmap.close();
            } catch {}
          }
        }
      }

      async function setIconFromFile(projectId, file, projectName = '') {
        if (!projectId || !file) return false;
        try {
          const normalized = await normalizeIconFile(file);
          return setCustomIconRecord(projectId, normalized, projectName);
        } catch (err) {
          showToast(err?.message || '上传图标失败，请选择 PNG / JPG / WebP / SVG 图片', 'error');
          return false;
        }
      }

      function ensureIconFileInput() {
        let input = document.getElementById(ICON_INPUT_ID);
        if (!input && document.body) {
          input = document.createElement('input');
          input.id = ICON_INPUT_ID;
          input.type = 'file';
          input.accept = 'image/png,image/jpeg,image/webp,image/svg+xml,image/gif,image/x-icon,image/vnd.microsoft.icon,image/avif';
          input.style.display = 'none';
          input.setAttribute('data-ag-i18n-exclude', 'true');
          input.addEventListener('change', async () => {
            const file = input.files && input.files[0];
            const target = pendingIconTarget;
            pendingIconTarget = null;
            input.value = '';
            if (!file || !target || !target.id) return;
            await setIconFromFile(target.id, file, target.name);
          });
          document.body.appendChild(input);
        }
        return input;
      }

      function pickIconForProject(projectId, projectName = '') {
        if (!projectId) return false;
        const input = ensureIconFileInput();
        if (!input) return false;
        pendingIconTarget = { id: projectId, name: projectName || projectId };
        input.value = '';
        input.click();
        return true;
      }

      /** 仅在存在 macOS 顶部交通灯拖拽占位条时返回该节点，Windows 无此占位条则返回 null */
      function findTopDragSpacer(sidebarEl) {
        const first = sidebarEl?.firstElementChild;
        if (
          !first ||
          first.id === HEADER_ID ||
          first.id === FEED_PANEL_ID ||
          first.id === 'isdou-assetlib-sidebar-row' ||
          first.id === 'isdou-projectboard-sidebar-row' ||
          first.id === FOOTER_ID
        ) {
          return null;
        }
        if (
          first.classList?.contains('overflow-y-auto') ||
          first.classList?.contains('h-px') ||
          first.querySelector?.(SIDEBAR_LANDMARK_SELECTOR)
        ) {
          return null;
        }
        const rect = first.getBoundingClientRect?.();
        if (!rect || rect.height < 16 || rect.height > 72) return null;
        return first;
      }

      function getFiber(el) {
        if (!el) return null;
        const key = Object.keys(el).find(
          (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
        );
        return key ? el[key] : null;
      }

      function resolveAppHandles() {
        if (storeRef && pmsRef && routerRef && gCRef) {
          return { store: storeRef, pms: pmsRef, router: routerRef, gC: gCRef };
        }
        const anchors = [
          document.querySelector('[data-testid="project-header"]'),
          document.querySelector('[data-testid="sidebar-add-project-button"]'),
          document.querySelector('[data-testid="conversation-row-sidebar"]'),
          findConversationSidebar(),
          document.querySelector('[data-testid="conversation-view"]'),
          document.getElementById('root')?.firstElementChild
        ];
        for (const anchor of anchors) {
          let cur = getFiber(anchor);
          let guard = 0;
          while (cur && guard++ < 220) {
            let dep = cur.dependencies?.firstContext;
            while (dep) {
              const mv = dep.memoizedValue;
              if (mv && typeof mv === 'object') {
                if (!storeRef && mv.store && typeof mv.store.getState === 'function') {
                  storeRef = mv.store;
                }
                if (!pmsRef && mv.core?.projectManagementService) {
                  pmsRef = mv.core.projectManagementService;
                }
                if (!routerRef && typeof mv.navigate === 'function' && typeof mv.buildLocation === 'function') {
                  routerRef = mv;
                }
                if (!gCRef && typeof mv.updateConversationAnnotations === 'function') {
                  gCRef = mv;
                }
              }
              dep = dep.next;
            }
            if (storeRef && pmsRef && routerRef && gCRef) break;
            cur = cur.return;
          }
          if (storeRef && pmsRef && routerRef && gCRef) break;
        }
        return { store: storeRef, pms: pmsRef, router: routerRef, gC: gCRef };
      }

      function hashTone(seed) {
        const s = String(seed || 'project');
        let h = 2166136261;
        for (let i = 0; i < s.length; i++) {
          h ^= s.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        return PALETTE[(h >>> 0) % PALETTE.length];
      }

      function computeMonogram(name, cjkLength = 1) {
        const parts = String(name || '').match(/[\p{L}\p{N}]+/gu) || [];
        if (!parts.length) return { text: 'PR', cjk: false };
        const chars = Array.from(parts[0]);
        const firstChar = chars[0];
        if (CJK_RE.test(firstChar)) {
          return { text: chars.slice(0, cjkLength).join(''), cjk: true };
        }
        const nextInitial = Array.from(parts[1] || '')[0];
        if (nextInitial && !CJK_RE.test(nextInitial)) {
          return { text: (firstChar + nextInitial).toUpperCase(), cjk: false };
        }
        const camel = parts[0].split(/(?<=[a-z0-9])(?=[A-Z])/);
        if (camel.length >= 2) {
          return {
            text: ((Array.from(camel[0])[0] || '') + (Array.from(camel[1])[0] || '')).toUpperCase(),
            cjk: false
          };
        }
        return {
          text: chars.slice(0, 2).join('').toUpperCase() || 'PR',
          cjk: false
        };
      }

      function formatRelTime(secondsVal) {
        const sec = Number(secondsVal);
        if (!Number.isFinite(sec) || sec <= 0) return '';
        const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - sec);
        if (diffSec < 60) return '刚刚';
        const mins = Math.floor(diffSec / 60);
        if (mins < 60) return `${mins}m`;
        const hrs = Math.floor(mins / 60);
        if (hrs < 24) return `${hrs}h`;
        const days = Math.floor(hrs / 24);
        if (days < 30) return `${days}d`;
        const months = Math.floor(days / 30);
        return `${months}mo`;
      }

      function inferProviderFromLabel(label) {
        const s = String(label || '').toLowerCase();
        if (!s) return '';
        if (s.includes('claude') || s.includes('sonnet') || s.includes('opus') || s.includes('haiku')) return 'claude';
        if (s.includes('gpt') || s.includes('openai') || /\bo[134](?:\b|-)/.test(s)) return 'openai';
        if (s.includes('gemini') || s.includes('orchestrator')) return 'gemini';
        return '';
      }

      function readProviderCacheMap(forceReload = false) {
        if (providerCacheMap && !forceReload) return providerCacheMap;
        const map = new Map();
        try {
          const raw = localStorage.getItem(PROVIDER_CACHE_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
              for (const [cid, prov] of Object.entries(parsed)) {
                if (cid && (prov === 'claude' || prov === 'openai' || prov === 'gemini')) {
                  map.set(cid, prov);
                }
              }
            }
          }
        } catch {}
        providerCacheMap = map;
        return map;
      }

      function flushProviderCacheNow() {
        if (providerCacheFlushTimer) {
          clearTimeout(providerCacheFlushTimer);
          providerCacheFlushTimer = 0;
        }
        if (!providerCacheMap) return;
        try {
          while (providerCacheMap.size > MAX_PROVIDER_CACHE) {
            const oldestKey = providerCacheMap.keys().next().value;
            if (oldestKey === undefined) break;
            providerCacheMap.delete(oldestKey);
          }
          const obj = {};
          for (const [k, v] of providerCacheMap.entries()) obj[k] = v;
          localStorage.setItem(PROVIDER_CACHE_STORAGE_KEY, JSON.stringify(obj));
        } catch {}
      }

      function rememberConvProvider(cascadeId, provider, triggerSync = false) {
        const cid = typeof cascadeId === 'string' ? cascadeId.trim() : '';
        if (!cid) return;
        const prov =
          provider === 'claude' || provider === 'openai' || provider === 'gemini'
            ? provider
            : inferProviderFromLabel(provider);
        if (!prov) return;
        const map = readProviderCacheMap();
        const prev = map.get(cid);
        if (prev === prov) return;
        if (map.has(cid)) map.delete(cid);
        map.set(cid, prov);
        if (!providerCacheFlushTimer) {
          providerCacheFlushTimer = setTimeout(flushProviderCacheNow, 400);
        }
        if (triggerSync) scheduleSync();
      }

      function getModelProviderMap(st) {
        const configs = st?.userStatus?.cascadeModelConfigData?.clientModelConfigs;
        if (Array.isArray(configs) && configs.length > 0) {
          const map = new Map();
          for (const item of configs) {
            const code = item?.modelOrAlias?.choice?.value;
            const prov = inferProviderFromLabel(item?.label);
            if (code == null || !prov) continue;
            map.set(code, prov);
          }
          if (map.size > 0) modelEnumMapCache = map;
        }
        return modelEnumMapCache;
      }

      function resolveProviderForConv(st, modelEnumMap, cascadeId) {
        if (!cascadeId) return '';
        const sel = st?.modelSelection?.byConversation?.[cascadeId];
        const code = sel?.model ?? sel?.value;
        if (code != null) {
          let prov = '';
          if (modelEnumMap && modelEnumMap.has(code)) {
            prov = modelEnumMap.get(code);
          } else if (code === 1400 || code === 1401 || code === 1402 || code === 1403 || code === 1404 || code === 1405) {
            prov = 'claude';
          } else if (code === 342) {
            prov = 'openai';
          } else {
            prov = 'gemini';
          }
          if (prov) rememberConvProvider(cascadeId, prov, false);
          return prov;
        }
        const syncedKey = st?.modelSelection?.trajectorySync?.[cascadeId]?.syncedKey;
        if (typeof syncedKey === 'string' && syncedKey) {
          const syncedProv = inferProviderFromLabel(syncedKey);
          if (syncedProv) {
            rememberConvProvider(cascadeId, syncedProv, false);
            return syncedProv;
          }
        }
        return readProviderCacheMap().get(cascadeId) || '';
      }

      function computeSummaryState(s) {
        if (!s || typeof s !== 'object') return 'settled';
        if (Array.isArray(s.waitingSteps) && s.waitingSteps.length > 0) return 'approval';
        if (Number(s.openCardCount) > 0) return 'input';
        if (s.status === 2 || s.notFullyIdle || s.hasActivity || s.hasRunningSubagents) return 'working';
        const modSec = Number(s.lastModifiedTime?.seconds || 0);
        const viewSec = Number(s.annotations?.lastUserViewTime?.seconds || 0);
        if (s.status === 1 && modSec > 0 && viewSec > 0 && modSec > viewSec + 2) {
          return 'done';
        }
        return 'settled';
      }

      function readFeedAckMap(forceReload = false) {
        if (ackMapCache && !forceReload) return ackMapCache;
        const clean = {};
        try {
          const raw = localStorage.getItem(FEED_ACK_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
              for (const [k, v] of Object.entries(parsed)) {
                const sec = Number(v);
                if (SIDEBAR_FEED_UUID_RE.test(k) && Number.isFinite(sec) && sec > 0) {
                  clean[k] = Math.floor(sec);
                }
              }
            }
          }
        } catch {}
        ackMapCache = clean;
        return clean;
      }

      function writeFeedAckMap(map) {
        const entries = Object.entries(map || {})
          .filter(([k, v]) => SIDEBAR_FEED_UUID_RE.test(k) && Number.isFinite(Number(v)) && Number(v) > 0)
          .sort((a, b) => Number(b[1]) - Number(a[1]))
          .slice(0, 320);
        const pruned = Object.fromEntries(entries);
        ackMapCache = pruned;
        try {
          localStorage.setItem(FEED_ACK_STORAGE_KEY, JSON.stringify(pruned));
        } catch {}
        return pruned;
      }

      function getActiveSidebarCascadeId() {
        const pathStr = String(typeof location !== 'undefined' ? location.pathname || '' : '');
        if (!pathStr.startsWith('/forked/')) {
          const m = pathStr.match(/\/c\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
          if (m && m[1]) return m[1];
        }
        const views = document.querySelectorAll('[data-testid="conversation-view"][data-cascade-id]');
        for (const v of views) {
          if (
            v.closest?.(
              '[data-testid="side-question-panel"], [data-testid="side-question-tab-content"], [class*="side-question"]'
            )
          ) {
            continue;
          }
          const cid = String(v.getAttribute('data-cascade-id') || '').trim();
          if (SIDEBAR_FEED_UUID_RE.test(cid)) return cid;
        }
        return '';
      }

      function getActiveUrlProjectId() {
        try {
          if (typeof location === 'undefined' || !location.search) return '';
          return new URLSearchParams(location.search).get('project') || '';
        } catch {
          return '';
        }
      }

      function markConversationSeen(cascadeId, explicitSec = 0) {
        const cid = String(cascadeId || '').trim();
        if (!SIDEBAR_FEED_UUID_RE.test(cid)) return false;
        const { store, gC } = resolveAppHandles();
        const s = store?.getState?.()?.trajectorySummaries?.summaries?.[cid];
        const modSec = Number(s?.lastModifiedTime?.seconds || 0);
        const nowSec = Math.floor(Date.now() / 1000);
        const nextSec = Math.max(modSec, Number(explicitSec) || 0, nowSec);
        const curMap = readFeedAckMap();
        if ((curMap[cid] || 0) >= nextSec) return false;
        const nextMap = Object.assign({}, curMap, { [cid]: nextSec });
        writeFeedAckMap(nextMap);
        if (gC && typeof gC.updateConversationAnnotations === 'function') {
          try {
            void Promise.resolve(
              gC.updateConversationAnnotations(cid, { lastUserViewTime: { seconds: nextSec, nanos: 0 } }, true)
            ).catch(() => {});
          } catch {}
        }
        return true;
      }

      function markAllFeedRead() {
        const model = lastFeedModelRef;
        const nowSec = Math.floor(Date.now() / 1000);
        const nextMap = Object.assign({}, readFeedAckMap());
        let touched = 0;
        const { gC } = resolveAppHandles();
        const targets = model?.allItems || [];
        for (const item of targets) {
          if (item.state !== 'done') continue;
          const targetSec = Math.max(Number(item.modSec) || 0, nowSec);
          if ((nextMap[item.cid] || 0) < targetSec) {
            nextMap[item.cid] = targetSec;
            touched++;
          }
          if (gC && typeof gC.updateConversationAnnotations === 'function') {
            try {
              void Promise.resolve(
                gC.updateConversationAnnotations(
                  item.cid,
                  { lastUserViewTime: { seconds: targetSec, nanos: 0 } },
                  true
                )
              ).catch(() => {});
            } catch {}
          }
        }
        if (touched > 0) {
          writeFeedAckMap(nextMap);
          syncAll();
          showToast(`已将 ${touched} 条完成提醒标为已读`, 'ok');
        }
        return touched;
      }

      function navigateToFeedConversation(cascadeId, projectId = '') {
        const cid = String(cascadeId || '').trim();
        if (!SIDEBAR_FEED_UUID_RE.test(cid)) return false;
        markConversationSeen(cid);

        const nativeLink = document.querySelector(
          `[data-testid="conversation-row-sidebar"][data-cascade-id="${CSS.escape(cid)}"] a[href^="/c/"]`
        );
        if (nativeLink) {
          nativeLink.click();
          scheduleSync();
          return true;
        }

        const { store, router } = resolveAppHandles();
        const cleanPid =
          projectId && projectId !== 'outside-of-project' && projectId !== 'standalone'
            ? String(projectId).trim()
            : '';

        try {
          if (store?.dispatch) {
            store.dispatch({
              type: 'multiConvoLayout/setLayoutFromUrl',
              payload: { ids: [cid], focusedId: cid, savedLayout: null }
            });
            store.dispatch({
              type: 'conversation/setCascadeId',
              payload: { cascadeId: cid }
            });
          }
          if (router && typeof router.navigate === 'function') {
            router.navigate({
              to: '/c/$cascadeId',
              params: { cascadeId: cid },
              search: (prev) => {
                const next = Object.assign({}, prev || {});
                delete next.q;
                if (cleanPid) next.project = cleanPid;
                else delete next.project;
                return next;
              }
            });
            scheduleSync();
            return true;
          }
        } catch {}

        try {
          const targetUrl = cleanPid
            ? `/c/${cid}?project=${encodeURIComponent(cleanPid)}`
            : `/c/${cid}`;
          window.history.pushState({}, '', targetUrl);
          window.dispatchEvent(new PopStateEvent('popstate'));
          scheduleSync();
          return true;
        } catch {}
        return false;
      }

      function setFeedMode(nextMode, { persist = true } = {}) {
        const resolved = nextMode === 'recent' ? 'recent' : 'projects';
        const changed = feedMode !== resolved;
        feedMode = resolved;
        if (resolved === 'recent') {
          feedLimit = FEED_PAGE_STEP;
        }
        if (persist) {
          try {
            localStorage.setItem(FEED_MODE_STORAGE_KEY, resolved);
          } catch {}
        }
        syncAll();
        if (changed && resolved === 'recent') {
          const listEl = document.querySelector(`#${FEED_PANEL_ID} .isdou-t3-feed-list`);
          if (listEl) listEl.scrollTop = 0;
        }
        return feedMode;
      }

      function toggleFeedMode() {
        return setFeedMode(feedMode === 'recent' ? 'projects' : 'recent');
      }

      function setFeedFilter(nextFilter) {
        const resolved = nextFilter === 'attention' ? 'attention' : 'all';
        if (feedFilter === resolved) return feedFilter;
        feedFilter = resolved;
        feedLimit = FEED_PAGE_STEP;
        syncAll();
        const listEl = document.querySelector(`#${FEED_PANEL_ID} .isdou-t3-feed-list`);
        if (listEl) listEl.scrollTop = 0;
        return feedFilter;
      }

      function pickHigherPriorityState(prev, next) {
        const prevScore = DOT_PRIORITY[prev] || 0;
        const nextScore = DOT_PRIORITY[next] || 0;
        return nextScore > prevScore ? next : prev;
      }

      function buildMetadataSnapshot() {
        const { store, pms } = resolveAppHandles();
        const st = store?.getState?.() || {};
        const projectsById = new Map();
        const projectsByName = new Map();
        const projectsByPath = new Map();
        const firstProjectByGlyph = new Map();

        const registerProjectEntry = (p) => {
          if (!p || !p.id || projectsById.has(p.id)) return;
          const mono = computeMonogram(p.name || p.id);
          const info = {
            id: p.id,
            name: p.name || p.id,
            mono: mono.text,
            cjk: mono.cjk,
            tone: hashTone(p.id || p.name)
          };
          if (info.cjk) {
            const first = firstProjectByGlyph.get(mono.text);
            if (first) {
              first.mono = computeMonogram(first.name, 2).text;
              info.mono = computeMonogram(info.name, 2).text;
            } else {
              firstProjectByGlyph.set(mono.text, info);
            }
          }
          projectsById.set(p.id, info);
          if (p.name && !projectsByName.has(p.name)) projectsByName.set(p.name, info);
          if (Array.isArray(p.folderUris)) {
            for (const u of p.folderUris) {
              const k = normalizeFeedFolderKey(u);
              if (k && !projectsByPath.has(k)) projectsByPath.set(k, info);
            }
          }
        };

        const rppMap = pms?.richProjectsProvider?.getState?.();
        if (rppMap instanceof Map) {
          for (const item of rppMap.values()) {
            registerProjectEntry(item?.project);
          }
        }
        const reduxProjects = st?.sidebarProjects?.projects;
        if (reduxProjects) {
          const projList = Array.isArray(reduxProjects) ? reduxProjects : Object.values(reduxProjects);
          for (const p of projList) {
            registerProjectEntry(p);
          }
        }

        const countsByProject = new Map();
        const dotsByProject = new Map();
        const sums = st?.trajectorySummaries?.summaries || {};
        const activeCid = getActiveSidebarCascadeId();
        const ackMap = readFeedAckMap();

        if (
          activeCid &&
          sums[activeCid] &&
          (typeof document === 'undefined' || document.visibilityState !== 'hidden')
        ) {
          const activeSum = sums[activeCid];
          const activeModSec = Number(activeSum?.lastModifiedTime?.seconds || 0);
          const activeBusy = Boolean(
            activeSum?.status === 2 ||
              activeSum?.notFullyIdle ||
              activeSum?.hasActivity ||
              activeSum?.hasRunningSubagents
          );
          if (!activeBusy && activeSum?.status === 1 && activeModSec > (ackMap[activeCid] || 0)) {
            ackMap[activeCid] = activeModSec;
            writeFeedAckMap(ackMap);
          }
        }

        for (const [cid, s] of Object.entries(sums)) {
          if (!s) continue;
          if (s.status === 2 || s.notFullyIdle || s.hasActivity || s.hasRunningSubagents) {
            seenWorkingSet.add(cid);
          }
          const pid = s.projectId || s.trajectoryMetadata?.projectId || '';
          if (!pid || pid === 'outside-of-project' || pid === 'standalone') continue;
          countsByProject.set(pid, (countsByProject.get(pid) || 0) + 1);
          const state = computeSidebarConversationState(s, {
            cid,
            activeCid,
            ackMap,
            seenWorkingSet
          });
          if (state !== 'settled') {
            const prev = dotsByProject.get(pid) || 'settled';
            dotsByProject.set(pid, pickHigherPriorityState(prev, state));
          }
        }

        const modelEnumMap = getModelProviderMap(st);
        const feedModel = buildSidebarActivityFeedModel({
          summaries: sums,
          activeCid,
          activeUrlProjectId: getActiveUrlProjectId(),
          draftProjectByCid: st?.newConvoWorkspace?.projectIdsByCascadeId || {},
          projectsById,
          projectsByName,
          projectsByPath,
          computeProjectFallback: (derivedName) => {
            const mono = computeMonogram(derivedName);
            return {
              id: derivedName,
              name: derivedName,
              mono: mono.text,
              cjk: mono.cjk,
              tone: hashTone(derivedName)
            };
          },
          resolveProvider: (cid) => resolveProviderForConv(st, modelEnumMap, cid),
          ackMap,
          seenWorkingSet,
          firstSeenMsMap
        });
        lastFeedModelRef = feedModel;

        return {
          st,
          sums,
          activeCid,
          ackMap,
          feedModel,
          projectsById,
          projectsByName,
          countsByProject,
          dotsByProject,
          modelEnumMap
        };
      }

      let activeMenuAnchorRestore = null;

      function bindMenuAnchorOverride(targetBtn, anchorEl) {
        if (!targetBtn || !anchorEl) return;
        if (activeMenuAnchorRestore) activeMenuAnchorRestore();

        let restored = false;
        let sawExpanded = targetBtn.getAttribute('aria-expanded') === 'true';
        let restoreTimer = 0;
        let obs = null;

        const restore = () => {
          if (restored) return;
          restored = true;
          if (restoreTimer) clearTimeout(restoreTimer);
          if (obs) obs.disconnect();
          try {
            delete targetBtn.getBoundingClientRect;
          } catch {}
          if (activeMenuAnchorRestore === restore) activeMenuAnchorRestore = null;
        };
        activeMenuAnchorRestore = restore;

        try {
          Object.defineProperty(targetBtn, 'getBoundingClientRect', {
            configurable: true,
            value: () =>
              anchorEl.isConnected
                ? anchorEl.getBoundingClientRect()
                : HTMLElement.prototype.getBoundingClientRect.call(targetBtn)
          });
        } catch {}

        obs = new MutationObserver(() => {
          const expanded = targetBtn.getAttribute('aria-expanded') === 'true';
          if (expanded) {
            sawExpanded = true;
            if (restoreTimer) {
              clearTimeout(restoreTimer);
              restoreTimer = 0;
            }
          } else if (sawExpanded || !targetBtn.isConnected) {
            if (!restoreTimer) restoreTimer = setTimeout(restore, 220);
          }
        });
        obs.observe(targetBtn, { attributes: true, attributeFilter: ['aria-expanded', 'data-state'] });
        restoreTimer = setTimeout(() => {
          if (!sawExpanded && targetBtn.getAttribute('aria-expanded') !== 'true') restore();
        }, 600);
      }

      function findVirtualSectionButton(selector) {
        if (Array.isArray(selector)) {
          for (const sel of selector) {
            const found = document.querySelector(sel);
            if (found) return found;
          }
          return null;
        }
        return document.querySelector(selector);
      }

      function clickWithAnchor(selector, anchorEl) {
        const btn = findVirtualSectionButton(selector);
        if (!btn) return false;
        if (anchorEl) bindMenuAnchorOverride(btn, anchorEl);
        btn.click();
        return true;
      }

      function triggerVirtualSectionButton(selector, anchorEl = null) {
        if (clickWithAnchor(selector, anchorEl)) return;
        const scroller = document.querySelector('[data-testid="conversation-list-sidebar"]');
        if (scroller) {
          scroller.scrollTop = 0;
          setTimeout(() => {
            clickWithAnchor(selector, anchorEl);
          }, 70);
        }
      }

      function ensureSidebarHeader(sidebarEl) {
        if (!sidebarEl) return;
        let hdr = document.getElementById(HEADER_ID);
        if (!hdr) {
          hdr = document.createElement('div');
          hdr.id = HEADER_ID;
          hdr.setAttribute('data-ag-i18n-exclude', 'true');
          if (IS_RAIL_LAYOUT) {
            hdr.className = 'is-rail-drawer-hdr';
            hdr.innerHTML =
              '<div class="isdou-t3-drawer-top">' +
              '<span class="isdou-t3-brand-title">Antigravity</span>' +
              '<div class="isdou-t3-hdr-actions">' +
              '<button type="button" class="isdou-t3-icon-btn isdou-t3-feed-toggle-btn" data-isdou-action="activity-feed" aria-label="按时间排序全局对话" title="按时间排序全局对话 (' +
              FEED_SHORTCUT_LABEL +
              ')">' +
              SVG_ICONS.bell +
              '<span class="isdou-t3-feed-badge" hidden></span>' +
              '</button>' +
              '<button type="button" class="isdou-t3-icon-btn isdou-t3-search-btn" aria-label="搜索会话" title="搜索会话">' +
              SVG_ICONS.search +
              '</button>' +
              '<button type="button" class="isdou-t3-icon-btn isdou-t3-subtle-act" data-isdou-action="add-project" aria-label="新建项目" title="新建项目">' +
              SVG_ICONS.folderPlus +
              '</button>' +
              '<button type="button" class="isdou-t3-icon-btn isdou-t3-subtle-act" data-isdou-action="filter" aria-label="显示选项" title="显示选项">' +
              SVG_ICONS.filter +
              '</button>' +
              '</div>' +
              '</div>' +
              '<button type="button" class="isdou-t3-drawer-newchat" data-isdou-action="new-chat" aria-label="新对话" title="新对话">' +
              SVG_ICONS.squarePen +
              '<span>新对话</span>' +
              '</button>';
          } else {
            hdr.innerHTML =
              '<button type="button" class="isdou-t3-search-btn" aria-label="搜索会话" title="搜索会话">' +
              SVG_ICONS.search +
              '<span class="isdou-t3-search-label">搜索</span>' +
              '</button>' +
              '<div class="isdou-t3-hdr-actions">' +
              '<button type="button" class="isdou-t3-icon-btn isdou-t3-feed-toggle-btn" data-isdou-action="activity-feed" aria-label="按时间排序全局对话" title="按时间排序全局对话 (' +
              FEED_SHORTCUT_LABEL +
              ')">' +
              SVG_ICONS.bell +
              '<span class="isdou-t3-feed-badge" hidden></span>' +
              '</button>' +
              '<button type="button" class="isdou-t3-icon-btn" data-isdou-action="filter" aria-label="显示选项" title="显示选项">' +
              SVG_ICONS.filter +
              '</button>' +
              '<button type="button" class="isdou-t3-icon-btn" data-isdou-action="add-project" aria-label="新建项目" title="新建项目">' +
              SVG_ICONS.folderPlus +
              '</button>' +
              '<button type="button" class="isdou-t3-icon-btn isdou-t3-compose-btn" data-isdou-action="new-chat" aria-label="新建对话" title="新建对话">' +
              SVG_ICONS.squarePen +
              '</button>' +
              '</div>';
          }

          hdr.querySelector('.isdou-t3-search-btn')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const sb = findConversationSidebar();
            (sb?.querySelector('[data-testid="sidebar-search-button"]') ||
              document.querySelector('[data-testid="sidebar-search-button"]'))?.click();
          });

          hdr.querySelector('[data-isdou-action="activity-feed"]')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleFeedMode();
          });

          hdr.querySelector('[data-isdou-action="filter"]')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            triggerVirtualSectionButton(
              [
                '[data-testid="customize-sidebar-button"]',
                '[data-testid="section-header"][data-section-id="main-section-header"] button[aria-haspopup="menu"]'
              ],
              e.currentTarget
            );
          });

          hdr.querySelector('[data-isdou-action="add-project"]')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            triggerVirtualSectionButton('[data-testid="sidebar-add-project-button"]', e.currentTarget);
          });

          hdr.querySelector('[data-isdou-action="new-chat"]')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const sb = findConversationSidebar();
            (sb?.querySelector('[data-testid="new-conversation-button"]') ||
              document.querySelector('[data-testid="new-conversation-button"]'))?.click();
          });
        }

        const dragSpacer = findTopDragSpacer(sidebarEl);
        const scrollArea = findSidebarScrollArea(sidebarEl);
        if (dragSpacer) {
          if (hdr.parentElement !== sidebarEl || hdr.previousElementSibling !== dragSpacer) {
            dragSpacer.insertAdjacentElement('afterend', hdr);
          }
        } else if (scrollArea && scrollArea.parentElement === sidebarEl) {
          if (hdr.parentElement !== sidebarEl || hdr.nextElementSibling !== scrollArea) {
            sidebarEl.insertBefore(hdr, scrollArea);
          }
        } else if (hdr.parentElement !== sidebarEl || sidebarEl.firstElementChild !== hdr) {
          sidebarEl.prepend(hdr);
        }
      }

      const registeredSidebarTools = new Map();

      function syncSidebarToolButtons(footerEl) {
        const footer = footerEl || document.getElementById(FOOTER_ID);
        if (!footer) return;
        const releaseLink = footer.querySelector('.isdou-t3-update-btn, .isdou-release-link');
        const sorted = Array.from(registeredSidebarTools.values()).sort((a, b) => {
          const oa = Number.isFinite(a.order) ? a.order : 100;
          const ob = Number.isFinite(b.order) ? b.order : 100;
          return oa - ob || a.id.localeCompare(b.id);
        });
        const keepIds = new Set(sorted.map((t) => t.id));
        footer.querySelectorAll('[data-isdou-tool-id]').forEach((el) => {
          if (!keepIds.has(el.getAttribute('data-isdou-tool-id'))) el.remove();
        });
        for (const tool of sorted) {
          let btn = footer.querySelector(`[data-isdou-tool-id="${CSS.escape(tool.id)}"]`);
          if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'isdou-t3-icon-btn';
            btn.setAttribute('data-isdou-tool-id', tool.id);
            btn.addEventListener('click', (e) => {
              e.preventDefault();
              e.stopPropagation();
              const latest = registeredSidebarTools.get(tool.id);
              try {
                latest?.onClick?.(e);
              } catch (err) {
                console.error('[isdou-sidebar-tool:' + tool.id + ']', err);
              }
            });
          }
          const title = tool.title || tool.ariaLabel || tool.id;
          const ariaLabel = tool.ariaLabel || tool.title || tool.id;
          if (btn.getAttribute('title') !== title) btn.setAttribute('title', title);
          if (btn.getAttribute('aria-label') !== ariaLabel) btn.setAttribute('aria-label', ariaLabel);
          if (tool.svg && btn.dataset.isdouToolSvg !== tool.svg) {
            btn.innerHTML = tool.svg;
            btn.dataset.isdouToolSvg = tool.svg;
          }
          if (tool.hasAlert) btn.setAttribute('data-isdou-has-alert', 'true');
          else btn.removeAttribute('data-isdou-has-alert');
          if (releaseLink && releaseLink.parentElement === footer) {
            footer.insertBefore(btn, releaseLink);
          } else {
            footer.appendChild(btn);
          }
        }
      }

      window.__isdouSidebarTools = {
        register(spec) {
          if (!spec || typeof spec.id !== 'string' || !spec.id.trim()) return false;
          const id = spec.id.trim();
          const prev = registeredSidebarTools.get(id);
          registeredSidebarTools.set(id, {
            id,
            title: spec.title || prev?.title || id,
            ariaLabel: spec.ariaLabel || spec.title || prev?.ariaLabel || id,
            svg: typeof spec.svg === 'string' ? spec.svg : prev?.svg || '',
            order: Number.isFinite(spec.order) ? spec.order : prev?.order ?? 100,
            onClick: typeof spec.onClick === 'function' ? spec.onClick : prev?.onClick || null,
            hasAlert: typeof spec.hasAlert === 'boolean' ? spec.hasAlert : Boolean(prev?.hasAlert)
          });
          syncSidebarToolButtons();
          return true;
        },
        unregister(id) {
          const cleanId = String(id || '').trim();
          if (!cleanId) return;
          registeredSidebarTools.delete(cleanId);
          syncSidebarToolButtons();
        },
        setBadge(id, hasAlert) {
          const cleanId = String(id || '').trim();
          const tool = registeredSidebarTools.get(cleanId);
          if (!tool) return;
          tool.hasAlert = Boolean(hasAlert);
          const footer = document.getElementById(FOOTER_ID);
          const btn = footer?.querySelector(`[data-isdou-tool-id="${CSS.escape(cleanId)}"]`);
          if (btn) {
            if (tool.hasAlert) btn.setAttribute('data-isdou-has-alert', 'true');
            else btn.removeAttribute('data-isdou-has-alert');
          }
        },
        list() {
          return Array.from(registeredSidebarTools.keys());
        }
      };

      function ensureSidebarFooter(sidebarEl) {
        if (!sidebarEl) return;
        let footer = document.getElementById(FOOTER_ID);
        if (!footer) {
          footer = document.createElement('div');
          footer.id = FOOTER_ID;
          footer.setAttribute('data-ag-i18n-exclude', 'true');
          footer.innerHTML =
            '<button type="button" class="isdou-t3-icon-btn" data-isdou-action="settings" aria-label="系统设置" title="系统设置">' +
            SVG_ICONS.settings +
            '</button>' +
            '<button type="button" class="isdou-t3-icon-btn" data-isdou-action="automations" aria-label="自动化任务" title="自动化任务">' +
            SVG_ICONS.clock +
            '</button>' +
            '<button type="button" class="isdou-t3-icon-btn" data-isdou-action="customizations" aria-label="技能与自定义" title="技能与自定义">' +
            SVG_ICONS.blocks +
            '</button>' +
            (MODULES.skillDex !== false
              ? '<button type="button" class="isdou-t3-icon-btn" data-isdou-action="skilldex" aria-label="SkillDex 技能图鉴" title="SkillDex 技能图鉴 (⌘⇧K)">' +
                SVG_ICONS.skilldex +
                '</button>'
              : '') +
            '<button type="button" class="isdou-t3-icon-btn isdou-t3-update-btn" data-isdou-action="theme-update" aria-label="检查主题更新" title="检查主题更新">' +
            SVG_ICONS.update +
            '</button>';

          renderUpdateButton(footer.querySelector('[data-isdou-action="theme-update"]'));

          footer.querySelector('[data-isdou-action="settings"]')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const sb = findConversationSidebar();
            (sb?.querySelector('[data-testid="settings-button"]') ||
              document.querySelector('[data-testid="settings-button"]'))?.click();
          });

          footer.querySelector('[data-isdou-action="automations"]')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const sb = findConversationSidebar();
            (sb?.querySelector('[data-testid="automations-button"]') ||
              document.querySelector('[data-testid="automations-button"]'))?.click();
          });

          footer.querySelector('[data-isdou-action="customizations"]')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const sb = findConversationSidebar();
            (sb?.querySelector('a[href="/customizations"]') ||
              document.querySelector('.bg-sidebar a[href="/customizations"]'))?.click();
          });

          footer.querySelector('[data-isdou-action="skilldex"]')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            window.__isdouSkillDex?.toggle?.();
          });

          footer.querySelector('[data-isdou-action="theme-update"]')?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            void handleUpdateAction('auto');
          });
        }

        if (footer.parentElement !== sidebarEl) {
          sidebarEl.appendChild(footer);
        }
        renderUpdateButton(footer.querySelector('[data-isdou-action="theme-update"]'));
        syncSidebarToolButtons(footer);
        return footer;
      }

      /* ---------- 侧栏左下角常驻账号条与原地切号弹窗 ---------- */
      let accountPopoverOpen = false;
      let accountBarLastSig = '';
      let accountPopoverLastSig = '';

      function formatShortAccountTier(tier) {
        const s = String(tier || '').trim();
        if (!s) return '';
        if (/ultra/i.test(s)) return 'ULTRA';
        if (/pro/i.test(s)) return 'PRO';
        if (/plus/i.test(s)) return 'PLUS';
        if (/enterprise/i.test(s)) return 'ENT';
        if (/team/i.test(s)) return 'TEAM';
        if (/free|individual/i.test(s)) return 'FREE';
        return s.replace(/^google\s+ai\s+/i, '').slice(0, 10).toUpperCase();
      }

      function accountTierTone(shortTier) {
        if (shortTier === 'ULTRA') return 'ultra';
        if (shortTier === 'PRO' || shortTier === 'PLUS') return 'pro';
        return 'default';
      }

      function formatAccountResetText(sec) {
        if (!Number.isFinite(sec) || sec <= 0) return '';
        const m = Math.max(1, Math.round(sec / 60));
        if (m < 60) return `${m}m 后重置`;
        const h = Math.floor(m / 60);
        const rm = m % 60;
        if (h < 24) return rm > 0 ? `${h}h${rm}m 后重置` : `${h}h 后重置`;
        const d = Math.floor(h / 24);
        const rh = h % 24;
        return rh > 0 ? `${d}d${rh}h 后重置` : `${d}d 后重置`;
      }

      function readCurrentAccountInfo() {
        const sw = window.__isdouAccountSwitcher;
        if (sw && typeof sw.getCurrentAccountInfo === 'function') {
          const info = sw.getCurrentAccountInfo();
          if (info && (info.email || info.name || info.tier)) return info;
        }
        try {
          const { store } = resolveAppHandles();
          const us = store?.getState?.()?.userStatus;
          if (us && typeof us === 'object') {
            const rawAvatar =
              us.picture || us.photoUrl || us.avatarUrl || us.profilePictureUrl || us.profilePicture || '';
            const safeAvatar =
              typeof rawAvatar === 'string' && /^https?:\/\/\S+$/i.test(rawAvatar.trim()) ? rawAvatar.trim() : '';
            return {
              email: typeof us.email === 'string' ? us.email : '',
              name: typeof us.name === 'string' ? us.name : '',
              tier: typeof us.userTier?.name === 'string' ? us.userTier.name : '',
              avatarUrl: safeAvatar
            };
          }
        } catch {}
        return { email: '', name: '', tier: '', avatarUrl: '' };
      }

      function getAccountPrimaryLabel(info) {
        const email = String(info?.email || '').trim();
        if (email) {
          const atIdx = email.indexOf('@');
          return atIdx > 0 ? email.slice(0, atIdx) : email;
        }
        const name = String(info?.name || '').trim();
        return name || '未登录';
      }

      function getAccountInitial(email, name) {
        const seed = String(email || name || '?').trim();
        const ch = Array.from(seed.replace(/^[^a-zA-Z0-9\u4E00-\u9FFF]+/, ''))[0] || Array.from(seed)[0] || '?';
        return ch.toUpperCase();
      }

      function renderAccountAvatarHtml(email, name, avatarUrl, extraCls = '') {
        const tone = hashTone(String(email || name || 'account').toLowerCase());
        const initial = escapeHtml(getAccountInitial(email, name));
        const hasImg = Boolean(avatarUrl);
        const imgHtml = hasImg
          ? `<img class="isdou-t3-acct-img" src="${escapeHtml(avatarUrl)}" alt="" referrerpolicy="no-referrer" />`
          : '';
        return (
          `<span class="isdou-t3-acct-avatar${hasImg ? ' has-img' : ''}${extraCls ? ' ' + extraCls : ''}" data-isdou-tone="${tone}" aria-hidden="true">` +
          imgHtml +
          `<span class="isdou-t3-acct-initial">${initial}</span>` +
          `</span>`
        );
      }

      function bindAvatarFallbacks(rootEl) {
        if (!rootEl) return;
        rootEl.querySelectorAll('img.isdou-t3-acct-img').forEach((img) => {
          if (img.dataset.boundFallback === '1') return;
          img.dataset.boundFallback = '1';
          img.addEventListener('error', () => {
            img.parentElement?.classList.remove('has-img');
            img.remove();
          });
        });
      }

      function closeAccountPopover() {
        accountPopoverOpen = false;
        accountPopoverLastSig = '';
        const pop = document.getElementById(ACCOUNT_POPOVER_ID);
        if (pop) pop.hidden = true;
        const btn = document.getElementById(ACCOUNT_BAR_ID)?.querySelector('.isdou-t3-acct-btn');
        if (btn) btn.setAttribute('aria-expanded', 'false');
      }

      function positionAccountPopover() {
        const pop = document.getElementById(ACCOUNT_POPOVER_ID);
        const railAcct = IS_RAIL_LAYOUT
          ? document.querySelector(`#${RAIL_ID} [data-isdou-rail="account"]`)
          : null;
        const bar = document.getElementById(ACCOUNT_BAR_ID);
        const anchorEl = railAcct || bar;
        if (!pop || pop.hidden || !anchorEl) return;
        const rect = anchorEl.getBoundingClientRect();
        if (!rect || rect.width <= 0) {
          closeAccountPopover();
          return;
        }
        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        if (railAcct) {
          const width = Math.min(276, vw - 68);
          pop.style.width = `${Math.round(width)}px`;
          pop.style.left = `${Math.round(rect.right + 10)}px`;
          pop.style.bottom = `${Math.max(10, Math.round(vh - rect.bottom))}px`;
          pop.style.maxHeight = `${Math.max(200, Math.round(vh - 64))}px`;
          return;
        }
        const width = Math.min(Math.max(rect.width - 4, 240), Math.min(284, vw - 16));
        const left = Math.max(8, Math.min(rect.left + 2, vw - width - 8));
        const bottom = Math.max(8, vh - rect.top + 6);
        pop.style.width = `${Math.round(width)}px`;
        pop.style.left = `${Math.round(left)}px`;
        pop.style.bottom = `${Math.round(bottom)}px`;
        pop.style.maxHeight = `${Math.max(180, Math.round(rect.top - 16))}px`;
      }

      function ensureAccountPopover() {
        let pop = document.getElementById(ACCOUNT_POPOVER_ID);
        if (!pop) {
          pop = document.createElement('div');
          pop.id = ACCOUNT_POPOVER_ID;
          pop.setAttribute('data-ag-i18n-exclude', 'true');
          pop.setAttribute('role', 'dialog');
          pop.setAttribute('aria-label', '账号与快速切号');
          pop.hidden = true;
          pop.addEventListener('click', (e) => {
            const actionBtn = e.target?.closest?.('[data-isdou-acct-action]');
            if (!actionBtn) return;
            e.preventDefault();
            e.stopPropagation();
            const act = actionBtn.getAttribute('data-isdou-acct-action');
            const email = actionBtn.getAttribute('data-email') || '';
            const sw = window.__isdouAccountSwitcher;
            if (act === 'switch') {
              closeAccountPopover();
              sw?.switchAccount?.(email);
            } else if (act === 'billing-mode') {
              const mode = actionBtn.getAttribute('data-mode') || 'account';
              if (mode === 'account' && sw?.getGeminiKeyState) {
                const ks = sw.getGeminiKeyState();
                if (ks.active && !ks.hasVaultKey) {
                  // 首次在弹窗里切回账号且未暂存过密钥时，自动打开设置 -> 模型页引导暂存，绝不删丢 Key
                  closeAccountPopover();
                  const sb = findConversationSidebar();
                  (sb?.querySelector('[data-testid="settings-button"]') ||
                    document.querySelector('[data-testid="settings-button"]'))?.click();
                  setTimeout(() => {
                    document.querySelector('[data-testid="settings-nav-item-Models"]')?.click();
                    setTimeout(() => sw?.switchBillingMode?.('account'), 120);
                  }, 100);
                  return;
                }
              }
              if (mode === 'apikey' && sw?.getGeminiKeyState) {
                const ks = sw.getGeminiKeyState();
                if (!ks.hasSavedKey && !ks.hasVaultKey) {
                  closeAccountPopover();
                  const sb = findConversationSidebar();
                  (sb?.querySelector('[data-testid="settings-button"]') ||
                    document.querySelector('[data-testid="settings-button"]'))?.click();
                  setTimeout(() => {
                    document.querySelector('[data-testid="settings-nav-item-Models"]')?.click();
                    setTimeout(() => sw?.switchBillingMode?.('apikey'), 120);
                  }, 100);
                  return;
                }
              }
              closeAccountPopover();
              void sw?.switchBillingMode?.(mode);
            } else if (act === 'remove') {
              if (email && sw?.removeKnownAccount?.(email)) {
                renderAccountPopover(true);
              }
            } else if (act === 'reopen-auth') {
              sw?.reopenAuthUrl?.();
            } else if (act === 'copy-auth') {
              sw?.copyAuthUrl?.();
            } else if (act === 'cancel-auth') {
              sw?.cancelAccountSwitch?.();
              renderAccountPopover(true);
            } else if (act === 'open-settings') {
              closeAccountPopover();
              const sb = findConversationSidebar();
              (sb?.querySelector('[data-testid="settings-button"]') ||
                document.querySelector('[data-testid="settings-button"]'))?.click();
            }
          });
          document.body.appendChild(pop);
        }
        return pop;
      }

      function renderAccountPopover(force = false) {
        if (!accountPopoverOpen) return;
        const pop = ensureAccountPopover();
        const info = readCurrentAccountInfo();
        const sw = window.__isdouAccountSwitcher;
        const authPending = Boolean(sw?.isAuthenticating?.());
        const known = sw?.getKnownAccounts ? sw.getKnownAccounts(info.email) : [];
        const ks = sw?.getGeminiKeyState ? sw.getGeminiKeyState() : null;
        const sig = JSON.stringify([
          info.email,
          info.name,
          info.tier,
          info.avatarUrl,
          authPending,
          Boolean(sw?.switchAccount),
          ks ? [ks.active, ks.hasSavedKey, ks.hasVaultKey, ks.vaultKeySuffix, ks.busy] : null,
          known.map((a) => [a.email, a.tier, a.pct, a.isReset, Math.floor((a.resetSec || 0) / 60)])
        ]);
        if (!force && accountPopoverLastSig === sig && !pop.hidden) {
          positionAccountPopover();
          return;
        }
        accountPopoverLastSig = sig;

        const shortTier = formatShortAccountTier(info.tier);
        const tierHtml = shortTier
          ? `<span class="isdou-t3-acct-tier" data-tier="${accountTierTone(shortTier)}">${escapeHtml(shortTier)}</span>`
          : '';
        const primaryTitle = info.name && info.email && info.name !== info.email ? info.name : getAccountPrimaryLabel(info);
        const subEmail = info.email ? `<div class="isdou-ap-email" title="${escapeHtml(info.email)}">${escapeHtml(info.email)}</div>` : '';

        let bodyHtml = '';
        const billingHtml =
          ks && (ks.active || ks.hasSavedKey || ks.hasVaultKey)
            ? `<div class="isdou-ap-billing">` +
              `<div class="isdou-ap-billing-head">` +
              `<span>计费通道</span>` +
              `<span class="isdou-ap-billing-sub">${escapeHtml(
                ks.hasVaultKey ? `API ••${ks.vaultKeySuffix}` : ks.savedKeySuffix ? `API ••${ks.savedKeySuffix}` : '免重启秒切'
              )}</span>` +
              `</div>` +
              `<div class="isdou-ap-billing-seg">` +
              `<button type="button" class="isdou-ap-bseg-btn${!ks.active ? ' is-active' : ''}" data-isdou-acct-action="billing-mode" data-mode="account" ${ks.busy ? 'disabled' : ''}>账号额度</button>` +
              `<button type="button" class="isdou-ap-bseg-btn${ks.active ? ' is-active' : ''}" data-isdou-acct-action="billing-mode" data-mode="apikey" ${ks.busy ? 'disabled' : ''}>API 密钥</button>` +
              `</div>` +
              `</div>`
            : '';
        if (authPending) {
          bodyHtml =
            `<div class="isdou-ap-auth">` +
            `<div class="isdou-ap-auth-note">等待浏览器完成 Google 验证…</div>` +
            `<div class="isdou-ap-auth-actions">` +
            `<button type="button" class="isdou-ap-act-btn is-primary" data-isdou-acct-action="reopen-auth">重新打开</button>` +
            `<button type="button" class="isdou-ap-act-btn" data-isdou-acct-action="copy-auth">复制链接</button>` +
            `<button type="button" class="isdou-ap-act-btn is-danger" data-isdou-acct-action="cancel-auth">取消</button>` +
            `</div></div>`;
        } else {
          if (known.length > 0) {
            const rows = known
              .map((acct) => {
                const addr = String(acct.email || '');
                const st = formatShortAccountTier(acct.tier);
                const quotaStr = acct.isReset
                  ? '已重置'
                  : Number.isFinite(acct.pct)
                    ? `上次 ${acct.pct}%`
                    : '暂无快照';
                const resetStr = !acct.isReset ? formatAccountResetText(acct.resetSec) : '';
                const meta = [st, quotaStr, resetStr].filter(Boolean).join(' · ');
                return (
                  `<li class="isdou-ap-item">` +
                  `<button type="button" class="isdou-ap-row" data-isdou-acct-action="switch" data-email="${escapeHtml(addr)}" title="切换到 ${escapeHtml(addr)}">` +
                  renderAccountAvatarHtml(addr, '', '', 'is-md') +
                  `<span class="isdou-ap-row-text">` +
                  `<span class="isdou-ap-row-mail">${escapeHtml(addr)}</span>` +
                  `<span class="isdou-ap-row-meta">${escapeHtml(meta)}</span>` +
                  `</span>` +
                  `</button>` +
                  `<button type="button" class="isdou-ap-rm" data-isdou-acct-action="remove" data-email="${escapeHtml(addr)}" title="移除记录" aria-label="移除 ${escapeHtml(addr)}">${SVG_ICONS.close}</button>` +
                  `</li>`
                );
              })
              .join('');
            bodyHtml = `<ul class="isdou-ap-list" aria-label="快速切换账号">${rows}</ul>`;
          }
          if (sw?.switchAccount) {
            bodyHtml +=
              `<div class="isdou-ap-foot">` +
              `<button type="button" class="isdou-ap-switch-btn" data-isdou-acct-action="switch" data-email="">` +
              `${SVG_ICONS.plusUser}<span>切换 / 添加其他账号…</span>` +
              `</button></div>`;
          } else {
            bodyHtml +=
              `<div class="isdou-ap-foot">` +
              `<button type="button" class="isdou-ap-switch-btn" data-isdou-acct-action="open-settings">` +
              `${SVG_ICONS.settings}<span>打开账号设置</span>` +
              `</button></div>`;
          }
        }

        pop.innerHTML =
          `<div class="isdou-ap-current">` +
          renderAccountAvatarHtml(info.email, info.name, info.avatarUrl, 'is-lg') +
          `<div class="isdou-ap-cur-info">` +
          `<div class="isdou-ap-cur-top"><span class="isdou-ap-cur-name">${escapeHtml(primaryTitle)}</span>${tierHtml}</div>` +
          subEmail +
          `</div>` +
          `<span class="isdou-ap-cur-dot" title="当前使用中" aria-hidden="true"></span>` +
          `</div>` +
          billingHtml +
          bodyHtml;

        bindAvatarFallbacks(pop);
        pop.hidden = false;
        positionAccountPopover();
      }

      function toggleAccountPopover() {
        if (accountPopoverOpen) {
          closeAccountPopover();
          return;
        }
        accountPopoverOpen = true;
        const btn = document.getElementById(ACCOUNT_BAR_ID)?.querySelector('.isdou-t3-acct-btn');
        if (btn) btn.setAttribute('aria-expanded', 'true');
        void window.__isdouAccountSwitcher?.refreshGeminiKeyState?.({ force: false });
        renderAccountPopover(true);
      }

      function ensureSidebarAccountBar(sidebarEl, footerEl) {
        if (!sidebarEl) return;
        let bar = document.getElementById(ACCOUNT_BAR_ID);
        if (!bar) {
          bar = document.createElement('div');
          bar.id = ACCOUNT_BAR_ID;
          bar.setAttribute('data-ag-i18n-exclude', 'true');
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'isdou-t3-acct-btn';
          btn.setAttribute('aria-haspopup', 'dialog');
          btn.setAttribute('aria-expanded', 'false');
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleAccountPopover();
          });
          bar.appendChild(btn);
        }

        if (footerEl && footerEl.parentElement === sidebarEl) {
          if (bar.parentElement !== sidebarEl || bar.nextElementSibling !== footerEl) {
            sidebarEl.insertBefore(bar, footerEl);
          }
        } else if (bar.parentElement !== sidebarEl) {
          sidebarEl.appendChild(bar);
        }

        const info = readCurrentAccountInfo();
        const sw = window.__isdouAccountSwitcher;
        const authPending = Boolean(sw?.isAuthenticating?.());
        const canSwitch = Boolean(sw?.switchAccount || authPending);
        const label = getAccountPrimaryLabel(info);
        const shortTier = formatShortAccountTier(info.tier);
        const sig = JSON.stringify([info.email, info.name, shortTier, info.avatarUrl, authPending, canSwitch]);

        if (sig !== accountBarLastSig) {
          accountBarLastSig = sig;
          const btn = bar.querySelector('.isdou-t3-acct-btn');
          if (btn) {
            const titleParts = [];
            if (info.name) titleParts.push(info.name);
            if (info.email && info.email !== info.name) titleParts.push(info.email);
            if (shortTier) titleParts.push(shortTier);
            btn.title = titleParts.length > 0
              ? `${titleParts.join(' · ')}${canSwitch ? '（点击切换账号）' : ''}`
              : '当前账号';
            btn.setAttribute('aria-label', btn.title);
            const badgeHtml = authPending
              ? '<span class="isdou-t3-acct-tier is-pending">验证中</span>'
              : shortTier
                ? `<span class="isdou-t3-acct-tier" data-tier="${accountTierTone(shortTier)}">${escapeHtml(shortTier)}</span>`
                : '';
            const chevronHtml = `<span class="isdou-t3-acct-chevron">${SVG_ICONS.chevronsUpDown}</span>`;
            btn.innerHTML =
              renderAccountAvatarHtml(info.email, info.name, info.avatarUrl) +
              `<span class="isdou-t3-acct-label">${escapeHtml(label)}</span>` +
              badgeHtml +
              chevronHtml;
            bindAvatarFallbacks(btn);
          }
        }

        if (accountPopoverOpen) {
          renderAccountPopover(false);
        }
      }

      let railMorePopOpen = false;
      let railAcctLastSig = '';

      function closeRailMorePop() {
        railMorePopOpen = false;
        const pop = document.getElementById(RAIL_MORE_POP_ID);
        if (pop) pop.hidden = true;
        const btn = document.querySelector(`#${RAIL_ID} [data-isdou-rail="more"]`);
        if (btn) btn.setAttribute('aria-expanded', 'false');
      }

      function toggleRailMorePop(anchorBtn) {
        if (railMorePopOpen) {
          closeRailMorePop();
          return;
        }
        closeAccountPopover();
        let pop = document.getElementById(RAIL_MORE_POP_ID);
        if (!pop) {
          pop = document.createElement('div');
          pop.id = RAIL_MORE_POP_ID;
          pop.setAttribute('data-ag-i18n-exclude', 'true');
          pop.setAttribute('role', 'menu');
          document.body.appendChild(pop);
        }
        const items = [];
        if (MODULES.modelSubagents !== false) {
          items.push({ id: 'subagents', label: '外部模型 Subagent 工坊', onClick: () => window.__isdouModelSubagents?.open?.() });
        }
        if (MODULES.nodeScanner !== false) {
          items.push({ id: 'nodescan', label: 'AI 节点送中体检台', onClick: () => window.__isdouNodeScanner?.open?.() });
        }
        if (MODULES.projectBoard !== false) {
          items.push({ id: 'board', label: '项目进度看板', onClick: () => window.__isdouProjectBoard?.toggle?.() });
        }
        if (MODULES.skillDex !== false) {
          items.push({ id: 'skilldex', label: 'SkillDex 技能图鉴', onClick: () => window.__isdouSkillDex?.toggle?.() });
        }
        items.push({
          id: 'customizations',
          label: '技能与自定义',
          onClick: () => {
            const sb = findConversationSidebar();
            (sb?.querySelector('a[href="/customizations"]') || document.querySelector('.bg-sidebar a[href="/customizations"]'))?.click();
          }
        });
        items.push({
          id: 'theme-settings',
          label: 'isdou 主题',
          onClick: () => window.__isdouModuleManager?.open?.()
        });
        items.push({
          id: 'settings',
          label: '系统设置',
          onClick: () => {
            const sb = findConversationSidebar();
            (sb?.querySelector('[data-testid="settings-button"]') || document.querySelector('[data-testid="settings-button"]'))?.click();
          }
        });
        for (const tool of registeredSidebarTools.values()) {
          if (['asset-library', 'worktree-cleaner', 'project-board', 'model-subagents', 'node-scanner', 'skilldex'].includes(tool.id)) continue;
          items.push({ id: 'ext-' + tool.id, label: tool.title || tool.ariaLabel || tool.id, onClick: () => tool.onClick?.() });
        }

        pop.innerHTML = items
          .map((it) => `<button type="button" class="isdou-rail-more-item" data-rail-more="${escapeHtml(it.id)}">${escapeHtml(it.label)}</button>`)
          .join('');
        pop.querySelectorAll('.isdou-rail-more-item').forEach((el, idx) => {
          el.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            closeRailMorePop();
            try { items[idx]?.onClick?.(); } catch {}
          });
        });

        pop.hidden = false;
        railMorePopOpen = true;
        if (anchorBtn) {
          anchorBtn.setAttribute('aria-expanded', 'true');
          const r = anchorBtn.getBoundingClientRect();
          const vh = window.innerHeight || 800;
          pop.style.left = `${Math.round(r.right + 10)}px`;
          const popH = pop.offsetHeight || 220;
          pop.style.top = `${Math.max(48, Math.min(Math.round(r.top), vh - popH - 12))}px`;
        }
        if (typeof localizeIsdouOwnDom === 'function') localizeIsdouOwnDom();
      }

      function readNativeIconSvgHtml(selectors, size = 18) {
        const list = Array.isArray(selectors) ? selectors : [selectors];
        for (const sel of list) {
          const host = document.querySelector(sel);
          const svg = host?.querySelector?.('svg');
          if (!svg) continue;
          const clone = svg.cloneNode(true);
          clone.setAttribute('width', String(size));
          clone.setAttribute('height', String(size));
          clone.setAttribute('aria-hidden', 'true');
          return clone.outerHTML;
        }
        return '';
      }

      function syncNativeRailIcons(rail) {
        if (!rail) return;
        const map = [
          ['[data-isdou-rail="automations"]', ['[data-testid="automations-button"]'], 18],
          ['[data-isdou-rail="plugins"]', ['[data-testid="plugins-button"]', '.bg-sidebar a[href="/customizations"]'], 18],
          ['[data-isdou-rail="settings"]', ['[data-testid="settings-button"]'], 18]
        ];
        for (const [btnSel, nativeSels, sz] of map) {
          const btn = rail.querySelector(btnSel);
          if (!btn || btn.dataset.nativeSvg === '1') continue;
          const html = readNativeIconSvgHtml(nativeSels, sz);
          if (html) {
            btn.innerHTML = html;
            btn.dataset.nativeSvg = '1';
          }
        }
      }

      function ensureIconRail() {
        if (!IS_RAIL_LAYOUT || !document.body) {
          document.getElementById(RAIL_ID)?.remove();
          document.getElementById(RAIL_MORE_POP_ID)?.remove();
          return null;
        }
        let rail = document.getElementById(RAIL_ID);
        if (!rail) {
          rail = document.createElement('nav');
          rail.id = RAIL_ID;
          rail.setAttribute('aria-label', '主导航栏');
          rail.setAttribute('data-ag-i18n-exclude', 'true');
          const nativeAutoSvg = readNativeIconSvgHtml(['[data-testid="automations-button"]'], 18) || SVG_ICONS.railClock;
          const nativePluginsSvg =
            readNativeIconSvgHtml(['[data-testid="plugins-button"]', '.bg-sidebar a[href="/customizations"]'], 18) ||
            SVG_ICONS.blocks;
          const nativeSettingsSvg = readNativeIconSvgHtml(['[data-testid="settings-button"]'], 18) || SVG_ICONS.settings;
          rail.innerHTML =
            '<div class="isdou-rail-top">' +
            `<button type="button" class="isdou-rail-btn is-active" data-isdou-rail="home" aria-label="主页" title="主页">${SVG_ICONS.railHome}</button>` +
            (MODULES.assetLibrary !== false
              ? `<button type="button" class="isdou-rail-btn" data-isdou-rail="assets" aria-label="UI 资产库" title="UI 资产库 (⌥⇧A)">${SVG_ICONS.railAssets}</button>`
              : '') +
            `<button type="button" class="isdou-rail-btn" data-isdou-rail="automations" aria-label="自动化任务" title="自动化任务">${nativeAutoSvg}</button>` +
            (MODULES.skillDex !== false
              ? `<button type="button" class="isdou-rail-btn" data-isdou-rail="skills" aria-label="SkillDex 技能图鉴" title="SkillDex 技能图鉴 (⌘⇧K)">${SVG_ICONS.railBooks}</button>`
              : '') +
            `<button type="button" class="isdou-rail-btn" data-isdou-rail="plugins" aria-label="插件" title="插件">${nativePluginsSvg}</button>` +
            `<button type="button" class="isdou-rail-btn" data-isdou-rail="settings" aria-label="系统设置" title="系统设置">${nativeSettingsSvg}</button>` +
            (MODULES.worktreeCleaner !== false
              ? `<button type="button" class="isdou-rail-btn" data-isdou-rail="worktree" aria-label="Worktree 清理工作台" title="Worktree 清理工作台 (⌥⇧W)">${SVG_ICONS.railWorktree}</button>`
              : '') +
            '</div>' +
            '<div class="isdou-rail-bottom">' +
            `<button type="button" class="isdou-rail-btn isdou-rail-upd-btn" data-isdou-action="theme-update" aria-label="检查主题更新" title="检查主题更新">${SVG_ICONS.railDownload}</button>` +
            '<button type="button" class="isdou-rail-acct-btn" data-isdou-rail="account" aria-label="当前账号" title="当前账号" aria-haspopup="dialog" aria-expanded="false"></button>' +
            '</div>';

          rail.addEventListener('click', (e) => {
            const btn = e.target?.closest?.('button');
            if (!btn) return;
            e.preventDefault();
            e.stopPropagation();
            const act = btn.getAttribute('data-isdou-rail');
            if (btn.getAttribute('data-isdou-action') === 'theme-update') {
              void handleUpdateAction('auto');
              return;
            }
            if (act === 'home') {
              closeRailMorePop();
              closeAccountPopover();
              if (!findConversationSidebar()) {
                document.querySelector('[data-testid="sidebar-toggle"]')?.click();
              } else {
                const homeLink = document.querySelector('.bg-sidebar a[href="/"]');
                if (homeLink) homeLink.click();
              }
            } else if (act === 'assets') {
              closeRailMorePop();
              window.__isdouAssetLibrary?.toggle?.();
            } else if (act === 'automations') {
              closeRailMorePop();
              const sb = findConversationSidebar();
              (sb?.querySelector('[data-testid="automations-button"]') || document.querySelector('[data-testid="automations-button"]'))?.click();
            } else if (act === 'skills') {
              closeRailMorePop();
              window.__isdouSkillDex?.toggle?.();
            } else if (act === 'plugins') {
              closeRailMorePop();
              const sb = findConversationSidebar();
              (sb?.querySelector('[data-testid="plugins-button"]') ||
                sb?.querySelector('a[href="/customizations"]') ||
                document.querySelector('[data-testid="plugins-button"]') ||
                document.querySelector('.bg-sidebar a[href="/customizations"]'))?.click();
            } else if (act === 'settings') {
              closeRailMorePop();
              closeAccountPopover();
              const sb = findConversationSidebar();
              (sb?.querySelector('[data-testid="settings-button"]') || document.querySelector('[data-testid="settings-button"]'))?.click();
            } else if (act === 'more') {
              toggleRailMorePop(btn);
            } else if (act === 'worktree') {
              closeRailMorePop();
              window.__isdouWorktreeCleaner?.toggle?.();
            } else if (act === 'account') {
              closeRailMorePop();
              toggleAccountPopover();
            }
          });

          document.body.appendChild(rail);
        }

        syncNativeRailIcons(rail);
        renderUpdateButton(rail.querySelector('[data-isdou-action="theme-update"]'));

        const info = readCurrentAccountInfo();
        const sw = window.__isdouAccountSwitcher;
        const authPending = Boolean(sw?.isAuthenticating?.());
        const shortTier = formatShortAccountTier(info.tier);
        const acctSig = JSON.stringify([info.email, info.name, shortTier, info.avatarUrl, authPending]);
        if (acctSig !== railAcctLastSig) {
          railAcctLastSig = acctSig;
          const acctBtn = rail.querySelector('[data-isdou-rail="account"]');
          if (acctBtn) {
            const titleParts = [];
            if (info.name) titleParts.push(info.name);
            if (info.email && info.email !== info.name) titleParts.push(info.email);
            if (shortTier) titleParts.push(shortTier);
            acctBtn.title = titleParts.length > 0 ? titleParts.join(' · ') : '当前账号';
            acctBtn.setAttribute('aria-label', acctBtn.title);
            acctBtn.innerHTML = renderAccountAvatarHtml(info.email, info.name, info.avatarUrl, 'is-rail-avatar');
            bindAvatarFallbacks(acctBtn);
          }
        }
        return rail;
      }

      function onAccountPopoverOutsidePointer(e) {
        const t = e.target;
        if (railMorePopOpen && !t?.closest?.(`#${RAIL_MORE_POP_ID}, #${RAIL_ID} [data-isdou-rail="more"]`)) {
          closeRailMorePop();
        }
        if (!accountPopoverOpen) return;
        if (t?.closest?.(`#${ACCOUNT_POPOVER_ID}, #${ACCOUNT_BAR_ID}, #${RAIL_ID} [data-isdou-rail="account"]`)) return;
        closeAccountPopover();
      }

      function onAccountPopoverKeydown(e) {
        if (railMorePopOpen && e.key === 'Escape') {
          e.stopPropagation();
          closeRailMorePop();
        }
        if (accountPopoverOpen && e.key === 'Escape') {
          e.stopPropagation();
          closeAccountPopover();
        }
      }

      function onAccountSwitchedEvent() {
        accountBarLastSig = '';
        railAcctLastSig = '';
        accountPopoverLastSig = '';
        scheduleSync();
      }

      function syncProjectHeader(btn, snap) {
        const iconHost = btn.querySelector('[data-testid="project-header-icon"]');
        const label =
          btn.getAttribute('data-project-label') ||
          btn.querySelector('.truncate')?.textContent?.trim() ||
          '';
        const dropHost = btn.closest('[data-sidebar-section-drop-id]');
        const pid = dropHost?.getAttribute('data-sidebar-section-drop-id') || '';
        const projInfo = snap.projectsById.get(pid) || snap.projectsByName.get(label);
        const effectivePid = projInfo?.id || pid;
        const customIcon = getCustomIconForProject(effectivePid, projInfo?.name || label);
        const mono = projInfo
          ? { text: projInfo.mono, cjk: projInfo.cjk, tone: projInfo.tone }
          : Object.assign(computeMonogram(label), { tone: hashTone(pid || label) });

        if (iconHost) {
          if (customIcon) {
            const cssUrl = `url("${customIcon.dataUrl}")`;
            if (iconHost.getAttribute('data-isdou-custom-icon') !== '1') {
              iconHost.setAttribute('data-isdou-custom-icon', '1');
            }
            const opaqueAttr = customIcon.opaque ? '1' : '0';
            if (iconHost.getAttribute('data-isdou-opaque') !== opaqueAttr) {
              iconHost.setAttribute('data-isdou-opaque', opaqueAttr);
            }
            if (iconHost.style.getPropertyValue('--isdou-custom-icon') !== cssUrl) {
              iconHost.style.setProperty('--isdou-custom-icon', cssUrl);
            }
            iconHost.removeAttribute('data-isdou-mono');
            iconHost.removeAttribute('data-isdou-cjk');
            iconHost.removeAttribute('data-isdou-tone');
          } else {
            if (iconHost.hasAttribute('data-isdou-custom-icon')) {
              iconHost.removeAttribute('data-isdou-custom-icon');
              iconHost.removeAttribute('data-isdou-opaque');
              iconHost.style.removeProperty('--isdou-custom-icon');
            }
            iconHost.setAttribute('data-isdou-mono', mono.text);
            iconHost.setAttribute('data-isdou-cjk', mono.cjk ? '1' : '0');
            iconHost.setAttribute('data-isdou-tone', mono.tone);
          }
        }

        const count = effectivePid ? snap.countsByProject.get(effectivePid) || 0 : 0;
        const dot = effectivePid ? snap.dotsByProject.get(effectivePid) || 'settled' : 'settled';
        const expanded = btn.getAttribute('aria-expanded') === 'true';

        if (count > 0) btn.setAttribute('data-isdou-count', String(count));
        else btn.removeAttribute('data-isdou-count');

        const dotKind = dot === 'approval' || dot === 'input' ? 'approval' : dot === 'working' || dot === 'done' ? dot : '';
        if (dotKind) btn.setAttribute('data-isdou-dot', dotKind);
        else btn.removeAttribute('data-isdou-dot');

        const trailingSig = `${expanded ? 1 : 0}|${count}|${dotKind}`;
        let trailing = btn.querySelector(':scope > .isdou-t3-proj-trailing');
        if (!trailing || trailing.dataset.isdouSig !== trailingSig) {
          if (!trailing) {
            trailing = document.createElement('span');
            trailing.className = 'isdou-t3-proj-trailing';
            trailing.setAttribute('aria-hidden', 'true');
            trailing.setAttribute('data-ag-i18n-exclude', 'true');
            btn.appendChild(trailing);
          }
          trailing.dataset.isdouSig = trailingSig;
          let html = '';
          if (!expanded && dotKind) {
            html += `<span class="isdou-t3-proj-dot is-${dotKind}"></span>`;
          }
          if (!expanded && count > 0) {
            html += `<span class="isdou-t3-proj-count">${count}</span>`;
          }
          html += SVG_ICONS.chevronDown;
          trailing.innerHTML = html;
        }
      }

      function buildStatusPillHtml(state) {
        if (!state || state === 'settled') return '';
        const cls = state === 'input' ? 'approval' : state;
        const icon = SVG_ICONS[state] || '';
        const text = STATUS_LABELS[state] || '';
        if (!text) return '';
        return `<span class="isdou-t3-status-pill is-${cls}">${icon}<span>${text}</span></span>`;
      }

      function removeInjectedChild(row, selector) {
        const el = row.querySelector(`:scope > ${selector}`);
        if (el) el.remove();
      }

      function upsertInjectedChild(row, className, html) {
        let el = row.querySelector(`:scope > .${className}`);
        if (!html) {
          if (el) el.remove();
          return;
        }
        if (!el) {
          el = document.createElement('div');
          el.className = className;
          el.setAttribute('data-ag-i18n-exclude', 'true');
          row.appendChild(el);
        }
        if (el.innerHTML !== html) {
          el.innerHTML = html;
        }
      }

      function syncConversationRow(row, snap) {
        const cascadeId = row.getAttribute('data-cascade-id') || '';
        const s = cascadeId ? snap.sums[cascadeId] : null;
        const state = computeSidebarConversationState(s, {
          cid: cascadeId,
          activeCid: snap.activeCid,
          ackMap: snap.ackMap,
          seenWorkingSet
        });

        const idxHost = row.closest('[data-sidebar-section-id]');
        const sectionId = idxHost?.getAttribute('data-sidebar-section-id') || '';
        const inFolder = Boolean(sectionId && sectionId !== 'standalone' && sectionId !== 'pinned');

        const pid = s?.projectId || s?.trajectoryMetadata?.projectId || '';
        const ws = (s?.workspaces && s.workspaces[0]) || (s?.trajectoryMetadata?.workspaces && s.trajectoryMetadata.workspaces[0]) || null;
        const branch = ws?.branchName ? String(ws.branchName) : '';
        const repoBase = ws?.repository?.computedName
          ? String(ws.repository.computedName).split('/').filter(Boolean).pop()
          : '';
        let folderBase = '';
        const rawUri = ws?.workspaceFolderAbsoluteUri || ws?.gitRootAbsoluteUri || (s?.trajectoryMetadata?.workspaceUris && s.trajectoryMetadata.workspaceUris[0]) || '';
        if (rawUri) {
          try {
            folderBase = decodeURIComponent(String(rawUri).split('/').filter(Boolean).pop() || '');
          } catch {
            folderBase = String(rawUri).split('/').filter(Boolean).pop() || '';
          }
        }
        const prRaw = Array.isArray(s?.codeReviewIds) ? s.codeReviewIds.find((x) => typeof x === 'string' && /\/pull\/\d+/.test(x)) : '';
        const prNum = prRaw ? prRaw.match(/\/pull\/(\d+)/)?.[1] || '' : '';

        let cardProject = null;
        if (!inFolder) {
          if (pid && pid !== 'outside-of-project' && pid !== 'standalone' && snap.projectsById.has(pid)) {
            cardProject = snap.projectsById.get(pid);
          } else {
            const derivedName = repoBase || folderBase;
            if (derivedName) {
              const matchedByName = snap.projectsByName.get(derivedName);
              if (matchedByName) {
                cardProject = matchedByName;
              } else {
                const mono = computeMonogram(derivedName);
                cardProject = {
                  id: derivedName,
                  name: derivedName,
                  mono: mono.text,
                  cjk: mono.cjk,
                  tone: hashTone(derivedName)
                };
              }
            }
          }
        }
        const cardCustomIcon = cardProject ? getCustomIconForProject(cardProject.id, cardProject.name) : null;

        const provider = cascadeId ? resolveProviderForConv(snap.st, snap.modelEnumMap, cascadeId) : '';
        const nativeTimeEl = row.querySelector('.agy-row-status [data-screenshot-volatile="true"]');
        const nativeTimeText = nativeTimeEl?.textContent?.trim() || '';
        const timeText = nativeTimeText || formatRelTime(s?.lastModifiedTime?.seconds);
        const hasBottom = Boolean(branch || prNum);
        const hasTop = Boolean(cardProject);
        const selectedAttr = row.getAttribute('data-selected') === 'true' ? '1' : '0';

        const sig = [
          selectedAttr,
          inFolder ? '1' : '0',
          state,
          cardProject
            ? `${cardProject.tone}:${cardProject.mono}:${cardProject.name}:${cardCustomIcon ? `${cardCustomIcon.updatedAt}:${cardCustomIcon.opaque ? 1 : 0}:${cardCustomIcon.dataUrl.length}` : ''}`
            : '',
          branch,
          prNum,
          provider,
          hasTop ? timeText : ''
        ].join('\u0001');

        const domIntact =
          (!hasTop || Boolean(row.querySelector(':scope > .isdou-t3-card-top'))) &&
          (!hasBottom || Boolean(row.querySelector(':scope > .isdou-t3-card-bottom')));
        if (row.dataset.isdouSig === sig && domIntact) return;
        row.dataset.isdouSig = sig;
        row.setAttribute('data-isdou-state', state);
        if (hasTop) row.setAttribute('data-isdou-has-top', '1');
        else row.removeAttribute('data-isdou-has-top');

        if (hasTop) {
          const rightTopHtml =
            state !== 'settled'
              ? buildStatusPillHtml(state)
              : timeText
                ? `<span class="isdou-t3-top-time">${escapeHtml(timeText)}</span>`
                : '';
          const badgeHtml = cardCustomIcon
            ? `<span class="isdou-t3-mini-icon" data-isdou-opaque="${cardCustomIcon.opaque ? '1' : '0'}" style="--isdou-custom-icon: url(&quot;${escapeHtml(cardCustomIcon.dataUrl)}&quot;)"></span>`
            : `<span class="isdou-t3-mini-mono" data-isdou-cjk="${cardProject.cjk ? '1' : '0'}" data-isdou-tone="${escapeHtml(cardProject.tone)}">${escapeHtml(cardProject.mono)}</span>`;
          const topHtml =
            `<span class="isdou-t3-card-proj">` +
            badgeHtml +
            `<span class="isdou-t3-card-proj-name">${escapeHtml(cardProject.name)}</span>` +
            `</span>` +
            `<span class="isdou-t3-card-right">${rightTopHtml}</span>`;
          upsertInjectedChild(row, 'isdou-t3-card-top', topHtml);
        } else {
          removeInjectedChild(row, '.isdou-t3-card-top');
        }

        if (hasBottom) {
          const branchHtml = branch
            ? `<span class="isdou-t3-branch">${SVG_ICONS.branch}<span class="isdou-t3-branch-name">${escapeHtml(branch)}</span></span>`
            : '<span></span>';
          const prHtml = prNum ? `<span class="isdou-t3-pr">#${escapeHtml(prNum)}</span>` : '';
          const provHtml = provider && PROVIDER_SVGS[provider] ? `<span class="isdou-t3-provider-glyph">${PROVIDER_SVGS[provider]}</span>` : '';
          const bottomHtml =
            `<span class="isdou-t3-bottom-left">${branchHtml}${prHtml}</span>` +
            provHtml;
          upsertInjectedChild(row, 'isdou-t3-card-bottom', bottomHtml);
          removeInjectedChild(row, '.isdou-t3-inline-meta');
        } else {
          removeInjectedChild(row, '.isdou-t3-card-bottom');
          // 无底部元信息行时，在标题行右侧克制呈现状态或模型厂商徽标（避免多余文案）
          let inlineHtml = '';
          if (!hasTop && (state === 'approval' || state === 'input' || state === 'done')) {
            inlineHtml += buildStatusPillHtml(state);
          }
          if (provider && PROVIDER_SVGS[provider]) {
            inlineHtml += `<span class="isdou-t3-provider-glyph">${PROVIDER_SVGS[provider]}</span>`;
          }
          if (inlineHtml) {
            upsertInjectedChild(row, 'isdou-t3-inline-meta', inlineHtml);
          } else {
            removeInjectedChild(row, '.isdou-t3-inline-meta');
          }
        }
      }

      function syncHeaderFeedButton(snap) {
        const hdr = document.getElementById(HEADER_ID);
        const btn = hdr?.querySelector('[data-isdou-action="activity-feed"]');
        if (!btn) return;
        const isRecent = feedMode === 'recent';
        btn.classList.toggle('is-active', isRecent);
        btn.setAttribute('aria-pressed', isRecent ? 'true' : 'false');

        const fm = snap?.feedModel;
        const badgeCount = fm?.badgeCount || 0;
        const badgeTone = fm?.badgeTone || '';
        const bgWorkingCount = fm?.bgWorkingCount || 0;

        const badge = btn.querySelector('.isdou-t3-feed-badge');
        const badgeSig = `${badgeCount}|${badgeTone}|${bgWorkingCount > 0 ? 1 : 0}`;
        if (badge && badge.dataset.sig !== badgeSig) {
          badge.dataset.sig = badgeSig;
          if (badgeCount > 0) {
            badge.hidden = false;
            badge.className = `isdou-t3-feed-badge is-count is-${badgeTone || 'done'}`;
            badge.textContent = badgeCount > 99 ? '99+' : String(badgeCount);
          } else if (bgWorkingCount > 0) {
            badge.hidden = false;
            badge.className = 'isdou-t3-feed-badge is-dot is-working';
            badge.textContent = '';
          } else {
            badge.hidden = true;
            badge.className = 'isdou-t3-feed-badge';
            badge.textContent = '';
          }
        }

        const label = isRecent
          ? `切回项目分组视图 (${FEED_SHORTCUT_LABEL})`
          : badgeCount > 0
            ? `按时间排序对话 · ${badgeCount} 条新动态 (${FEED_SHORTCUT_LABEL})`
            : bgWorkingCount > 0
              ? `按时间排序对话 · ${bgWorkingCount} 个后台运行中 (${FEED_SHORTCUT_LABEL})`
              : `按时间排序全局对话 (${FEED_SHORTCUT_LABEL})`;
        if (btn.getAttribute('title') !== label) {
          btn.setAttribute('title', label);
          btn.setAttribute('aria-label', label);
        }
      }

      function ensureFeedPanel(sidebarEl) {
        if (!sidebarEl) return null;
        let panel = document.getElementById(FEED_PANEL_ID);
        if (!panel) {
          panel = document.createElement('div');
          panel.id = FEED_PANEL_ID;
          panel.className = 'isdou-t3-feed-panel';
          panel.setAttribute('data-ag-i18n-exclude', 'true');
          panel.innerHTML =
            '<div class="isdou-t3-feed-toolbar"></div>' +
            '<div class="isdou-t3-feed-list"></div>';

          panel.addEventListener('click', (e) => {
            const actionBtn = e.target?.closest?.('[data-isdou-feed-action]');
            if (actionBtn) {
              e.preventDefault();
              e.stopPropagation();
              const act = actionBtn.getAttribute('data-isdou-feed-action');
              if (act === 'filter-all') setFeedFilter('all');
              else if (act === 'filter-attention') setFeedFilter('attention');
              else if (act === 'mark-all-read') markAllFeedRead();
              else if (act === 'back-projects') setFeedMode('projects');
              else if (act === 'load-more') {
                feedLimit += FEED_PAGE_STEP;
                syncAll();
              }
              return;
            }
            const cardEl = e.target?.closest?.('[data-isdou-feed-cid]');
            if (
              cardEl &&
              !e.metaKey &&
              !e.ctrlKey &&
              !e.shiftKey &&
              !e.altKey &&
              (e.button === 0 || e.button === undefined)
            ) {
              e.preventDefault();
              e.stopPropagation();
              const cid = cardEl.getAttribute('data-isdou-feed-cid') || '';
              const pid = cardEl.getAttribute('data-isdou-feed-pid') || '';
              navigateToFeedConversation(cid, pid);
            }
          });
          panel.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            const cardEl = e.target?.closest?.('[data-isdou-feed-cid]');
            if (!cardEl) return;
            e.preventDefault();
            e.stopPropagation();
            const cid = cardEl.getAttribute('data-isdou-feed-cid') || '';
            const pid = cardEl.getAttribute('data-isdou-feed-pid') || '';
            navigateToFeedConversation(cid, pid);
          });
        }

        const scrollArea = findSidebarScrollArea(sidebarEl);
        const footer = document.getElementById(FOOTER_ID);
        if (scrollArea && scrollArea.parentElement === sidebarEl) {
          if (panel.parentElement !== sidebarEl || panel.previousElementSibling !== scrollArea) {
            scrollArea.insertAdjacentElement('afterend', panel);
          }
        } else if (footer && footer.parentElement === sidebarEl) {
          if (panel.parentElement !== sidebarEl || panel.nextElementSibling !== footer) {
            sidebarEl.insertBefore(panel, footer);
          }
        } else if (panel.parentElement !== sidebarEl) {
          sidebarEl.appendChild(panel);
        }
        return panel;
      }

      function syncFeedPanel(sidebarEl, snap) {
        if (!sidebarEl) return;
        if (sidebarEl.getAttribute(FEED_MODE_ATTR) !== feedMode) {
          sidebarEl.setAttribute(FEED_MODE_ATTR, feedMode);
        }
        if (document.body && document.body.getAttribute(FEED_MODE_ATTR) !== feedMode) {
          document.body.setAttribute(FEED_MODE_ATTR, feedMode);
        }
        const panel = ensureFeedPanel(sidebarEl);
        if (!panel || feedMode !== 'recent') return;

        const fm = snap.feedModel;
        const attentionTotal = fm.attentionItems.length;
        const barTone = fm.badgeTone || (attentionTotal > 0 ? 'working' : '');
        const toolbarEl = panel.querySelector('.isdou-t3-feed-toolbar');
        const toolbarSig = `${feedFilter}|${attentionTotal}|${barTone}|${fm.unreadDoneCount}`;
        if (toolbarEl && toolbarEl.dataset.sig !== toolbarSig) {
          toolbarEl.dataset.sig = toolbarSig;
          toolbarEl.innerHTML =
            '<div class="isdou-t3-feed-seg" role="tablist" aria-label="对话时间流筛选">' +
            `<button type="button" role="tab" aria-selected="${feedFilter === 'all' ? 'true' : 'false'}" class="isdou-t3-feed-seg-btn${feedFilter === 'all' ? ' is-active' : ''}" data-isdou-feed-action="filter-all">全部</button>` +
            `<button type="button" role="tab" aria-selected="${feedFilter === 'attention' ? 'true' : 'false'}" class="isdou-t3-feed-seg-btn${feedFilter === 'attention' ? ' is-active' : ''}" data-isdou-feed-action="filter-attention">` +
            '<span>提醒</span>' +
            (attentionTotal > 0
              ? `<span class="isdou-t3-feed-seg-count is-${escapeHtml(barTone || 'working')}">${attentionTotal}</span>`
              : '') +
            '</button>' +
            '</div>' +
            '<div class="isdou-t3-feed-bar-right">' +
            (fm.unreadDoneCount > 0
              ? `<button type="button" class="isdou-t3-feed-act-btn" data-isdou-feed-action="mark-all-read" title="将已完成提醒标为已读">${SVG_ICONS.checkRead}<span>已读</span></button>`
              : '') +
            `<button type="button" class="isdou-t3-feed-act-btn" data-isdou-feed-action="back-projects" title="切回项目分组视图 (${escapeHtml(FEED_SHORTCUT_LABEL)})">${SVG_ICONS.folder}<span>项目</span></button>` +
            '</div>';
        }

        const listEl = panel.querySelector('.isdou-t3-feed-list');
        if (!listEl) return;
        const sourceItems = feedFilter === 'attention' ? fm.attentionItems : fm.allItems;
        const visibleItems = sourceItems.slice(0, feedLimit);
        const remaining = Math.max(0, sourceItems.length - visibleItems.length);

        const rowParts = [];
        const sigParts = [feedFilter, String(remaining)];
        for (const item of visibleItems) {
          const cardProject = item.project;
          const cardCustomIcon = cardProject ? getCustomIconForProject(cardProject.id, cardProject.name) : null;
          const timeText = formatRelTime(Math.floor((item.updatedAtMs || item.sortMs) / 1000));
          const hasTop = Boolean(cardProject);
          const hasBottom = Boolean(item.branch || item.prNum);

          sigParts.push(
            [
              item.cid,
              item.isSelected ? '1' : '0',
              item.state,
              item.title,
              timeText,
              cardProject
                ? `${cardProject.tone}:${cardProject.mono}:${cardProject.name}:${cardCustomIcon ? `${cardCustomIcon.updatedAt}:${cardCustomIcon.opaque ? 1 : 0}` : ''}`
                : '',
              item.branch,
              item.prNum,
              item.provider
            ].join(':')
          );

          let innerHtml = '';
          if (hasTop) {
            const rightTopHtml =
              item.state !== 'settled'
                ? buildStatusPillHtml(item.state)
                : timeText
                  ? `<span class="isdou-t3-top-time">${escapeHtml(timeText)}</span>`
                  : '';
            const badgeHtml = cardCustomIcon
              ? `<span class="isdou-t3-mini-icon" data-isdou-opaque="${cardCustomIcon.opaque ? '1' : '0'}" style="--isdou-custom-icon: url(&quot;${escapeHtml(cardCustomIcon.dataUrl)}&quot;)"></span>`
              : `<span class="isdou-t3-mini-mono" data-isdou-cjk="${cardProject.cjk ? '1' : '0'}" data-isdou-tone="${escapeHtml(cardProject.tone)}">${escapeHtml(cardProject.mono)}</span>`;
            innerHtml +=
              '<span class="isdou-t3-card-top">' +
              '<span class="isdou-t3-card-proj">' +
              badgeHtml +
              `<span class="isdou-t3-card-proj-name">${escapeHtml(cardProject.name)}</span>` +
              '</span>' +
              `<span class="isdou-t3-card-right">${rightTopHtml}</span>` +
              '</span>';
          }

          let rightInlineHtml = '';
          if (!hasTop) {
            if (item.state !== 'settled') {
              rightInlineHtml += buildStatusPillHtml(item.state);
            }
            if (!hasBottom && item.provider && PROVIDER_SVGS[item.provider]) {
              rightInlineHtml += `<span class="isdou-t3-provider-glyph">${PROVIDER_SVGS[item.provider]}</span>`;
            }
            if (item.state === 'settled' && timeText) {
              rightInlineHtml += `<span class="isdou-t3-top-time">${escapeHtml(timeText)}</span>`;
            }
          } else if (!hasBottom && item.provider && PROVIDER_SVGS[item.provider]) {
            rightInlineHtml += `<span class="isdou-t3-provider-glyph">${PROVIDER_SVGS[item.provider]}</span>`;
          }

          innerHtml +=
            '<span class="isdou-t3-feed-main">' +
            `<span class="isdou-t3-feed-title">${escapeHtml(item.title)}</span>` +
            (rightInlineHtml ? `<span class="isdou-t3-feed-right-inline">${rightInlineHtml}</span>` : '') +
            '</span>';

          if (hasBottom) {
            const branchHtml = item.branch
              ? `<span class="isdou-t3-branch">${SVG_ICONS.branch}<span class="isdou-t3-branch-name">${escapeHtml(item.branch)}</span></span>`
              : '<span></span>';
            const prHtml = item.prNum ? `<span class="isdou-t3-pr">#${escapeHtml(item.prNum)}</span>` : '';
            const provHtml =
              item.provider && PROVIDER_SVGS[item.provider]
                ? `<span class="isdou-t3-provider-glyph">${PROVIDER_SVGS[item.provider]}</span>`
                : '';
            innerHtml +=
              '<span class="isdou-t3-card-bottom">' +
              `<span class="isdou-t3-bottom-left">${branchHtml}${prHtml}</span>` +
              provHtml +
              '</span>';
          }

          rowParts.push(
            `<div role="button" tabindex="0" class="isdou-t3-feed-card" data-isdou-feed-cid="${escapeHtml(item.cid)}" data-isdou-feed-pid="${escapeHtml(item.projectId || '')}" data-selected="${item.isSelected ? 'true' : 'false'}" data-isdou-state="${escapeHtml(item.state)}"${hasTop ? ' data-isdou-has-top="1"' : ''}>` +
              innerHtml +
              '</div>'
          );
        }

        const listSig = sigParts.join('\u0002');
        if (listEl.dataset.sig === listSig) return;
        listEl.dataset.sig = listSig;

        if (rowParts.length === 0) {
          const emptyMsg = feedFilter === 'attention' ? '暂无待处理或未读对话' : '暂无对话记录';
          listEl.innerHTML = `<div class="isdou-t3-feed-empty">${emptyMsg}</div>`;
          return;
        }
        if (remaining > 0) {
          rowParts.push(
            `<button type="button" class="isdou-t3-feed-more-btn" data-isdou-feed-action="load-more">显示更多（剩余 ${remaining} 条）</button>`
          );
        }
        listEl.innerHTML = rowParts.join('');
      }

      function onFeedShortcutKeydown(ev) {
        if (disposed || ev.defaultPrevented) return;
        if (ev.altKey && ev.shiftKey && !ev.metaKey && !ev.ctrlKey && ev.code === 'KeyR') {
          ev.preventDefault();
          ev.stopPropagation();
          toggleFeedMode();
        }
      }

      function resolveProjectFromContainer(containerEl) {
        if (!containerEl) return null;
        const hdr = containerEl.querySelector('[data-testid="project-header"]');
        const label =
          hdr?.getAttribute('data-project-label') ||
          hdr?.querySelector('.truncate')?.textContent?.trim() ||
          '';
        let projectId = '';
        let cur = getFiber(hdr || containerEl);
        let guard = 0;
        while (cur && guard++ < 14) {
          const p = cur.memoizedProps;
          if (p && typeof p.projectId === 'string' && p.projectId) {
            projectId = p.projectId;
            break;
          }
          cur = cur.return;
        }
        if (!projectId) {
          const dropHost = (hdr || containerEl).closest('[data-sidebar-section-drop-id]');
          projectId = dropHost?.getAttribute('data-sidebar-section-drop-id') || '';
        }
        if (!projectId && label) {
          const { pms } = resolveAppHandles();
          const rppMap = pms?.richProjectsProvider?.getState?.();
          if (rppMap instanceof Map) {
            for (const item of rppMap.values()) {
              if (item?.project?.name === label && item.project.id) {
                projectId = item.project.id;
                break;
              }
            }
          }
        }
        return projectId ? { id: projectId, name: label || projectId } : null;
      }

      function resolveProjectFromMenuLabel(labelledBy) {
        if (!labelledBy) return null;
        const triggerEl = document.getElementById(labelledBy);
        const container = triggerEl?.closest?.('[data-testid="project-header-container"]');
        if (!container) return null;
        const info = resolveProjectFromContainer(container);
        return info ? { id: info.id, name: info.name, triggerBtnId: labelledBy } : null;
      }

      function closeMenuEl(menuEl) {
        try {
          (menuEl || document).dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
          );
        } catch {}
      }

      function buildProjectMenuItem({ testId, iconSvg, labelText, projectId, onSelect }) {
        const item = document.createElement('div');
        item.setAttribute('role', 'menuitem');
        item.setAttribute('tabindex', '-1');
        item.setAttribute('data-testid', testId);
        item.setAttribute('data-ag-i18n-exclude', 'true');
        item.dataset.projectId = projectId;
        item.className =
          'agy-overlay-item group w-full pr-2 pl-2 [&:has(>svg:first-child)]:pl-1.5 text-left text-compact cursor-pointer data-[disabled]:cursor-not-allowed outline-none no-focus-ring transition-colors select-none flex items-center rounded-md py-1 gap-1.5 focus:bg-secondary focus:text-foreground data-[highlighted]:bg-secondary data-[highlighted]:text-foreground text-secondary-foreground';
        item.innerHTML = iconSvg + `<span class="truncate">${escapeHtml(labelText)}</span>`;
        item.addEventListener('mouseenter', () => item.setAttribute('data-highlighted', ''));
        item.addEventListener('mouseleave', () => item.removeAttribute('data-highlighted'));
        item.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          onSelect(item.closest('[role="menu"]'));
        });
        return item;
      }

      function injectIconItemsIntoOpenMenus() {
        if (disposed) return;
        const recentTarget =
          lastProjectMenuTarget && Date.now() - lastProjectMenuTarget.at <= 4000 ? lastProjectMenuTarget : null;
        const menus = document.querySelectorAll('[role="menu"]');
        for (const menu of menus) {
          const isProjectMenu = Boolean(
            menu.querySelector(
              '[data-testid="group-header-copy-item"], [data-testid="group-header-settings-item"], [data-testid="group-header-reveal-item"], [data-testid="group-header-delete-item"]'
            )
          );
          if (!isProjectMenu) continue;

          const labelledBy = menu.getAttribute('aria-labelledby') || '';
          let ctx = resolveProjectFromMenuLabel(labelledBy);
          if (!ctx && recentTarget) {
            if (!recentTarget.triggerBtnId || !labelledBy || recentTarget.triggerBtnId === labelledBy) {
              ctx = recentTarget;
            }
          }
          if (!ctx || !ctx.id) continue;

          const hasCustom = Boolean(getCustomIconForProject(ctx.id, ctx.name));
          const sig = `${ctx.id}|${hasCustom ? 1 : 0}`;
          const existingSet = menu.querySelector(`[data-testid="${ICON_SET_MENU_TESTID}"]`);
          const existingReset = menu.querySelector(`[data-testid="${ICON_RESET_MENU_TESTID}"]`);
          if (existingSet && existingSet.dataset.iconSig === sig && (!hasCustom || existingReset)) {
            continue;
          }
          if (existingSet) existingSet.remove();
          if (existingReset) existingReset.remove();

          const anchorItem =
            menu.querySelector('[data-testid="isdou-project-hide-item"]') ||
            menu.querySelector('[data-testid="group-header-delete-item"]');

          const setItem = buildProjectMenuItem({
            testId: ICON_SET_MENU_TESTID,
            iconSvg: SVG_ICONS.imageIcon,
            labelText: hasCustom ? '更换图标' : '自定义图标',
            projectId: ctx.id,
            onSelect: (menuEl) => {
              // 必须在同步用户手势回调内触发文件选择器，避免被浏览器的用户激活策略拦截
              pickIconForProject(ctx.id, ctx.name);
              closeMenuEl(menuEl);
            }
          });
          setItem.dataset.iconSig = sig;

          if (anchorItem && anchorItem.parentElement === menu) {
            menu.insertBefore(setItem, anchorItem);
          } else {
            menu.appendChild(setItem);
          }

          if (hasCustom) {
            const resetItem = buildProjectMenuItem({
              testId: ICON_RESET_MENU_TESTID,
              iconSvg: SVG_ICONS.rotateCcw,
              labelText: '恢复默认图标',
              projectId: ctx.id,
              onSelect: (menuEl) => {
                closeMenuEl(menuEl);
                clearCustomIcon(ctx.id, ctx.name);
              }
            });
            resetItem.dataset.iconSig = sig;
            if (anchorItem && anchorItem.parentElement === menu) {
              menu.insertBefore(resetItem, anchorItem);
            } else {
              menu.appendChild(resetItem);
            }
          }
        }
      }

      function onCaptureProjectMenuTrigger(ev) {
        const target = ev.target;
        if (!target || typeof target.closest !== 'function') return;
        const container = target.closest('[data-testid="project-header-container"]');
        if (!container) return;
        const info = resolveProjectFromContainer(container);
        if (!info) return;
        const triggerBtn = target.closest('button[aria-haspopup="menu"]');
        lastProjectMenuTarget = {
          id: info.id,
          name: info.name,
          triggerBtnId: triggerBtn?.id || '',
          at: Date.now()
        };
        setTimeout(() => injectIconItemsIntoOpenMenus(), 0);
      }

      function onAltClickProjectIcon(ev) {
        if (!ev.altKey || ev.button !== 0) return;
        const target = ev.target;
        if (!target || typeof target.closest !== 'function') return;
        const iconHost = target.closest('[data-testid="project-header-icon"]');
        if (!iconHost) return;
        const container = iconHost.closest('[data-testid="project-header-container"]');
        const info = resolveProjectFromContainer(container);
        if (!info) return;
        ev.preventDefault();
        ev.stopPropagation();
        pickIconForProject(info.id, info.name);
      }

      function onStorageSync(ev) {
        if (
          ev &&
          ev.key &&
          ev.key !== ICON_STORAGE_KEY &&
          ev.key !== FEED_ACK_STORAGE_KEY &&
          ev.key !== PROVIDER_CACHE_STORAGE_KEY
        ) {
          return;
        }
        if (!ev || !ev.key || ev.key === ICON_STORAGE_KEY) readCustomIconMap(true);
        if (!ev || !ev.key || ev.key === FEED_ACK_STORAGE_KEY) readFeedAckMap(true);
        if (!ev || !ev.key || ev.key === PROVIDER_CACHE_STORAGE_KEY) readProviderCacheMap(true);
        scheduleSync();
      }

      function attachScrollListener(sidebarEl) {
        const scroller = sidebarEl?.querySelector('[data-testid="conversation-list-sidebar"]');
        if (scroller && scroller !== scrollElRef) {
          if (scrollElRef) scrollElRef.removeEventListener('scroll', scheduleSync);
          scrollElRef = scroller;
          scrollElRef.addEventListener('scroll', scheduleSync, { passive: true });
        }
      }

      function syncAll() {
        syncRaf = 0;
        syncTimer = 0;
        if (disposed) return;

        document.documentElement.setAttribute(BODY_ATTR, '1');
        document.documentElement.setAttribute(LAYOUT_ATTR, SIDEBAR_LAYOUT);
        if (document.body) {
          document.body.setAttribute(BODY_ATTR, '1');
          document.body.setAttribute(LAYOUT_ATTR, SIDEBAR_LAYOUT);
        }

        ensureIconRail();

        const sidebarEl = findConversationSidebar();
        document.querySelectorAll(`.bg-sidebar[${SIDEBAR_CONV_ATTR}="1"]`).forEach((el) => {
          if (el !== sidebarEl) {
            el.removeAttribute(SIDEBAR_CONV_ATTR);
            el.removeAttribute(FEED_MODE_ATTR);
          }
        });
        if (!sidebarEl) {
          const strayHdr = document.getElementById(HEADER_ID);
          if (strayHdr && !isConversationSidebarStructure(strayHdr.parentElement)) strayHdr.remove();
          const strayFeed = document.getElementById(FEED_PANEL_ID);
          if (strayFeed && !isConversationSidebarStructure(strayFeed.parentElement)) strayFeed.remove();
          const strayFooter = document.getElementById(FOOTER_ID);
          if (strayFooter && !isConversationSidebarStructure(strayFooter.parentElement)) strayFooter.remove();
          const strayAcct = document.getElementById(ACCOUNT_BAR_ID);
          if (strayAcct && !isConversationSidebarStructure(strayAcct.parentElement)) {
            strayAcct.remove();
            closeAccountPopover();
          }
          return;
        }
        sidebarEl.setAttribute(SIDEBAR_CONV_ATTR, '1');

        ensureSidebarHeader(sidebarEl);
        const footerEl = ensureSidebarFooter(sidebarEl);
        ensureSidebarAccountBar(sidebarEl, footerEl);
        attachScrollListener(sidebarEl);
        injectIconItemsIntoOpenMenus();

        const snap = buildMetadataSnapshot();
        const bgApprovals = snap.feedModel.attentionItems.filter(
          (it) => !it.isSelected && (it.state === 'approval' || it.state === 'input')
        );
        const firstApproval = bgApprovals[0] || null;
        const activeFeedItem = snap.feedModel.allItems.find((it) => it.isSelected) || null;
        const activeIconRec = activeFeedItem
          ? getCustomIconForProject(activeFeedItem.projectId || activeFeedItem.project?.id || '', activeFeedItem.project?.name || '')
          : null;
        window.__isdouSidebarAttention = {
          approvalCount: snap.feedModel.approvalCount,
          bgApprovalCount: bgApprovals.length,
          unreadDoneCount: snap.feedModel.unreadDoneCount,
          bgWorkingCount: snap.feedModel.bgWorkingCount,
          activeSession: snap.activeCid
            ? {
                cid: snap.activeCid,
                projectId: activeFeedItem?.projectId || getActiveUrlProjectId() || '',
                title: activeFeedItem?.title || '刚才的对话',
                projectName: activeFeedItem?.project?.name || '',
                projectMono: activeFeedItem?.project?.mono || '',
                projectTone: activeFeedItem?.project?.tone || 'blue',
                projectIconUrl: activeIconRec?.dataUrl || ''
              }
            : null,
          approvals: bgApprovals.map((it) => {
            const rawSum = snap.sums?.[it.cid] || null;
            const pid = it.projectId || it.project?.id || '';
            const iconRec = it.project ? getCustomIconForProject(pid, it.project.name || '') : null;
            return {
              cid: it.cid,
              projectId: it.projectId || '',
              title: it.title || '待确认对话',
              state: it.state,
              updatedAtMs: it.updatedAtMs || 0,
              openCardCount: Number(rawSum?.openCardCount || 0),
              waitingSteps: Array.isArray(rawSum?.waitingSteps) ? rawSum.waitingSteps : [],
              trajectoryId: String(rawSum?.trajectoryId || it.cid || ''),
              project: it.project
                ? {
                    id: it.project.id || pid,
                    name: it.project.name || '',
                    mono: it.project.mono || '',
                    cjk: Boolean(it.project.cjk),
                    tone: it.project.tone || 'blue',
                    iconUrl: iconRec?.dataUrl || ''
                  }
                : null
            };
          }),
          firstApproval: firstApproval
            ? {
                cid: firstApproval.cid,
                projectId: firstApproval.projectId || '',
                title: firstApproval.title || '待确认对话'
              }
            : null,
          getSummary: (cid) => (cid && snap.sums ? snap.sums[cid] || null : null),
          getHandles: () => resolveAppHandles(),
          navigate: navigateToFeedConversation
        };
        if (typeof window.__isdouApprovalBar?.sync === 'function') {
          try {
            window.__isdouApprovalBar.sync();
          } catch {}
        }
        syncHeaderFeedButton(snap);
        syncFeedPanel(sidebarEl, snap);

        if (feedMode !== 'recent') {
          const projBtns = sidebarEl.querySelectorAll('button[data-testid="project-header"]');
          for (const btn of projBtns) {
            syncProjectHeader(btn, snap);
          }
          const convRows = sidebarEl.querySelectorAll('[data-testid="conversation-row-sidebar"]');
          for (const row of convRows) {
            syncConversationRow(row, snap);
          }
        }
      }

      function scheduleSync() {
        if (disposed || syncRaf || syncTimer) return;
        syncRaf = setTimeout(() => {
          syncRaf = 0;
          syncAll();
        }, 16);
      }

      function scheduleDelayedSync() {
        if (disposed || syncTimer) return;
        syncTimer = setTimeout(() => {
          syncTimer = 0;
          scheduleSync();
        }, 60);
      }

      function ensureStoreSubscribed() {
        if (storeUnsub) return true;
        const { store } = resolveAppHandles();
        if (!store || typeof store.subscribe !== 'function') return false;
        storeUnsub = store.subscribe(() => {
          scheduleDelayedSync();
        });
        return true;
      }

      function mountObservers() {
        if (disposed) return;
        document.documentElement.setAttribute(BODY_ATTR, '1');
        if (document.body) {
          document.body.setAttribute(BODY_ATTR, '1');
        }
        if (typeof MutationObserver !== 'undefined' && document.body && !bodyObs) {
          bodyObs = new MutationObserver((mutations) => {
            for (const m of mutations) {
              const target = m.target;
              if (target && target.nodeType === 1) {
                if (
                  target.id === HEADER_ID ||
                  target.id === FEED_PANEL_ID ||
                  target.id === FOOTER_ID ||
                  target.id === ACCOUNT_BAR_ID ||
                  target.id === ACCOUNT_POPOVER_ID ||
                  target.id === ICON_INPUT_ID ||
                  target.id === TOAST_ID ||
                  target.id === 'isdou-skilldex-backdrop' ||
                  target.id === 'isdou-wtc-backdrop' ||
                  target.id === 'isdou-projectboard-backdrop' ||
                  target.id === 'isdou-projectboard-sidebar-row' ||
                  target.closest?.(
                    `#${HEADER_ID}, #${FEED_PANEL_ID}, #${FOOTER_ID}, #${ACCOUNT_BAR_ID}, #${ACCOUNT_POPOVER_ID}, #${ICON_INPUT_ID}, #${TOAST_ID}, #isdou-skilldex-backdrop, #isdou-wtc-backdrop, #isdou-projectboard-backdrop, #isdou-projectboard-sidebar-row, [data-testid="${ICON_SET_MENU_TESTID}"], [data-testid="${ICON_RESET_MENU_TESTID}"], .isdou-t3-card-top, .isdou-t3-card-bottom, .isdou-t3-inline-meta, .isdou-t3-proj-trailing`
                  )
                ) {
                  continue;
                }
              }
              injectIconItemsIntoOpenMenus();
              scheduleSync();
              break;
            }
          });
          bodyObs.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['aria-expanded', 'data-selected', 'data-cascade-id']
          });
        }
        ensureStoreSubscribed();
        syncAll();
      }

      document.addEventListener('pointerdown', onCaptureProjectMenuTrigger, true);
      document.addEventListener('pointerdown', onAccountPopoverOutsidePointer, true);
      document.addEventListener('contextmenu', onCaptureProjectMenuTrigger, true);
      document.addEventListener('click', onAltClickProjectIcon, true);
      document.addEventListener('keydown', onFeedShortcutKeydown, true);
      document.addEventListener('keydown', onAccountPopoverKeydown, true);
      window.addEventListener('popstate', scheduleSync);
      window.addEventListener('storage', onStorageSync);
      window.addEventListener('isdou:account-switched', onAccountSwitchedEvent);
      window.addEventListener('isdou:account-snapshots-updated', onAccountSwitchedEvent);
      window.addEventListener('isdou:api-key-mode-updated', onAccountSwitchedEvent);
      window.addEventListener('resize', positionAccountPopover);

      window.__isdouProjectIcons = {
        pickIconForProject,
        setIconFromFile,
        setIconDataUrl: (projectId, dataUrl, projectName = '', opaque = false) =>
          setCustomIconRecord(projectId, { dataUrl, opaque }, projectName),
        clearIcon: clearCustomIcon,
        getIconMap: () => Object.assign({}, readCustomIconMap(true))
      };

      window.__isdouRememberConvProvider = (cid, providerOrModel) => rememberConvProvider(cid, providerOrModel, true);

      window.__isdouActivityFeed = {
        getMode: () => feedMode,
        setMode: (mode, opts) => setFeedMode(mode, opts),
        toggle: toggleFeedMode,
        getFilter: () => feedFilter,
        setFilter: setFeedFilter,
        markAllRead: markAllFeedRead,
        getSnapshot: () => lastFeedModelRef
      };

      document.documentElement.setAttribute(BODY_ATTR, '1');
      if (document.body) {
        mountObservers();
      } else {
        window.addEventListener('DOMContentLoaded', mountObservers, { once: true });
      }

      let initTries = 0;
      initPollTimer = setInterval(() => {
        initTries++;
        const ok = ensureStoreSubscribed();
        if (document.body && !bodyObs) mountObservers();
        syncAll();
        if ((ok && findConversationSidebar()) || initTries > 40) {
          clearInterval(initPollTimer);
          initPollTimer = 0;
        }
      }, 200);

      window.__ag_cleanup_fns.push(() => {
        disposed = true;
        window.removeEventListener('DOMContentLoaded', mountObservers);
        document.removeEventListener('pointerdown', onCaptureProjectMenuTrigger, true);
        document.removeEventListener('pointerdown', onAccountPopoverOutsidePointer, true);
        document.removeEventListener('contextmenu', onCaptureProjectMenuTrigger, true);
        document.removeEventListener('click', onAltClickProjectIcon, true);
        document.removeEventListener('keydown', onFeedShortcutKeydown, true);
        document.removeEventListener('keydown', onAccountPopoverKeydown, true);
        window.removeEventListener('popstate', scheduleSync);
        window.removeEventListener('storage', onStorageSync);
        window.removeEventListener('isdou:account-switched', onAccountSwitchedEvent);
        window.removeEventListener('isdou:account-snapshots-updated', onAccountSwitchedEvent);
        window.removeEventListener('isdou:api-key-mode-updated', onAccountSwitchedEvent);
        window.removeEventListener('resize', positionAccountPopover);
        if (bodyObs) bodyObs.disconnect();
        if (storeUnsub) {
          try {
            storeUnsub();
          } catch {}
        }
        if (scrollElRef) scrollElRef.removeEventListener('scroll', scheduleSync);
        if (syncRaf) clearTimeout(syncRaf);
        if (syncTimer) clearTimeout(syncTimer);
        if (initPollTimer) clearInterval(initPollTimer);
        if (toastTimer) clearTimeout(toastTimer);
        if (providerCacheFlushTimer) flushProviderCacheNow();
        if (activeMenuAnchorRestore) activeMenuAnchorRestore();
        document
          .querySelectorAll(`[${SIDEBAR_CONV_ATTR}], [${FEED_MODE_ATTR}]`)
          .forEach((el) => {
            el.removeAttribute(SIDEBAR_CONV_ATTR);
            el.removeAttribute(FEED_MODE_ATTR);
          });
        document.documentElement.removeAttribute(BODY_ATTR);
        document.documentElement.removeAttribute(LAYOUT_ATTR);
        document.documentElement.removeAttribute(FEED_MODE_ATTR);
        if (document.body) {
          document.body.removeAttribute(BODY_ATTR);
          document.body.removeAttribute(LAYOUT_ATTR);
          document.body.removeAttribute(FEED_MODE_ATTR);
        }
        document.getElementById(RAIL_ID)?.remove();
        document.getElementById(RAIL_MORE_POP_ID)?.remove();
        document.getElementById(HEADER_ID)?.remove();
        document.getElementById(FEED_PANEL_ID)?.remove();
        document.getElementById(ACCOUNT_BAR_ID)?.remove();
        document.getElementById(ACCOUNT_POPOVER_ID)?.remove();
        document.getElementById(FOOTER_ID)?.remove();
        document.getElementById(ICON_INPUT_ID)?.remove();
        document
          .querySelectorAll(`[data-testid="${ICON_SET_MENU_TESTID}"], [data-testid="${ICON_RESET_MENU_TESTID}"]`)
          .forEach((el) => el.remove());
        document
          .querySelectorAll('.isdou-t3-proj-trailing, .isdou-t3-card-top, .isdou-t3-card-bottom, .isdou-t3-inline-meta')
          .forEach((el) => el.remove());
        document
          .querySelectorAll(
            '[data-isdou-mono], [data-isdou-cjk], [data-isdou-tone], [data-isdou-custom-icon], [data-isdou-opaque], [data-isdou-count], [data-isdou-dot], [data-isdou-state], [data-isdou-has-top], [data-isdou-sig]'
          )
          .forEach((el) => {
            el.removeAttribute('data-isdou-mono');
            el.removeAttribute('data-isdou-cjk');
            el.removeAttribute('data-isdou-tone');
            el.removeAttribute('data-isdou-custom-icon');
            el.removeAttribute('data-isdou-opaque');
            el.style.removeProperty('--isdou-custom-icon');
            el.removeAttribute('data-isdou-count');
            el.removeAttribute('data-isdou-dot');
            el.removeAttribute('data-isdou-state');
            el.removeAttribute('data-isdou-has-top');
            el.removeAttribute('data-isdou-sig');
          });
        if (window.__isdouProjectIcons) {
          delete window.__isdouProjectIcons;
        }
        if (window.__isdouActivityFeed) {
          delete window.__isdouActivityFeed;
        }
        if (window.__isdouRememberConvProvider) {
          delete window.__isdouRememberConvProvider;
        }
        delete window.__isdouSidebarAttention;
        registeredSidebarTools.clear();
        if (window.__isdouSidebarTools) {
          delete window.__isdouSidebarTools;
        }
        if (window.__isdouThemeUpdater) {
          delete window.__isdouThemeUpdater;
        }
        delete window.__ag_on_update_response;
      });
    })();
  }
