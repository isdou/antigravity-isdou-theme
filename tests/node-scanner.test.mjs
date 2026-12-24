import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  classifyNode,
  createNodeScannerEngine,
  isInfoNode,
  parseCfTrace,
  parseGeminiCountryCode,
  parseGoogleAiProbe
} from '../core/daemon/node-scanner.mjs';

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));

test('probe parsers extract country codes and CF colo while stripping client IPs', () => {
  assert.equal(parseGeminiCountryCode('...foo,2,1,200,"USA",bar...'), 'USA');
  assert.equal(parseGeminiCountryCode('...foo,2,1,200,"CHN",bar...'), 'CHN');
  assert.equal(parseGeminiCountryCode('no match'), '-');

  const cf = parseCfTrace('fl=123f\nh=www.cloudflare.com\nip=1.2.3.4\nloc=US\ncolo=SJC\n');
  assert.deepEqual(cf, { loc: 'US', colo: 'SJC' });
  assert.equal('ip' in cf, false);

  assert.equal(parseGoogleAiProbe(0, '{"error":{"status":"INVALID_ARGUMENT","details":[{"reason":"API_KEY_INVALID"}]}}\n__TIME__0.42').status, 'PASS');
  assert.equal(parseGoogleAiProbe(0, '{"error":{"message":"User location is not supported for the API use."}}\n__TIME__0.31').status, 'REJECT');
  assert.equal(parseGoogleAiProbe(28, '').status, 'TIMEOUT');

  assert.equal(isInfoNode('剩余流量：120GB'), true);
  assert.equal(isInfoNode('美国-洛杉矶-家宽 01'), false);
});

test('classifyNode ranks native US, general full-pass, partial, 5.0x, suspected CN-routed, and rejected nodes accurately', () => {
  const best = classifyNode('美国-硅谷-01', {
    aiStatus: 'PASS',
    googleCc: 'USA',
    codexStatus: 'PASS',
    claudeStatus: 'PASS',
    grokStatus: 'PASS',
    cfLoc: 'US'
  });
  assert.equal(best.tier, 0);

  const good = classifyNode('日本-东京-02', {
    aiStatus: 'PASS',
    googleCc: 'JPN',
    codexStatus: 'PASS',
    claudeStatus: 'PASS',
    grokStatus: 'PASS',
    cfLoc: 'JP'
  });
  assert.equal(good.tier, 1);

  const partial = classifyNode('新加坡-01', {
    aiStatus: 'PASS',
    googleCc: 'SGP',
    codexStatus: 'BLOCK(403)',
    claudeStatus: 'PASS',
    grokStatus: 'PASS',
    cfLoc: 'SG'
  });
  assert.equal(partial.tier, 2);

  const metered = classifyNode('美国-专线 5.0x', {
    aiStatus: 'PASS',
    googleCc: 'USA',
    codexStatus: 'PASS',
    claudeStatus: 'PASS',
    grokStatus: 'PASS',
    cfLoc: 'US'
  });
  assert.equal(metered.tier, 3);

  const songzhong = classifyNode('香港-IEPL-01', {
    aiStatus: 'PASS',
    googleCc: 'CHN',
    codexStatus: 'PASS',
    claudeStatus: 'PASS',
    grokStatus: 'PASS',
    cfLoc: 'HK'
  });
  assert.equal(songzhong.tier, 4);
  assert.match(songzhong.verdict, /送中/);

  const rejected = classifyNode('香港-直连-02', {
    aiStatus: 'REJECT',
    googleCc: 'HKG',
    codexStatus: 'BLOCK(403)',
    claudeStatus: 'HTTP(403)',
    grokStatus: 'HTTP(403)',
    cfLoc: 'HK'
  });
  assert.equal(rejected.tier, 4);

  const pureReject = classifyNode('坏节点', {
    aiStatus: 'REJECT',
    googleCc: '-',
    codexStatus: 'TIMEOUT',
    claudeStatus: 'TIMEOUT',
    grokStatus: 'TIMEOUT',
    cfLoc: '-'
  });
  assert.equal(pureReject.tier, 5);
});

