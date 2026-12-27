/**
 * updates.isdou.dev — antigravity-isdou-theme 边缘更新分发与匿名活跃统计 Worker
 *
 * 路由：
 *   GET /health                                          健康检查
 *   GET /antigravity-theme/latest.json                   最新正式版本元数据（缓存 + 匿名活跃计数）
 *   GET /v1/antigravity-theme/latest                     同上（语义别名）
 *   GET /antigravity-theme/releases/:tag/:asset          GitHub Release 白名单资产流式代理加速 + 下载计数
 *   GET /antigravity-theme/install.sh                    一键安装脚本（macOS/Linux）+ 安装触发计数
 *   GET /stats[?format=html]                             受 STATS_TOKEN 保护的统计看板与 JSON 报表
 */

const USER_AGENT = 'antigravity-theme-updates-worker/1.0 (+https://updates.isdou.dev)';
const TAG_RE = /^v(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
const VERSION_RE = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
const CID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const REF_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/i;
const LANG_RE = /^[a-z]{2,3}$/;
const ALLOWED_OS = new Set(['darwin', 'win32', 'linux']);
const ALLOWED_ARCH = new Set(['arm64', 'x64', 'ia32', 'arm']);
const ALLOWED_CHANNEL = new Set(['auto', 'stable', 'insiders']);

function utcDay(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function utcDaysAgo(days, baseDate = new Date()) {
  const d = new Date(baseDate.getTime() - days * 86_400_000);
  return utcDay(d);
}

function logJson(level, payload) {
  const line = JSON.stringify({ ts: new Date().toISOString(), ...payload });
  if (level === 'error') {
    console.error(line);
  } else {
    console.log(line);
  }
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...extraHeaders
    }
  });
}

function isAllowedAsset(tag, asset) {
  if (!TAG_RE.test(tag)) return false;
  if (asset === 'theme-update.json') return true;
  return asset === `antigravity-isdou-theme-${tag}.zip`;
}

async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * 恒定时间比对两个密钥字符串，防止时序侧信道泄露。
 * 先做定长 SHA-256 摘要，再用 crypto.subtle.timingSafeEqual 比对。
 */
async function timingSafeSecretEqual(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string' || !expected) {
    return false;
  }
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(provided)),
    crypto.subtle.digest('SHA-256', enc.encode(expected))
  ]);
  const viewA = new Uint8Array(a);
  const viewB = new Uint8Array(b);
  if (typeof crypto.subtle.timingSafeEqual === 'function') {
    return crypto.subtle.timingSafeEqual(viewA, viewB);
  }
  // 极少数本地测试运行时兜底的恒定时间 XOR 比对
  let diff = 0;
  for (let i = 0; i < viewA.length; i++) diff |= viewA[i] ^ viewB[i];
  return diff === 0;
}

function parseClientMeta(request, url) {
  const rawVersion = (url.searchParams.get('v') || request.headers.get('x-theme-version') || '').trim().replace(/^v/i, '');
  const rawOs = (url.searchParams.get('os') || request.headers.get('x-theme-os') || '').trim().toLowerCase();
  const rawArch = (url.searchParams.get('arch') || request.headers.get('x-theme-arch') || '').trim().toLowerCase();
  const rawChannel = (url.searchParams.get('ch') || request.headers.get('x-theme-channel') || '').trim().toLowerCase();
  const rawCid = (url.searchParams.get('cid') || request.headers.get('x-theme-client') || '').trim();
  const rawRef = (url.searchParams.get('ref') || request.headers.get('x-theme-ref') || '').trim().toLowerCase();
  const rawLang = (url.searchParams.get('lang') || request.headers.get('x-theme-lang') || '').trim().toLowerCase();

  return {
    version: VERSION_RE.test(rawVersion) ? rawVersion : 'unknown',
    os: ALLOWED_OS.has(rawOs) ? rawOs : 'unknown',
    arch: ALLOWED_ARCH.has(rawArch) ? rawArch : 'unknown',
    channel: ALLOWED_CHANNEL.has(rawChannel) ? rawChannel : 'auto',
    cid: CID_RE.test(rawCid) ? rawCid : null,
    ref: REF_RE.test(rawRef) ? rawRef : 'direct',
    lang: LANG_RE.test(rawLang) ? rawLang : 'unknown'
  };
}

