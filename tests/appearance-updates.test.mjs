import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildDistZip, buildManifest, verifyCoreIntegrity } from '../core/installer/manifest.mjs';
import {
  ASSET_NAME,
  checkPresentation,
  inspectLatestUpdate,
  prepareProgramUpgrade,
  readPresentation,
  rollbackPresentation,
  writePresentationAsset,
  autoUpgradeProgram,
  detectSystemLanguage
} from '../core/installer/updates.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));

function installation(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appearance-install-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const entry of ['core', 'user', 'package.json', 'install.mjs']) {
    fs.cpSync(path.join(repo, entry), path.join(dir, entry), { recursive: true });
  }
  const config = path.join(dir, 'user/config.json');
  fs.writeFileSync(config, JSON.stringify({ enabled: true, autoUpdate: true }));
  const manifest = buildManifest(dir);
  const asset = writePresentationAsset(dir, manifest, dir);
  const base = JSON.parse(fs.readFileSync(asset, 'utf8'));
  // Reserve several future patch versions regardless of the publishing version.
  const [major, minor] = base.version.split('.');
  const next = patch => `${major}.${Number(minor) + 1}.${patch}`;
  return { dir, manifest, base, config, next };
}

function release(payload, metadata = {}) {
  const bytes = Buffer.from(JSON.stringify(payload));
  const asset = { name: ASSET_NAME, state: 'uploaded', size: bytes.length,
    digest: 'sha256:' + createHash('sha256').update(bytes).digest('hex'), ...metadata };
  const urls = [];
  const request = async url => {
    urls.push(url);
    if (url === 'https://api.github.com/repos/isdou/antigravity-isdou-theme/releases/latest') {
      return Response.json({ tag_name: 'v' + payload.version, draft: false, prerelease: false, assets: [asset] });
    }
    assert.equal(url, `https://github.com/isdou/antigravity-isdou-theme/releases/download/v${payload.version}/theme-update.json`);
    return new Response(bytes);
  };
  return { request, urls };
}

test('a separate installation hot reloads styles, preserves user overrides and rolls back', async t => {
  const { dir, manifest, base, next, config } = installation(t);
  fs.writeFileSync(path.join(dir, 'user/custom.css'), ':root { --user-test: retained; }');
  const localBefore = ['core/manifest.json', 'core/styles/00-tokens.css', 'user/config.json', 'user/custom.css']
    .map(file => [file, fs.readFileSync(path.join(dir, file))]);
  const { createBundleController } = await import(pathToFileURL(path.join(dir, 'core/daemon/paths.mjs')));
  const loader = createBundleController();
  loader.rebuildBundleIfNeeded();
  const initial = loader.getState().cachedPatchVersion;
  const payload = { ...base, version: next(1), styles: { ...base.styles, '00-tokens.css': ':root { --release-test: first; }', '35-reading.css': ':root { --new-sheet: active; }' },
    i18n: {} };
  const r = release(payload);
  assert.equal((await checkPresentation(dir, { checkOnly: true, request: r.request })).status, 'available');
  assert.equal(fs.existsSync(path.join(dir, 'updates')), false);
  assert.equal((await checkPresentation(dir, r)).status, 'applied');
  assert.equal(loader.rebuildBundleIfNeeded(), true);
  const current = loader.getState();
  assert.notEqual(current.cachedPatchVersion, initial);
  for (const s of ['--release-test: first', '--new-sheet: active', '--user-test: retained']) assert.ok(current.cachedInjectScript.includes(s));
  const safe = createBundleController({ safeMode: true });
  safe.rebuildBundleIfNeeded();
  assert.ok(!safe.getState().cachedInjectScript.includes('--release-test: first'));
  for (const [file, bytes] of localBefore) assert.deepEqual(fs.readFileSync(path.join(dir, file)), bytes);
  assert.equal((await checkPresentation(dir, release({ ...payload, version: next(2) }))).status, 'applied');
  assert.equal(rollbackPresentation(dir).version, next(1));
  assert.equal((await checkPresentation(dir, { automatic: true, ...release({ ...payload, version: next(2) }) })).status, 'skipped');
  assert.equal(readPresentation(dir, manifest).bundle.version, next(1));
  assert.equal(rollbackPresentation(dir).version, manifest.version);
  loader.rebuildBundleIfNeeded();
  assert.equal(loader.getState().cachedPatchVersion, initial);
  assert.ok(fs.existsSync(config));
});

