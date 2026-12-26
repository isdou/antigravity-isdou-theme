#!/usr/bin/env node
/**
 * antigravity-codex-theme · CDP Theme, Localization & Live Telemetry Daemon (core/daemon.mjs)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createExtensionRegistry } from './daemon/extensions.mjs';
import { startPresentationChecks } from './installer/updates.mjs';
import { verifyCoreIntegrity } from './installer/manifest.mjs';
import {
  parseDaemonCliArgs,
  createBundleController,
  USER_DIR
} from './daemon/paths.mjs';
import {
  acquireDaemonPidLock,
  trimLogFileIfOversized,
  trimDaemonLogsIfNeeded,
  createCdpManager
} from './daemon/cdp-bridge.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const loadOptionalModule = async (relPath) => {
  const fullPath = path.join(__dirname, relPath);
  if (!fs.existsSync(fullPath)) return null;
  try {
    return await import(`./${relPath}`);
  } catch {
    return null;
  }
};

const protoMod = await loadOptionalModule('daemon/protobuf.mjs');
const lsLogMod = await loadOptionalModule('daemon/ls-log.mjs');
const sqliteMetricsMod = await loadOptionalModule('daemon/sqlite-metrics.mjs');
const promptSuggestMod = await loadOptionalModule('daemon/prompt-suggest.mjs');
const skillDexMod = await loadOptionalModule('daemon/skilldex.mjs');
const worktreeCleanerMod = await loadOptionalModule('daemon/worktree-cleaner.mjs');
const forkLineageMod = await loadOptionalModule('daemon/fork-lineage.mjs');
const assetLibraryMod = await loadOptionalModule('daemon/asset-library.mjs');
const projectBoardMod = await loadOptionalModule('daemon/project-board.mjs');
const filePreviewMod = await loadOptionalModule('daemon/file-preview.mjs');
const modelSubagentsMod = await loadOptionalModule('daemon/model-subagents.mjs');
const nodeScannerMod = await loadOptionalModule('daemon/node-scanner.mjs');

const parseProto = protoMod?.parseProto || null;
const parseGenMetadataRow = protoMod?.parseGenMetadataRow || null;
const extractMaxStepIdx = protoMod?.extractMaxStepIdx || null;
const extractProtoLeafStrings = protoMod?.extractProtoLeafStrings || null;
const extractStep17Message = protoMod?.extractStep17Message || null;
const isCancelText = protoMod?.isCancelText || null;
const readRecentLsRetryInfo = lsLogMod?.readRecentLsRetryInfo || null;

let DatabaseSync = null;
try {
  const sqliteMod = await import('node:sqlite').catch(() => null);
  if (sqliteMod && typeof sqliteMod.DatabaseSync === 'function') {
    DatabaseSync = sqliteMod.DatabaseSync;
  }
} catch {
  DatabaseSync = null;
}

const cliOpts = parseDaemonCliArgs(process.argv.slice(2));
const bundleCtrl = createBundleController({
  safeMode: cliOpts.safeMode,
  cliChannel: cliOpts.cliChannel,
  hasSqlite: Boolean(DatabaseSync && sqliteMetricsMod),
  cliOpts
});

const metricsReader = sqliteMetricsMod
  ? sqliteMetricsMod.createMetricsReader({
      getDatabaseSync: () => DatabaseSync,
      getConfig: () => bundleCtrl.getState().activeConfig
    })
  : { parseConversationMetrics: () => null };

const promptSuggester = promptSuggestMod
  ? promptSuggestMod.createPromptSuggestionEngine({
      getConfig: () => bundleCtrl.getState().activeConfig,
      runOnce: cliOpts.runOnce
    })
  : null;

const skillDexEngine = skillDexMod ? skillDexMod.createSkillDexEngine() : null;
const worktreeCleanerEngine = worktreeCleanerMod ? worktreeCleanerMod.createWorktreeCleanerEngine() : null;
const forkLineageEngine = forkLineageMod
  ? forkLineageMod.createForkLineageEngine({
      getDatabaseSync: () => DatabaseSync,
      getConfig: () => bundleCtrl.getState().activeConfig
    })
  : null;
const assetLibraryEngine = assetLibraryMod
  ? assetLibraryMod.createAssetLibraryEngine({
      userDir: USER_DIR,
      getConfig: () => bundleCtrl.getState().activeConfig
    })
  : null;
const projectBoardEngine = projectBoardMod
  ? projectBoardMod.createThemeProjectBoardEngine()
  : null;
const filePreviewEngine = filePreviewMod
  ? filePreviewMod.createFilePreviewEngine()
  : null;
const modelSubagentsEngine = modelSubagentsMod
  ? modelSubagentsMod.createModelSubagentsEngine({ userDir: USER_DIR })
  : null;
const nodeScannerEngine = nodeScannerMod
  ? nodeScannerMod.createNodeScannerEngine({ userDir: USER_DIR })
  : null;

const extensionEngines = cliOpts.safeMode || cliOpts.runOnce ? null :
  createExtensionRegistry(path.join(USER_DIR, 'extensions'));

const cdpManager = createCdpManager({
  bundleCtrl,
  metricsReader,
  promptSuggester,
  skillDexEngine,
  worktreeCleanerEngine,
  forkLineageEngine,
  assetLibraryEngine,
  projectBoardEngine,
  filePreviewEngine,
  modelSubagentsEngine,
  nodeScannerEngine,
  extensionEngines,
  hasSqlite: () => Boolean(DatabaseSync && sqliteMetricsMod),
  runOnce: cliOpts.runOnce,
  safeMode: cliOpts.safeMode
});

export {
  parseProto,
  parseGenMetadataRow,
  extractMaxStepIdx,
  extractProtoLeafStrings,
  extractStep17Message,
  isCancelText,
  readRecentLsRetryInfo,
  trimLogFileIfOversized
};

export function parseConversationMetrics(cascadeId, conversationsDir, extraOpts = {}) {
  bundleCtrl.rebuildBundleIfNeeded();
  return metricsReader.parseConversationMetrics(cascadeId, conversationsDir, extraOpts);
}

export async function startDaemon() {
  if (globalThis.__ag_daemon_started) return;
  globalThis.__ag_daemon_started = true;

  acquireDaemonPidLock(cliOpts.cliChannel, cliOpts.runOnce);
  if (promptSuggester && typeof promptSuggester.stop === 'function') {
    process.on('exit', () => promptSuggester.stop());
    process.on('SIGINT', () => promptSuggester.stop());
    process.on('SIGTERM', () => promptSuggester.stop());
  }
  if (nodeScannerEngine && typeof nodeScannerEngine.stop === 'function') {
    process.on('exit', () => nodeScannerEngine.stop());
    process.on('SIGINT', () => nodeScannerEngine.stop());
    process.on('SIGTERM', () => nodeScannerEngine.stop());
  }
  trimDaemonLogsIfNeeded(cliOpts.runOnce);
  bundleCtrl.rebuildBundleIfNeeded();

  const { activeConfig, cachedPatchVersion } = bundleCtrl.getState();
  console.log(
    `[Antigravity Codex Daemon] Started (${cachedPatchVersion}) | preset=${activeConfig.preset} | channel=${activeConfig.channel} | sqlite=${Boolean(DatabaseSync)} | safeMode=${cliOpts.safeMode}`
  );

  await cdpManager.sync();
  if (cliOpts.runOnce) {
    cdpManager.closeAll();
    process.exit(0);
  } else {
    setInterval(() => cdpManager.sync(), 2500);
    if (!cliOpts.safeMode) startPresentationChecks(path.dirname(__dirname), { verifyIntegrity: verifyCoreIntegrity });
  }
}

const invokedArg = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isDirectDaemon =
  invokedArg === path.resolve(__filename) ||
  path.basename(invokedArg) === 'antigravity-isdou-daemon.mjs' ||
  path.basename(invokedArg) === 'antigravity-codex-daemon.mjs';

if (process.env.AG_DAEMON_LIBRARY !== '1' && isDirectDaemon) {
  await startDaemon();
}