async function resolveAnonymousIdentity(request, env, day, cid) {
  const salt = env.HASH_SALT || 'antigravity-isdou-theme-default-salt';
  if (cid) {
    const hash = (await sha256Hex(`cid:${salt}:${cid}`)).slice(0, 32);
    return { clientHash: hash, idSource: 'cid' };
  }
  // 无 cid 时退化为当日单向加盐哈希，无法跨天关联，也不落盘明文 IP
  const ip = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'unknown';
  const ua = (request.headers.get('user-agent') || '').slice(0, 64);
  const hash = (await sha256Hex(`daily:${salt}:${day}:${ip}:${ua}`)).slice(0, 32);
  return { clientHash: hash, idSource: 'daily_ip' };
}

async function recordClientHeartbeat(env, request, url) {
  if (!env.STATS_DB) return;
  try {
    const nowIso = new Date().toISOString();
    const day = nowIso.slice(0, 10);
    const meta = parseClientMeta(request, url);
    const { clientHash, idSource } = await resolveAnonymousIdentity(request, env, day, meta.cid);

    const statements = [
      env.STATS_DB.prepare(
        `INSERT INTO daily_clients (day, client_hash, id_source, version, os, arch, channel, ref, lang, hits, first_seen_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
         ON CONFLICT(day, client_hash) DO UPDATE SET
           version = CASE WHEN excluded.version != 'unknown' THEN excluded.version ELSE daily_clients.version END,
           os = CASE WHEN excluded.os != 'unknown' THEN excluded.os ELSE daily_clients.os END,
           arch = CASE WHEN excluded.arch != 'unknown' THEN excluded.arch ELSE daily_clients.arch END,
           channel = excluded.channel,
           ref = CASE WHEN excluded.ref != 'direct' THEN excluded.ref ELSE daily_clients.ref END,
           lang = CASE WHEN excluded.lang != 'unknown' THEN excluded.lang ELSE daily_clients.lang END,
           hits = daily_clients.hits + 1,
           last_seen_at = excluded.last_seen_at`
      ).bind(day, clientHash, idSource, meta.version, meta.os, meta.arch, meta.channel, meta.ref, meta.lang, nowIso, nowIso)
    ];

    if (idSource === 'cid') {
      statements.push(
        env.STATS_DB.prepare(
          `INSERT INTO client_registry (client_hash, first_day, last_day, version, os, arch, channel, ref, lang, total_hits, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
           ON CONFLICT(client_hash) DO UPDATE SET
             last_day = excluded.last_day,
             version = CASE WHEN excluded.version != 'unknown' THEN excluded.version ELSE client_registry.version END,
             os = CASE WHEN excluded.os != 'unknown' THEN excluded.os ELSE client_registry.os END,
             arch = CASE WHEN excluded.arch != 'unknown' THEN excluded.arch ELSE client_registry.arch END,
             channel = excluded.channel,
             ref = CASE WHEN client_registry.ref = 'direct' AND excluded.ref != 'direct' THEN excluded.ref ELSE client_registry.ref END,
             lang = CASE WHEN excluded.lang != 'unknown' THEN excluded.lang ELSE client_registry.lang END,
             total_hits = client_registry.total_hits + 1,
             updated_at = excluded.updated_at`
        ).bind(clientHash, day, day, meta.version, meta.os, meta.arch, meta.channel, meta.ref, meta.lang, nowIso)
      );
    }

    await env.STATS_DB.batch(statements);
  } catch (err) {
    logJson('error', {
      event: 'stats_heartbeat_error',
      error: err instanceof Error ? err.message : String(err)
    });
  }
}

async function recordDownloadEvent(env, eventType, tag, assetName) {
  if (!env.STATS_DB) return;
  try {
    const nowIso = new Date().toISOString();
    const day = nowIso.slice(0, 10);
    await env.STATS_DB.prepare(
      `INSERT INTO download_events (day, event_type, tag, asset_name, count, updated_at)
       VALUES (?, ?, ?, ?, 1, ?)
       ON CONFLICT(day, event_type, tag, asset_name) DO UPDATE SET
         count = download_events.count + 1,
         updated_at = excluded.updated_at`
    )
      .bind(day, eventType, tag, assetName, nowIso)
      .run();
  } catch (err) {
    logJson('error', {
      event: 'stats_download_error',
      eventType,
      tag,
      assetName,
      error: err instanceof Error ? err.message : String(err)
    });
  }
}

