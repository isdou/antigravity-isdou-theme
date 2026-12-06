/**
 * Part 66: 小豆工作台伴侣（双核渲染：多帧像素精灵 Sprite + 果冻弹簧傀儡 Jelly + Codex 宠物包兼容）
 *
 * - 几何贴合主工作区输入框顶沿，零侵入 .surface-composer 内部结构与 Lexical 编辑器
 * - 实时联动会话状态机、跨会话待确认直达、推理档位与 OpenCode 5h 配额液位
 * - 空闲 35s 或后台隐藏自动进入 sleep 静态帧，彻底停表实现 0fps 零耗电
 */
  function resolveCompanionPoseState({
    documentHidden = false,
    sessionState = 'idle',
    approvalCount = 0,
    celebrateUntilMs = 0,
    interactKind = '',
    interactUntilMs = 0,
    roamDir = '',
    idleDurationMs = 0,
    now = Date.now(),
    sleepThresholdMs = 35000
  } = {}) {
    if (documentHidden) return 'sleep';
    if (interactUntilMs > now && interactKind) return interactKind;
    if (sessionState === 'error') return 'failed';
    if (approvalCount > 0 && sessionState !== 'running') return 'waiting';
    if (sessionState === 'slow') return 'waiting';
    if (sessionState === 'running') return 'running';
    if (celebrateUntilMs > now) return 'review';
    if (roamDir === 'right') return 'running-right';
    if (roamDir === 'left') return 'running-left';
    if (idleDurationMs >= sleepThresholdMs) return 'sleep';
    return 'idle';
  }

  function clampCompanionRatio(val, fallback = 0.88) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(0.95, Math.max(0.05, n));
  }

  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.companion !== false && boot.companion?.active) {
    (() => {
      const LAYER_ID = 'isdou-companion-layer';
      const MENU_ID = 'isdou-companion-menu';
      const SLEEP_AFTER_MS = 35000;
      const ACTOR_W = 44;
      const ACTOR_H = 48;

      let disposed = false;
      let petSpec = boot.companion.active;
      let xRatio = clampCompanionRatio(boot.companion.offsetRatio, 0.88);
      let roamingEnabled = boot.companion.roaming !== false;

      let layerEl = null;
      let actorEl = null;
      let bodyEl = null;
      let pillEl = null;
      let pillTextEl = null;
      let canvasEl = null;
      let jellyWrapEl = null;
      let gaugeFillEl = null;
      let menuEl = null;
      let spriteImg = null;
      let spriteLoaded = false;

      let curState = 'idle';
      let frameIdx = 0;
      let spriteTimer = 0;
      let statePollTimer = 0;
      let roamScheduleTimer = 0;
      let roamRaf = 0;
      let hoverTimer = 0;

      let lastActivityMs = Date.now();
      let prevSessionState = 'idle';
      let celebrateUntilMs = 0;
      let interactKind = '';
      let interactUntilMs = 0;
      let clickStreak = 0;
      let lastClickMs = 0;

      let roamDir = '';
      let roamTargetRatio = xRatio;
      let roamLastTs = 0;

      let isDragging = false;
      let dragMoved = false;
      let dragPointerId = null;
      let dragStartX = 0;
      let dragStartRatio = xRatio;

      let isHovering = false;
      let menuOpen = false;
      let catalogCache = Array.isArray(boot.companion.catalog) && boot.companion.catalog.length > 0
        ? boot.companion.catalog
        : null;

      let observedComposer = null;
      let composerRo = null;
      let domObs = null;
      let layoutRaf = 0;
      let lastAnchorBox = null;

      function escHtml(str) {
        return String(str == null ? '' : str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      function invokeConfig(payload) {
        if (typeof window.__isdouModuleManager?.callConfig === 'function') {
          return window.__isdouModuleManager.callConfig(payload);
        }
        return Promise.resolve({ ok: false });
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
          if (rect.width < 200 || rect.height < 34) continue;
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

      function readLiveSessionSignals() {
        let sessionState = 'idle';
        const mainPane = window.__ag_pane_states && window.__ag_pane_states.main;
        if (mainPane && typeof computeStatusSnapshot === 'function') {
          try {
            const snap = computeStatusSnapshot({
              now: Date.now(),
              st: mainPane,
              live: mainPane.lastLiveProbe || null,
              waitSec: mainPane.pendingWaitSec || 0,
              unconnSec: mainPane.unconnSec || 0,
              lastHb: window.__ag_last_daemon_hb || 0,
              visibleSince: window.__ag_visible_since || 0,
              documentHidden: Boolean(document.hidden),
              navigatorOnline: navigator.onLine !== false,
              hasConversation: Boolean(mainPane.cid),
              curModel: mainPane.lastModelLabel || ''
            });
            if (snap && snap.visualState) {
              sessionState = snap.visualState;
            }
          } catch {}
        } else {
          const stopBtn = document.querySelector(
            'button[data-testid="stop-button"]:not(:disabled), button[aria-label*="Stop"]:not(:disabled), button[aria-label*="停止"]:not(:disabled)'
          );
          if (stopBtn && stopBtn.offsetParent !== null) {
            sessionState = 'running';
          }
        }

        const attn = window.__isdouSidebarAttention || null;
        const approvalCount = Number(attn?.approvalCount || 0);
        const firstApproval = attn?.firstApproval || null;

        let quotaPct = null;
        const quotaBadge = document.querySelector('.isdou-usage-badge[data-view="quota"]');
        if (quotaBadge && !quotaBadge.hidden) {
          const m = String(quotaBadge.textContent || '').match(/(\d{1,3})\s*%/);
          if (m) quotaPct = Math.min(100, Math.max(0, Number(m[1])));
          else if (String(quotaBadge.textContent || '').includes('<1%')) quotaPct = 1;
        }

        let highEffort = false;
        const activeEff = document.querySelector('.isdou-effort-seg button.is-active, .isdou-effort-seg [aria-pressed="true"]');
        if (activeEff) {
          const txt = String(activeEff.textContent || '').trim();
          highEffort = txt === '高' || txt === '极高' || /high/i.test(txt);
        }

        return { sessionState, approvalCount, firstApproval, quotaPct, highEffort };
      }

      function ensureLayerDom() {
        if (layerEl && layerEl.isConnected) return;
        if (!document.body) return;

        document.getElementById(LAYER_ID)?.remove();
        layerEl = document.createElement('div');
        layerEl.id = LAYER_ID;
        layerEl.setAttribute('data-ag-i18n-exclude', 'true');

        actorEl = document.createElement('div');
        actorEl.className = 'isdou-pet-actor';
        actorEl.setAttribute('role', 'button');
        actorEl.setAttribute('tabindex', '0');
        actorEl.setAttribute('aria-label', petSpec.name || '小豆伴侣');

        pillEl = document.createElement('div');
        pillEl.className = 'isdou-pet-pill';
        pillEl.innerHTML = '<span class="isdou-pet-pill-dot"></span><span class="isdou-pet-pill-txt"></span>';
        pillTextEl = pillEl.querySelector('.isdou-pet-pill-txt');

        const sleepZ = document.createElement('span');
        sleepZ.className = 'isdou-pet-sleep-z';
        sleepZ.textContent = 'zZz';

        bodyEl = document.createElement('div');
        bodyEl.className = 'isdou-pet-body';

        actorEl.append(pillEl, sleepZ, bodyEl);
        layerEl.appendChild(actorEl);
        document.body.appendChild(layerEl);

        mountPetRenderer();
        wireActorInteractions();
      }

      function mountPetRenderer() {
        if (!bodyEl) return;
        bodyEl.innerHTML = '';
        canvasEl = null;
        jellyWrapEl = null;
        gaugeFillEl = null;
        spriteImg = null;
        spriteLoaded = false;

        const mode = petSpec.renderMode === 'sprite' ? 'sprite' : 'jelly';
        actorEl.setAttribute('data-mode', mode);
        actorEl.setAttribute('data-trait', petSpec.trait || '');
        actorEl.setAttribute('aria-label', petSpec.name || '小豆伴侣');

        if (mode === 'sprite') {
          canvasEl = document.createElement('canvas');
          canvasEl.className = 'isdou-pet-canvas' + (petSpec.source !== 'builtin' ? ' is-pixelated' : '');
          const cw = Math.max(16, Number(petSpec.cellWidth) || 84);
          const ch = Math.max(16, Number(petSpec.cellHeight) || 91);
          canvasEl.width = cw;
          canvasEl.height = ch;
          bodyEl.appendChild(canvasEl);

          const img = new Image();
          img.onload = () => {
            if (disposed || spriteImg !== img) return;
            spriteLoaded = true;
            drawCurrentSpriteFrame();
          };
          spriteImg = img;
          img.src = petSpec.spritesheetUrl || '';
        } else {
          jellyWrapEl = document.createElement('div');
          jellyWrapEl.className = 'isdou-pet-jelly-wrap';

          if (petSpec.gaugeWindow) {
            const gw = petSpec.gaugeWindow;
            const winEl = document.createElement('span');
            winEl.className = 'isdou-pet-gauge-window';
            winEl.style.left = `${Number(gw.leftPct) || 37}%`;
            winEl.style.top = `${Number(gw.topPct) || 38}%`;
            winEl.style.width = `${Number(gw.widthPct) || 25}%`;
            winEl.style.height = `${Number(gw.heightPct) || 35}%`;
            gaugeFillEl = document.createElement('span');
            gaugeFillEl.className = 'isdou-pet-gauge-fill';
            winEl.appendChild(gaugeFillEl);
            jellyWrapEl.appendChild(winEl);
          }

          const traitFx = document.createElement('span');
          traitFx.className = 'isdou-pet-trait-fx';

          const imgEl = document.createElement('img');
          imgEl.className = 'isdou-pet-jelly-img';
          imgEl.alt = '';
          imgEl.decoding = 'async';
          imgEl.src = petSpec.imageUrl || petSpec.previewUrl || '';

          jellyWrapEl.append(traitFx, imgEl);
          bodyEl.appendChild(jellyWrapEl);
        }
      }

      function resolveAnimSpec(stateKey) {
        const anims = petSpec.animations || {};
        if (anims[stateKey]) return anims[stateKey];
        if (stateKey === 'sleep') {
          return anims.sleep || { row: anims.idle?.row ?? 0, frames: 1, fps: 0 };
        }
        return anims.idle || { row: 0, frames: 6, fps: 6 };
      }

      function drawCurrentSpriteFrame() {
        if (!canvasEl || !spriteLoaded || !spriteImg) return;
        const ctx = canvasEl.getContext('2d');
        if (!ctx) return;
        const cols = Math.max(1, Number(petSpec.columns) || 8);
        const rows = Math.max(1, Number(petSpec.rows) || 9);
        const srcCellW = Math.floor(spriteImg.naturalWidth / cols) || canvasEl.width;
        const srcCellH = Math.floor(spriteImg.naturalHeight / rows) || canvasEl.height;
        if (canvasEl.width !== srcCellW || canvasEl.height !== srcCellH) {
          canvasEl.width = srcCellW;
          canvasEl.height = srcCellH;
        }
        const spec = resolveAnimSpec(curState);
        const row = Math.min(rows - 1, Math.max(0, Number(spec.row) || 0));
        const totalFrames = Math.max(1, Number(spec.frames) || 1);
        const col = curState === 'sleep' ? 0 : frameIdx % totalFrames;

        ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
        ctx.imageSmoothingEnabled = petSpec.source === 'builtin';
        ctx.drawImage(
          spriteImg,
          col * srcCellW,
          row * srcCellH,
          srcCellW,
          srcCellH,
          0,
          0,
          canvasEl.width,
          canvasEl.height
        );
      }

      function syncSpriteLoop() {
        if (spriteTimer) {
          clearTimeout(spriteTimer);
          spriteTimer = 0;
        }
        if (disposed || petSpec.renderMode !== 'sprite') return;
        drawCurrentSpriteFrame();
        if (curState === 'sleep' || document.hidden || !layerEl || layerEl.hidden) {
          return; // 真 0fps 静止休眠
        }
        const spec = resolveAnimSpec(curState);
        const fps = Number(spec.fps) || 0;
        const frames = Math.max(1, Number(spec.frames) || 1);
        if (fps <= 0 || frames <= 1) return;

        const intervalMs = Math.max(65, Math.round(1000 / fps));
        spriteTimer = setTimeout(() => {
          spriteTimer = 0;
          frameIdx = (frameIdx + 1) % frames;
          syncSpriteLoop();
        }, intervalMs);
      }

      function applyActorPosition() {
        if (!layerEl || !actorEl) return;
        if (hasBlockingModalOpen()) {
          layerEl.hidden = true;
          stopRoaming();
          syncSpriteLoop();
          return;
        }
        const anchor = findPrimaryComposerAnchor();
        if (!anchor) {
          layerEl.hidden = true;
          stopRoaming();
          syncSpriteLoop();
          return;
        }

        if (anchor !== observedComposer) {
          if (composerRo && observedComposer) {
            try { composerRo.disconnect(); } catch {}
          }
          observedComposer = anchor;
          if (typeof ResizeObserver === 'function') {
            composerRo = composerRo || new ResizeObserver(() => schedulePositionSync());
            try { composerRo.observe(anchor); } catch {}
          }
        }

        const rect = anchor.getBoundingClientRect();
        lastAnchorBox = rect;
        const wasHidden = layerEl.hidden;
        layerEl.hidden = false;

        const viewportMinX = 8;
        const viewportMaxX = Math.max(viewportMinX, window.innerWidth - ACTOR_W - 8);
        const minX = Math.max(viewportMinX, rect.left + 10);
        const maxX = Math.min(viewportMaxX, Math.max(minX, rect.right - ACTOR_W - 10));
        let px = Math.round(minX + (maxX - minX) * clampCompanionRatio(xRatio));
        let py = Math.round(rect.top - ACTOR_H + 3);
        const metricsPill = document.getElementById('ag-live-metrics-pill');
        const pillRect = metricsPill?.getBoundingClientRect();
        const actorTop = py - 10;
        const actorBottom = py + ACTOR_H;
        const overlapsPill = pillRect?.width && pillRect?.height &&
          actorTop < pillRect.bottom && actorBottom > pillRect.top &&
          px < pillRect.right + 18 && px + ACTOR_W > pillRect.left - 18;
        if (overlapsPill) {
          const gap = 18;
          const safeXs = [
            Math.floor(pillRect.left - ACTOR_W - gap),
            Math.ceil(pillRect.right + gap)
          ].filter((x) => x >= minX && x <= maxX && x >= viewportMinX && x <= viewportMaxX);
          if (!safeXs.length) {
            actorEl.style.visibility = 'hidden';
            return;
          }
          px = safeXs.reduce((best, x) => Math.abs(x - px) < Math.abs(best - px) ? x : best);
          const span = maxX - minX;
          if (span > 0) xRatio = clampCompanionRatio((px - minX) / span);
          stopRoaming();
        }

        actorEl.style.visibility = '';
        actorEl.style.transform = `translate3d(${px}px, ${py}px, 0)`;
        if (wasHidden) syncSpriteLoop();
      }

      function schedulePositionSync() {
        if (disposed || layoutRaf) return;
        layoutRaf = requestAnimationFrame(() => {
          layoutRaf = 0;
          applyActorPosition();
        });
      }

      function stopRoaming() {
        roamDir = '';
        if (roamRaf) {
          cancelAnimationFrame(roamRaf);
          roamRaf = 0;
        }
      }

      function scheduleNextRoam() {
        if (roamScheduleTimer) {
          clearTimeout(roamScheduleTimer);
          roamScheduleTimer = 0;
        }
        if (disposed || !roamingEnabled || document.getElementById('ag-live-metrics-pill')) return;
        const delay = 10000 + Math.floor(Math.random() * 9000);
        roamScheduleTimer = setTimeout(() => {
          roamScheduleTimer = 0;
          if (
            disposed ||
            !roamingEnabled ||
            isDragging ||
            isHovering ||
            menuOpen ||
            document.hidden ||
            !layerEl ||
            layerEl.hidden
          ) {
            scheduleNextRoam();
            return;
          }
          const now = Date.now();
          if (now - lastActivityMs >= SLEEP_AFTER_MS || curState !== 'idle') {
            scheduleNextRoam();
            return;
          }
          const delta = (0.08 + Math.random() * 0.16) * (Math.random() < 0.5 ? -1 : 1);
          let nextTarget = clampCompanionRatio(xRatio + delta);
          if (Math.abs(nextTarget - xRatio) < 0.05) {
            nextTarget = clampCompanionRatio(xRatio > 0.5 ? xRatio - 0.14 : xRatio + 0.14);
          }
          roamTargetRatio = nextTarget;
          roamDir = nextTarget > xRatio ? 'right' : 'left';
          roamLastTs = performance.now();
          refreshCompanionState();
          const stepRoam = (ts) => {
            if (disposed || !roamDir || isDragging || curState.indexOf('running-') !== 0) {
              stopRoaming();
              refreshCompanionState();
              scheduleNextRoam();
              return;
            }
            const dt = Math.min(0.06, Math.max(0.001, (ts - roamLastTs) / 1000));
            roamLastTs = ts;
            const widthPx = Math.max(240, (lastAnchorBox?.width || 600) - ACTOR_W - 20);
            const speedRatioPerSec = 42 / widthPx;
            const diff = roamTargetRatio - xRatio;
            const step = speedRatioPerSec * dt;
            if (Math.abs(diff) <= step) {
              xRatio = roamTargetRatio;
              applyActorPosition();
              stopRoaming();
              refreshCompanionState();
              scheduleNextRoam();
              return;
            }
            xRatio = clampCompanionRatio(xRatio + Math.sign(diff) * step);
            applyActorPosition();
            roamRaf = requestAnimationFrame(stepRoam);
          };
          roamRaf = requestAnimationFrame(stepRoam);
        }, delay);
      }

      function updateStatusPill(signals) {
        if (!pillEl || !pillTextEl) return;
        if (menuOpen || isDragging) {
          pillEl.setAttribute('data-visible', 'false');
          pillEl.setAttribute('data-interactive', 'false');
          return;
        }

        if (signals.approvalCount > 0 && signals.firstApproval) {
          pillEl.setAttribute('data-tone', 'warn');
          pillEl.setAttribute('data-interactive', 'true');
          pillTextEl.textContent =
            signals.approvalCount > 1
              ? `${signals.approvalCount} 个待确认 · 点击直达`
              : '待确认 · 点击直达';
          pillEl.setAttribute('data-visible', 'true');
          return;
        }

        pillEl.setAttribute('data-interactive', 'false');
        if (!isHovering) {
          pillEl.setAttribute('data-visible', 'false');
          return;
        }

        let tone = 'ok';
        let label = petSpec.name ? String(petSpec.name).split('·')[0].trim() : '小豆';
        if (curState === 'failed') {
          tone = 'error';
          label = '连接或执行异常';
        } else if (curState === 'waiting') {
          tone = 'warn';
          label = '等待响应中…';
        } else if (curState === 'running') {
          tone = 'running';
          label = signals.highEffort ? '深度思考执行中' : '正在干活中…';
        } else if (curState === 'sleep') {
          label = `${label} · 打盹中 (右键换装)`;
        } else {
          label = `${label} · 右键切换伴侣`;
        }
        if (petSpec.trait === 'quota-tank' && signals.quotaPct !== null) {
          label = `5h 配额余量 ${signals.quotaPct}%`;
        }
        pillEl.setAttribute('data-tone', tone);
        pillTextEl.textContent = label;
        pillEl.setAttribute('data-visible', 'true');
      }

      function refreshCompanionState() {
        if (disposed) return;
        ensureLayerDom();
        if (!actorEl) return;

        const now = Date.now();
        const signals = readLiveSessionSignals();

        if (signals.sessionState === 'running' || signals.approvalCount > 0) {
          lastActivityMs = now;
        }
        if (prevSessionState === 'running' && signals.sessionState === 'idle') {
          celebrateUntilMs = now + 1800;
          lastActivityMs = now;
        }
        prevSessionState = signals.sessionState;

        if (signals.sessionState !== 'idle' || signals.approvalCount > 0) {
          stopRoaming();
        }

        const nextState = resolveCompanionPoseState({
          documentHidden: Boolean(document.hidden),
          sessionState: signals.sessionState,
          approvalCount: signals.approvalCount,
          celebrateUntilMs,
          interactKind,
          interactUntilMs,
          roamDir,
          idleDurationMs: now - lastActivityMs,
          now,
          sleepThresholdMs: SLEEP_AFTER_MS
        });

        actorEl.setAttribute('data-high-effort', signals.highEffort ? 'true' : 'false');
        if (gaugeFillEl && signals.quotaPct !== null) {
          gaugeFillEl.style.height = `${Math.max(4, signals.quotaPct)}%`;
          gaugeFillEl.setAttribute('data-low', signals.quotaPct <= 20 ? 'true' : 'false');
        }

        if (nextState !== curState) {
          curState = nextState;
          frameIdx = 0;
          actorEl.setAttribute('data-state', curState);
          syncSpriteLoop();
        }
        updateStatusPill(signals);
        applyActorPosition();
      }

      function wakeUpActivity() {
        const wasAsleep = curState === 'sleep';
        lastActivityMs = Date.now();
        if (wasAsleep) {
          refreshCompanionState();
        }
      }

      function triggerPlayfulInteraction() {
        const now = Date.now();
        wakeUpActivity();
        stopRoaming();

        const signals = readLiveSessionSignals();
        if (signals.approvalCount > 0 && signals.firstApproval && typeof window.__isdouSidebarAttention?.navigate === 'function') {
          window.__isdouSidebarAttention.navigate(signals.firstApproval.cid, signals.firstApproval.projectId);
          return;
        }

        if (now - lastClickMs < 550) clickStreak += 1;
        else clickStreak = 1;
        lastClickMs = now;

        interactKind = clickStreak >= 2 ? 'jumping' : 'waving';
        interactUntilMs = now + (interactKind === 'jumping' ? 950 : 850);
        frameIdx = 0;
        refreshCompanionState();
        setTimeout(() => {
          if (!disposed) refreshCompanionState();
        }, 980);
      }

      function closeQuickMenu() {
        menuOpen = false;
        if (menuEl) menuEl.setAttribute('data-open', 'false');
      }

      function hydrateMenuSpriteThumbs(root) {
        if (!root) return;
        root.querySelectorAll('canvas[data-cmenu-sprite]').forEach((cv) => {
          if (cv.__hydrated) return;
          cv.__hydrated = true;
          const src = cv.getAttribute('data-cmenu-sprite') || '';
          const cols = Math.max(1, Number(cv.getAttribute('data-cmenu-cols')) || 8);
          const rows = Math.max(1, Number(cv.getAttribute('data-cmenu-rows')) || 9);
          if (!src) return;
          const img = new Image();
          img.onload = () => {
            const cw = Math.floor(img.naturalWidth / cols);
            const ch = Math.floor(img.naturalHeight / rows);
            if (cw <= 0 || ch <= 0) return;
            cv.width = 56;
            cv.height = 56;
            const ctx = cv.getContext('2d');
            if (!ctx) return;
            ctx.imageSmoothingEnabled = cw < 120;
            const scale = Math.min(50 / cw, 50 / ch);
            const dw = Math.round(cw * scale);
            const dh = Math.round(ch * scale);
            ctx.drawImage(img, 0, 0, cw, ch, Math.round((56 - dw) / 2), 54 - dh, dw, dh);
          };
          img.src = src;
        });
      }

      function renderQuickMenuItems(items) {
        if (!menuEl || !menuEl.isConnected) return;
        const gridHtml = items
          .map((item) => {
            const active = item.id === petSpec.id;
            const media = item.previewUrl
              ? `<img src="${escHtml(item.previewUrl)}" alt="" width="28" height="28" decoding="async" />`
              : `<canvas data-cmenu-sprite="${escHtml(item.spritesheetUrl || '')}" data-cmenu-cols="${Number(item.columns) || 8}" data-cmenu-rows="${Number(item.rows) || 9}" width="56" height="56"></canvas>`;
            return (
              `<button type="button" class="isdou-cmenu-cell${active ? ' is-active' : ''}" ` +
              `data-cmenu-pet="${escHtml(item.id)}" title="${escHtml(item.name || item.id)}">${media}</button>`
            );
          })
          .join('');

        menuEl.innerHTML =
          `<div class="isdou-cmenu-head"><span>小豆工作台伴侣</span><span class="isdou-cmenu-sub">${items.length} 款可选</span></div>` +
          `<div class="isdou-cmenu-grid">${gridHtml}</div>` +
          `<div class="isdou-cmenu-foot">` +
          `<button type="button" class="isdou-cmenu-btn${roamingEnabled ? ' is-active' : ''}" data-cmenu-act="roam">${roamingEnabled ? '散步：开' : '散步：关'}</button>` +
          `<button type="button" class="isdou-cmenu-btn" data-cmenu-act="settings">设置</button>` +
          `<button type="button" class="isdou-cmenu-btn" data-cmenu-act="hide">隐藏</button>` +
          `</div>`;

        hydrateMenuSpriteThumbs(menuEl);

        menuEl.querySelectorAll('[data-cmenu-pet]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const nextId = btn.getAttribute('data-cmenu-pet');
            closeQuickMenu();
            if (nextId && nextId !== petSpec.id) {
              const hit = items.find((x) => x.id === nextId);
              if (hit && hit.renderMode === 'jelly' && hit.previewUrl && !hit.gaugeWindow) {
                petSpec = Object.assign({}, hit, { imageUrl: hit.previewUrl });
                mountPetRenderer();
                refreshCompanionState();
              }
              void invokeConfig({ action: 'setPreference', key: 'companionId', value: nextId });
            }
          });
        });

        menuEl.querySelectorAll('[data-cmenu-act]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const act = btn.getAttribute('data-cmenu-act');
            closeQuickMenu();
            if (act === 'roam') {
              roamingEnabled = !roamingEnabled;
              void invokeConfig({ action: 'setPreference', key: 'companionRoaming', value: roamingEnabled });
            } else if (act === 'settings') {
              window.__isdouModuleManager?.open?.();
            } else if (act === 'hide') {
              void invokeConfig({ action: 'toggleModule', key: 'companion', value: false });
            }
          });
        });
      }

      async function openQuickMenu() {
        if (disposed || !actorEl || !document.body) return;
        wakeUpActivity();
        stopRoaming();
        if (pillEl) pillEl.setAttribute('data-visible', 'false');

        if (!menuEl || !menuEl.isConnected) {
          document.getElementById(MENU_ID)?.remove();
          menuEl = document.createElement('div');
          menuEl.id = MENU_ID;
          menuEl.setAttribute('data-ag-i18n-exclude', 'true');
          document.body.appendChild(menuEl);
        }

        const initialItems = catalogCache || [
          {
            id: petSpec.id,
            name: petSpec.name,
            previewUrl: petSpec.previewUrl || petSpec.imageUrl || ''
          }
        ];
        renderQuickMenuItems(initialItems);

        const actorRect = actorEl.getBoundingClientRect();
        const menuW = 248;
        const left = Math.round(
          Math.min(window.innerWidth - menuW - 12, Math.max(12, actorRect.left + actorRect.width / 2 - menuW / 2))
        );
        const originX = Math.round(
          Math.min(menuW - 18, Math.max(18, actorRect.left + actorRect.width / 2 - left))
        );
        menuEl.style.left = `${left}px`;
        menuEl.style.bottom = `${Math.max(12, Math.round(window.innerHeight - actorRect.top + 6))}px`;
        menuEl.style.setProperty('--pet-menu-origin', `${originX}px 100%`);
        menuOpen = true;
        menuEl.setAttribute('data-open', 'true');

        const res = await invokeConfig({ action: 'getSnapshot' });
        const freshItems = res?.companions?.items || res?.snapshot?.companions?.items;
        if (!disposed && res?.ok && Array.isArray(freshItems) && freshItems.length > 0) {
          const changedLen = freshItems.length !== initialItems.length;
          catalogCache = freshItems;
          if (menuOpen && changedLen) {
            renderQuickMenuItems(freshItems);
          }
        }
      }

      function wireActorInteractions() {
        if (!actorEl) return;

        actorEl.addEventListener('pointerenter', (e) => {
          if (e.pointerType !== 'mouse') return;
          wakeUpActivity();
          clearTimeout(hoverTimer);
          hoverTimer = setTimeout(() => {
            isHovering = true;
            updateStatusPill(readLiveSessionSignals());
          }, 220);
        });

        actorEl.addEventListener('pointerleave', () => {
          clearTimeout(hoverTimer);
          isHovering = false;
          updateStatusPill(readLiveSessionSignals());
        });

        actorEl.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          if (isDragging) return;
          closeQuickMenu();
          wakeUpActivity();
          stopRoaming();
          isDragging = true;
          dragMoved = false;
          dragPointerId = e.pointerId;
          dragStartX = e.clientX;
          dragStartRatio = xRatio;
          actorEl.classList.add('is-dragging');
          try { actorEl.setPointerCapture(e.pointerId); } catch {}
        });

        actorEl.addEventListener('pointermove', (e) => {
          if (!isDragging || e.pointerId !== dragPointerId) return;
          const dx = e.clientX - dragStartX;
          if (Math.abs(dx) > 4) dragMoved = true;
          if (!dragMoved || !lastAnchorBox) return;
          const span = Math.max(160, lastAnchorBox.width - ACTOR_W - 20);
          xRatio = clampCompanionRatio(dragStartRatio + dx / span);
          applyActorPosition();
        });

        const endDrag = (e) => {
          if (!isDragging || (e && e.pointerId !== undefined && e.pointerId !== dragPointerId)) return;
          isDragging = false;
          actorEl.classList.remove('is-dragging');
          try {
            if (dragPointerId !== null) actorEl.releasePointerCapture(dragPointerId);
          } catch {}
          dragPointerId = null;
          if (dragMoved) {
            void invokeConfig({ action: 'setPreference', key: 'companionOffsetRatio', value: xRatio });
            scheduleNextRoam();
          } else {
            triggerPlayfulInteraction();
          }
        };

        actorEl.addEventListener('pointerup', endDrag);
        actorEl.addEventListener('pointercancel', endDrag);

        actorEl.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (menuOpen) closeQuickMenu();
          else void openQuickMenu();
        });

        actorEl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            triggerPlayfulInteraction();
          }
        });

        pillEl?.addEventListener('click', (e) => {
          e.stopPropagation();
          const signals = readLiveSessionSignals();
          if (signals.approvalCount > 0 && signals.firstApproval && typeof window.__isdouSidebarAttention?.navigate === 'function') {
            window.__isdouSidebarAttention.navigate(signals.firstApproval.cid, signals.firstApproval.projectId);
          }
        });
      }

      const onDocPointerDown = (e) => {
        wakeUpActivity();
        if (!menuOpen || !menuEl) return;
        if (menuEl.contains(e.target) || actorEl?.contains(e.target)) return;
        closeQuickMenu();
      };

      const onDocKeyDown = (e) => {
        wakeUpActivity();
        if (e.key === 'Escape' && menuOpen) closeQuickMenu();
        if (e.altKey && actorEl) actorEl.classList.add('is-dodging');
      };

      const onDocKeyUp = (e) => {
        if (!e.altKey && actorEl) actorEl.classList.remove('is-dodging');
      };

      const onVisibilityChange = () => {
        if (!document.hidden) lastActivityMs = Date.now();
        refreshCompanionState();
      };

      const onWindowResize = () => schedulePositionSync();

      function bootCompanion() {
        if (disposed || !document.body) return;
        ensureLayerDom();
        refreshCompanionState();
        scheduleNextRoam();

        statePollTimer = setInterval(refreshCompanionState, 1200);
        domObs = new MutationObserver(() => schedulePositionSync());
        domObs.observe(document.body, { childList: true, subtree: false });

        document.addEventListener('pointerdown', onDocPointerDown, true);
        document.addEventListener('keydown', onDocKeyDown, true);
        document.addEventListener('keyup', onDocKeyUp, true);
        document.addEventListener('visibilitychange', onVisibilityChange);
        window.addEventListener('resize', onWindowResize, { passive: true });
      }

      if (document.body) bootCompanion();
      else window.addEventListener('DOMContentLoaded', bootCompanion, { once: true });

      window.__isdouCompanion = {
        getState: () => ({ id: petSpec.id, state: curState, xRatio, roaming: roamingEnabled }),
        wake: wakeUpActivity
      };

      window.__ag_cleanup_fns.push(() => {
        disposed = true;
        stopRoaming();
        if (spriteTimer) clearTimeout(spriteTimer);
        if (statePollTimer) clearInterval(statePollTimer);
        if (roamScheduleTimer) clearTimeout(roamScheduleTimer);
        if (hoverTimer) clearTimeout(hoverTimer);
        if (layoutRaf) cancelAnimationFrame(layoutRaf);
        if (composerRo) {
          try { composerRo.disconnect(); } catch {}
        }
        if (domObs) {
          try { domObs.disconnect(); } catch {}
        }
        document.removeEventListener('pointerdown', onDocPointerDown, true);
        document.removeEventListener('keydown', onDocKeyDown, true);
        document.removeEventListener('keyup', onDocKeyUp, true);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener('resize', onWindowResize);
        document.getElementById(LAYER_ID)?.remove();
        document.getElementById(MENU_ID)?.remove();
        delete window.__isdouCompanion;
      });
    })();
  }
