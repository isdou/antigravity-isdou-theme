/**
 * Part 65: Linear Responsive Inline Effort Switcher & Live Quota/Context Meter
 *
 * - Supports every visible `.agy-composer-footer` (Main pane + Side Question pane)
 * - Adapts independent quota and session controls to the measured footer width.
 * - Displays both 5-hour rolling quota and weekly quota via `retrieveUserQuotaSummary` + `modelQuotaApi`.
 */
  function parseQuotaResetSeconds(resetTime) {
    if (!resetTime) return { resetSec: 0, nanos: 0 };
    if (typeof resetTime === 'string') {
      const ms = Date.parse(resetTime);
      if (Number.isFinite(ms) && ms > 0) {
        return { resetSec: Math.floor(ms / 1000), nanos: 0 };
      }
      return { resetSec: 0, nanos: 0 };
    }
    const seconds = Number(resetTime.seconds);
    const nanos = Number(resetTime.nanos ?? 0);
    return {
      resetSec: Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 0,
      nanos: Number.isInteger(nanos) && nanos >= 0 && nanos < 1e9 ? nanos : 0
    };
  }

  function normalizeQuotaPctLabel(fraction, pct) {
    if (!Number.isFinite(fraction)) return '—';
    if (fraction > 0 && pct === 0) return '<1%';
    if (fraction < 1 && pct === 100) return '>99%';
    return pct + '%';
  }

  function normalizeSummaryBucket(bucket) {
    if (!bucket || typeof bucket !== 'object') return null;
    const rawFrac =
      bucket.remaining && typeof bucket.remaining === 'object'
        ? bucket.remaining.case === 'remainingFraction'
          ? bucket.remaining.value
          : undefined
        : bucket.remainingFraction !== undefined
          ? bucket.remainingFraction
          : bucket.remaining;
    const fraction = Number.isFinite(rawFrac) && rawFrac >= 0 && rawFrac <= 1 ? rawFrac : null;
    if (fraction === null) return null;

    const winRaw = String(bucket.window || '').trim().toLowerCase();
    const idRaw = String(bucket.bucketId || '').trim().toLowerCase();
    let key = 'other';
    let label = String(bucket.displayName || '').trim() || '配额';
    if (winRaw === '5h' || /-5h$/.test(idRaw)) {
      key = '5h';
      label = '5 小时';
    } else if (winRaw === 'weekly' || /-weekly$/.test(idRaw)) {
      key = 'weekly';
      label = '本周总计';
    } else if (winRaw === 'daily' || /-daily$/.test(idRaw)) {
      key = 'daily';
      label = '今日';
    }

    const { resetSec, nanos } = parseQuotaResetSeconds(bucket.resetTime);
    const pct = Math.round(fraction * 100);
    return {
      bucketId: String(bucket.bucketId || ''),
      key,
      label,
      fraction,
      pct,
      resetSec,
      nanos,
      disabled: Boolean(bucket.disabled)
    };
  }

  function parseGroupModelNames(description) {
    const str = String(description || '').trim();
    if (!str) return [];
    const idx = str.indexOf(':');
    const listPart = idx >= 0 ? str.slice(idx + 1) : str;
    return listPart
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function translatePoolDisplayName(rawName) {
    const s = String(rawName || '').trim();
    if (!s) return '模型池';
    if (/^Gemini\b/i.test(s)) return 'Gemini 模型池';
    if (/Claude\s*(?:and|\/)\s*GPT/i.test(s)) return 'Claude / GPT 模型池';
    return s;
  }

  function parseQuotaSummaryGroups(summaryResp) {
    const rawGroups = Array.isArray(summaryResp?.response?.groups)
      ? summaryResp.response.groups
      : Array.isArray(summaryResp?.groups)
        ? summaryResp.groups
        : [];
    const pools = [];
    for (const g of rawGroups) {
      if (!g || typeof g !== 'object') continue;
      const buckets = Array.isArray(g.buckets) ? g.buckets.map(normalizeSummaryBucket).filter(Boolean) : [];
      if (buckets.length === 0) continue;
      const fiveHour = buckets.find((b) => b.key === '5h') || null;
      const weekly = buckets.find((b) => b.key === 'weekly') || null;
      const extraBuckets = buckets.filter((b) => b !== fiveHour && b !== weekly);
      const bottleneck = buckets.reduce((min, cur) => (!min || cur.fraction < min.fraction ? cur : min), null);
      const rawName = String(g.displayName || '').trim();
      pools.push({
        rawName,
        name: translatePoolDisplayName(rawName),
        models: parseGroupModelNames(g.description),
        fiveHour,
        weekly,
        extraBuckets,
        bottleneck,
        disabled: buckets.every((b) => b.disabled)
      });
    }
    return pools;
  }

  function normalizeQuotaProviderKey(raw) {
    const s = String(raw || '').trim().toLowerCase();
    if (!s) return '';
    if (s === 'antigravity' || s === 'agy' || s === 'google') return 'antigravity';
    if (s === 'codex' || s === 'openai' || s === 'chatgpt') return 'codex';
    if (s === 'claude' || s === 'anthropic' || s === 'openclaude') return 'claude';
    if (s === 'grok' || s === 'xai' || s === 'x-ai') return 'grok';
    if (s === 'copilot' || s === 'github-copilot' || s === 'gh-copilot' || s === 'github') return 'copilot';
    if (s === 'cursor') return 'cursor';
    if (s === 'workbuddy' || s === 'codebuddy') return 'workbuddy';
    if (s === 'trae' || s === 'trae-cn') return 'trae';
    if (s === 'kimi' || s === 'moonshot') return 'kimi';
    if (s === 'minimax') return 'minimax';
    if (s === 'deepseek' || s === 'dsh' || s === 'dsb') return 'deepseek';
    if (s === 'qwen' || s === 'qwen-code' || s === 'dashscope') return 'qwen';
    if (s === 'zcode' || s === 'glm' || s === 'zhipu') return 'zcode';
    if (s === 'qoder' || s === 'qoder-cn') return 'qoder';
    if (s === 'gemini') return 'gemini';
    return s;
  }

  function formatQuotaProviderTitle(providerKey, rawName) {
    const clean = String(rawName || '').trim();
    if (clean) return clean;
    const map = {
      antigravity: 'Antigravity',
      codex: 'ChatGPT',
      claude: 'Claude',
      grok: 'Grok',
      copilot: 'Copilot',
      cursor: 'Cursor',
      workbuddy: 'WorkBuddy',
      trae: 'Trae',
      kimi: 'Kimi',
      minimax: 'MiniMax',
      deepseek: 'DeepSeek',
      qwen: 'Qwen',
      zcode: 'ZCode',
      qoder: 'Qoder',
      gemini: 'Gemini'
    };
    return map[providerKey] || clean || 'Magpie';
  }

  function extractMagpieSlugsFromOption(opt, out = []) {
    if (!opt) return out;
    if (typeof opt === 'string') {
      const m = opt.match(/(?:^|[\s(])magpie\/([^/\s:()]+)?/i);
      if (m) out.push(String(m[1] || '').trim().toLowerCase());
      return out;
    }
    if (typeof opt !== 'object') return out;

    for (const nestedKey of ['options', 'items', 'models', 'variants', 'children']) {
      if (Array.isArray(opt[nestedKey])) {
        const groupIsMagpie = /^magpie$/i.test(String(opt.label || opt.name || opt.id || opt.provider || '').trim());
        for (const child of opt[nestedKey]) {
          if (groupIsMagpie && child && typeof child === 'object' && !child.provider) {
            extractMagpieSlugsFromOption({ ...child, provider: 'magpie' }, out);
          } else {
            extractMagpieSlugsFromOption(child, out);
          }
        }
      }
    }

    const candidates = [
      opt.modelId,
      opt.model,
      opt.id,
      opt.name,
      opt.slug,
      typeof opt.value === 'string' ? opt.value : '',
      opt.label,
      opt.modelOrAlias?.alias,
      opt.modelOrAlias?.choice?.modelId,
      opt.modelOrAlias?.choice?.model,
      opt.modelOrAlias?.choice?.name
    ];
    for (const raw of candidates) {
      if (typeof raw !== 'string' || !raw) continue;
      const m = raw.match(/(?:^|[\s(])magpie\/([^/\s:()]+)?/i);
      if (m) {
        out.push(String(m[1] || '').trim().toLowerCase());
        return out;
      }
    }
    const prov = String(
      opt.provider || opt.providerId || opt.providerName || opt.customProvider || opt.gateway || ''
    ).trim().toLowerCase();
    if (prov === 'magpie') {
      for (const raw of [opt.modelId, opt.model, opt.id, opt.name, opt.slug, typeof opt.value === 'string' ? opt.value : '']) {
        if (typeof raw !== 'string' || !raw.includes('/')) continue;
        const sub = raw.split('/')[0].trim().toLowerCase();
        if (sub && sub !== 'magpie') {
          out.push(sub);
          return out;
        }
      }
      out.push('');
    }
    return out;
  }

  function detectMagpieModelIntegration({ selectedModel = null, modelOptions = null, clientModelConfigs = null, extraLists = null } = {}) {
    const configuredSet = new Set();
    let connected = false;
    const GENERIC_SLUGS = new Set(['', 'auto', 'default', 'router', 'smart', 'all', 'magpie']);

    const selectedHits = extractMagpieSlugsFromOption(selectedModel, []);
    let activeProvider = '';
    if (selectedHits.length > 0) {
      connected = true;
      const firstSlug = selectedHits[0];
      if (!GENERIC_SLUGS.has(firstSlug)) {
        activeProvider = normalizeQuotaProviderKey(firstSlug);
        if (activeProvider) configuredSet.add(activeProvider);
      } else {
        activeProvider = 'magpie';
      }
    }

    const lists = [modelOptions, clientModelConfigs, ...(Array.isArray(extraLists) ? extraLists : [])];
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const hits = extractMagpieSlugsFromOption(item, []);
        if (!hits.length) continue;
        connected = true;
        for (const slug of hits) {
          if (!GENERIC_SLUGS.has(slug)) {
            const norm = normalizeQuotaProviderKey(slug);
            if (norm) configuredSet.add(norm);
          }
        }
      }
    }

    return {
      connected,
      configuredProviders: [...configuredSet],
      activeProvider
    };
  }

  function simplifyMagpieAccountError(rawError) {
    const s = String(rawError || '').trim();
    if (!s) return '';
    if (/expired|401|refresh token|sign in again|重新登录|无效/i.test(s)) return '登录已过期';
    if (/429|rate limit/i.test(s)) return '请求受限';
    return s.length > 42 ? s.slice(0, 40) + '…' : s;
  }

  function parseMagpieAccountEntry(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const rawProvider = String(entry.provider || entry.name || 'provider').trim();
    const providerKey = normalizeQuotaProviderKey(rawProvider) || 'magpie';
    const providerTitle = formatQuotaProviderTitle(providerKey, entry.name || rawProvider);
    const plan = String(entry.plan || '').trim();
    const user = String(entry.user || '').trim();
    const error = String(entry.error || '').trim();
    const last = Boolean(entry.last);
    const servedMs = Date.parse(String(entry.lastServedAt || ''));
    const lastServedMs = Number.isFinite(servedMs) ? servedMs : 0;

    const windows = Array.isArray(entry.windows) ? entry.windows : [];
    const buckets = windows.flatMap((window, index) => {
      const remaining = Number(window?.remaining);
      if (window?.remaining == null || !Number.isFinite(remaining) || remaining < 0 || remaining > 100) return [];
      const name = String(window.name || `额度 ${index + 1}`);
      if (/^on[- ]?demand$/i.test(name.trim())) return [];
      const lower = name.toLowerCase();
      const key = /5\s*hours?|5h|five.?hour/.test(lower) ? '5h' : /7\s*days?|weekly|week/.test(lower) ? 'weekly' : 'other';
      const resetMs = Date.parse(String(window.resetsAt || ''));
      const fraction = remaining / 100;
      const display = typeof window.display === 'string' ? window.display.trim() : '';
      return [{
        key,
        label: name,
        display,
        fraction,
        pct: Math.round(remaining),
        resetSec: Number.isFinite(resetMs) ? Math.floor(resetMs / 1000) : 0,
        nanos: 0,
        disabled: false
      }];
    });

    if (!buckets.length && !error) return null;
    const fiveHour = buckets.find((bucket) => bucket.key === '5h') || null;
    const weekly = buckets.find((bucket) => bucket.key === 'weekly') || null;
    const extraBuckets = buckets.filter((bucket) => bucket !== fiveHour && bucket !== weekly);
    const bottleneck = buckets.length
      ? buckets.reduce((min, current) => (!min || current.fraction < min.fraction ? current : min), null)
      : null;
    const title = [entry.name || providerTitle, plan, user].filter(Boolean).join(' · ');

    return {
      rawName: `Magpie:${rawProvider}`,
      name: title || 'Magpie 额度',
      provider: rawProvider,
      providerKey,
      providerTitle,
      plan,
      user,
      last,
      lastServedMs,
      error,
      models: [],
      fiveHour,
      weekly,
      extraBuckets,
      bottleneck,
      disabled: !buckets.length
    };
  }

  function parseMagpieQuotaResponse(response) {
    const entries = Array.isArray(response?.data) ? response.data : [];
    const pools = [];
    for (const entry of entries) {
      const parsed = parseMagpieAccountEntry(entry);
      if (parsed && parsed.bottleneck) {
        pools.push(parsed);
      }
    }
    return pools;
  }

  function compareMagpieAccountPriority(a, b) {
    const aHas = Boolean(a.bottleneck);
    const bHas = Boolean(b.bottleneck);
    if (aHas !== bHas) return aHas ? -1 : 1;
    if (a.last !== b.last) return a.last ? -1 : 1;
    const aAvail = aHas && a.bottleneck.fraction > 0;
    const bAvail = bHas && b.bottleneck.fraction > 0;
    if (aAvail !== bAvail) return aAvail ? -1 : 1;
    if (a.lastServedMs !== b.lastServedMs) return b.lastServedMs - a.lastServedMs;
    return (b.bottleneck?.fraction ?? -1) - (a.bottleneck?.fraction ?? -1);
  }

  function groupMagpieQuotaProviders(response, configuredProviders = []) {
    const entries = Array.isArray(response?.data) ? response.data : [];
    const byProvider = new Map();
    for (const raw of entries) {
      const acct = parseMagpieAccountEntry(raw);
      if (!acct) continue;
      let list = byProvider.get(acct.providerKey);
      if (!list) {
        list = [];
        byProvider.set(acct.providerKey, list);
      }
      list.push(acct);
    }

    const configList = Array.isArray(configuredProviders)
      ? configuredProviders.map(normalizeQuotaProviderKey).filter(Boolean)
      : [];
    const matchedConfigKeys = configList.filter((k) => byProvider.has(k));
    const orderedKeys = matchedConfigKeys.length > 0 ? matchedConfigKeys : [...byProvider.keys()];

    const groups = [];
    for (const key of orderedKeys) {
      const accounts = byProvider.get(key);
      if (!accounts || !accounts.length) continue;
      const sorted = [...accounts].sort(compareMagpieAccountPriority);
      const primaryAccount = sorted[0];
      const secondaryAccounts = sorted.slice(1);
      groups.push({
        providerKey: key,
        rawProvider: primaryAccount.provider,
        displayName: primaryAccount.providerTitle,
        plan: primaryAccount.plan,
        user: primaryAccount.user,
        primaryAccount,
        secondaryAccounts,
        accounts: sorted,
        fiveHour: primaryAccount.fiveHour,
        weekly: primaryAccount.weekly,
        extraBuckets: primaryAccount.extraBuckets,
        primary: primaryAccount.bottleneck,
        hasQuota: Boolean(primaryAccount.bottleneck),
        error: primaryAccount.bottleneck ? '' : primaryAccount.error
      });
    }
    return groups;
  }

  function selectVisibleQuotaChips(chips, availablePx) {
    const list = Array.isArray(chips) ? chips : [];
    if (list.length === 0) return { showUnitLabel: false, visible: [], hidden: [] };
    const budget = Number.isFinite(availablePx) && availablePx > 0 ? availablePx : 9999;
    const unitPx = 32;
    const chipPx = 46;
    const gapPx = 9;
    const morePx = 30;
    const rowPx = (count, withUnit, withMore) => {
      if (count <= 0) return 0;
      let total = count * chipPx + Math.max(0, count - 1) * gapPx;
      if (withUnit) total += unitPx + gapPx;
      if (withMore) total += morePx + gapPx;
      return total;
    };

    if (rowPx(list.length, true, false) <= budget) {
      return { showUnitLabel: true, visible: list, hidden: [] };
    }
    if (rowPx(list.length, false, false) <= budget) {
      return { showUnitLabel: false, visible: list, hidden: [] };
    }

    let maxVisible = 1;
    for (let k = list.length - 1; k >= 1; k--) {
      if (rowPx(k, false, true) <= budget) {
        maxVisible = k;
        break;
      }
    }

    const keepSet = new Set();
    const priorityOrder = [
      ...list.filter((c) => c.pinned),
      ...list.filter((c) => !c.pinned && c.active),
      ...list.filter((c) => !c.pinned && !c.active && c.urgent),
      ...list.filter((c) => !c.pinned && !c.active && !c.urgent)
    ];
    for (const item of priorityOrder) {
      if (keepSet.size >= maxVisible) break;
      keepSet.add(item);
    }

    return {
      showUnitLabel: false,
      visible: list.filter((c) => keepSet.has(c)),
      hidden: list.filter((c) => !keepSet.has(c))
    };
  }

  function normalizeModelIdentity(label) {
    return String(label || '')
      .replace(/^Orchestrator\s*\(([^)]+)\)/i, '$1')
      .replace(/^Orchestrator\s+/i, '')
      .replace(/\s*\([^)]+\)\s*$/i, '')
      .replace(/\s+(?:low|medium|high|xhigh|extra\s+high|very\s+high)$/i, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function findPoolForSelectedModel(pools, selectedOption) {
    if (!Array.isArray(pools) || pools.length === 0) return null;
    const rawLabel = typeof selectedOption === 'string' ? selectedOption : selectedOption?.label || '';
    const normSel = normalizeModelIdentity(rawLabel);
    if (normSel) {
      for (const pool of pools) {
        for (const m of pool.models || []) {
          const nm = normalizeModelIdentity(m);
          if (nm && (nm === normSel || nm.endsWith(' ' + normSel) || normSel.endsWith(' ' + nm))) {
            return pool;
          }
        }
      }
      const isMagpieList = pools.every((p) => String(p?.rawName || '').startsWith('Magpie:'));
      if (isMagpieList) {
        const agyPool = pools.find((p) => /^Magpie:(?:antigravity|agy)\b/i.test(p.rawName) || /antigravity/i.test(p.name));
        if (agyPool) return agyPool;
        if (/Claude|Opus|Sonnet|Haiku/i.test(rawLabel)) {
          const claudePool = pools.find((p) => /claude|anthropic/i.test(`${p.rawName} ${p.name}`));
          if (claudePool) return claudePool;
        } else if (/GPT|Codex|\bo[134]\b/i.test(rawLabel)) {
          const gptPool = pools.find((p) => /codex|openai|chatgpt/i.test(`${p.rawName} ${p.name}`));
          if (gptPool) return gptPool;
        } else {
          const geminiPool = pools.find((p) => /gemini|google/i.test(`${p.rawName} ${p.name}`));
          if (geminiPool) return geminiPool;
        }
        return pools[0];
      }
      const isClaudeOrGpt = /\b(?:Claude|GPT|Opus|Sonnet|Haiku)\b/i.test(rawLabel);
      const byProvider = pools.find((p) =>
        isClaudeOrGpt ? /Claude|GPT|3p/i.test(p.rawName) : /^Gemini\b/i.test(p.rawName)
      );
      if (byProvider) return byProvider;
    }
    return pools[0];
  }

  function resolveDualWindowQuota(pools, selectedOption, fallbackQuota = null) {
    const pool = findPoolForSelectedModel(pools, selectedOption);
    if (pool) {
      return {
        pool,
        fiveHour: pool.fiveHour || null,
        weekly: pool.weekly || null,
        primary: pool.bottleneck || pool.fiveHour || pool.weekly || fallbackQuota
      };
    }
    return {
      pool: null,
      fiveHour: null,
      weekly: null,
      primary: fallbackQuota
    };
  }

  function pickLatestReduxQuotaSummary(queries, preferredScope) {
    if (!queries || typeof queries !== 'object') return { pools: [], fulfilledAt: 0 };
    const isFulfilledWithGroups = (entry) =>
      Boolean(entry && entry.status === 'fulfilled' && Array.isArray(entry.data?.groups) && entry.data.groups.length > 0);

    const scopeStr = typeof preferredScope === 'string' && preferredScope.trim() ? preferredScope.trim() : '';
    const allEntries = Object.entries(queries)
      .filter(([, entry]) => isFulfilledWithGroups(entry))
      .sort(([, a], [, b]) => (Number(b.fulfilledTimeStamp) || 0) - (Number(a.fulfilledTimeStamp) || 0));

    const ordered = scopeStr
      ? [
          ...allEntries.filter(([key, entry]) => key === `scope:${scopeStr}` || entry?.originalArgs?.scope === scopeStr),
          ...allEntries.filter(([key, entry]) => key !== `scope:${scopeStr}` && entry?.originalArgs?.scope !== scopeStr)
        ]
      : allEntries;

    for (const [, entry] of ordered) {
      const parsed = parseQuotaSummaryGroups(entry.data);
      if (parsed.length > 0) {
        return {
          pools: parsed,
          fulfilledAt: Number(entry.fulfilledTimeStamp) || 0
        };
      }
    }
    return { pools: [], fulfilledAt: 0 };
  }

  async function invokeQuotaSummaryClient(handles, { forceRefresh = false, scope } = {}) {
    const force = Boolean(forceRefresh);
    const scopeArg = typeof scope === 'string' && scope.trim() ? scope.trim() : undefined;
    const ccs = handles?.cloudCodeService;
    if (ccs && typeof ccs.retrieveUserQuotaSummary === 'function') {
      try {
        if (scopeArg !== undefined) {
          try {
            const scopedResp = await ccs.retrieveUserQuotaSummary(force, scopeArg);
            if (parseQuotaSummaryGroups(scopedResp).length > 0) return scopedResp;
          } catch {}
        }
        return await ccs.retrieveUserQuotaSummary(force);
      } catch (err) {
        if (!handles?.client || typeof handles.client.retrieveUserQuotaSummary !== 'function') {
          throw err;
        }
      }
    }
    const client = handles?.client;
    if (client && typeof client.retrieveUserQuotaSummary === 'function') {
      if (force) {
        try {
          return await client.retrieveUserQuotaSummary({ forceRefresh: true });
        } catch {
          return await client.retrieveUserQuotaSummary({});
        }
      }
      return await client.retrieveUserQuotaSummary({});
    }
    return null;
  }

  function hasDueQuotaReset(pools = [], magpieGroups = [], nowSec = Math.floor(Date.now() / 1000)) {
    const inspectBuckets = (item) => {
      if (!item || typeof item !== 'object') return false;
      const buckets = [item.fiveHour, item.weekly, ...(Array.isArray(item.extraBuckets) ? item.extraBuckets : [])];
      return buckets.some(
        (b) =>
          b &&
          !b.disabled &&
          Number.isFinite(b.fraction) &&
          b.fraction < 1 &&
          Number.isFinite(b.resetSec) &&
          b.resetSec > 0 &&
          nowSec >= b.resetSec
      );
    };
    return (
      (Array.isArray(pools) && pools.some(inspectBuckets)) ||
      (Array.isArray(magpieGroups) && magpieGroups.some(inspectBuckets))
    );
  }

  if (!IS_SWARM_PLUGIN_FRAME && ENABLED && MODULES.composerBar !== false) {
    (function initComposerBar() {
      const EFFORT_ORDER = ['low', 'medium', 'high', 'xhigh'];
      const EFFORT_LABELS = {
        low: '低',
        medium: '中',
        high: '高',
        xhigh: '极高'
      };
      const EFFORT_RE =
        /(?::(low|medium|high|xhigh|extra\s*high|extra|max|ultra|very\s*high)\s*$|\s*(?:\((low|medium|high|xhigh|extra\s*high|extra|max|ultra|very\s*high)\)|\b(extra\s+high|very\s+high|low|medium|high|xhigh)\b)\s*$)/i;

      const PROVIDER_ICON_DATA_URLS = {
        antigravity: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAABYlBMVEVHcEw5iPw2i/IziPztaDo3ifeJwGA6iPhkhug3ifjtVEg6ivgujO00h/8wivRztHQ0iftrgdLrhy41ifA0iPs+mMJNrp7rWEgwifjgryrcVmJ4wXDiUlmPeMCGxWK3w0FhprPZVmJato0pktxVjflCqKqjbqeLxWKQeL/opSZBp6z1Uj3Xuy01ifwwiPg1h/87if8wh/wvivRCiv4vi+8zktxNjPsvjek1ltEwj+Q5nMTwV0BDpK9Rg+hZifJ5e8tMq6C7ZHk+h/k2h/nOW2lXsJBAn7mGdrx1vG9dgd1Jh/SebZ3lU07meDlitoKuZo1kfszdWlOgvlBWk69wgttBhe/Ia14/iOTaZ01Cj87gpSxzfbOHdqeVcaxMh9O7uz90loxwiKFah77GelWfrVdToKGSe4uud2+kcIXlky6Sm22+qENyp37Mh0iHq2pfpo6tmVeuh2LSszGJhonJlkKWi3VeO12PAAAALXRSTlMARBro/o/8f/1lxVMt8q79vAf6/cv6i23YVBo4QcePmg6TzuC5S3QaM6re4bufpM1dAAADxklEQVRYhZ2X+T9iURTAXz2VVIQYxowxY4wxM7wShWwVSrIvlchStopR+P/n3O0t3tqcH933/d5zzj339sFxBjE40dOz3dbxwegbI/z09AEE221tsf9STJyC4IEIYh2t83+aTVEAht+t8l+aRPC4TVJoNYfBi4tms3b6+voIhjw2fG1JcAFRq9WwoJxv2wdB7GMrBcgE5e18Pr8fy7ZSxPgBRKVSe35+fmyUy2VsiMU+WU8A85UKCBpIcAKCbDZrOYURkkDlqfpcbSDDyUl+HxmspjB84HQ6nyCq1epbo3F3d0INVlNwyniIO2RYW0OGbkv8kNOZTnd1ddXr9cvLt5e3WzDEicHanRjGfB3zl5cvL7e39/fxeBwMFmvA/E79LwQIrmSGtX0rwzSUTqd3dtYBv7k5PLyCOEOGXWywUEP3MObXAUcCMBSvzs62qMFKDV0if4ji+rpYLIJhaxcbzPlxzK+uLi5ubBz2AS8z7MbXzGepX+L7+gqFAjLsIcM5TsL8Un9T8oVSqbS3t7dSTFGDqYDxCwtzc8DnmCGVOscGs4MckvjC3OzsbC6XWyqVNsFAFLs/zFog7Y/w+RwyLG1Khs9mLZDx8/PRaDSHFZugoAZjvlvOR6Mzvb29x8fHS0s4CWRInf80FIwp+RlqOMaGoxWkMG5Cv5Kfnp5KJpMJ0QCKlHETfsl5wKeQIJkARYYYQGHEj0j8DOGxAAyZDBja25HAqAlj8v0RHgqFiAAZlrHhyGXUAjUPIYiG5XZQGDWhT1F/iPKCMCk3tOs/rXbF/qGQz+9wu12dvDAZDCbCCSRACpuuwE3nj/C8h/3dFhCCwWA4HIlEkMGhK+iU56/4zI0F4Qwx6AogAbw/4t3KJRsxkBzsOrxXxqvOSm5wa9EQDjpAwHeqV11YgAyR7zqCUfEAfFrLAZZCJKJ9kHapgZoHZReLiHi01jmX2AC/doYu0aBdwyi7QSG9LvvENmiterUnQB50GsLaNTjEG6A/6zwzaBXJTlA9AlLYBGYYUa15WAJJfZ7jBphBvcsAK0BvzHB4BWRACtUKK4A34jnOzwzv9/GzBPQvOw67QA3vNvIyPmDMw2ERQTCsPMkA8NPoDdObISl8NAdFCh46gkZHyMImCEQh/7aX8gPmPLxbzCBl20l+RKwUwIpACrFfbsZr31JVeAVqoJfGy34E9F/bd+GhBgEPg53xGs+YXriYAU0NT/PXeUW0w8EM3Zyr9f3lOTg4fqq1+lm4icDHEd7kBmiFF58mz9n40IDL2r8yqiQCvN/+D+aPcPZ+RgT3AAAAAElFTkSuQmCC',
        grok: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAQAAAAAYLlVAAACKUlEQVR42u2YL9OCQBDGDcyQKDskvgCdSqPbmDEZiSQjlWw0GYxEq9FocuYtVLPVD8C7vsq9d7d7gP+w3Gw8jue33LO7N0xg8t2YWAALYAEsgAWwAF+RDWAG/jcAXIihgCM0GOm4AB5MYfMn3EY+FoCPn3unSO9hjkAjeOCa9VaRvuABhOOYMIaVIt0gSgLOGFXgQwa1Jr7U8zYBOPjZXCUeE49grUk3iOMN7wMOsqrbj2299sYUfrS9J7TfE40oJjlMe82WkT0/vbs6POBr3r2eoWsUXxDxeqh4lwlz8tJwkPgFa9x5zyyI4Ky9fK64JSfiDQK57xxGruLpUnLzjBHfDLbrQ30gvTfPUDJpzVgu+tw4DqVPH0DF5J4p0+6D9wHu1HcI1a4nWPldFfMSQETajGpL+dvU5sb7LEDJiO+l3L0OtJcBIqxtKp+D3sTp9PPeAbBgxC+S5wsJJSVPxq8BBNpN5haVyCyEwz1XX+w4aE8XzwMkjPi117Xrc0OuZYdXHgAoWPlEGlhnY67JI/OUb8FbVj7oqY2jeMIjh7cyjSju5E9s0XlshejPpsa2dea7A31lww4aR1RFjZm2sWdgV6ITUrysD4A33lLUesWuN+QqForDXBlriAFI2deVYr3C7A+GuBhznZEuEvMAc1a+GNhSHXIf/u+EAZkjJQWIcMNaiw13Zp13h42yW76iLJS1ChEc+4PCAlgAC2ABLIAFsAAWwALc4hdFqVENX6SxMgAAAABJRU5ErkJggg==',
        cursor: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAAAS1BMVEVHcExCQTsUEgvt7OxCQTtBQDpBQDpAPzlBQDpBQDoQDgUBAADx8PD39vbZ2NcmJR++vb03NjDp6OjQz82pp6aOjYtiYF56eXdHcEzH0xfqAAAAGXRSTlMAf///4SyH/r1G//////////////////8AvnwSGwAAAkBJREFUWIWll9GigiAMhkvoQAxE0er93/QMrETdRGO3uS+2MfbvcsnsftVaSrVjUmp9vV9Iu2vVe980jdkx/Nn7Xukt4yZ7P31QNPzM9/K29P9T/pDzF+LVX+6v++aUfzxGr3P/k+4JMRP+fvGPhHcUN8X7G4AduJoyKdn8GfDj2ABL9zLVnw0AYLRoD+AQpo/3QXvO/RWsQHPhySF8zCOdAQNqcOJtbujpVBjFRQBN56yYzY3kIWIMVyKFAA+bu6NZQabCX4kUADyDE2uztn1u48Ak6L3gl2dwnd8g9EWu/350lvJPjG0q5BKAwQvWPSHCa4mQeRUNPFvy9Lm5VmVxYB1ngPEdf/o8jm5+eBYA6Fx7xAJmggYMtoMDplzHAvY6Zz6o5QF4XfjO+STa7QFimge194hAKwoA6rpk/i9XBMR7z6XCQPy5CIjXheic+M1ojwHidSEeEdO7gydgUoElPA6IDbzqHCyhOAOYOicHtOIkANs3A8DDnQaIDJBKWANIJawATCWsAGQX9SfAu4QVgCCqAJ8S/gowTd4nPwCmJvgdgA+pOADoeMCwmvUkIA4WGhDfscyfGyzkaIsAk5VwNdoaVRquEfBtAnK4FsY7Aoz/3mFqvBcEBgK+yaUFRkHiBPg0AflQo8QpiCwEpHeMFlkGRVZB5oVUQm5YJam6LzRDfMd2hSYrdU2SumG0JalbENuuKLar5T4uHNwXhYXDvBeO6pWnfulKhLNrX5P71y+e9atv/fI9MYrrv9qs///mKknzam32nQAAAABJRU5ErkJggg==',
        trae: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAAAXVBMVEUAAAAAAAEy8Iwt2H40+JAz844XbkArzngFFw00+5Iae0gXcEEowXEnuWwz95EZeEYbg00WaT4TXjcgmFkv4YMio18IKBcx6ogKLxsdjVICCAUls2khnVwEFAsqyXU9E9qaAAAA+klEQVRYhe2VjQ6CIBCAL1TsCintv7T3f8zwdDYXKmfLmvG5CRvcNw7whIUb0MlEgu74/1nBDFL4/gp8Cr8gcN3EnnlOAljug0GSXgFGQ+i4XyCGiKYQ6PAVTbgJdCrlmp7yVbfEQTsJsPPENs6Cjpu0Ygqeg/VcpgCO28aUjxBAccLKABBjwhaY+EiQwcRrESZMAZxNvOlfgOKFCBVTcA3KMEzNlFtY9nJuCmAMmFEKxoA7/iZCQPFkoHj2MULWHKMccw/evkgtegRQjVJLFYn5MbUo7kqpeyrtpNbP2QJaCkpVVWwFxYJmlbSPCFhl3QLvx+LxeDzz4QGP6BL0jA91VAAAAABJRU5ErkJggg==',
        kimi: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABwAAAAcCAYAAAByDd+UAAAGR0lEQVRIiX2WbVBUVRjH/+fcVVgUI0DMERDxFcSdBUNlbdm1Nt+Yhkj64liNlX3QUZtKs281ORXT1NhgTVOaH6wPOmroYDqhxoLC6IYiahA2LgvjSEoprCwLu+c5fbi7Z+8u5pnZuffu3n1+5/+8HoaEVbzEUUacV0tJL5KgGUQiiYggSUBKghAC+rP+HZEEkf4dkQAJEYakLkHUCi6/+re//4bRPoveWJ3OND7Ga0nKDUQSkkTMuBSQRBCC1DMJHaZDo78LSBnbgP4b7WMUfn9oaOhfBSxbtSo9+DB8VApyktSNktAVkYjsnAQkSVAEJpUyHUbqI3SQIJCkyMaoMWmCVvXgwYMHHABG/OGaRJjRgH7VAVIIkIjBKAGm/58gSCg7ksgZCARrAYA9bVtZFKbQtUSYlBTv1ogxc3IysqZOBecMvh4fAiOBOLAUwqA0fiOQZDONUWgbEtyouzIcMyIJs/Pz8cHOd7DC6QBnKvTouHYd+/b/gGN1dXjo96v31VUavCDC65hlieMakSgyGtdV6klR+cIavPf2Vty9O4CLHg96enwIBkeweuXzcJTbYTabAQC9X34tKYGBw/+qLLYmL2SCABusaJSe4iEMD0Ktun1V/DBjncTKwcDA//g4qVLOHnqNMzJSZg/bx6WLl2CwoICfPjhR/hyzx5DHigYOOejrLDEJsfDCCtdK/Bt7Z5xsEet+vqTeGPTWxgdDcLpcKCtrQ39/f0qRADAGIOmaWALrMuk7vNYbZnNSdi08VU89D+EZtJQWFCARQsLkZ8/axwsFA6j8sUquBvduiIpYqUkCIwBnHNwxsA1DWy+pVSSod6kJFRXVeLzT3cro57fL+PXhgb09fUhNTUVFWvXYLmtDBMmTFDv3L59G03N53Hs2FE0uZtw995dMN2NujrOwTgHm1e0WIqEFD5ZdwRFCwsf6b47d+7g8pUraGu7glveW8jJzsbzrudgs9lgMpnUe4cPH8b69esVkHOu388utMbF0GQy4cypE5iVl/fYuHV334S1ZLHKxrS0J2Ars+Gll6pgt9uRm5uLjIwMBAIBpY5zDjZrgUWqFBaEaVlTsePd7Wi/2oHBwUE4y+2wlZUhO3tGHLCzswtff/MN3G43urq64hKEc465c+fC6/WCM6ZgnHOwvHkLpapBEsibORPnG88AAIgIzRcuoL7+F4yNjiIjMwPPOh2wWCyYMmWKQW033E1NOHrkCDo6OjBw756eIAZXKmDunAJJQp8Agggp5mT81XkdzNBNoisYDOJCSws++6wGgeFhrFq9Cq7n9PgZ140bN3Du3Dns2rUrHsgYWPas+VLK2IwTQuBU/XEsLin+3/itrahAQ8MZVdxPPTUNLpcL5eXlKC0thdVqRXt7O+x2e0xZRC2bkTdHimgriijNzcnB0iWlWOF0YIXTgczMzDjg6dOn8XNdHRp/+w03b94cpyJ35kwkJyXB29MTK4uIi9n0nHypBmZkok+eNAmt5934s7sb7VevYmhwCH7/EOzP2FFebkd6enpc/DweD5qamtDc3AyfzxcfM0MNcs7Bps3Ik9GCJyFAkiAF4eXqdfj+u2+VYb/fj7Nnz6Ku7jh8vh5UVFTA5XLBarXGqW9vb8fmzZvR2dmpd5cITIvA2dTpOUEpKUmpjAxPSYRt27bik90fxxkcGBhAVlaWUpCRkYHi4mJUVlZi+fLlOHToEPbu3atamSoLHR7WUianbhRCPCmjSWPoOq0trejxemGxWJCWlgYAMJvNGBwcBADcv38fw8PD6OvtRUNDAw4cOACPx6OURdUZnv9gaZnTv4AU7xinunEYCyEwKSUF1dXrsGXLFpSUlMSVSW1tLWpqahAKhcYlT6I7Oef7WGp6VhmT1JJ4JEg8HkQb8aSUFOTPng0hBP7u70dgZCQOoEog4k515Rwk5SIGAKlpTx4kQRvI0OIkCUSniBoxxt0bDDFD6ifELPbRtP1er/dNDgAa5FYi4ZYRZZKEOnVxzsalubFtRY1rhg2o2ReLY2MoFNqps/RYBMOhsROapmUKohL9hCXje2Fk58aaSlTLYmpU/XHGfgJjr/X29t4HDCfv6Jo4cWLR2NjYdsbYMs75As65KRH6ONdyzkc5Y7c5Y3Xg/IjP52s12v8PwMehS9woF5AAAAAASUVORK5CYII=',
        deepseek: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAAAJFBMVEVHcExNa/5Na/5Nav1Na/5Na/5Na/5Na/5Na/5Na/5Na/5Na/5wJ/S4AAAAC3RSTlMAx94TQvSsdluSJwUKMW4AAAIOSURBVFiF7VZJgsQgCHTB/f//najRAGI6mTlOc0pUyqIAVamvfe2l2T/6xJLfOUMypRQz/01Jn51yhghw7ATelWoO5tTxcx9ETqY7HSvHB2IdKx2GAOgfTBFMXwtCG/BUFT8+rZbcsQIqnUOAIQcAyO6HRcagR2Vj8k2kdIW3s6n83MRPMqWED/u3KM6o7RhwKNxMZjY2MinIZHYTzGBHNBJxbqxL6flwT/ID/8GBlUpX5wmBiUCiPdUVC3CLcCXQ9QzWFnloEVWM8bPAQv9PXn+kkqaOuK39ZHfUp3e3CC5atwDUfXFPLkXhQljGMIAruL/U2tYVHRizyADw/5JYH456zxQBGECgAMoSEqaup8lSDMArbqhog2rzuOMNBzALAC4Y3RkiJcnh3NgK530qzAEFQUTXRRCBRcG63q07CTGQJtEZK0sl6+JIdxY5qHChg7BszYPaHrWcrt5SWE+gZqzsxoUjASiptxa9rIzbTDrvYVnVMy5fvGnxF274k4JeZ9R64IkJP7vvkiEWPYjyE09+IBjGruZP5+v7TgCyzYiiBxUIv73SeBt9MuzanW+Jqxpkmeg2AVEYt+qF4NL2nTYRTMjWJoqHo9AbGXY3XF8fcUlKvV+Nn7yTtk4paDS5VXL3zmpEbA7H3eWM9lv/ynR3u+1YP4Twrx7ZwO5HE96/0SHq0xL85oX/tX9oPzfJQBauYBFiAAAAAElFTkSuQmCC',
        qwen: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAMAAACdt4HsAAAAflBMVEVHcExmV/VqKe5+d/lxXvVmUfRsV/V7cfhnRPJkRfNjUvWWlPuNh/qCfPn///9lTfRkUvVpNO9mO/FpLO5lWPZmR/NmQfJvX/ZzaPeEevj6+v+Ph/mnnvnNyfyhlPjd2v1fIO/u7f5bRvTn5P1YMfL19P+GavRdC+3Ev/u9svmSOzyqAAAADnRSTlMAvOtYEpQ4/lvE51XMmHjob3kAAAQQSURBVFiFnZfrgpowEIV164W1LQkBgtxDAIH3f8HmOgkWtPb4Zxd3vp3MmZno4bCp4/1+f1yv1zz/ddr+i9cKknsmEFeJ+PU/gCQfUWYQ+eXz+DPvwyoBwsfxJ9SEYShSkASB+PEp4EgLAZglQSM+jL/QJZTKksQQfn8GuCEVH7ZcESTiB+in1itvg6HWgLBEQFDFFCqFmqapqhcE+jDx4ZLiZAdR7XfHeehN/EgQfiJcDUEg9rrjREubQEmRIOwkUTY7gO+hK3R8P6RogwCIn5vxF1KNhSZkNHWErXNsAm5p248KUA8CIAnrQnjn8Lvj+G1EmrrtFIEQQqlhmCxsXxlG6aw84lw8ewjhZtYpLNlD62rPrVTqCiofckjhkvDWlp4uNoV36t2Q3RKc2MdzPtf9PwFymLFAnI4v9jla5n9KYb5DK8nyYG5D2kyk0BVvCdkRelcDGvvOo5rb94eoMuvBScUneOjMWx2Z39exw2ewUDmMMbraN5tSVOFNBmV28CsgAZjYNRCSR66m3qkysj81LgFdAglA2AJmFsVakRAhqim5UGlBVZ6c1ilIAHVWRlo6VDW0bOmkBs0YTFBtoACIgJWTjvcJKCVzC+or7DbKTcULgLMyj9cpSALPx85pzG5uB9gMUrBynKL4+RBi03gKax64YTQAxGGfVmxVQUEgVRgW3ivMEwCcLCCFjR6K+Hh1CPpXL3HfSgOgCKycTAoRoZIwzNBnkCV2VmIDSAewMvXagFKS2efLYHdHwT0rLYAOzsrYqyODjcPRHVi+lQaQEjeVXh2jHA7AEYdC+VZaAGVwMU3uEGy0lRvknraA1rfSAghY2UAKcWWfXeWS5vBrjp2VFkAZZMhMClEE/1LdVmiAhHwrLYCA48ZKwsBCpIYKo7ye51q3vG6CDEj8bCWceRnMZYW4FnJDeXYAwtZWTmC8uu3MdScuK3ldwWbEHiBeWRk7CwkAFEEw3Gb0AWTSVhZFL1KYoGLMLAYAJGDCBa8AsbayGLuSMfDsYW5bLwVog9saEE21jm9rxmx8zbztpgHQiIGdxpQMAxOamAL09fxwlqz2oyLAKMA4k6XXakedwELAQvYE8CwUG8UAYLPLCnYiAQQWMthN+qPI8dvFyy5QABh1U4G5coMRW8DtsCW9VPNVvEggBgsn2G7bHxADCYClrCvYzqXrqNgu2O/NeGmkN6XGwiUGCyfYTXsfki8CED4l4Cx0G/q8Ey+amVddD2rF/69SsHCC3bQbL77ncNFFUozpXmJ2KosJNkuwDzicgmdN5nN3yexV//UifkNnPZVyJM1F9ek3QKauE7UUVAp7Fu4qkFNZT7HV59+CvyJpYRzrIuxbuKvLtCwugc/jxReY2OmVhfv6Au1U8A/YaNG9yXx8jwAAAABJRU5ErkJggg==',
        zcode: 'data:image/png;base64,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',
        workbuddy: 'data:image/png;base64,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'
      };

      let iconGradSeq = 0;
      function renderProviderIcon(providerRaw, size = 12) {
        const p = normalizeQuotaProviderKey(providerRaw);
        if (p === 'codex') {
          return (
            `<svg class="isdou-provider-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true">` +
            `<path d="M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z"/>` +
            `</svg>`
          );
        }
        if (p === 'claude') {
          return (
            `<svg class="isdou-provider-icon" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">` +
            `<path fill="#D97757" d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z"/>` +
            `</svg>`
          );
        }
        if (p === 'copilot') {
          return (
            `<svg class="isdou-provider-icon" width="${size}" height="${size}" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">` +
            `<path d="M7.998 15.035c-4.562 0-7.873-2.914-7.998-3.749V9.338c.085-.628.677-1.686 1.588-2.065.013-.07.024-.143.036-.218.029-.183.06-.384.126-.612-.201-.508-.254-1.084-.254-1.656 0-.87.128-1.769.693-2.484.579-.733 1.494-1.124 2.724-1.261 1.206-.134 2.262.034 2.944.765.05.053.096.108.139.165.044-.057.094-.112.143-.165.682-.731 1.738-.899 2.944-.765 1.23.137 2.145.528 2.724 1.261.566.715.693 1.614.693 2.484 0 .572-.053 1.148-.254 1.656.066.228.098.429.126.612.012.076.024.148.037.218.924.385 1.522 1.471 1.591 2.095v1.872c0 .766-3.351 3.795-8.002 3.795Zm0-1.485c2.28 0 4.584-1.11 5.002-1.433V7.862l-.023-.116c-.49.21-1.075.291-1.727.291-1.146 0-2.059-.327-2.71-.991A3.222 3.222 0 0 1 8 6.303a3.24 3.24 0 0 1-.544.743c-.65.664-1.563.991-2.71.991-.652 0-1.236-.081-1.727-.291l-.023.116v4.255c.419.323 2.722 1.433 5.002 1.433ZM6.762 2.83c-.193-.206-.637-.413-1.682-.297-1.019.113-1.479.404-1.713.7-.247.312-.369.789-.369 1.554 0 .793.129 1.171.308 1.371.162.181.519.379 1.442.379.853 0 1.339-.235 1.638-.54.315-.322.527-.827.617-1.553.117-.935-.037-1.395-.241-1.614Zm4.155-.297c-1.044-.116-1.488.091-1.681.297-.204.219-.359.679-.242 1.614.091.726.303 1.231.618 1.553.299.305.784.54 1.638.54.922 0 1.28-.198 1.442-.379.179-.2.308-.578.308-1.371 0-.765-.123-1.242-.37-1.554-.233-.296-.693-.587-1.713-.7Z"/>` +
            `<path d="M6.25 9.037a.75.75 0 0 1 .75.75v1.501a.75.75 0 0 1-1.5 0V9.787a.75.75 0 0 1 .75-.75Zm4.25.75v1.501a.75.75 0 0 1-1.5 0V9.787a.75.75 0 0 1 1.5 0Z"/>` +
            `</svg>`
          );
        }
        if (p === 'minimax') {
          const gid = `iu-mm-${++iconGradSeq}`;
          return (
            `<svg class="isdou-provider-icon" width="${size}" height="${size}" viewBox="0 0 36.9143 32" fill="none" aria-hidden="true">` +
            `<defs><linearGradient id="${gid}" x1="0" y1="15.5" x2="36.9143" y2="15.5" gradientUnits="userSpaceOnUse"><stop stop-color="#E21680"/><stop offset="1" stop-color="#FF633A"/></linearGradient></defs>` +
            `<path fill="url(#${gid})" d="M17.5802 3.08155C17.5802 2.35036 16.987 1.75702 16.2589 1.75702C15.5309 1.75702 14.9377 2.35171 14.9377 3.08155V25.0348C14.9377 26.7337 13.5586 28.1164 11.8639 28.1164C10.1693 28.1164 8.79008 26.7337 8.79008 25.0348V10.9503C8.79008 10.2191 8.19688 9.62575 7.46886 9.62575C6.74085 9.62575 6.14765 10.2204 6.14765 10.9503V16.9201C6.14765 18.619 4.76846 20.0016 3.07381 20.0016C1.37915 20.0016 0 18.619 0 16.9201V14.7563C0 14.2711 0.392318 13.8778 0.876312 13.8778C1.36031 13.8778 1.75262 14.2711 1.75262 14.7563V16.9201C1.75262 17.6513 2.34579 18.2446 3.07381 18.2446C3.80182 18.2446 4.39502 17.6499 4.39502 16.9201V10.9503C4.39502 9.25138 5.77421 7.86874 7.46886 7.86874C9.16352 7.86874 10.5427 9.25138 10.5427 10.9503V25.0348C10.5427 25.766 11.1359 26.3593 11.8639 26.3593C12.5919 26.3593 13.1851 25.7646 13.1851 25.0348V16.4227V3.08155C13.1851 1.38265 14.5643 0 16.2589 0C17.9536 0 19.3328 1.38265 19.3328 3.08155V21.2599C19.3328 21.7451 18.9405 22.1384 18.4565 22.1384C17.9725 22.1384 17.5802 21.7451 17.5802 21.2599V3.08155ZM33.8405 7.86874C32.1458 7.86874 30.7666 9.25138 30.7666 10.9503V22.7155C30.7666 23.4467 30.1734 24.0401 29.4454 24.0401C28.7174 24.0401 28.1242 23.4454 28.1242 22.7155V3.08155C28.1242 1.38265 26.745 0 25.0504 0C23.3557 0 21.9766 1.38265 21.9766 3.08155V28.0042C21.9766 28.7354 21.3834 29.3287 20.6553 29.3287C19.9273 29.3287 19.3341 28.734 19.3341 28.0042V24.9186C19.3341 24.4334 18.9418 24.0401 18.4578 24.0401C17.9738 24.0401 17.5815 24.4334 17.5815 24.9186V28.0042C17.5815 29.7031 18.9607 31.0857 20.6553 31.0857C22.35 31.0857 23.7292 29.7031 23.7292 28.0042V3.08155C23.7292 2.35036 24.3224 1.75702 25.0504 1.75702C25.7784 1.75702 26.3716 2.35171 26.3716 3.08155V22.7155C26.3716 24.4144 27.7508 25.7971 29.4454 25.7971C31.1401 25.7971 32.5193 24.4144 32.5193 22.7155V10.9503C32.5193 10.2191 33.1125 9.62575 33.8405 9.62575C34.5685 9.62575 35.1617 10.2204 35.1617 10.9503V21.2599C35.1617 21.7451 35.554 22.1384 36.038 22.1384C36.522 22.1384 36.9143 21.7451 36.9143 21.2599V10.9503C36.9143 9.25138 35.5351 7.86874 33.8405 7.86874Z"/>` +
            `</svg>`
          );
        }
        const dataUrl = PROVIDER_ICON_DATA_URLS[p];
        if (dataUrl) {
          const invertAttr = p === 'grok' ? ' data-invert-dark="true"' : '';
          const shapeAttr = p === 'workbuddy' ? ' data-round="true"' : p === 'trae' ? ' data-rounded="true"' : '';
          return `<img class="isdou-provider-icon" src="${dataUrl}" width="${size}" height="${size}" alt="" aria-hidden="true" decoding="async"${invertAttr}${shapeAttr} />`;
        }
        const letter = escapeHtml(String(providerRaw || '?').trim().charAt(0).toUpperCase() || '?');
        return (
          `<svg class="isdou-provider-icon" width="${size}" height="${size}" viewBox="0 0 14 14" aria-hidden="true">` +
          `<rect width="14" height="14" rx="3.2" fill="currentColor" fill-opacity="0.16"/>` +
          `<text x="7" y="10.3" text-anchor="middle" font-size="8.5" font-weight="700" fill="currentColor">${letter}</text>` +
          `</svg>`
        );
      }

      const REFRESH_ICON_SVG =
        `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.2 5.2A5.6 5.6 0 1 0 13.6 8M13.2 2.8v2.8h-2.8"/></svg>`;

      let disposed = false;
      let syncTimer = null;
      let hoverTimer = null;
      let pinnedOpen = false;
      let popoverEl = null;
      let anchor = null;
      let view = 'quota';
      let frame = 0;
      let lastSnapshot = '';
      let cachedCloudCodeService = null;
      let cachedQuotaClient = null;
      let cachedReduxStore = null;
      let cachedAuthService = null;
      let manualRefreshing = false;
      let lastKnownMagpieConnected = false;
      let lastFocusRefreshAt = 0;
      let lastResetProbeAt = 0;
      let lastStepRefreshAt = 0;
      const postTurnTimers = new Set();
      const footerTurnStates = new WeakMap();
      const quotaSummaryState = {
        pools: [],
        fetchedAt: 0,
        appliedAt: 0,
        promise: null,
        accountKey: '',
        userQuotaSig: ''
      };
      const magpieQuotaState = { pools: [], groups: [], rawResponse: null, fetchedAt: 0, promise: null, refreshing: false, error: '' };
      const magpiePendingRequests = new Map();
      window.__ag_on_magpie_quota_response = (reqId, payload) => {
        const resolve = magpiePendingRequests.get(String(reqId));
        if (!resolve) return;
        magpiePendingRequests.delete(String(reqId));
        resolve(payload);
      };
      const observedFooters = new Set();
      let footerRo = null;

      function escapeHtml(str) {
        return String(str ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      function formatCompactModelDisplay(name) {
        return String(name || '')
          .replace(/\s+/g, ' ')
          .replace(/\bGemini\s+(?=\S)/gi, '')
          .trim();
      }

      function formatShortTier(tier) {
        const s = String(tier || '').trim();
        if (!s) return '';
        if (/google\s+ai\s+ultra/i.test(s)) return 'Ultra';
        if (/google\s+ai\s+pro/i.test(s)) return 'Pro';
        if (/google\s+ai\s+plus/i.test(s)) return 'Plus';
        return s.replace(/^Google\s+AI\s+/i, '').trim();
      }

      function normalizeEffortKey(raw) {
        const s = String(raw || '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (
          s === 'extra high' ||
          s === 'extra-high' ||
          s === 'very high' ||
          s === 'extra' ||
          s === 'max' ||
          s === 'ultra' ||
          s === 'xhigh'
        ) {
          return 'xhigh';
        }
        if (s === 'high' || s === 'medium' || s === 'low') return s;
        return '';
      }

      function splitModelFamilyAndEffort(label) {
        const str = String(label || '').replace(/\s+/g, ' ').trim();
        const m = str.match(EFFORT_RE);
        if (!m) return { family: str, effort: '' };
        const effort = normalizeEffortKey(m[1] || m[2] || m[3]);
        const family = str.slice(0, m.index).replace(/:$/, '').trim() || str;
        return { family, effort };
      }

      function readModelFiberController(btn) {
        if (!btn) return null;
        try {
          const fk = Object.keys(btn).find(
            (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
          );
          let cur = fk ? btn[fk] : null;
          for (let i = 0; i < 30 && cur; i++, cur = cur.return) {
            const p = cur.memoizedProps;
            if (
              p &&
              p.selectedModel &&
              Array.isArray(p.modelOptions) &&
              typeof p.setSelectedModel === 'function'
            ) {
              return p;
            }
          }
        } catch {}
        return null;
      }

      function formatCompactTokens(n) {
        const num = Number(n) || 0;
        if (num >= 1000000) return (num / 1000000).toFixed(2).replace(/\.?0+$/, '') + 'M';
        if (num >= 1000) return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
        return String(num);
      }

      function readQuotaFraction(option) {
        const info = option?.quotaInfo;
        const fraction = [info?.remainingFraction, info?.remaining].find(
          (n) => Number.isFinite(n) && n >= 0 && n <= 1
        );
        if (fraction === undefined) return null;
        const seconds = Number(info.resetTime?.seconds);
        const nanos = Number(info.resetTime?.nanos ?? 0);
        return {
          fraction,
          pct: Math.round(fraction * 100),
          resetSec: Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 0,
          nanos: Number.isInteger(nanos) && nanos >= 0 && nanos < 1e9 ? nanos : 0
        };
      }

      function quotaLabel(q) {
        if (!q) return '—';
        return normalizeQuotaPctLabel(q.fraction, q.pct);
      }

      function modelBase(label) {
        const clean = String(label || '').replace(/\s+/g, ' ').trim().replace(/\s*\(thinking\)$/i, '');
        return splitModelFamilyAndEffort(clean).family.replace(/\s*\(thinking\)$/i, '').trim();
      }

      function providerOf(name) {
        if (/^Gemini\b/i.test(name) || /^(?:4\s+(?:Neon|Carbon|Argon|Hydrogen)|3\.8\s+Flash)$/i.test(name)) return 'Gemini';
        if (/^(?:Claude\b|GPT(?:\b|[- ]OSS\b))/i.test(name)) return 'Claude / GPT';
        return '';
      }

      function sameReading(a, b) {
        return Boolean(a.q && b.q && a.q.resetSec && a.q.resetSec === b.q.resetSec &&
          a.q.nanos === b.q.nanos && a.q.fraction === b.q.fraction && a.disabled === b.disabled);
      }

      function readUsageModels(ctrl) {
        const models = new Map();
        const selected = ctrl?.selectedModel;
        const lists = [[selected], ctrl?.modelOptions, ctrl?.userStatus?.cascadeModelConfigData?.clientModelConfigs];
        for (const list of lists) {
          if (!Array.isArray(list)) continue;
          for (const option of list) {
            const label = typeof option?.label === 'string' ? option.label.trim() : '';
            if (!label || /^Orchestrator\b/i.test(label)) continue;
            const key = label.toLowerCase();
            const prev = models.get(key);
            const q = readQuotaFraction(option);
            if (prev) {
              if (!prev.q && q) prev.q = q;
              if (prev.disabled == null && option.disabled != null) prev.disabled = Boolean(option.disabled);
            } else {
              models.set(key, { label, base: modelBase(label), q, disabled: option.disabled });
            }
          }
        }
        // Resolve the full selected label before considering an Orchestrator alias.
        const label = selected?.label?.trim() || '';
        const direct = models.get(label.toLowerCase());
        let targetBase = '';
        if (!direct && /^Orchestrator\b/i.test(label)) {
          const target = label.match(/^Orchestrator\s*\(([^)]+)\)/i)?.[1] ||
            label.replace(/^Orchestrator\s*/i, '');
          const normalized = (s) => modelBase(s).replace(/^Gemini\s+/i, '').toLowerCase();
          const wanted = normalized(target);
          const matching = new Set();
          for (const m of models.values()) {
            const base = normalized(m.base);
            if (wanted && (base === wanted || base.endsWith(' ' + wanted))) matching.add(m.base);
          }
          if (matching.size === 1) targetBase = [...matching][0];
          const exact = models.get(target.toLowerCase());
          if (exact) exact.active = true;
        }
        if (direct) direct.active = true;
        const entries = [...models.values()];
        for (const m of entries) m.disabled = Boolean(m.disabled);
        const activeFamilyOnly = Boolean(targetBase && !entries.some((m) => m.active));
        const byBase = new Map();
        for (const model of entries) {
          if (!byBase.has(model.base)) byBase.set(model.base, []);
          byBase.get(model.base).push(model);
        }
        const rows = [];
        for (const [base, variants] of byBase) {
          const first = variants[0];
          const active = variants.some((v) => v.active) || (activeFamilyOnly && base === targetBase);
          if (variants.length === 1 || variants.every((v) => sameReading(first, v))) {
            rows.push({ name: base, q: first.q, disabled: first.disabled, active, provider: providerOf(base) });
          } else {
            for (const v of variants) rows.push({
              name: v.label, q: v.q, disabled: v.disabled, active: Boolean(v.active), provider: providerOf(base)
            });
          }
        }
        return rows;
      }

      function groupUsageModels(rows) {
        const groups = [];
        const emitted = new Set();
        for (const row of rows) {
          if (emitted.has(row)) continue;
          const providerPeers = row.provider ? rows.filter((r) => r.provider === row.provider) : [row];
          const matchingPeers = providerPeers.length > 1 ? providerPeers.filter((r) => sameReading(row, r)) : [row];
          const grouped = matchingPeers.length > 1;
          const allProviderMatched = grouped && matchingPeers.length === providerPeers.length;
          const members = grouped ? matchingPeers.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true })) : [row];
          members.forEach((r) => emitted.add(r));
          const groupTitle = !grouped
            ? formatCompactModelDisplay(row.name)
            : allProviderMatched
              ? row.provider
              : members.map((m) => formatCompactModelDisplay(m.name)).join(' / ');
          groups.push({
            name: groupTitle,
            members, q: row.q, disabled: row.disabled, active: members.some((r) => r.active)
          });
        }
        // Keep the provider order stable when switching the selected model.
        const rank = (g) => ({ Gemini: 0, 'Claude / GPT': 1 })[g.members[0].provider] ?? 2;
        return groups.sort((a, b) => rank(a) - rank(b) ||
          a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
      }

      function readFooterQuotaScope(footer) {
        const btn = footer?.querySelector?.('[data-testid="model-selector-trigger"]');
        if (!btn) return undefined;
        try {
          const fk = Object.keys(btn).find(
            (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
          );
          let cur = fk ? btn[fk] : null;
          let passedController = false;
          for (let i = 0; i < 28 && cur; i++, cur = cur.return) {
            const p = cur.memoizedProps;
            if (
              p &&
              p.selectedModel &&
              Array.isArray(p.modelOptions) &&
              typeof p.setSelectedModel === 'function'
            ) {
              passedController = true;
              continue;
            }
            if (passedController && cur.tag === 10 && p && 'value' in p) {
              if (p.value === undefined) return undefined;
              if (typeof p.value === 'string' && p.value.trim()) return p.value.trim();
            }
          }
        } catch {}
        return undefined;
      }

      function getActiveMetricsPayload(footer) {
        const sideContent = footer?.closest?.('[data-testid="side-question-tab-content"]');
        if (sideContent) {
          const conv = sideContent.querySelector('[data-testid="side-question-tab-conversation"][data-cascade-id]');
          const sideCid = conv ? conv.getAttribute('data-cascade-id') : '';
          const sidePayload = sideCid && window.__ag_metrics_by_cid ? window.__ag_metrics_by_cid[sideCid] : null;
          if (sidePayload && sidePayload.hasData && sidePayload.stats) return sidePayload;
          return null;
        }
        const m = window.__ag_last_metrics;
        if (!m || !m.hasData || !m.stats) return null;
        return m;
      }

      function getActiveMetricsStats(footer) {
        return getActiveMetricsPayload(footer)?.stats || null;
      }

      function buildRingSvg(pct, tone) {
        const r = 4.25;
        const c = 2 * Math.PI * r;
        const offset = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
        return (
          `<svg class="isdou-quota-ring" data-tone="${tone}" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">` +
          `<circle cx="6" cy="6" r="${r}" fill="none" stroke="currentColor" stroke-opacity="0.2" stroke-width="1.5"/>` +
          `<circle cx="6" cy="6" r="${r}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${offset.toFixed(2)}" transform="rotate(-90 6 6)"/>` +
          `</svg>`
        );
      }

      function toneFor(q) {
        if (!q) return 'normal';
        return q.fraction <= .10 ? 'critical' : q.fraction <= .30 ? 'warning' : 'normal';
      }

      function contextTone(pct) {
        return pct >= 90 ? 'critical' : pct >= 75 ? 'warning' : 'normal';
      }

      function resetText(sec) {
        if (!sec) return '';
        const mins = Math.ceil((sec - Date.now() / 1000) / 60);
        if (mins <= 0) return '等待额度更新';
        if (mins < 60) return `${mins} 分钟后重置`;
        const hours = Math.floor(mins / 60);
        if (hours >= 24) {
          const days = Math.floor(hours / 24);
          const remHours = hours % 24;
          return `${days} 天${remHours ? ' ' + remHours + ' 小时' : ''}后重置`;
        }
        return `${hours} 小时${mins % 60 ? ' ' + mins % 60 + ' 分' : ''}后重置`;
      }

      function resolveQuotaContextHandles(footer = null) {
        const hasQuotaTransport =
          (cachedCloudCodeService && typeof cachedCloudCodeService.retrieveUserQuotaSummary === 'function') ||
          (cachedQuotaClient && typeof cachedQuotaClient.retrieveUserQuotaSummary === 'function');
        if (hasQuotaTransport && cachedReduxStore && cachedAuthService) {
          return {
            cloudCodeService: cachedCloudCodeService,
            client: cachedQuotaClient,
            store: cachedReduxStore,
            authService: cachedAuthService
          };
        }
        const anchors = [
          footer?.querySelector?.('[data-testid="model-selector-trigger"]'),
          footer,
          footer?.closest?.('.surface-composer'),
          document.querySelector('.surface-composer'),
          document.querySelector('[data-testid="conversation-view"]'),
          document.getElementById('root')?.firstElementChild,
          document.getElementById('root')
        ];
        for (const anchorEl of anchors) {
          if (!anchorEl) continue;
          const fk = Object.keys(anchorEl).find(
            (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
          );
          let cur = fk ? anchorEl[fk] : null;
          for (let i = 0; i < 240 && cur; i++, cur = cur.return) {
            let dep = cur.dependencies?.firstContext;
            while (dep) {
              const mv = dep.memoizedValue;
              if (mv && typeof mv === 'object') {
                if (!cachedCloudCodeService) {
                  if (typeof mv.core?.cloudCodeService?.retrieveUserQuotaSummary === 'function') {
                    cachedCloudCodeService = mv.core.cloudCodeService;
                  } else if (
                    typeof mv.retrieveUserQuotaSummary === 'function' &&
                    (typeof mv.getUserAccountSettings === 'function' || typeof mv.loadCodeAssist === 'function')
                  ) {
                    cachedCloudCodeService = mv;
                  }
                }
                if (!cachedQuotaClient) {
                  if (
                    typeof mv.retrieveUserQuotaSummary === 'function' &&
                    mv !== cachedCloudCodeService &&
                    typeof mv.getUserAccountSettings !== 'function'
                  ) {
                    cachedQuotaClient = mv;
                  } else if (typeof mv._lsClient?.retrieveUserQuotaSummary === 'function') {
                    cachedQuotaClient = mv._lsClient;
                  } else if (typeof mv.core?.lsClient?.retrieveUserQuotaSummary === 'function') {
                    cachedQuotaClient = mv.core.lsClient;
                  } else if (typeof mv.core?.authService?._lsClient?.retrieveUserQuotaSummary === 'function') {
                    cachedQuotaClient = mv.core.authService._lsClient;
                  }
                }
                if (!cachedReduxStore && mv.store && typeof mv.store.getState === 'function') {
                  cachedReduxStore = mv.store;
                }
                if (!cachedAuthService) {
                  if (typeof mv.core?.authService?.refreshUserStatus === 'function') {
                    cachedAuthService = mv.core.authService;
                  } else if (typeof mv.refreshUserStatus === 'function') {
                    cachedAuthService = mv;
                  }
                }
              }
              dep = dep.next;
            }
            if ((cachedCloudCodeService || cachedQuotaClient) && cachedReduxStore && cachedAuthService) break;
          }
          if ((cachedCloudCodeService || cachedQuotaClient) && cachedReduxStore && cachedAuthService) break;
        }
        return {
          cloudCodeService: cachedCloudCodeService,
          client: cachedQuotaClient,
          store: cachedReduxStore,
          authService: cachedAuthService
        };
      }

      function readReduxSummaryPools(footer = null) {
        const { store } = resolveQuotaContextHandles(footer);
        const queries = store?.getState?.()?.modelQuotaApi?.queries;
        return pickLatestReduxQuotaSummary(queries, readFooterQuotaScope(footer));
      }

      function refreshUserStatusSilently(footer = null) {
        const targetFooter =
          footer ||
          anchor?.closest?.('.agy-composer-footer, [data-agent-composer-root]') ||
          document.querySelector('.agy-composer-footer, [data-agent-composer-root]');
        const modelBtn = targetFooter?.querySelector?.('[data-testid="model-selector-trigger"]');
        const ctrl = readModelFiberController(modelBtn);
        const { authService } = resolveQuotaContextHandles(targetFooter);
        if (authService?._authState?.state && authService._authState.state !== 'signedIn') {
          return Promise.resolve();
        }
        const jobs = [];
        if (typeof ctrl?.refreshModels === 'function') {
          jobs.push(Promise.resolve().then(() => ctrl.refreshModels()).catch(() => {}));
        }
        if (authService && typeof authService.refreshUserStatus === 'function') {
          jobs.push(Promise.resolve().then(() => authService.refreshUserStatus()).catch(() => {}));
        }
        if (jobs.length === 0) return Promise.resolve();
        return Promise.allSettled(jobs).then(() => scheduleSync(40));
      }

      function ensureQuotaSummaryFresh(force = false, footer = null, bypassCooldown = false) {
        if (!force && typeof document !== 'undefined' && document.hidden) {
          return Promise.resolve(quotaSummaryState.pools);
        }
        const now = Date.now();
        const ttl = bypassCooldown ? 0 : force ? 1000 : 25000;
        if (quotaSummaryState.promise) return quotaSummaryState.promise;
        if (ttl > 0 && quotaSummaryState.fetchedAt > 0 && now - quotaSummaryState.fetchedAt < ttl) {
          return Promise.resolve(quotaSummaryState.pools);
        }
        const targetFooter =
          footer ||
          anchor?.closest?.('.agy-composer-footer, [data-agent-composer-root]') ||
          document.querySelector('.agy-composer-footer, [data-agent-composer-root]');
        const handles = resolveQuotaContextHandles(targetFooter);
        const canFetch =
          (handles.cloudCodeService && typeof handles.cloudCodeService.retrieveUserQuotaSummary === 'function') ||
          (handles.client && typeof handles.client.retrieveUserQuotaSummary === 'function');
        if (!canFetch) {
          return Promise.resolve(quotaSummaryState.pools);
        }
        const scope = readFooterQuotaScope(targetFooter);
        // Antigravity 2.39.0+ 在 language_server 内置了 retrieveUserQuotaSummaryCache，
        // 本地由 quotaSummaryState (25s TTL) 节流，实际发起 RPC 时始终传 forceRefresh=true 穿透服务端旧缓存
        const p = Promise.resolve()
          .then(() => invokeQuotaSummaryClient(handles, { forceRefresh: true, scope }))
          .then((resp) => {
            if (disposed) return quotaSummaryState.pools;
            const pools = parseQuotaSummaryGroups(resp);
            const doneAt = Date.now();
            if (pools.length > 0) {
              quotaSummaryState.pools = pools;
              quotaSummaryState.appliedAt = Math.max(quotaSummaryState.appliedAt, doneAt);
            }
            quotaSummaryState.fetchedAt = doneAt;
            scheduleSync(20);
            return quotaSummaryState.pools;
          })
          .catch(() => {
            cachedCloudCodeService = null;
            cachedQuotaClient = null;
            return quotaSummaryState.pools;
          })
          .finally(() => {
            if (quotaSummaryState.promise === p) {
              quotaSummaryState.promise = null;
            }
          });
        quotaSummaryState.promise = p;
        return p;
      }

      function requestMagpieQuotas() {
        if (typeof window.__agMagpieQuotaRequest !== 'function') return Promise.resolve(null);
        const reqId = `magpie-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        return new Promise((resolve) => {
          const timer = setTimeout(() => {
            magpiePendingRequests.delete(reqId);
            resolve(null);
          }, 5000);
          magpiePendingRequests.set(reqId, (payload) => {
            clearTimeout(timer);
            resolve(payload);
          });
          try { window.__agMagpieQuotaRequest(JSON.stringify({ reqId })); }
          catch {
            clearTimeout(timer);
            magpiePendingRequests.delete(reqId);
            resolve(null);
          }
        });
      }

      function ensureMagpieQuotasFresh(force = false, bypassCooldown = false) {
        if (!force && typeof document !== 'undefined' && document.hidden) {
          return Promise.resolve(magpieQuotaState.pools);
        }
        const now = Date.now();
        const ttl = bypassCooldown ? 0 : force ? 1000 : 15000;
        if (magpieQuotaState.promise) return magpieQuotaState.promise;
        if (ttl > 0 && magpieQuotaState.fetchedAt && now - magpieQuotaState.fetchedAt < ttl) {
          return Promise.resolve(magpieQuotaState.pools);
        }
        const promise = requestMagpieQuotas().then((response) => {
          if (disposed) return magpieQuotaState.pools;
          if (response?.ok) {
            magpieQuotaState.rawResponse = response.data || null;
            magpieQuotaState.pools = parseMagpieQuotaResponse(response.data);
            magpieQuotaState.error = '';
          } else {
            magpieQuotaState.error = response?.error || 'Magpie 未连接（127.0.0.1:3425）';
          }
          magpieQuotaState.fetchedAt = Date.now();
          scheduleSync(20);
          return magpieQuotaState.pools;
        }).finally(() => {
          if (magpieQuotaState.promise === promise) magpieQuotaState.promise = null;
        });
        magpieQuotaState.promise = promise;
        return promise;
      }

      function triggerSilentQuotaRefresh(footer = null, includeMagpie = lastKnownMagpieConnected, withUserStatus = false) {
        if (disposed) return;
        if (withUserStatus) {
          void refreshUserStatusSilently(footer);
        }
        void ensureQuotaSummaryFresh(true, footer);
        if (includeMagpie) {
          void ensureMagpieQuotasFresh(true);
        }
      }

      function clearPostTurnTimers() {
        for (const tid of postTurnTimers) clearTimeout(tid);
        postTurnTimers.clear();
      }

      function schedulePostTurnQuotaRefresh(footer = null, includeMagpie = lastKnownMagpieConnected) {
        clearPostTurnTimers();
        for (const [delayMs, syncUser] of [[550, true], [2800, true]]) {
          const tid = setTimeout(() => {
            postTurnTimers.delete(tid);
            if (!disposed) {
              triggerSilentQuotaRefresh(footer, includeMagpie || lastKnownMagpieConnected, syncUser);
            }
          }, delayMs);
          postTurnTimers.add(tid);
        }
      }

      function observeFooterTurnActivity(footer, metricsPayload, magpieConnected) {
        if (!footer) return;
        const stats = metricsPayload?.stats || null;
        const composerRoot = footer.closest?.('[data-testid="agent-input-box"], .surface-composer') || footer;
        const hasCancelBtn = Boolean(
          footer.querySelector('[data-testid="input-cancel-button"], .agy-stop-button') ||
          composerRoot.querySelector?.('[data-testid="input-cancel-button"], .agy-stop-button')
        );
        const isGenerating = hasCancelBtn || Boolean(stats?.generatingPending);
        const genIdx = Number.isFinite(stats?.genIdx) ? stats.genIdx : -1;
        const rawSteps = metricsPayload?.status?.totalSteps ?? stats?.steps;
        const steps = Number.isFinite(rawSteps) ? rawSteps : -1;

        const prev = footerTurnStates.get(footer);
        if (!prev) {
          footerTurnStates.set(footer, { wasGenerating: isGenerating, lastGenIdx: genIdx, lastSteps: steps });
          return;
        }

        const finishedTurn =
          (prev.wasGenerating && !isGenerating) ||
          (prev.lastGenIdx >= 0 && genIdx > prev.lastGenIdx) ||
          (!isGenerating && prev.lastSteps >= 0 && steps > prev.lastSteps);

        const completedIntermediateStep =
          isGenerating && prev.lastSteps >= 0 && steps > prev.lastSteps;

        prev.wasGenerating = isGenerating;
        if (genIdx >= 0) prev.lastGenIdx = genIdx;
        if (steps >= 0) prev.lastSteps = steps;

        if (finishedTurn) {
          schedulePostTurnQuotaRefresh(footer, magpieConnected);
        } else if (completedIntermediateStep && Date.now() - lastStepRefreshAt >= 6000) {
          lastStepRefreshAt = Date.now();
          triggerSilentQuotaRefresh(footer, magpieConnected, false);
        }
      }

      function triggerManualQuotaRefresh(footer = null) {
        if (manualRefreshing) return;
        manualRefreshing = true;
        magpieQuotaState.refreshing = true;
        const startedAt = performance.now();
        const targetFooter =
          footer ||
          anchor?.closest?.('.agy-composer-footer, [data-agent-composer-root]') ||
          document.querySelector('.agy-composer-footer, [data-agent-composer-root]');
        scheduleSync(0);
        const tasks = [
          refreshUserStatusSilently(targetFooter),
          ensureQuotaSummaryFresh(true, targetFooter, true)
        ];
        if (lastKnownMagpieConnected || typeof window.__agMagpieQuotaRequest === 'function') {
          tasks.push(ensureMagpieQuotasFresh(true, true));
        }
        void Promise.allSettled(tasks).finally(async () => {
          const remainMs = Math.max(0, 650 - (performance.now() - startedAt));
          if (remainMs) await new Promise((resolve) => setTimeout(resolve, remainMs));
          manualRefreshing = false;
          magpieQuotaState.refreshing = false;
          scheduleSync(0);
        });
      }

      function readExtraModelLists(ctrl) {
        const out = [];
        if (ctrl && typeof ctrl === 'object') {
          for (const [k, v] of Object.entries(ctrl)) {
            if (k === 'modelOptions') continue;
            if (Array.isArray(v)) out.push(v);
          }
        }
        const { store } = resolveQuotaContextHandles();
        const st = store?.getState?.();
        if (!st || typeof st !== 'object') return out;
        for (const key of ['customModels', 'availableModels', 'gatewayModels', 'byokModels', 'models', 'modelProviders']) {
          const val = st[key];
          if (Array.isArray(val)) out.push(val);
          else if (val && typeof val === 'object') {
            if (Array.isArray(val.items)) out.push(val.items);
            if (Array.isArray(val.models)) out.push(val.models);
            if (Array.isArray(val.options)) out.push(val.options);
          }
        }
        return out;
      }

      function getIdentity(ctrl) {
        const fallback = window.__isdouAccountSwitcher?.getCurrentAccountInfo?.();
        return {
          email: ctrl?.userStatus?.email || fallback?.email || '',
          tier: ctrl?.userStatus?.userTier?.name || fallback?.tier || ''
        };
      }

      function usageState(ctrl, footer) {
        const rows = readUsageModels(ctrl);
        const identity = getIdentity(ctrl);
        const metricsPayload = getActiveMetricsPayload(footer);
        const stats = metricsPayload?.stats || null;
        const userQuotaSig = rows
          .map((r) => `${r.name}:${r.q ? `${r.q.pct}:${r.q.resetSec}` : ''}`)
          .join('|');
        if (identity.email !== quotaSummaryState.accountKey) {
          quotaSummaryState.accountKey = identity.email;
          quotaSummaryState.pools = [];
          quotaSummaryState.fetchedAt = 0;
          quotaSummaryState.appliedAt = 0;
        } else if (userQuotaSig && userQuotaSig !== quotaSummaryState.userQuotaSig) {
          quotaSummaryState.userQuotaSig = userQuotaSig;
          quotaSummaryState.fetchedAt = 0;
        }

        const fromRedux = readReduxSummaryPools(footer);
        const latestAppliedAt = Math.max(quotaSummaryState.fetchedAt, quotaSummaryState.appliedAt);
        if (
          fromRedux.pools.length > 0 &&
          (quotaSummaryState.pools.length === 0 || fromRedux.fulfilledAt > latestAppliedAt)
        ) {
          quotaSummaryState.pools = fromRedux.pools;
          if (fromRedux.fulfilledAt > quotaSummaryState.appliedAt) {
            quotaSummaryState.appliedAt = fromRedux.fulfilledAt;
          }
          if (fromRedux.fulfilledAt > quotaSummaryState.fetchedAt) {
            quotaSummaryState.fetchedAt = fromRedux.fulfilledAt;
          }
        }
        const officialPools = quotaSummaryState.pools;
        if (identity.email) {
          void ensureQuotaSummaryFresh(false, footer);
        }
        const officialFallbackQ = readQuotaFraction(ctrl?.selectedModel) || rows.find((r) => r.active)?.q || null;
        const officialDual = resolveDualWindowQuota(officialPools, ctrl?.selectedModel, officialFallbackQ);

        const magpieModelInfo = detectMagpieModelIntegration({
          selectedModel: ctrl?.selectedModel,
          modelOptions: ctrl?.modelOptions,
          clientModelConfigs: ctrl?.userStatus?.cascadeModelConfigData?.clientModelConfigs,
          extraLists: readExtraModelLists(ctrl)
        });
        const magpieConnected = magpieModelInfo.connected;
        lastKnownMagpieConnected = magpieConnected;
        let magpieGroups = [];
        if (magpieConnected) {
          void ensureMagpieQuotasFresh(false);
          if (magpieQuotaState.rawResponse) {
            magpieGroups = groupMagpieQuotaProviders(
              magpieQuotaState.rawResponse,
              magpieModelInfo.configuredProviders
            );
          }
        }

        observeFooterTurnActivity(footer, metricsPayload, magpieConnected);

        if (
          hasDueQuotaReset(officialPools, magpieGroups) &&
          Date.now() - lastResetProbeAt >= 15000
        ) {
          lastResetProbeAt = Date.now();
          triggerSilentQuotaRefresh(footer, magpieConnected, true);
        }

        const activeMagpieGroup =
          magpieConnected && magpieModelInfo.activeProvider
            ? magpieGroups.find((g) => g.providerKey === magpieModelInfo.activeProvider) || null
            : null;
        const primaryQ = activeMagpieGroup?.primary || officialDual.primary;
        const initialMagpieLoading = magpieConnected && !magpieQuotaState.fetchedAt && Boolean(magpieQuotaState.promise);

        return {
          rows,
          summaryPools: officialPools,
          officialPools,
          magpieConnected,
          magpieGroups,
          magpieConfiguredProviders: magpieModelInfo.configuredProviders,
          activeMagpieProvider: magpieModelInfo.activeProvider,
          magpieError: magpieQuotaState.error,
          magpieRefreshing: manualRefreshing || initialMagpieLoading,
          anyRefreshing: manualRefreshing || Boolean(quotaSummaryState.promise || magpieQuotaState.promise),
          dual: officialDual,
          q: primaryQ,
          officialQ: officialDual.primary,
          stats,
          ...identity
        };
      }

      function recordSnapshot(state) {
        const sw = window.__isdouAccountSwitcher;
        if (!state.email || !sw?.recordAccountSnapshot) return;
        const { email, tier } = state;
        const q = state.officialQ;
        const sig = JSON.stringify([email, tier, q?.pct, q?.resetSec]);
        if (sig === lastSnapshot) return;
        sw.recordAccountSnapshot({ email, tier, pct: q?.pct ?? null, resetSec: q?.resetSec ?? 0 });
        lastSnapshot = sig;
      }

      function action(id, label, email = '', description = '') {
        return `<button type="button" data-isdou-action="${id}" data-email="${escapeHtml(email)}"` +
          (description ? ` aria-label="${escapeHtml(description)}"` : '') +
          `>${escapeHtml(label)}</button>`;
      }

      function meter(value, tone) {
        const width = Math.min(100, Math.max(0, value));
        return `<span class="iu-track" aria-hidden="true"><i data-tone="${tone}" style="width:${width}%"></i></span>`;
      }

      function quotaRow(group) {
        const { name, q, disabled, members, active } = group;
        const multiple = members.length > 1;
        const state = [active ? '当前' : '', disabled ? '不可用' : q?.fraction === 0 ? '已耗尽' : ''].filter(Boolean).join(' · ');
        const head = `<span class="iu-rowhead"><span class="iu-name">${escapeHtml(name)}</span>` +
          (multiple ? '<i class="iu-chevron" aria-hidden="true"></i>' : '') +
          `<strong data-tone="${toneFor(q)}">${escapeHtml(quotaLabel(q))}</strong></span>`;
        const caption = [state, q ? resetText(q.resetSec) : '暂无配额数据'].filter(Boolean).join(' · ');
        const body = head + (q ? meter(q.fraction * 100, toneFor(q)) : '') +
          (caption ? `<small>${escapeHtml(caption)}</small>` : '');
        if (!multiple) return `<li class="iu-pool"><div class="iu-reading">${body}</div></li>`;
        const items = members.map((m) => `<li><span>${escapeHtml(m.name)}</span>` +
          (m.active ? '<small>当前</small>' : '') + '</li>').join('');
        return `<li class="iu-pool"><details data-key="${escapeHtml(name)}"><summary>${body}</summary>` +
          `<ul class="iu-members" aria-label="同额度型号">${items}</ul></details></li>`;
      }

      function bucketRowHtml(bucket) {
        if (!bucket) return '';
        const tone = toneFor(bucket);
        const reset = bucket.disabled
          ? '不可用'
          : bucket.fraction === 0 && !bucket.resetSec
            ? '已耗尽'
            : bucket.resetSec
              ? resetText(bucket.resetSec)
              : '';
        return (
          `<div class="iu-bucket">` +
          `<div class="iu-bucket-row">` +
          `<span class="iu-bucket-label">${escapeHtml(bucket.label)}</span>` +
          (reset ? `<span class="iu-bucket-reset">${escapeHtml(reset)}</span>` : '') +
          `<strong class="iu-bucket-val" data-tone="${tone}">${escapeHtml(quotaLabel(bucket))}</strong>` +
          `</div>` +
          meter(bucket.fraction * 100, tone) +
          `</div>`
        );
      }

      function summaryPoolCard(pool, activePool) {
        const isActive = Boolean(activePool && activePool === pool);
        const bucketsHtml = [pool.fiveHour, pool.weekly, ...(pool.extraBuckets || [])]
          .filter(Boolean)
          .map(bucketRowHtml)
          .join('');
        const modelNames = (pool.models || []).map((m) => formatCompactModelDisplay(m));
        const head =
          `<div class="iu-pool-head">` +
          `<span class="iu-provider-badge">${renderProviderIcon('antigravity', 13)}</span>` +
          `<span class="iu-name">${escapeHtml(pool.name)}</span>` +
          (isActive ? `<span class="iu-pool-tag">当前</span>` : '') +
          (modelNames.length > 0 ? `<i class="iu-chevron" aria-hidden="true"></i>` : '') +
          `</div>`;
        const body = head + `<div class="iu-buckets">${bucketsHtml}</div>`;
        if (modelNames.length === 0) {
          return `<li class="iu-pool"><div class="iu-reading">${body}</div></li>`;
        }
        const membersHtml = modelNames.map((m) => `<li><span>${escapeHtml(m)}</span></li>`).join('');
        return (
          `<li class="iu-pool"><details data-key="${escapeHtml(pool.rawName || pool.name)}">` +
          `<summary>${body}</summary>` +
          `<ul class="iu-members" aria-label="包含模型">${membersHtml}</ul>` +
          `</details></li>`
        );
      }

      function magpieGroupCard(group, activeMagpieProvider) {
        const isActive = Boolean(activeMagpieProvider && activeMagpieProvider === group.providerKey);
        const planMeta = group.plan ? `<span class="iu-plan-meta"> · ${escapeHtml(group.plan)}</span>` : '';
        const head =
          `<div class="iu-pool-head">` +
          `<span class="iu-provider-badge">${renderProviderIcon(group.providerKey, 13)}</span>` +
          `<span class="iu-name">${escapeHtml(group.displayName)}${planMeta}</span>` +
          (isActive ? `<span class="iu-pool-tag">当前</span>` : '') +
          `</div>`;
        const userSub = group.user
          ? `<small class="iu-acct-sub" title="${escapeHtml(group.user)}">${escapeHtml(group.user)}</small>`
          : '';
        let metricsHtml = '';
        if (group.hasQuota) {
          const bucketsHtml = [group.fiveHour, group.weekly, ...(group.extraBuckets || [])]
            .filter(Boolean)
            .map(bucketRowHtml)
            .join('');
          metricsHtml = `<div class="iu-buckets">${bucketsHtml}</div>`;
        } else {
          const errLabel = simplifyMagpieAccountError(group.error) || '暂无配额数据';
          metricsHtml = `<small class="iu-acct-err" title="${escapeHtml(group.error)}">${escapeHtml(errLabel)}</small>`;
        }

        let subAccountsHtml = '';
        if (Array.isArray(group.secondaryAccounts) && group.secondaryAccounts.length > 0) {
          const itemsHtml = group.secondaryAccounts
            .map((acct) => {
              const who = [acct.user || acct.providerTitle, acct.plan].filter(Boolean).join(' · ');
              if (acct.bottleneck) {
                const rst = acct.bottleneck.resetSec ? resetText(acct.bottleneck.resetSec) : '';
                const val = quotaLabel(acct.bottleneck);
                return (
                  `<li><span class="iu-subacct-name" title="${escapeHtml(who)}">${escapeHtml(who)}</span>` +
                  `<span class="iu-subacct-val">${rst ? `<small>${escapeHtml(rst)}</small>` : ''}` +
                  `<strong data-tone="${toneFor(acct.bottleneck)}">${escapeHtml(val)}</strong></span></li>`
                );
              }
              const errTxt = simplifyMagpieAccountError(acct.error) || '不可用';
              return (
                `<li><span class="iu-subacct-name" title="${escapeHtml(who)}">${escapeHtml(who)}</span>` +
                `<small class="iu-subacct-expired" title="${escapeHtml(acct.error)}">${escapeHtml(errTxt)}</small></li>`
              );
            })
            .join('');
          subAccountsHtml =
            `<details class="iu-subaccounts" data-key="magpie-sub:${escapeHtml(group.providerKey)}">` +
            `<summary class="iu-subaccounts-sum"><span>其余 ${group.secondaryAccounts.length} 个账号</span><i class="iu-chevron" aria-hidden="true"></i></summary>` +
            `<ul class="iu-members iu-subaccounts-list">${itemsHtml}</ul>` +
            `</details>`;
        }

        return `<li class="iu-pool"><div class="iu-reading">${head}${userSub}${metricsHtml}${subAccountsHtml}</div></li>`;
      }

      function quotaView(state) {
        let officialHtml = '';
        if (Array.isArray(state.officialPools) && state.officialPools.length > 0) {
          const activeOfficialPool =
            !state.activeMagpieProvider && state.dual?.pool?.models?.length ? state.dual.pool : null;
          officialHtml = `<ul class="iu-pools">${state.officialPools.map((p) => summaryPoolCard(p, activeOfficialPool)).join('')}</ul>`;
        } else {
          const groups = groupUsageModels(state.rows);
          officialHtml = groups.length
            ? `<ul class="iu-pools">${groups.map(quotaRow).join('')}</ul>`
            : state.magpieConnected
              ? ''
              : '<p class="iu-empty">暂无模型配额数据</p>';
        }

        let magpieHtml = '';
        if (state.magpieConnected) {
          const sectionHead = `<div class="iu-section-head"><span>Magpie 接入额度</span></div>`;
          const nonAgyGroups = (state.magpieGroups || []).filter(
            (g) => g.providerKey !== 'antigravity' || !officialHtml
          );
          if (nonAgyGroups.length > 0) {
            magpieHtml =
              sectionHead +
              `<ul class="iu-pools iu-magpie-pools">${nonAgyGroups.map((g) => magpieGroupCard(g, state.activeMagpieProvider)).join('')}</ul>`;
          } else {
            const msg =
              state.magpieError ||
              (state.anyRefreshing ? '正在同步 Magpie 额度…' : '暂无已接入模型的 Magpie 额度');
            magpieHtml = sectionHead + `<p class="iu-empty iu-magpie-note">${escapeHtml(msg)}</p>`;
          }
        }

        const { email, tier } = state;
        const identity = `<span class="iu-name" title="${escapeHtml(email)}">${escapeHtml(email || '账号')}</span>` +
          (tier ? `<small>${escapeHtml(formatShortTier(tier))}</small>` : '');
        const sw = window.__isdouAccountSwitcher;
        let account = '';
        if (sw?.switchAccount || sw?.isAuthenticating?.()) {
          const pending = sw.isAuthenticating?.();
          account = `<footer><button class="iu-identity" type="button" data-isdou-action="accounts" aria-label="账号管理">` +
            identity + (pending ? '<small>等待验证</small>' : '') + '<i class="iu-next" aria-hidden="true"></i></button></footer>';
        } else if (email) {
          account = `<footer><div class="iu-identity">${identity}</div></footer>`;
        }
        const refreshCls = `iu-pool-refresh${state.anyRefreshing ? ' is-refreshing' : ''}`;
        const refreshBtnHtml =
          `<button type="button" class="${refreshCls}" data-isdou-action="refresh-quotas" aria-label="立即刷新额度" title="立即刷新额度">${REFRESH_ICON_SVG}</button>`;
        return (
          `<header><div class="iu-head-title"><h2>剩余额度</h2>${refreshBtnHtml}</div>${action('session', '会话用量')}</header>` +
          `${officialHtml}${magpieHtml}${account}`
        );
      }

      function contextInfo(stats) {
        if (stats?.compactingNow) return { label: '压缩中', pct: null };
        if (stats?.compactedPending) return { label: '已压缩', pct: null };
        const pct = stats?.ctxPct;
        return Number.isFinite(pct) && pct >= 0 ? { label: pct + '%', pct } : { label: '—', pct: null };
      }

      function sessionView({ stats }) {
        const header = `<header><h2>会话用量</h2>${action('quota', '剩余额度')}</header>`;
        if (!stats) return header + '<p class="iu-empty">此会话暂无统计</p>';
        const ctx = contextInfo(stats);
        const limit = stats.limitStr || (Number.isFinite(stats.contextLimit) ? formatCompactTokens(stats.contextLimit) : '');
        const usage = Number.isFinite(stats.ctx) && limit ? formatCompactTokens(stats.ctx) + ' / ' + limit : '';
        const note = ctx.pct !== null ? usage : stats.compactedPending ? '下一次调用后更新' : '';
        const cacheMode = (window.__agTelemetryCacheMode || boot.telemetryCacheMode) === 'step' ? 'step' : 'session';
        const rawCache = cacheMode === 'step' ? stats.stepCacheRate : stats.sessionCacheRate;
        const cacheTitle = cacheMode === 'step' ? '单步缓存命中' : '累计缓存命中';
        const lines = [
          [cacheTitle, /^\d+(?:\.\d+)?%$/.test(rawCache) ? rawCache : '—'],
          ['生成速度', Number.isFinite(stats.tps) && stats.tps >= 0 ? stats.tps + ' tok/s' : '—'],
          ['首 Token 延迟', Number.isFinite(stats.ttft) && stats.ttft >= 0 ? stats.ttft + ' s' : '—']
        ];
        return header + `<section class="iu-context" aria-label="上下文窗口"><div class="iu-rowhead">上下文已用` +
          `<strong data-tone="${contextTone(ctx.pct)}">${escapeHtml(ctx.label)}</strong></div>` +
          (ctx.pct === null ? '' : meter(ctx.pct, contextTone(ctx.pct))) +
          (note ? `<small>${escapeHtml(note)}</small>` : '') + '</section>' +
          `<dl class="iu-stats">${lines.map(([k, v]) => `<div><dt>${k}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl>`;
      }

      function accountsView({ email, tier }) {
        const sw = window.__isdouAccountSwitcher;
        const head = `<header><h2>账号</h2>${action('quota', '返回额度')}</header>`;
        const identity = `<div class="iu-current"><span class="iu-name" title="${escapeHtml(email)}">${escapeHtml(email || '当前账号')}</span>` +
          `<small>${escapeHtml([formatShortTier(tier), '当前'].filter(Boolean).join(' · '))}</small></div>`;
        if (sw?.isAuthenticating?.()) {
          return head + identity + `<footer><p class="iu-note">等待浏览器验证</p><div class="iu-actions">` +
            action('reopen-auth', '重新打开') + action('copy-auth', '复制链接') + action('cancel-auth', '取消验证') + '</div></footer>';
        }
        const accounts = sw?.getKnownAccounts?.(email) || [];
        const items = accounts.map((acct) => {
          const stored = acct.isReset ? '重置时间已过' :
            Number.isFinite(acct.pct) ? `上次剩余 ${acct.pct}%` : '暂无配额快照';
          const note = [formatShortTier(acct.tier), stored, !acct.isReset && resetText(acct.resetSec)].filter(Boolean).join(' · ');
          const addr = escapeHtml(acct.email);
          return `<li><button type="button" class="iu-account" data-isdou-action="switch-account" data-email="${addr}" aria-label="切换到 ${addr}">` +
            `<span class="iu-name" title="${addr}">${addr}</span><small>${escapeHtml(note)}</small></button>` +
            action('remove-account', '移除', acct.email, '移除 ' + acct.email + ' 的本地记录') + '</li>';
        }).join('');
        return head + identity + (items ? `<ul class="iu-accounts" aria-label="已记录的账号">${items}</ul>` : '') +
          (sw?.switchAccount ? `<footer>${action('switch-account', '使用其他账号…')}</footer>` : '');
      }

      function ensurePopover() {
        if (popoverEl?.isConnected) return popoverEl;
        const el = document.createElement('div');
        el.id = 'isdou-usage-popover';
        el.setAttribute('data-ag-i18n-exclude', 'true');
        el.hidden = true;
        el.tabIndex = -1;
        el.setAttribute('role', 'dialog');
        el.addEventListener('pointerenter', cancelHover);
        el.addEventListener('pointerleave', () => scheduleClose(anchor));
        el.addEventListener('focusin', () => { pinnedOpen = true; cancelHover(); });
        el.addEventListener('click', onPopoverClick);
        el.addEventListener('toggle', schedulePosition, true);
        document.body.append(el);
        popoverEl = el;
        return el;
      }

      function focusKey(el) {
        if (el?.matches('summary')) return 'summary:' + el.parentElement.dataset.key;
        return el?.dataset.isdouAction ? JSON.stringify([el.dataset.isdouAction, el.dataset.email || '']) : '';
      }

      function renderPopover(state, reset = false) {
        const el = ensurePopover();
        const titles = { quota: '剩余额度', session: '会话用量', accounts: '账号' };
        const html = view === 'session' ? sessionView(state) : view === 'accounts' ? accountsView(state) : quotaView(state);
        el.setAttribute('aria-label', titles[view]);
        if (!reset && el.__lastHtml === html) return;
        const scroll = reset ? 0 : el.scrollTop;
        const oldFocus = document.activeElement;
        const hadFocus = el.contains(oldFocus);
        const key = !reset && hadFocus ? focusKey(oldFocus) : '';
        const expanded = new Set(reset ? [] : [...el.querySelectorAll('details[open]')].map((d) => d.dataset.key));
        el.innerHTML = html;
        el.__lastHtml = html;
        for (const detail of el.querySelectorAll('details')) detail.open = expanded.has(detail.dataset.key);
        if (hadFocus) {
          const next = key && [...el.querySelectorAll('summary,button')].find((n) => focusKey(n) === key);
          (next || el).focus({ preventScroll: true });
        }
        el.scrollTop = scroll;
        schedulePosition();
      }

      function onPopoverClick(event) {
        const button = event.target.closest('button[data-isdou-action]');
        if (!button) return;
        const { isdouAction: id, email = '' } = button.dataset;
        const sw = window.__isdouAccountSwitcher;
        if (id === 'refresh-quotas' || id === 'refresh-magpie') {
          triggerManualQuotaRefresh();
        } else if (['accounts', 'quota', 'session'].includes(id)) {
          pinnedOpen = true;
          view = id;
          renderPopover(anchor.__usageState, true);
          popoverEl.focus({ preventScroll: true });
        } else if (id === 'remove-account') {
          if (email && sw?.removeKnownAccount?.(email)) renderPopover(anchor.__usageState);
        } else if (id === 'switch-account' || id === 'reopen-auth') {
          hidePopover(true);
          if (id === 'switch-account') sw?.switchAccount?.(email);
          else sw?.reopenAuthUrl?.();
        } else if (id === 'copy-auth') {
          sw?.copyAuthUrl?.();
        } else if (id === 'cancel-auth') {
          sw?.cancelAccountSwitch?.();
          scheduleSync(50);
        }
      }

      function positionPopover() {
        frame = 0;
        if (!anchor) return;
        if (!anchor.isConnected || !anchor.getClientRects().length) return hidePopover();
        const box = anchor.getBoundingClientRect();
        const el = popoverEl;
        const W = document.documentElement.clientWidth;
        const H = document.documentElement.clientHeight;
        if (box.bottom <= 0 || box.top >= H || box.right <= 0 || box.left >= W) return hidePopover();
        const edge = 8, gap = 6;
        const above = box.top - gap - edge;
        const below = H - box.bottom - gap - edge;
        const useAbove = above >= el.scrollHeight + 2 || above >= below;
        el.style.maxHeight = Math.max(1, useAbove ? above : below) + 'px';
        const width = el.offsetWidth;
        const left = Math.max(edge, Math.min(box.right - width, W - width - edge));
        el.style.left = Math.round(left) + 'px';
        el.style.top = Math.round(useAbove ? box.top - gap - el.offsetHeight : box.bottom + gap) + 'px';
      }

      function schedulePosition() {
        if (anchor && !frame) frame = requestAnimationFrame(positionPopover);
      }

      function cancelHover() {
        clearTimeout(hoverTimer);
        hoverTimer = null;
      }

      function hidePopover(restore = false) {
        cancelHover();
        const owner = anchor;
        if (owner) owner.setAttribute('aria-expanded', 'false');
        anchor = null;
        pinnedOpen = false;
        if (popoverEl) {
          popoverEl.hidden = true;
          delete popoverEl.dataset.open;
        }
        if (restore && owner?.isConnected && !owner.hidden) owner.focus({ preventScroll: true });
      }

      function openPopover(button, pin) {
        if (!button.__usageState || button.hidden || !button.isConnected) return;
        if (!pin && pinnedOpen) return;
        cancelHover();
        const reset = anchor !== button || view !== button.dataset.view;
        if (anchor && anchor !== button) anchor.setAttribute('aria-expanded', 'false');
        anchor = button;
        view = button.dataset.view;
        pinnedOpen = pin;
        const el = ensurePopover();
        el.hidden = false;
        button.setAttribute('aria-expanded', 'true');
        if (button.dataset.view === 'quota') {
          const ownerFooter = button.closest?.('.agy-composer-footer, [data-agent-composer-root]') || null;
          triggerSilentQuotaRefresh(ownerFooter, Boolean(button.__usageState?.magpieConnected), Boolean(pin));
        }
        renderPopover(button.__usageState, reset || !el.dataset.open);
        el.dataset.open = 'true';
        if (frame) cancelAnimationFrame(frame);
        positionPopover();
        if (pin) el.focus({ preventScroll: true });
      }

      function scheduleClose(button) {
        if (pinnedOpen) return;
        cancelHover();
        if (anchor && button === anchor) hoverTimer = setTimeout(() => hidePopover(), 180);
      }

      function initBadge(kind) {
        const button = document.createElement('button');
        button.className = 'isdou-usage-badge';
        button.type = 'button';
        button.dataset.view = kind;
        button.setAttribute('aria-haspopup', 'dialog');
        button.setAttribute('aria-controls', 'isdou-usage-popover');
        button.setAttribute('aria-expanded', 'false');
        button.addEventListener('pointerenter', (e) => {
          if (e.pointerType !== 'mouse' || pinnedOpen) return;
          cancelHover();
          hoverTimer = setTimeout(() => openPopover(button, false), 160);
        });
        button.addEventListener('pointerleave', () => {
          if (anchor && anchor !== button && !pinnedOpen) {
            cancelHover();
            hoverTimer = setTimeout(() => hidePopover(), 180);
          } else scheduleClose(button);
        });
        button.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (anchor === button && pinnedOpen) hidePopover(true);
          else openPopover(button, true);
        });
        return button;
      }

      function updateBadge(button, state, shown, html, label, tone) {
        button.__usageState = state;
        button.setAttribute('aria-label', label);
        button.hidden = !shown;
        button.dataset.tone = tone;
        if (button.__lastHtml !== html) {
          button.innerHTML = html;
          button.__lastHtml = html;
        }
      }

      function usageReading(label, value) {
        return `<span>${escapeHtml(label)}</span>` + (value ? ` <strong>${escapeHtml(value)}</strong>` : '');
      }

      function initRefreshButton() {
        const button = document.createElement('button');
        button.className = 'isdou-usage-refresh';
        button.type = 'button';
        button.hidden = true;
        button.setAttribute('aria-label', '刷新额度数据');
        button.title = '刷新额度数据';
        button.innerHTML = REFRESH_ICON_SVG;
        button.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const ownerFooter = button.closest?.('.agy-composer-footer, [data-agent-composer-root]') || null;
          triggerManualQuotaRefresh(ownerFooter);
        });
        return button;
      }

      function renderCompactPctHtml(q, pending = false) {
        if (!q) {
          return `<span class="isdou-q-pct is-muted">${pending ? '···' : '--'}</span>`;
        }
        const raw = normalizeQuotaPctLabel(q.fraction, q.pct);
        if (raw.endsWith('%')) {
          const numPart = escapeHtml(raw.slice(0, -1));
          return `<span class="isdou-q-pct">${numPart}<i class="isdou-q-pct-sym">%</i></span>`;
        }
        return `<span class="isdou-q-pct">${escapeHtml(raw)}</span>`;
      }

      function renderProviderChipHtml(chip) {
        return (
          `<span class="isdou-q-chip" data-provider="${escapeHtml(chip.provider)}">` +
          renderProviderIcon(chip.provider, 12) +
          renderCompactPctHtml(chip.q, chip.pending) +
          `</span>`
        );
      }

      function measureQuotaChipBudget(footer, right, showSession, showRefresh) {
        const footerW = footer.getBoundingClientRect().width || footer.clientWidth || 0;
        if (footerW <= 0) return 9999;
        const leftW = footer.firstElementChild?.getBoundingClientRect().width || 0;
        let nativeRightW = 0;
        for (const child of right.children) {
          if (child.classList.contains('isdou-usage-controls')) continue;
          nativeRightW += child.getBoundingClientRect().width || 0;
        }
        const sessionReserve = showSession ? 96 : 0;
        const refreshReserve = showRefresh ? 24 : 0;
        return Math.max(48, footerW - leftW - nativeRightW - sessionReserve - refreshReserve - 26);
      }

      function syncUsage(footer, ctrl, compact) {
        const right = footer.lastElementChild;
        if (!right) return;
        right.querySelectorAll(':scope > .isdou-usage-badge').forEach((el) => el.remove());
        let controls = right.querySelector(':scope > .isdou-usage-controls');
        if (!controls || controls.children.length !== 3) {
          if (controls) controls.remove();
          controls = document.createElement('div');
          controls.className = 'isdou-usage-controls';
          controls.setAttribute('data-ag-i18n-exclude', 'true');
          controls.setAttribute('role', 'group');
          controls.setAttribute('aria-label', '用量');
          ensurePopover();
          controls.append(initBadge('quota'), initRefreshButton(), initBadge('session'));
          right.prepend(controls);
        } else if (right.firstElementChild !== controls) {
          right.prepend(controls);
        }
        const [quotaBtn, refreshBtn, sessionBtn] = controls.children;
        const state = usageState(ctrl, footer);
        if (!footer.closest('[data-testid="side-question-tab-content"]') || footer.contains(document.activeElement)) {
          recordSnapshot(state);
        }
        const { q, dual, officialQ, stats, magpieConnected, magpieGroups, magpieRefreshing, activeMagpieProvider } = state;
        const ctx = contextInfo(stats);
        const fiveH = dual?.fiveHour || null;
        const wk = dual?.weekly || null;
        const agyPrimary = officialQ || fiveH || wk;
        const sessionValue = ctx.label === '—' ? '' : ctx.label;
        const sessionName = ctx.pct !== null ? '上下文已用' : sessionValue ? '上下文' : '会话';

        const externalGroups = magpieConnected
          ? (magpieGroups || []).filter((g) => g.providerKey !== 'antigravity' || !agyPrimary)
          : [];
        const multiProviderStrip = magpieConnected && (externalGroups.length > 0 || magpieRefreshing);

        // A single trigger on narrow footers still provides both pages via the header.
        const hasAnyPrimary = Boolean(q || agyPrimary || multiProviderStrip);
        const showSession = Boolean(stats && (!compact || !hasAnyPrimary));
        const showQuota = !compact || !showSession;
        const ultraCompact = footer.getAttribute('data-isdou-density') === 'ultra';

        let quotaMarkup = '<span>额度</span>';
        let quotaAriaLabel = '模型剩余额度';
        let badgeTone = 'normal';

        if (multiProviderStrip) {
          const chips = [];
          if (agyPrimary) {
            chips.push({
              provider: 'antigravity',
              label: 'Antigravity',
              q: agyPrimary,
              pinned: true,
              active: !activeMagpieProvider,
              urgent: agyPrimary.fraction <= 0.2
            });
          }
          for (const g of externalGroups) {
            chips.push({
              provider: g.providerKey,
              label: g.displayName,
              q: g.primary,
              pending: !g.primary && magpieRefreshing,
              pinned: false,
              active: activeMagpieProvider === g.providerKey,
              urgent: Boolean(g.primary && g.primary.fraction <= 0.2)
            });
          }
          if (chips.length === 0 && magpieRefreshing) {
            chips.push({
              provider: activeMagpieProvider || 'magpie',
              label: 'Magpie',
              q: null,
              pending: true,
              pinned: true,
              active: true,
              urgent: false
            });
          }

          const budgetPx = measureQuotaChipBudget(footer, right, showSession, showQuota);
          const layout = selectVisibleQuotaChips(chips, budgetPx);
          const chipsHtml = layout.visible.map(renderProviderChipHtml).join('');
          let moreHtml = '';
          if (layout.hidden.length > 0) {
            const hiddenSummary = layout.hidden
              .map((c) => `${c.label} ${c.q ? quotaLabel(c.q) : '--'}`)
              .join('，');
            moreHtml = `<span class="isdou-q-more" title="${escapeHtml('其余：' + hiddenSummary)}">+${layout.hidden.length}</span>`;
          }
          quotaMarkup = `<span class="isdou-q-strip">${chipsHtml}${moreHtml}</span>`;
          quotaAriaLabel =
            '剩余额度：' +
            chips.map((c) => `${c.label} ${c.q ? quotaLabel(c.q) : '--'}`).join(' · ');
          quotaBtn.dataset.strip = 'multi';
        } else {
          delete quotaBtn.dataset.strip;
          const agyIcon = renderProviderIcon('antigravity', 12);
          const quotaValue = agyPrimary ? quotaLabel(agyPrimary) : '';
          badgeTone = toneFor(agyPrimary);
          if (fiveH && wk) {
            const val5 = quotaLabel(fiveH);
            const valW = quotaLabel(wk);
            const tone5 = toneFor(fiveH);
            const toneW = toneFor(wk);
            if (ultraCompact) {
              quotaMarkup = agyIcon + `<strong>${escapeHtml(quotaValue)}</strong>`;
            } else if (compact) {
              quotaMarkup =
                agyIcon +
                `<strong data-tone="${tone5}">${escapeHtml(val5)}</strong>` +
                `<span class="isdou-q-sep">/</span>` +
                `<strong data-tone="${toneW}">${escapeHtml(valW)}</strong>`;
            } else {
              quotaMarkup =
                agyIcon +
                `<span class="isdou-q-tag">5h</span><strong data-tone="${tone5}">${escapeHtml(val5)}</strong>` +
                `<span class="isdou-q-sep">·</span>` +
                `<span class="isdou-q-tag">7D</span><strong data-tone="${toneW}">${escapeHtml(valW)}</strong>`;
            }
            quotaAriaLabel = `5小时剩余 ${val5} · 本周剩余 ${valW}`;
          } else if (agyPrimary) {
            quotaMarkup = agyIcon + `<strong>${escapeHtml(quotaValue)}</strong>`;
            quotaAriaLabel = ('模型剩余额度 ' + quotaValue).trim();
          }
        }

        updateBadge(quotaBtn, state, showQuota, quotaMarkup, quotaAriaLabel, badgeTone);
        quotaBtn.title = quotaAriaLabel;
        const showRefresh = Boolean(showQuota && multiProviderStrip);
        refreshBtn.hidden = !showRefresh;
        refreshBtn.classList.toggle('is-refreshing', Boolean(magpieRefreshing));
        updateBadge(sessionBtn, state, showSession, usageReading(sessionName, sessionValue),
          ('会话用量，' + sessionName + ' ' + sessionValue).trim(), contextTone(ctx.pct));
        if (anchor && controls.contains(anchor)) {
          if (anchor.hidden) {
            const replacement = anchor === quotaBtn ? sessionBtn : quotaBtn;
            anchor.setAttribute('aria-expanded', 'false');
            anchor = replacement;
            anchor.setAttribute('aria-expanded', 'true');
          }
          renderPopover(state);
          schedulePosition();
        }
      }

      function tidyModelTriggerLabel(modelBtn, hasEffortSeg, family, restoreOnly = false) {
        if (!modelBtn) return;
        const textNodes = [];
        const walker = document.createTreeWalker(modelBtn, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const t = walker.currentNode;
          if ((t.nodeValue || '').trim()) textNodes.push(t);
        }
        if (textNodes.length === 0) return;

        if (restoreOnly) {
          modelBtn.querySelectorAll('[data-isdou-effort-hidden]').forEach((el) => {
            el.removeAttribute('data-isdou-effort-hidden');
          });
          for (const tn of textNodes) {
            if (tn.__isdouOrigLabel) {
              tn.nodeValue = tn.__isdouOrigLabel;
              delete tn.__isdouOrigLabel;
              delete tn.__isdouShortLabel;
            }
          }
          return;
        }

        if (textNodes.length >= 2) {
          const lastNode = textNodes[textNodes.length - 1];
          const lastTxt = (lastNode.nodeValue || '').trim();
          const lastEffort = normalizeEffortKey(lastTxt);
          if (hasEffortSeg && family && lastEffort) {
            const parentSpan = lastNode.parentElement;
            if (parentSpan && parentSpan !== modelBtn) {
              parentSpan.setAttribute('data-isdou-effort-hidden', 'true');
            }
          } else {
            modelBtn.querySelectorAll('[data-isdou-effort-hidden]').forEach((el) => {
              el.removeAttribute('data-isdou-effort-hidden');
            });
            // 例如 Orchestrator 下第二个节点为 "Gemini 4 Carbon Medium"，同样精简前缀
            for (let i = 1; i < textNodes.length; i++) {
              const tn = textNodes[i];
              const rawSec = tn.nodeValue || '';
              const srcSec = rawSec !== tn.__isdouShortLabel ? rawSec : tn.__isdouOrigLabel || rawSec;
              let cleanSec = formatCompactModelDisplay(srcSec);
              if (hasEffortSeg) {
                cleanSec = cleanSec.replace(EFFORT_RE, '').trim();
              }
              if (cleanSec && cleanSec !== rawSec) {
                if (rawSec !== tn.__isdouShortLabel) {
                  tn.__isdouOrigLabel = rawSec;
                }
                tn.__isdouShortLabel = cleanSec;
                tn.nodeValue = cleanSec;
              }
            }
          }
        } else {
          modelBtn.querySelectorAll('[data-isdou-effort-hidden]').forEach((el) => {
            el.removeAttribute('data-isdou-effort-hidden');
          });
        }

        const primaryNode = textNodes[0];
        const rawCur = primaryNode.nodeValue || '';
        const sourceText = rawCur !== primaryNode.__isdouShortLabel ? rawCur : primaryNode.__isdouOrigLabel || rawCur;
        const baseName =
          hasEffortSeg && family && textNodes.length === 1 ? family : sourceText;
        const trailingSpace = textNodes.length >= 2 && /\s$/.test(sourceText) ? ' ' : '';
        const shortLabel = formatCompactModelDisplay(baseName) + trailingSpace;

        if (shortLabel) {
          if (rawCur !== primaryNode.__isdouShortLabel) {
            primaryNode.__isdouOrigLabel = rawCur;
          }
          primaryNode.__isdouShortLabel = shortLabel;
          if (primaryNode.nodeValue !== shortLabel) {
            primaryNode.nodeValue = shortLabel;
          }
        }
      }

      function syncSingleFooter(footer) {
        if (!footer || !document.body.contains(footer)) return;
        const modelBtn = footer.querySelector('[data-testid="model-selector-trigger"]');
        if (!modelBtn) return;

        if (footerRo && !observedFooters.has(footer)) {
          observedFooters.add(footer);
          try {
            footerRo.observe(footer);
          } catch {}
        }

        const footerW = footer.getBoundingClientRect().width || footer.clientWidth || 0;
        const hasPerm = Boolean(footer.querySelector('[data-testid="permissions-selector-trigger"]'));
        // 有权限按钮时（主栏）需要更宽松的阈值才会展开 4 档全称；无权限按钮时（Side Question）500px 即可展开
        const wideEffortThreshold = hasPerm ? 640 : 480;
        const wideUsageThreshold = hasPerm ? 670 : 510;
        const compactEffort = footerW > 0 && footerW < wideEffortThreshold;
        const compactUsage = footerW > 0 && footerW < wideUsageThreshold;
        const ultraCompact = footerW > 0 && footerW < 470;
        footer.setAttribute('data-isdou-density', ultraCompact ? 'ultra' : compactEffort ? 'compact' : 'wide');

        const ctrl = readModelFiberController(modelBtn);
        const sel = ctrl?.selectedModel || null;
        const { family, effort } = splitModelFamilyAndEffort(sel?.label || modelBtn.innerText || '');

        const leftGroup = footer.firstElementChild;
        if (!leftGroup) return;
        let modelSlot = modelBtn;
        while (modelSlot && modelSlot.parentElement && modelSlot.parentElement !== leftGroup) {
          modelSlot = modelSlot.parentElement;
        }
        const anchorNode = modelSlot && modelSlot.parentElement === leftGroup ? modelSlot : modelBtn;

        // 1. 外置 Thinking Effort 控制器（宽屏平铺全档位 / 窄屏自动收为紧凑单钮点击循环切档）
        let segEl = footer.querySelector('.isdou-effort-seg');
        const siblingTiers = [];
        if (ctrl && family) {
          const byEffort = new Map();
          for (const opt of ctrl.modelOptions) {
            if (!opt || opt.disabled) continue;
            const parsed = splitModelFamilyAndEffort(opt.label);
            if (parsed.family === family && parsed.effort && !byEffort.has(parsed.effort)) {
              byEffort.set(parsed.effort, opt);
            }
          }
          for (const k of EFFORT_ORDER) {
            if (byEffort.has(k)) {
              siblingTiers.push({ effort: k, label: EFFORT_LABELS[k], option: byEffort.get(k) });
            }
          }
        }

        if (siblingTiers.length >= 2) {
          if (!segEl) {
            segEl = document.createElement('div');
            segEl.className = 'isdou-effort-seg';
            segEl.setAttribute('role', 'group');
            segEl.setAttribute('aria-label', '推理强度档位');
            anchorNode.insertAdjacentElement('afterend', segEl);
          } else if (segEl.parentElement !== anchorNode.parentElement || segEl.previousElementSibling !== anchorNode) {
            anchorNode.insertAdjacentElement('afterend', segEl);
          }

          if (compactEffort) {
            const curIdx = Math.max(0, siblingTiers.findIndex((t) => t.effort === effort));
            const curItem = siblingTiers[curIdx] || siblingTiers[0];
            const nextItem = siblingTiers[(curIdx + 1) % siblingTiers.length];
            const sig = `compact:${curItem.effort}`;
            if (segEl.getAttribute('data-sig') !== sig) {
              segEl.setAttribute('data-sig', sig);
              segEl.innerHTML = '';
              const cyc = document.createElement('button');
              cyc.type = 'button';
              cyc.className = 'isdou-effort-btn isdou-effort-cycler';
              cyc.setAttribute('data-active', 'true');
              cyc.textContent = curItem.label;
              cyc.title = `推理强度：${curItem.label}（点击切换为 ${nextItem.label}）`;
              cyc.addEventListener('click', (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                try {
                  ctrl.setSelectedModel(nextItem.option);
                } catch {}
                setTimeout(syncAllFooters, 30);
              });
              segEl.appendChild(cyc);
            }
          } else {
            const sig = 'wide:' + siblingTiers.map((t) => `${t.effort}:${t.effort === effort ? 1 : 0}`).join('|');
            if (segEl.getAttribute('data-sig') !== sig) {
              segEl.setAttribute('data-sig', sig);
              segEl.innerHTML = '';
              for (const item of siblingTiers) {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'isdou-effort-btn';
                b.textContent = item.label;
                b.title = `切换推理强度：${item.option.label}`;
                if (item.effort === effort) b.setAttribute('data-active', 'true');
                b.addEventListener('click', (ev) => {
                  ev.preventDefault();
                  ev.stopPropagation();
                  try {
                    ctrl.setSelectedModel(item.option);
                  } catch {}
                  setTimeout(syncAllFooters, 30);
                });
                segEl.appendChild(b);
              }
            }
          }
          segEl.hidden = false;
          tidyModelTriggerLabel(modelBtn, true, family);
        } else {
          if (segEl) segEl.hidden = true;
          tidyModelTriggerLabel(modelBtn, false, family);
        }

        syncUsage(footer, ctrl, compactUsage);
      }

      function syncAllFooters() {
        if (disposed) return;
        const footers = document.querySelectorAll('.agy-composer-footer, [data-agent-composer-root]');
        for (const f of observedFooters) {
          if (!f.isConnected) {
            footerRo?.unobserve(f);
            observedFooters.delete(f);
          }
        }
        if (anchor && !anchor.isConnected) hidePopover();
        for (const f of footers) {
          const model = f.querySelector('[data-testid="model-selector-trigger"]');
          if (model?.closest('.agy-composer-footer, [data-agent-composer-root]') === f) syncSingleFooter(f);
        }
      }

      function scheduleSync(delay = 80) {
        if (disposed || syncTimer) return;
        syncTimer = setTimeout(() => {
          syncTimer = null;
          syncAllFooters();
        }, delay);
      }

      function onDocPointerDown(e) {
        if (popoverEl?.contains(e.target) || e.target.closest?.('.isdou-usage-badge, .isdou-usage-refresh')) return;
        hidePopover();
      }

      function onDocFocusIn(e) {
        if (anchor && e.target !== anchor && !popoverEl.contains(e.target)) hidePopover();
      }

      function onDocKeyDown(e) {
        if (!anchor) return;
        if (e.key === 'Escape') {
          const restore = popoverEl.contains(document.activeElement);
          hidePopover(restore);
          e.preventDefault();
          e.stopPropagation();
        } else if (e.key === 'Tab' && popoverEl.contains(document.activeElement)) {
          const stops = [...popoverEl.querySelectorAll('button, summary')].filter((n) => n.getClientRects().length);
          const active = document.activeElement;
          if (e.shiftKey && (active === stops[0] || active === popoverEl)) {
            e.preventDefault();
            hidePopover(true);
          } else if (!e.shiftKey && (!stops.length || active === stops.at(-1))) {
            // Let native Tab advance from the owning footer button.
            hidePopover(true);
          }
        }
      }

      if (typeof ResizeObserver !== 'undefined') {
        footerRo = new ResizeObserver(() => scheduleSync(40));
      }

      const obs =
        typeof MutationObserver !== 'undefined'
          ? new MutationObserver(() => scheduleSync(90))
          : null;
      if (obs && document.body) {
        obs.observe(document.body, { childList: true, subtree: true, characterData: true });
      }
      function onAccountSwitched() {
        quotaSummaryState.fetchedAt = 0;
        triggerSilentQuotaRefresh(null, lastKnownMagpieConnected, true);
        scheduleSync(40);
      }

      function onAccountSnapshotsUpdated() {
        if (popoverEl && !popoverEl.hidden && view === 'accounts' && anchor?.__usageState) {
          renderPopover(anchor.__usageState);
        }
      }

      function onVisibilityOrFocus() {
        if (typeof document !== 'undefined' && document.hidden) return;
        const now = Date.now();
        if (now - lastFocusRefreshAt < 3000) return;
        lastFocusRefreshAt = now;
        triggerSilentQuotaRefresh(null, lastKnownMagpieConnected, false);
        scheduleSync(40);
      }

      const pollId = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        syncAllFooters();
      }, 1800);
      window.addEventListener('resize', schedulePosition);
      window.addEventListener('focus', onVisibilityOrFocus);
      document.addEventListener('visibilitychange', onVisibilityOrFocus);
      document.addEventListener('scroll', schedulePosition, true);
      document.addEventListener('focusin', onDocFocusIn, true);
      document.addEventListener('pointerdown', onDocPointerDown, true);
      document.addEventListener('keydown', onDocKeyDown, true);
      window.addEventListener('isdou:account-switched', onAccountSwitched);
      window.addEventListener('isdou:account-snapshots-updated', onAccountSnapshotsUpdated);

      syncAllFooters();

      window.__ag_cleanup_fns.push(() => {
        disposed = true;
        clearInterval(pollId);
        clearPostTurnTimers();
        magpiePendingRequests.clear();
        delete window.__ag_on_magpie_quota_response;
        if (syncTimer) clearTimeout(syncTimer);
        if (hoverTimer) clearTimeout(hoverTimer);
        if (footerRo) footerRo.disconnect();
        if (obs) obs.disconnect();
        if (frame) cancelAnimationFrame(frame);
        window.removeEventListener('resize', schedulePosition);
        window.removeEventListener('focus', onVisibilityOrFocus);
        document.removeEventListener('visibilitychange', onVisibilityOrFocus);
        document.removeEventListener('scroll', schedulePosition, true);
        document.removeEventListener('focusin', onDocFocusIn, true);
        document.removeEventListener('pointerdown', onDocPointerDown, true);
        document.removeEventListener('keydown', onDocKeyDown, true);
        window.removeEventListener('isdou:account-switched', onAccountSwitched);
        window.removeEventListener('isdou:account-snapshots-updated', onAccountSnapshotsUpdated);
        document.querySelectorAll('.isdou-effort-seg, .isdou-usage-controls').forEach((el) => el.remove());
        if (popoverEl) popoverEl.remove();
        document.querySelectorAll('[data-testid="model-selector-trigger"]').forEach((btn) => {
          tidyModelTriggerLabel(btn, false, '', true);
        });
      });
    })();
  }