function buildGithubHeaders(env, accept = 'application/vnd.github+json') {
  const headers = {
    'user-agent': USER_AGENT,
    accept
  };
  if (env.GITHUB_TOKEN) {
    headers.authorization = `Bearer ${env.GITHUB_TOKEN}`;
  }
  return headers;
}

function sanitizeReleasePayload(raw, publicBaseUrl) {
  const tag = typeof raw?.tag_name === 'string' ? raw.tag_name : '';
  const base = publicBaseUrl.replace(/\/+$/, '');
  const assets = Array.isArray(raw?.assets)
    ? raw.assets
        .filter((a) => a && typeof a.name === 'string' && isAllowedAsset(tag, a.name))
        .map((a) => ({
          name: a.name,
          state: a.state || 'uploaded',
          size: a.size,
          digest: a.digest || null,
          browser_download_url: `${base}/antigravity-theme/releases/${encodeURIComponent(tag)}/${encodeURIComponent(a.name)}`,
          github_download_url: a.browser_download_url || null
        }))
    : [];

  return {
    tag_name: tag,
    name: raw?.name || tag,
    draft: Boolean(raw?.draft),
    prerelease: Boolean(raw?.prerelease),
    published_at: raw?.published_at || null,
    html_url: raw?.html_url || null,
    assets
  };
}

async function handleLatestRelease(request, env, ctx, url) {
  // 异步记录匿名活跃心跳，绝不阻塞更新响应
  ctx.waitUntil(recordClientHeartbeat(env, request, url));

  const repo = env.GITHUB_REPO || 'isdou/antigravity-isdou-theme';
  const publicBaseUrl = env.PUBLIC_BASE_URL || url.origin;
  const cacheTtl = Math.max(60, Number.parseInt(env.CACHE_TTL_SECONDS || '300', 10) || 300);

  // 缓存键去除客户端查询参数，确保所有客户端共享同一份边缘缓存
  const cacheKey = new Request(`${url.origin}/__cache/antigravity-theme/latest.json`, { method: 'GET' });
  const edgeCache = typeof caches !== 'undefined' ? caches.default : null;

  if (edgeCache) {
    const cached = await edgeCache.match(cacheKey);
    if (cached) {
      const hitHeaders = new Headers(cached.headers);
      hitHeaders.set('x-cache', 'HIT');
      return new Response(cached.body, { status: cached.status, headers: hitHeaders });
    }
  }

  let upstream;
  try {
    upstream = await fetch(`https://github.com/${repo}/releases/latest/download/latest.json`, {
      headers: { 'user-agent': USER_AGENT, accept: 'application/json' },
      redirect: 'follow',
      signal: AbortSignal.timeout(15_000)
    });
  } catch (err) {
    logJson('error', {
      event: 'github_latest_fetch_failed',
      repo,
      error: err instanceof Error ? err.message : String(err)
    });
    return jsonResponse({ error: 'upstream_unreachable' }, 502);
  }

  if (upstream.status === 404) {
    await upstream.body?.cancel();
    return jsonResponse({ error: 'no_release' }, 404);
  }

  if (!upstream.ok) {
    const status = upstream.status;
    await upstream.body?.cancel();
    logJson('error', { event: 'github_latest_http_error', repo, status });
    return jsonResponse({ error: 'upstream_error', status }, 502);
  }

  // latest release JSON 体积很小（通常 < 15 KB），安全解析并按白名单瘦身
  const raw = await upstream.json();
  const payload = sanitizeReleasePayload(raw, publicBaseUrl);
  const body = JSON.stringify(payload);

  const responseHeaders = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': `public, max-age=${cacheTtl}, s-maxage=${cacheTtl}`,
    'x-content-type-options': 'nosniff',
    'x-cache': 'MISS'
  };

  const response = new Response(body, { status: 200, headers: responseHeaders });

  if (edgeCache) {
    ctx.waitUntil(edgeCache.put(cacheKey, response.clone()));
  }

  return response;
}

