import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = fileURLToPath(new URL('../', import.meta.url));
const ENGINE_SRC = fs.readFileSync(path.join(ROOT_DIR, 'core/runtime/60-i18n-engine.js'), 'utf8');

function createHarness({
  modulesI18n = true,
  nativeEnabled = false,
  nativeLocale = 'en',
  nativePreference = null,
  navigatorLanguages = ['en-US'],
  persistedLocale = undefined,
  scriptSrc = '/main.js?v=abc123',
  catalogs = {
    'zh-CN': {
      '100': { message: '设置' },
      '200': {
        message: '选择模型，当前：$MODEL_NAME$',
        placeholders: { MODEL_NAME: { content: '$1' } }
      },
      '300': { message: '价格：$$100 · $1' }
    },
    'zh-TW': {
      '100': { message: '設定' }
    }
  },
  enMessages = {
    '100': 'Settings',
    '200': 'Select model, current: $1',
    '400': 'Fallback English Only'
  }
} = {}) {
  const storageMap = new Map();
  if (persistedLocale !== undefined) storageMap.set('agy.locale', persistedLocale);
  const storageListeners = new Set();
  const storageService = {
    get: (k) => storageMap.get(k),
    store: (k, v) => {
      storageMap.set(k, v);
      for (const cb of storageListeners) cb({ [k]: v });
    },
    remove: (k) => {
      storageMap.delete(k);
      for (const cb of storageListeners) cb({ [k]: null });
    },
    onDidChange: (cb) => {
      storageListeners.add(cb);
      return () => storageListeners.delete(cb);
    }
  };

  let snap = { locale: nativeLocale, preference: nativePreference, enabled: nativeEnabled };
  const nativeSetLocaleCalls = [];
  const i18nObj = {
    supportedLocales: ['en', 'zh-CN', 'zh-TW', 'ja', 'ko', 'ar'],
    getLocaleSnapshot: () => snap,
    subscribe: () => () => {},
    setLocale: async (loc) => {
      nativeSetLocaleCalls.push(loc);
      snap = { locale: loc || 'en', preference: loc || null, enabled: nativeEnabled };
      return true;
    }
  };

  let parentRenderCount = 0;
  let activeStoreUnsub = null;
  let reactRenderedSnapshots = [];
  const simulateObfRender = () => {
    const s = i18nObj.getLocaleSnapshot();
    reactRenderedSnapshots.push(s);
    if (activeStoreUnsub) activeStoreUnsub();
    activeStoreUnsub = i18nObj.subscribe(() => {
      reactRenderedSnapshots.push(i18nObj.getLocaleSnapshot());
    });
  };
  const pbfFiber = {
    memoizedProps: {
      i18n: i18nObj,
      services: { core: { storageService } }
    },
    memoizedState: {
      memoizedState: { _resultCache: {} },
      next: {
        memoizedState: {},
        queue: {
          dispatch: () => {
            parentRenderCount++;
            simulateObfRender();
          }
        }
      }
    }
  };
  const obfFiber = {
    memoizedProps: { i18n: i18nObj },
    return: pbfFiber
  };
  pbfFiber.child = obfFiber;
  const hostRootFiber = { child: pbfFiber };

  const lsMap = new Map();
  const documentElement = { lang: 'en', dir: 'ltr' };
  const rootEl = { '__reactContainer$test': { current: hostRootFiber } };
  const scriptEl = {
    getAttribute: (attr) => (attr === 'src' ? scriptSrc : attr === 'type' ? '' : null)
  };
  const document = {
    documentElement,
    body: {},
    scripts: [scriptEl],
    getElementById: (id) => (id === 'root' ? rootEl : null),
    querySelector: () => null
  };

  const fetchedUrls = [];
  const fetchFn = async (url) => {
    fetchedUrls.push(url);
    const m = String(url).match(/\/i18n\/([^?]+)\.json/);
    const loc = m ? decodeURIComponent(m[1]) : '';
    if (catalogs[loc]) {
      return { ok: true, json: async () => catalogs[loc] };
    }
    return { ok: false, status: 404, json: async () => null };
  };

  const windowObj = {
    location: { href: 'http://127.0.0.1:42100/c/test', protocol: 'http:', hostname: '127.0.0.1' },
    localStorage: {
      getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
      setItem: (k, v) => lsMap.set(k, String(v))
    },
    chrome: {
      i18n: {
        getUILanguage: () => 'en',
        getMessage: (id, subs) => {
          const tpl = enMessages[id] || '';
          const arr = Array.isArray(subs) ? subs : subs !== undefined ? [subs] : [];
          return tpl.replace(/\$(\d+)/g, (_, idx) => arr[Number(idx) - 1] ?? '');
        }
      }
    },
    __ag_cleanup_fns: []
  };
  windowObj.top = windowObj;

  const sandbox = {
    window: windowObj,
    document,
    navigator: { languages: navigatorLanguages, language: navigatorLanguages[0] || 'en-US' },
    fetch: fetchFn,
    URL,
    setTimeout,
    clearTimeout,
    console,
    IS_SWARM_PLUGIN_FRAME: false,
    MODULES: { i18n: modulesI18n },
    restoreAllTranslations: () => {}
  };

  const run = (nextModulesI18n) => {
    if (typeof nextModulesI18n === 'boolean') sandbox.MODULES.i18n = nextModulesI18n;
    const wrapped = `(function(){\n${ENGINE_SRC}\nreturn { formatOfficialMessage, normalizeSupportedLocale, resolveInitialNativeLocale, buildOfficialCatalogUrl };\n})()`;
    return vm.runInNewContext(wrapped, sandbox);
  };

  return {
    run,
    windowObj,
    document,
    i18nObj,
    storageMap,
    lsMap,
    fetchedUrls,
    nativeSetLocaleCalls,
    getParentRenderCount: () => parentRenderCount,
    getReactSnapshots: () => reactRenderedSnapshots
  };
}

