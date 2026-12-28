import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PROJECT = 'isdou/antigravity-isdou-theme';
const NAME = 'antigravity-isdou-theme';
const EDGE_BASE = 'https://updates.isdou.dev';
const CLIENT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const INSTALL_REF_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/i;
const VERSION = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
export const ASSET_NAME = 'theme-update.json';
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = 10 * 1024 * 1024;
const INTERVAL = 6 * 60 * 60 * 1000;
const RELEASE_REQ_HEADERS = { 'User-Agent': NAME };
const empty = { active: null, previous: null, skipped: null, pending: null };
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isVersion = (v) => typeof v === 'string' && VERSION.test(v);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function newer(a, b) {
  const aa = a.split('.').map(Number);
  const bb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (aa[i] !== bb[i]) return aa[i] > bb[i];
  return false;
}

function readUserConfig(root) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(root, 'user', 'config.json'), 'utf8').replace(/^﻿/, ''));
    return isObject(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function analyticsEnabled(root) {
  return readUserConfig(root).anonymousStats !== false;
}

function installRef(root) {
  const raw = readUserConfig(root).installRef;
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return INSTALL_REF_RE.test(value) ? value : 'direct';
}

export function detectSystemLanguage() {
  const pick = (raw) => {
    const m = String(raw || '').trim().toLowerCase().match(/^([a-z]{2,3})(?:[-_.]|$)/);
    return m && m[1] !== 'c' && m[1] !== 'posix' ? m[1] : '';
  };
  if (process.platform === 'darwin') {
    try {
      const out = execFileSync('defaults', ['read', '-g', 'AppleLanguages'], {
        encoding: 'utf8',
        timeout: 1500,
        stdio: ['ignore', 'pipe', 'ignore']
      });
      for (const raw of out.match(/"[^"]+"/g) || []) {
        const lang = pick(raw.slice(1, -1));
        if (lang) return lang;
      }
    } catch {}
  }
  const candidates = [
    process.env.LC_ALL,
    process.env.LC_MESSAGES,
    process.env.LANG,
    typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().locale : ''
  ];
  for (const raw of candidates) {
    const lang = pick(raw);
    if (lang) return lang;
  }
  return 'unknown';
}

function ensureClientId(root) {
  const file = path.join(root, 'user', '.client-id');
  try {
    const existing = fs.readFileSync(file, 'utf8').trim();
    if (CLIENT_ID_RE.test(existing)) return existing;
  } catch {}
  const id = randomUUID().replace(/-/g, '');
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, id + '\n', { mode: 0o600 });
  } catch {}
  return id;
}

export function presentationDbPath(root) {
  return path.join(root, 'updates', 'appearance.sqlite');
}

export function releasePage(version) {
  return isVersion(version) ? `https://github.com/${PROJECT}/releases/tag/v${version}` : null;
}

function developmentTree(root) {
  return fs.existsSync(path.join(root, '.git')) || ['core', 'core/runtime', 'core/styles'].some(rel =>
    fs.lstatSync(path.join(root, rel), { throwIfNoEntry: false })?.isSymbolicLink());
}

function stateDb(root, write) {
  const file = presentationDbPath(root);
  if (!write && !fs.existsSync(file)) return null;
  if (write) fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: !write });
  try {
    db.exec('PRAGMA busy_timeout=3000');
    if (write) db.exec(`CREATE TABLE IF NOT EXISTS presentation (
      id INTEGER PRIMARY KEY CHECK (id=1), active TEXT, previous TEXT, skipped TEXT, pending TEXT,
      next_check INTEGER NOT NULL DEFAULT 0
    ); INSERT OR IGNORE INTO presentation(id) VALUES(1)`);
    return db;
  } catch (err) { db.close(); throw err; }
}

function stateOf(db) {
  const row = db?.prepare('SELECT active, previous, skipped, pending FROM presentation WHERE id=1').get();
  if (!row) return { ...empty };
  return { ...row, active: JSON.parse(row.active), previous: JSON.parse(row.previous) };
}

function readState(root) {
  const db = stateDb(root, false);
  try { return stateOf(db); } finally { db?.close(); }
}

function transaction(root, operation) {
  const db = stateDb(root, true);
  try {
    db.exec('BEGIN IMMEDIATE');
    const result = operation(db);
    db.exec('COMMIT');
    return result;
  } finally { db.close(); } // Closing rolls back an unfinished transaction.
}

function localProgram(root) {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'core', 'manifest.json'), 'utf8'));
  if (m.name !== NAME || !isVersion(m.version) || !/^[a-f0-9]{64}$/.test(m.programHash)) {
    throw new Error('请先安装一次支持更新的完整发行包。');
  }
  return m;
}