test('runtime region error matcher detects Antigravity region/network banners without false positives', () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'core/runtime/69-node-scanner.js'), 'utf8');
  const helperCode = src.slice(0, src.indexOf('if (!IS_SWARM_PLUGIN_FRAME'));
  const ctx = {};
  vm.runInNewContext(helperCode + '\nthis.match = isRegionOrNetworkErrorText;', ctx);
  const match = ctx.match;

  assert.equal(match('Error: User location is not supported for the API use. (FAILED_PRECONDITION)'), true);
  assert.equal(match('Google Antigravity is not available in your country or region.'), true);
  assert.equal(match('当前地区不可用，请切换网络节点后重试'), true);
  assert.equal(match('Normal build succeeded in 1.2s'), false);
  assert.equal(match('a'.repeat(1500) + 'location is not supported'), false);
});

test('node scanner engine isolates subscription URLs and evaluates current exit cleanly', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-ns-eng-'));
  try {
    const engine = createNodeScannerEngine({
      userDir: path.join(tmpRoot, 'user'),
      stateDir: path.join(tmpRoot, 'state'),
      probeImpl: async () => ({
        aiStatus: 'PASS',
        aiMs: 320,
        googleCc: 'CHN',
        geminiHttp: '200',
        codexStatus: 'PASS',
        codexMs: 410,
        claudeStatus: 'PASS',
        claudeColo: 'HKG',
        grokStatus: 'PASS',
        grokColo: 'HKG',
        cfLoc: 'HK',
        cfColo: 'HKG',
        cfMs: 180
      })
    });

    const added = await engine.handleAction({
      action: 'addSubscription',
      name: '主力机场',
      url: 'https://sub.example.com/api/v1/client/subscribe?token=super-secret-token-123'
    });
    assert.equal(added.ok, true);
    assert.ok(!JSON.stringify(added).includes('super-secret-token-123'));
    assert.ok(added.subscriptions.some((s) => s.name === '主力机场' && s.hostHint === 'sub.example.com'));

    const cur = await engine.handleAction({ action: 'checkCurrent' });
    assert.equal(cur.ok, true);
    assert.equal(cur.current.tier, 4);
    assert.match(cur.current.verdict, /CHN/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('bundle controller strips 41-node-scanner.css when nodeScanner module is disabled', async () => {
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-ns-bundle-'));
  try {
    for (const entry of ['core', 'user', 'package.json']) {
      fs.cpSync(path.join(REPO_ROOT, entry), path.join(sandbox, entry), { recursive: true });
    }
    const { createBundleController } = await import(pathToFileURL(path.join(sandbox, 'core/daemon/paths.mjs')));
    const ctrl = createBundleController({ hasSqlite: false });
    ctrl.rebuildBundleIfNeeded();
    assert.ok(ctrl.getState().cachedInjectScript.includes('#isdou-nodescan-modal'));

    fs.writeFileSync(
      path.join(sandbox, 'user/config.json'),
      JSON.stringify({ enabled: true, modules: { nodeScanner: false } })
    );
    ctrl.rebuildBundleIfNeeded();
    assert.ok(!ctrl.getState().cachedInjectScript.includes('#isdou-nodescan-modal {'));
  } finally {
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
});

test('quota resume bar and node scanner fallback bar share unified rescue UX without duplicating', () => {
  const resumeSrc = fs.readFileSync(path.join(REPO_ROOT, 'core/runtime/85-quota-resume.js'), 'utf8');
  const scannerSrc = fs.readFileSync(path.join(REPO_ROOT, 'core/runtime/69-node-scanner.js'), 'utf8');
  const scannerCss = fs.readFileSync(path.join(REPO_ROOT, 'core/styles/41-node-scanner.css'), 'utf8');
  const headSrc = fs.readFileSync(path.join(REPO_ROOT, 'core/runtime/00-head.js'), 'utf8');

  assert.match(resumeSrc, /REGION_BANNER_RE/);
  assert.match(resumeSrc, /act === 'scan-nodes'/);
  assert.match(resumeSrc, /rec\.kind === 'region'/);
  assert.match(scannerSrc, /const RESCUE_BAR_ID = 'isdou-nodescan-bar'/);
  assert.match(scannerSrc, /document\.getElementById\('isdou-resume-bar'\)/);
  assert.match(scannerCss, /#isdou-nodescan-bar\s*\{/);
  assert.match(headSrc, /#isdou-nodescan-bar/);
  assert.match(headSrc, /'isdou-nodescan-bar'/);
});
