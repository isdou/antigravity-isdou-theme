import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');
const MIGRATION_SQL = fs
  .readdirSync(MIGRATIONS_DIR)
  .filter((name) => name.endsWith('.sql'))
  .sort()
  .map((name) => fs.readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8'))
  .join('\n');

/**
 * 基于 Node 22 原生 node:sqlite 模拟 Cloudflare D1 绑定接口，
 * 直接验证 migrations/0001_init.sql 建表与全部 SQL 聚合查询。
 */
function createMockD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(MIGRATION_SQL);

  function wrapStatement(sql, params = []) {
    return {
      bind(...args) {
        return wrapStatement(sql, args);
      },
      async run() {
        const res = sqlite.prepare(sql).run(...params);
        return { success: true, meta: { changes: res.changes } };
      },
      async first() {
        const row = sqlite.prepare(sql).get(...params);
        return row ?? null;
      },
      async all() {
        const results = sqlite.prepare(sql).all(...params);
        return { success: true, results };
      }
    };
  }

  return {
    prepare(sql) {
      return wrapStatement(sql);
    },
    async batch(statements) {
      const out = [];
      sqlite.exec('BEGIN');
      try {
        for (const stmt of statements) {
          out.push(await stmt.run());
        }
        sqlite.exec('COMMIT');
        return out;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
    close() {
      sqlite.close();
    }
  };
}

function createCtx() {
  const pending = [];
  return {
    waitUntil(promise) {
      pending.push(Promise.resolve(promise));
    },
    async flush() {
      await Promise.all(pending.splice(0));
    }
  };
}

test('updates.isdou.dev Worker 端到端测试（缓存、资产流式透传、去重统计与鉴权）', async (t) => {
  const db = createMockD1();
  t.after(() => db.close());

  const env = {
    GITHUB_REPO: 'isdou/antigravity-isdou-theme',
    PUBLIC_BASE_URL: 'https://updates.isdou.dev',
    CACHE_TTL_SECONDS: '300',
    ASSET_CACHE_TTL_SECONDS: '86400',
    STATS_TOKEN: 'super-secret-token-for-test',
    HASH_SALT: 'unit-test-salt',
    STATS_DB: db
  };

  const originalFetch = globalThis.fetch;
  let githubLatestCalls = 0;
  let githubAssetCalls = 0;

  globalThis.fetch = async (url) => {
    const href = String(url);
    if (href.includes('/releases/latest')) {
      githubLatestCalls++;
      return new Response(
        JSON.stringify({
          tag_name: 'v0.3.0',
          name: 'v0.3.0',
          draft: false,
          prerelease: false,
          published_at: '2026-11-26T13:55:32Z',
          html_url: 'https://github.com/isdou/antigravity-isdou-theme/releases/tag/v0.3.0',
          assets: [
            {
              name: 'theme-update.json',
              state: 'uploaded',
              size: 1234,
              digest: 'sha256:' + 'a'.repeat(64),
              browser_download_url: 'https://github.com/isdou/antigravity-isdou-theme/releases/download/v0.3.0/theme-update.json'
            },
            {
              name: 'antigravity-isdou-theme-v0.3.0.zip',
              state: 'uploaded',
              size: 256000,
              digest: 'sha256:' + 'b'.repeat(64),
              browser_download_url: 'https://github.com/isdou/antigravity-isdou-theme/releases/download/v0.3.0/antigravity-isdou-theme-v0.3.0.zip'
            },
            {
              name: 'untrusted-extra.exe',
              state: 'uploaded',
              size: 999,
              browser_download_url: 'https://evil.example/untrusted-extra.exe'
            }
          ]
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (href.includes('/releases/download/v0.3.0/theme-update.json')) {
      githubAssetCalls++;
      return new Response(JSON.stringify({ schema: 1, version: '0.3.0' }), {
        status: 200,
        headers: { 'content-type': 'application/json', 'content-length': '31' }
      });
    }
    if (href.includes('/releases/download/v0.3.0/antigravity-isdou-theme-v0.3.0.zip')) {
      githubAssetCalls++;
      return new Response(new Uint8Array([80, 75, 3, 4]), {
        status: 200,
        headers: { 'content-type': 'application/zip', 'content-length': '4' }
      });
    }
    return new Response('not found', { status: 404 });
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  // 1. 健康检查
  {
    const ctx = createCtx();
    const res = await worker.fetch(new Request('https://updates.isdou.dev/health'), env, ctx);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
  }

  // 2. latest.json 过滤非白名单资产、重写下载地址，并按 cid 正确去重统计
  {
    const ctx = createCtx();
    const req1 = new Request(
      'https://updates.isdou.dev/antigravity-theme/latest.json?v=0.3.0&os=darwin&arch=arm64&cid=client-alpha-0001&ref=awesome&lang=en'
    );
    const res1 = await worker.fetch(req1, env, ctx);
    await ctx.flush();
    assert.equal(res1.status, 200);
    const payload = await res1.json();
    assert.equal(payload.tag_name, 'v0.3.0');
    assert.equal(payload.assets.length, 2, '应剔除非白名单资产 untrusted-extra.exe');
    assert.equal(
      payload.assets[0].browser_download_url,
      'https://updates.isdou.dev/antigravity-theme/releases/v0.3.0/theme-update.json'
    );

    // 同一个客户端当日二次检查应去重（DAU 仍为 1）
    const req2 = new Request(
      'https://updates.isdou.dev/antigravity-theme/latest.json?v=0.3.0&os=darwin&arch=arm64&cid=client-alpha-0001&ref=awesome&lang=en'
    );
    await worker.fetch(req2, env, ctx);

    // 第二个 Windows 客户端
    const req3 = new Request(
      'https://updates.isdou.dev/antigravity-theme/latest.json?v=0.2.0&os=win32&arch=x64&cid=client-beta-0002&ref=github&lang=zh'
    );
    await worker.fetch(req3, env, ctx);
    await ctx.flush();
    assert.equal(githubLatestCalls, 3);
  }

  // 3. 白名单资产流式透传 + 非法路径拦截
  {
    const ctx = createCtx();
    const badRes = await worker.fetch(
      new Request('https://updates.isdou.dev/antigravity-theme/releases/v0.3.0/evil.sh'),
      env,
      ctx
    );
    assert.equal(badRes.status, 400);

    const zipRes = await worker.fetch(
      new Request('https://updates.isdou.dev/antigravity-theme/releases/v0.3.0/antigravity-isdou-theme-v0.3.0.zip'),
      env,
      ctx
    );
    await ctx.flush();
    assert.equal(zipRes.status, 200);
    assert.equal(zipRes.headers.get('content-type'), 'application/zip');
    const bytes = new Uint8Array(await zipRes.arrayBuffer());
    assert.deepEqual(Array.from(bytes), [80, 75, 3, 4]);
    assert.equal(githubAssetCalls, 1);
  }

  // 4. install.sh 返回与计数
  {
    const ctx = createCtx();
    const res = await worker.fetch(new Request('https://updates.isdou.dev/antigravity-theme/install.sh?ref=awesome'), env, ctx);
    await ctx.flush();
    assert.equal(res.status, 200);
    const script = await res.text();
    assert.match(script, /https:\/\/updates\.isdou\.dev/);
    assert.match(script, /install\.mjs install --auto-update/);
    assert.match(script, /--ref awesome/);
  }

  // 5. /stats 鉴权校验 + 统计结果校验 + HTML 看板渲染
  {
    const ctx = createCtx();
    const unauth = await worker.fetch(new Request('https://updates.isdou.dev/stats'), env, ctx);
    assert.equal(unauth.status, 401);

    const wrong = await worker.fetch(
      new Request('https://updates.isdou.dev/stats', { headers: { authorization: 'Bearer wrong' } }),
      env,
      ctx
    );
    assert.equal(wrong.status, 401);

    const okRes = await worker.fetch(
      new Request('https://updates.isdou.dev/stats', {
        headers: { authorization: `Bearer ${env.STATS_TOKEN}` }
      }),
      env,
      ctx
    );
    assert.equal(okRes.status, 200);
    const stats = await okRes.json();
    assert.equal(stats.summary.totalRegisteredClients, 2);
    assert.equal(stats.summary.newToday, 2);
    assert.equal(stats.summary.dau, 2);
    assert.equal(stats.summary.wau, 2);
    assert.equal(stats.summary.mau, 2);
    assert.equal(stats.versions30d.length, 2);
    assert.equal(stats.platforms30d.length, 2);
    assert.equal(stats.downloads.length, 2); // zip_download + install_script
    assert.deepEqual(stats.sources, [
      { ref: 'awesome', clients: 1 },
      { ref: 'github', clients: 1 }
    ]);
    assert.deepEqual(stats.languages, [
      { lang: 'en', clients: 1 },
      { lang: 'zh', clients: 1 }
    ]);

    const htmlRes = await worker.fetch(
      new Request(`https://updates.isdou.dev/stats?format=html&token=${env.STATS_TOKEN}`),
      env,
      ctx
    );
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('content-type') || '', /text\/html/);
    const html = await htmlRes.text();
    assert.match(html, /antigravity-isdou-theme · 安装与活跃看板/);
  }
});
