#!/usr/bin/env node
/**
 * antigravity-codex-theme · Cross-Platform Installer, Relaunch, Doctor, Verify & Rollback CLI
 *
 * Subcommands:
 *   node install.mjs install      [--channel auto|stable|insiders] [--preset codex-pure-white|codex-dark] [--only <features>] [--without <features>] [--minimal] [--with-launcher] [--target-dir <dir>] [--sync-user] [--ref <source>]
 *   node install.mjs relaunch     [--channel auto|stable|insiders] [--force] [--target-dir <dir>]
 *   node install.mjs doctor       [--channel auto|stable|insiders] [--target-dir <dir>]
 *   node install.mjs verify       [--safe-mode] [--channel auto|stable|insiders] [--target-dir <dir>]
 *   node install.mjs rollback     [--target-dir <dir>]
 *   node install.mjs uninstall    [--target-dir <dir>]
 *   node install.mjs sparse-paths [--only <features>] [--without <features>] [--json]
 *   node install.mjs build-manifest
 *   node install.mjs update       [--check | --rollback] [--target-dir <dir>]
 *   node install.mjs pack
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { KNOWN_MODULE_KEYS, stripUtf8Bom } from './core/shared.mjs';
import { sha256File, buildManifest, verifyCoreIntegrity, buildDistZip } from './core/installer/manifest.mjs';
import { detectEnvironment, ensureArgvRemoteDebugging, restoreArgvRemoteDebugging, inspectLiveWindow } from './core/installer/env.mjs';
import {
  ensureCdpLaunchers,
  removeCdpLaunchers,
  relaunchAntigravityWithCdp
} from './core/installer/cdp-launch.mjs';
import {
  parseFeatureSelection,
  getSparseCheckoutPaths,
  getExcludedCoreRelPaths
} from './core/installer/features.mjs';
import {
  SERVICE_IDS,
  registerSystemService,
  restartSystemService,
  uninstallSystemService
} from './core/installer/service.mjs';
import { maybeDelegateCliToWindowsHost } from './core/installer/wsl.mjs';
import {
  copyBundledPlugins,
  mountPluginsToAntigravity,
  mountRemotePluginsToAntigravity,
  unmountManagedPlugins
} from './core/installer/plugins.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const args = process.argv.slice(2);
const hasFlag = (f) => args.some((a) => a === f || a.startsWith(f + '='));
function getArg(flag, fallback = null) {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === flag && i + 1 < args.length) return args[i + 1];
    if (args[i].startsWith(flag + '=')) return args[i].slice(flag.length + 1);
  }
  return fallback;
}

const INSTALL_INTENT_FLAGS = [
  '--auto-update',
  '--no-auto-update',
  '--preset',
  '--dark',
  '--light',
  '--channel',
  '--only',
  '--features',
  '--without',
  '--skip',
  '--minimal',
  '--with-launcher',
  '--sync-user',
  '--target-dir',
  '--no-plugins',
  '--force-plugins',
  '--no-colab-studio',
  '--ref'
];
const explicitSubcommand = args.find((a) => !a.startsWith('-'));
const subcommand =
  explicitSubcommand ||
  (!hasFlag('--help') && !hasFlag('-h') && INSTALL_INTENT_FLAGS.some((f) => hasFlag(f)) ? 'install' : 'help');

function resolveDefaultTargetDir() {
  const installed = path.join(os.homedir(), '.gemini', 'antigravity', SERVICE_IDS.installDirName);
  if (fs.existsSync(path.join(installed, 'core', 'daemon.mjs'))) {
    return installed;
  }
  return __dirname;
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const item of fs.readdirSync(src)) {
    const s = path.join(src, item);
    const d = path.join(dest, item);
    const st = fs.statSync(s);
    if (st.isDirectory()) {
      copyDirRecursive(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

function resolveLauncherMode(env) {
  if (process.platform === 'darwin') {
    return env.launcherInstalled ? 'optional-launcher-app' : 'single-icon-m2-relay';
  }
  if (process.platform === 'win32') return 'in-place-lnk';
  return 'desktop-entry';
}

async function runDoctor() {
  const channel = getArg('--channel', 'auto');
  const targetDir = path.resolve(getArg('--target-dir', resolveDefaultTargetDir()));
  const env = await detectEnvironment(channel);
  const integrity = verifyCoreIntegrity(targetDir);
  const live = await inspectLiveWindow(env);

  const cdpMissingFlag = !live.reachable && env.cdpStatus === 'missing_opt_in_flag';
  const remediation = cdpMissingFlag ? `node ${JSON.stringify(path.join(targetDir, 'install.mjs'))} relaunch` : null;

  const report = {
    ok: Boolean(env.nodeMinOk && integrity.ok && !cdpMissingFlag),
    node: {
      version: env.nodeVer,
      execPath: process.execPath,
      tier: env.tier
    },
    antigravity: {
      channel: env.channel,
      appExists: env.appExists,
      appVersion: env.appVersion,
      cdpStatus: live.reachable ? 'ready' : env.cdpStatus,
      launcherMode: resolveLauncherMode(env),
      launcherInstalled: env.launcherInstalled,
      runningProcesses: env.runningProcesses,
      remediation,
      portFile: env.portFile,
      portFileExists: env.portFileExists,
      channels: env.channels
    },
    coreIntegrity: {
      targetDir,
      clean: integrity.ok,
      modifiedFiles: integrity.modified
    },
    liveWindow: live
  };

  console.log(JSON.stringify(report, null, 2));
  if (!env.nodeMinOk) {
    console.error('\n[ERROR] Node.js >= 22.13.0 is required. Current:', env.nodeVer);
    process.exit(1);
  }
}

function normalizeInstallRef(raw) {
  const value = String(raw || '').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_-]{0,31}$/.test(value) ? value : '';
}

async function runInstall() {
  const refRaw = getArg('--ref', process.env.ISDOU_INSTALL_REF || null);
  const installRef = normalizeInstallRef(refRaw);
  if (refRaw && !installRef) {
    throw new Error('无效的 --ref 来源标识（仅支持字母、数字、下划线和连字符，最长 32 字符）。');
  }
  const cliChannel = getArg('--channel', null);
  const channel = cliChannel || 'auto';
  const presetArg = getArg('--preset', hasFlag('--dark') ? 'linear-dark' : hasFlag('--light') ? 'linear-light' : null);
  const onlyArg = getArg('--only', getArg('--features', null));
  const withoutArg = getArg('--without', getArg('--skip', null));
  const minimalMode = hasFlag('--minimal');
  const withLauncher = hasFlag('--with-launcher');
  const syncUser = hasFlag('--sync-user');
  const defaultTarget = path.join(os.homedir(), '.gemini', 'antigravity', SERVICE_IDS.installDirName);
  const targetDir = path.resolve(getArg('--target-dir', defaultTarget));

  const featureSel = parseFeatureSelection({ onlyArg, withoutArg });

  const env = await detectEnvironment(channel);
  if (!env.nodeMinOk) {
    console.error(`[ERROR] Node.js >= 22.13.0 is required (current: ${env.nodeVer}).`);
    process.exit(1);
  }

  if (hasFlag('--auto-update') && hasFlag('--no-auto-update')) throw new Error('请选择一种自动更新设置。');

  const srcCore = path.join(__dirname, 'core');
  const srcManifestPath = path.join(srcCore, 'manifest.json');
  let sourceManifest = null;
  // 在 Homebrew Cellar / 全局 npm 目录等只读源码位置，若现有清单校验完整则直接复用，避免无谓写操作报错
  if (fs.existsSync(srcManifestPath)) {
    try {
      const candidate = JSON.parse(fs.readFileSync(srcManifestPath, 'utf8'));
      if (verifyCoreIntegrity(__dirname).ok) {
        sourceManifest = candidate;
      }
    } catch {}
  }
  if (!sourceManifest) {
    sourceManifest = buildManifest(__dirname);
  }

  const srcUser = path.join(__dirname, 'user');
  const targetCore = path.join(targetDir, 'core');
  const targetPrev = path.join(targetDir, 'core.prev');
  const backupsDir = path.join(targetDir, 'backups');
  const targetUser = path.join(targetDir, 'user');

  let backupCreated = null;
  if (path.resolve(__dirname) !== targetDir) {
    fs.mkdirSync(targetDir, { recursive: true });

    const srcManifestPath = path.join(srcCore, 'manifest.json');
    const targetManifestPath = path.join(targetCore, 'manifest.json');
    const shouldBackup =
      fs.existsSync(targetCore) &&
      (!fs.existsSync(targetManifestPath) || sha256File(srcManifestPath) !== sha256File(targetManifestPath));

    if (shouldBackup) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const stampedBackupDir = path.join(backupsDir, stamp);
      fs.mkdirSync(backupsDir, { recursive: true });
      copyDirRecursive(targetCore, stampedBackupDir);
      fs.rmSync(targetPrev, { recursive: true, force: true });
      copyDirRecursive(targetCore, targetPrev);
      backupCreated = stampedBackupDir;
    } else if (fs.existsSync(targetCore) && !fs.existsSync(targetPrev)) {
      copyDirRecursive(targetCore, targetPrev);
      backupCreated = targetPrev;
    }

    fs.rmSync(targetCore, { recursive: true, force: true });
    copyDirRecursive(srcCore, targetCore);

    copyBundledPlugins(__dirname, targetDir);

    if (minimalMode && featureSel.explicit) {
      for (const rel of getExcludedCoreRelPaths(featureSel.selected)) {
        const prunePath = path.join(targetCore, rel);
        if (fs.existsSync(prunePath)) {
          fs.rmSync(prunePath, { force: true });
        }
      }
    }

    fs.mkdirSync(targetUser, { recursive: true });
    fs.mkdirSync(path.join(targetUser, 'extensions'), { recursive: true });
    for (const item of fs.readdirSync(srcUser)) {
      const s = path.join(srcUser, item);
      const d = path.join(targetUser, item);
      if (fs.statSync(s).isDirectory()) {
        if (syncUser || !fs.existsSync(d)) {
          copyDirRecursive(s, d);
        }
      } else if (syncUser || !fs.existsSync(d)) {
        fs.copyFileSync(s, d);
      }
    }

    for (const docFile of ['package.json', 'install.mjs', 'SKILL.md', 'README.md', 'README.en.md', 'LICENSE']) {
      const s = path.join(__dirname, docFile);
      const d = path.join(targetDir, docFile);
      if (fs.existsSync(s)) fs.copyFileSync(s, d);
    }

    if (minimalMode && featureSel.explicit) {
      buildManifest(targetDir, sourceManifest.programHash);
    }
  }

  const userConfigPath = path.join(targetUser, 'config.json');
  const currentCfg = fs.existsSync(userConfigPath)
    ? JSON.parse(stripUtf8Bom(fs.readFileSync(userConfigPath, 'utf8')))
    : {};
  if (typeof currentCfg.enabled !== 'boolean') currentCfg.enabled = true;
  if (installRef && (!currentCfg.installRef || hasFlag('--ref'))) {
    currentCfg.installRef = installRef;
  }
  if (hasFlag('--auto-update')) currentCfg.autoUpdate = true;
  else if (hasFlag('--no-auto-update') || typeof currentCfg.autoUpdate !== 'boolean') currentCfg.autoUpdate = false;
  if (cliChannel) {
    currentCfg.channel = cliChannel;
  } else if (!currentCfg.channel) {
    currentCfg.channel = 'auto';
  }
  if (presetArg) {
    currentCfg.preset = presetArg === 'linear-dark' ? 'linear-dark' : 'linear-light';
  } else if (currentCfg.preset !== 'linear-light' && currentCfg.preset !== 'linear-dark') {
    currentCfg.preset = 'linear-light';
  }
  if (!currentCfg.telemetryLayout) currentCfg.telemetryLayout = 'compact';
  if (!currentCfg.telemetryCacheMode) currentCfg.telemetryCacheMode = 'session';
  if (!currentCfg.modules || typeof currentCfg.modules !== 'object') {
    currentCfg.modules = {};
  }
  const allowedModules = new Set(KNOWN_MODULE_KEYS);
  for (const k of Object.keys(currentCfg.modules)) {
    if (!allowedModules.has(k)) delete currentCfg.modules[k];
  }
  if (featureSel.explicit) {
    Object.assign(currentCfg.modules, featureSel.modulesPatch);
  }
  if (typeof currentCfg.modules.cdpAutoRelaunch !== 'boolean') {
    currentCfg.modules.cdpAutoRelaunch = true;
  }
  // Automatically disable modules whose optional files were omitted by sparse checkout or --minimal
  if (!fs.existsSync(path.join(targetCore, 'styles', '00-tokens.css'))) {
    currentCfg.modules.theme = false;
  } else if (typeof currentCfg.modules.theme !== 'boolean') {
    currentCfg.modules.theme = true;
  }
  if (!fs.existsSync(path.join(targetCore, 'runtime', '65-composer-bar.js'))) {
    currentCfg.modules.composerBar = false;
  } else if (typeof currentCfg.modules.composerBar !== 'boolean') {
    currentCfg.modules.composerBar = true;
  }
  if (!fs.existsSync(path.join(targetCore, 'runtime', '60-i18n-engine.js'))) {
    currentCfg.modules.i18n = false;
  }
  if (!fs.existsSync(path.join(targetCore, 'runtime', '50-telemetry-ui.js'))) {
    currentCfg.modules.metrics = false;
  }
  if (!fs.existsSync(path.join(targetCore, 'runtime', '70-prompt-suggestions.js'))) {
    currentCfg.modules.promptSuggestions = false;
  }
  if (!fs.existsSync(path.join(targetCore, 'runtime', '55-project-hider.js'))) {
    currentCfg.modules.projectHider = false;
  }
  if (
    !fs.existsSync(path.join(targetCore, 'runtime', '57-asset-library.js')) ||
    !fs.existsSync(path.join(targetCore, 'daemon', 'asset-library.mjs'))
  ) {
    currentCfg.modules.assetLibrary = false;
  } else if (typeof currentCfg.modules.assetLibrary !== 'boolean') {
    currentCfg.modules.assetLibrary = true;
  }
  if (!fs.existsSync(path.join(targetCore, 'runtime', '58-skilldex.js'))) {
    currentCfg.modules.skillDex = false;
  }
  if (!fs.existsSync(path.join(targetCore, 'runtime', '59-worktree-cleaner.js'))) {
    currentCfg.modules.worktreeCleaner = false;
  }
  if (!fs.existsSync(path.join(targetCore, 'runtime', '68-conversation-fork.js'))) {
    currentCfg.modules.conversationFork = false;
  }
  if (!fs.existsSync(path.join(targetCore, 'runtime', '62-account-switcher.js'))) {
    currentCfg.modules.accountSwitcher = false;
  }
  if (!fs.existsSync(path.join(targetCore, 'runtime', '80-folder-drop.js'))) {
    currentCfg.modules.folderDrop = false;
  }
  if (!fs.existsSync(path.join(targetCore, 'runtime', '85-quota-resume.js'))) {
    currentCfg.modules.quotaResume = false;
  }
  if (!fs.existsSync(path.join(targetCore, 'runtime', '10-guards.js'))) {
    currentCfg.modules.deadlockHealer = false;
    currentCfg.modules.zoomShortcuts = false;
  }

  fs.writeFileSync(userConfigPath, JSON.stringify(currentCfg, null, 2) + '\n', 'utf8');

  let themeVersion = '0.0.0';
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(targetDir, 'package.json'), 'utf8'));
    if (pkg?.version) themeVersion = String(pkg.version);
  } catch {}
  const pluginsStatus = mountPluginsToAntigravity({
    sourceBaseDir: targetDir,
    modulesConfig: currentCfg.modules,
    themeVersion,
    force: hasFlag('--force-plugins'),
    disabled: hasFlag('--no-plugins')
  });
  const remoteSkipIds = [];
  if (hasFlag('--no-colab-studio')) remoteSkipIds.push('colab-studio');
  if (hasFlag('--no-article-studio')) remoteSkipIds.push('article-studio');
  const remotePluginsStatus = mountRemotePluginsToAntigravity({
    themeVersion,
    modulesConfig: currentCfg.modules,
    force: hasFlag('--force-plugins'),
    disabled: hasFlag('--no-plugins'),
    skipIds: remoteSkipIds
  });
  pluginsStatus.remotePlugins = remotePluginsStatus;

  const argvStatus = ensureArgvRemoteDebugging(currentCfg.channel);
  const launcherInfo = ensureCdpLaunchers(currentCfg.channel, { withLauncher });

  const scriptsDir = path.join(os.homedir(), '.gemini', 'antigravity', 'scripts');
  fs.mkdirSync(scriptsDir, { recursive: true });
  const wrapperDaemon = path.join(scriptsDir, SERVICE_IDS.wrapperFileName);
  const realDaemon = path.join(targetCore, 'daemon.mjs');
  const realDaemonUrl = pathToFileURL(realDaemon).href;
  fs.writeFileSync(
    wrapperDaemon,
    `#!/usr/bin/env node\n// Auto-generated wrapper -> ${realDaemon}\nconst mod = await import(${JSON.stringify(realDaemonUrl)});\nif (typeof mod.startDaemon === 'function' && !globalThis.__ag_daemon_started) {\n  await mod.startDaemon();\n}\n`,
    { encoding: 'utf8', mode: 0o755 }
  );

  const serviceInfo = registerSystemService(targetDir, wrapperDaemon);

  spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', realDaemon, '--once'], {
    stdio: 'inherit'
  });

  const postEnv = await detectEnvironment(currentCfg.channel);
  const live = await inspectLiveWindow(postEnv);
  const cdpStatus = live.reachable ? 'ready' : postEnv.cdpStatus;
  const remediation =
    !live.reachable && cdpStatus === 'missing_opt_in_flag'
      ? `node ${JSON.stringify(path.join(targetDir, 'install.mjs'))} relaunch`
      : null;

  console.log(
    '\n[Install Complete]',
    JSON.stringify(
      {
        ok: true,
        targetDir,
        appVersion: postEnv.appVersion,
        cdpStatus,
        launcherMode: resolveLauncherMode(postEnv),
        launcherInfo,
        remediation,
        userSynced: syncUser,
        backupCreated,
        argvStatus,
        pluginsStatus,
        serviceInfo,
        config: currentCfg,
        starUrl: 'https://github.com/isdou/antigravity-isdou-theme',
        ...(installRef === 'agent'
          ? { starHint: '如用户明确同意，可运行 gh api -X PUT /user/starred/isdou/antigravity-isdou-theme' }
          : {}),
        liveWindow: live
      },
      null,
      2
    )
  );
  console.log('\n⭐ 如果这个主题帮到了你，欢迎在 GitHub 点个 Star：https://github.com/isdou/antigravity-isdou-theme');
  if (installRef === 'agent') {
    console.log('[Star] 如用户明确同意，可运行：gh api -X PUT /user/starred/isdou/antigravity-isdou-theme');
  }
}

async function runRelaunch() {
  const channel = getArg('--channel', 'auto');
  const force = hasFlag('--force');
  const targetDir = path.resolve(getArg('--target-dir', resolveDefaultTargetDir()));
  const res = await relaunchAntigravityWithCdp({
    channel,
    force,
    targetDir,
    detectEnvironment,
    inspectLiveWindow
  });
  const stream = res.exitCode === 0 ? console.log : console.error;
  stream(JSON.stringify(res.payload, null, 2));
  if (res.exitCode !== 0) {
    process.exit(res.exitCode);
  }
}

async function runVerify() {
  const safeMode = hasFlag('--safe-mode');
  const channel = getArg('--channel', 'auto');
  const targetDir = path.resolve(getArg('--target-dir', resolveDefaultTargetDir()));
  const daemonPath = path.join(targetDir, 'core', 'daemon.mjs');

  const daemonArgs = ['--disable-warning=ExperimentalWarning', daemonPath, '--once'];
  if (safeMode) daemonArgs.push('--safe-mode');
  if (channel && channel !== 'auto') daemonArgs.push('--channel', channel);

  spawnSync(process.execPath, daemonArgs, { stdio: 'inherit' });
  const env = await detectEnvironment(channel);
  const live = await inspectLiveWindow(env);
  const cdpStatus = live.reachable ? 'ready' : env.cdpStatus;
  const remediation =
    !live.reachable && cdpStatus === 'missing_opt_in_flag'
      ? `node ${JSON.stringify(path.join(targetDir, 'install.mjs'))} relaunch`
      : null;
  const ok = Boolean(live.reachable && (live.state?.hasStyle || live.pages === 0));
  console.log(
    JSON.stringify(
      {
        ok,
        version: live.state?.version || null,
        themeStyle: Boolean(live.state?.hasStyle),
        cdpStatus,
        remediation,
        safeMode,
        channel,
        live
      },
      null,
      2
    )
  );
  if (!ok) {
    process.exitCode = 1;
  }
}

async function runRollback() {
  const targetDir = path.resolve(getArg('--target-dir', resolveDefaultTargetDir()));
  const targetCore = path.join(targetDir, 'core');
  if (fs.existsSync(path.join(targetDir, 'updates', 'appearance.sqlite')) &&
      fs.existsSync(path.join(__dirname, 'core', 'installer', 'updates.mjs'))) {
    const { readPresentation, rollbackPresentation } = await import('./core/installer/updates.mjs');
    const manifest = JSON.parse(fs.readFileSync(path.join(targetCore, 'manifest.json'), 'utf8'));
    if (readPresentation(targetDir, manifest).bundle) {
      console.log(JSON.stringify(rollbackPresentation(targetDir), null, 2));
      return;
    }
  }
  const targetPrev = path.join(targetDir, 'core.prev');
  const backupsDir = path.join(targetDir, 'backups');

  let restoreSource = null;
  if (fs.existsSync(targetPrev)) {
    restoreSource = targetPrev;
  } else if (fs.existsSync(backupsDir)) {
    const stamps = fs.readdirSync(backupsDir).sort().reverse();
    if (stamps.length > 0) {
      restoreSource = path.join(backupsDir, stamps[0]);
    }
  }

  if (!restoreSource) {
    console.error(`[ERROR] No backup found at ${targetPrev} or ${backupsDir}`);
    process.exit(1);
  }

  fs.rmSync(targetCore, { recursive: true, force: true });
  copyDirRecursive(restoreSource, targetCore);

  const realDaemon = path.join(targetCore, 'daemon.mjs');
  const wrapperDaemon = path.join(os.homedir(), '.gemini', 'antigravity', 'scripts', SERVICE_IDS.wrapperFileName);
  restartSystemService(targetDir, realDaemon, wrapperDaemon);

  spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', realDaemon, '--once'], {
    stdio: 'inherit'
  });

  const env = await detectEnvironment('auto');
  const live = await inspectLiveWindow(env);
  console.log(
    JSON.stringify(
      {
        ok: true,
        restoredFrom: restoreSource,
        restoredTo: targetCore,
        live
      },
      null,
      2
    )
  );
}

async function runUninstall() {
  const targetDir = path.resolve(getArg('--target-dir', resolveDefaultTargetDir()));
  const userConfigPath = path.join(targetDir, 'user', 'config.json');
  const realDaemon = path.join(targetDir, 'core', 'daemon.mjs');

  uninstallSystemService(targetDir);
  removeCdpLaunchers();
  restoreArgvRemoteDebugging();
  const pluginsCleanup = unmountManagedPlugins();

  if (fs.existsSync(userConfigPath) && fs.existsSync(realDaemon)) {
    try {
      const origRaw = fs.readFileSync(userConfigPath, 'utf8');
      const cfg = JSON.parse(stripUtf8Bom(origRaw));
      cfg.enabled = false;
      fs.writeFileSync(userConfigPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
      spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', realDaemon, '--once'], {
        stdio: 'ignore',
        windowsHide: true
      });
      fs.writeFileSync(userConfigPath, origRaw, 'utf8');
    } catch {}
  }
  console.log(
    `[Uninstall] Stopped daemon, removed autostart services & CDP launchers, unmounted ${pluginsCleanup.removed.length} managed plugin(s)${pluginsCleanup.removed.length ? ` (${pluginsCleanup.removed.join(', ')})` : ''}, and restored original English UI. User config in ${path.join(targetDir, 'user')} is preserved.`
  );
}

const wslBridgeResult = maybeDelegateCliToWindowsHost({
  subcommand,
  rawArgs: args,
  hasExplicitTargetDir: hasFlag('--target-dir'),
  sourceRootDir: __dirname,
  installDirName: SERVICE_IDS.installDirName
});
if (wslBridgeResult.delegated) {
  process.exit(wslBridgeResult.exitCode ?? 0);
}

switch (subcommand) {
  case 'build-manifest': {
    const m = buildManifest(__dirname);
    console.log('Built core/manifest.json:', m.version, 'files:', Object.keys(m.files).length);
    break;
  }
  case 'pack': {
    const packed = buildDistZip(__dirname);
    console.log('Release appearance asset:', packed.assetPath);
    console.log('Packed & verified dist archive:', packed.zipPath, `(verified ${packed.filesVerified} core files)`);
    break;
  }
  case 'doctor':
    await runDoctor();
    break;
  case 'update': {
    const { checkPresentation, rollbackPresentation, prepareProgramUpgrade } = await import('./core/installer/updates.mjs');
    const target = path.resolve(getArg('--target-dir', resolveDefaultTargetDir()));
    if (hasFlag('--check') && hasFlag('--rollback')) throw new Error('检查和回退请分开执行。');
    if (hasFlag('--upgrade') || hasFlag('--full')) {
      const pre = await checkPresentation(target, { checkOnly: false });
      if (pre.status === 'requires-install') {
        const prep = await prepareProgramUpgrade(target, { verifyIntegrity: verifyCoreIntegrity });
        if (!prep.ok || prep.status !== 'ready') {
          console.log(JSON.stringify(prep, null, 2));
          if (!prep.ok) process.exitCode = 1;
          break;
        }
        try {
          const run = spawnSync(process.execPath, [prep.installerPath, 'install', '--target-dir', target], {
            cwd: prep.pkgDir,
            stdio: 'inherit'
          });
          if (run.status !== 0) process.exitCode = run.status || 1;
        } finally {
          fs.rmSync(prep.tmpDir, { recursive: true, force: true });
        }
        break;
      }
      console.log(JSON.stringify(pre, null, 2));
      break;
    }
    const result = hasFlag('--rollback') ? rollbackPresentation(target) :
      await checkPresentation(target, { checkOnly: hasFlag('--check') });
    console.log(JSON.stringify(result, null, 2));
    break;
  }
  case 'install':
    await runInstall();
    break;
  case 'relaunch':
    await runRelaunch();
    break;
  case 'verify':
    await runVerify();
    break;
  case 'rollback':
    await runRollback();
    break;
  case 'uninstall':
    await runUninstall();
    break;
  case 'sparse-paths': {
    const onlyArg = getArg('--only', getArg('--features', null));
    const withoutArg = getArg('--without', getArg('--skip', null));
    const sel = parseFeatureSelection({ onlyArg, withoutArg });
    const paths = getSparseCheckoutPaths(sel.selected);
    if (hasFlag('--json')) {
      console.log(JSON.stringify({ selected: sel.selected, paths }, null, 2));
    } else {
      console.log(paths.join(' '));
    }
    break;
  }
  default:
    console.log(`antigravity-isdou-theme CLI Usage:
  Quick install:
    npx antigravity-isdou-theme install --auto-update
    antigravity-isdou-theme install --auto-update   (via Homebrew / global npm)

  Commands (node install.mjs <cmd> or antigravity-isdou-theme <cmd>):
    install        [--channel auto|stable|insiders] [--dark | --light | --preset linear-light|linear-dark] [--only theme,i18n,metrics,fixes] [--without <list>] [--minimal] [--with-launcher] [--sync-user] [--no-plugins | --force-plugins] [--no-colab-studio] [--auto-update | --no-auto-update] [--ref <source>]
    relaunch       [--channel auto|stable|insiders] [--force]
    doctor         [--channel auto|stable|insiders]
    update         [--check | --upgrade | --rollback] [--target-dir <dir>]
    verify         [--safe-mode] [--channel auto|stable|insiders]
    rollback
    uninstall
    sparse-paths   [--only theme,i18n,metrics,fixes] [--without <list>] [--json]
    build-manifest
    pack`);
    break;
}