test('bad artifacts never replace a working version and program changes provide a fixed download page', async t => {
  const { dir, manifest, base, next } = installation(t);
  const good = { ...base, version: next(1) };
  await checkPresentation(dir, release(good));
  const nextPayload = { ...base, version: next(2) };
  await assert.rejects(checkPresentation(dir, release(nextPayload, { digest: 'sha256:' + 'f'.repeat(64) })), /不匹配/);
  await assert.rejects(checkPresentation(dir, release({ ...nextPayload, runtime: 'invalid' })), /无效/);
  await assert.rejects(checkPresentation(dir, release({ ...nextPayload, styles: { '00-tokens.css': '@import "external.css";' } })), /自包含/);
  const badVersion = { ...nextPayload, programHash: 'f'.repeat(64) };
  const status = await checkPresentation(dir, release(badVersion));
  assert.equal(status.status, 'requires-install');
  assert.equal(status.release, 'https://github.com/isdou/antigravity-isdou-theme/releases/tag/v' + badVersion.version);
  assert.equal(readPresentation(dir, manifest).pending, badVersion.version);
  assert.equal(readPresentation(dir, manifest).bundle.version, good.version);
  const { createBundleController } = await import(pathToFileURL(path.join(dir, 'core/daemon/paths.mjs')));
  const loader = createBundleController();
  loader.rebuildBundleIfNeeded();
  assert.ok(loader.getState().cachedInjectScript.includes('"updateNotice":{"version":"' + badVersion.version + '"'));
});

test('checks have a persistent schedule, require opt-in, and tolerate an empty release channel', async t => {
  const { dir, config } = installation(t);
  let calls = 0;
  const request = async () => { calls++; return new Response(null, { status: 404 }); };
  const [a, b] = await Promise.all([checkPresentation(dir, { automatic: true, request }), checkPresentation(dir, { automatic: true, request })]);
  assert.deepEqual([a.status, b.status].sort(), ['no-release', 'scheduled']);
  assert.equal((await checkPresentation(dir, { automatic: true, request })).status, 'scheduled');
  assert.equal(calls, 2);
  fs.writeFileSync(config, JSON.stringify({ autoUpdate: false }));
  assert.equal((await checkPresentation(dir, { automatic: true, request })).status, 'disabled');
  assert.equal(calls, 2);
  fs.mkdirSync(path.join(dir, '.git'));
  assert.equal((await checkPresentation(dir, { automatic: true, request })).status, 'development');
});

test('version changes and styling can hot reload, while program changes require a new installer', t => {
  const { dir, manifest, next } = installation(t);
  const pkg = path.join(dir, 'package.json');
  const info = JSON.parse(fs.readFileSync(pkg, 'utf8'));
  fs.writeFileSync(pkg, JSON.stringify({ ...info, version: next(1) }));
  fs.appendFileSync(path.join(dir, 'core/styles/20-chat.css'), '\n:root {}\n');
  assert.equal(buildManifest(dir).programHash, manifest.programHash);
  fs.appendFileSync(path.join(dir, 'core/runtime/20-theme-sync.js'), '\nvoid 0;\n');
  assert.notEqual(buildManifest(dir).programHash, manifest.programHash);
});

test('selective installs keep missing modules and files excluded when consuming a full appearance package', async t => {
  const { dir, manifest, base, next } = installation(t);
  fs.rmSync(path.join(dir, 'core/runtime/55-project-hider.js'));
  fs.rmSync(path.join(dir, 'core/styles/15-topbar.css'));
  const sparse = buildManifest(dir, manifest.programHash);
  assert.equal(buildManifest(dir).programHash, manifest.programHash);
  const payload = { ...base, version: next(1), styles: { ...base.styles, '15-topbar.css': ':root{--omitted-test:1}' }, i18n: { OmittedTest: 'omitted-marker' } };
  await checkPresentation(dir, release(payload));
  const { createBundleController } = await import(pathToFileURL(path.join(dir, 'core/daemon/paths.mjs')));
  const loader = createBundleController();
  loader.rebuildBundleIfNeeded();
  assert.equal(sparse.programHash, base.programHash);
  assert.equal(loader.getState().activeConfig.modules.projectHider, false);
  assert.ok(!loader.getState().cachedInjectScript.includes('--omitted-test'));
  assert.ok(!loader.getState().cachedInjectScript.includes('omitted-marker'));
});

