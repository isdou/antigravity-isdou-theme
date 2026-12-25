import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = fileURLToPath(new URL('../', import.meta.url));
const LOCALES_SRC = fs.readFileSync(path.join(ROOT_DIR, 'core/runtime/05-ui-locales.js'), 'utf8');

function createHarness(initialLang = 'zh-CN') {
  let currentLang = initialLang;
  const attrs = new Map([['lang', initialLang]]);
  const documentElement = {
    get lang() {
      return currentLang;
    },
    set lang(v) {
      currentLang = v;
      attrs.set('lang', v);
    },
    getAttribute(k) {
      return attrs.has(k) ? attrs.get(k) : null;
    }
  };

  function makeTextNode(text, parentTag = 'SPAN') {
    return { nodeType: 3, nodeValue: text, parentElement: { tagName: parentTag } };
  }

  function makeElement(id, { textNodes = [], elAttrs = {}, children = [] } = {}) {
    const aMap = new Map(Object.entries(elAttrs));
    return {
      id,
      nodeType: 1,
      tagName: 'DIV',
      getAttribute: (k) => (aMap.has(k) ? aMap.get(k) : null),
      setAttribute: (k, v) => aMap.set(k, String(v)),
      querySelectorAll: () => children,
      __textNodes: textNodes
    };
  }

  const paneText1 = makeTextNode('极简主题与侧栏');
  const paneText2 = makeTextNode('检查主题更新 (v1.2.1)');
  const paneCode = makeTextNode('极简主题与侧栏', 'CODE');
  const paneBtn = makeElement('btn', { elAttrs: { title: '刷新额度数据', 'aria-label': '扩展总开关' } });
  const settingsPane = makeElement('isdou-settings-pane', {
    textNodes: [paneText1, paneText2, paneCode],
    children: [paneBtn]
  });

  const documentObj = {
    documentElement,
    body: {},
    querySelectorAll: (sel) => (sel.includes('#isdou-settings-pane') ? [settingsPane] : []),
    createTreeWalker: (root) => {
      const nodes = root.__textNodes || [];
      let idx = -1;
      return {
        currentNode: null,
        nextNode() {
          idx++;
          if (idx >= nodes.length) return false;
          this.currentNode = nodes[idx];
          return true;
        }
      };
    }
  };

  const windowObj = {
    __ag_cleanup_fns: [],
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {}
  };

  const sandbox = {
    window: windowObj,
    document: documentObj,
    navigator: { language: initialLang },
    NodeFilter: { SHOW_TEXT: 4 },
    IS_SWARM_PLUGIN_FRAME: false,
    ENABLED: true,
    isdouText: (zh, en) => (currentLang.startsWith('zh') ? zh : en),
    setTimeout,
    clearTimeout
  };

  vm.runInNewContext(LOCALES_SRC, sandbox, { filename: '05-ui-locales.js' });
  return { sandbox, windowObj, documentObj, settingsPane, paneText1, paneText2, paneCode, paneBtn };
}

test('normalizeIsdouLocale maps zh-CN, zh-TW, en, ja, ko and falls back unknown languages to en', () => {
  const { sandbox } = createHarness('en');
  assert.equal(sandbox.normalizeIsdouLocale('zh-CN'), 'zh-CN');
  assert.equal(sandbox.normalizeIsdouLocale('zh'), 'zh-CN');
  assert.equal(sandbox.normalizeIsdouLocale('zh-TW'), 'zh-TW');
  assert.equal(sandbox.normalizeIsdouLocale('zh-HK'), 'zh-TW');
  assert.equal(sandbox.normalizeIsdouLocale('zh-Hant-TW'), 'zh-TW');
  assert.equal(sandbox.normalizeIsdouLocale('ja-JP'), 'ja');
  assert.equal(sandbox.normalizeIsdouLocale('ko-KR'), 'ko');
  assert.equal(sandbox.normalizeIsdouLocale('en-US'), 'en');
  assert.equal(sandbox.normalizeIsdouLocale('fr-FR'), 'en');
  assert.equal(sandbox.normalizeIsdouLocale('de'), 'en');
});

test('isdouT and pattern rules translate UI copy across all 5 locales cleanly', () => {
  const { sandbox } = createHarness('en');
  const translate = sandbox.isdouTranslateString;

  assert.equal(translate('极简主题与侧栏', null, 'zh-CN'), '极简主题与侧栏');
  assert.equal(translate('极简主题与侧栏', null, 'zh-TW'), '極簡主題與側欄');
  assert.equal(translate('极简主题与侧栏', null, 'en'), 'Minimal Theme & Sidebar');
  assert.equal(translate('极简主题与侧栏', null, 'ja'), 'ミニマルテーマとサイドバー');
  assert.equal(translate('极简主题与侧栏', null, 'ko'), '미니멀 테마 및 사이드바');

  assert.equal(translate('15 分钟后重置', null, 'en'), 'Resets in 15m');
  assert.equal(translate('15 分钟后重置', null, 'ja'), '15分後にリセット');
  assert.equal(translate('15 分钟后重置', null, 'ko'), '15분 후 초기화');
  assert.equal(translate('15 分钟后重置', null, 'zh-TW'), '15 分鐘後重設');

  assert.equal(translate('其余 3 个账号', null, 'en'), '3 more accounts');
  assert.equal(translate('其余 1 个账号', null, 'en'), '1 more account');
  assert.equal(translate('缓存 82.5%', null, 'ja'), 'キャッシュ 82.5%');
});

test('localizeIsdouOwnDom switches languages losslessly and skips CODE elements', () => {
  const { sandbox, documentObj, paneText1, paneText2, paneCode, paneBtn } = createHarness('zh-CN');

  documentObj.documentElement.lang = 'ja';
  sandbox.localizeIsdouOwnDom();
  assert.equal(paneText1.nodeValue, 'ミニマルテーマとサイドバー');
  assert.equal(paneText2.nodeValue, 'テーマ更新を確認 (v1.2.1)');
  assert.equal(paneCode.nodeValue, '极简主题与侧栏');
  assert.equal(paneBtn.getAttribute('title'), 'クォータを更新');
  assert.equal(paneBtn.getAttribute('aria-label'), '拡張マスタースイッチ');

  documentObj.documentElement.lang = 'ko';
  sandbox.localizeIsdouOwnDom();
  assert.equal(paneText1.nodeValue, '미니멀 테마 및 사이드바');
  assert.equal(paneText2.nodeValue, '테마 업데이트 확인 (v1.2.1)');

  documentObj.documentElement.lang = 'en';
  sandbox.localizeIsdouOwnDom();
  assert.equal(paneText1.nodeValue, 'Minimal Theme & Sidebar');
  assert.equal(paneText2.nodeValue, 'Check Theme Updates (v1.2.1)');

  documentObj.documentElement.lang = 'zh-CN';
  sandbox.localizeIsdouOwnDom();
  assert.equal(paneText1.nodeValue, '极简主题与侧栏');
  assert.equal(paneText2.nodeValue, '检查主题更新 (v1.2.1)');
  assert.equal(paneBtn.getAttribute('title'), '刷新额度数据');
  assert.equal(paneBtn.getAttribute('aria-label'), '扩展总开关');
});
