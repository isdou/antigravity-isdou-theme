/**
 * Part 54: 原生「isdou 主题」系统设置页与可插拔功能总控
 *
 * - 嵌入 Antigravity 原生系统设置导航栏（「isdou 主题  vX.Y.Z」），快捷键 ⌥⇧M / Alt+Shift+M
 * - 采用圆角分组卡、昼夜预览卡、状态胶囊实时预览与中性曜石黑 Switch 开关
 * - 通过 __agConfigRequest 原子同步 user/config.json 并实时热重载，原地保持开关与页签状态
 */
  if (!IS_SWARM_PLUGIN_FRAME && ENABLED) {
    (() => {
      const NAV_WRAP_ID = 'isdou-settings-nav-wrap';
      const NAV_ITEM_ID = 'isdou-settings-nav-item';
      const PANE_ID = 'isdou-settings-pane';
      const BACKDROP_ID = 'isdou-modmgr-backdrop';
      const MODAL_ID = 'isdou-modmgr-modal';

      const SUGGEST_MODELS = [
        'gemini-3.8-flash-low',
        'gemini-3.8-flash',
        'gemini-2.5-flash-lite',
        'gemini-2.5-flash'
      ];

      const BRAND_LOGO_DATA_URL = 'data:image/webp;base64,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';

      // 统一极简线性图标路径表（14px/15px，24×24 画布）
      const ICON_PATHS = {
        palette:
          '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
        activity: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
        layers:
          '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
        shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
        sidebar: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>',
        sliders:
          '<line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/><line x1="18" x2="22" y1="16" y2="16"/>',
        globe:
          '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
        gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
        grid:
          '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
        book: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
        gitBranch:
          '<line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
        gitFork:
          '<circle cx="12" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><path d="M18 9v2c0 .6-.4 1-1 1H7c-.6 0-1-.4-1-1V9"/><path d="M12 12v3"/>',
        sparkles:
          '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>',
        star:
          '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
        eye:
          '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
        eyeOff:
          '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/>',
        users:
          '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
        folder:
          '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
        rotate:
          '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
        zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
        search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
        plug: '<path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>',
        code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
        terminal: '<polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/>',
        check: '<polyline points="20 6 9 17 4 12"/>',
        arrowUpRight: '<path d="M7 17 17 7"/><path d="M7 7h10v10"/>',
        density: '<line x1="3" x2="21" y1="6" y2="6"/><line x1="3" x2="15" y1="12" y2="12"/><line x1="3" x2="18" y1="18" y2="18"/>',
        database:
          '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
        columns:
          '<rect x="3" y="3" width="5" height="18" rx="1.4"/><rect x="9.5" y="3" width="5" height="12" rx="1.4"/><rect x="16" y="3" width="5" height="15" rx="1.4"/>',
        paw:
          '<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"/>'
      };

      const MODULE_ICON = {
        theme: 'sidebar',
        composerBar: 'sliders',
        companion: 'paw',
        metrics: 'gauge',
        assetLibrary: 'grid',
        filePreview: 'eye',
        projectBoard: 'columns',
        skillDex: 'book',
        worktreeCleaner: 'gitBranch',
        articleStudio: 'sparkles',
        conversationFork: 'gitFork',
        promptSuggestions: 'sparkles',
        projectHider: 'eyeOff',
        accountSwitcher: 'users',
        folderDrop: 'folder',
        approvalBar: 'check',
        modelSubagents: 'plug',
        nodeScanner: 'globe',
        quotaResume: 'rotate',
        deadlockHealer: 'zap',
        zoomShortcuts: 'search',
        cdpAutoRelaunch: 'plug',
        customCss: 'palette',
        customJs: 'code'
      };

      const SECTION_META = [
        { id: 'appearance', label: '核心外观', icon: 'palette' },
        { id: 'productivity', label: '工作台与效率增强', icon: 'layers' },
        { id: 'system', label: '更新、守护与扩展', icon: 'shield' }
      ];

      let disposed = false;
      let tabActive = false;
      let fallbackModalOpen = false;
      let busy = false;
      let snapshot = null;
      let domObs = null;
      let syncRaf = 0;
      let reqSeq = 1;
      const pendingReqs = new Map();

      function svgIcon(name, size = 14) {
        const d = ICON_PATHS[name] || ICON_PATHS.layers;
        return (
          `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" ` +
          `stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
        );
      }

      function esc(str) {
        return String(str == null ? '' : str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      window.__ag_on_config_response = (reqId, payload) => {
        const cb = pendingReqs.get(String(reqId));
        if (!cb) return;
        pendingReqs.delete(String(reqId));
        cb(payload);
      };

      function callConfig(payload = {}) {
        return new Promise((resolve) => {
          if (typeof window.__agConfigRequest !== 'function') {
            resolve({ ok: false, error: '配置服务未连接' });
            return;
          }
          const reqId = 'cfg_' + Date.now() + '_' + reqSeq++;
          const timer = setTimeout(() => {
            if (pendingReqs.has(reqId)) {
              pendingReqs.delete(reqId);
              resolve({ ok: false, error: '操作超时' });
            }
          }, 12000);
          pendingReqs.set(reqId, (res) => {
            clearTimeout(timer);
            resolve(res || { ok: false, error: '空响应' });
          });
          try {
            window.__agConfigRequest(JSON.stringify(Object.assign({ reqId }, payload)));
          } catch (err) {
            clearTimeout(timer);
            pendingReqs.delete(reqId);
            resolve({ ok: false, error: err?.message || '调用失败' });
          }
        });
      }

      function showToast(text, tone = 'ok') {
        if (!document.body || !text) return;
        let toast = document.getElementById('isdou-drop-toast');
        if (!toast) {
          toast = document.createElement('div');
          toast.id = 'isdou-drop-toast';
          toast.setAttribute('data-ag-i18n-exclude', 'true');
          document.body.appendChild(toast);
        }
        toast.dataset.tone = tone;
        toast.textContent = text;
        toast.classList.add('is-visible');
        clearTimeout(toast.__mmTimer);
        toast.__mmTimer = setTimeout(() => toast.classList.remove('is-visible'), 2200);
      }

      function getFallbackCatalog() {
        return [
          { id: 'theme', group: 'appearance', label: '极简主题与侧栏', shortcut: '' },
          { id: 'composerBar', group: 'appearance', label: '实时配额与上下文徽章', shortcut: '' },
          { id: 'companion', group: 'appearance', label: '小豆工作台伴侣', shortcut: '' },
          { id: 'metrics', group: 'appearance', label: '会话与回答统计', shortcut: '' },
          { id: 'assetLibrary', group: 'productivity', label: '项目 UI 资产库', shortcut: '⌥⇧A · @@' },
          { id: 'filePreview', group: 'productivity', label: '右侧文件渲染预览', shortcut: '' },
          { id: 'projectBoard', group: 'productivity', label: '项目进度看板', shortcut: '⌥⇧B' },
          { id: 'skillDex', group: 'productivity', label: 'SkillDex 技能图鉴', shortcut: '⌘⇧K' },
          { id: 'worktreeCleaner', group: 'productivity', label: 'Worktree 清理工作台', shortcut: '⌥⇧W' },
          { id: 'articleStudio', group: 'productivity', label: 'Article Studio 写作插件', shortcut: '' },
          { id: 'conversationFork', group: 'productivity', label: '对话分支 Fork', shortcut: '' },
          { id: 'promptSuggestions', group: 'productivity', label: 'Tab 提示词联想', shortcut: 'Tab' },
          { id: 'projectHider', group: 'productivity', label: '侧栏项目隐藏', shortcut: '' },
          { id: 'accountSwitcher', group: 'productivity', label: '原生一键切号', shortcut: '' },
          { id: 'folderDrop', group: 'productivity', label: '拖放文件夹打开项目', shortcut: '' },
          { id: 'approvalBar', group: 'productivity', label: '后台审批悬浮条与返航', shortcut: '⌥⇧←' },
          { id: 'modelSubagents', group: 'productivity', label: '外部模型 Subagent 工坊', shortcut: '⌥⇧S' },
          { id: 'nodeScanner', group: 'productivity', label: 'AI 节点送中体检台', shortcut: '⌥⇧G' },
          { id: 'quotaResume', group: 'productivity', label: '配额恢复自动续跑', shortcut: '' },
          { id: 'deadlockHealer', group: 'system', label: '设置防卡死修复', shortcut: '' },
          { id: 'zoomShortcuts', group: 'system', label: '缩放快捷键', shortcut: '⌘ +/-/0' },
          { id: 'cdpAutoRelaunch', group: 'system', label: 'CDP 守护与自动重连', shortcut: '' },
          { id: 'customCss', group: 'system', label: '自定义 CSS 样式', shortcut: '' },
          { id: 'customJs', group: 'system', label: '自定义 JS 脚本', shortcut: '' }
        ];
      }

      function isHostDarkMode() {
        if (document.documentElement?.getAttribute('data-ag-theme-mode') === 'dark') return true;
        return Boolean(document.body?.classList?.contains('dark'));
      }

      function buildThemeCardMarkup(mode, activeMode) {
        const isDark = mode === 'dark';
        const active = activeMode === mode;
        const vars = isDark
          ? '--wf-sidebar:#141518;--wf-canvas:#0f1013;--wf-surface:#1c1e24;--wf-line:rgba(255,255,255,0.09);--wf-muted:#8f96a3;--wf-accent:#818cf8;'
          : '--wf-sidebar:#f7f8fa;--wf-canvas:#ffffff;--wf-surface:#f3f4f6;--wf-line:rgba(15,23,42,0.085);--wf-muted:#6b7280;--wf-accent:#18181b;';
        const swatches = isDark ? ['#0f1013', '#1c1e24', '#818cf8'] : ['#ffffff', '#f4f5f7', '#18181b'];
        const title = isDark ? 'Obsidian 深色' : 'Daylight 浅色';
        return (
          `<button type="button" class="mm-theme-card${active ? ' is-active' : ''}" data-mm-theme-card="${mode}" ` +
          `title="跟随宿主主题模式，点击可前往「外观界面」切换深浅">` +
          `<span class="mm-wireframe" style="${vars}">` +
          `<span class="mm-wf-sidebar">` +
          `<span class="mm-wf-sb-bar" style="top:14%"></span>` +
          `<span class="mm-wf-sb-bar" style="top:28%;opacity:0.75"></span>` +
          `<span class="mm-wf-sb-bar" style="top:42%;width:52%;opacity:0.55"></span>` +
          `<span class="mm-wf-sb-dot"></span>` +
          `</span>` +
          `<span class="mm-wf-canvas">` +
          `<span class="mm-wf-hdr"></span>` +
          `<span class="mm-wf-user"></span>` +
          `<span class="mm-wf-line-1"></span>` +
          `<span class="mm-wf-line-2"></span>` +
          `<span class="mm-wf-popover">` +
          `<span class="mm-wf-pop-row"><span class="mm-wf-pop-dot" style="background:#34d399"></span><span class="mm-wf-pop-bar"></span></span>` +
          `<span class="mm-wf-pop-row"><span class="mm-wf-pop-dot" style="background:var(--wf-accent)"></span><span class="mm-wf-pop-bar"></span></span>` +
          `<span class="mm-wf-pop-row"><span class="mm-wf-pop-dot" style="background:#fbbf24"></span><span class="mm-wf-pop-bar"></span></span>` +
          `</span>` +
          `<span class="mm-wf-composer"><span class="mm-wf-composer-txt"></span><span class="mm-wf-composer-send"></span></span>` +
          `</span>` +
          `</span>` +
          `<span class="mm-theme-meta">` +
          `<span class="mm-theme-name-wrap"><span class="mm-theme-name">${title}</span>` +
          `<span class="mm-theme-swatches">${swatches.map((c) => `<span class="mm-theme-swatch" style="background:${c}"></span>`).join('')}</span>` +
          `</span>` +
          `<span class="mm-theme-badge" data-mm-theme-badge="${mode}" ${active ? '' : 'hidden'}>${svgIcon('check', 10)}<span>当前</span></span>` +
          `</span>` +
          `</button>`
        );
      }

      function renderSwitch(attrs, checked, ariaLabel) {
        return (
          `<button type="button" class="mm-switch" role="switch" aria-checked="${Boolean(checked)}" ` +
          `aria-label="${esc(ariaLabel)}" ${attrs} ${busy ? 'disabled' : ''}><span></span></button>`
        );
      }

      function buildModuleRowMarkup(item, modState, prefState) {
        const checked = modState[item.id] !== false;
        const iconName = MODULE_ICON[item.id] || 'layers';
        const kbdHtml = item.shortcut ? `<kbd class="mm-kbd">${esc(item.shortcut)}</kbd>` : '';
        let extraCtrl = '';
        if (item.id === 'promptSuggestions') {
          const curModel = prefState.promptSuggestionModel || 'gemini-3.8-flash-low';
          const opts = Array.from(new Set([curModel, ...SUGGEST_MODELS]));
          extraCtrl =
            `<select class="mm-select" data-mm-pref-select="promptSuggestionModel" aria-label="联想模型">` +
            opts.map((m) => `<option value="${esc(m)}" ${m === curModel ? 'selected' : ''}>${esc(m)}</option>`).join('') +
            `</select>`;
        } else if (item.id === 'modelSubagents' && checked) {
          extraCtrl = `<button type="button" class="mm-btn" data-mm-open-subagents="1">打开工坊</button>`;
        } else if (item.id === 'nodeScanner' && checked) {
          extraCtrl = `<button type="button" class="mm-btn" data-mm-open-nodescan="1">打开体检台</button>`;
        }
        return (
          `<div class="mm-row">` +
          `<div class="mm-row-meta">` +
          `<span class="mm-icon-box">${svgIcon(iconName, 14)}</span>` +
          `<span class="mm-row-text"><span class="mm-row-name">${esc(item.label)}</span>${kbdHtml}${item.id === 'promptSuggestions' ? '<small>开启后会将最近一轮对话片段发送到 Antigravity 模型，并使用账号配额。</small>' : ''}</span>` +
          `</div>` +
          `<div class="mm-row-right">${extraCtrl}${renderSwitch(`data-mm-toggle="${esc(item.id)}"`, checked, item.label)}</div>` +
          `</div>`
        );
      }

      function buildSectionHeader(meta, rightHtml = '') {
        return (
          `<div class="mm-group-hdr">` +
          `<span class="mm-group-title">${svgIcon(meta.icon, 15)}<span>${esc(meta.label)}</span></span>` +
          `<span class="mm-group-right">${rightHtml}</span>` +
          `</div>`
        );
      }

      function hydrateSpriteThumbs(root) {
        if (!root) return;
        root.querySelectorAll('canvas[data-mm-sprite-thumb]').forEach((cv) => {
          if (cv.__hydrated) return;
          cv.__hydrated = true;
          const src = cv.getAttribute('data-mm-sprite-thumb') || '';
          const cols = Math.max(1, Number(cv.getAttribute('data-mm-cols')) || 8);
          const rows = Math.max(1, Number(cv.getAttribute('data-mm-rows')) || 9);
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
            const scale = Math.min(52 / cw, 52 / ch);
            const dw = Math.round(cw * scale);
            const dh = Math.round(ch * scale);
            ctx.clearRect(0, 0, 56, 56);
            ctx.drawImage(img, 0, 0, cw, ch, Math.round((56 - dw) / 2), 54 - dh, dw, dh);
          };
          img.src = src;
        });
      }

      function buildCompanionGalleryMarkup(modState, prefState) {
        if (modState.companion === false) return '';
        const list =
          snapshot?.companions?.items ||
          (Array.isArray(boot.companion?.catalog) && boot.companion.catalog.length
            ? boot.companion.catalog
            : boot.companion?.active
              ? [boot.companion.active]
              : []);
        if (!list.length) return '';
        const activeId = snapshot?.companionId || snapshot?.companions?.activeId || boot.userConfig?.companionId || 'xiaodou-claude-code';
        const roaming =
          typeof prefState.companionRoaming === 'boolean' ? prefState.companionRoaming : true;

        const cardsHtml = list
          .map((pet) => {
            const isActive = pet.id === activeId;
            const shortLabel = String(pet.name || '').split('·')[0].trim() || pet.id;
            const tag =
              pet.source === 'codex'
                ? '<span class="mm-pet-tag">Codex</span>'
                : pet.source === 'user'
                  ? '<span class="mm-pet-tag">自定义</span>'
                  : '';
            const media = pet.previewUrl
              ? `<img src="${esc(pet.previewUrl)}" alt="" width="34" height="34" decoding="async" />`
              : `<canvas data-mm-sprite-thumb="${esc(pet.spritesheetUrl || '')}" data-mm-cols="${Number(pet.columns) || 8}" data-mm-rows="${Number(pet.rows) || 9}" width="56" height="56"></canvas>`;
            return (
              `<button type="button" class="mm-pet-card${isActive ? ' is-active' : ''}" ` +
              `data-mm-pet-id="${esc(pet.id)}" title="${esc((pet.name || '') + (pet.subtitle ? ' — ' + pet.subtitle : ''))}" ${busy ? 'disabled' : ''}>` +
              `${tag}` +
              `<span class="mm-pet-thumb">${media}</span>` +
              `<span class="mm-pet-name">${esc(shortLabel)}</span>` +
              `</button>`
            );
          })
          .join('');

        return (
          `<div class="mm-pet-gallery" data-mm-pet-gallery="1">` +
          `<div class="mm-pet-bar">` +
          `<span class="mm-pet-bar-hint">输入框窗台拖拽换位 · 右键伴侣秒切形象 · 兼容 <code>~/.codex/pets</code></span>` +
          `<div class="mm-seg" role="group" aria-label="伴侣活动方式">` +
          `<button type="button" class="mm-seg-btn${roaming ? ' is-active' : ''}" data-mm-pet-roam="true">散步</button>` +
          `<button type="button" class="mm-seg-btn${!roaming ? ' is-active' : ''}" data-mm-pet-roam="false">定点</button>` +
          `</div>` +
          `</div>` +
          `<div class="mm-pet-grid">${cardsHtml}</div>` +
          `</div>`
        );
      }

      function buildPanelMarkup(showCloseBtn = false) {
        const catalog = (snapshot && Array.isArray(snapshot.catalog) && snapshot.catalog) || getFallbackCatalog();
        const modState = (snapshot && snapshot.modules) || MODULES;
        const masterEnabled = snapshot ? snapshot.enabled !== false : ENABLED;
        const prefState = {
          telemetryLayout: snapshot?.telemetryLayout || boot.telemetryLayout || 'compact',
          telemetryCacheMode: snapshot?.telemetryCacheMode || boot.telemetryCacheMode || 'session',
          promptSuggestionModel: snapshot?.promptSuggestionModel || boot.userConfig?.promptSuggestionModel || 'gemini-3.8-flash-low',
          companionRoaming:
            typeof snapshot?.companionRoaming === 'boolean'
              ? snapshot.companionRoaming
              : boot.userConfig?.companionRoaming !== false,
          quotaSource:
            snapshot?.quotaSource === 'magpie'
              ? 'magpie'
              : snapshot?.quotaSource === 'official'
                ? 'official'
                : boot.userConfig?.quotaSource === 'magpie'
                  ? 'magpie'
                  : 'official',
          autoUpdate: typeof snapshot?.autoUpdate === 'boolean' ? snapshot.autoUpdate : Boolean(boot.userConfig?.autoUpdate),
          anonymousStats:
            typeof snapshot?.anonymousStats === 'boolean'
              ? snapshot.anonymousStats
              : boot.userConfig?.anonymousStats !== false
        };
        const exts = (snapshot && Array.isArray(snapshot.extensions) && snapshot.extensions) || [];
        const onCount = catalog.filter((m) => modState[m.id] !== false).length;
        const verStr = boot.programVersion ? `v${boot.programVersion}` : 'dev';
        const activeThemeMode = isHostDarkMode() ? 'dark' : 'light';
        const hasAppearanceTab = Boolean(document.querySelector('[data-testid="settings-nav-item-Appearance"]'));

        const appearanceItems = catalog.filter((m) => m.group === 'appearance');
        const prodItems = catalog.filter((m) => m.group === 'productivity');
        const sysItems = catalog.filter((m) => m.group === 'system');

        const buildSidebarLayoutRow = () => {
          if (modState.theme === false) return '';
          const curLayout =
            snapshot?.sidebarLayout === 'classic' || (!snapshot && boot.sidebarLayout === 'classic')
              ? 'classic'
              : 'rail';
          return (
            `<div class="mm-row mm-row-sub" data-mm-sidebar-layout-sub="1">` +
            `<div class="mm-row-meta"><span class="mm-icon-box">${svgIcon('sidebar', 13)}</span><span class="mm-row-name">侧栏布局</span></div>` +
            `<div class="mm-row-right"><div class="mm-seg" role="group" aria-label="侧栏布局">` +
            `<button type="button" class="mm-seg-btn${curLayout === 'rail' ? ' is-active' : ''}" data-mm-pref="sidebarLayout" data-mm-val="rail">双层图标轨</button>` +
            `<button type="button" class="mm-seg-btn${curLayout === 'classic' ? ' is-active' : ''}" data-mm-pref="sidebarLayout" data-mm-val="classic">经典单栏</button>` +
            `</div></div></div>`
          );
        };

        const buildMetricsCacheRow = () =>
          modState.metrics === false
            ? ''
            : `<div class="mm-row mm-row-sub" data-mm-metrics-sub="1">` +
              `<div class="mm-row-meta"><span class="mm-icon-box">${svgIcon('database', 13)}</span><span class="mm-row-name">缓存命中口径</span></div>` +
              `<div class="mm-row-right"><div class="mm-seg" role="group" aria-label="缓存口径">` +
              `<button type="button" class="mm-seg-btn${prefState.telemetryCacheMode === 'session' ? ' is-active' : ''}" data-mm-pref="telemetryCacheMode" data-mm-val="session">会话累计</button>` +
              `<button type="button" class="mm-seg-btn${prefState.telemetryCacheMode === 'step' ? ' is-active' : ''}" data-mm-pref="telemetryCacheMode" data-mm-val="step">单步</button>` +
              `</div></div></div>`;

        const appearanceHtml =
          `<section class="mm-section" data-mm-group="appearance">` +
          buildSectionHeader(
            SECTION_META[0],
            (hasAppearanceTab
              ? `<button type="button" class="mm-group-link" data-mm-goto-appearance="1"><span>系统外观</span>${svgIcon('arrowUpRight', 12)}</button>`
              : '') +
              `<span data-mm-gcount="appearance">${appearanceItems.filter((m) => modState[m.id] !== false).length}/${appearanceItems.length}</span>`
          ) +
          `<div class="mm-group-card">` +
          `<div class="mm-theme-showcase">${buildThemeCardMarkup('light', activeThemeMode)}${buildThemeCardMarkup('dark', activeThemeMode)}</div>` +
          `${appearanceItems
            .map(
              (item) =>
                buildModuleRowMarkup(item, modState, prefState) +
                (item.id === 'theme' ? buildSidebarLayoutRow() : '') +
                (item.id === 'companion' ? buildCompanionGalleryMarkup(modState, prefState) : '') +
                (item.id === 'metrics' ? buildMetricsCacheRow() : '')
            )
            .join('')}` +
          `</div></section>`;

        const prodHtml = prodItems.length
          ? `<section class="mm-section" data-mm-group="productivity">` +
            buildSectionHeader(
              SECTION_META[1],
              `<span data-mm-gcount="productivity">${prodItems.filter((i) => modState[i.id] !== false).length}/${prodItems.length}</span>`
            ) +
            `<div class="mm-list">${prodItems.map((item) => buildModuleRowMarkup(item, modState, prefState)).join('')}</div>` +
            `</section>`
          : '';

        const sysHtml =
          `<section class="mm-section" data-mm-group="system">` +
          buildSectionHeader(
            SECTION_META[2],
            `<span data-mm-gcount="system">${sysItems.filter((i) => modState[i.id] !== false).length}/${sysItems.length}</span>`
          ) +
          `<div class="mm-list">` +
          `${sysItems.map((item) => buildModuleRowMarkup(item, modState, prefState)).join('')}` +
          `<div class="mm-row">` +
          `<div class="mm-row-meta"><span class="mm-icon-box">${svgIcon('rotate', 14)}</span>` +
          `<span class="mm-row-text"><span class="mm-row-name">自动检查更新</span><span class="mm-row-tag">${esc(verStr)}</span></span></div>` +
          `<div class="mm-row-right">${renderSwitch('data-mm-pref-switch="autoUpdate"', prefState.autoUpdate, '自动检查更新')}</div>` +
          `</div>` +
          `<div class="mm-row">` +
          `<div class="mm-row-meta"><span class="mm-icon-box">${svgIcon('activity', 14)}</span>` +
          `<span class="mm-row-text"><span class="mm-row-name">匿名安装统计</span><span class="mm-row-tag">仅上报版本与系统信息，不含账号或对话</span></span></div>` +
          `<div class="mm-row-right">${renderSwitch('data-mm-pref-switch="anonymousStats"', prefState.anonymousStats, '匿名安装统计')}</div>` +
          `</div>` +
          `</div></section>`;

        const extHtml = exts.length
          ? `<section class="mm-section">` +
            buildSectionHeader(
              { label: '本地扩展 (user/extensions)', icon: 'terminal' },
              `<span>${exts.filter((e) => e.enabled).length}/${exts.length}</span>`
            ) +
            `<div class="mm-list">${exts
              .map(
                (ext) =>
                  `<div class="mm-row">` +
                  `<div class="mm-row-meta"><span class="mm-icon-box">${svgIcon('plug', 14)}</span>` +
                  `<span class="mm-row-text"><span class="mm-row-name">${esc(ext.name)}</span>` +
                  (ext.version ? `<kbd class="mm-kbd">${esc(ext.version)}</kbd>` : '') +
                  `</span></div>` +
                  `<div class="mm-row-right">${renderSwitch(`data-mm-ext="${esc(ext.id)}"`, Boolean(ext.enabled), ext.name)}</div>` +
                  `</div>`
              )
              .join('')}</div></section>`
          : '';

        const pausedBanner = !masterEnabled
          ? `<div class="mm-paused-banner">` +
            `<span class="mm-paused-banner-left"><span class="mm-ver-dot" style="background:var(--mm-warn)"></span><span>扩展总开关已关闭，所有模块当前处于暂停状态</span></span>` +
            `<button type="button" class="mm-btn" data-mm-bulk="reset" ${busy ? 'disabled' : ''}>恢复</button>` +
            `</div>`
          : '';

        const supportCardHtml =
          `<div class="mm-list mm-support-card">` +
          `<div class="mm-row">` +
          `<div class="mm-row-meta"><span class="mm-icon-box mm-star-icon-box">${svgIcon('star', 14)}</span>` +
          `<span class="mm-row-text"><span class="mm-row-name">支持作者</span><span class="mm-row-tag">喜欢的话，去 GitHub 点个 Star</span></span></div>` +
          `<div class="mm-row-right"><button type="button" class="mm-btn mm-star-btn" data-mm-star="1">${svgIcon('star', 13)}<span>点个 Star</span></button></div>` +
          `</div></div>`;

        return (
          `<div class="mm-inner">` +
          `<header class="mm-pane-head">` +
          `<div class="mm-title-stack">` +
          `<span class="mm-brand-badge" aria-hidden="true"><img class="mm-brand-logo" src="${BRAND_LOGO_DATA_URL}" alt="" width="24" height="24" decoding="async" /></span>` +
          `<h2 class="mm-page-title">isdou 主题</h2>` +
          `<span class="mm-ver${masterEnabled ? '' : ' is-paused'}"><span class="mm-ver-dot"></span>` +
          `<span class="mm-ver-txt">${esc(verStr)} · ${onCount}/${catalog.length}</span></span>` +
          `</div>` +
          `<div class="mm-head-actions">` +
          `<div class="mm-master-pill"><span>总开关</span>${renderSwitch('data-mm-master="1"', masterEnabled, '扩展总开关')}</div>` +
          `<span class="mm-head-sep" aria-hidden="true"></span>` +
          `<button type="button" class="mm-btn" data-mm-bulk="all" title="提示词联想沿用单项设置" ${busy ? 'disabled' : ''}>开启常规模块</button>` +
          `<button type="button" class="mm-btn" data-mm-bulk="core" ${busy ? 'disabled' : ''}>仅留核心</button>` +
          (typeof window.__isdouThemeUpdater?.check === 'function'
            ? `<button type="button" class="mm-btn mm-btn-ghost" data-mm-check-update="1">${svgIcon('rotate', 13)}<span>检查更新</span></button>`
            : '') +
          (showCloseBtn ? `<button type="button" class="mm-btn" data-mm-close="1">关闭</button>` : '') +
          `</div>` +
          `</header>` +
          `${supportCardHtml}` +
          `${pausedBanner}` +
          `<div class="mm-body${masterEnabled ? '' : ' is-dimmed'}">${appearanceHtml}${prodHtml}${sysHtml}${extHtml}</div>` +
          `</div>`
        );
      }

      function updateSurfaceInPlace(container) {
        if (!container) return;
        const catalog = (snapshot && Array.isArray(snapshot.catalog) && snapshot.catalog) || getFallbackCatalog();
        const modState = (snapshot && snapshot.modules) || MODULES;
        const masterEnabled = snapshot ? snapshot.enabled !== false : ENABLED;
        const disabledMap = new Set((snapshot && snapshot.disabledExtensions) || []);
        const onCount = catalog.filter((m) => modState[m.id] !== false).length;
        const verStr = boot.programVersion ? `v${boot.programVersion}` : 'dev';

        const verWrap = container.querySelector('.mm-ver');
        const verTxt = container.querySelector('.mm-ver-txt');
        if (verWrap) verWrap.classList.toggle('is-paused', !masterEnabled);
        if (verTxt) verTxt.textContent = `${verStr} · ${onCount}/${catalog.length}`;

        for (const grpId of ['appearance', 'productivity', 'system']) {
          const items = catalog.filter((m) => m.group === grpId);
          const cntEl = container.querySelector(`[data-mm-gcount="${grpId}"]`);
          if (cntEl) cntEl.textContent = `${items.filter((i) => modState[i.id] !== false).length}/${items.length}`;
        }

        const bodyEl = container.querySelector('.mm-body');
        if (bodyEl) bodyEl.classList.toggle('is-dimmed', !masterEnabled);

        const activeThemeMode = isHostDarkMode() ? 'dark' : 'light';
        container.querySelectorAll('[data-mm-theme-card]').forEach((card) => {
          const m = card.getAttribute('data-mm-theme-card');
          card.classList.toggle('is-active', m === activeThemeMode);
          const badge = card.querySelector('[data-mm-theme-badge]');
          if (badge) badge.hidden = m !== activeThemeMode;
        });

        const masterBtn = container.querySelector('[data-mm-master]');
        if (masterBtn) {
          masterBtn.setAttribute('aria-checked', String(masterEnabled));
          masterBtn.disabled = busy;
        }

        container.querySelectorAll('[data-mm-bulk]').forEach((btn) => {
          btn.disabled = busy;
        });

        container.querySelectorAll('[data-mm-toggle]').forEach((btn) => {
          const key = btn.getAttribute('data-mm-toggle');
          btn.setAttribute('aria-checked', String(modState[key] !== false));
          btn.disabled = busy;
        });

        container.querySelectorAll('[data-mm-ext]').forEach((btn) => {
          const extId = btn.getAttribute('data-mm-ext');
          btn.setAttribute('aria-checked', String(!disabledMap.has(extId)));
          btn.disabled = busy;
        });

        const autoUpd = typeof snapshot?.autoUpdate === 'boolean' ? snapshot.autoUpdate : Boolean(boot.userConfig?.autoUpdate);
        const autoBtn = container.querySelector('[data-mm-pref-switch="autoUpdate"]');
        if (autoBtn) {
          autoBtn.setAttribute('aria-checked', String(autoUpd));
          autoBtn.disabled = busy;
        }
        const anonStats =
          typeof snapshot?.anonymousStats === 'boolean'
            ? snapshot.anonymousStats
            : boot.userConfig?.anonymousStats !== false;
        const anonBtn = container.querySelector('[data-mm-pref-switch="anonymousStats"]');
        if (anonBtn) {
          anonBtn.setAttribute('aria-checked', String(anonStats));
          anonBtn.disabled = busy;
        }

        const sidebarLayoutVal =
          snapshot?.sidebarLayout === 'classic' || (!snapshot && boot.sidebarLayout === 'classic')
            ? 'classic'
            : 'rail';
        container.querySelectorAll('[data-mm-pref="sidebarLayout"]').forEach((btn) => {
          btn.classList.toggle('is-active', btn.getAttribute('data-mm-val') === sidebarLayoutVal);
        });
        const sidebarLayoutSubEl = container.querySelector('[data-mm-sidebar-layout-sub]');
        if (sidebarLayoutSubEl) sidebarLayoutSubEl.hidden = modState.theme === false;

        const cacheVal = snapshot?.telemetryCacheMode || boot.telemetryCacheMode || 'session';
        window.__agTelemetryCacheMode = cacheVal;
        container.querySelectorAll('[data-mm-pref="telemetryCacheMode"]').forEach((btn) => {
          btn.classList.toggle('is-active', btn.getAttribute('data-mm-val') === cacheVal);
        });
        const metricsSubEl = container.querySelector('[data-mm-metrics-sub]');
        if (metricsSubEl) metricsSubEl.hidden = modState.metrics === false;

        const sel = container.querySelector('[data-mm-pref-select="promptSuggestionModel"]');
        if (sel && snapshot?.promptSuggestionModel) sel.value = snapshot.promptSuggestionModel;

        const activePetId =
          snapshot?.companionId || snapshot?.companions?.activeId || boot.userConfig?.companionId || 'xiaodou-claude-code';
        container.querySelectorAll('[data-mm-pet-id]').forEach((card) => {
          card.classList.toggle('is-active', card.getAttribute('data-mm-pet-id') === activePetId);
          card.disabled = busy;
        });
        const roamVal =
          typeof snapshot?.companionRoaming === 'boolean'
            ? snapshot.companionRoaming
            : boot.userConfig?.companionRoaming !== false;
        container.querySelectorAll('[data-mm-pet-roam]').forEach((btn) => {
          btn.classList.toggle('is-active', (btn.getAttribute('data-mm-pet-roam') === 'true') === roamVal);
          btn.disabled = busy;
        });
      }

      function openProjectOnGitHub() {
        const url = 'https://github.com/isdou/antigravity-isdou-theme';
        try {
          if (typeof window.electronNative?.openExternal === 'function') {
            window.electronNative.openExternal(url);
            return;
          }
        } catch {}
        window.open(url, '_blank', 'noopener,noreferrer');
      }

      function jumpToAppearanceTab() {
        const target = document.querySelector('[data-testid="settings-nav-item-Appearance"]');
        if (!target) return;
        tabActive = false;
        window.__isdouModMgrRestore = null;
        syncSettingsTabVisuals();
        target.click();
      }

      function wirePanelEvents(container, isStandalone = false) {
        if (!container) return;

        if (isStandalone) {
          container.querySelector('[data-mm-close]')?.addEventListener('click', closeFallbackModal);
        }
        container.querySelector('[data-mm-goto-appearance]')?.addEventListener('click', jumpToAppearanceTab);
        container.querySelectorAll('[data-mm-theme-card]').forEach((card) => {
          card.addEventListener('click', jumpToAppearanceTab);
        });
        container.querySelector('[data-mm-check-update]')?.addEventListener('click', () => {
          void window.__isdouThemeUpdater?.check?.();
        });
        container.querySelector('[data-mm-star]')?.addEventListener('click', openProjectOnGitHub);
        container.querySelector('[data-mm-master]')?.addEventListener('click', () => {
          const masterEnabled = snapshot ? snapshot.enabled !== false : ENABLED;
          void applyMutation({ action: 'setGlobalEnabled', value: !masterEnabled });
        });
        container.querySelectorAll('[data-mm-bulk]').forEach((btn) => {
          btn.addEventListener('click', () => {
            void applyMutation({ action: 'setModulesBulk', mode: btn.getAttribute('data-mm-bulk') });
          });
        });
        container.querySelectorAll('[data-mm-toggle]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const key = btn.getAttribute('data-mm-toggle');
            const modState = (snapshot && snapshot.modules) || MODULES;
            const nextVal = modState[key] === false;
            void applyMutation({ action: 'toggleModule', key, value: nextVal });
          });
        });
        container.querySelectorAll('[data-mm-ext]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const extId = btn.getAttribute('data-mm-ext');
            const cur = btn.getAttribute('aria-checked') === 'true';
            void applyMutation({ action: 'toggleExtension', extId, value: !cur });
          });
        });
        container.querySelectorAll('[data-mm-pref]').forEach((btn) => {
          btn.addEventListener('click', () => {
            void applyMutation({
              action: 'setPreference',
              key: btn.getAttribute('data-mm-pref'),
              value: btn.getAttribute('data-mm-val')
            });
          });
        });
        container.querySelectorAll('[data-mm-pref-select]').forEach((sel) => {
          sel.addEventListener('change', (e) => {
            void applyMutation({
              action: 'setPreference',
              key: e.target.getAttribute('data-mm-pref-select'),
              value: e.target.value
            });
          });
        });
        container.querySelector('[data-mm-pref-switch="autoUpdate"]')?.addEventListener('click', (e) => {
          const cur = e.currentTarget.getAttribute('aria-checked') === 'true';
          void applyMutation({ action: 'setPreference', key: 'autoUpdate', value: !cur });
        });
        container.querySelector('[data-mm-pref-switch="anonymousStats"]')?.addEventListener('click', (e) => {
          const cur = e.currentTarget.getAttribute('aria-checked') === 'true';
          void applyMutation({ action: 'setPreference', key: 'anonymousStats', value: !cur });
        });
        container.querySelectorAll('[data-mm-pet-id]').forEach((card) => {
          card.addEventListener('click', () => {
            const petId = card.getAttribute('data-mm-pet-id');
            if (petId) void applyMutation({ action: 'setPreference', key: 'companionId', value: petId });
          });
        });
        container.querySelectorAll('[data-mm-pet-roam]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const nextRoam = btn.getAttribute('data-mm-pet-roam') === 'true';
            void applyMutation({ action: 'setPreference', key: 'companionRoaming', value: nextRoam });
          });
        });
        container.querySelector('[data-mm-open-subagents="1"]')?.addEventListener('click', () => {
          window.__isdouModelSubagents?.open?.();
        });
        container.querySelector('[data-mm-open-nodescan="1"]')?.addEventListener('click', () => {
          window.__isdouNodeScanner?.open?.({ autoCheckCurrent: true });
        });
        hydrateSpriteThumbs(container);
      }

      function getNativeSettingsElements() {
        const modal = document.querySelector('.settings-modal-container');
        if (!modal) return null;
        const sidebar = modal.querySelector('[data-testid="settings-sidebar"]');
        const splitRoot = modal.querySelector('[data-split-root="true"]');
        const rightCol = splitRoot && splitRoot.children && splitRoot.children[1];
        const scrollBox = rightCol?.querySelector('.overflow-auto') || rightCol;
        const nativeContent = scrollBox ? Array.from(scrollBox.children).find((c) => c.id !== PANE_ID) : null;
        return { modal, sidebar, scrollBox, nativeContent };
      }

      function syncSettingsTabVisuals() {
        const els = getNativeSettingsElements();
        if (!els) return;
        const navBtn = document.getElementById(NAV_ITEM_ID);
        const navSpan = navBtn?.querySelector('.isdou-nav-label');
        const pane = document.getElementById(PANE_ID);

        if (els.sidebar) {
          if (tabActive) els.sidebar.setAttribute('data-isdou-tab-selected', 'true');
          else els.sidebar.removeAttribute('data-isdou-tab-selected');
        }
        if (navBtn) {
          navBtn.setAttribute('data-isdou-active', tabActive ? 'true' : 'false');
          if (navSpan) {
            navSpan.classList.toggle('text-foreground', tabActive);
            navSpan.classList.toggle('text-secondary-foreground', !tabActive);
          }
        }
        if (els.nativeContent) {
          if (tabActive) {
            els.nativeContent.style.setProperty('display', 'none', 'important');
          } else if (els.nativeContent.style.display === 'none') {
            els.nativeContent.style.removeProperty('display');
          }
        }
        if (pane) {
          pane.hidden = !tabActive;
        }
      }

      function renderActiveSurface() {
        const pane = document.getElementById(PANE_ID);
        if (pane && tabActive) {
          const existingSwitches = pane.querySelectorAll('[data-mm-toggle]');
          const extCountMatch = (snapshot?.extensions?.length || 0) === pane.querySelectorAll('[data-mm-ext]').length;
          const modStateNow = (snapshot && snapshot.modules) || MODULES;
          const wantPetCount = modStateNow.companion === false ? 0 : snapshot?.companions?.items?.length || 0;
          const curPetCount = pane.querySelectorAll('[data-mm-pet-id]').length;
          if (existingSwitches.length > 0 && (!snapshot || (extCountMatch && wantPetCount === curPetCount))) {
            updateSurfaceInPlace(pane);
          } else {
            const prevScroll = pane.scrollTop || 0;
            pane.innerHTML = buildPanelMarkup(false);
            wirePanelEvents(pane, false);
            if (prevScroll > 0) pane.scrollTop = prevScroll;
          }
        }
        const modal = document.getElementById(MODAL_ID);
        if (modal && fallbackModalOpen) {
          const modStateNow = (snapshot && snapshot.modules) || MODULES;
          const wantPetCount = modStateNow.companion === false ? 0 : snapshot?.companions?.items?.length || 0;
          const curPetCount = modal.querySelectorAll('[data-mm-pet-id]').length;
          if (modal.querySelectorAll('[data-mm-toggle]').length > 0 && (!snapshot || wantPetCount === curPetCount)) {
            updateSurfaceInPlace(modal);
          } else {
            const prevScroll = modal.scrollTop || 0;
            modal.innerHTML = buildPanelMarkup(true);
            wirePanelEvents(modal, true);
            if (prevScroll > 0) modal.scrollTop = prevScroll;
          }
        }
      }

      function syncSettingsInjection() {
        if (disposed) return;
        const els = getNativeSettingsElements();
        if (!els || !els.sidebar || !els.scrollBox) {
          tabActive = false;
          return;
        }

        const anchorItem = (
          els.sidebar.querySelector('[data-testid="settings-nav-item-Appearance"]') ||
          els.sidebar.querySelector('[data-testid="settings-nav-item-Browser"]')
        )?.closest('.group\\/nav-item');
        const listHost = anchorItem?.parentElement || els.sidebar.querySelector('.flex.flex-col.gap-0\\.5');
        let wrap = document.getElementById(NAV_WRAP_ID);
        if (listHost && !wrap) {
          const verTag = boot.programVersion ? `v${boot.programVersion}` : '';
          wrap = document.createElement('div');
          wrap.id = NAV_WRAP_ID;
          wrap.className = 'relative group/nav-item mx-2';
          wrap.setAttribute('data-ag-i18n-exclude', 'true');
          wrap.innerHTML =
            `<button type="button" id="${NAV_ITEM_ID}" data-testid="settings-nav-item-isdou-theme" ` +
            `class="flex items-center gap-1.5 w-full px-2 py-1 rounded-lg cursor-pointer border-none text-left transition-all outline-none hover:bg-sidebar-muted">` +
            `<span class="isdou-nav-ico"><img class="isdou-nav-logo" src="${BRAND_LOGO_DATA_URL}" alt="" width="17" height="17" decoding="async" /></span>` +
            `<span class="isdou-nav-label transition-colors select-none truncate flex-1 text-secondary-foreground group-hover/nav-item:text-foreground">isdou 主题</span>` +
            (verTag ? `<span class="isdou-nav-badge">${esc(verTag)}</span>` : '') +
            `</button>`;
          if (anchorItem && anchorItem.nextSibling) listHost.insertBefore(wrap, anchorItem.nextSibling);
          else listHost.appendChild(wrap);

          wrap.querySelector(`#${NAV_ITEM_ID}`)?.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            activateSettingsTab();
          });
        } else if (wrap && anchorItem && anchorItem.parentElement) {
          if (wrap.parentElement !== anchorItem.parentElement || wrap.previousElementSibling !== anchorItem) {
            anchorItem.insertAdjacentElement('afterend', wrap);
          }
        }

        if (!document.getElementById(PANE_ID)) {
          const pane = document.createElement('div');
          pane.id = PANE_ID;
          pane.hidden = !tabActive;
          pane.setAttribute('data-ag-i18n-exclude', 'true');
          pane.addEventListener('pointerdown', (e) => e.stopPropagation());
          pane.addEventListener('click', (e) => e.stopPropagation());
          els.scrollBox.appendChild(pane);
        }

        syncSettingsTabVisuals();
        if (tabActive) renderActiveSurface();
      }

      function activateSettingsTab(restoreScrollTop = 0) {
        tabActive = true;
        syncSettingsInjection();
        renderActiveSurface();
        const pane = document.getElementById(PANE_ID);
        if (pane && restoreScrollTop > 0) pane.scrollTop = restoreScrollTop;
        void refreshSnapshot();
      }

      async function openThemeSettings() {
        if (disposed) return;
        const els = getNativeSettingsElements();
        if (els) {
          activateSettingsTab();
          return;
        }
        const nativeSettingsBtn = document.querySelector('[data-testid="settings-button"]');
        if (nativeSettingsBtn) {
          nativeSettingsBtn.click();
          for (let i = 0; i < 15; i++) {
            await new Promise((r) => setTimeout(r, 40));
            if (getNativeSettingsElements()) {
              activateSettingsTab();
              return;
            }
          }
        }
        openFallbackModal();
      }

      function openFallbackModal(restoreScrollTop = 0) {
        if (!document.body || disposed) return;
        let bd = document.getElementById(BACKDROP_ID);
        if (!bd) {
          bd = document.createElement('div');
          bd.id = BACKDROP_ID;
          bd.setAttribute('data-ag-i18n-exclude', 'true');
          bd.innerHTML = `<div id="${MODAL_ID}" aria-modal="true" aria-label="isdou 主题"></div>`;
          bd.addEventListener('click', (e) => {
            if (e.target === bd) closeFallbackModal();
          });
          document.body.appendChild(bd);
        }
        fallbackModalOpen = true;
        bd.querySelector(`#${MODAL_ID}`)?.setAttribute('role', 'dialog');
        bd.setAttribute('data-open', 'true');
        renderActiveSurface();
        const modal = document.getElementById(MODAL_ID);
        if (modal && restoreScrollTop > 0) modal.scrollTop = restoreScrollTop;
        void refreshSnapshot();
      }

      function closeFallbackModal() {
        fallbackModalOpen = false;
        window.__isdouModMgrRestore = null;
        const bd = document.getElementById(BACKDROP_ID);
        if (bd) {
          bd.setAttribute('data-open', 'false');
          bd.querySelector(`#${MODAL_ID}`)?.removeAttribute('role');
        }
      }

      async function refreshSnapshot() {
        const res = await callConfig({ action: 'getSnapshot' });
        if (!disposed && res?.ok) {
          snapshot = res;
          if (tabActive || fallbackModalOpen) renderActiveSurface();
        }
      }

      async function applyMutation(payload) {
        if (busy || disposed) return;
        busy = true;
        const paneScroll =
          document.getElementById(PANE_ID)?.scrollTop ||
          document.getElementById(MODAL_ID)?.scrollTop ||
          0;
        if (payload.action === 'setGlobalEnabled' && payload.value === false) {
          window.__isdouModMgrRestore = null;
        } else if (tabActive || fallbackModalOpen) {
          window.__isdouModMgrRestore = { mode: tabActive ? 'settings' : 'fallback', scrollTop: paneScroll };
        }
        renderActiveSurface();
        const res = await callConfig(payload);
        if (disposed) return;
        busy = false;
        if (res?.ok) {
          snapshot = res;
          if (payload.action === 'setGlobalEnabled' && res.enabled === false) {
            closeFallbackModal();
            tabActive = false;
            syncSettingsTabVisuals();
          } else {
            renderActiveSurface();
          }
          showToast('配置已热更新', 'ok');
        } else {
          renderActiveSurface();
          showToast(res?.error || '更新失败', 'error');
        }
      }

      function onDocClick(e) {
        const btn = e.target?.closest?.('[data-testid="settings-sidebar"] [data-testid^="settings-nav-item-"]');
        if (!btn || btn.id === NAV_ITEM_ID) return;
        if (tabActive) {
          tabActive = false;
          window.__isdouModMgrRestore = null;
          syncSettingsTabVisuals();
        }
      }

      function onKeyDown(e) {
        if (e.isComposing) return;
        if (fallbackModalOpen && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeFallbackModal();
          return;
        }
        if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyM') {
          e.preventDefault();
          e.stopPropagation();
          void openThemeSettings();
        }
      }

      function scheduleSync() {
        if (syncRaf || disposed) return;
        syncRaf = requestAnimationFrame(() => {
          syncRaf = 0;
          syncSettingsInjection();
        });
      }

      if (document.body) {
        syncSettingsInjection();
        domObs = new MutationObserver(() => scheduleSync());
        domObs.observe(document.body, { childList: true, subtree: true });
      }

      const onLocaleChanged = () => {
        if (disposed) return;
        syncSettingsInjection();
        if (typeof localizeIsdouOwnDom === 'function') localizeIsdouOwnDom();
      };
      document.addEventListener('click', onDocClick, true);
      document.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('isdou:locale-changed', onLocaleChanged);
      window.__isdouModuleManager = {
        open: openThemeSettings,
        close: closeFallbackModal,
        toggle: openThemeSettings,
        callConfig
      };

      if (window.__isdouModMgrRestore) {
        const restore = window.__isdouModMgrRestore;
        window.__isdouModMgrRestore = null;
        if (restore.mode === 'settings' && getNativeSettingsElements()) {
          activateSettingsTab(restore.scrollTop || 0);
        } else if (restore.mode === 'fallback') {
          openFallbackModal(restore.scrollTop || 0);
        }
      }

      window.__ag_cleanup_fns.push(() => {
        if ((tabActive || fallbackModalOpen) && !window.__isdouModMgrRestore) {
          const scrollTop =
            document.getElementById(PANE_ID)?.scrollTop ||
            document.getElementById(MODAL_ID)?.scrollTop ||
            0;
          window.__isdouModMgrRestore = { mode: tabActive ? 'settings' : 'fallback', scrollTop };
        }
        disposed = true;
        if (syncRaf) cancelAnimationFrame(syncRaf);
        if (domObs) domObs.disconnect();
        document.removeEventListener('click', onDocClick, true);
        document.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('isdou:locale-changed', onLocaleChanged);
        const modalRoot = document.querySelector('.settings-modal-container');
        if (modalRoot && document.activeElement && document.getElementById(PANE_ID)?.contains(document.activeElement)) {
          try {
            modalRoot.focus({ preventScroll: true });
          } catch {}
        }
        if (tabActive) {
          tabActive = false;
          syncSettingsTabVisuals();
        }
        document.getElementById(NAV_WRAP_ID)?.remove();
        document.getElementById(PANE_ID)?.remove();
        document.getElementById(BACKDROP_ID)?.remove();
        delete window.__ag_on_config_response;
        delete window.__isdouModuleManager;
      });
    })();
  }