test('an older concurrent download cannot supersede a newer committed update', async t => {
  const { dir, manifest, base, next } = installation(t);
  const older = release({ ...base, version: next(1) });
  let begin, resume;
  const downloading = new Promise(resolve => { begin = resolve; });
  const pause = new Promise(resolve => { resume = resolve; });
  const delayed = checkPresentation(dir, { request: async url => {
    if (url.includes('/download/')) { begin(); await pause; }
    return older.request(url);
  } });
  await downloading;
  await checkPresentation(dir, release({ ...base, version: next(2) }));
  resume();
  assert.equal((await delayed).version, next(2));
  assert.equal(readPresentation(dir, manifest).bundle.version, next(2));
});

test('network failure uses the existing appearance and does not start a retry loop', async t => {
  const { dir, manifest, base, next } = installation(t);
  await checkPresentation(dir, release({ ...base, version: next(1) }));
  let tries = 0;
  const request = async () => { tries++; throw new Error('offline'); };
  await assert.rejects(checkPresentation(dir, { automatic: true, request }), /offline/);
  assert.equal((await checkPresentation(dir, { automatic: true, request })).status, 'scheduled');
  assert.equal(tries, 2);
  assert.equal(readPresentation(dir, manifest).bundle.version, next(1));
});

test('inspectLatestUpdate and prepareProgramUpgrade verify ZIP archives and guard development trees', async t => {
  const { dir, manifest, next } = installation(t);
  const newVer = next(1);

  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'release-pkg-src-'));
  t.after(() => fs.rmSync(staging, { recursive: true, force: true }));
  for (const entry of ['core', 'user', 'package.json', 'install.mjs', 'README.md', 'LICENSE', 'distribution']) {
    fs.cpSync(path.join(repo, entry), path.join(staging, entry), { recursive: true });
  }
  const pkgJson = JSON.parse(fs.readFileSync(path.join(staging, 'package.json'), 'utf8'));
  pkgJson.version = newVer;
  fs.writeFileSync(path.join(staging, 'package.json'), JSON.stringify(pkgJson, null, 2));
  fs.appendFileSync(path.join(staging, 'core/runtime/20-theme-sync.js'), '\nvoid 0;\n');
  const newManifest = buildManifest(staging);
  const packed = buildDistZip(staging);
  const zipBytes = fs.readFileSync(packed.zipPath);
  const zipName = `antigravity-isdou-theme-v${newVer}.zip`;
  const zipDigest = 'sha256:' + createHash('sha256').update(zipBytes).digest('hex');

  const request = async (url) => {
    if (url === 'https://api.github.com/repos/isdou/antigravity-isdou-theme/releases/latest') {
      return Response.json({
        tag_name: `v${newVer}`,
        draft: false,
        prerelease: false,
        assets: [
          {
            name: zipName,
            state: 'uploaded',
            size: zipBytes.length,
            digest: zipDigest
          }
        ]
      });
    }
    if (url === `https://github.com/isdou/antigravity-isdou-theme/releases/download/v${newVer}/${zipName}`) {
      return new Response(zipBytes);
    }
    throw new Error(`unexpected url ${url}`);
  };

  const inspected = await inspectLatestUpdate(dir, { request, recordPending: true });
  assert.equal(inspected.ok, true);
  assert.equal(inspected.status, 'requires-install');
  assert.equal(inspected.mode, 'program');
  assert.equal(inspected.version, newVer);
  assert.equal(inspected.hasZipAsset, true);
  assert.equal(readPresentation(dir, manifest).pending, newVer);

  // 当远端已经是当前版本时，自动清掉残留的 pending 状态，避免侧栏更新圆钮长亮不退
  const currentReq = async () =>
    Response.json({
      tag_name: `v${manifest.version}`,
      draft: false,
      prerelease: false,
      assets: []
    });
  const currentRes = await inspectLatestUpdate(dir, { request: currentReq });
  assert.equal(currentRes.status, 'current');
  assert.equal(readPresentation(dir, manifest).pending, null);

  const prep = await prepareProgramUpgrade(dir, { request, verifyIntegrity: verifyCoreIntegrity });
  t.after(() => fs.rmSync(prep.tmpDir, { recursive: true, force: true }));
  assert.equal(prep.ok, true);
  assert.equal(prep.status, 'ready');
  assert.equal(prep.version, newVer);
  assert.equal(JSON.parse(fs.readFileSync(path.join(prep.pkgDir, 'core/manifest.json'), 'utf8')).programHash, newManifest.programHash);

  const badReq = async (url) => {
    if (url.includes('/releases/latest')) {
      return Response.json({
        tag_name: `v${newVer}`,
        draft: false,
        prerelease: false,
        assets: [{ name: zipName, state: 'uploaded', size: zipBytes.length, digest: 'sha256:' + '0'.repeat(64) }]
      });
    }
    return new Response(zipBytes);
  };
  await assert.rejects(prepareProgramUpgrade(dir, { request: badReq, verifyIntegrity: verifyCoreIntegrity }), /不匹配/);

  fs.mkdirSync(path.join(dir, '.git'));
  const devGuard = await prepareProgramUpgrade(dir, { request, verifyIntegrity: verifyCoreIntegrity });
  assert.equal(devGuard.ok, false);
  assert.equal(devGuard.status, 'development');
});