function validatePayload(p) {
  if (!isObject(p) || Object.keys(p).some(k => !['schema', 'name', 'version', 'programHash', 'styles', 'i18n'].includes(k)) ||
      p.schema !== 1 || p.name !== NAME || !isVersion(p.version) || typeof p.programHash !== 'string' || !/^[a-f0-9]{64}$/.test(p.programHash) ||
      !isObject(p.styles) || !isObject(p.i18n)) throw new Error('无效的外观更新包。');
  const sheets = Object.entries(p.styles);
  if (!sheets.length || sheets.length > 64 || !Object.hasOwn(p.styles, '00-tokens.css')) throw new Error('样式清单无效。');
  for (const [name, css] of sheets) {
    if (!/^\d{2}-[a-z0-9-]+\.css$/.test(name) || typeof css !== 'string') throw new Error('无效的样式文件。');
    const decoded = css.replace(/\\(?:\r\n|[\n\r\f])/g, '').replace(/\\([0-9a-f]{1,6})\s?|\\(.)/gis,
      (_, hex, char) => hex ? String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)) : char);
    if (/@import|(?:url|src|(?:-webkit-)?image-set|image|paint|expression)\s*\(/i.test(decoded)) {
      throw new Error('外观包只支持自包含样式。');
    }
  }
  for (const [k, v] of Object.entries(p.i18n)) {
    if (!k || ['__proto__', 'prototype', 'constructor'].includes(k) || typeof v !== 'string') throw new Error('无效的翻译条目。');
  }
  return p;
}

export function writePresentationAsset(root, manifest, outputDir) {
  const styles = {};
  for (const rel of Object.keys(manifest.files).filter(p => /^styles\/[^/]+\.css$/.test(p)).sort()) {
    styles[path.basename(rel)] = fs.readFileSync(path.join(root, 'core', rel), 'utf8');
  }
  const i18nPath = path.join(root, 'core', 'i18n.json');
  const i18n = fs.existsSync(i18nPath) ? JSON.parse(fs.readFileSync(i18nPath, 'utf8')) : {};
  const payload = validatePayload({ schema: 1, name: NAME, version: manifest.version, programHash: manifest.programHash, styles, i18n });
  const bytes = JSON.stringify(payload);
  if (Buffer.byteLength(bytes) > MAX_BYTES) throw new Error('外观更新包超过 2 MiB。');
  const file = path.join(outputDir, ASSET_NAME);
  fs.writeFileSync(file, bytes);
  return file;
}

function compatible(bundle, program) {
  return bundle && bundle.programHash === program.programHash && isVersion(bundle.version) && newer(bundle.version, program.version);
}

export function readPresentation(root, program) {
  if (!program?.programHash || !fs.existsSync(presentationDbPath(root)) || developmentTree(root)) return { bundle: null, pending: null };
  try {
    const state = readState(root);
    const bundle = compatible(state.active, program) ? validatePayload(state.active) : null;
    const pending = isVersion(state.pending) && newer(state.pending, bundle?.version || program.version) ? state.pending : null;
    return { bundle, pending };
  } catch { return { bundle: null, pending: null }; }
}

