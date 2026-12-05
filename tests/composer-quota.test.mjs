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
    `${head}\nthis.__exports = { parseQuotaSummaryGroups, parseMagpieQuotaResponse, findPoolForSelectedModel, resolveDualWindowQuota, normalizeQuotaPctLabel };`,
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