test('anonymous heartbeat reports installRef and defaults to direct', async t => {
  const first = installation(t);
  const next = first.next(1);
  fs.writeFileSync(
    first.config,
    JSON.stringify({ enabled: true, autoUpdate: true, anonymousStats: true, installRef: 'Awesome_List' })
  );
  const seen = [];
  const request = async (url) => {
    seen.push(String(url));
    return Response.json({ tag_name: `v${next}`, draft: false, prerelease: false, assets: [] });
  };
  await inspectLatestUpdate(first.dir, { request });
  assert.equal(seen.length, 1);
  assert.match(seen[0], /^https:\/\/updates\.isdou\.dev\/antigravity-theme\/latest\.json\?/);
  assert.match(seen[0], /[?&]ref=awesome_list(&|$)/);
  assert.match(seen[0], /[?&]lang=(?:[a-z]{2,3}|unknown)(&|$)/);

  const second = installation(t);
  const seenDefault = [];
  await inspectLatestUpdate(second.dir, {
    request: async (url) => {
      seenDefault.push(String(url));
      return Response.json({ tag_name: `v${second.next(1)}`, draft: false, prerelease: false, assets: [] });
    }
  });
  assert.match(seenDefault[0], /[?&]ref=direct(&|$)/);
});


test('autoUpgradeProgram prepares, verifies and spawns the detached installer only when ready', async () => {
  const calls = [];
  const out = await autoUpgradeProgram('/tmp/root', {
    verifyIntegrity: () => ({ ok: true }),
    prepare: async (root, opts) => {
      calls.push(['prepare', root, typeof opts.verifyIntegrity]);
      return {
        ok: true,
        status: 'ready',
        version: '9.9.9',
        currentVersion: '1.0.0',
        pkgDir: '/tmp/pkg',
        tmpDir: '/tmp/tmp',
        installerPath: '/tmp/pkg/install.mjs'
      };
    },
    spawnUpgrade: (opts) => {
      calls.push(['spawn', opts]);
      return 4321;
    }
  });
  assert.deepEqual(out, { ok: true, status: 'upgrading', version: '9.9.9', currentVersion: '1.0.0', pid: 4321 });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], ['prepare', '/tmp/root', 'function']);
  assert.equal(calls[1][1].installerPath, '/tmp/pkg/install.mjs');

  const skipped = await autoUpgradeProgram('/tmp/root', {
    verifyIntegrity: () => ({ ok: true }),
    prepare: async () => ({ ok: false, status: 'missing-archive', version: '9.9.9' }),
    spawnUpgrade: () => {
      throw new Error('must not spawn');
    }
  });
  assert.equal(skipped.ok, false);
  assert.equal(skipped.status, 'missing-archive');
});


test('detectSystemLanguage returns a coarse language prefix', () => {
  const lang = detectSystemLanguage();
  assert.match(lang, /^(?:[a-z]{2,3}|unknown)$/);
  if (process.platform === 'darwin') {
    try {
      const out = execFileSync('defaults', ['read', '-g', 'AppleLanguages'], { encoding: 'utf8' });
      const first = out.match(/"([a-zA-Z]{2,3})/);
      if (first) assert.equal(lang, first[1].toLowerCase());
    } catch {}
  }
});
