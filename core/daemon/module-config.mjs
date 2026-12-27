/**
 * core/daemon/module-config.mjs — 可插拔功能模块与扩展开关管理引擎
 *
 * - 读取与原子更新 user/config.json 中的 enabled / modules / disabledExtensions
 * - 扫描 user/extensions/<id> 目录并汇总扩展元信息
 * - 与 BUILTIN_MODULES_CATALOG 保持单一数据源对齐，变更后触发 CDP 热更新
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  BUILTIN_MODULES_CATALOG,
  KNOWN_MODULE_KEYS,
  normalizeModulesConfig,
  stripUtf8Bom
} from '../shared.mjs';
import {
  buildCompanionCatalogSummary,
  normalizeCompanionId,
  normalizeCompanionOffset
} from './companion.mjs';

const CORE_ONLY_PRESET_SET = new Set([
  'theme',
  'deadlockHealer',
  'zoomShortcuts',
  'cdpAutoRelaunch',
  'customCss',
  'customJs'
]);

const KNOWN_MODULE_SET = new Set(KNOWN_MODULE_KEYS);

function readConfigObject(configPath) {
  try {
    if (!fs.existsSync(configPath)) return {};
    const parsed = JSON.parse(stripUtf8Bom(fs.readFileSync(configPath, 'utf8')));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeJsonAtomic(filePath, obj) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, `${JSON.stringify(obj, null, 2)}\n`, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    throw err;
  }
}

export function discoverUserExtensions(userDir, disabledExtensions = []) {
  const extensionsDir = path.join(userDir, 'extensions');
  const disabledSet = new Set(
    (Array.isArray(disabledExtensions) ? disabledExtensions : [])
      .map((x) => String(x || '').trim())
      .filter(Boolean)
  );
  if (!fs.existsSync(extensionsDir)) return [];

  let entries = [];
  try {
    entries = fs.readdirSync(extensionsDir, { withFileTypes: true });
  } catch {
    return [];
  }

  return entries
    .filter((ent) => ent.isDirectory() && !ent.name.startsWith('.'))
    .map((ent) => ent.name)
    .sort((a, b) => a.localeCompare(b))
    .map((id) => {
      const dir = path.join(extensionsDir, id);
      let meta = {};
      const manifestPath = path.join(dir, 'manifest.json');
      try {
        if (fs.existsSync(manifestPath)) {
          const parsed = JSON.parse(stripUtf8Bom(fs.readFileSync(manifestPath, 'utf8')));
          if (parsed && typeof parsed === 'object') meta = parsed;
        }
      } catch {}
      return {
        id,
        name: typeof meta.name === 'string' && meta.name.trim() ? meta.name.trim() : id,
        version: typeof meta.version === 'string' ? meta.version.trim() : '',
        enabled: !disabledSet.has(id),
        hasCss: fs.existsSync(path.join(dir, 'style.css')),
        hasJs: fs.existsSync(path.join(dir, 'runtime.js')),
        hasDaemon: fs.existsSync(path.join(dir, 'daemon.mjs'))
      };
    });
}

export function buildModuleSnapshot({ userDir, activeConfig = null, codexPetsDir = null } = {}) {
  const configPath = path.join(userDir, 'config.json');
  const diskCfg = readConfigObject(configPath);
  const enabled = activeConfig ? activeConfig.enabled !== false : diskCfg.enabled !== false;
  const modules = activeConfig?.modules
    ? normalizeModulesConfig({ ...diskCfg, modules: activeConfig.modules })
    : normalizeModulesConfig(diskCfg);
  const disabledExtensions = Array.isArray(diskCfg.disabledExtensions)
    ? diskCfg.disabledExtensions.map((x) => String(x || '').trim()).filter(Boolean)
    : Array.isArray(activeConfig?.disabledExtensions)
    ? activeConfig.disabledExtensions
    : [];
  const quotaSource = diskCfg.quotaSource === 'magpie' ? 'magpie' : 'official';
  const sidebarLayout = diskCfg.sidebarLayout === 'classic' ? 'classic' : activeConfig?.sidebarLayout === 'classic' ? 'classic' : 'rail';
  const companionId = normalizeCompanionId(diskCfg.companionId || activeConfig?.companionId);
  const companionOffsetRatio = normalizeCompanionOffset(
    diskCfg.companionOffsetRatio ?? activeConfig?.companionOffsetRatio
  );
  const companionRoaming =
    typeof diskCfg.companionRoaming === 'boolean'
      ? diskCfg.companionRoaming
      : typeof activeConfig?.companionRoaming === 'boolean'
        ? activeConfig.companionRoaming
        : true;
  const companions = buildCompanionCatalogSummary({ userDir, companionId, codexPetsDir });

  return {
    ok: true,
    enabled,
    preset: diskCfg.preset || activeConfig?.preset || 'linear-light',
    telemetryLayout: diskCfg.telemetryLayout === 'detailed' ? 'detailed' : activeConfig?.telemetryLayout || 'compact',
    telemetryCacheMode: diskCfg.telemetryCacheMode === 'step' ? 'step' : activeConfig?.telemetryCacheMode || 'session',
    promptSuggestionModel:
      typeof diskCfg.promptSuggestionModel === 'string' && diskCfg.promptSuggestionModel.trim()
        ? diskCfg.promptSuggestionModel.trim()
        : activeConfig?.promptSuggestionModel || 'gemini-3.8-flash-low',
    autoUpdate: Boolean(diskCfg.autoUpdate),
    anonymousStats: diskCfg.anonymousStats !== false,
    quotaSource,
    sidebarLayout,
    companionId: companions.activeId,
    companionOffsetRatio,
    companionRoaming,
    companions,
    modules,
    disabledExtensions,
    extensions: discoverUserExtensions(userDir, disabledExtensions),
    catalog: BUILTIN_MODULES_CATALOG
  };
}

export function applyModuleConfigAction({ userDir, req = {}, activeConfig = null, codexPetsDir = null } = {}) {
  const action = String(req?.action || 'getSnapshot').trim();
  const configPath = path.join(userDir, 'config.json');

  if (action === 'getSnapshot') {
    return { changed: false, snapshot: buildModuleSnapshot({ userDir, activeConfig, codexPetsDir }) };
  }

  const nextCfg = readConfigObject(configPath);
  const nextModules = normalizeModulesConfig(nextCfg);
  let nextDisabledExt = Array.isArray(nextCfg.disabledExtensions)
    ? nextCfg.disabledExtensions.map((x) => String(x || '').trim()).filter(Boolean)
    : [];
  let changed = false;

  if (action === 'toggleModule') {
    const key = String(req?.key || '').trim();
    if (!KNOWN_MODULE_SET.has(key)) {
      throw new Error(`未知功能模块: ${key || '(empty)'}`);
    }
    const nextVal = typeof req?.value === 'boolean' ? req.value : !nextModules[key];
    if (key === 'promptSuggestions') nextCfg.promptSuggestionsOptIn = nextVal;
    nextModules[key] = nextVal;
    nextCfg.modules = nextModules;
    changed = true;
  } else if (action === 'setModulesBulk') {
    const mode = String(req?.mode || '').trim();
    if (mode === 'all' || mode === 'reset') {
      if (mode === 'reset') nextCfg.promptSuggestionsOptIn = false;
      for (const k of KNOWN_MODULE_KEYS) nextModules[k] = k !== 'promptSuggestions' || nextCfg.promptSuggestionsOptIn === true;
      if (mode === 'reset') nextDisabledExt = [];
      nextCfg.enabled = true;
    } else if (mode === 'core') {
      for (const k of KNOWN_MODULE_KEYS) {
        nextModules[k] = CORE_ONLY_PRESET_SET.has(k);
      }
      nextCfg.enabled = true;
    } else if (req?.modules && typeof req.modules === 'object') {
      for (const [k, v] of Object.entries(req.modules)) {
        if (KNOWN_MODULE_SET.has(k) && typeof v === 'boolean') {
          nextModules[k] = v;
        }
      }
    } else {
      throw new Error('无效的批量模块配置参数');
    }
    nextCfg.modules = nextModules;
    if (nextDisabledExt.length > 0) {
      nextCfg.disabledExtensions = Array.from(new Set(nextDisabledExt)).sort();
    } else {
      delete nextCfg.disabledExtensions;
    }
    changed = true;
  } else if (action === 'setGlobalEnabled') {
    const nextVal = typeof req?.value === 'boolean' ? req.value : nextCfg.enabled === false;
    nextCfg.enabled = nextVal;
    changed = true;
  } else if (action === 'toggleExtension') {
    const extId = String(req?.extId || '').trim();
    if (!extId || extId.includes('/') || extId.includes('\\') || extId === '.' || extId === '..') {
      throw new Error('无效的扩展目录名称');
    }
    const set = new Set(nextDisabledExt);
    const shouldEnable = typeof req?.value === 'boolean' ? req.value : set.has(extId);
    if (shouldEnable) set.delete(extId);
    else set.add(extId);
    const sorted = Array.from(set).sort();
    if (sorted.length > 0) nextCfg.disabledExtensions = sorted;
    else delete nextCfg.disabledExtensions;
    changed = true;
  } else if (action === 'setPreference') {
    const key = String(req?.key || '').trim();
    const val = req?.value;
    if (key === 'telemetryLayout') {
      nextCfg.telemetryLayout = val === 'detailed' ? 'detailed' : 'compact';
    } else if (key === 'telemetryCacheMode') {
      nextCfg.telemetryCacheMode = val === 'step' ? 'step' : 'session';
    } else if (key === 'promptSuggestionModel') {
      const m = String(val || '').trim();
      if (!m || m.length > 100) throw new Error('无效的联想模型名称');
      nextCfg.promptSuggestionModel = m;
    } else if (key === 'quotaSource') {
      nextCfg.quotaSource = val === 'magpie' ? 'magpie' : 'official';
    } else if (key === 'sidebarLayout') {
      nextCfg.sidebarLayout = val === 'classic' ? 'classic' : 'rail';
    } else if (key === 'autoUpdate') {
      nextCfg.autoUpdate = Boolean(val);
    } else if (key === 'anonymousStats') {
      nextCfg.anonymousStats = Boolean(val);
    } else if (key === 'preset') {
      nextCfg.preset = val === 'linear-dark' ? 'linear-dark' : 'linear-light';
    } else if (key === 'companionId') {
      const cid = String(val || '').trim();
      if (!cid || cid.length > 120) throw new Error('无效的伴侣角色标识');
      nextCfg.companionId = cid;
    } else if (key === 'companionOffsetRatio') {
      nextCfg.companionOffsetRatio = normalizeCompanionOffset(val);
    } else if (key === 'companionRoaming') {
      nextCfg.companionRoaming = Boolean(val);
    } else {
      throw new Error(`不支持的偏好设置项: ${key || '(empty)'}`);
    }
    changed = true;
  } else {
    throw new Error(`不支持的模块配置操作: ${action}`);
  }

  if (changed) {
    writeJsonAtomic(configPath, nextCfg);
  }

  const effectiveActive = changed
    ? {
        enabled: nextCfg.enabled !== false,
        preset: nextCfg.preset || activeConfig?.preset || 'linear-light',
        sidebarLayout: nextCfg.sidebarLayout === 'classic' ? 'classic' : 'rail',
        companionId: nextCfg.companionId || activeConfig?.companionId,
        companionOffsetRatio: nextCfg.companionOffsetRatio ?? activeConfig?.companionOffsetRatio,
        companionRoaming:
          typeof nextCfg.companionRoaming === 'boolean' ? nextCfg.companionRoaming : activeConfig?.companionRoaming,
        modules: normalizeModulesConfig(nextCfg),
        disabledExtensions: Array.isArray(nextCfg.disabledExtensions) ? nextCfg.disabledExtensions : []
      }
    : activeConfig;

  return {
    changed,
    snapshot: buildModuleSnapshot({ userDir, activeConfig: effectiveActive, codexPetsDir })
  };
}
