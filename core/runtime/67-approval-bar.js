/**
 * Part 67: 后台任务原地审批悬浮条与一键返航（Background Approval Bar & Peek-Back）
 *
 * - 紧贴主工作区输入框正上方、与像素小豆伴侣智能避让联动，不断当前会话心流
 * - 防盲批硬护栏：仅当解析出完整可读的操作摘要 + 步骤定位 + 宿主原生安全审批接口时才开放「批准 / 拒绝」；
 *   遇到复杂问答卡 (openCardCount) 或读不到完整待审详情的步骤自动降级为「去处理 ↗」
 * - 跳去处理后台审批时自动记录来源对话，呈现「← 回到刚才对话」一键返航胶囊（支持 ⌥⇧← 快捷键与多条连刷）
 *
 * 顶部纯辅助函数无 DOM 依赖，便于单元测试直接校验防盲批与定位算法。
 */
  function extractPendingApprovalDetail(item, rawSummary = null) {
    const src = item && typeof item === 'object' ? item : {};
    const sum = rawSummary && typeof rawSummary === 'object' ? rawSummary : null;
    const waitingSteps = Array.isArray(src.waitingSteps) && src.waitingSteps.length > 0
      ? src.waitingSteps
      : Array.isArray(sum?.waitingSteps)
        ? sum.waitingSteps
        : [];
    const openCardCount = Math.max(0, Number(src.openCardCount ?? sum?.openCardCount ?? 0) || 0);
    const trajectoryId = String(src.trajectoryId || sum?.trajectoryId || src.cid || '').trim();

    if (waitingSteps.length === 0) {
      return {
        kind: openCardCount > 0 || src.state === 'input' ? 'input' : 'approval',
        categoryLabel: openCardCount > 0 || src.state === 'input' ? '待输入' : '待确认',
        actionText: openCardCount > 0 || src.state === 'input' ? '等待你的选择或补充回复' : '',
        fullText: openCardCount > 0 || src.state === 'input' ? '该后台对话有卡片等待用户输入或选择' : '',
        isCode: false,
        hasReadableAction: false,
        hasStepRef: false,
        stepIndex: -1,
        stepId: '',
        trajectoryId,
        rawStep: null
      };
    }

    const step = waitingSteps[0] && typeof waitingSteps[0] === 'object' ? waitingSteps[0] : {};
    const rawIdx =
      step.stepIndex !== undefined
        ? step.stepIndex
        : step.index !== undefined
          ? step.index
          : step.step_index !== undefined
            ? step.step_index
            : -1;
    const stepIndex = Number.isInteger(Number(rawIdx)) && Number(rawIdx) >= 0 ? Number(rawIdx) : -1;
    const stepId = String(step.id || step.stepId || step.step_id || '').trim();
    const hasStepRef = stepIndex >= 0 || Boolean(stepId);

    const pickFirstText = (candidates) => {
      for (const c of candidates) {
        if (typeof c === 'string') {
          const t = c.replace(/\s+/g, ' ').trim();
          if (t) return t;
        }
      }
      return '';
    };

    const cmdText = pickFirstText([
      step.runCommand?.commandLine,
      step.runCommand?.command,
      step.run_command?.command_line,
      step.commandLine,
      step.command,
      step.cmd,
      step.shellCommand
    ]);
    if (cmdText) {
      return {
        kind: 'command',
        categoryLabel: '命令确认',
        actionText: cmdText.length > 92 ? cmdText.slice(0, 91) + '…' : cmdText,
        fullText: cmdText,
        isCode: true,
        hasReadableAction: true,
        hasStepRef,
        stepIndex,
        stepId,
        trajectoryId,
        rawStep: step
      };
    }

    const toolName = pickFirstText([
      step.toolName,
      step.tool_name,
      step.mcpToolName,
      step.mcp?.toolName,
      step.actionName,
      step.permissionName
    ]);
    const targetText = pickFirstText([
      step.filePath,
      step.path,
      step.targetPath,
      step.url,
      step.origin,
      step.summary,
      step.description,
      step.title,
      step.message,
      step.prompt
    ]);
    const combinedTool = toolName && targetText && !targetText.includes(toolName)
      ? `${toolName}: ${targetText}`
      : toolName || targetText;

    if (combinedTool) {
      return {
        kind: 'tool',
        categoryLabel: toolName ? '工具确认' : '操作确认',
        actionText: combinedTool.length > 92 ? combinedTool.slice(0, 91) + '…' : combinedTool,
        fullText: combinedTool,
        isCode: Boolean(toolName && !targetText),
        hasReadableAction: true,
        hasStepRef,
        stepIndex,
        stepId,
        trajectoryId,
        rawStep: step
      };
    }

    return {
      kind: 'approval',
      categoryLabel: '待确认',
      actionText: waitingSteps.length > 1 ? `有 ${waitingSteps.length} 项待确认操作` : '有操作等待确认',
      fullText: '未暴露具体操作详情，请切至该对话核对后再确认',
      isCode: false,
      hasReadableAction: false,
      hasStepRef,
      stepIndex,
      stepId,
      trajectoryId,
      rawStep: step
    };
  }

  function detectInlineApprovalCapability(client) {
    if (!client || typeof client !== 'object') {
      return { supported: false, method: '' };
    }
    if (typeof client.handleCascadeUserInteraction === 'function') {
      return { supported: true, method: 'handleCascadeUserInteraction' };
    }
    if (typeof client.respondToStepInteraction === 'function') {
      return { supported: true, method: 'respondToStepInteraction' };
    }
    return { supported: false, method: '' };
  }

  function resolveApprovalActionMode({ detail = null, capability = null, downgraded = false } = {}) {
    if (downgraded || !detail || !capability || !capability.supported) return 'jump';
    if (detail.kind === 'input') return 'jump';
    // 防盲批：仅当既解析出可读的具体命令/工具动作，又具备明确步骤定位时才允许原地审批
    if (!detail.hasReadableAction || !detail.hasStepRef) return 'jump';
    return 'inline';
  }

  function computeApprovalBarGeometry({
    composerRect = null,
    companionRect = null,
    viewportWidth = 1280,
    barHeight = 36
  } = {}) {
    if (!composerRect || composerRect.width < 220) {
      return { visible: false, left: 0, top: 0, width: 0 };
    }
    const PAD = 6;
    const GAP_COMPANION = 8;
    let left = composerRect.left + PAD;
    let right = composerRect.right - PAD;

    // 与像素小豆智能错位避让：小豆站在右侧时右侧缩让，小豆站在左侧时左侧缩让
    if (companionRect && companionRect.width > 0 && companionRect.height > 0) {
      const compCenterX = composerRect.left + composerRect.width / 2;
      const petCenterX = companionRect.left + companionRect.width / 2;
      if (petCenterX >= compCenterX) {
        const safeRight = Math.min(right, companionRect.left - GAP_COMPANION);
        if (safeRight - left >= 260) {
          right = safeRight;
        }
      } else {
        const safeLeft = Math.max(left, companionRect.right + GAP_COMPANION);
        if (right - safeLeft >= 260) {
          left = safeLeft;
        }
      }
    }

    const maxW = Math.max(240, Math.min(viewportWidth - 24, right - left));
    const clampedLeft = Math.max(12, Math.min(left, viewportWidth - maxW - 12));
    const top = Math.max(10, Math.round(composerRect.top - barHeight - 8));
    return {
      visible: true,
      left: Math.round(clampedLeft),
      top,
      width: Math.round(maxW)
    };
  }

  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.approvalBar !== false) {
    (() => {
      const BAR_ID = 'isdou-approval-bar';
      const TOAST_ID = 'isdou-drop-toast';
      const RETURN_STORAGE_KEY = 'isdou.approvalReturnV1';
      const RETURN_MAX_AGE_MS = 15 * 60 * 1000;

      let disposed = false;
      let barEl = null;
      let pollTimer = 0;
      let layoutRaf = 0;
      let domObs = null;
      let toastTimer = 0;

      let selectedIdx = 0;
      let collapsedSig = '';
      let isCollapsed = false;
      let isSubmitting = false;
      let downgradedCids = new Set();
      let lastRenderSig = '';
      let returnAnchor = null;

      function esc(str) {
        return String(str == null ? '' : str)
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
        toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2600);
      }

      function loadReturnAnchor() {
        try {
          const raw = sessionStorage.getItem(RETURN_STORAGE_KEY);
          if (!raw) return null;
          const parsed = JSON.parse(raw);
          if (!parsed || !parsed.cid || Date.now() - Number(parsed.at || 0) > RETURN_MAX_AGE_MS) {
            sessionStorage.removeItem(RETURN_STORAGE_KEY);
            return null;
          }
          return parsed;
        } catch {
          return null;
        }
      }

      function saveReturnAnchor(anchor) {
        returnAnchor = anchor;
        try {
          if (anchor) sessionStorage.setItem(RETURN_STORAGE_KEY, JSON.stringify(anchor));
          else sessionStorage.removeItem(RETURN_STORAGE_KEY);
        } catch {}
      }

      function hasBlockingModalOpen() {
        if (document.querySelector('.settings-modal-container')) return true;
        for (const id of [
          'isdou-modmgr-backdrop',
          'isdou-skilldex-backdrop',
          'isdou-wtc-backdrop',
          'isdou-assetlib-backdrop',
          'isdou-assetlib-lightbox'
        ]) {
          const el = document.getElementById(id);
          if (el && el.getAttribute('data-open') === 'true') return true;
        }
        return false;
      }

      function findPrimaryComposerAnchor() {
        const candidates = document.querySelectorAll(
          '.surface-composer-card, [id="antigravity.agentSidePanelInputBox"]'
        );
        let best = null;
        let bestScore = 0;
        for (let i = 0; i < candidates.length; i++) {
          const el = candidates[i];
          if (!el.isConnected) continue;
          const rect = el.getBoundingClientRect();
          if (rect.width < 220 || rect.height < 34) continue;
          if (rect.bottom <= 0 || rect.top >= window.innerHeight) continue;
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
          const isCard = el.classList.contains('surface-composer-card') ? 10000 : 0;
          const score = isCard + rect.width;
          if (score > bestScore) {
            bestScore = score;
            best = el;
          }
        }
        return best;
      }

      function ensureBarDom() {
        if (barEl && barEl.isConnected) return barEl;
        if (!document.body) return null;
        document.getElementById(BAR_ID)?.remove();
        barEl = document.createElement('div');
        barEl.id = BAR_ID;
        barEl.setAttribute('data-ag-i18n-exclude', 'true');
        barEl.setAttribute('role', 'region');
        barEl.setAttribute('aria-label', '后台待审批与返航');
        barEl.hidden = true;
        document.body.appendChild(barEl);
        return barEl;
      }

      function getAttentionState() {
        const attn = window.__isdouSidebarAttention || null;
        const approvals = Array.isArray(attn?.approvals) ? attn.approvals : [];
        const activeSession = attn?.activeSession || null;
        const handles = typeof attn?.getHandles === 'function' ? attn.getHandles() : null;
        return { attn, approvals, activeSession, handles };
      }

      function renderProjectBadge(proj) {
        if (!proj) return '';
        if (proj.iconUrl) {
          return `<span class="isdou-apb-proj is-icon" title="${esc(proj.name || '')}"><img src="${esc(proj.iconUrl)}" alt="" width="15" height="15" /></span>`;
        }
        const label = proj.mono || (proj.name ? proj.name.slice(0, 2).toUpperCase() : '');
        if (!label) return '';
        return `<span class="isdou-apb-proj" data-tone="${esc(proj.tone || 'blue')}" title="${esc(proj.name || '')}">${esc(label)}</span>`;
      }

      async function invokeInlineDecision(item, detail, decision) {
        if (isSubmitting) return;
        const { attn, handles } = getAttentionState();
        const client = handles?.gC || null;
        const cap = detectInlineApprovalCapability(client);
        if (!cap.supported) {
          downgradedCids.add(item.cid);
          showToast('当前版本暂不支持原地审批，已切换为直达处理', 'info');
          syncApprovalBar(true);
          return;
        }
        isSubmitting = true;
        syncApprovalBar(true);
        try {
          const approved = decision === 'approve';
          const interaction =
            detail.kind === 'command'
              ? {
                  trajectoryId: detail.trajectoryId || item.cid,
                  stepIndex: detail.stepIndex >= 0 ? detail.stepIndex : undefined,
                  runCommand: {
                    confirm: approved,
                    proposedCommandLine: detail.fullText,
                    submittedCommandLine: detail.fullText
                  }
                }
              : {
                  trajectoryId: detail.trajectoryId || item.cid,
                  stepIndex: detail.stepIndex >= 0 ? detail.stepIndex : undefined,
                  confirm: approved,
                  approved
                };

          if (cap.method === 'handleCascadeUserInteraction') {
            await client.handleCascadeUserInteraction({
              cascadeId: item.cid,
              interaction
            });
          } else {
            await client.respondToStepInteraction({
              cascadeId: item.cid,
              stepId: detail.stepId || undefined,
              stepIndex: detail.stepIndex >= 0 ? detail.stepIndex : undefined,
              approved
            });
          }
          showToast(approved ? `已批准「${item.title}」的待确认操作` : `已拒绝「${item.title}」的待确认操作`, approved ? 'ok' : 'info');
          if (typeof attn?.navigate === 'function') {
            // 留在本会话，仅触发刷新
          }
        } catch (err) {
          downgradedCids.add(item.cid);
          showToast('原生审批接口不兼容，请点「去处理」在目标对话确认', 'warn');
        } finally {
          isSubmitting = false;
          syncApprovalBar(true);
          if (typeof window.__isdouCompanion?.refresh === 'function') {
            window.__isdouCompanion.refresh();
          }
        }
      }

      function jumpToApproval(item) {
        const { attn, activeSession } = getAttentionState();
        if (!item || typeof attn?.navigate !== 'function') return;
        // 首次从工作会话离开去处理审批时记录返航锚点；连刷多条审批时保留最初的来源会话
        if (activeSession?.cid && activeSession.cid !== item.cid && !returnAnchor) {
          saveReturnAnchor({
            cid: activeSession.cid,
            projectId: activeSession.projectId || '',
            title: activeSession.title || '刚才的对话',
            project: activeSession.projectName
              ? {
                  name: activeSession.projectName,
                  mono: activeSession.projectMono,
                  tone: activeSession.projectTone,
                  iconUrl: activeSession.projectIconUrl
                }
              : null,
            at: Date.now()
          });
        }
        attn.navigate(item.cid, item.projectId || '');
        setTimeout(() => {
          if (!disposed) syncApprovalBar(true);
        }, 120);
      }

      function returnToOriginSession() {
        const { attn } = getAttentionState();
        if (!returnAnchor || !returnAnchor.cid || typeof attn?.navigate !== 'function') return false;
        const target = returnAnchor;
        saveReturnAnchor(null);
        attn.navigate(target.cid, target.projectId || '');
        showToast(`已回到「${target.title}」`, 'ok');
        setTimeout(() => {
          if (!disposed) syncApprovalBar(true);
        }, 120);
        return true;
      }

      function positionBar() {
        if (!barEl || barEl.hidden) return;
        const composer = findPrimaryComposerAnchor();
        if (!composer || hasBlockingModalOpen()) {
          barEl.hidden = true;
          return;
        }
        const compRect = composer.getBoundingClientRect();
        const petRect = typeof window.__isdouCompanion?.getActorRect === 'function'
          ? window.__isdouCompanion.getActorRect()
          : null;
        const barH = barEl.offsetHeight || 36;
        const geo = computeApprovalBarGeometry({
          composerRect: compRect,
          companionRect: petRect,
          viewportWidth: window.innerWidth,
          barHeight: barH
        });
        if (!geo.visible) {
          barEl.hidden = true;
          return;
        }
        barEl.style.left = `${geo.left}px`;
        barEl.style.top = `${geo.top}px`;
        barEl.style.width = `${geo.width}px`;
      }

      function schedulePosition() {
        if (disposed || layoutRaf) return;
        layoutRaf = requestAnimationFrame(() => {
          layoutRaf = 0;
          positionBar();
        });
      }

      function syncApprovalBar(force = false) {
        if (disposed) return;
        const el = ensureBarDom();
        if (!el) return;

        if (hasBlockingModalOpen() || !findPrimaryComposerAnchor()) {
          if (!el.hidden) el.hidden = true;
          return;
        }

        const { attn, approvals, activeSession, handles } = getAttentionState();

        // 若已经回到原会话，自动清除返航锚点
        if (returnAnchor && activeSession?.cid && activeSession.cid === returnAnchor.cid) {
          saveReturnAnchor(null);
        }
        if (returnAnchor && Date.now() - Number(returnAnchor.at || 0) > RETURN_MAX_AGE_MS) {
          saveReturnAnchor(null);
        }

        const queueSig = approvals.map((a) => `${a.cid}:${a.state}:${a.waitingSteps?.length || 0}`).join('|');
        if (queueSig !== collapsedSig && approvals.length > 0) {
          // 有新的后台待审进入时自动重新唤醒悬浮条
          if (isCollapsed && approvals.some((a) => !collapsedSig.includes(a.cid))) {
            isCollapsed = false;
          }
        }
        if (approvals.length === 0) {
          isCollapsed = false;
          collapsedSig = '';
        }

        const showApprovalMode = approvals.length > 0 && !isCollapsed;
        const showReturnMode = !showApprovalMode && Boolean(returnAnchor && returnAnchor.cid);

        if (!showApprovalMode && !showReturnMode) {
          if (!el.hidden) {
            el.hidden = true;
            lastRenderSig = '';
            window.__isdouCompanion?.refresh?.();
          }
          return;
        }

        if (showReturnMode) {
          const nextPending = approvals[0] || null;
          const sig = `return|${isIsdouZhUI() ? 'zh' : 'en'}|${returnAnchor.cid}|${returnAnchor.title}|${approvals.length}`;
          if (force || sig !== lastRenderSig || el.hidden) {
            lastRenderSig = sig;
            el.setAttribute('data-mode', 'return');
            el.innerHTML =
              `<div class="isdou-apb-main">` +
              `<button type="button" class="isdou-apb-btn is-primary" data-apb-act="return" title="${esc(isdouText('快捷键 ⌥⇧←', 'Shortcut ⌥⇧←'))}">${esc(isdouText('← 回到刚才对话', '← Return to session'))}</button>` +
              `${renderProjectBadge(returnAnchor.project)}` +
              `<span class="isdou-apb-title">${esc(returnAnchor.title)}</span>` +
              `</div>` +
              `<div class="isdou-apb-actions">` +
              (nextPending
                ? `<button type="button" class="isdou-apb-btn" data-apb-act="jump-next">${esc(isdouText(`下一条待确认 (${approvals.length}) →`, `Next pending (${approvals.length}) →`))}</button>`
                : '') +
              `<button type="button" class="isdou-apb-close" data-apb-act="dismiss-return" title="${esc(isdouText('关闭返航提示', 'Dismiss return bar'))}" aria-label="${esc(isdouText('关闭返航提示', 'Dismiss return bar'))}">×</button>` +
              `</div>`;

            el.querySelector('[data-apb-act="return"]')?.addEventListener('click', () => returnToOriginSession());
            el.querySelector('[data-apb-act="jump-next"]')?.addEventListener('click', () => {
              if (nextPending) jumpToApproval(nextPending);
            });
            el.querySelector('[data-apb-act="dismiss-return"]')?.addEventListener('click', () => {
              saveReturnAnchor(null);
              syncApprovalBar(true);
            });
          }
          el.hidden = false;
          positionBar();
          return;
        }

        if (selectedIdx >= approvals.length) selectedIdx = 0;
        if (selectedIdx < 0) selectedIdx = approvals.length - 1;
        const cur = approvals[selectedIdx];
        const rawSummary = typeof attn?.getSummary === 'function' ? attn.getSummary(cur.cid) : null;
        const detail = extractPendingApprovalDetail(cur, rawSummary);
        const cap = detectInlineApprovalCapability(handles?.gC || null);
        const actionMode = resolveApprovalActionMode({
          detail,
          capability: cap,
          downgraded: downgradedCids.has(cur.cid)
        });

        const sig = [
          'approval',
          cur.cid,
          selectedIdx,
          approvals.length,
          detail.categoryLabel,
          detail.actionText,
          actionMode,
          isSubmitting ? '1' : '0',
          returnAnchor ? returnAnchor.cid : ''
        ].join('|');

        if (force || sig !== lastRenderSig || el.hidden) {
          lastRenderSig = sig;
          el.setAttribute('data-mode', 'approval');
          const pagerHtml =
            approvals.length > 1
              ? `<span class="isdou-apb-pager">` +
                `<button type="button" class="isdou-apb-nav" data-apb-act="prev" aria-label="上一条">‹</button>` +
                `<span class="isdou-apb-count">${selectedIdx + 1}/${approvals.length}</span>` +
                `<button type="button" class="isdou-apb-nav" data-apb-act="next" aria-label="下一条">›</button>` +
                `</span>`
              : '';

          const actionSnippetHtml = detail.actionText
            ? `<span class="isdou-apb-sep">·</span>` +
              `<span class="isdou-apb-detail${detail.isCode ? ' is-code' : ''}" title="${esc(detail.fullText || detail.actionText)}">${esc(detail.actionText)}</span>`
            : '';

          const buttonsHtml =
            actionMode === 'inline'
              ? `<button type="button" class="isdou-apb-btn is-approve" data-apb-act="approve"${isSubmitting ? ' disabled' : ''}>${esc(isdouText('批准', 'Approve'))}</button>` +
                `<button type="button" class="isdou-apb-btn is-reject" data-apb-act="reject"${isSubmitting ? ' disabled' : ''}>${esc(isdouText('拒绝', 'Deny'))}</button>` +
                `<button type="button" class="isdou-apb-btn" data-apb-act="jump">${esc(isdouText('查看', 'Open'))}</button>`
              : `<button type="button" class="isdou-apb-btn is-primary" data-apb-act="jump" title="${esc(detail.fullText || isdouText('前往目标对话处理，自动保留一键返航', 'Open target session with 1-click return'))}">${esc(isdouText('去处理 ↗', 'Open ↗'))}</button>`;

          const backChipHtml = returnAnchor
            ? `<button type="button" class="isdou-apb-btn" data-apb-act="return" title="${esc(isdouText(`回到「${returnAnchor.title}」(⌥⇧←)`, `Return to "${returnAnchor.title}" (⌥⇧←)`))}">${esc(isdouText('← 返航', '← Return'))}</button>`
            : '';

          el.innerHTML =
            `<div class="isdou-apb-main">` +
            `<span class="isdou-apb-dot" aria-hidden="true"></span>` +
            `${renderProjectBadge(cur.project)}` +
            `<span class="isdou-apb-tag">${esc(detail.categoryLabel)}</span>` +
            `<span class="isdou-apb-title" title="${esc(cur.title)}">${esc(cur.title)}</span>` +
            `${actionSnippetHtml}` +
            `</div>` +
            `<div class="isdou-apb-actions">` +
            `${pagerHtml}` +
            `${backChipHtml}` +
            `${buttonsHtml}` +
            `<button type="button" class="isdou-apb-close" data-apb-act="collapse" title="暂时收起（点小豆可再次展开）" aria-label="暂时收起">×</button>` +
            `</div>`;

          el.querySelector('[data-apb-act="prev"]')?.addEventListener('click', () => {
            selectedIdx = (selectedIdx - 1 + approvals.length) % approvals.length;
            syncApprovalBar(true);
          });
          el.querySelector('[data-apb-act="next"]')?.addEventListener('click', () => {
            selectedIdx = (selectedIdx + 1) % approvals.length;
            syncApprovalBar(true);
          });
          el.querySelector('[data-apb-act="approve"]')?.addEventListener('click', () => {
            void invokeInlineDecision(cur, detail, 'approve');
          });
          el.querySelector('[data-apb-act="reject"]')?.addEventListener('click', () => {
            void invokeInlineDecision(cur, detail, 'reject');
          });
          el.querySelector('[data-apb-act="jump"]')?.addEventListener('click', () => jumpToApproval(cur));
          el.querySelector('[data-apb-act="return"]')?.addEventListener('click', () => returnToOriginSession());
          el.querySelector('[data-apb-act="collapse"]')?.addEventListener('click', () => {
            isCollapsed = true;
            collapsedSig = queueSig;
            syncApprovalBar(true);
            window.__isdouCompanion?.refresh?.();
          });
        }

        el.hidden = false;
        positionBar();
        window.__isdouCompanion?.refresh?.();
      }

      const onKeyDown = (e) => {
        if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && e.key === 'ArrowLeft') {
          if (returnAnchor && returnAnchor.cid) {
            e.preventDefault();
            returnToOriginSession();
          }
        }
      };

      const onResize = () => schedulePosition();

      function bootApprovalBar() {
        if (disposed || !document.body) return;
        returnAnchor = loadReturnAnchor();
        ensureBarDom();
        syncApprovalBar(true);
        pollTimer = setInterval(() => syncApprovalBar(false), 1200);
        domObs = new MutationObserver(() => schedulePosition());
        domObs.observe(document.body, { childList: true, subtree: false });
        window.addEventListener('resize', onResize, { passive: true });
        document.addEventListener('keydown', onKeyDown, true);
      }

      if (document.body) bootApprovalBar();
      else window.addEventListener('DOMContentLoaded', bootApprovalBar, { once: true });

      window.__isdouApprovalBar = {
        isExpanded: () => Boolean(barEl && !barEl.hidden && barEl.getAttribute('data-mode') === 'approval'),
        expand: () => {
          isCollapsed = false;
          syncApprovalBar(true);
        },
        collapse: () => {
          isCollapsed = true;
          syncApprovalBar(true);
        },
        sync: () => syncApprovalBar(false),
        getState: () => ({
          expanded: Boolean(barEl && !barEl.hidden),
          mode: barEl && !barEl.hidden ? barEl.getAttribute('data-mode') : '',
          collapsed: isCollapsed,
          returnAnchor
        })
      };

      window.__ag_cleanup_fns.push(() => {
        disposed = true;
        if (pollTimer) clearInterval(pollTimer);
        if (layoutRaf) cancelAnimationFrame(layoutRaf);
        if (toastTimer) clearTimeout(toastTimer);
        if (domObs) {
          try { domObs.disconnect(); } catch {}
        }
        window.removeEventListener('resize', onResize);
        document.removeEventListener('keydown', onKeyDown, true);
        document.getElementById(BAR_ID)?.remove();
        delete window.__isdouApprovalBar;
      });
    })();
  }
