/**
 * Part 66: 小豆工作台伴侣（双核渲染：多帧像素精灵 Sprite + 果冻弹簧傀儡 Jelly + Codex 宠物包兼容）
 *
 * - 几何贴合主工作区输入框顶沿，零侵入 .surface-composer 内部结构与 Lexical 编辑器
 * - 实时联动会话状态机、跨会话待确认直达、推理档位与 OpenCode 5h 配额液位
 * - 仅针对默认像素小豆 (xiaodou-claude-code) 提供动态像素彩蛋层：高推理眼镜、快模型闪电、报错救火灭火器、长任务烟花、久坐喝水茶杯及深夜/圣诞微饰
 * - 空闲 35s 或后台隐藏自动进入 sleep 静态帧，彻底停表实现 0fps 零耗电
 */
  const PIXEL_XIAODOU_ID = 'xiaodou-claude-code';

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

  function resolvePixelXiaodouOverlays({
    petId = '',
    poseState = 'idle',
    sessionState = 'idle',
    highEffort = false,
    fastModel = false,
    fireworksUntilMs = 0,
    hydrationActive = false,
    now = Date.now(),
    localDate = null
  } = {}) {
    if (petId !== PIXEL_XIAODOU_ID) {
      return {
        glasses: false,
        bolt: false,
        extinguisher: false,
        fireworks: false,
        teacup: false,
        nightMoon: false,
        holiday: '',
        needsAnim: false
      };
    }
    const dt = localDate && typeof localDate.getMonth === 'function' ? localDate : new Date(now);
    const month = dt.getMonth() + 1;
    const day = dt.getDate();
    const hour = dt.getHours();
    const minute = dt.getMinutes();

    const glasses = Boolean((poseState === 'running' || poseState === 'review') && highEffort);
    const bolt = Boolean(poseState === 'running' && !highEffort && fastModel);
    const extinguisher = Boolean(poseState === 'failed' || sessionState === 'error');
    const fireworks = Boolean(fireworksUntilMs > now && poseState !== 'sleep' && poseState !== 'failed');
    const teacup = Boolean(hydrationActive && (poseState === 'idle' || poseState === 'waving'));
    const holiday = month === 12 && day >= 24 && day <= 25 ? 'christmas' : '';
    const nightMoon = Boolean(((hour === 23 && minute >= 30) || hour < 5) && poseState !== 'failed');
    const needsAnim = Boolean(fireworks || teacup);

    return {
      glasses,
      bolt,
      extinguisher,
      fireworks,
      teacup,
      nightMoon,
      holiday,
      needsAnim
    };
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
      const LONG_TASK_FIREWORKS_MS = 12000;
      const HYDRATION_THRESHOLD_MS = 90 * 60 * 1000;
      const HYDRATION_RESET_GAP_MS = 10 * 60 * 1000;
      const HYDRATION_SHOW_MS = 12000;
      const HYDRATION_LINES = [
        '连肝 90m 啦，喝口水伸个懒腰～',
        '小豆都快烤熟了，喝口水歇两分钟呀',
        '代码写不完的，先喝口水护护眼～'
      ];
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
      let lastFocusTickMs = Date.now();
      let activeFocusAccumMs = 0;
      let prevSessionState = 'idle';
      let runningStartedAtMs = 0;
      let celebrateUntilMs = 0;
      let fireworksStartMs = 0;
      let fireworksUntilMs = 0;
      let hydrationUntilMs = 0;
      let hydrationText = HYDRATION_LINES[0];
      let hydrationPromptIdx = 0;
      let previewOverrideKind = '';
      let previewOverrideUntilMs = 0;
      let latestOverlays = resolvePixelXiaodouOverlays({});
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
        let lowEffort = false;
        const activeEff = document.querySelector('.isdou-effort-seg button.is-active, .isdou-effort-seg [aria-pressed="true"]');
        if (activeEff) {
          const txt = String(activeEff.textContent || '').trim();
          highEffort = txt === '高' || txt === '极高' || /high/i.test(txt);
          lowEffort = txt === '低' || /^low$/i.test(txt);
        }

        const modelLabel =
          (typeof getSelectedModelLabel === 'function' ? getSelectedModelLabel() : '') ||
          (window.__ag_pane_states?.main?.lastModelLabel || '');
        if (!highEffort && /\b(?:xhigh|extra|opus|pro)\b/i.test(modelLabel)) {
          // 仅在未显式选低档位时将重模型/高推理视为深度思考态
          if (!lowEffort && /\b(?:xhigh|extra|opus)\b/i.test(modelLabel)) highEffort = true;
        }
        const fastModel = Boolean(!highEffort && (lowEffort || /\b(?:flash|lite|haiku|mini|fast)\b/i.test(modelLabel)));

        return { sessionState, approvalCount, firstApproval, quotaPct, highEffort, fastModel, modelLabel };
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

      function drawPixelXiaodouOverlays(ctx, cw, ch, ov, phase, nowMs) {
        if (!ov) return;
        const sx = cw / 84;
        const sy = ch / 91;
        const rect = (x, y, w, h, color) => {
          ctx.fillStyle = color;
          ctx.fillRect(Math.round(x * sx), Math.round(y * sy), Math.max(1, Math.round(w * sx)), Math.max(1, Math.round(h * sy)));
        };

        const OUTLINE = '#3E1701';

        // 1. 深夜摸黑小弯月（左上角天空）
        if (ov.nightMoon) {
          const twinkle = phase % 2 === 0;
          rect(8, 6, 4, 2, '#FDE68A');
          rect(6, 8, 2, 6, '#FDE68A');
          rect(8, 14, 4, 2, '#FDE68A');
          rect(8, 8, 2, 2, '#FEF9C3');
          if (twinkle) {
            rect(16, 8, 2, 2, '#FEF08A');
          }
        }

        // 2. 圣诞限定斜戴像素圣诞帽（12/24–12/25，26 号自动摘下，斜扣在右虎耳上，完整露出左虎耳与额头「王」字）
        if (ov.holiday === 'christmas') {
          const dy =
            curState === 'running' || curState === 'running-right' || curState === 'running-left'
              ? (phase % 2 === 0 ? -1 : 0)
              : curState === 'jumping'
                ? -2
                : 0;
          const RED = '#E83434';
          const RED_HI = '#FC7272';
          const RED_SH = '#BA1C24';
          const FUR = '#FFFCF6';
          const FUR_SH = '#E8E0D6';

          // 外轮廓深棕像素描边（左高右低斜扣右耳）
          rect(49, 7 + dy, 12, 4, OUTLINE);
          rect(46, 9 + dy, 19, 5, OUTLINE);
          rect(44, 13 + dy, 24, 5, OUTLINE);
          rect(42, 17 + dy, 27, 6, OUTLINE);
          rect(65, 15 + dy, 8, 6, OUTLINE);
          rect(67, 19 + dy, 9, 9, OUTLINE);
          rect(40, 20 + dy, 12, 7, OUTLINE);
          rect(48, 22 + dy, 12, 7, OUTLINE);
          rect(56, 24 + dy, 14, 7, OUTLINE);

          // 圣诞红帽身与右垂帽尾
          rect(50, 9 + dy, 10, 3, RED);
          rect(48, 11 + dy, 16, 4, RED);
          rect(46, 15 + dy, 20, 4, RED);
          rect(44, 18 + dy, 23, 4, RED);
          rect(52, 21 + dy, 15, 3, RED);
          rect(64, 17 + dy, 7, 3, RED);

          // 像素立体高光与暗影
          rect(50, 10 + dy, 5, 2, RED_HI);
          rect(48, 13 + dy, 4, 3, RED_HI);
          rect(46, 17 + dy, 3, 2, RED_HI);
          rect(61, 18 + dy, 5, 4, RED_SH);
          rect(65, 18 + dy, 4, 2, RED_SH);

          // 斜向阶梯蓬松奶白帽檐（稳扣右虎耳）
          rect(42, 22 + dy, 10, 3, FUR);
          rect(42, 25 + dy, 8, 1, FUR_SH);
          rect(50, 24 + dy, 10, 3, FUR);
          rect(50, 27 + dy, 8, 1, FUR_SH);
          rect(58, 26 + dy, 10, 3, FUR);
          rect(58, 29 + dy, 10, 1, FUR_SH);

          // 右耳外侧垂落小白绒球
          rect(69, 21 + dy, 5, 5, FUR);
          rect(68, 22 + dy, 7, 3, FUR);
          rect(70, 25 + dy, 4, 1, FUR_SH);
        }

        // 3. 高推理像素黑框眼镜（清透镜片保留豆豆眼，带镜片斜反光）
        if (ov.glasses) {
          const dy = curState === 'running' ? (phase % 2 === 0 ? -1 : 1) : 0;
          const gy = 52 + dy;
          // 镜腿与鼻梁桥
          rect(17, gy + 4, 4, 2, '#2B1408');
          rect(63, gy + 4, 4, 2, '#2B1408');
          rect(37, gy + 4, 10, 2, '#2B1408');
          // 左右黑框 + 清透冷蓝镜片
          for (const gx of [21, 47]) {
            rect(gx, gy, 16, 2, '#2B1408');
            rect(gx, gy + 10, 16, 2, '#2B1408');
            rect(gx, gy, 2, 12, '#2B1408');
            rect(gx + 14, gy, 2, 12, '#2B1408');
            rect(gx + 2, gy + 2, 12, 8, 'rgba(186, 230, 253, 0.22)');
            // 镜片白色像素斜反光
            const glintStep = phase % 4;
            if (glintStep === 0 || glintStep === 1) {
              rect(gx + 3 + glintStep * 2, gy + 3, 2, 2, 'rgba(255, 255, 255, 0.85)');
              rect(gx + 5 + glintStep * 2, gy + 5, 2, 2, 'rgba(255, 255, 255, 0.65)');
            }
          }
        }

        // 4. 快模型小闪电（头顶右侧闪烁）
        if (ov.bolt) {
          const bob = phase % 2 === 0 ? -1 : 1;
          const bx = 66;
          const by = 8 + bob;
          const core = phase % 2 === 0 ? '#FEF08A' : '#FACC15';
          rect(bx + 2, by - 1, 6, 3, OUTLINE);
          rect(bx, by + 2, 8, 4, OUTLINE);
          rect(bx + 2, by + 6, 5, 4, OUTLINE);
          rect(bx + 4, by, 4, 2, core);
          rect(bx + 2, by + 2, 4, 2, core);
          rect(bx + 4, by + 4, 4, 2, core);
          rect(bx + 3, by + 6, 2, 3, '#F59E0B');
        }

        // 5. 报错救火小灭火器（右侧瓶身 + 干粉小雾气）
        if (ov.extinguisher) {
          const bob = phase % 2 === 0 ? 0 : -1;
          const ex = 67;
          const ey = 51 + bob;
          // 顶阀与把手
          rect(ex + 2, ey - 4, 6, 2, OUTLINE);
          rect(ex + 4, ey - 2, 2, 2, '#94A3B8');
          // 红瓶身
          rect(ex, ey, 10, 14, OUTLINE);
          rect(ex + 2, ey + 2, 6, 10, '#EF4444');
          rect(ex + 2, ey + 3, 2, 5, '#FCA5A5');
          // 喷嘴干粉小泡沫（两帧交替）
          if (phase % 2 === 0) {
            rect(ex + 10, ey - 2, 3, 2, 'rgba(248, 250, 252, 0.92)');
            rect(ex + 12, ey - 5, 2, 2, 'rgba(226, 232, 240, 0.78)');
          } else {
            rect(ex + 11, ey - 4, 3, 3, 'rgba(248, 250, 252, 0.88)');
            rect(ex + 13, ey - 1, 2, 2, 'rgba(226, 232, 240, 0.72)');
          }
        }

        // 6. 连肝喝水暖茶杯（左侧小手旁 + 热气）
        if (ov.teacup) {
          const tx = 2;
          const ty = 58;
          // 热气两帧飘动
          const steamShift = phase % 2 === 0 ? 0 : -2;
          rect(tx + 3, ty - 6 + steamShift, 2, 3, 'rgba(255, 255, 255, 0.86)');
          rect(tx + 7, ty - 8 - steamShift, 2, 3, 'rgba(255, 255, 255, 0.72)');
          // 杯身与茶汤
          rect(tx, ty, 12, 10, OUTLINE);
          rect(tx + 11, ty + 2, 3, 5, OUTLINE);
          rect(tx + 2, ty + 2, 8, 6, '#FFFBEB');
          rect(tx + 2, ty + 2, 8, 2, '#D97706');
          rect(tx + 11, ty + 3, 1, 3, '#FFFBEB');
        }

        // 7. 长任务完工像素小烟花（头顶双簇星屑）
        if (ov.fireworks && fireworksStartMs > 0) {
          const p = Math.min(1, Math.max(0, (nowMs - fireworksStartMs) / 1800));
          const alpha = p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.28) : 1;
          if (alpha > 0.05) {
            const sparks = [
              { cx: 20, cy: 18, vx: -14, vy: -12, col: '#FBBF24' },
              { cx: 20, cy: 18, vx: -8, vy: -18, col: '#FB7185' },
              { cx: 20, cy: 18, vx: 6, vy: -16, col: '#34D399' },
              { cx: 20, cy: 18, vx: 12, vy: -8, col: '#60A5FA' },
              { cx: 64, cy: 16, vx: -12, vy: -14, col: '#F472B6' },
              { cx: 64, cy: 16, vx: -4, vy: -18, col: '#FBBF24' },
              { cx: 64, cy: 16, vx: 10, vy: -15, col: '#38BDF8' },
              { cx: 64, cy: 16, vx: 14, vy: -7, col: '#4ADE80' }
            ];
            ctx.save();
            ctx.globalAlpha = alpha;
            for (let i = 0; i < sparks.length; i++) {
              const sp = sparks[i];
              if (p > 0.5 && (phase + i) % 3 === 0) continue;
              const px = sp.cx + sp.vx * p;
              const py = sp.cy + sp.vy * p + 12 * p * p;
              if (px >= 1 && px <= 81 && py >= 1 && py <= 44) {
                rect(px, py, 2.2, 2.2, sp.col);
              }
            }
            ctx.restore();
          }
        }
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

        if (petSpec.id === PIXEL_XIAODOU_ID) {
          drawPixelXiaodouOverlays(ctx, canvasEl.width, canvasEl.height, latestOverlays, frameIdx, Date.now());
        }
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
        const baseFps = Number(spec.fps) || 0;
        const fps = latestOverlays.fireworks ? Math.max(baseFps, 12) : latestOverlays.needsAnim ? Math.max(baseFps, 5) : baseFps;
        const frames = Math.max(1, Number(spec.frames) || 1);
        if (fps <= 0 || (frames <= 1 && !latestOverlays.needsAnim)) return;

        const intervalMs = Math.max(65, Math.round(1000 / fps));
        spriteTimer = setTimeout(() => {
          spriteTimer = 0;
          frameIdx = (frameIdx + 1) % Math.max(frames, 12);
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

        const minX = rect.left + 10;
        const maxX = Math.max(minX, rect.right - ACTOR_W - 10);
        const px = Math.round(minX + (maxX - minX) * clampCompanionRatio(xRatio));
        const py = Math.round(rect.top - ACTOR_H + 3);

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
        if (disposed || !roamingEnabled) return;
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

        const approvalBarExpanded = Boolean(window.__isdouApprovalBar?.isExpanded?.());
        if (signals.approvalCount > 0 && signals.firstApproval) {
          if (approvalBarExpanded) {
            pillEl.setAttribute('data-visible', 'false');
            pillEl.setAttribute('data-interactive', 'false');
            return;
          }
          pillEl.setAttribute('data-tone', 'warn');
          pillEl.setAttribute('data-interactive', 'true');
          pillTextEl.textContent =
            signals.approvalCount > 1
              ? `${signals.approvalCount} 个待确认 · 点击展开`
              : '待确认 · 点击展开';
          pillEl.setAttribute('data-visible', 'true');
          return;
        }

        if (latestOverlays.teacup && !isHovering) {
          pillEl.setAttribute('data-tone', 'hydration');
          pillEl.setAttribute('data-interactive', 'true');
          pillTextEl.textContent = hydrationText;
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
          label = petSpec.id === PIXEL_XIAODOU_ID ? '小豆救火中 · 连接或执行异常' : '连接或执行异常';
        } else if (curState === 'waiting') {
          tone = 'warn';
          label = '等待响应中…';
        } else if (curState === 'running') {
          tone = 'running';
          label = signals.highEffort
            ? '戴眼镜深度思考中'
            : signals.fastModel
              ? '闪电加速干活中'
              : '正在干活中…';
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

        // 累计连续专注时长用于 90 分钟温和喝水彩蛋（离开超 10 分钟清零）
        const focusDt = Math.max(0, Math.min(10000, now - lastFocusTickMs));
        lastFocusTickMs = now;
        if (document.hidden || (now - lastActivityMs > HYDRATION_RESET_GAP_MS && signals.sessionState !== 'running')) {
          if (now - lastActivityMs > HYDRATION_RESET_GAP_MS) {
            activeFocusAccumMs = 0;
          }
        } else if (signals.sessionState === 'running' || now - lastActivityMs < 5 * 60 * 1000) {
          activeFocusAccumMs += focusDt;
        }

        if (signals.sessionState === 'running' || signals.approvalCount > 0) {
          lastActivityMs = now;
        }
        if (prevSessionState !== 'running' && signals.sessionState === 'running') {
          runningStartedAtMs = now;
        }
        if (prevSessionState === 'running' && signals.sessionState === 'idle') {
          celebrateUntilMs = now + 1800;
          lastActivityMs = now;
          if (
            petSpec.id === PIXEL_XIAODOU_ID &&
            runningStartedAtMs > 0 &&
            now - runningStartedAtMs >= LONG_TASK_FIREWORKS_MS
          ) {
            fireworksStartMs = now;
            fireworksUntilMs = now + 1850;
          }
          runningStartedAtMs = 0;
        } else if (signals.sessionState !== 'running') {
          runningStartedAtMs = 0;
        }
        prevSessionState = signals.sessionState;

        if (
          petSpec.id === PIXEL_XIAODOU_ID &&
          activeFocusAccumMs >= HYDRATION_THRESHOLD_MS &&
          signals.sessionState === 'idle' &&
          signals.approvalCount === 0 &&
          !document.hidden &&
          hydrationUntilMs <= now
        ) {
          activeFocusAccumMs = 0;
          hydrationText = HYDRATION_LINES[hydrationPromptIdx % HYDRATION_LINES.length];
          hydrationPromptIdx += 1;
          hydrationUntilMs = now + HYDRATION_SHOW_MS;
          lastActivityMs = now;
        }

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

        const previewActive = previewOverrideUntilMs > now && previewOverrideKind;
        const effectiveOverlays = resolvePixelXiaodouOverlays({
          petId: petSpec.id,
          poseState: previewActive && previewOverrideKind === 'extinguisher' ? 'failed' : previewActive && (previewOverrideKind === 'glasses' || previewOverrideKind === 'bolt') ? 'running' : nextState,
          sessionState: previewActive && previewOverrideKind === 'extinguisher' ? 'error' : signals.sessionState,
          highEffort: previewActive ? previewOverrideKind === 'glasses' : signals.highEffort,
          fastModel: previewActive ? previewOverrideKind === 'bolt' : signals.fastModel,
          fireworksUntilMs: previewActive && previewOverrideKind === 'fireworks' ? previewOverrideUntilMs : fireworksUntilMs,
          hydrationActive: previewActive ? previewOverrideKind === 'hydration' : hydrationUntilMs > now,
          now
        });
        const overlaysChanged =
          effectiveOverlays.glasses !== latestOverlays.glasses ||
          effectiveOverlays.bolt !== latestOverlays.bolt ||
          effectiveOverlays.extinguisher !== latestOverlays.extinguisher ||
          effectiveOverlays.fireworks !== latestOverlays.fireworks ||
          effectiveOverlays.teacup !== latestOverlays.teacup ||
          effectiveOverlays.nightMoon !== latestOverlays.nightMoon ||
          effectiveOverlays.holiday !== latestOverlays.holiday;
        latestOverlays = effectiveOverlays;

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
        } else if (overlaysChanged && petSpec.renderMode === 'sprite') {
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

        if (hydrationUntilMs > now) {
          hydrationUntilMs = 0;
          interactKind = 'waving';
          interactUntilMs = now + 850;
          frameIdx = 0;
          refreshCompanionState();
          setTimeout(() => {
            if (!disposed) refreshCompanionState();
          }, 900);
          return;
        }

        const signals = readLiveSessionSignals();
        if (signals.approvalCount > 0 && signals.firstApproval) {
          if (typeof window.__isdouApprovalBar?.expand === 'function' && !window.__isdouApprovalBar.isExpanded?.()) {
            window.__isdouApprovalBar.expand();
            refreshCompanionState();
            return;
          }
          if (typeof window.__isdouSidebarAttention?.navigate === 'function') {
            window.__isdouSidebarAttention.navigate(signals.firstApproval.cid, signals.firstApproval.projectId);
            return;
          }
        }

        if (now - lastClickMs < 550) clickStreak += 1;
        else clickStreak = 1;
        lastClickMs = now;

        interactKind = clickStreak >= 2 ? 'jumping' : 'waving';
        interactUntilMs = now + (interactKind === 'jumping' ? 950 : 850);
        if (clickStreak >= 3 && petSpec.id === PIXEL_XIAODOU_ID) {
          fireworksStartMs = now;
          fireworksUntilMs = now + 1350;
          clickStreak = 0;
        }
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
          const now = Date.now();
          if (hydrationUntilMs > now) {
            hydrationUntilMs = 0;
            interactKind = 'waving';
            interactUntilMs = now + 850;
            refreshCompanionState();
            return;
          }
          const signals = readLiveSessionSignals();
          if (signals.approvalCount > 0 && signals.firstApproval) {
            if (typeof window.__isdouApprovalBar?.expand === 'function' && !window.__isdouApprovalBar.isExpanded?.()) {
              window.__isdouApprovalBar.expand();
              refreshCompanionState();
              return;
            }
            if (typeof window.__isdouSidebarAttention?.navigate === 'function') {
              window.__isdouSidebarAttention.navigate(signals.firstApproval.cid, signals.firstApproval.projectId);
            }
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

      function applyPrefs(prefs = {}) {
        if (disposed || !prefs || typeof prefs !== 'object') return;
        if (prefs.offsetRatio !== undefined && !isDragging) {
          const nextRatio = clampCompanionRatio(prefs.offsetRatio, xRatio);
          if (Math.abs(nextRatio - xRatio) > 0.0005) {
            stopRoaming();
            xRatio = nextRatio;
            applyActorPosition();
            scheduleNextRoam();
          }
        }
        if (typeof prefs.roaming === 'boolean' && prefs.roaming !== roamingEnabled) {
          roamingEnabled = prefs.roaming;
          if (!roamingEnabled) {
            stopRoaming();
            refreshCompanionState();
          } else {
            scheduleNextRoam();
          }
        }
      }

      window.__isdouCompanion = {
        getState: () => ({
          id: petSpec.id,
          state: curState,
          xRatio,
          roaming: roamingEnabled,
          overlays: Object.assign({}, latestOverlays)
        }),
        getActorRect: () => {
          if (!actorEl || !layerEl || layerEl.hidden) return null;
          return actorEl.getBoundingClientRect();
        },
        triggerEasterEgg: (kind, durationMs = 2600) => {
          if (disposed || petSpec.id !== PIXEL_XIAODOU_ID) return false;
          const now = Date.now();
          wakeUpActivity();
          if (kind === 'fireworks') {
            fireworksStartMs = now;
            fireworksUntilMs = now + Math.max(1200, Number(durationMs) || 1850);
          } else if (kind === 'hydration') {
            hydrationText = HYDRATION_LINES[hydrationPromptIdx % HYDRATION_LINES.length];
            hydrationPromptIdx += 1;
            hydrationUntilMs = now + Math.max(2000, Number(durationMs) || 4000);
          } else if (kind === 'glasses' || kind === 'bolt' || kind === 'extinguisher') {
            previewOverrideKind = kind;
            previewOverrideUntilMs = now + Math.max(1500, Number(durationMs) || 3200);
          } else {
            return false;
          }
          refreshCompanionState();
          setTimeout(() => {
            if (!disposed) refreshCompanionState();
          }, Math.max(1500, Number(durationMs) || 3200) + 120);
          return true;
        },
        wake: wakeUpActivity,
        refresh: refreshCompanionState,
        applyPrefs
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
