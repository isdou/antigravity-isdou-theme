/**
 * Part 60: Official Native i18n Activator
 * Pulls out and activates Antigravity's built-in /i18n/<locale>.json catalog
 * and unlocks the native Settings -> Appearance -> Language selector without DOM text hacking.
 */
  // ============================================================================
  // 4. 官方内置语言包激活器（零 DOM 文本篡改，直连 Antigravity 官方 /i18n/*.json 与原生语言开关）
  // ============================================================================
  if (window.__ag_i18n_observer) {
    try {
      window.__ag_i18n_observer.disconnect();
    } catch (e) {}
    window.__ag_i18n_observer = null;
  }
  if (typeof window.__ag_i18n_dict !== 'undefined') {
    try {
      delete window.__ag_i18n_dict;
    } catch (e) {
      window.__ag_i18n_dict = undefined;
    }
  }
  // 兼容旧版本热升级：清理历史 DOM 文本/属性改写残留
  if (typeof restoreAllTranslations === 'function' && document.body) {
    restoreAllTranslations(document.body);
  }

  const NATIVE_I18N_RTL_RE =
    /^(ar|ckb|dv|he|iw|fa|nqo|ps|sd|ug|ur|yi|.*[-_](Adlm|Arab|Hebr|Nkoo|Rohg|Thaa))(?!.*[-_](Latn|Cyrl)($|-|_))($|-|_)/i;
  const NATIVE_I18N_TRUSTED_ORIGINS = new Set([
    'https://www.gstatic.com',
    'https://antigravity.static.usercontent.goog'
  ]);
  const NATIVE_I18N_SCRIPT_TYPES = new Set(['', 'text/javascript', 'application/javascript', 'module']);
  const NATIVE_I18N_FALLBACK_LOCALES = [
    'en', 'fr', 'de', 'it', 'zh-CN', 'zh-TW', 'vi', 'ko', 'ja', 'pt-BR',
    'es', 'ru', 'id', 'th', 'tr', 'hi', 'es-419', 'bn', 'pl', 'nl',
    'fil', 'uk', 'ms', 'ro', 'sv', 'si', 'cs', 'fi', 'uz', 'kk'
  ];
  const NATIVE_I18N_LS_KEY = 'isdou.nativeI18n.locale';
  const NATIVE_I18N_DISABLED_KEY = 'isdou.nativeI18n.disabledByModule';
  const NATIVE_I18N_LAST_ZH_KEY = 'isdou.nativeI18n.lastZhLocale';
  const NATIVE_I18N_AUTO_SENTINEL = '__auto__';

  function readLsFlag(key) {
    try {
      return window.localStorage ? window.localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }

  function writeLsFlag(key, value) {
    try {
      if (!window.localStorage) return;
      if (value === null || value === undefined || value === '') {
        if (typeof window.localStorage.removeItem === 'function') window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, '');
      } else {
        window.localStorage.setItem(key, String(value));
      }
    } catch {}
  }

  function isChineseLocale(locale) {
    return /^zh(?:-|_|$)/i.test(String(locale || '').trim());
  }

  function escapeRegExpI18n(str) {
    return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * 与 Antigravity 官方 Q0e 一致的 Chrome i18n 消息格式化器
   */
  function formatOfficialMessage(entry, substitutions, options) {
    if (!entry || typeof entry.message !== 'string') return '';
    const msg = options && options.escapeLt ? entry.message.replace(/</g, '&lt;') : entry.message;
    if (!msg.includes('$')) return msg;
    const subs = Array.isArray(substitutions)
      ? substitutions
      : substitutions !== undefined && substitutions !== null
      ? [substitutions]
      : [];
    const toStr = (v) => (v === undefined || v === null ? '' : String(v));
    const placeholders = Object.create(null);
    if (entry.placeholders && typeof entry.placeholders === 'object') {
      for (const [key, spec] of Object.entries(entry.placeholders)) {
        const content = spec && typeof spec.content === 'string' ? spec.content : '';
        placeholders[key.toLowerCase()] = content.replace(/\$(\$|(\d+))/g, (_, token, idxStr) => {
          if (token === '$') return '$';
          const idx = Number(idxStr) - 1;
          return idx >= 0 && idx < subs.length ? toStr(subs[idx]) : '';
        });
      }
    }
    const phKeys = Object.keys(placeholders)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    if (phKeys.length === 0) {
      return msg.replace(/\$(\$|(\d+))/g, (_, token, idxStr) => {
        if (token === '$') return '$';
        const idx = Number(idxStr) - 1;
        return idx >= 0 && idx < subs.length ? toStr(subs[idx]) : '';
      });
    }
    const re = new RegExp(`\\$(?:\\$|(${phKeys.map(escapeRegExpI18n).join('|')})\\$|(\\d+))`, 'gi');
    return msg.replace(re, (full, name, idxStr) => {
      if (full === '$$') return '$';
      if (name) {
        const low = name.toLowerCase();
        return Object.prototype.hasOwnProperty.call(placeholders, low) ? placeholders[low] : full;
      }
      if (idxStr) {
        const idx = Number(idxStr) - 1;
        return idx >= 0 && idx < subs.length ? toStr(subs[idx]) : '';
      }
      return full;
    });
  }

  function normalizeSupportedLocale(raw, supportedLocales) {
    if (typeof raw !== 'string') return null;
    const cleaned = raw.trim().replace(/_/g, '-');
    if (!cleaned) return null;
    const list =
      Array.isArray(supportedLocales) && supportedLocales.length > 0
        ? supportedLocales
        : NATIVE_I18N_FALLBACK_LOCALES;
    const exact = new Map();
    for (let i = 0; i < list.length; i++) {
      exact.set(String(list[i]).toLowerCase(), String(list[i]));
    }
    const low = cleaned.toLowerCase();
    if (exact.has(low)) return exact.get(low);

    if (low === 'zh' || low.startsWith('zh-')) {
      const isTrad =
        low.includes('-hant') ||
        low.includes('-tw') ||
        low.includes('-hk') ||
        low.includes('-mo');
      if (isTrad && exact.has('zh-tw')) return exact.get('zh-tw');
      if (exact.has('zh-cn')) return exact.get('zh-cn');
      if (exact.has('zh-tw')) return exact.get('zh-tw');
    }

    const parts = low.split('-');
    while (parts.length > 1) {
      parts.pop();
      const cand = parts.join('-');
      if (exact.has(cand)) return exact.get(cand);
    }
    return null;
  }

  function resolveSystemLocale(supportedLocales, navObj) {
    const nav = navObj || (typeof navigator !== 'undefined' ? navigator : null);
    const candidates = [];
    if (nav) {
      if (Array.isArray(nav.languages) && nav.languages.length > 0) {
        for (let i = 0; i < nav.languages.length; i++) candidates.push(nav.languages[i]);
      } else if (nav.language) {
        candidates.push(nav.language);
      }
    }
    for (let i = 0; i < candidates.length; i++) {
      const matched = normalizeSupportedLocale(candidates[i], supportedLocales);
      if (matched) return matched;
    }
    return normalizeSupportedLocale('en', supportedLocales) || 'en';
  }

  /**
   * 首次启用且用户未在官方“外观 → 语言”中显式选择时：
   * - 若系统语言本身是繁体中文，优先跟随 zh-TW；
   * - 其余情况（包含英文系统）默认启用官方简体中文 zh-CN，让中文语言包开箱即用；
   * - 若用户在设置中显式选过“系统默认”或其他语言，严格尊重其选择。
   */
  function resolveInitialNativeLocale(supportedLocales, persistedPref, navObj) {
    if (persistedPref === NATIVE_I18N_AUTO_SENTINEL) {
      return { locale: resolveSystemLocale(supportedLocales, navObj), preference: null };
    }
    const normalizedPersisted = normalizeSupportedLocale(persistedPref, supportedLocales);
    if (normalizedPersisted) {
      return { locale: normalizedPersisted, preference: normalizedPersisted };
    }
    const sysLocale = resolveSystemLocale(supportedLocales, navObj);
    if (sysLocale === 'zh-TW' || sysLocale === 'zh-CN') {
      return { locale: sysLocale, preference: sysLocale };
    }
    const defaultZh =
      normalizeSupportedLocale('zh-CN', supportedLocales) ||
      normalizeSupportedLocale('zh-TW', supportedLocales) ||
      sysLocale;
    return { locale: defaultZh, preference: defaultZh };
  }

  function buildOfficialCatalogUrl(locale, docObj, locHref) {
    const href =
      typeof locHref === 'string' && locHref
        ? locHref
        : typeof window !== 'undefined' && window.location
        ? window.location.href
        : 'http://localhost/';
    let pageOrigin = 'http://localhost';
    try {
      pageOrigin = new URL(href).origin;
    } catch {}

    let basePrefix = '';
    let versionParam = null;
    const doc = docObj || (typeof document !== 'undefined' ? document : null);
    if (doc && doc.scripts) {
      for (let i = doc.scripts.length - 1; i >= 0; i--) {
        const scriptEl = doc.scripts[i];
        const typeAttr = String((scriptEl.getAttribute && scriptEl.getAttribute('type')) || '')
          .trim()
          .toLowerCase();
        if (!NATIVE_I18N_SCRIPT_TYPES.has(typeAttr)) continue;
        const src = scriptEl.getAttribute && scriptEl.getAttribute('src');
        if (!src || !src.includes('/main.js')) continue;
        try {
          const parsed = new URL(src, href);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
          const sameOrigin = pageOrigin !== 'null' && parsed.origin === pageOrigin;
          if (!sameOrigin && !NATIVE_I18N_TRUSTED_ORIGINS.has(parsed.origin)) continue;
          if (!parsed.pathname.endsWith('/main.js') || parsed.pathname.startsWith('//')) continue;
          const prefix = parsed.pathname.slice(0, -8);
          if (!prefix.startsWith('//')) {
            basePrefix = sameOrigin ? prefix : `${parsed.origin}${prefix}`;
            versionParam = parsed.searchParams.get('v');
            break;
          }
        } catch {}
      }
    }
    const url = `${basePrefix}/i18n/${encodeURIComponent(locale)}.json`;
    return versionParam ? `${url}?v=${encodeURIComponent(versionParam)}` : url;
  }

  function applyDocumentLangDir(locale, docEl) {
    const el = docEl || (typeof document !== 'undefined' ? document.documentElement : null);
    if (!el) return;
    try {
      el.lang = locale;
      el.dir = NATIVE_I18N_RTL_RE.test(locale) ? 'rtl' : 'ltr';
    } catch {}
  }

  function isOfficialI18nObject(obj) {
    return Boolean(
      obj &&
        typeof obj === 'object' &&
        typeof obj.getLocaleSnapshot === 'function' &&
        typeof obj.subscribe === 'function' &&
        typeof obj.setLocale === 'function' &&
        Array.isArray(obj.supportedLocales)
    );
  }

  function findRootFiber(docObj) {
    const doc = docObj || (typeof document !== 'undefined' ? document : null);
    if (!doc) return null;
    const rootEl = doc.getElementById ? doc.getElementById('root') : null;
    if (rootEl) {
      const containerKey = Object.keys(rootEl).find((k) => k.startsWith('__reactContainer$'));
      if (containerKey && rootEl[containerKey]) {
        const node = rootEl[containerKey];
        return node.current || node;
      }
      const fiberKey = Object.keys(rootEl).find(
        (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
      );
      if (fiberKey && rootEl[fiberKey]) {
        let cur = rootEl[fiberKey];
        while (cur && cur.return) cur = cur.return;
        return cur;
      }
    }
    const anyEl = doc.querySelector ? doc.querySelector('#root > *, [data-testid]') : null;
    if (anyEl) {
      const fiberKey = Object.keys(anyEl).find(
        (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
      );
      if (fiberKey && anyEl[fiberKey]) {
        let cur = anyEl[fiberKey];
        while (cur && cur.return) cur = cur.return;
        return cur;
      }
    }
    return null;
  }

  function findOfficialI18nFiber(rootFiber, maxNodes = 80) {
    if (!rootFiber) return null;
    const queue = [rootFiber];
    let visited = 0;
    while (queue.length > 0 && visited < maxNodes) {
      const f = queue.shift();
      visited++;
      if (!f) continue;
      const props = f.memoizedProps;
      if (props && isOfficialI18nObject(props.i18n)) {
        // 优先命中 Obf（即直接持有 i18n 并作为 useSyncExternalStore 宿主的内层组件，
        // 而非仅透传 props.i18n 的外层 Pbf）
        const childProps = f.child && f.child.memoizedProps;
        if (childProps && childProps.i18n === props.i18n) {
          return { obfFiber: f.child, pbfFiber: f, i18n: props.i18n };
        }
        return { obfFiber: f, pbfFiber: f.return || null, i18n: props.i18n };
      }
      if (f.child) queue.push(f.child);
      if (f.sibling) queue.push(f.sibling);
    }
    return null;
  }

  function findForceRenderDispatch(pbfFiber) {
    let cur = pbfFiber;
    for (let depth = 0; depth < 6 && cur; depth++, cur = cur.return) {
      let hook = cur.memoizedState;
      let fallbackDispatch = null;
      for (let i = 0; i < 20 && hook; i++, hook = hook.next) {
        const q = hook.queue;
        if (q && typeof q.dispatch === 'function') {
          const st = hook.memoizedState;
          if (
            st &&
            typeof st === 'object' &&
            !Array.isArray(st) &&
            Object.getPrototypeOf(st) === Object.prototype &&
            Object.keys(st).length === 0
          ) {
            return () => q.dispatch({});
          }
          if (!fallbackDispatch) {
            fallbackDispatch = () => q.dispatch((prev) => (prev && typeof prev === 'object' ? { ...prev } : prev));
          }
        }
      }
      if (fallbackDispatch) return fallbackDispatch;
    }
    return null;
  }

  function extractStorageService(pbfFiber) {
    let cur = pbfFiber;
    for (let depth = 0; depth < 6 && cur; depth++, cur = cur.return) {
      const props = cur.memoizedProps;
      const ss =
        (props && props.services && props.services.core && props.services.core.storageService) ||
        (props && props.services && props.services.storageService) ||
        (props && props.storageService);
      if (ss && typeof ss.get === 'function' && typeof ss.store === 'function') {
        return ss;
      }
    }
    return null;
  }

  function readPersistedLocalePref(storageService) {
    if (storageService) {
      try {
        const val = storageService.get('agy.locale');
        if (typeof val === 'string' && val.trim()) return val.trim();
      } catch {}
    }
    try {
      const ls = window.localStorage && window.localStorage.getItem(NATIVE_I18N_LS_KEY);
      if (typeof ls === 'string' && ls.trim()) return ls.trim();
    } catch {}
    return null;
  }

  function persistLocalePref(storageService, pref) {
    if (storageService) {
      try {
        if (pref === null) {
          if (typeof storageService.remove === 'function') storageService.remove('agy.locale');
        } else {
          storageService.store('agy.locale', pref);
        }
      } catch {}
    }
    try {
      if (window.localStorage) {
        window.localStorage.setItem(NATIVE_I18N_LS_KEY, pref === null ? NATIVE_I18N_AUTO_SENTINEL : pref);
      }
    } catch {}
  }

  function getOrCreateNativeI18nBridge() {
    const bridge =
      window.__ag_native_i18n_bridge ||
      (window.__ag_native_i18n_bridge = {
        attached: false,
        mode: 'idle', // 'idle' | 'native-builtin' | 'native-bridge' | 'disabled'
        active: false,
        targetI18n: null,
        nativeStatusUnsub: null,
        autoSwitchedNative: false,
        storageService: null,
        storageUnsub: null,
        writingStorage: false,
        forceParentRender: null,
        origI18n: null,
        origChromeI18n: null,
        listeners: new Set(),
        catalogCache: new Map(),
        messages: null,
        snapshot: { locale: 'en', preference: null, enabled: false },
        reqSeq: 0,
        retryTimer: null
      });

    // 每次热重载都刷新方法引用，确保已运行窗口立即获得最新实现并保留已挂载状态
    Object.assign(bridge, {

      updateStatus() {
        window.__ag_native_i18n_status = {
          mode: this.mode,
          active: this.active,
          locale: this.snapshot.locale,
          preference: this.snapshot.preference,
          enabled: this.snapshot.enabled,
          catalogKeys: this.messages ? Object.keys(this.messages).length : 0,
          supportedCount:
            this.targetI18n && Array.isArray(this.targetI18n.supportedLocales)
              ? this.targetI18n.supportedLocales.length
              : 0
        };
      },

      notify() {
        this.updateStatus();
        if (this.listeners.size > 0) {
          for (const fn of Array.from(this.listeners)) {
            try {
              fn();
            } catch {}
          }
        } else if (typeof this.forceParentRender === 'function') {
          try {
            this.forceParentRender();
          } catch {}
        }
      },

      async fetchCatalog(locale) {
        if (locale === 'en' && this.origChromeI18n && typeof this.origChromeI18n.getMessage === 'function') {
          return null;
        }
        if (this.catalogCache.has(locale)) {
          return this.catalogCache.get(locale);
        }
        if (typeof fetch !== 'function') return null;
        const url = buildOfficialCatalogUrl(locale);
        try {
          const resp = await fetch(url, { credentials: 'same-origin' });
          if (!resp || !resp.ok) return null;
          const json = await resp.json();
          if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
          this.catalogCache.set(locale, json);
          return json;
        } catch {
          return null;
        }
      },

      attachIfNeeded() {
        if (this.attached && this.targetI18n) return true;
        const rootFiber = findRootFiber();
        const found = findOfficialI18nFiber(rootFiber);
        if (!found) return false;

        const { pbfFiber, i18n } = found;
        this.targetI18n = i18n;
        this.storageService = extractStorageService(pbfFiber);
        this.forceParentRender = findForceRenderDispatch(pbfFiber);

        const origSnap = i18n.getLocaleSnapshot();
        // 若 Antigravity 官方已默认打开 enable-i18n，则零侵入直接复用官方自身控制器
        if (origSnap && origSnap.enabled === true) {
          this.attached = true;
          this.mode = 'native-builtin';
          const syncFromNative = () => {
            try {
              const s = i18n.getLocaleSnapshot();
              if (s) {
                this.snapshot = {
                  locale: s.locale || 'en',
                  preference: s.preference ?? null,
                  enabled: Boolean(s.enabled)
                };
              }
            } catch {}
            this.updateStatus();
          };
          syncFromNative();
          try {
            this.nativeStatusUnsub = i18n.subscribe(syncFromNative);
          } catch {}
          return true;
        }

        const chromeObj = (window.chrome = window.chrome || {});
        const origChromeI18n = chromeObj.i18n || {};
        this.origChromeI18n = {
          getUILanguage:
            typeof origChromeI18n.getUILanguage === 'function'
              ? origChromeI18n.getUILanguage.bind(origChromeI18n)
              : () => 'en',
          getMessage:
            typeof origChromeI18n.getMessage === 'function'
              ? origChromeI18n.getMessage.bind(origChromeI18n)
              : () => ''
        };
        this.origI18n = {
          subscribe: i18n.subscribe,
          getLocaleSnapshot: i18n.getLocaleSnapshot,
          setLocale: i18n.setLocale
        };

        chromeObj.i18n = Object.assign({}, origChromeI18n, {
          getUILanguage: () => this.snapshot.locale,
          getMessage: (id, substitutions, options) => {
            if (this.active && this.messages && Object.prototype.hasOwnProperty.call(this.messages, id)) {
              const formatted = formatOfficialMessage(this.messages[id], substitutions, options);
              if (formatted !== '') return formatted;
            }
            return this.origChromeI18n.getMessage(id, substitutions, options);
          }
        });

        i18n.getLocaleSnapshot = () => this.snapshot;
        i18n.subscribe = (listener) => {
          this.listeners.add(listener);
          return () => {
            this.listeners.delete(listener);
          };
        };
        i18n.setLocale = (nextLocale) => this.setLocale(nextLocale, { persist: true });

        try {
          Object.defineProperties(i18n, {
            locale: { configurable: true, get: () => this.snapshot.locale },
            preference: { configurable: true, get: () => this.snapshot.preference },
            enabled: { configurable: true, get: () => this.snapshot.enabled }
          });
        } catch {}

        if (this.storageService && typeof this.storageService.onDidChange === 'function') {
          try {
            this.storageUnsub = this.storageService.onDidChange((changes) => {
              if (!this.active || this.writingStorage || !changes) return;
              if (!Object.prototype.hasOwnProperty.call(changes, 'agy.locale')) return;
              const rawVal = changes['agy.locale'];
              const nextPref =
                rawVal === null || rawVal === undefined || rawVal === ''
                  ? null
                  : normalizeSupportedLocale(String(rawVal), i18n.supportedLocales);
              if (nextPref === null && rawVal) return;
              if (nextPref === this.snapshot.preference) return;
              void this.setLocale(nextPref, { persist: false });
            });
          } catch {}
        }

        this.attached = true;
        this.mode = 'native-bridge';
        this.updateStatus();
        return true;
      },

      async setLocale(requestedLocale, { persist = true } = {}) {
        if (!this.attached || !this.targetI18n) return false;
        if (this.mode === 'native-builtin') {
          try {
            const ok = await this.targetI18n.setLocale(requestedLocale);
            const snap = this.targetI18n.getLocaleSnapshot();
            if (snap) {
              this.snapshot = {
                locale: snap.locale || 'en',
                preference: snap.preference ?? null,
                enabled: Boolean(snap.enabled)
              };
              this.updateStatus();
            }
            return Boolean(ok);
          } catch {
            return false;
          }
        }
        if (!this.active) return false;

        const supported = this.targetI18n.supportedLocales;
        const isAuto =
          requestedLocale === null ||
          requestedLocale === undefined ||
          requestedLocale === '' ||
          String(requestedLocale).toLowerCase() === 'auto';
        const pref = isAuto ? null : normalizeSupportedLocale(String(requestedLocale), supported);
        if (!isAuto && !pref) return false;

        const targetLocale = pref || resolveSystemLocale(supported);
        const seq = ++this.reqSeq;
        let catalog = null;
        if (targetLocale !== 'en') {
          catalog = await this.fetchCatalog(targetLocale);
          if (seq !== this.reqSeq || !this.active) return false;
          if (!catalog) return false;
        }

        if (persist) {
          this.writingStorage = true;
          try {
            persistLocalePref(this.storageService, pref);
          } finally {
            this.writingStorage = false;
          }
        }

        this.messages = catalog;
        this.snapshot = { locale: targetLocale, preference: pref, enabled: true };
        applyDocumentLangDir(targetLocale);
        this.notify();
        return true;
      },

      async enable() {
        if (this.retryTimer) {
          clearTimeout(this.retryTimer);
          this.retryTimer = null;
        }
        if (!this.attachIfNeeded()) {
          return false;
        }
        this.active = true;
        const supported = this.targetI18n.supportedLocales;
        if (this.mode === 'native-builtin') {
          const wasDisabledByModule = readLsFlag(NATIVE_I18N_DISABLED_KEY) === '1';
          if (wasDisabledByModule) writeLsFlag(NATIVE_I18N_DISABLED_KEY, null);
          const snap = this.targetI18n.getLocaleSnapshot();
          if (snap && snap.locale === 'en' && (!snap.preference || wasDisabledByModule)) {
            const savedZh = normalizeSupportedLocale(readLsFlag(NATIVE_I18N_LAST_ZH_KEY) || '', supported);
            const persisted = readPersistedLocalePref(this.storageService);
            const initial =
              wasDisabledByModule && savedZh && isChineseLocale(savedZh)
                ? { locale: savedZh, preference: savedZh }
                : resolveInitialNativeLocale(supported, wasDisabledByModule ? null : persisted);
            if (initial.locale && initial.locale !== 'en') {
              const ok = await this.setLocale(initial.preference || initial.locale, { persist: false });
              if (ok) this.autoSwitchedNative = true;
            }
          }
          this.updateStatus();
          return true;
        }

        const persisted = readPersistedLocalePref(this.storageService);
        const initial = resolveInitialNativeLocale(supported, persisted);
        if (
          this.snapshot.enabled === true &&
          this.snapshot.locale === initial.locale &&
          this.snapshot.preference === initial.preference &&
          (initial.locale === 'en' || this.messages)
        ) {
          applyDocumentLangDir(this.snapshot.locale);
          this.updateStatus();
          return true;
        }

        const seq = ++this.reqSeq;
        let catalog = null;
        if (initial.locale !== 'en') {
          catalog = await this.fetchCatalog(initial.locale);
          if (seq !== this.reqSeq || !this.active) return false;
          if (!catalog) return false;
        }

        this.messages = catalog;
        this.snapshot = { locale: initial.locale, preference: initial.preference, enabled: true };
        applyDocumentLangDir(initial.locale);
        this.notify();
        return true;
      },

      disable({ forceEnglish = false } = {}) {
        if (this.retryTimer) {
          clearTimeout(this.retryTimer);
          this.retryTimer = null;
        }
        this.reqSeq++;
        this.active = false;
        if (!this.attached) {
          if (!this.attachIfNeeded()) {
            this.mode = 'disabled';
            this.updateStatus();
            return false;
          }
        }
        if (this.mode === 'native-builtin') {
          const snap = this.targetI18n && this.targetI18n.getLocaleSnapshot ? this.targetI18n.getLocaleSnapshot() : null;
          const curLocale = snap && snap.locale ? snap.locale : this.snapshot.locale;
          if (forceEnglish) {
            if (isChineseLocale(curLocale)) {
              writeLsFlag(NATIVE_I18N_LAST_ZH_KEY, curLocale);
            }
            writeLsFlag(NATIVE_I18N_DISABLED_KEY, '1');
            this.autoSwitchedNative = false;
            if (isChineseLocale(curLocale)) {
              try {
                void this.targetI18n.setLocale('en');
              } catch {}
            }
          } else if (this.autoSwitchedNative) {
            this.autoSwitchedNative = false;
            try {
              void this.targetI18n.setLocale(null);
            } catch {}
          }
          this.updateStatus();
          return true;
        }
        this.messages = null;
        this.snapshot = { locale: 'en', preference: null, enabled: false };
        applyDocumentLangDir('en');
        this.notify();
        return true;
      }
    });

    return bridge;
  }

  window.__ag_native_i18n_disable = () => {
    try {
      const bridge = window.__ag_native_i18n_bridge;
      if (bridge && typeof bridge.disable === 'function') {
        bridge.disable({ forceEnglish: false });
      }
    } catch {}
  };

  function syncNativeI18n() {
    if (IS_SWARM_PLUGIN_FRAME) return;
    const bridge = getOrCreateNativeI18nBridge();
    if (Array.isArray(window.__ag_cleanup_fns)) {
      window.__ag_cleanup_fns.push(() => {
        if (bridge.retryTimer) {
          clearTimeout(bridge.retryTimer);
          bridge.retryTimer = null;
        }
      });
    }
    if (!MODULES.i18n) {
      let offAttempts = 0;
      const tryDisable = () => {
        offAttempts++;
        const ok = bridge.disable({ forceEnglish: true });
        if (ok || MODULES.i18n) return;
        if (offAttempts < 25) {
          bridge.retryTimer = setTimeout(tryDisable, offAttempts < 8 ? 120 : 300);
        }
      };
      tryDisable();
      return;
    }
    let attempts = 0;
    const tryEnable = () => {
      attempts++;
      void bridge.enable().then((ok) => {
        if (ok || !MODULES.i18n) return;
        if (attempts < 40) {
          bridge.retryTimer = setTimeout(tryEnable, attempts < 10 ? 120 : 350);
        }
      });
    };
    tryEnable();
  }

  syncNativeI18n();
