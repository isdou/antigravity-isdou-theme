import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

function loadComposerQuotaHelpers() {
  const src = fs.readFileSync(path.join(ROOT_DIR, 'core/runtime/65-composer-bar.js'), 'utf8');
  const cut = src.indexOf('if (!IS_SWARM_PLUGIN_FRAME');
  assert.ok(cut > 0, '未找到 65-composer-bar 运行时入口边界');
  const head = src.slice(0, cut);
  const sandbox = {};
  vm.runInNewContext(
    `${head}\nthis.__exports = { parseQuotaSummaryGroups, parseMagpieQuotaResponse, groupMagpieQuotaProviders, detectMagpieModelIntegration, selectVisibleQuotaChips, findPoolForSelectedModel, resolveDualWindowQuota, normalizeQuotaPctLabel, pickLatestReduxQuotaSummary, invokeQuotaSummaryClient, hasDueQuotaReset };`,
    sandbox
  );
  return sandbox.__exports;
}

test('parseMagpieQuotaResponse maps provider quota windows and reset dates', () => {
  const { parseMagpieQuotaResponse } = loadComposerQuotaHelpers();
  const pools = parseMagpieQuotaResponse({
    data: [{
      provider: 'codex',
      name: 'ChatGPT',
      plan: 'team',
      user: 'team@example.com · Team',
      windows: [
        { name: '5 hours', remaining: 74, resetsAt: '2026-12-05T22:49:35+08:00' },
        { name: '7 days', remaining: 65, resetsAt: '2026-12-10T15:38:25+08:00' }
      ]
    }]
  });
  assert.equal(pools.length, 1);
  assert.equal(pools[0].name, 'ChatGPT · team · team@example.com · Team');
  assert.equal(pools[0].fiveHour.pct, 74);
  assert.equal(pools[0].weekly.pct, 65);
  assert.equal(pools[0].fiveHour.resetSec, 1796482175);
  assert.equal(pools[0].weekly.resetSec, 1796888305);
});

test('parseMagpieQuotaResponse ignores non-quota On-demand usage windows', () => {
  const { parseMagpieQuotaResponse } = loadComposerQuotaHelpers();
  const pools = parseMagpieQuotaResponse({
    data: [{
      provider: 'cursor',
      name: 'Cursor',
      plan: 'Premium',
      windows: [
        { name: 'Weekly', remaining: 22.12, resetsAt: '2026-12-09T05:02:35.118Z' },
        { name: 'Grok Bot', remaining: 22.12, resetsAt: '2026-12-09T05:02:35.118Z' },
        { name: 'On-demand', remaining: 100, resetsAt: '2026-12-09T05:02:35.118Z' }
      ]
    }]
  });
  assert.equal(pools.length, 1);
  assert.equal(pools[0].weekly.pct, 22);
  assert.deepEqual(Array.from(pools[0].extraBuckets, (bucket) => bucket.label), ['Grok Bot']);
  assert.equal(pools[0].bottleneck.pct, 22);
});

test('findPoolForSelectedModel prefers Antigravity or matching model family over unrelated first Magpie pool', () => {
  const { parseMagpieQuotaResponse, findPoolForSelectedModel } = loadComposerQuotaHelpers();
  const pools = parseMagpieQuotaResponse({
    data: [
      {
        provider: 'cursor',
        name: 'Cursor',
        windows: [{ name: 'Weekly', remaining: 22 }]
      },
      {
        provider: 'claude',
        name: 'Claude',
        windows: [{ name: '5 hours', remaining: 61 }]
      },
      {
        provider: 'antigravity',
        name: 'Antigravity',
        windows: [{ name: '5 hours', remaining: 88 }]
      }
    ]
  });
  assert.equal(findPoolForSelectedModel(pools, 'Gemini 4 Carbon Medium')?.rawName, 'Magpie:antigravity');

  const nonAgyPools = pools.slice(0, 2);
  assert.equal(findPoolForSelectedModel(nonAgyPools, 'Claude Sonnet 4.6')?.rawName, 'Magpie:claude');
});