async function readBytes(response, limit) {
  if (!response.ok || !response.body) throw new Error(`更新源返回 HTTP ${response.status}`);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw new Error('更新响应超过大小限制。');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

function updateResult(status, version) {
  return { status, version, release: releasePage(version) };
}

async function fetchLatestRelease(root, program, request) {
  const opts = { signal: AbortSignal.timeout(20_000), headers: RELEASE_REQ_HEADERS };

  if (analyticsEnabled(root)) {
    try {
      const qs = new URLSearchParams({
        v: program.version,
        os: process.platform,
        arch: process.arch,
        ch: 'auto',
        cid: ensureClientId(root),
        ref: installRef(root),
        lang: detectSystemLanguage()
      });
      const res = await request(`${EDGE_BASE}/antigravity-theme/latest.json?${qs}`, opts);
      if (res.ok) {
        const release = JSON.parse((await readBytes(res, 256 * 1024)).toString('utf8'));
        const version =
          typeof release.tag_name === 'string' && release.tag_name.startsWith('v') ? release.tag_name.slice(1) : '';
        if (isVersion(version) && !release.draft && !release.prerelease) {
          return { noRelease: false, version, release, opts };
        }
      } else {
        await res.body?.cancel();
      }
    } catch {
      // Edge stats are best-effort; fall back to the GitHub API on any failure.
    }
  }

  const res = await request(`https://api.github.com/repos/${PROJECT}/releases/latest`, opts);
  if (res.status === 404) {
    await res.body?.cancel();
    return { noRelease: true, opts };
  }
  const release = JSON.parse((await readBytes(res, 256 * 1024)).toString('utf8'));
  const version = typeof release.tag_name === 'string' && release.tag_name.startsWith('v') ? release.tag_name.slice(1) : '';
  if (!isVersion(version) || release.draft || release.prerelease) throw new Error('更新源没有提供有效的正式版本。');
  return { noRelease: false, version, release, opts };
}

async function fetchVerifiedAssetBytes(url, asset, maxBytes, request, opts, label) {
  if (!asset || asset.state !== 'uploaded') {
    throw new Error(`${label}资源尚未上传完成。`);
  }
  if (!/^sha256:[a-f0-9]{64}$/.test(asset.digest) || !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > maxBytes) {
    throw new Error(`${label}校验信息无效。`);
  }
  const response = await request(url, opts);
  const bytes = await readBytes(response, maxBytes);
  if (bytes.length !== asset.size || 'sha256:' + sha256(bytes) !== asset.digest) {
    throw new Error(`${label}摘要或大小不匹配。`);
  }
  return bytes;
}

async function evaluateReleaseUpdate(root, program, request) {
  const relInfo = await fetchLatestRelease(root, program, request);
  if (relInfo.noRelease) return { noRelease: true };
  const { version, release, opts } = relInfo;
  const current = readPresentation(root, program).bundle?.version || program.version;
  if (!newer(version, current)) return { noRelease: false, current, version, upToDate: true, release };

  const asset = release.assets?.find(a => a.name === ASSET_NAME && a.state === 'uploaded');
  let payload = null;
  if (asset) {
    const bytes = await fetchVerifiedAssetBytes(
      asset.browser_download_url || `https://github.com/${PROJECT}/releases/download/v${version}/${ASSET_NAME}`,
      asset,
      MAX_BYTES,
      request,
      opts,
      '外观资源'
    );
    const parsed = JSON.parse(bytes.toString('utf8'));
    if (parsed?.version !== version) throw new Error('更新包与发布标签版本不一致。');
    if (!(Number.isSafeInteger(parsed.schema) && parsed.schema > 1)) {
      validatePayload(parsed);
      if (parsed.programHash === program.programHash) payload = parsed;
    }
  }

  const zipName = `${NAME}-v${version}.zip`;
  const zipAsset = release.assets?.find(a => a.name === zipName && a.state === 'uploaded') || null;
  return { noRelease: false, current, version, upToDate: false, release, opts, payload, zipAsset, zipName };
}

export async function checkPresentation(root, { checkOnly = false, automatic = false, request = fetch } = {}) {
  if (!checkOnly && developmentTree(root)) return { status: 'development' };
  const program = localProgram(root);
  const configFile = path.join(root, 'user', 'config.json');
  const subscribed = () => {
    const config = JSON.parse(fs.readFileSync(configFile, 'utf8').replace(/^\uFEFF/, ''));
    return config.autoUpdate === true && config.enabled !== false;
  };
  if (automatic) {
    if (!subscribed()) return { status: 'disabled' };
    const now = Date.now();
    const reserved = transaction(root, db => db.prepare('UPDATE presentation SET next_check=? WHERE id=1 AND next_check<=?')
      .run(now + INTERVAL, now).changes > 0);
    if (!reserved) return { status: 'scheduled' };
  }
  const ev = await evaluateReleaseUpdate(root, program, request);
  if (ev.noRelease) return { status: 'no-release' };
  if (ev.upToDate) return updateResult('current', ev.current);
  const state = readState(root);
  if (automatic && isVersion(state.skipped) && !newer(ev.version, state.skipped)) return updateResult('skipped', ev.version);
  if (automatic && state.pending === ev.version) return updateResult('requires-install', ev.version);
  if (checkOnly) return updateResult(ev.payload ? 'available' : 'requires-install', ev.version);
  if (automatic && !subscribed()) return { status: 'disabled' };
  return transaction(root, db => {
    const fresh = stateOf(db);
    const installed = localProgram(root);
    if (installed.programHash !== program.programHash || installed.version !== program.version) return { status: 'install-changed' };
    const effective = compatible(fresh.active, installed) ? fresh.active.version : installed.version;
    if (!newer(ev.version, effective)) return updateResult('current', effective);
    if (automatic && isVersion(fresh.skipped) && !newer(ev.version, fresh.skipped)) return updateResult('skipped', ev.version);
    if (isVersion(fresh.pending) && newer(fresh.pending, ev.version)) return updateResult('requires-install', fresh.pending);
    if (!ev.payload) {
      db.prepare('UPDATE presentation SET pending=? WHERE id=1').run(ev.version);
      return updateResult('requires-install', ev.version);
    }
    db.prepare('UPDATE presentation SET previous=active, active=?, pending=NULL, skipped=NULL WHERE id=1').run(JSON.stringify(ev.payload));
    return updateResult('applied', ev.version);
  });
}

export async function inspectLatestUpdate(root, { request = fetch, recordPending = false } = {}) {
  const program = localProgram(root);
  const devTree = developmentTree(root);
  const current = readPresentation(root, program).bundle?.version || program.version;
  const ev = await evaluateReleaseUpdate(root, program, request);
  if (ev.noRelease) {
    return { ok: true, status: 'no-release', currentVersion: current, version: current, isDevTree: devTree };
  }
  if (ev.upToDate) {
    if (!devTree && fs.existsSync(presentationDbPath(root))) {
      try {
        transaction(root, db => {
          db.prepare('UPDATE presentation SET pending=NULL WHERE id=1 AND pending IS NOT NULL').run();
        });
      } catch {}
    }
    return {
      ok: true,
      status: 'current',
      currentVersion: ev.current,
      version: ev.current,
      isDevTree: devTree,
      release: releasePage(ev.current)
    };
  }
  const mode = ev.payload ? 'appearance' : 'program';
  if (recordPending && !devTree && mode === 'program') {
    transaction(root, db => {
      db.prepare('UPDATE presentation SET pending=? WHERE id=1').run(ev.version);
    });
  }
  return {
    ok: true,
    status: mode === 'appearance' ? 'available' : 'requires-install',
    mode,
    currentVersion: ev.current,
    version: ev.version,
    isDevTree: devTree,
    hasZipAsset: Boolean(ev.zipAsset),
    release: releasePage(ev.version)
  };
}

export function defaultExtractZip(zipPath, destDir) {
  try {
    execFileSync('tar', ['-xf', zipPath, '-C', destDir], { stdio: 'pipe', windowsHide: true });
  } catch (err) {
    if (process.platform === 'win32') throw err;
    execFileSync('unzip', ['-oq', zipPath, '-d', destDir], { stdio: 'pipe' });
  }
}

function locateExtractedPackageDir(extractDir) {
  if (fs.existsSync(path.join(extractDir, 'install.mjs')) && fs.existsSync(path.join(extractDir, 'core', 'manifest.json'))) {
    return extractDir;
  }
  const entries = fs.readdirSync(extractDir, { withFileTypes: true }).filter(e => e.isDirectory());
  if (entries.length === 1) {
    const nested = path.join(extractDir, entries[0].name);
    if (fs.existsSync(path.join(nested, 'install.mjs')) && fs.existsSync(path.join(nested, 'core', 'manifest.json'))) {
      return nested;
    }
  }
  throw new Error('更新压缩包结构无效：缺少 install.mjs 或 core/manifest.json。');
}

export async function prepareProgramUpgrade(
  root,
  { request = fetch, extractZip = defaultExtractZip, verifyIntegrity } = {}
) {
  if (developmentTree(root)) {
    return { ok: false, status: 'development', error: '当前为源码开发目录，请使用 git pull 更新' };
  }
  if (typeof verifyIntegrity !== 'function') {
    throw new Error('缺少安装包完整性校验器。');
  }
  const program = localProgram(root);
  const ev = await evaluateReleaseUpdate(root, program, request);
  if (ev.noRelease) return { ok: false, status: 'no-release', error: '更新源尚无正式版本' };
  if (ev.upToDate) {
    return { ok: true, status: 'current', version: ev.current, currentVersion: ev.current, release: releasePage(ev.current) };
  }
  if (!ev.zipAsset) {
    return {
      ok: false,
      status: 'missing-archive',
      version: ev.version,
      error: `Release v${ev.version} 暂未附带安装包 ZIP`,
      release: releasePage(ev.version)
    };
  }
  const downloadUrl =
    ev.zipAsset.browser_download_url || `https://github.com/${PROJECT}/releases/download/v${ev.version}/${ev.zipName}`;
  const zipBytes = await fetchVerifiedAssetBytes(
    downloadUrl,
    ev.zipAsset,
    MAX_ARCHIVE_BYTES,
    request,
    ev.opts,
    '完整安装包'
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-theme-upgrade-'));
  try {
    const zipPath = path.join(tmpDir, ev.zipName);
    const extractDir = path.join(tmpDir, 'extracted');
    fs.mkdirSync(extractDir, { recursive: true });
    fs.writeFileSync(zipPath, zipBytes);
    await extractZip(zipPath, extractDir);

    const pkgDir = locateExtractedPackageDir(extractDir);
    const pkgManifest = JSON.parse(fs.readFileSync(path.join(pkgDir, 'core', 'manifest.json'), 'utf8'));
    if (pkgManifest?.name !== NAME || pkgManifest?.version !== ev.version) {
      throw new Error('安装包清单版本与发布标签不匹配。');
    }
    const integrity = verifyIntegrity(pkgDir);
    if (!integrity?.ok) {
      throw new Error(`安装包文件完整性校验失败：${integrity?.reason || '文件摘要不匹配'}`);
    }
    return {
      ok: true,
      status: 'ready',
      version: ev.version,
      currentVersion: ev.current,
      tmpDir,
      pkgDir,
      installerPath: path.join(pkgDir, 'install.mjs'),
      release: releasePage(ev.version)
    };
  } catch (err) {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
    throw err;
  }
}

export function spawnDetachedUpgrade({ root, pkgDir, tmpDir, installerPath, delayMs = 220 }) {
  const runnerCode = `
    import { execFileSync } from 'node:child_process';
    import fs from 'node:fs';
    setTimeout(() => {
      try {
        execFileSync(process.execPath, [${JSON.stringify(installerPath)}, 'install', '--target-dir', ${JSON.stringify(root)}], {
          cwd: ${JSON.stringify(pkgDir)},
          stdio: 'ignore',
          windowsHide: true
        });
      } catch {}
      try {
        fs.rmSync(${JSON.stringify(tmpDir)}, { recursive: true, force: true });
      } catch {}
    }, ${Math.max(50, Number(delayMs) || 220)});
  `;
  const child = spawn(
    process.execPath,
    ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', runnerCode],
    {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    }
  );
  child.unref();
  return child.pid;
}

export function rollbackPresentation(root) {
  const program = localProgram(root);
  if (developmentTree(root) || !fs.existsSync(presentationDbPath(root))) return updateResult('current', program.version);
  return transaction(root, db => {
    const state = stateOf(db);
    if (!compatible(state.active, program)) return updateResult('current', program.version);
    const previous = compatible(state.previous, program) ? state.previous : null;
    const skipThrough = isVersion(state.skipped) && newer(state.skipped, state.active.version) ? state.skipped : state.active.version;
    db.prepare('UPDATE presentation SET active=?, previous=NULL, skipped=? WHERE id=1')
      .run(previous ? JSON.stringify(previous) : null, skipThrough);
    return updateResult('rolled-back', previous?.version || program.version);
  });
}

export async function autoUpgradeProgram(
  root,
  { verifyIntegrity, prepare = prepareProgramUpgrade, spawnUpgrade = spawnDetachedUpgrade } = {}
) {
  if (typeof verifyIntegrity !== 'function') return { ok: false, status: 'missing-verifier' };
  const prep = await prepare(root, { verifyIntegrity });
  if (!prep?.ok || prep.status !== 'ready') {
    return { ok: false, status: prep?.status || 'failed', version: prep?.version, error: prep?.error || '' };
  }
  const pid = spawnUpgrade({
    root,
    pkgDir: prep.pkgDir,
    tmpDir: prep.tmpDir,
    installerPath: prep.installerPath,
    delayMs: 1500
  });
  return {
    ok: true,
    status: 'upgrading',
    version: prep.version,
    currentVersion: prep.currentVersion,
    pid
  };
}

export function startPresentationChecks(root, { verifyIntegrity, autoProgramUpgrade = true } = {}) {
  let upgrading = false;
  const tick = async () => {
    if (upgrading) return;
    try {
      const result = await checkPresentation(root, { automatic: true });
      if (['applied', 'requires-install'].includes(result.status)) {
        console.log('[Theme update]', result.status, result.version, result.release);
      }
      if (!autoProgramUpgrade || result.status !== 'requires-install') return;
      upgrading = true;
      const out = await autoUpgradeProgram(root, { verifyIntegrity });
      if (out.ok) {
        console.log('[Theme update] auto-upgrade', out.version, 'spawned', out.pid);
      } else {
        console.warn('[Theme update] auto-upgrade skipped', out.status, out.error || '');
      }
    } catch (err) {
      console.warn('[Theme update]', err.message);
    } finally {
      upgrading = false;
    }
  };
  const first = setTimeout(tick, 15_000);
  const timer = setInterval(tick, INTERVAL);
  first.unref();
  timer.unref();
}
