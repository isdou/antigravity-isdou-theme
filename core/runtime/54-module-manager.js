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

      // 统一极简线性图标路径表（14px/15px，24×24 画布）
      const ICON_PATHS = {
        brandNav:
          '<rect x="2.25" y="2.25" width="19.5" height="19.5" rx="6" stroke-width="1.8"/><circle cx="8" cy="8.1" r="1.25" fill="currentColor" stroke="none"/><line x1="8" y1="11.2" x2="8" y2="16.4" stroke-width="2"/><circle cx="13.4" cy="14" r="2.45" stroke-width="1.9"/><line x1="15.9" y1="7.6" x2="15.9" y2="16.4" stroke-width="2"/>',
        brandMark:
          '<circle cx="7.4" cy="7.3" r="1.45" fill="currentColor" stroke="none"/><line x1="7.4" y1="10.9" x2="7.4" y2="16.9" stroke-width="2.25"/><circle cx="13.7" cy="14" r="2.8" stroke-width="2.15"/><line x1="16.6" y1="6.8" x2="16.6" y2="16.9" stroke-width="2.25"/>',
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
          '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>'
      };

      const MODULE_ICON = {
        theme: 'sidebar',
        composerBar: 'sliders',
        i18n: 'globe',
        metrics: 'gauge',
        assetLibrary: 'grid',
        skillDex: 'book',
        worktreeCleaner: 'gitBranch',
        conversationFork: 'gitFork',
        promptSuggestions: 'sparkles',
        projectHider: 'eyeOff',
        accountSwitcher: 'users',
        folderDrop: 'folder',
        quotaResume: 'rotate',
        deadlockHealer: 'zap',
        zoomShortcuts: 'search',
        cdpAutoRelaunch: 'plug',
        customCss: 'palette',
        customJs: 'code'
      };

      const SECTION_META = [
        { id: 'appearance', label: '核心外观', icon: 'palette' },
        { id: 'metrics', label: '状态胶囊与统计', icon: 'activity' },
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
          { id: 'composerBar', group: 'appearance', label: '推理档位与配额徽章', shortcut: '' },
          { id: 'i18n', group: 'appearance', label: '中文界面本地化', shortcut: '' },
          { id: 'metrics', group: 'appearance', label: '底部状态胶囊', shortcut: '' },
          { id: 'assetLibrary', group: 'productivity', label: '项目 UI 资产库', shortcut: '⌥⇧A · @@' },
          { id: 'skillDex', group: 'productivity', label: 'SkillDex 技能图鉴', shortcut: '⌘⇧K' },
          { id: 'worktreeCleaner', group: 'productivity', label: 'Worktree 清理工作台', shortcut: '⌥⇧W' },
          { id: 'conversationFork', group: 'productivity', label: '对话分支 Fork', shortcut: '' },
          { id: 'promptSuggestions', group: 'productivity', label: 'Tab 提示词联想', shortcut: 'Tab' },
          { id: 'projectHider', group: 'productivity', label: '侧栏项目隐藏', shortcut: '' },
          { id: 'accountSwitcher', group: 'productivity', label: '原生一键切号', shortcut: '' },
          { id: 'folderDrop', group: 'productivity', label: '拖放文件夹打开项目', shortcut: '' },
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

      function formatPillPreviewText(layout, cacheMode) {
        const cacheLabel = cacheMode === 'step' ? 'Step 88.2%' : 'Cache 95.7%';
        if (layout === 'detailed') {
          const fullCache = cacheMode === 'step' ? '单步缓存 88.2%' : '累计缓存 95.7%';
          return `↑12.4k · ↓475 tok/s · 上下文 11% (44k) · ${fullCache}`;
        }
        return `475 tok/s · Ctx 11% · ${cacheLabel}`;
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
        }
        return (
          `<div class="mm-row">` +
          `<div class="mm-row-meta">` +
          `<span class="mm-icon-box">${svgIcon(iconName, 14)}</span>` +
          `<span class="mm-row-text"><span class="mm-row-name">${esc(item.label)}</span>${kbdHtml}</span>` +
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

      function buildPanelMarkup(showCloseBtn = false) {
        const catalog = (snapshot && Array.isArray(snapshot.catalog) && snapshot.catalog) || getFallbackCatalog();
        const modState = (snapshot && snapshot.modules) || MODULES;
        const masterEnabled = snapshot ? snapshot.enabled !== false : ENABLED;
        const prefState = {
          telemetryLayout: snapshot?.telemetryLayout || boot.telemetryLayout || 'compact',
          telemetryCacheMode: snapshot?.telemetryCacheMode || boot.telemetryCacheMode || 'session',
          promptSuggestionModel: snapshot?.promptSuggestionModel || boot.userConfig?.promptSuggestionModel || 'gemini-3.8-flash-low',
          autoUpdate: typeof snapshot?.autoUpdate === 'boolean' ? snapshot.autoUpdate : Boolean(boot.userConfig?.autoUpdate)
        };
        const exts = (snapshot && Array.isArray(snapshot.extensions) && snapshot.extensions) || [];
        const onCount = catalog.filter((m) => modState[m.id] !== false).length;
        const verStr = boot.programVersion ? `v${boot.programVersion}` : 'dev';
        const activeThemeMode = isHostDarkMode() ? 'dark' : 'light';
        const hasAppearanceTab = Boolean(document.querySelector('[data-testid="settings-nav-item-Appearance"]'));

        const appearanceItems = catalog.filter((m) => m.group === 'appearance' && m.id !== 'metrics');
        const metricsItem = catalog.find((m) => m.id === 'metrics');
        const prodItems = catalog.filter((m) => m.group === 'productivity');
        const sysItems = catalog.filter((m) => m.group === 'system');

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
          `${appearanceItems.map((item) => buildModuleRowMarkup(item, modState, prefState)).join('')}` +
          `</div></section>`;

        const metricsSectionHtml = metricsItem
          ? `<section class="mm-section">` +
            buildSectionHeader(SECTION_META[1]) +
            `<div class="mm-group-card">` +
            `<div class="mm-pill-preview-stage">` +
            `<span class="mm-pill-preview-label"><span>实时胶囊样式</span></span>` +
            `<span class="mm-pill-preview-chip" data-mm-pill-preview="1"><span class="mm-pill-dot"></span><span data-mm-pill-text="1">${esc(
              formatPillPreviewText(prefState.telemetryLayout, prefState.telemetryCacheMode)
            )}</span></span>` +
            `</div>` +
            `${buildModuleRowMarkup(metricsItem, modState, prefState)}` +
            `<div class="mm-row mm-row-sub">` +
            `<div class="mm-row-meta"><span class="mm-icon-box">${svgIcon('density', 13)}</span><span class="mm-row-name">状态栏密度</span></div>` +
            `<div class="mm-row-right"><div class="mm-seg" role="group" aria-label="状态栏密度">` +
            `<button type="button" class="mm-seg-btn${prefState.telemetryLayout === 'compact' ? ' is-active' : ''}" data-mm-pref="telemetryLayout" data-mm-val="compact">紧凑</button>` +
            `<button type="button" class="mm-seg-btn${prefState.telemetryLayout === 'detailed' ? ' is-active' : ''}" data-mm-pref="telemetryLayout" data-mm-val="detailed">详细</button>` +
            `</div></div></div>` +
            `<div class="mm-row mm-row-sub">` +
            `<div class="mm-row-meta"><span class="mm-icon-box">${svgIcon('database', 13)}</span><span class="mm-row-name">缓存命中口径</span></div>` +
            `<div class="mm-row-right"><div class="mm-seg" role="group" aria-label="缓存口径">` +
            `<button type="button" class="mm-seg-btn${prefState.telemetryCacheMode === 'session' ? ' is-active' : ''}" data-mm-pref="telemetryCacheMode" data-mm-val="session">会话累计</button>` +
            `<button type="button" class="mm-seg-btn${prefState.telemetryCacheMode === 'step' ? ' is-active' : ''}" data-mm-pref="telemetryCacheMode" data-mm-val="step">单步</button>` +
            `</div></div></div>` +
            `</div></section>`
          : '';

        const prodHtml = prodItems.length
          ? `<section class="mm-section" data-mm-group="productivity">` +
            buildSectionHeader(
              SECTION_META[2],
              `<span data-mm-gcount="productivity">${prodItems.filter((i) => modState[i.id] !== false).length}/${prodItems.length}</span>`
            ) +
            `<div class="mm-list">${prodItems.map((item) => buildModuleRowMarkup(item, modState, prefState)).join('')}</div>` +
            `</section>`
          : '';

        const sysHtml =
          `<section class="mm-section" data-mm-group="system">` +
          buildSectionHeader(
            SECTION_META[3],
            `<span data-mm-gcount="system">${sysItems.filter((i) => modState[i.id] !== false).length}/${sysItems.length}</span>`
          ) +
          `<div class="mm-list">` +
          `${sysItems.map((item) => buildModuleRowMarkup(item, modState, prefState)).join('')}` +
          `<div class="mm-row">` +
          `<div class="mm-row-meta"><span class="mm-icon-box">${svgIcon('rotate', 14)}</span>` +
          `<span class="mm-row-text"><span class="mm-row-name">自动检查更新</span><span class="mm-row-tag">${esc(verStr)}</span></span></div>` +
          `<div class="mm-row-right">${renderSwitch('data-mm-pref-switch="autoUpdate"', prefState.autoUpdate, '自动检查更新')}</div>` +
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

        return (
          `<div class="mm-inner">` +
          `<header class="mm-pane-head">` +
          `<div class="mm-title-stack">` +
          `<span class="mm-brand-badge" aria-hidden="true">${svgIcon('brandMark', 17)}</span>` +
          `<h2 class="mm-page-title">isdou 主题</h2>` +
          `<span class="mm-ver${masterEnabled ? '' : ' is-paused'}"><span class="mm-ver-dot"></span>` +
          `<span class="mm-ver-txt">${esc(verStr)} · ${onCount}/${catalog.length}</span></span>` +
          `</div>` +
          `<div class="mm-head-actions">` +
          `<div class="mm-master-pill"><span>总开关</span>${renderSwitch('data-mm-master="1"', masterEnabled, '扩展总开关')}</div>` +
          `<span class="mm-head-sep" aria-hidden="true"></span>` +
          `<button type="button" class="mm-btn" data-mm-bulk="all" ${busy ? 'disabled' : ''}>全部开启</button>` +
          `<button type="button" class="mm-btn" data-mm-bulk="core" ${busy ? 'disabled' : ''}>仅留核心</button>` +
          (typeof window.__isdouThemeUpdater?.check === 'function'
            ? `<button type="button" class="mm-btn mm-btn-ghost" data-mm-check-update="1">${svgIcon('rotate', 13)}<span>检查更新</span></button>`
            : '') +
          (showCloseBtn ? `<button type="button" class="mm-btn" data-mm-close="1">关闭</button>` : '') +
          `</div>` +
          `</header>` +
          `${pausedBanner}` +
          `<div class="mm-body${masterEnabled ? '' : ' is-dimmed'}">${appearanceHtml}${metricsSectionHtml}${prodHtml}${sysHtml}${extHtml}</div>` +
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
          const items = catalog.filter((m) => m.group === grpId && (grpId !== 'appearance' || m.id !== 'metrics'));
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

        const layoutVal = snapshot?.telemetryLayout || boot.telemetryLayout || 'compact';
        const cacheVal = snapshot?.telemetryCacheMode || boot.telemetryCacheMode || 'session';
        container.querySelectorAll('[data-mm-pref="telemetryLayout"]').forEach((btn) => {
          btn.classList.toggle('is-active', btn.getAttribute('data-mm-val') === layoutVal);
        });
        container.querySelectorAll('[data-mm-pref="telemetryCacheMode"]').forEach((btn) => {
          btn.classList.toggle('is-active', btn.getAttribute('data-mm-val') === cacheVal);
        });
        const pillTextEl = container.querySelector('[data-mm-pill-text]');
        if (pillTextEl) pillTextEl.textContent = formatPillPreviewText(layoutVal, cacheVal);

        const sel = container.querySelector('[data-mm-pref-select="promptSuggestionModel"]');
        if (sel && snapshot?.promptSuggestionModel) sel.value = snapshot.promptSuggestionModel;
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
            void applyMutation({ action: 'toggleModule', key, value: modState[key] === false });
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
        container.querySelector('[data-mm-pref-select]')?.addEventListener('change', (e) => {
          void applyMutation({
            action: 'setPreference',
            key: e.target.getAttribute('data-mm-pref-select'),
            value: e.target.value
          });
        });
        container.querySelector('[data-mm-pref-switch="autoUpdate"]')?.addEventListener('click', (e) => {
          const cur = e.currentTarget.getAttribute('aria-checked') === 'true';
          void applyMutation({ action: 'setPreference', key: 'autoUpdate', value: !cur });
        });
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
          if (existingSwitches.length > 0 && (!snapshot || extCountMatch)) {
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
          if (modal.querySelectorAll('[data-mm-toggle]').length > 0) {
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

        const anchorItem = els.sidebar.querySelector('[data-testid="settings-nav-item-Browser"]')?.closest('.group\\/nav-item');
        const listHost = anchorItem?.parentElement || els.sidebar.querySelector('.flex.flex-col.gap-0\\.5');
        if (listHost && !document.getElementById(NAV_WRAP_ID)) {
          const verTag = boot.programVersion ? `v${boot.programVersion}` : '';
          const wrap = document.createElement('div');
          wrap.id = NAV_WRAP_ID;
          wrap.className = 'relative group/nav-item mx-2';
          wrap.setAttribute('data-ag-i18n-exclude', 'true');
          wrap.innerHTML =
            `<button type="button" id="${NAV_ITEM_ID}" data-testid="settings-nav-item-isdou-theme" ` +
            `class="flex items-center gap-1.5 w-full px-2 py-1 rounded-lg cursor-pointer border-none text-left transition-all outline-none hover:bg-sidebar-muted">` +
            `<span class="isdou-nav-ico">${svgIcon('brandNav', 15)}</span>` +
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

      document.addEventListener('click', onDocClick, true);
      document.addEventListener('keydown', onKeyDown, true);
      window.__isdouModuleManager = {
        open: openThemeSettings,
        close: closeFallbackModal,
        toggle: openThemeSettings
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