test('parseQuotaSummaryGroups parses 5h and weekly buckets from RetrieveUserQuotaSummary response', () => {
  const { parseQuotaSummaryGroups, normalizeQuotaPctLabel } = loadComposerQuotaHelpers();

  const pools = parseQuotaSummaryGroups({
    response: {
      groups: [
        {
          displayName: 'Gemini Models',
          description: 'Models within this group: Gemini 4 Neon, Orchestrator (Neon), Gemini 3.8 Flash',
          buckets: [
            {
              bucketId: 'gemini-weekly',
              displayName: 'Weekly Limit Remaining',
              window: 'weekly',
              remaining: { case: 'remainingFraction', value: 0.556949 },
              disabled: false,
              resetTime: { seconds: '1796364386', nanos: 0 }
            },
            {
              bucketId: 'gemini-5h',
              displayName: 'Five Hour Limit Remaining',
              window: '5h',
              remaining: { case: 'remainingFraction', value: 0.75297564 },
              disabled: false,
              resetTime: { seconds: '1795964990', nanos: 0 }
            }
          ]
        },
        {
          displayName: 'Claude and GPT models',
          description: 'Models within this group: Claude Opus 5.5, Claude Sonnet 5.5, GPT-OSS 120B',
          buckets: [
            {
              bucketId: '3p-weekly',
              window: 'weekly',
              remaining: { case: 'remainingFraction', value: 0.002 },
              disabled: false
            },
            {
              bucketId: '3p-5h',
              window: '5h',
              remaining: { case: 'remainingFraction', value: 0.997 },
              disabled: false
            }
          ]
        }
      ]
    }
  });

  assert.equal(pools.length, 2);
  assert.equal(pools[0].name, 'Gemini 模型池');
  assert.equal(pools[0].fiveHour.pct, 75);
  assert.equal(pools[0].fiveHour.resetSec, 1795964990);
  assert.equal(pools[0].weekly.pct, 56);
  assert.equal(pools[0].weekly.resetSec, 1796364386);
  assert.equal(pools[0].bottleneck.key, 'weekly');
  assert.deepEqual(Array.from(pools[0].models), ['Gemini 4 Neon', 'Orchestrator (Neon)', 'Gemini 3.8 Flash']);

  assert.equal(pools[1].name, 'Claude / GPT 模型池');
  assert.equal(normalizeQuotaPctLabel(pools[1].weekly.fraction, pools[1].weekly.pct), '<1%');
  assert.equal(normalizeQuotaPctLabel(pools[1].fiveHour.fraction, pools[1].fiveHour.pct), '>99%');
});

test('findPoolForSelectedModel and resolveDualWindowQuota match active pool including Orchestrator aliases', () => {
  const { parseQuotaSummaryGroups, findPoolForSelectedModel, resolveDualWindowQuota } = loadComposerQuotaHelpers();

  const pools = parseQuotaSummaryGroups({
    groups: [
      {
        displayName: 'Gemini Models',
        description: 'Models within this group: Gemini 4 Neon, Gemini 4 Hydrogen, Gemini 3.8 Flash',
        buckets: [
          { bucketId: 'gemini-weekly', window: 'weekly', remainingFraction: 0.56 },
          { bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.75 }
        ]
      },
      {
        displayName: 'Claude and GPT models',
        description: 'Models within this group: Claude Opus 5.5, Claude Sonnet 5.5, GPT-OSS 120B',
        buckets: [
          { bucketId: '3p-weekly', window: 'weekly', remainingFraction: 0.8 },
          { bucketId: '3p-5h', window: '5h', remainingFraction: 0.95 }
        ]
      }
    ]
  });

  assert.equal(findPoolForSelectedModel(pools, { label: 'Orchestrator (Neon)' })?.rawName, 'Gemini Models');
  assert.equal(findPoolForSelectedModel(pools, { label: 'Gemini 4 Hydrogen (High)' })?.rawName, 'Gemini Models');
  assert.equal(findPoolForSelectedModel(pools, { label: 'Claude Opus 5.5 (Thinking)' })?.rawName, 'Claude and GPT models');

  const dualClaude = resolveDualWindowQuota(pools, { label: 'Claude Sonnet 5.5 (Medium)' });
  assert.equal(dualClaude.fiveHour.pct, 95);
  assert.equal(dualClaude.weekly.pct, 80);
  assert.equal(dualClaude.primary.pct, 80);

  const fallback = resolveDualWindowQuota([], { label: 'Gemini 4 Neon' }, { fraction: 0.4, pct: 40, resetSec: 0 });
  assert.equal(fallback.fiveHour, null);
  assert.equal(fallback.weekly, null);
  assert.equal(fallback.primary.pct, 40);
});