test('formatOfficialMessage matches official Chrome i18n placeholders, escapes, and positional args', () => {
  const h = createHarness({ modulesI18n: false });
  const { formatOfficialMessage } = h.run();
  assert.equal(
    formatOfficialMessage(
      { message: '选择模型，当前：$MODEL_NAME$', placeholders: { MODEL_NAME: { content: '$1' } } },
      ['Gemini 4']
    ),
    '选择模型，当前：Gemini 4'
  );
  assert.equal(formatOfficialMessage({ message: '价格：$$100 · $1' }, ['折扣']), '价格：$100 · 折扣');
  assert.equal(formatOfficialMessage({ message: '<script>' }, null, { escapeLt: true }), '&lt;script>');
});

test('normalizeSupportedLocale and resolveInitialNativeLocale handle zh-CN, zh-TW, English host default, and explicit auto', () => {
  const h = createHarness({ modulesI18n: false });
  const { normalizeSupportedLocale, resolveInitialNativeLocale, buildOfficialCatalogUrl } = h.run();
  const list = ['en', 'zh-CN', 'zh-TW', 'ja'];
  assert.equal(normalizeSupportedLocale('zh_Hans_SG', list), 'zh-CN');
  assert.equal(normalizeSupportedLocale('zh-Hant-HK', list), 'zh-TW');
  assert.equal(normalizeSupportedLocale('ja-JP', list), 'ja');

  // 英文系统首次启用默认尊重系统语言，保持 en 不强行切中文
  assert.deepEqual({ ...resolveInitialNativeLocale(list, null, { languages: ['en-US'] }) }, {
    locale: 'en',
    preference: null
  });
  // 简体中文系统默认跟随 zh-CN
  assert.deepEqual({ ...resolveInitialNativeLocale(list, null, { languages: ['zh-CN'] }) }, {
    locale: 'zh-CN',
    preference: 'zh-CN'
  });
  // 繁体中文系统默认跟随 zh-TW
  assert.deepEqual({ ...resolveInitialNativeLocale(list, null, { languages: ['zh-Hant-TW'] }) }, {
    locale: 'zh-TW',
    preference: 'zh-TW'
  });
  // 用户显式选择 System default (__auto__) 时按系统语言解析
  assert.deepEqual({ ...resolveInitialNativeLocale(list, '__auto__', { languages: ['en-US'] }) }, {
    locale: 'en',
    preference: null
  });
  assert.equal(buildOfficialCatalogUrl('zh-CN', h.document, 'http://127.0.0.1:42100/'), '/i18n/zh-CN.json?v=abc123');
});

