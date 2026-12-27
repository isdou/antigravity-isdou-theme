/**
 * core/daemon/paths.mjs — Cross-Platform Channel Discovery & Dynamic Bundle Builder
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_ALLOWED_ORIGINS,
  DEFAULT_MODULES,
  extractJsoncNumberProperty,
  normalizeModulesConfig,
  stripUtf8Bom
} from '../shared.mjs';
import { presentationDbPath, readPresentation, releasePage } from '../installer/updates.mjs';
import { readPersistedWslDistro, resolveWslUncConversationsDirs } from '../installer/wsl.mjs';
import {
  buildCompanionCatalogSummary,
  normalizeCompanionId,
  normalizeCompanionOffset,
  resolveActiveCompanion
} from './companion.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '../..');
export const CORE_DIR = path.join(ROOT_DIR, 'core');
export const STYLES_DIR = path.join(CORE_DIR, 'styles');
export const RUNTIME_DIR = path.join(CORE_DIR, 'runtime');
export const USER_DIR = path.join(ROOT_DIR, 'user');
export const BASE_VERSION = '1.2.0';

export function parseDaemonCliArgs(argv = process.argv.slice(2)) {
  const hasFlag = (f) => argv.some((a) => a === f || a.startsWith(f + '='));
  const getArg = (flag, fallback = null) => {
    for (let i = 0; i < argv.length; i++) {
      if (argv[i] === flag && i + 1 < argv.length) return argv[i + 1];
      if (argv[i].startsWith(flag + '=')) return argv[i].slice(flag.length + 1);
    }
    return fallback;
  };
  return {
    safeMode: hasFlag('--safe-mode'),
    runOnce: hasFlag('--once'),
    cliChannel: getArg('--channel', null),
    portFile: getArg('--port-file', ''),
    conversationsDir: getArg('--conversations-dir', '')
  };
}

export function readJsonSafe(filePath, fallback = {}) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(stripUtf8Bom(fs.readFileSync(filePath, 'utf8')));
  } catch {
    return fallback;
  }
}

export function readTextSafe(filePath, fallback = '') {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return fallback;
  }
}

export function getFileMtimeSig(filePath) {
  try {
    const st = fs.statSync(filePath, { throwIfNoEntry: false });
    return st ? `${st.mtimeMs}:${st.size}` : '0:0';
  } catch {
    return '0:0';
  }
}

export function listSortedFiles(dirPath, ext) {
  try {
    if (!fs.existsSync(dirPath)) return [];
    return fs
      .readdirSync(dirPath)
      .filter((name) => name.endsWith(ext))
      .sort((a, b) => a.localeCompare(b))
      .map((name) => path.join(dirPath, name));
  } catch {
    return [];
  }
}

export function normalizeOverrideDict(rawObj) {
  if (!rawObj || typeof rawObj !== 'object') return {};
  const source = rawObj.exact && typeof rawObj.exact === 'object' ? rawObj.exact : rawObj;
  const clean = {};
  for (const [k, v] of Object.entries(source)) {
    if (k.startsWith('_')) continue;
    if (typeof v === 'string') {
      clean[k] = v;
    }
  }
  return clean;
}

export function resolveChannelPaths(singleChannel = 'stable', userCfg = {}, cliOpts = {}) {
  const home = os.homedir();
  const isInsiders = singleChannel === 'insiders';
  const appDirName = isInsiders ? 'Antigravity - Insiders' : 'Antigravity';
  const geminiSubDir = isInsiders ? '.gemini/antigravity-insiders' : '.gemini/antigravity';

  let defaultPortFile;
  if (process.platform === 'darwin') {
    defaultPortFile = path.join(home, 'Library', 'Application Support', appDirName, 'DevToolsActivePort');
  } else if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    defaultPortFile = path.join(appData, appDirName, 'DevToolsActivePort');
  } else {
    const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
    defaultPortFile = path.join(xdgConfig, appDirName, 'DevToolsActivePort');
  }

  const defaultConvDir = path.join(home, geminiSubDir, 'conversations');
  const explicitConvDir = cliOpts.conversationsDir || userCfg.conversationsDir || '';
  const wslDistro =
    process.platform === 'win32' ? readPersistedWslDistro(path.dirname(defaultPortFile)) : '';
  const wslConvDirs =
    !explicitConvDir && wslDistro ? resolveWslUncConversationsDirs(wslDistro, geminiSubDir) : [];
  const conversationsDirs = explicitConvDir
    ? [explicitConvDir]
    : [...wslConvDirs, defaultConvDir].filter((v, idx, arr) => v && arr.indexOf(v) === idx);
  const dotDir = path.join(home, isInsiders ? '.antigravity-insiders' : '.antigravity');
  const argvPath = path.join(dotDir, 'argv.json');
  let fallbackPort = isInsiders ? 9223 : 9222;
  try {
    if (fs.existsSync(argvPath)) {
      const parsedPort = extractJsoncNumberProperty(fs.readFileSync(argvPath, 'utf8'), 'remote-debugging-port');
      if (parsedPort && parsedPort > 0) fallbackPort = parsedPort;
    }
  } catch {}

  const portFile = cliOpts.portFile || userCfg.portFile || defaultPortFile;
  const lsLogFile =
    process.platform === 'darwin'
      ? path.join(home, 'Library', 'Logs', appDirName, 'language_server.log')
      : path.join(path.dirname(defaultPortFile), 'logs', 'language_server.log');
  const channelInstalled =
    fs.existsSync(portFile) || fs.existsSync(path.dirname(defaultPortFile)) || fs.existsSync(dotDir);

  return {
    channel: singleChannel,
    portFile,
    lsLogFile,
    fallbackPort: Number(userCfg.fallbackPort) > 0 ? Number(userCfg.fallbackPort) : fallbackPort,
    channelInstalled,
    wslDistro,
    conversationsDir: conversationsDirs[0] || defaultConvDir,
    conversationsDirs
  };
}

export function resolveActiveChannelEndpoints(channelMode = 'auto', userCfg = {}, cliOpts = {}) {
  const explicitPortFile = cliOpts.portFile || userCfg.portFile || '';
  if (explicitPortFile) {
    const ch = channelMode === 'insiders' ? 'insiders' : 'stable';
    return [resolveChannelPaths(ch, userCfg, cliOpts)];
  }
  if (channelMode === 'stable' || channelMode === 'insiders') {
    return [resolveChannelPaths(channelMode, userCfg, cliOpts)];
  }
  return [
    resolveChannelPaths('stable', userCfg, cliOpts),
    resolveChannelPaths('insiders', userCfg, cliOpts)
  ];
}

export function createBundleController({ safeMode = false, cliChannel = null, hasSqlite = false, cliOpts = {} } = {}) {
  let cachedBundleSig = '';
  let cachedInjectScript = '';
  let cachedPatchVersion = '';
  let activeConfig = {
    enabled: true,
    channel: 'auto',
    preset: 'linear-light',
    telemetryLayout: 'compact',
    telemetryCacheMode: 'session',
    contextLimit: 'auto',
    manualContextLimit: 0,
    fallbackContextLimit: 256000,
    promptSuggestionModel: 'gemini-3.8-flash-low',
    quotaSource: 'official',
    modules: Object.assign({}, DEFAULT_MODULES, { metrics: Boolean(hasSqlite) }),
    themeVars: {},
    selectors: {},
    allowedOrigins: DEFAULT_ALLOWED_ORIGINS,
    endpoints: []
  };

  function rebuildBundleIfNeeded() {
    const styleFiles = listSortedFiles(STYLES_DIR, '.css');
    const runtimeFiles = listSortedFiles(RUNTIME_DIR, '.js');
    const manifestPath = path.join(CORE_DIR, 'manifest.json');
    const coreFiles = [...styleFiles, ...runtimeFiles, manifestPath];
    const extensionsDir = path.join(USER_DIR, 'extensions');
    const extensionDirs = !safeMode && fs.existsSync(extensionsDir)
      ? fs
          .readdirSync(extensionsDir, { withFileTypes: true })
          .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
          .map((e) => e.name)
          .sort((a, b) => a.localeCompare(b))
      : [];
    const extensionFiles = extensionDirs.flatMap((id) => [
      path.join(extensionsDir, id, 'style.css'),
      path.join(extensionsDir, id, 'runtime.js')
    ]);
    const wslStateFiles =
      process.platform === 'win32'
        ? (() => {
            const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
            return [
              path.join(appData, 'Antigravity', 'wsl_state.json'),
              path.join(appData, 'Antigravity - Insiders', 'wsl_state.json')
            ];
          })()
        : [];
    const userPetsDir = path.join(USER_DIR, 'pets');
    const userPetFiles = !safeMode && fs.existsSync(userPetsDir)
      ? fs
          .readdirSync(userPetsDir, { withFileTypes: true })
          .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
          .sort((a, b) => a.name.localeCompare(b.name))
          .flatMap((e) => [
            path.join(userPetsDir, e.name, 'pet.json'),
            path.join(userPetsDir, e.name, 'spritesheet.webp'),
            path.join(userPetsDir, e.name, 'spritesheet.png'),
            path.join(userPetsDir, e.name, 'pet.webp'),
            path.join(userPetsDir, e.name, 'pet.png')
          ])
      : [];
    const userFiles = safeMode
      ? wslStateFiles
      : [
          presentationDbPath(ROOT_DIR),
          path.join(USER_DIR, 'config.json'),
          path.join(USER_DIR, 'custom.css'),
          path.join(USER_DIR, 'custom.js'),
          ...wslStateFiles,
          ...extensionFiles,
          ...userPetFiles
        ];

    const sig =
      coreFiles.map(getFileMtimeSig).join('|') +
      '|' +
      userFiles.map(getFileMtimeSig).join('|') +
      `|safe:${safeMode}|cli:${cliChannel || ''}|sqlite:${hasSqlite}`;

    if (sig === cachedBundleSig && cachedInjectScript) {
      return false;
    }

    const userCfg = safeMode ? {} : readJsonSafe(path.join(USER_DIR, 'config.json'), {});
    const programManifest = readJsonSafe(manifestPath, null);
    const { bundle, pending } = safeMode ? { bundle: null, pending: null } :
      readPresentation(ROOT_DIR, programManifest);
    const updateNotice = pending ? { version: pending, url: releasePage(pending) } : null;
    const enabled = safeMode ? true : userCfg.enabled !== false;
    const channel = cliChannel || userCfg.channel || 'auto';
    const presetRaw = String(userCfg.preset || 'linear-light').trim();
    const preset = presetRaw === 'linear-dark' ? 'linear-dark' : 'linear-light';
    const telemetryLayout = userCfg.telemetryLayout === 'detailed' ? 'detailed' : 'compact';
    const telemetryCacheMode = userCfg.telemetryCacheMode === 'step' ? 'step' : 'session';

    const rawContextLimit = userCfg.contextLimit;
    const isAutoLimit =
      rawContextLimit === undefined ||
      rawContextLimit === null ||
      String(rawContextLimit).trim() === '' ||
      String(rawContextLimit).trim().toLowerCase() === 'auto';
    const manualContextLimit = !isAutoLimit && Number(rawContextLimit) > 0 ? Number(rawContextLimit) : 0;
    const fallbackContextLimit =
      Number(userCfg.fallbackContextLimit) > 0 ? Number(userCfg.fallbackContextLimit) : 256000;
    const contextLimit = manualContextLimit > 0 ? manualContextLimit : 'auto';

    const modules = normalizeModulesConfig(userCfg);
    const hasThemeFiles =
      fs.existsSync(path.join(STYLES_DIR, '00-tokens.css')) ||
      fs.existsSync(path.join(STYLES_DIR, '10-sidebar.css'));
    const hasComposerBarFiles = fs.existsSync(path.join(RUNTIME_DIR, '65-composer-bar.js'));
    const hasCompanionFiles = fs.existsSync(path.join(RUNTIME_DIR, '66-companion.js'));
    const hasMetricsFiles =
      fs.existsSync(path.join(RUNTIME_DIR, '50-telemetry-ui.js')) &&
      fs.existsSync(path.join(CORE_DIR, 'daemon', 'sqlite-metrics.mjs'));
    const hasGuardsFile = fs.existsSync(path.join(RUNTIME_DIR, '10-guards.js'));
    const hasPromptSuggestionsFile = fs.existsSync(path.join(RUNTIME_DIR, '70-prompt-suggestions.js'));
    const hasProjectHiderFile = fs.existsSync(path.join(RUNTIME_DIR, '55-project-hider.js'));
    const hasAssetLibraryFiles =
      fs.existsSync(path.join(RUNTIME_DIR, '57-asset-library.js')) &&
      fs.existsSync(path.join(CORE_DIR, 'daemon', 'asset-library.mjs'));
    const hasProjectBoardFiles =
      fs.existsSync(path.join(RUNTIME_DIR, '56-project-board.js')) &&
      fs.existsSync(path.join(CORE_DIR, 'daemon', 'project-board.mjs'));
    const hasFilePreviewFiles =
      fs.existsSync(path.join(RUNTIME_DIR, '64-file-preview.js')) &&
      fs.existsSync(path.join(CORE_DIR, 'daemon', 'file-preview.mjs'));
    const hasSkillDexFile = fs.existsSync(path.join(RUNTIME_DIR, '58-skilldex.js'));
    const hasWorktreeCleanerFile = fs.existsSync(path.join(RUNTIME_DIR, '59-worktree-cleaner.js'));
    const hasAccountSwitcherFile = fs.existsSync(path.join(RUNTIME_DIR, '62-account-switcher.js'));
    const hasConversationForkFile = fs.existsSync(path.join(RUNTIME_DIR, '68-conversation-fork.js'));
    const hasFolderDropFile = fs.existsSync(path.join(RUNTIME_DIR, '80-folder-drop.js'));
    const hasApprovalBarFile = fs.existsSync(path.join(RUNTIME_DIR, '67-approval-bar.js'));
    const hasModelSubagentsFiles =
      fs.existsSync(path.join(RUNTIME_DIR, '63-model-subagents.js')) &&
      fs.existsSync(path.join(CORE_DIR, 'daemon', 'model-subagents.mjs'));
    const hasNodeScannerFiles =
      fs.existsSync(path.join(RUNTIME_DIR, '69-node-scanner.js')) &&
      fs.existsSync(path.join(CORE_DIR, 'daemon', 'node-scanner.mjs'));
    const hasQuotaResumeFile = fs.existsSync(path.join(RUNTIME_DIR, '85-quota-resume.js'));
    if (!hasThemeFiles) modules.theme = false;
    if (!hasComposerBarFiles) modules.composerBar = false;
    if (!hasCompanionFiles) modules.companion = false;
    if (!hasSqlite || !hasMetricsFiles) modules.metrics = false;
    if (!hasPromptSuggestionsFile) modules.promptSuggestions = false;
    if (!hasProjectHiderFile) modules.projectHider = false;
    if (!hasAssetLibraryFiles) modules.assetLibrary = false;
    if (!hasProjectBoardFiles) modules.projectBoard = false;
    if (!hasFilePreviewFiles) modules.filePreview = false;
    if (!hasSkillDexFile) modules.skillDex = false;
    if (!hasWorktreeCleanerFile) modules.worktreeCleaner = false;
    if (!hasAccountSwitcherFile) modules.accountSwitcher = false;
    if (!hasConversationForkFile) modules.conversationFork = false;
    if (!hasFolderDropFile) modules.folderDrop = false;
    if (!hasApprovalBarFile) modules.approvalBar = false;
    if (!hasModelSubagentsFiles) modules.modelSubagents = false;
    if (!hasNodeScannerFiles) modules.nodeScanner = false;
    if (!hasQuotaResumeFile) modules.quotaResume = false;
    if (!hasGuardsFile) {
      modules.deadlockHealer = false;
      modules.zoomShortcuts = false;
    }

    const themeVars = !safeMode && userCfg.themeVars && typeof userCfg.themeVars === 'object' ? userCfg.themeVars : {};
    const endpoints = resolveActiveChannelEndpoints(channel, userCfg, cliOpts);

    const normalizedSelectors = Object.assign({}, userCfg.selectors || {});
    if (
      normalizedSelectors.branchPillInBox &&
      !String(normalizedSelectors.branchPillInBox).includes('project-branch-picker')
    ) {
      delete normalizedSelectors.branchPillInBox;
    }
    if (normalizedSelectors.homeGreeting && !String(normalizedSelectors.homeGreeting).includes('home-splash-content')) {
      delete normalizedSelectors.homeGreeting;
    }
    if (
      typeof normalizedSelectors.excludeI18n === 'string' &&
      normalizedSelectors.excludeI18n.trim() &&
      !normalizedSelectors.excludeI18n.includes('.monaco-editor')
    ) {
      normalizedSelectors.excludeI18n +=
        ', .monaco-editor, .monaco-diff-editor, .xterm, [data-markdown-root], [data-testid="user-message-content"], .agy-user-bubble, [class*="onyx-key"]';
    }

    const promptSuggestionModel =
      typeof userCfg.promptSuggestionModel === 'string' && userCfg.promptSuggestionModel.trim()
        ? userCfg.promptSuggestionModel.trim()
        : 'gemini-3.8-flash-low';
    const quotaSource = userCfg.quotaSource === 'magpie' ? 'magpie' : 'official';
    const sidebarLayout = userCfg.sidebarLayout === 'classic' ? 'classic' : 'rail';

    const disabledExtensions = Array.isArray(userCfg.disabledExtensions)
      ? userCfg.disabledExtensions.map((x) => String(x || '').trim()).filter(Boolean)
      : [];
    const disabledExtSet = new Set(disabledExtensions);
    const activeExtIds = safeMode ? [] : extensionDirs.filter((id) => !disabledExtSet.has(id));
    const extCssChunks = activeExtIds
      .map((id) => readTextSafe(path.join(extensionsDir, id, 'style.css'), ''))
      .filter(Boolean);
    const extJsChunks = activeExtIds
      .map((id) => {
        const src = readTextSafe(path.join(extensionsDir, id, 'runtime.js'), '');
        if (!src.trim()) return '';
        return `try { /* extension:${id} */\n(function(){\n${src}\n})();\n} catch (e) { console.error('[isdou-ext:${id}]', e); }`;
      })
      .filter(Boolean);

    const companionId = normalizeCompanionId(userCfg.companionId);
    const companionOffsetRatio = normalizeCompanionOffset(userCfg.companionOffsetRatio);
    const companionRoaming = typeof userCfg.companionRoaming === 'boolean' ? userCfg.companionRoaming : true;
    const activeCompanion =
      enabled && modules.companion !== false && !safeMode
        ? resolveActiveCompanion({ userDir: USER_DIR, companionId })
        : null;
    const companionCatalog =
      activeCompanion
        ? buildCompanionCatalogSummary({ userDir: USER_DIR, companionId }).items
        : [];

    activeConfig = {
      enabled,
      channel,
      preset,
      sidebarLayout,
      telemetryLayout,
      telemetryCacheMode,
      contextLimit,
      manualContextLimit,
      fallbackContextLimit,
      promptSuggestionModel,
      quotaSource,
      sidebarLayout,
      companionId,
      companionOffsetRatio,
      companionRoaming,
      modules,
      disabledExtensions,
      themeVars,
      selectors: normalizedSelectors,
      allowedOrigins: Array.isArray(userCfg.allowedOrigins) ? userCfg.allowedOrigins : DEFAULT_ALLOWED_ORIGINS,
      endpoints
    };

    const styleNames = bundle && !programManifest?.partial
      ? Object.keys(bundle.styles).sort((a, b) => a.localeCompare(b))
      : styleFiles.map(file => path.basename(file));
    const baseCss = styleNames
      .filter((name) => {
        if (name === '90-telemetry.css') return modules.metrics;
        if (name === '31-composer-bar.css') return modules.composerBar !== false;
        if (name === '32-prompt-suggestions.css') return modules.promptSuggestions !== false;
        if (name === '33-companion.css') return modules.companion !== false;
        if (name === '34-approval-bar.css') return modules.approvalBar !== false;
        if (name === '41-node-scanner.css') return modules.nodeScanner !== false;
        if (name === '42-file-preview.css') return modules.filePreview !== false;
        if (name === '43-model-subagents.css') return modules.modelSubagents !== false;
        if (name === '44-module-manager.css') return true;
        if (name === '45-skilldex.css') return modules.skillDex !== false;
        if (name === '46-worktree-cleaner.css') return modules.worktreeCleaner !== false;
        if (name === '47-asset-library.css') return modules.assetLibrary !== false;
        if (name === '48-conversation-fork.css') return modules.conversationFork !== false;
        if (name === '49-project-board.css') return modules.projectBoard !== false;
        return modules.theme !== false;
      })
      .map((name) => (bundle ? bundle.styles[name] || '' : readTextSafe(path.join(STYLES_DIR, name), '')))
      .join('\n\n');
    const customCssBase = !safeMode && modules.customCss ? readTextSafe(path.join(USER_DIR, 'custom.css'), '') : '';
    const customCss = [customCssBase, ...extCssChunks].filter(Boolean).join('\n\n');
    const customJsBase = !safeMode && modules.customJs ? readTextSafe(path.join(USER_DIR, 'custom.js'), '') : '';
    const customJs = [customJsBase, ...extJsChunks].filter(Boolean).join('\n\n');
    const runtimeTemplate = runtimeFiles.map((f) => readTextSafe(f, '')).join('\n');

    const hash = crypto
      .createHash('sha256')
      .update(String(enabled))
      .update(runtimeTemplate)
      .update(baseCss)
      .update(customCss)
      .update(JSON.stringify(updateNotice))
      .update(customJs)
      .update(
        JSON.stringify({
          preset,
          telemetryLayout,
          telemetryCacheMode,
          quotaSource,
          sidebarLayout,
          companionId: activeCompanion ? activeCompanion.id : '',
          modules,
          themeVars,
          selectors: activeConfig.selectors
        })
      )
      .digest('hex')
      .slice(0, 8);

    const channelTag = channel === 'insiders' ? 'insiders' : 'stable';
    cachedPatchVersion = `${BASE_VERSION}-${channelTag}-${hash}`;

    const bootPayload = {
      version: cachedPatchVersion,
      programVersion: programManifest?.version || '',
      isDevTree: fs.existsSync(path.join(ROOT_DIR, '.git')),
      updateNotice,
      platform: process.platform,
      enabled,
      preset,
      sidebarLayout,
      telemetryLayout,
      telemetryCacheMode,
      cssText: baseCss,
      customCss,
      themeVars,
      modules,
      companion: activeCompanion
        ? {
            active: activeCompanion,
            catalog: companionCatalog,
            offsetRatio: companionOffsetRatio,
            roaming: companionRoaming
          }
        : null,
      selectors: activeConfig.selectors,
      userConfig: {
        enabled,
        channel,
        preset,
        telemetryLayout,
        telemetryCacheMode,
        promptSuggestionModel,
        quotaSource,
        sidebarLayout,
        companionId,
        companionOffsetRatio,
        companionRoaming,
        autoUpdate: Boolean(userCfg.autoUpdate),
        contextLimit,
        modules,
        themeVars
      },
      customJs
    };

    cachedInjectScript = runtimeTemplate.replace(
      '})(__AG_BOOT_PAYLOAD__);',
      () => `})(${JSON.stringify(bootPayload)});`
    );
    cachedBundleSig = sig;
    return true;
  }

  return {
    rebuildBundleIfNeeded,
    getState: () => ({
      activeConfig,
      cachedInjectScript,
      cachedPatchVersion
    })
  };
}