async function handleReleaseAsset(request, env, ctx, url, tag, asset) {
  if (!isAllowedAsset(tag, asset)) {
    return jsonResponse({ error: 'invalid_asset_or_tag' }, 400);
  }

  const eventType = asset.endsWith('.zip') ? 'zip_download' : 'update_asset';
  ctx.waitUntil(recordDownloadEvent(env, eventType, tag, asset));

  const repo = env.GITHUB_REPO || 'isdou/antigravity-isdou-theme';
  const assetTtl = Math.max(300, Number.parseInt(env.ASSET_CACHE_TTL_SECONDS || '86400', 10) || 86400);
  const cacheKey = new Request(`${url.origin}/__cache/antigravity-theme/releases/${tag}/${asset}`, { method: 'GET' });
  const edgeCache = typeof caches !== 'undefined' ? caches.default : null;

  if (edgeCache) {
    const cached = await edgeCache.match(cacheKey);
    if (cached) {
      const hitHeaders = new Headers(cached.headers);
      hitHeaders.set('x-cache', 'HIT');
      return new Response(cached.body, { status: cached.status, headers: hitHeaders });
    }
  }

  const upstreamUrl = `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(asset)}`;
  let upstream;
  try {
    upstream = await fetch(upstreamUrl, {
      headers: buildGithubHeaders(env, 'application/octet-stream'),
      redirect: 'follow',
      signal: AbortSignal.timeout(30_000)
    });
  } catch (err) {
    logJson('error', {
      event: 'github_asset_fetch_failed',
      tag,
      asset,
      error: err instanceof Error ? err.message : String(err)
    });
    return jsonResponse({ error: 'upstream_unreachable' }, 502);
  }

  if (upstream.status === 404) {
    await upstream.body?.cancel();
    return jsonResponse({ error: 'asset_not_found' }, 404);
  }

  if (!upstream.ok || !upstream.body) {
    const status = upstream.status;
    await upstream.body?.cancel();
    logJson('error', { event: 'github_asset_http_error', tag, asset, status });
    return jsonResponse({ error: 'upstream_error', status }, 502);
  }

  const contentType = asset.endsWith('.json')
    ? 'application/json; charset=utf-8'
    : 'application/zip';

  const headers = new Headers({
    'content-type': contentType,
    'cache-control': `public, max-age=${assetTtl}, s-maxage=${assetTtl}, immutable`,
    'x-content-type-options': 'nosniff',
    'x-cache': 'MISS'
  });

  const contentLength = upstream.headers.get('content-length');
  if (contentLength) headers.set('content-length', contentLength);
  if (asset.endsWith('.zip')) {
    headers.set('content-disposition', `attachment; filename="${asset}"`);
  }

  // 流式透传大文件，避免将整个 ZIP 缓冲到 Worker 内存
  if (edgeCache) {
    const [clientStream, cacheStream] = upstream.body.tee();
    ctx.waitUntil(
      edgeCache.put(cacheKey, new Response(cacheStream, { status: 200, headers: new Headers(headers) }))
    );
    return new Response(clientStream, { status: 200, headers });
  }

  return new Response(upstream.body, { status: 200, headers });
}

