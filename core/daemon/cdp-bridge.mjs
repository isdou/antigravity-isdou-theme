/**
 * core/daemon/cdp-bridge.mjs — CDP Target Discovery, Host Fingerprint Gate, Swarm Relay, M2 Cold-Start Relay & Log Hygiene
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  isAllowedOrigin as sharedIsAllowedOrigin,
  readPortFromFile,
  fetchTargetsFromPort,
  isConfirmedDaemonPid
} from '../shared.mjs';
import { ROOT_DIR, USER_DIR } from './paths.mjs';
import { applyModuleConfigAction } from './module-config.mjs';
import { applyHiddenProjectsAction, hiddenProjectsProfile } from './hidden-projects.mjs';
import { applyAccountSnapshotsAction } from './account-snapshots.mjs';
import { createGeminiKeyVault } from './gemini-key-vault.mjs';
import { ownsWorkbenchEndpoint } from './host-endpoint.mjs';
import { createCdpRelaunchController } from './cdp-relaunch.mjs';
import {
  inspectLatestUpdate,
  checkPresentation,
  prepareProgramUpgrade,
  spawnDetachedUpgrade
} from '../installer/updates.mjs';
import { verifyCoreIntegrity } from '../installer/manifest.mjs';

const __bridgeDir = path.dirname(fileURLToPath(import.meta.url));
const geminiKeyVault = createGeminiKeyVault({ installDir: ROOT_DIR });
let getLsLogSig = () => '';
let getDbSignature = () => null;
if (fs.existsSync(path.join(__bridgeDir, 'ls-log.mjs'))) {
  try {
    const lsMod = await import('./ls-log.mjs');
    if (typeof lsMod.getLsLogSig === 'function') getLsLogSig = lsMod.getLsLogSig;
  } catch {}
}
if (fs.existsSync(path.join(__bridgeDir, 'sqlite-metrics.mjs'))) {
  try {
    const sqMod = await import('./sqlite-metrics.mjs');
    if (typeof sqMod.getDbSignature === 'function') getDbSignature = sqMod.getDbSignature;
  } catch {}
}

function getTargetOriginKey(urlStr) {
  try {
    const u = new URL(String(urlStr || ''));
    return `${u.protocol}//${u.host}`;
  } catch {
    return String(urlStr || '').slice(0, 64);
  }
}

export function acquireDaemonPidLock(cliChannel = null, runOnce = false) {
  if (runOnce) return;
  const pidKey = cliChannel || 'default';
  const pidFile = path.join(os.tmpdir(), `ag-isdou-daemon-${pidKey}.pid`);
  try {
    if (fs.existsSync(pidFile)) {
      const oldPid = parseInt(fs.readFileSync(pidFile, 'utf8').trim(), 10);
      if (isConfirmedDaemonPid(oldPid, ['antigravity-isdou-daemon.mjs', 'isdou-theme', 'antigravity-codex-daemon.mjs'])) {
        try {
          process.kill(oldPid, 'SIGTERM');
        } catch {}
      }
    }
    fs.writeFileSync(pidFile, String(process.pid), 'utf8');
    const cleanPid = () => {
      try {
        if (fs.existsSync(pidFile) && fs.readFileSync(pidFile, 'utf8').trim() === String(process.pid)) {
          fs.unlinkSync(pidFile);
        }
      } catch {}
    };
    process.on('exit', cleanPid);
    process.on('SIGINT', () => {
      cleanPid();
      process.exit(0);
    });
    process.on('SIGTERM', () => {
      cleanPid();
      process.exit(0);
    });
  } catch {}
}

export function trimLogFileIfOversized(filePath, maxBytes = 256 * 1024, keepBytes = 64 * 1024) {
  try {
    const st = fs.statSync(filePath, { throwIfNoEntry: false });
    if (!st || !st.isFile() || st.size <= maxBytes) return false;
    const readLen = Math.min(keepBytes, st.size);
    const fd = fs.openSync(filePath, 'r');
    let tail;
    try {
      const buf = Buffer.allocUnsafe(readLen);
      fs.readSync(fd, buf, 0, readLen, st.size - readLen);
      const nlIdx = buf.indexOf(0x0a);
      tail = nlIdx !== -1 && nlIdx + 1 < buf.length ? buf.subarray(nlIdx + 1) : buf;
    } finally {
      fs.closeSync(fd);
    }
    const header = Buffer.from(`[Daemon] Log trimmed at ${new Date().toISOString()} (kept ${tail.length}B)\n`, 'utf8');
    fs.writeFileSync(filePath, Buffer.concat([header, tail]));
    return true;
  } catch {
    return false;
  }
}

export function trimDaemonLogsIfNeeded(runOnce = false) {
  if (runOnce || process.platform !== 'darwin') return;
  trimLogFileIfOversized('/tmp/antigravity-isdou-daemon.log');
  trimLogFileIfOversized('/tmp/antigravity-isdou-daemon.err');
}

export function createCdpManager({
  bundleCtrl,
  metricsReader,
  promptSuggester = null,
  skillDexEngine = null,
  worktreeCleanerEngine = null,
  forkLineageEngine = null,
  assetLibraryEngine = null,
  projectBoardEngine = null,
  filePreviewEngine = null,
  modelSubagentsEngine = null,
  nodeScannerEngine = null,
  extensionEngines = null,
  verifyEndpoint = ownsWorkbenchEndpoint,
  hasSqlite,
  runOnce = false,
  safeMode = false
}) {
  const attachedTargets = new Map();
  const fallbackBackoffUntil = new Map();
  const skippedNonHostTargets = new Map();
  const targetMetaMap = new Map();
  const targetThemeModes = new Map();
  const cdpRelaunchCtrl = createCdpRelaunchController();
  let isSyncing = false;
  let pendingResync = false;
  let syncTickCount = 0;
  let lastTargetDiscoveryMs = 0;
  const TARGET_DISCOVERY_INTERVAL_MS = 12500;

  function resolveParentThemeMode(targetId, channel) {
    let curId = targetId;
    for (let depth = 0; depth < 6 && curId; depth += 1) {
      const meta = targetMetaMap.get(curId);
      const pid = meta?.parentId || null;
      if (pid && targetThemeModes.has(pid)) {
        return targetThemeModes.get(pid);
      }
      curId = pid;
    }
    for (const [id, mode] of targetThemeModes.entries()) {
      const meta = targetMetaMap.get(id);
      if (!channel || !meta?.channel || meta.channel === channel) {
        return mode;
      }
    }
    return '';
  }

  async function relayThemeModeToChildIframes(parentId, channel, mode) {
    if (mode !== 'dark' && mode !== 'light') return;
    for (const [id, entry] of attachedTargets.entries()) {
      if (!entry.isSwarmIframe || !entry.hostConfirmed) continue;
      if (channel && entry.endpoint?.channel && entry.endpoint.channel !== channel) continue;
      if (parentId && entry.parentId && entry.parentId !== parentId) {
        const resolved = resolveParentThemeMode(id, entry.endpoint?.channel);
        if (resolved && resolved !== mode) continue;
      }
      try {
        await entry.send('Runtime.evaluate', {
          expression: `window.__ag_host_theme_mode = ${JSON.stringify(mode)}; if (typeof window.__ag_set_host_theme_mode === 'function') window.__ag_set_host_theme_mode(${JSON.stringify(mode)});`,
          returnByValue: false
        });
      } catch {}
    }
  }

  function attachTarget(target, endpoint) {
    const wsUrl = target.webSocketDebuggerUrl;
    if (!wsUrl) return Promise.resolve(false);
    const isSwarmIframe = sharedIsAllowedOrigin(target.url, ['plugin://swarm--']);
    const projectProfile = hiddenProjectsProfile(endpoint);

    return new Promise((resolveAttach) => {
      let settled = false;
      const finishAttach = (ok) => {
        if (!settled) {
          settled = true;
          resolveAttach(ok);
        }
      };
      const attachTimeout = setTimeout(() => finishAttach(false), 8000);

      try {
        const ws = new WebSocket(wsUrl);
        let msgId = 1;
        let activeCascadeIds = [];
        const pushedSessions = new Map();
        const contexts = new Map();
        let documentContext = null;
        let rootFrameId = null;
        let invalidated = false;
        let hostConfirmed = false;
        let currentTargetUrl = target.url || '';
        const pendingCallbacks = new Map();

        const parseCascadeIdList = (raw) => {
          const out = [];
          const pushId = (val) => {
            const s = String(val || '').trim();
            if (/^[0-9a-f-]{36}$/i.test(s) && !out.includes(s)) out.push(s);
          };
          if (Array.isArray(raw)) {
            for (const item of raw) pushId(item);
            return out.slice(0, 6);
          }
          const str = String(raw || '').trim();
          if (!str) return out;
          if (str.startsWith('[')) {
            try {
              const parsed = JSON.parse(str);
              if (Array.isArray(parsed)) {
                for (const item of parsed) pushId(item);
                return out.slice(0, 6);
              }
            } catch {}
          }
          for (const part of str.split(/[,\s]+/)) pushId(part);
          return out.slice(0, 6);
        };

        const send = (method, params = {}) =>
          new Promise((resolve) => {
            if (invalidated || ws.readyState !== WebSocket.OPEN) return resolve(null);
            if (method === 'Runtime.evaluate') {
              if (!documentContext?.uniqueId) return resolve(null);
              params = { ...params, uniqueContextId: documentContext.uniqueId };
            }
            const id = msgId++;
            const timer = setTimeout(() => {
              pendingCallbacks.delete(id);
              resolve(null);
            }, 2500);
            pendingCallbacks.set(id, (msg) => {
              clearTimeout(timer);
              resolve(msg);
            });
            ws.send(JSON.stringify({ id, method, params }));
          });

        const buildEffectiveScript = () => {
          const { cachedInjectScript } = bundleCtrl.getState();
          if (!isSwarmIframe) return cachedInjectScript;
          const inheritedMode = resolveParentThemeMode(target.id, endpoint.channel);
          const preamble = inheritedMode ? `window.__ag_host_theme_mode = ${JSON.stringify(inheritedMode)};\n` : '';
          return `${preamble}${cachedInjectScript}`;
        };

        const verifyHostTarget = async () => {
          if (isSwarmIframe) return true;
          const probe = await send('Runtime.evaluate', {
            expression: `(() => {
              const loc = window.location;
              const isHost = Boolean(
                (loc && loc.protocol === 'vscode-file:') ||
                (window.__APP_CONFIG__ && window.__APP_CONFIG__.productName === 'antigravity') ||
                (window.electronNative && (
                  typeof window.electronNative.setTitleBarOverlay === 'function' ||
                  typeof window.electronNative.getZoomLevel === 'function'
                ))
              );
              return isHost;
            })()`,
            returnByValue: true
          });
          return probe?.result?.result?.value === true;
        };

        // Each attachment owns exactly one verified document, including across reloads.
        function revokeDocument() {
          if (invalidated) return;
          invalidated = true;
          hostConfirmed = false;
          documentContext = null;
          const entry = attachedTargets.get(target.id);
          if (entry) entry.hostConfirmed = false;
          ws.close();
        }

        const inject = async () => {
          if (!hostConfirmed) return false;
          const { cachedPatchVersion } = bundleCtrl.getState();
          const res = await send('Runtime.evaluate', {
            expression: buildEffectiveScript(),
            returnByValue: true
          });
          if (res?.error) {
            console.error(`[Daemon] Injection error on ${target.id}:`, res.error.message || res.error);
            return false;
          }
          if (res?.result?.exceptionDetails) {
            console.error(
              `[Daemon] Injection failed on ${target.id}:`,
              res.result.exceptionDetails.exception?.description || res.result.exceptionDetails.text
            );
            return false;
          }
          console.log(
            `[Daemon] Injected (${cachedPatchVersion}) into ${isSwarmIframe ? 'swarm iframe' : 'target'} ${target.id} [${endpoint.channel}]`
          );
          return true;
        };

        const syncMetricsForSession = async (force = false) => {
          if (isSwarmIframe || !hostConfirmed) return;
          const { activeConfig } = bundleCtrl.getState();
          if (!hasSqlite() || !activeConfig.modules.metrics || !activeConfig.enabled) return;

          if (activeCascadeIds.length === 0 || force) {
            const evalRes = await send('Runtime.evaluate', {
              expression: `(function(){
                if (typeof window.__ag_get_watched_cascade_ids === 'function') {
                  const list = window.__ag_get_watched_cascade_ids();
                  if (Array.isArray(list)) return list;
                }
                const out = [];
                const add = (id) => {
                  const s = String(id || '').trim();
                  if (/^[0-9a-f-]{36}$/i.test(s) && !out.includes(s)) out.push(s);
                };
                if (window.__ag_watched_cascade_id) add(window.__ag_watched_cascade_id);
                const m = window.location.pathname.match(/\\/c\\/([0-9a-f-]{36})/i);
                if (m) {
                  add(m[1]);
                } else if (!document.querySelector('[data-testid="home-greeting"], [data-testid="home-splash-content"]')) {
                  const el = document.querySelector('[data-testid=conversation-row-sidebar][data-selected=true]');
                  if (el) add(el.getAttribute('data-cascade-id'));
                }
                document.querySelectorAll('[data-testid="side-question-tab-conversation"][data-cascade-id]').forEach((el) => {
                  if (!el.querySelector('[data-testid="side-question-tab-empty"]')) {
                    add(el.getAttribute('data-cascade-id'));
                  }
                });
                return out;
              })()`,
              returnByValue: true
            });
            const detected = parseCascadeIdList(evalRes?.result?.result?.value);
            activeCascadeIds = detected;
            for (const existingCid of [...pushedSessions.keys()]) {
              if (!activeCascadeIds.includes(existingCid)) {
                pushedSessions.delete(existingCid);
              }
            }
          }
          if (activeCascadeIds.length === 0) return;

          for (const cid of activeCascadeIds) {
            const prev = pushedSessions.get(cid) || { hash: '', pendingActive: false };
            const convSource = endpoint.conversationsDirs || endpoint.conversationsDir;
            const rawSig = getDbSignature(cid, convSource) || 'empty';
            const lsSig = prev.pendingActive ? getLsLogSig(endpoint.lsLogFile) : '';
            const sessionKey = `${cid}@${rawSig}|lim:${activeConfig.manualContextLimit || 0}:${activeConfig.fallbackContextLimit || 256000}|ly:${activeConfig.telemetryLayout}:${activeConfig.telemetryCacheMode}${lsSig ? `|ls:${lsSig}` : ''}`;
            if (!force && sessionKey === prev.hash) continue;

            const payload = metricsReader.parseConversationMetrics(cid, convSource, {
              lsLogFile: endpoint.lsLogFile,
              lsSig
            });
            if (!payload || payload.transientError) {
              if (force && payload?.cachedPayload) {
                await send('Runtime.evaluate', {
                  expression: `(window.__ag_last_daemon_hb = Date.now(), window.__ag_render_metrics && window.__ag_render_metrics(${JSON.stringify(payload.cachedPayload)}))`,
                  returnByValue: false
                });
              }
              continue;
            }

            const nextPendingActive = Boolean(
              payload.stats &&
                (payload.stats.generatingPending || payload.stats.compactingNow || payload.stats.pendingRetrying)
            );
            await send('Runtime.evaluate', {
              expression: `(window.__ag_last_daemon_hb = Date.now(), window.__ag_render_metrics && window.__ag_render_metrics(${JSON.stringify(payload)}))`,
              returnByValue: false
            });
            pushedSessions.set(cid, { hash: sessionKey, pendingActive: nextPendingActive });
          }
        };

        const checkAndInject = async () => {
          if (!hostConfirmed) return;
          try {
            const { activeConfig, cachedPatchVersion } = bundleCtrl.getState();
            const checkRes = await send('Runtime.evaluate', {
              expression:
                '((window.__ag_last_daemon_hb = Date.now()), window.__ag_refresh_wait_ui && window.__ag_refresh_wait_ui(), window.__ag_patch_version === ' +
                JSON.stringify(cachedPatchVersion) +
                ' && (' +
                JSON.stringify(!activeConfig.enabled) +
                ' || (window.__ag_body_ready === true && !!document.getElementById("ag-codex-theme"))))',
              returnByValue: true
            });
            if (checkRes?.result?.result?.value !== true) {
              await inject();
              await syncMetricsForSession(true);
            }
          } catch {}
        };

        let initialAttachDone = false;
        let navDebounceTimer = null;

        ws.addEventListener('open', async () => {
          await send('Page.enable');
          const tree = await send('Page.getFrameTree');
          const frame = tree?.result?.frameTree?.frame;
          if (!frame || !sharedIsAllowedOrigin(frame.url, bundleCtrl.getState().activeConfig.allowedOrigins) ||
              getTargetOriginKey(frame.url) !== getTargetOriginKey(currentTargetUrl)) {
            revokeDocument();
            return;
          }
          rootFrameId = frame.id;
          if (!await verifyEndpoint(Number(new URL(wsUrl).port), frame.url)) {
            skippedNonHostTargets.set(target.id, { origin: getTargetOriginKey(frame.url), retryAt: Date.now() + 15000 });
            revokeDocument();
            return;
          }
          if (invalidated) return;
          await send('Runtime.enable');
          documentContext = [...contexts.values()].find(context =>
            context.auxData?.isDefault && context.auxData.frameId === rootFrameId &&
            getTargetOriginKey(context.origin) === getTargetOriginKey(frame.url));
          if (invalidated || !documentContext?.uniqueId) {
            revokeDocument();
            return;
          }

          const isHost = await verifyHostTarget();
          if (!isHost || invalidated) {
            skippedNonHostTargets.set(target.id, { origin: getTargetOriginKey(currentTargetUrl), retryAt: Date.now() + 15000 });
            try {
              ws.close();
            } catch {}
            clearTimeout(attachTimeout);
            finishAttach(false);
            return;
          }
          hostConfirmed = true;
          const entryRef = attachedTargets.get(target.id);
          if (entryRef) entryRef.hostConfirmed = true;

          console.log(
            `[Daemon] Attached ${isSwarmIframe ? 'swarm iframe' : 'target'}: ${target.id} (${target.title || 'Untitled'}) [${endpoint.channel}]`
          );
          if (!isSwarmIframe) {
            const bindings = ['__agRequestMetrics', '__agSyncHostThemeMode', '__agRequestPromptSuggestion',
              '__agSkillDexRequest', '__agWorktreeRequest', '__agForkRequest', '__agUpdateRequest',
              '__agExtensionRequest', '__agConfigRequest', '__agAssetRequest', '__agProjectBoardRequest', '__agFilePreviewRequest', '__agHiddenProjectsRequest',
              '__agAccountSnapshotsRequest', '__agGeminiKeyVaultRequest', '__agMagpieQuotaRequest', '__agSubagentsRequest', '__agNodeScannerRequest'];
            const added = await Promise.all(bindings.map(name =>
              send('Runtime.addBinding', { name, executionContextId: documentContext.id })));
            if (added.some(result => !result || result.error)) { revokeDocument(); return; }
          }
          const ok = await inject();
          if (!isSwarmIframe) {
            const modeRes = await send('Runtime.evaluate', {
              expression: `document.documentElement ? (document.documentElement.getAttribute('data-ag-theme-mode') || '') : ''`,
              returnByValue: true
            });
            const resolvedMode = String(modeRes?.result?.result?.value || '').trim();
            if (resolvedMode === 'dark' || resolvedMode === 'light') {
              targetThemeModes.set(target.id, resolvedMode);
            }
          }
          await syncMetricsForSession(true);
          initialAttachDone = true;
          clearTimeout(attachTimeout);
          finishAttach(ok);
        });

        ws.addEventListener('message', (event) => {
          try {
            const msg = JSON.parse(String(event.data));
            if (msg.id && pendingCallbacks.has(msg.id)) {
              const cb = pendingCallbacks.get(msg.id);
              pendingCallbacks.delete(msg.id);
              cb(msg);
              return;
            }
            if (msg.method === 'Runtime.executionContextCreated') {
              const context = msg.params.context;
              if (context.auxData?.isDefault && context.auxData.frameId === rootFrameId) contexts.set(context.id, context);
              return;
            }
            if (msg.method === 'Runtime.executionContextDestroyed') {
              contexts.delete(msg.params.executionContextId);
              if (documentContext?.id === msg.params.executionContextId) revokeDocument();
              return;
            }
            if (msg.method === 'Runtime.executionContextsCleared') {
              contexts.clear();
              if (documentContext) revokeDocument();
              return;
            }
            if (msg.method === 'Page.frameNavigated' && rootFrameId &&
                (msg.params.frame.id === rootFrameId || !msg.params.frame.parentId)) {
              revokeDocument();
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && (
              invalidated || isSwarmIframe || !hostConfirmed || !documentContext ||
              msg.params.executionContextId !== documentContext.id)) return;
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agHiddenProjectsRequest') {
              const { activeConfig } = bundleCtrl.getState();
              if (!activeConfig.enabled || activeConfig.modules.projectHider === false) return;
              let reqId = null;
              let changed = false;
              let snapshot;
              try {
                const req = JSON.parse(msg.params.payload);
                reqId = String(req.reqId);
                ({ changed, snapshot } = applyHiddenProjectsAction(ROOT_DIR, projectProfile, req));
              } catch (error) {
                snapshot = { ok: false, error: error.message };
              }
              for (const entry of attachedTargets.values()) {
                if (!entry.hostConfirmed || entry.isSwarmIframe || entry.projectProfile !== projectProfile) continue;
                const sender = entry.ws === ws;
                if (!sender && !changed) continue;
                void entry.send('Runtime.evaluate', {
                  expression: `window.__ag_on_hidden_projects?.(${JSON.stringify(sender ? reqId : null)},${JSON.stringify(snapshot)})`
                }).catch(() => {});
              }
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agAccountSnapshotsRequest') {
              const { activeConfig } = bundleCtrl.getState();
              if (!activeConfig.enabled || activeConfig.modules.accountSwitcher === false) return;
              let reqId = null;
              let changed = false;
              let snapshot;
              try {
                const req = JSON.parse(msg.params.payload);
                reqId = String(req.reqId);
                ({ changed, snapshot } = applyAccountSnapshotsAction(ROOT_DIR, req));
              } catch (error) {
                snapshot = { ok: false, error: error.message };
              }
              for (const entry of attachedTargets.values()) {
                if (!entry.hostConfirmed || entry.isSwarmIframe) continue;
                const sender = entry.ws === ws;
                if (!sender && !changed) continue;
                void entry.send('Runtime.evaluate', {
                  expression: `window.__ag_on_account_snapshots?.(${JSON.stringify(sender ? reqId : null)},${JSON.stringify(snapshot)})`
                }).catch(() => {});
              }
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agGeminiKeyVaultRequest') {
              const { activeConfig } = bundleCtrl.getState();
              if (!activeConfig.enabled || activeConfig.modules.accountSwitcher === false) return;
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              const reqId = String(req?.reqId || '');
              void (async () => {
                let out;
                try {
                  out = await geminiKeyVault.handleAction(req, { channel: endpoint.channel });
                } catch (err) {
                  out = { ok: false, error: err?.message || String(err || 'Gemini Key Vault error') };
                }
                const broadcastSafe = out && typeof out === 'object' ? { ...out } : { ok: false };
                delete broadcastSafe.apiKey;
                for (const entry of attachedTargets.values()) {
                  if (!entry.hostConfirmed || entry.isSwarmIframe) continue;
                  const sender = entry.ws === ws;
                  const payloadObj = sender ? out : broadcastSafe;
                  if (!sender && req?.action === 'getStatus') continue;
                  const payloadJson = JSON.stringify(payloadObj)
                    .replace(/\u2028/g, '\\u2028')
                    .replace(/\u2029/g, '\\u2029');
                  void entry
                    .send('Runtime.evaluate', {
                      expression: `window.__ag_on_gemini_key_vault?.(${JSON.stringify(sender ? reqId : null)}, ${payloadJson})`
                    })
                    .catch(() => {});
                }
              })();
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agRequestMetrics') {
              const nextIds = parseCascadeIdList(msg.params.payload);
              activeCascadeIds = nextIds;
              for (const existingCid of [...pushedSessions.keys()]) {
                if (!activeCascadeIds.includes(existingCid)) {
                  pushedSessions.delete(existingCid);
                }
              }
              if (activeCascadeIds.length > 0) {
                for (const cid of activeCascadeIds) {
                  const prev = pushedSessions.get(cid);
                  if (prev) pushedSessions.set(cid, { hash: '', pendingActive: prev.pendingActive });
                }
                syncMetricsForSession(true);
              }
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agSyncHostThemeMode') {
              const nextMode = String(msg.params.payload || '').trim();
              if (nextMode === 'dark' || nextMode === 'light') {
                const prevMode = targetThemeModes.get(target.id);
                targetThemeModes.set(target.id, nextMode);
                if (prevMode !== nextMode) {
                  relayThemeModeToChildIframes(target.id, endpoint.channel, nextMode);
                }
              }
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agRequestPromptSuggestion') {
              const { activeConfig } = bundleCtrl.getState();
              if (
                isSwarmIframe ||
                !hostConfirmed ||
                !promptSuggester ||
                !activeConfig.enabled ||
                !activeConfig.modules.promptSuggestions
              ) {
                return;
              }
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              if (req && req.action === 'restart') {
                try {
                  promptSuggester.restart?.();
                } catch {}
                return;
              }
              const reqId = String(req?.reqId || '');
              const fingerprint = String(req?.fingerprint || '').trim();
              const lastUser = String(req?.lastUser || '').trim().slice(-600);
              const lastAssistant = String(req?.lastAssistant || '').trim().slice(-1400);
              const force = Boolean(req?.force);
              void (async () => {
                let out;
                try {
                  const res = await promptSuggester.suggest({ fingerprint, lastUser, lastAssistant, force });
                  const suggestion = typeof res === 'string' ? res : String(res?.suggestion || '');
                  const transient = Boolean(res && typeof res === 'object' && res.transient);
                  out = { ok: !transient, suggestion, transient };
                } catch (err) {
                  out = {
                    ok: false,
                    suggestion: '',
                    transient: true,
                    error: err?.message || String(err || 'prompt suggestion failed')
                  };
                }
                if (ws.readyState === WebSocket.OPEN) {
                  const payloadJson = JSON.stringify(out)
                    .replace(/\u2028/g, '\\u2028')
                    .replace(/\u2029/g, '\\u2029');
                  try {
                    await send('Runtime.evaluate', {
                      expression: `if (typeof window.__ag_on_prompt_suggestion === 'function') { window.__ag_on_prompt_suggestion(${JSON.stringify(reqId)}, ${payloadJson}); }`,
                      returnByValue: false
                    });
                  } catch {}
                }
              })();
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agSkillDexRequest') {
              const { activeConfig } = bundleCtrl.getState();
              if (
                isSwarmIframe ||
                !hostConfirmed ||
                !skillDexEngine ||
                !activeConfig.enabled ||
                activeConfig.modules.skillDex === false
              ) {
                return;
              }
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              const reqId = String(req?.reqId || '');
              void (async () => {
                let out;
                try {
                  out = await skillDexEngine.handleRequest(req);
                } catch (err) {
                  out = { ok: false, error: err?.message || String(err || 'SkillDex error') };
                }
                if (ws.readyState === WebSocket.OPEN) {
                  const payloadJson = JSON.stringify(out)
                    .replace(/\u2028/g, '\\u2028')
                    .replace(/\u2029/g, '\\u2029');
                  try {
                    await send('Runtime.evaluate', {
                      expression: `if (typeof window.__ag_on_skilldex_response === 'function') { window.__ag_on_skilldex_response(${JSON.stringify(reqId)}, ${payloadJson}); }`,
                      returnByValue: false
                    });
                  } catch {}
                }
              })();
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agNodeScannerRequest') {
              const { activeConfig } = bundleCtrl.getState();
              if (
                isSwarmIframe ||
                !hostConfirmed ||
                !nodeScannerEngine ||
                !activeConfig.enabled ||
                activeConfig.modules.nodeScanner === false
              ) {
                return;
              }
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              const reqId = String(req?.reqId || '');
              void (async () => {
                let out;
                try {
                  out = await nodeScannerEngine.handleAction(req);
                } catch (err) {
                  out = { ok: false, error: err?.message || String(err || 'Node Scanner error') };
                }
                if (ws.readyState === WebSocket.OPEN) {
                  const payloadJson = JSON.stringify(out)
                    .replace(/\u2028/g, '\\u2028')
                    .replace(/\u2029/g, '\\u2029');
                  try {
                    await send('Runtime.evaluate', {
                      expression: `window.__ag_on_node_scanner_response?.(${JSON.stringify(reqId)}, ${payloadJson})`,
                      returnByValue: false
                    });
                  } catch {}
                }
              })();
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agSubagentsRequest') {
              const { activeConfig } = bundleCtrl.getState();
              if (
                isSwarmIframe ||
                !hostConfirmed ||
                !modelSubagentsEngine ||
                !activeConfig.enabled ||
                activeConfig.modules.modelSubagents === false
              ) {
                return;
              }
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              const reqId = String(req?.reqId || '');
              void (async () => {
                let out;
                try {
                  out = await modelSubagentsEngine.handleAction(req);
                } catch (err) {
                  out = { ok: false, error: err?.message || String(err || 'Model Subagents error') };
                }
                if (ws.readyState === WebSocket.OPEN) {
                  const payloadJson = JSON.stringify(out)
                    .replace(/\u2028/g, '\\u2028')
                    .replace(/\u2029/g, '\\u2029');
                  try {
                    await send('Runtime.evaluate', {
                      expression: `window.__ag_on_subagents_response?.(${JSON.stringify(reqId)}, ${payloadJson})`,
                      returnByValue: false
                    });
                  } catch {}
                }
              })();
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agFilePreviewRequest') {
              const { activeConfig } = bundleCtrl.getState();
              if (
                isSwarmIframe ||
                !hostConfirmed ||
                !filePreviewEngine ||
                !activeConfig.enabled ||
                activeConfig.modules.filePreview === false
              ) {
                return;
              }
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              const reqId = String(req?.reqId || '');
              void (async () => {
                let out;
                try {
                  out = await filePreviewEngine.handleRequest(req);
                } catch (err) {
                  out = { ok: false, error: err?.message || String(err || 'File Preview error') };
                }
                if (ws.readyState === WebSocket.OPEN) {
                  const payloadJson = JSON.stringify(out)
                    .replace(/\u2028/g, '\\u2028')
                    .replace(/\u2029/g, '\\u2029');
                  try {
                    await send('Runtime.evaluate', {
                      expression: `if (typeof window.__ag_on_file_preview === 'function') { window.__ag_on_file_preview(${JSON.stringify(reqId)}, ${payloadJson}); }`,
                      returnByValue: false
                    });
                  } catch {}
                }
              })();
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agWorktreeRequest') {
              const { activeConfig } = bundleCtrl.getState();
              if (
                isSwarmIframe ||
                !hostConfirmed ||
                !worktreeCleanerEngine ||
                !activeConfig.enabled ||
                activeConfig.modules.worktreeCleaner === false
              ) {
                return;
              }
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              const reqId = String(req?.reqId || '');
              void (async () => {
                let out;
                try {
                  out = await worktreeCleanerEngine.handleRequest(req);
                } catch (err) {
                  out = { ok: false, error: err?.message || String(err || 'Worktree Cleaner error') };
                }
                if (ws.readyState === WebSocket.OPEN) {
                  const payloadJson = JSON.stringify(out)
                    .replace(/\u2028/g, '\\u2028')
                    .replace(/\u2029/g, '\\u2029');
                  try {
                    await send('Runtime.evaluate', {
                      expression: `if (typeof window.__ag_on_worktree_response === 'function') { window.__ag_on_worktree_response(${JSON.stringify(reqId)}, ${payloadJson}); }`,
                      returnByValue: false
                    });
                  } catch {}
                }
              })();
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agForkRequest') {
              const { activeConfig } = bundleCtrl.getState();
              if (
                isSwarmIframe ||
                !hostConfirmed ||
                !forkLineageEngine ||
                !activeConfig.enabled ||
                activeConfig.modules.conversationFork === false
              ) {
                return;
              }
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              const reqId = String(req?.reqId || '');
              void (async () => {
                let out;
                try {
                  out = forkLineageEngine.queryLineage({
                    cascadeId: req?.cascadeId || '',
                    candidateIds: req?.candidateIds || [],
                    conversationsDir: endpoint.conversationsDirs || endpoint.conversationsDir || ''
                  });
                } catch (err) {
                  out = { ok: false, error: err?.message || String(err || 'Fork lineage error') };
                }
                if (ws.readyState === WebSocket.OPEN) {
                  const payloadJson = JSON.stringify(out)
                    .replace(/\u2028/g, '\\u2028')
                    .replace(/\u2029/g, '\\u2029');
                  try {
                    await send('Runtime.evaluate', {
                      expression: `if (typeof window.__ag_on_fork_response === 'function') { window.__ag_on_fork_response(${JSON.stringify(reqId)}, ${payloadJson}); }`,
                      returnByValue: false
                    });
                  } catch {}
                }
              })();
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agMagpieQuotaRequest') {
              const { activeConfig } = bundleCtrl.getState();
              if (
                isSwarmIframe ||
                !hostConfirmed ||
                !activeConfig.enabled ||
                activeConfig.modules.composerBar === false
              ) {
                return;
              }
              let req = {};
              try { req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {}; } catch {}
              const reqId = String(req?.reqId || '');
              if (!reqId || reqId.length > 100) return;
              void (async () => {
                let out = { ok: false, error: 'Magpie 未连接' };
                try {
                  const controller = new AbortController();
                  const timeout = setTimeout(() => controller.abort(), 4000);
                  try {
                    const response = await fetch('http://127.0.0.1:3425/v1/magpie/quotas', {
                      method: 'GET',
                      headers: { accept: 'application/json' },
                      redirect: 'error',
                      signal: controller.signal
                    });
                    if (!response.ok) throw new Error(`Magpie HTTP ${response.status}`);
                    const contentLen = Number(response.headers.get('content-length') || 0);
                    if (contentLen > 256 * 1024) throw new Error('Magpie 响应体积过大');
                    const rawBody = await response.text();
                    if (Buffer.byteLength(rawBody, 'utf8') > 256 * 1024) {
                      throw new Error('Magpie 响应体积过大');
                    }
                    out = { ok: true, data: JSON.parse(rawBody) };
                  } finally { clearTimeout(timeout); }
                } catch (error) {
                  out = {
                    ok: false,
                    error:
                      error?.name === 'AbortError'
                        ? 'Magpie 请求超时'
                        : error?.cause?.code === 'ECONNREFUSED'
                        ? 'Magpie 未启动（127.0.0.1:3425）'
                        : error?.message || 'Magpie 请求失败'
                  };
                }
                if (ws.readyState !== WebSocket.OPEN) return;
                const payloadJson = JSON.stringify(out).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
                try {
                  await send('Runtime.evaluate', {
                    expression: `window.__ag_on_magpie_quota_response?.(${JSON.stringify(reqId)}, ${payloadJson})`,
                    returnByValue: false
                  });
                } catch {}
              })();
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agExtensionRequest') {
              const { activeConfig } = bundleCtrl.getState();
              if (isSwarmIframe || !hostConfirmed || !extensionEngines || !activeConfig.enabled) {
                return;
              }
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              const reqId = String(req?.reqId || '');
              const extId = String(req?.extId || '').trim();
              const disabledSet = new Set(Array.isArray(activeConfig.disabledExtensions) ? activeConfig.disabledExtensions : []);
              void (async () => {
                let out;
                try {
                  if (!extId || disabledSet.has(extId)) {
                    out = { ok: false, error: `Extension "${extId}" not available` };
                  } else {
                    out = await extensionEngines.handleRequest(extId, req);
                  }
                } catch (err) {
                  out = { ok: false, error: err?.message || String(err || 'Extension error') };
                }
                if (ws.readyState === WebSocket.OPEN) {
                  const payloadJson = JSON.stringify(out)
                    .replace(/\u2028/g, '\\u2028')
                    .replace(/\u2029/g, '\\u2029');
                  try {
                    await send('Runtime.evaluate', {
                      expression: `if (typeof window.__ag_on_extension_response === 'function') { window.__ag_on_extension_response(${JSON.stringify(reqId)}, ${payloadJson}); }`,
                      returnByValue: false
                    });
                  } catch {}
                }
              })();
              return;
            }
            if (msg.method === 'Runtime.bindingCalled' && msg.params?.name === '__agUpdateRequest') {
              const { activeConfig } = bundleCtrl.getState();
              if (isSwarmIframe || !hostConfirmed || !activeConfig.enabled) {
                return;
              }
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              const reqId = String(req?.reqId || '');
              const action = String(req?.action || 'check').trim();
              void (async () => {
                const replyUpdate = async (out) => {
                  if (ws.readyState !== WebSocket.OPEN) return;
                  const payloadJson = JSON.stringify(out)
                    .replace(/\u2028/g, '\\u2028')
                    .replace(/\u2029/g, '\\u2029');
                  try {
                    await send('Runtime.evaluate', {
                      expression: `if (typeof window.__ag_on_update_response === 'function') { window.__ag_on_update_response(${JSON.stringify(reqId)}, ${payloadJson}); }`,
                      returnByValue: false
                    });
                  } catch {}
                };
                try {
                  if (action === 'check') {
                    const info = await inspectLatestUpdate(ROOT_DIR, { recordPending: true });
                    if (info.mode === 'appearance') {
                      const applied = await checkPresentation(ROOT_DIR, { checkOnly: false });
                      if (applied.status === 'applied') {
                        bundleCtrl.rebuildBundleIfNeeded(true);
                        void sync();
                      }
                      await replyUpdate({
                        ok: true,
                        status: applied.status,
                        mode: 'appearance',
                        currentVersion: info.currentVersion,
                        version: applied.version || info.version,
                        isDevTree: info.isDevTree,
                        release: info.release
                      });
                      return;
                    }
                    if (info.status === 'requires-install' && !info.isDevTree) {
                      bundleCtrl.rebuildBundleIfNeeded(true);
                    }
                    await replyUpdate(info);
                    return;
                  }
                  if (action === 'upgrade') {
                    const info = await inspectLatestUpdate(ROOT_DIR, { recordPending: false });
                    if (info.status === 'current' || info.status === 'no-release') {
                      bundleCtrl.rebuildBundleIfNeeded(true);
                      void sync();
                      await replyUpdate(info);
                      return;
                    }
                    if (info.mode === 'appearance') {
                      const applied = await checkPresentation(ROOT_DIR, { checkOnly: false });
                      if (applied.status === 'applied') {
                        bundleCtrl.rebuildBundleIfNeeded(true);
                        void sync();
                      }
                      await replyUpdate({
                        ok: true,
                        status: applied.status,
                        mode: 'appearance',
                        version: applied.version || info.version,
                        release: info.release
                      });
                      return;
                    }
                    const prep = await prepareProgramUpgrade(ROOT_DIR, { verifyIntegrity: verifyCoreIntegrity });
                    if (!prep.ok || prep.status !== 'ready') {
                      await replyUpdate({
                        ok: Boolean(prep.ok),
                        status: prep.status,
                        mode: 'program',
                        version: prep.version || info.version,
                        error: prep.error || '',
                        release: prep.release || info.release
                      });
                      return;
                    }
                    await replyUpdate({
                      ok: true,
                      status: 'upgrading',
                      mode: 'program',
                      version: prep.version,
                      currentVersion: prep.currentVersion,
                      release: prep.release
                    });
                    spawnDetachedUpgrade({
                      root: ROOT_DIR,
                      pkgDir: prep.pkgDir,
                      tmpDir: prep.tmpDir,
                      installerPath: prep.installerPath,
                      delayMs: 250
                    });
                    return;
                  }
                  await replyUpdate({ ok: false, error: `Unsupported update action: ${action}` });
                } catch (err) {
                  await replyUpdate({ ok: false, error: err?.message || String(err || 'Update check error') });
                }
              })();
              return;
            }
            if (
              msg.method === 'Runtime.bindingCalled' &&
              (msg.params?.name === '__agConfigRequest' ||
                msg.params?.name === '__agAssetRequest' ||
                msg.params?.name === '__agProjectBoardRequest')
            ) {
              const bindingName = msg.params.name;
              const { activeConfig } = bundleCtrl.getState();
              if (isSwarmIframe || !hostConfirmed) return;
              const isConfig = bindingName === '__agConfigRequest';
              const isProjectBoard = bindingName === '__agProjectBoardRequest';
              if (
                !isConfig &&
                !isProjectBoard &&
                (!assetLibraryEngine || !activeConfig.enabled || activeConfig.modules.assetLibrary === false)
              ) {
                return;
              }
              if (
                isProjectBoard &&
                (!projectBoardEngine || !activeConfig.enabled || activeConfig.modules.projectBoard === false)
              ) {
                return;
              }
              let req = {};
              try {
                req = msg.params.payload ? JSON.parse(String(msg.params.payload)) : {};
              } catch {}
              const reqId = String(req?.reqId || '');
              const callbackName = isConfig
                ? 'window.__ag_on_config_response'
                : isProjectBoard
                  ? 'window.__ag_on_project_board_response'
                  : 'window.__ag_on_asset_response';
              void (async () => {
                let out;
                try {
                  if (isConfig) {
                    const result = applyModuleConfigAction({ userDir: USER_DIR, req, activeConfig });
                    out = result.snapshot;
                    if (result.changed) {
                      const isLightweightCompanionPref =
                        req?.action === 'setPreference' &&
                        (req?.key === 'companionOffsetRatio' || req?.key === 'companionRoaming');
                      if (isLightweightCompanionPref) {
                        bundleCtrl.rebuildBundleIfNeeded();
                        const livePrefs =
                          req.key === 'companionOffsetRatio'
                            ? { offsetRatio: out.companionOffsetRatio }
                            : { roaming: out.companionRoaming };
                        const livePrefsJson = JSON.stringify(livePrefs);
                        for (const [tid, peer] of attachedTargets.entries()) {
                          if (!peer.hostConfirmed || typeof peer.send !== 'function') continue;
                          if (req.key === 'companionOffsetRatio' && tid === target.id) continue;
                          void peer
                            .send('Runtime.evaluate', {
                              expression: `window.__isdouCompanion?.applyPrefs?.(${livePrefsJson})`,
                              returnByValue: false
                            })
                            .catch(() => {});
                        }
                      } else {
                        // 交由 sync() 统一触发 rebuildBundleIfNeeded，避免提前消费 bundleChanged 信号
                        void sync();
                      }
                    }
                  } else if (isProjectBoard) {
                    out = await projectBoardEngine.handleRequest(req);
                  } else {
                    out = await assetLibraryEngine.handleRequest(req);
                  }
                } catch (err) {
                  out = { ok: false, error: err?.message || String(err || 'Daemon binding error') };
                }
                if (ws.readyState === WebSocket.OPEN) {
                  const payloadJson = JSON.stringify(out)
                    .replace(/\u2028/g, '\\u2028')
                    .replace(/\u2029/g, '\\u2029');
                  try {
                    await send('Runtime.evaluate', {
                      expression: `if (typeof ${callbackName} === 'function') { ${callbackName}(${JSON.stringify(reqId)}, ${payloadJson}); }`,
                      returnByValue: false
                    });
                  } catch {}
                }
              })();
              return;
            }
            if (!initialAttachDone) return;
            if (
              msg.method === 'Page.loadEventFired' ||
              msg.method === 'Page.domContentEventFired'
            ) {
              if (!msg.params?.frame || !msg.params.frame.parentId) {
                if (navDebounceTimer) clearTimeout(navDebounceTimer);
                navDebounceTimer = setTimeout(() => {
                  navDebounceTimer = null;
                  checkAndInject();
                }, 120);
              }
            }
          } catch {}
        });

        const closeHandler = () => {
          clearTimeout(attachTimeout);
          if (navDebounceTimer) {
            clearTimeout(navDebounceTimer);
            navDebounceTimer = null;
          }
          for (const [, cb] of pendingCallbacks) cb(null);
          pendingCallbacks.clear();
          if (attachedTargets.get(target.id)?.ws === ws) {
            attachedTargets.delete(target.id);
            targetThemeModes.delete(target.id);
            lastTargetDiscoveryMs = 0;
          }
          finishAttach(false);
        };
        ws.addEventListener('close', closeHandler);
        ws.addEventListener('error', closeHandler);

        attachedTargets.set(target.id, {
          ws,
          revokeDocument,
          send,
          inject,
          checkAndInject,
          syncMetricsForSession,
          endpoint,
          projectProfile,
          isSwarmIframe,
          parentId: target.parentId || null,
          hostConfirmed,
          updateTargetUrl: (u) => {
            if (u && getTargetOriginKey(u) !== getTargetOriginKey(currentTargetUrl)) revokeDocument();
            if (u) currentTargetUrl = u;
          }
        });
      } catch {
        clearTimeout(attachTimeout);
        finishAttach(false);
      }
    });
  }

  async function sync() {
    if (isSyncing) {
      pendingResync = true;
      return;
    }
    isSyncing = true;
    syncTickCount = (syncTickCount + 1) % 6000;
    try {
      if (syncTickCount % 24 === 1) trimDaemonLogsIfNeeded(runOnce);
      const bundleChanged = bundleCtrl.rebuildBundleIfNeeded();
      const { activeConfig } = bundleCtrl.getState();
      await extensionEngines?.sync(activeConfig);
      if (promptSuggester && (!activeConfig.enabled || !activeConfig.modules.promptSuggestions)) {
        promptSuggester.stop?.();
      }
      if (!activeConfig.enabled) {
        targetThemeModes.clear();
      }
      const shouldHeartbeatCheck = bundleChanged || syncTickCount % 6 === 1;
      const nowMs = Date.now();
      const shouldDiscoverTargets =
        runOnce ||
        bundleChanged ||
        attachedTargets.size === 0 ||
        nowMs - lastTargetDiscoveryMs >= TARGET_DISCOVERY_INTERVAL_MS;

      if (!shouldDiscoverTargets) {
        for (const entry of attachedTargets.values()) {
          if (!entry.hostConfirmed) continue;
          if (shouldHeartbeatCheck && entry.checkAndInject) await entry.checkAndInject();
          if (entry.syncMetricsForSession) await entry.syncMetricsForSession(false);
        }
        return;
      }

      lastTargetDiscoveryMs = nowMs;
      const activeTargetIds = new Set();
      const seenRawTargetIds = new Set();
      const pendingPages = [];
      const pendingIframes = [];
      const probedPorts = new Set();

      for (const endpoint of activeConfig.endpoints) {
        const port = readPortFromFile(endpoint.portFile);
        let targets = [];
        if (port && !probedPorts.has(port)) {
          probedPorts.add(port);
          targets = await fetchTargetsFromPort(port);
        }
        if (
          targets.length === 0 &&
          endpoint.channelInstalled !== false &&
          endpoint.fallbackPort &&
          !probedPorts.has(endpoint.fallbackPort) &&
          (runOnce || nowMs >= (fallbackBackoffUntil.get(endpoint.fallbackPort) || 0))
        ) {
          probedPorts.add(endpoint.fallbackPort);
          targets = await fetchTargetsFromPort(endpoint.fallbackPort);
          if (targets.length === 0) {
            fallbackBackoffUntil.set(endpoint.fallbackPort, nowMs + 10000);
          } else {
            fallbackBackoffUntil.delete(endpoint.fallbackPort);
          }
        }
        if (targets.length === 0) continue;

        for (const t of targets) {
          if (!t?.id) continue;
          seenRawTargetIds.add(t.id);
          targetMetaMap.set(t.id, { type: t.type, parentId: t.parentId || null, channel: endpoint.channel });
          const skipped = skippedNonHostTargets.get(t.id);
          if (skipped && (Date.now() >= skipped.retryAt || !sharedIsAllowedOrigin(t.url, activeConfig.allowedOrigins) || getTargetOriginKey(t.url) !== skipped.origin)) {
            skippedNonHostTargets.delete(t.id);
          }
        }

        const pages = targets.filter(
          (t) =>
            (t.type === 'page' || (t.type === 'iframe' && sharedIsAllowedOrigin(t.url, ['plugin://swarm--']))) &&
            t.webSocketDebuggerUrl &&
            !String(t.url || '').startsWith('devtools://') &&
            sharedIsAllowedOrigin(t.url, activeConfig.allowedOrigins) &&
            !String(t.title || '').includes('Launchpad') &&
            skippedNonHostTargets.get(t.id)?.origin !== getTargetOriginKey(t.url)
        );

        for (const page of pages) {
          activeTargetIds.add(page.id);
          if (page.type === 'iframe') {
            pendingIframes.push({ page, endpoint });
          } else {
            pendingPages.push({ page, endpoint });
          }
        }
      }

      const syncTargetBatch = async (items) => {
        const attachPromises = [];
        for (const { page, endpoint } of items) {
          if (!attachedTargets.has(page.id)) {
            attachPromises.push(attachTarget(page, endpoint));
          } else {
            const entry = attachedTargets.get(page.id);
            entry.endpoint = endpoint;
            entry.parentId = page.parentId || entry.parentId || null;
            entry.updateTargetUrl?.(page.url);
            if (entry.hostConfirmed) {
              if (shouldHeartbeatCheck && entry.checkAndInject) await entry.checkAndInject();
              if (entry.syncMetricsForSession) await entry.syncMetricsForSession(bundleChanged);
            }
          }
        }
        if (attachPromises.length > 0) {
          await Promise.allSettled(attachPromises);
        }
      };

      await syncTargetBatch(pendingPages);
      await syncTargetBatch(pendingIframes);

      if (pendingPages.length === 0 && attachedTargets.size === 0) {
        cdpRelaunchCtrl.maybeAutoRelaunchColdStartWithoutCdp({
          activeConfig,
          safeMode,
          runOnce,
          rootDir: ROOT_DIR
        });
      }

      for (const [id, entry] of attachedTargets.entries()) {
        if (!activeTargetIds.has(id)) {
          try {
            entry.revokeDocument();
          } catch {}
          attachedTargets.delete(id);
          targetThemeModes.delete(id);
        }
      }
      if (seenRawTargetIds.size > 0) {
        for (const id of skippedNonHostTargets.keys()) {
          if (!seenRawTargetIds.has(id)) skippedNonHostTargets.delete(id);
        }
        for (const id of targetMetaMap.keys()) {
          if (!seenRawTargetIds.has(id)) targetMetaMap.delete(id);
        }
      } else if (attachedTargets.size === 0) {
        targetMetaMap.clear();
      }
    } finally {
      isSyncing = false;
      if (pendingResync) {
        pendingResync = false;
        void sync();
      }
    }
  }

  function closeAll() {
    void extensionEngines?.sync({ enabled: false });
    if (promptSuggester && typeof promptSuggester.stop === 'function') {
      promptSuggester.stop();
    }
    for (const [, entry] of attachedTargets.entries()) {
      try {
        entry.revokeDocument();
      } catch {}
    }
    attachedTargets.clear();
    targetThemeModes.clear();
  }

  return { sync, closeAll };
}