test('detectMagpieModelIntegration only enables Magpie when magpie/* models exist in model lists', () => {
  const { detectMagpieModelIntegration } = loadComposerQuotaHelpers();

  const officialOnly = detectMagpieModelIntegration({
    selectedModel: { modelId: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
    modelOptions: [
      { modelId: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
      { modelId: 'claude-opus-5-5-medium', label: 'Claude Opus 5.5 (Medium)' }
    ]
  });
  assert.equal(officialOnly.connected, false);
  assert.deepEqual(Array.from(officialOnly.configuredProviders), []);
  assert.equal(officialOnly.activeProvider, '');

  const withMagpie = detectMagpieModelIntegration({
    selectedModel: { modelId: 'magpie/copilot/claude-opus-4-6:high', label: 'magpie/copilot/claude-opus-4-6:high' },
    modelOptions: [
      { modelId: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
      { modelId: 'magpie/copilot/claude-opus-4-6:low', label: 'magpie/copilot/claude-opus-4-6:low' },
      { modelId: 'magpie/copilot/claude-opus-4-6:high', label: 'magpie/copilot/claude-opus-4-6:high' },
      { modelId: 'magpie/grok/grok-4.7', label: 'magpie/grok/grok-4.7' },
      { modelId: 'magpie/trae-cn/Doubao-Seed-2.0-Code', label: 'magpie/trae-cn/Doubao-Seed-2.0-Code' }
    ]
  });
  assert.equal(withMagpie.connected, true);
  assert.equal(withMagpie.activeProvider, 'copilot');
  assert.deepEqual(Array.from(withMagpie.configuredProviders), ['copilot', 'grok', 'trae']);

  const groupedProviderObjects = detectMagpieModelIntegration({
    selectedModel: { provider: 'magpie', model: 'codex/gpt-6-luna', label: 'GPT-6-Luna · ChatGPT' },
    extraLists: [
      [
        {
          label: 'magpie',
          options: [
            { model: 'codex/gpt-6-luna', label: 'GPT-6-Luna · ChatGPT' },
            { model: 'workbuddy/auto', label: 'Auto · WorkBuddy' }
          ]
        }
      ]
    ]
  });
  assert.equal(groupedProviderObjects.connected, true);
  assert.equal(groupedProviderObjects.activeProvider, 'codex');
  assert.deepEqual(Array.from(groupedProviderObjects.configuredProviders), ['codex', 'workbuddy']);
});

test('groupMagpieQuotaProviders deduplicates multi-account providers, picks active account, and filters by configured models', () => {
  const { groupMagpieQuotaProviders } = loadComposerQuotaHelpers();

  const rawPayload = {
    data: [
      {
        provider: 'grok',
        name: 'Grok',
        user: 'older@example.com',
        windows: [{ name: '7 days', remaining: 0 }],
        lastServedAt: '2026-12-01T10:00:00Z'
      },
      {
        provider: 'grok',
        name: 'Grok',
        user: 'newer@example.com',
        windows: [{ name: '7 days', remaining: 35 }],
        lastServedAt: '2026-12-05T10:00:00Z'
      },
      {
        provider: 'workbuddy',
        name: 'WorkBuddy',
        plan: 'Free',
        user: 'expired-user',
        windows: [],
        error: 'WorkBuddy refused this account sign-in (401)'
      },
      {
        provider: 'workbuddy',
        name: 'WorkBuddy',
        plan: 'Enterprise',
        user: 'corp-user',
        last: true,
        windows: [{ name: 'Credits', remaining: 97.1 }]
      },
      {
        provider: 'trae-cn',
        name: 'Trae CN',
        user: 'trae-user',
        windows: [{ name: 'Credits', remaining: 100 }]
      }
    ]
  };

  const filtered = groupMagpieQuotaProviders(rawPayload, ['grok', 'workbuddy']);
  assert.equal(filtered.length, 2);
  assert.equal(filtered[0].providerKey, 'grok');
  assert.equal(filtered[0].user, 'newer@example.com');
  assert.equal(filtered[0].primary.pct, 35);
  assert.equal(filtered[0].secondaryAccounts.length, 1);

  assert.equal(filtered[1].providerKey, 'workbuddy');
  assert.equal(filtered[1].plan, 'Enterprise');
  assert.equal(filtered[1].primary.pct, 97);
  assert.equal(filtered[1].secondaryAccounts.length, 1);
  assert.ok(filtered[1].secondaryAccounts[0].error.includes('401'));

  const allGroups = groupMagpieQuotaProviders(rawPayload, []);
  assert.equal(allGroups.length, 3);
});

test('selectVisibleQuotaChips adapts from full unit strip to +N overflow preserving pinned and urgent chips', () => {
  const { selectVisibleQuotaChips } = loadComposerQuotaHelpers();

  const chips = [
    { provider: 'antigravity', label: 'Antigravity', q: { pct: 60, fraction: 0.6 }, pinned: true, active: false, urgent: false },
    { provider: 'codex', label: 'ChatGPT', q: { pct: 92, fraction: 0.92 }, pinned: false, active: false, urgent: false },
    { provider: 'workbuddy', label: 'WorkBuddy', q: { pct: 97, fraction: 0.97 }, pinned: false, active: false, urgent: false },
    { provider: 'grok', label: 'Grok', q: { pct: 0, fraction: 0 }, pinned: false, active: false, urgent: true }
  ];

  const wide = selectVisibleQuotaChips(chips, 320);
  assert.equal(wide.showUnitLabel, true);
  assert.equal(wide.visible.length, 4);
  assert.equal(wide.hidden.length, 0);

  const medium = selectVisibleQuotaChips(chips, 220);
  assert.equal(medium.showUnitLabel, false);
  assert.equal(medium.visible.length, 4);
  assert.equal(medium.hidden.length, 0);

  const tight = selectVisibleQuotaChips(chips, 150);
  assert.equal(tight.showUnitLabel, false);
  assert.deepEqual(
    Array.from(tight.visible, (c) => c.provider),
    ['antigravity', 'grok']
  );
  assert.equal(tight.hidden.length, 2);
});

test('pickLatestReduxQuotaSummary selects the newest fulfilled query by fulfilledTimeStamp', () => {
  const { pickLatestReduxQuotaSummary } = loadComposerQuotaHelpers();
  const result = pickLatestReduxQuotaSummary({
    older: {
      status: 'fulfilled',
      fulfilledTimeStamp: 1000,
      data: {
        groups: [
          {
            displayName: 'Gemini Models',
            buckets: [{ bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.82 }]
          }
        ]
      }
    },
    pendingOne: {
      status: 'pending',
      fulfilledTimeStamp: 9999,
      data: null
    },
    newest: {
      status: 'fulfilled',
      fulfilledTimeStamp: 2500,
      data: {
        groups: [
          {
            displayName: 'Gemini Models',
            buckets: [{ bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.64 }]
          }
        ]
      }
    }
  });

  assert.equal(result.fulfilledAt, 2500);
  assert.equal(result.pools.length, 1);
  assert.equal(result.pools[0].fiveHour.pct, 64);
});

test('hasDueQuotaReset detects expired reset timestamps only on non-full active buckets', () => {
  const { hasDueQuotaReset } = loadComposerQuotaHelpers();

  const futureOnly = [
    {
      fiveHour: { fraction: 0.4, resetSec: 2000, disabled: false },
      weekly: { fraction: 0.8, resetSec: 5000, disabled: false },
      extraBuckets: []
    }
  ];
  assert.equal(hasDueQuotaReset(futureOnly, [], 1500), false);

  const dueOfficial = [
    {
      fiveHour: { fraction: 0.0, resetSec: 1200, disabled: false },
      weekly: { fraction: 0.8, resetSec: 5000, disabled: false },
      extraBuckets: []
    }
  ];
  assert.equal(hasDueQuotaReset(dueOfficial, [], 1500), true);

  const fullAlready = [
    {
      fiveHour: { fraction: 1, resetSec: 1200, disabled: false },
      weekly: null,
      extraBuckets: []
    }
  ];
  assert.equal(hasDueQuotaReset(fullAlready, [], 1500), false);

  const dueMagpie = [
    {
      fiveHour: null,
      weekly: { fraction: 0.25, resetSec: 1499, disabled: false },
      extraBuckets: []
    }
  ];
  assert.equal(hasDueQuotaReset([], dueMagpie, 1500), true);
});

test('pickLatestReduxQuotaSummary prefers matching WSL/remote scope entry when preferredScope is provided', () => {
  const { pickLatestReduxQuotaSummary } = loadComposerQuotaHelpers();
  const queries = {
    all: {
      status: 'fulfilled',
      fulfilledTimeStamp: 5000,
      data: {
        groups: [
          {
            displayName: 'Gemini Models',
            buckets: [{ bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.9 }]
          }
        ]
      }
    },
    'scope:wsl-ubuntu': {
      status: 'fulfilled',
      fulfilledTimeStamp: 4200,
      data: {
        groups: [
          {
            displayName: 'Gemini Models',
            buckets: [{ bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.45 }]
          }
        ]
      }
    }
  };

  const scoped = pickLatestReduxQuotaSummary(queries, 'wsl-ubuntu');
  assert.equal(scoped.fulfilledAt, 4200);
  assert.equal(scoped.pools[0].fiveHour.pct, 45);

  const fallbackAll = pickLatestReduxQuotaSummary(queries, 'unknown-scope');
  assert.equal(fallbackAll.fulfilledAt, 5000);
  assert.equal(fallbackAll.pools[0].fiveHour.pct, 90);
});

test('invokeQuotaSummaryClient supports Antigravity 2.39.0 cloudCodeService boolean signature, scope fallback, and legacy lsClient fallback', async () => {
  const { invokeQuotaSummaryClient } = loadComposerQuotaHelpers();

  const calls = [];
  const sampleResp = {
    response: {
      groups: [
        {
          displayName: 'Claude and GPT models',
          buckets: [{ bucketId: '3p-5h', window: '5h', remainingFraction: 0.77 }]
        }
      ]
    }
  };

  const resp239 = await invokeQuotaSummaryClient(
    {
      cloudCodeService: {
        retrieveUserQuotaSummary: async (force, scope) => {
          calls.push(['ccs', force, scope]);
          if (scope === 'wsl-empty') return { response: { groups: [] } };
          return sampleResp;
        }
      }
    },
    { forceRefresh: true, scope: 'wsl-empty' }
  );
  assert.equal(resp239, sampleResp);
  assert.deepEqual(calls, [
    ['ccs', true, 'wsl-empty'],
    ['ccs', true, undefined]
  ]);

  const legacyCalls = [];
  const respLegacy = await invokeQuotaSummaryClient(
    {
      client: {
        retrieveUserQuotaSummary: async (req) => {
          legacyCalls.push(req);
          if (req && req.forceRefresh) throw new Error('legacy strict schema');
          return sampleResp;
        }
      }
    },
    { forceRefresh: true }
  );
  assert.equal(respLegacy, sampleResp);
  assert.deepEqual(JSON.parse(JSON.stringify(legacyCalls)), [{ forceRefresh: true }, {}]);
});