test('native i18n bridge activates official zh-CN catalog, unlocks Language picker, switches locales, and reverts cleanly', async () => {
  const h = createHarness({ modulesI18n: true, nativeEnabled: false, navigatorLanguages: ['zh-CN'] });
  h.run();
  await new Promise((r) => setTimeout(r, 30));

  assert.deepEqual(h.fetchedUrls, ['/i18n/zh-CN.json?v=abc123']);
  assert.equal(h.getParentRenderCount(), 1);
  assert.equal(h.document.documentElement.lang, 'zh-CN');
  assert.equal(h.windowObj.chrome.i18n.getUILanguage(), 'zh-CN');
  assert.equal(h.windowObj.chrome.i18n.getMessage('100'), '设置');
  assert.equal(h.windowObj.chrome.i18n.getMessage('200', ['Gemini 4']), '选择模型，当前：Gemini 4');
  assert.equal(h.windowObj.chrome.i18n.getMessage('400'), 'Fallback English Only');
  assert.deepEqual({ ...h.i18nObj.getLocaleSnapshot() }, { locale: 'zh-CN', preference: 'zh-CN', enabled: true });
  assert.equal(h.windowObj.__ag_native_i18n_status.mode, 'native-bridge');
  assert.equal(h.windowObj.__ag_native_i18n_status.catalogKeys, 3);

  // 通过原生设置下拉框切换到繁体中文
  const switchedTw = await h.i18nObj.setLocale('zh-TW');
  assert.equal(switchedTw, true);
  assert.equal(h.storageMap.get('agy.locale'), 'zh-TW');
  assert.equal(h.document.documentElement.lang, 'zh-TW');
  assert.equal(h.windowObj.chrome.i18n.getMessage('100'), '設定');

  // 通过原生设置下拉框切回 System default (null) -> 跟随系统语言 zh-CN
  const switchedAuto = await h.i18nObj.setLocale(null);
  assert.equal(switchedAuto, true);
  assert.equal(h.storageMap.has('agy.locale'), false);
  assert.equal(h.lsMap.get('isdou.nativeI18n.locale'), '__auto__');
  assert.equal(h.windowObj.chrome.i18n.getMessage('100'), '设置');

  // 关闭 i18n 模块时立刻还原为默认英文并隐藏官方开关状态
  h.run(false);
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual({ ...h.i18nObj.getLocaleSnapshot() }, { locale: 'en', preference: null, enabled: false });
  assert.equal(h.document.documentElement.lang, 'en');
  assert.equal(h.windowObj.chrome.i18n.getMessage('100'), 'Settings');
});

test('native i18n bridge does not monkey-patch when Antigravity natively enables i18n', async () => {
  const h = createHarness({ modulesI18n: true, nativeEnabled: true, nativeLocale: 'en', navigatorLanguages: ['en-US'] });
  h.run();
  await new Promise((r) => setTimeout(r, 30));

  assert.equal(h.fetchedUrls.length, 0);
  assert.equal(h.getParentRenderCount(), 0);
  assert.equal(h.windowObj.__ag_native_i18n_status.mode, 'native-builtin');
  assert.deepEqual(h.nativeSetLocaleCalls, []);
});

test('toggling i18n off switches native-builtin zh-CN back to en and toggling back on restores zh-CN', async () => {
  const h = createHarness({
    modulesI18n: true,
    nativeEnabled: true,
    nativeLocale: 'zh-CN',
    nativePreference: 'zh-CN',
    navigatorLanguages: ['zh-CN']
  });
  h.run();
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(h.windowObj.__ag_native_i18n_status.mode, 'native-builtin');
  assert.deepEqual(h.nativeSetLocaleCalls, []);

  // 关掉中文界面开关 -> 主动切回官方英文 en
  h.run(false);
  await new Promise((r) => setTimeout(r, 25));
  assert.deepEqual(h.nativeSetLocaleCalls, ['en']);
  assert.equal(h.lsMap.get('isdou.nativeI18n.disabledByModule'), '1');
  assert.equal(h.lsMap.get('isdou.nativeI18n.lastZhLocale'), 'zh-CN');

  // 再打开中文界面开关 -> 恢复 zh-CN
  h.run(true);
  await new Promise((r) => setTimeout(r, 25));
  assert.deepEqual(h.nativeSetLocaleCalls, ['en', 'zh-CN']);
});