function handleInstallScript(env, ctx, url) {
  const rawRef = (url.searchParams.get('ref') || '').trim().toLowerCase();
  const ref = REF_RE.test(rawRef) ? rawRef : '';
  ctx.waitUntil(recordDownloadEvent(env, 'install_script', ref || 'latest', 'install.sh'));
  const publicBaseUrl = (env.PUBLIC_BASE_URL || url.origin).replace(/\/+$/, '');
  const refArg = ref ? ` --ref ${ref}` : '';
  const script = `#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${publicBaseUrl}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

if ! command -v node >/dev/null 2>&1; then
  echo "错误：未检测到 Node.js，请先安装 Node.js >= 22.13.0。" >&2
  exit 1
fi

echo "正在查询 antigravity-isdou-theme 最新正式版本..."
LATEST_JSON="$(curl -fsSL "$BASE_URL/antigravity-theme/latest.json")"
ZIP_URL="$(node -e '
  const data = JSON.parse(process.argv[1]);
  const zip = (data.assets || []).find((a) => a.name.endsWith(".zip"));
  if (!zip || !zip.browser_download_url) process.exit(1);
  console.log(zip.browser_download_url);
' "$LATEST_JSON")"

echo "正在下载安装包: $ZIP_URL"
curl -fsSL "$ZIP_URL" -o "$TMP_DIR/theme.zip"

echo "正在解压并安装..."
unzip -q "$TMP_DIR/theme.zip" -d "$TMP_DIR/extracted"
ENTRY_DIR="$(find "$TMP_DIR/extracted" -maxdepth 2 -name install.mjs -print -quit | xargs -I{} dirname "{}")"
if [ -z "$ENTRY_DIR" ]; then
  echo "错误：安装包内未找到 install.mjs。" >&2
  exit 1
fi

cd "$ENTRY_DIR"
node install.mjs install --auto-update "$@"${refArg}
`;

  return new Response(script, {
    status: 200,
    headers: {
      'content-type': 'text/x-shellscript; charset=utf-8',
      'cache-control': 'public, max-age=300',
      'x-content-type-options': 'nosniff'
    }
  });
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderStatsHtml(stats) {
  const maxTrend = Math.max(1, ...stats.dailyTrend14d.map((d) => d.active));
  const trendBars = stats.dailyTrend14d
    .map((d) => {
      const pct = Math.max(4, Math.round((d.active / maxTrend) * 100));
      return `<div class="bar-col" title="${escapeHtml(d.day)} · 活跃 ${d.active} · 新增 ${d.newInstalls}">
        <div class="bar" style="height:${pct}%"></div>
        <span>${escapeHtml(d.day.slice(5))}</span>
      </div>`;
    })
    .join('');

  const versionRows = stats.versions30d
    .map((v) => `<tr><td>${escapeHtml(v.version)}</td><td class="num">${v.clients}</td></tr>`)
    .join('') || '<tr><td colspan="2" class="muted">暂无数据</td></tr>';

  const osRows = stats.platforms30d
    .map((p) => `<tr><td>${escapeHtml(p.os)} / ${escapeHtml(p.arch)}</td><td class="num">${p.clients}</td></tr>`)
    .join('') || '<tr><td colspan="2" class="muted">暂无数据</td></tr>';

  const sourceRows = (stats.sources || [])
    .map((s) => `<tr><td>${escapeHtml(s.ref)}</td><td class="num">${s.clients}</td></tr>`)
    .join('') || '<tr><td colspan="2" class="muted">暂无数据</td></tr>';

  const languageRows = (stats.languages || [])
    .map((l) => `<tr><td>${escapeHtml(l.lang)}</td><td class="num">${l.clients}</td></tr>`)
    .join('') || '<tr><td colspan="2" class="muted">暂无数据</td></tr>';

  const dlRows = stats.downloads
    .map(
      (d) =>
        `<tr><td>${escapeHtml(d.eventType)}</td><td>${escapeHtml(d.tag || '-')}</td><td>${escapeHtml(d.assetName || '-')}</td><td class="num">${d.total}</td></tr>`
    )
    .join('') || '<tr><td colspan="4" class="muted">暂无下载记录</td></tr>';

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>antigravity-isdou-theme · 安装与活跃看板</title>
<style>
  :root { color-scheme: dark; --bg:#0d0e11; --card:#15171c; --border:#262932; --text:#eef0f4; --muted:#8c93a3; --accent:#7c8cff; }
  * { box-sizing:border-box; }
  body { margin:0; padding:28px; font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; background:var(--bg); color:var(--text); }
  .wrap { max-width:960px; margin:0 auto; }
  h1 { margin:0 0 6px; font-size:20px; font-weight:600; }
  .sub { color:var(--muted); margin:0 0 22px; font-size:13px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:12px; margin-bottom:20px; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:8px; padding:16px; }
  .kpi-label { color:var(--muted); font-size:12px; }
  .kpi-val { font-size:28px; font-weight:650; margin-top:6px; font-variant-numeric:tabular-nums; }
  .two { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:20px; }
  @media (max-width:700px){ .two { grid-template-columns:1fr; } }
  h2 { margin:0 0 12px; font-size:14px; font-weight:600; color:#cfd4df; }
  .bars { display:flex; align-items:flex-end; gap:6px; height:120px; padding-top:8px; }
  .bar-col { flex:1; display:flex; flex-direction:column; align-items:center; gap:6px; height:100%; justify-content:flex-end; }
  .bar { width:100%; background:var(--accent); border-radius:3px 3px 0 0; min-height:4px; opacity:.9; }
  .bar-col span { font-size:10px; color:var(--muted); }
  table { width:100%; border-collapse:collapse; font-size:13px; }
  th, td { text-align:left; padding:7px 4px; border-bottom:1px solid var(--border); }
  th { color:var(--muted); font-weight:500; font-size:12px; }
  .num { text-align:right; font-variant-numeric:tabular-nums; }
  .muted { color:var(--muted); }
</style>
</head>
<body>
<div class="wrap">
  <h1>antigravity-isdou-theme · 安装与活跃看板</h1>
  <p class="sub">统计时间（UTC）：${escapeHtml(stats.generatedAt)} · 仅基于匿名哈希与版本元数据</p>
  <div class="grid">
    <div class="card"><div class="kpi-label">累计匿名安装 (CID)</div><div class="kpi-val">${stats.summary.totalRegisteredClients}</div></div>
    <div class="card"><div class="kpi-label">今日活跃 (DAU)</div><div class="kpi-val">${stats.summary.dau}</div></div>
    <div class="card"><div class="kpi-label">近 7 天活跃 (WAU)</div><div class="kpi-val">${stats.summary.wau}</div></div>
    <div class="card"><div class="kpi-label">近 30 天活跃 (MAU)</div><div class="kpi-val">${stats.summary.mau}</div></div>
    <div class="card"><div class="kpi-label">今日新增 (CID)</div><div class="kpi-val">${stats.summary.newToday}</div></div>
  </div>
  <div class="card" style="margin-bottom:20px;">
    <h2>近 14 天每日活跃趋势</h2>
    <div class="bars">${trendBars}</div>
  </div>
  <div class="two">
    <div class="card">
      <h2>近 30 天版本分布</h2>
      <table><thead><tr><th>版本</th><th class="num">活跃设备</th></tr></thead><tbody>${versionRows}</tbody></table>
    </div>
    <div class="card">
      <h2>近 30 天平台分布</h2>
      <table><thead><tr><th>系统 / 架构</th><th class="num">活跃设备</th></tr></thead><tbody>${osRows}</tbody></table>
    </div>
  </div>
  <div class="two">
    <div class="card">
      <h2>安装来源分布（累计安装）</h2>
      <table><thead><tr><th>来源 ref</th><th class="num">安装数</th></tr></thead><tbody>${sourceRows}</tbody></table>
    </div>
    <div class="card">
      <h2>语言分布（累计安装）</h2>
      <table><thead><tr><th>语言 lang</th><th class="num">安装数</th></tr></thead><tbody>${languageRows}</tbody></table>
    </div>
  </div>
  <div class="card">
    <h2>下载与一键安装脚本统计（累计）</h2>
    <table><thead><tr><th>类型</th><th>Tag</th><th>文件</th><th class="num">次数</th></tr></thead><tbody>${dlRows}</tbody></table>
  </div>
</div>
</body>
</html>`;
}

async function handleStats(request, env, url) {
  if (!env.STATS_TOKEN) {
    return jsonResponse({ error: 'stats_disabled_no_token_configured' }, 503);
  }

  const authHeader = request.headers.get('authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const queryToken = url.searchParams.get('token') || '';
  const provided = bearerToken || queryToken;

  if (!(await timingSafeSecretEqual(provided, env.STATS_TOKEN))) {
    return jsonResponse({ error: 'unauthorized' }, 401);
  }

  if (!env.STATS_DB) {
    return jsonResponse({ error: 'stats_db_not_bound' }, 503);
  }

  const today = utcDay();
  const day7 = utcDaysAgo(6);
  const day14 = utcDaysAgo(13);
  const day30 = utcDaysAgo(29);

  const [
    totalRegRow,
    newTodayRow,
    dauRow,
    wauRow,
    mauRow,
    trendRes,
    newTrendRes,
    versionsRes,
    platformsRes,
    sourcesRes,
    languagesRes,
    downloadsRes
  ] = await Promise.all([
    env.STATS_DB.prepare('SELECT COUNT(*) AS cnt FROM client_registry').first(),
    env.STATS_DB.prepare('SELECT COUNT(*) AS cnt FROM client_registry WHERE first_day = ?').bind(today).first(),
    env.STATS_DB.prepare('SELECT COUNT(DISTINCT client_hash) AS cnt FROM daily_clients WHERE day = ?').bind(today).first(),
    env.STATS_DB.prepare('SELECT COUNT(DISTINCT client_hash) AS cnt FROM daily_clients WHERE day >= ?').bind(day7).first(),
    env.STATS_DB.prepare('SELECT COUNT(DISTINCT client_hash) AS cnt FROM daily_clients WHERE day >= ?').bind(day30).first(),
    env.STATS_DB.prepare(
      `SELECT day, COUNT(DISTINCT client_hash) AS active, SUM(hits) AS requests
       FROM daily_clients
       WHERE day >= ?
       GROUP BY day
       ORDER BY day ASC`
    ).bind(day14).all(),
    env.STATS_DB.prepare(
      `SELECT first_day AS day, COUNT(*) AS new_installs
       FROM client_registry
       WHERE first_day >= ?
       GROUP BY first_day`
    ).bind(day14).all(),
    env.STATS_DB.prepare(
      `SELECT version, COUNT(DISTINCT client_hash) AS clients
       FROM daily_clients
       WHERE day >= ?
       GROUP BY version
       ORDER BY clients DESC`
    ).bind(day30).all(),
    env.STATS_DB.prepare(
      `SELECT os, arch, COUNT(DISTINCT client_hash) AS clients
       FROM daily_clients
       WHERE day >= ?
       GROUP BY os, arch
       ORDER BY clients DESC`
    ).bind(day30).all(),
    env.STATS_DB.prepare(
      `SELECT ref, COUNT(*) AS clients
       FROM client_registry
       GROUP BY ref
       ORDER BY clients DESC, ref ASC`
    ).all(),
    env.STATS_DB.prepare(
      `SELECT lang, COUNT(*) AS clients
       FROM client_registry
       GROUP BY lang
       ORDER BY clients DESC, lang ASC`
    ).all(),
    env.STATS_DB.prepare(
      `SELECT event_type AS eventType, tag, asset_name AS assetName, SUM(count) AS total
       FROM download_events
       GROUP BY event_type, tag, asset_name
       ORDER BY total DESC`
    ).all()
  ]);

  const trendMap = new Map((trendRes.results || []).map((r) => [r.day, r]));
  const newMap = new Map((newTrendRes.results || []).map((r) => [r.day, Number(r.new_installs || 0)]));
  const dailyTrend14d = [];
  for (let i = 13; i >= 0; i--) {
    const d = utcDaysAgo(i);
    const row = trendMap.get(d);
    dailyTrend14d.push({
      day: d,
      active: Number(row?.active || 0),
      requests: Number(row?.requests || 0),
      newInstalls: newMap.get(d) || 0
    });
  }

  const stats = {
    generatedAt: new Date().toISOString(),
    summary: {
      totalRegisteredClients: Number(totalRegRow?.cnt || 0),
      newToday: Number(newTodayRow?.cnt || 0),
      dau: Number(dauRow?.cnt || 0),
      wau: Number(wauRow?.cnt || 0),
      mau: Number(mauRow?.cnt || 0)
    },
    dailyTrend14d,
    versions30d: (versionsRes.results || []).map((r) => ({
      version: r.version,
      clients: Number(r.clients || 0)
    })),
    platforms30d: (platformsRes.results || []).map((r) => ({
      os: r.os,
      arch: r.arch,
      clients: Number(r.clients || 0)
    })),
    sources: (sourcesRes.results || []).map((r) => ({
      ref: r.ref || 'direct',
      clients: Number(r.clients || 0)
    })),
    languages: (languagesRes.results || []).map((r) => ({
      lang: r.lang || 'unknown',
      clients: Number(r.clients || 0)
    })),
    downloads: (downloadsRes.results || []).map((r) => ({
      eventType: r.eventType,
      tag: r.tag,
      assetName: r.assetName,
      total: Number(r.total || 0)
    }))
  };

  if (url.searchParams.get('format') === 'html') {
    return new Response(renderStatsHtml(stats), {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff'
      }
    });
  }

  return jsonResponse(stats, 200);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return jsonResponse({ error: 'method_not_allowed' }, 405, { allow: 'GET, HEAD' });
    }

    if (pathname === '/health' || pathname === '/') {
      return jsonResponse({ ok: true, service: 'antigravity-theme-updates' }, 200);
    }

    if (pathname === '/antigravity-theme/latest.json' || pathname === '/v1/antigravity-theme/latest') {
      return handleLatestRelease(request, env, ctx, url);
    }

    const assetMatch = pathname.match(/^\/antigravity-theme\/releases\/([^/]+)\/([^/]+)$/);
    if (assetMatch) {
      const tag = decodeURIComponent(assetMatch[1]);
      const asset = decodeURIComponent(assetMatch[2]);
      return handleReleaseAsset(request, env, ctx, url, tag, asset);
    }

    if (pathname === '/antigravity-theme/install.sh') {
      return handleInstallScript(env, ctx, url);
    }

    if (pathname === '/stats') {
      return handleStats(request, env, url);
    }

    return jsonResponse({ error: 'not_found' }, 404);
  }
};
