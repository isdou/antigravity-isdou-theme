/**
 * core/daemon/node-scanner.mjs — Antigravity 节点送中检测与全订阅并发扫描引擎
 *
 * - 模式 1（零依赖秒测当前出口）：通过本机当前网络/代理并发探测 Google AI API（Antigravity 同源接口）、Google 识别国码（抓送中）与 CF 机房
 * - 模式 2（全订阅隔离并发扫描）：复用本机 verge-mihomo / mihomo 内核 + 物理网卡绑定，绕过 Shadowrocket utun 零中断扫描 Clash Verge 与自定义订阅节点
 * - 隐私红线：绝不记录或回传任何真实出口 IP，订阅 URL 独立保存于 0600 权限文件，前端只展示别名与脱敏来源
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { stripUtf8Bom } from '../shared.mjs';

const execFileAsync = promisify(execFile);

export const RESTRICTED_GOOGLE_CC = Object.freeze(new Set(['CHN', 'HKG', 'MAC', 'RUS', 'IRN', 'BLR']));
const INFO_NODE_RE =
  /(剩余流量|距离下次重置|套餐到期|过期时间|到期时间|官网|网址|更新订阅|重置时间|Traffic|Expire|Reset)/i;
const US_NODE_RE = /(美国|(?<![A-Z])US(?![A-Z])|德州|洛杉矶|硅谷|圣何塞|西雅图|纽约|芝加哥|达拉斯)/i;

const MIHOMO_CANDIDATES = [
  '/Applications/Clash Verge.app/Contents/MacOS/verge-mihomo',
  '/Applications/Clash Verge.app/Contents/MacOS/verge-mihomo-alpha',
  '/opt/homebrew/bin/mihomo',
  '/usr/local/bin/mihomo'
];

export function isInfoNode(name) {
  return INFO_NODE_RE.test(String(name || ''));
}

export function parseGeminiCountryCode(html) {
  const m = String(html || '').match(/,2,1,200,"([A-Z]{3})"/);
  return m ? m[1] : '-';
}

export function parseCfTrace(raw) {
  // 严格忽略 ip= 字段，绝不保存或返回真实出口 IP
  let loc = '-';
  let colo = '-';
  for (const line of String(raw || '').split(/\r?\n/)) {
    if (line.startsWith('loc=')) loc = line.slice(4).trim() || '-';
    else if (line.startsWith('colo=')) colo = line.slice(5).trim() || '-';
  }
  return { loc, colo };
}

export function parseGoogleAiProbe(rc, out) {
  const s = String(out || '');
  const mTime = s.match(/__TIME__([0-9.]+)/);
  const elapsedMs = mTime ? Math.round(Number(mTime[1]) * 1000) : null;
  if (rc !== 0) {
    return { status: rc === 28 ? 'TIMEOUT' : `ERR(${rc})`, ms: elapsedMs };
  }
  if (s.includes('API_KEY_INVALID')) return { status: 'PASS', ms: elapsedMs };
  if (/location is not supported|FAILED_PRECONDITION/i.test(s)) return { status: 'REJECT', ms: elapsedMs };
  return { status: 'UNKNOWN', ms: elapsedMs };
}

/**
 * Antigravity 专属分级规则（只检 Google / Antigravity 与送中国码）：
 *   0 = 美区原生首选（Google AI PASS · Google=USA · CF=US · 非 5.0x）
 *   1 = Antigravity 可用（Google AI PASS · 非受限国码 · 非 5.0x）
 *   3 = 高倍率 5.0x 应急可用（Google AI PASS · 非受限国码）
 *   4 = 预警送中（Google 识别为 CHN/HKG/MAC 等受限国码）
 *   5 = 不可用 / 地区被拒
 */
export function classifyNode(name, r = {}) {
  const lower = String(name || '').toLowerCase();
  const isMetered = lower.includes('5.0x') || /\b5x\b/.test(lower);
  const gOk = r.aiStatus === 'PASS';
  const cc = String(r.googleCc || '-').trim().toUpperCase();

  if (RESTRICTED_GOOGLE_CC.has(cc)) {
    const extras = [];
    if (isMetered) extras.push('5.0x');
    if (!gOk) extras.push(`Google AI ${r.aiStatus || '不可用'}`);
    const suffix = extras.length ? ` · ${extras.join(' · ')}` : '';
    return {
      tier: 4,
      tag: 'warn',
      verdict: `疑似送中 · Google 识别为 ${cc}${suffix}`
    };
  }

  if (gOk && isMetered) {
    const regionTag = cc && cc !== '-' ? cc : r.cfLoc || '-';
    return {
      tier: 3,
      tag: 'metered',
      verdict: `高倍率 5.0x（${regionTag} · Antigravity 可用）`
    };
  }

  if (gOk) {
    if (r.cfLoc === 'US' && cc === 'USA') {
      return { tier: 0, tag: 'best', verdict: '美区原生 · Antigravity 首选' };
    }
    const regionTag = cc && cc !== '-' ? cc : r.cfLoc || '-';
    return { tier: 1, tag: 'good', verdict: `Antigravity 可用（Google=${regionTag}）` };
  }

  if (r.aiStatus === 'REJECT') {
    return { tier: 5, tag: 'fail', verdict: '不可用 · Google AI 地区受限（400）' };
  }
  return { tier: 5, tag: 'fail', verdict: `不可用 · Google AI ${r.aiStatus || '连接失败'}` };
}

function writeJsonAtomic(filePath, data, mode = 0o600) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { encoding: 'utf8', mode });
    fs.renameSync(tmp, filePath);
    if (process.platform !== 'win32' && mode === 0o600) {
      try { fs.chmodSync(filePath, 0o600); } catch {}
    }
  } catch (err) {
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); } catch {}
    throw err;
  }
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const parsed = JSON.parse(stripUtf8Bom(fs.readFileSync(filePath, 'utf8')));
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function findMihomoBinary({ env = process.env, fsImpl = fs } = {}) {
  const pathDirs = String(env?.PATH || '').split(path.delimiter).filter(Boolean);
  const candidates = [
    ...MIHOMO_CANDIDATES,
    ...pathDirs.map((d) => path.join(d, process.platform === 'win32' ? 'mihomo.exe' : 'mihomo'))
  ];
  for (const c of candidates) {
    try {
      if (c && fsImpl.existsSync(c) && fsImpl.statSync(c).isFile()) return c;
    } catch {}
  }
  return '';
}

export async function detectPhysicalInterface({ execImpl = execFileAsync } = {}) {
  if (process.platform !== 'darwin') return '';
  try {
    const { stdout } = await execImpl('/sbin/route', ['-n', 'get', 'default'], { timeout: 2500 });
    const m = String(stdout || '').match(/interface:\s*(\S+)/);
    if (m && !m[1].startsWith('utun')) return m[1];
  } catch {}
  try {
    const { stdout } = await execImpl('/sbin/ifconfig', [], { timeout: 2500 });
    let cur = '';
    for (const line of String(stdout || '').split(/\r?\n/)) {
      if (line && !/^\s/.test(line) && line.includes(':')) cur = line.split(':', 1)[0];
      else if (cur.startsWith('en') && line.includes('status: active')) return cur;
    }
  } catch {}
  return 'en0';
}

export function discoverClashVergeSubscriptions({ homeDir = os.homedir(), fsImpl = fs } = {}) {
  const profilesYaml =
    process.platform === 'darwin'
      ? path.join(homeDir, 'Library', 'Application Support', 'io.github.clash-verge-rev.clash-verge-rev', 'profiles.yaml')
      : process.platform === 'win32'
        ? path.join(process.env.APPDATA || path.join(homeDir, 'AppData', 'Roaming'), 'io.github.clash-verge-rev.clash-verge-rev', 'profiles.yaml')
        : path.join(process.env.XDG_CONFIG_HOME || path.join(homeDir, '.config'), 'io.github.clash-verge-rev.clash-verge-rev', 'profiles.yaml');
  const profilesDir = path.join(path.dirname(profilesYaml), 'profiles');
  if (!fsImpl.existsSync(profilesYaml)) return [];

  const rawLines = fsImpl.readFileSync(profilesYaml, 'utf8').split(/\r?\n/);
  const items = [];
  let cur = {};
  const flush = () => {
    if (cur.type === 'remote' && cur.url) items.push({ ...cur });
    cur = {};
  };
  for (const raw of rawLines) {
    const s = raw.trim();
    if (s.startsWith('- uid:')) flush();
    else if (s.startsWith('type:')) cur.type = s.slice(5).trim().replace(/^['"]|['"]$/g, '');
    else if (s.startsWith('name:')) cur.name = s.slice(5).trim().replace(/^['"]|['"]$/g, '');
    else if (s.startsWith('url:')) cur.url = s.slice(4).trim().replace(/^['"]|['"]$/g, '');
    else if (s.startsWith('file:')) cur.file = s.slice(5).trim().replace(/^['"]|['"]$/g, '');
  }
  flush();

  const byUrl = new Map();
  for (const e of items) {
    const cacheFile = e.file ? path.join(profilesDir, e.file) : '';
    byUrl.set(e.url, {
      id: 'cv-' + crypto.createHash('sha1').update(e.url).digest('hex').slice(0, 8),
      name: e.name || 'ClashVerge',
      url: e.url,
      cacheFile: cacheFile && fsImpl.existsSync(cacheFile) ? cacheFile : '',
      origin: 'ClashVerge'
    });
  }
  return Array.from(byUrl.values());
}

async function allocFreePorts(count) {
  const servers = [];
  const ports = [];
  try {
    for (let i = 0; i < count; i++) {
      const srv = net.createServer();
      await new Promise((resolve, reject) => {
        srv.once('error', reject);
        srv.listen(0, '127.0.0.1', resolve);
      });
      ports.push(srv.address().port);
      servers.push(srv);
    }
    return ports;
  } finally {
    await Promise.all(
      servers.map(
        (s) =>
          new Promise((r) => {
            try { s.close(() => r()); } catch { r(); }
          })
      )
    );
  }
}

function runCurl(args, { proxyUrl = '', timeoutSec = 8 } = {}) {
  return new Promise((resolve) => {
    const fullArgs = ['-sS', '--max-time', String(timeoutSec)];
    if (proxyUrl) fullArgs.push('--proxy', proxyUrl);
    fullArgs.push(...args);

    execFile('curl', fullArgs, { timeout: (timeoutSec + 2) * 1000, maxBuffer: 2 * 1024 * 1024, windowsHide: true }, (err, stdout) => {
      if (err) {
        const code = typeof err.code === 'number' ? err.code : 1;
        resolve({ rc: code, out: String(stdout || '') });
        return;
      }
      resolve({ rc: 0, out: String(stdout || '') });
    });
  });
}

async function probeCfTraceUrl(url, opts) {
  const { rc, out } = await runCurl(['-w', '\n__HTTP__%{http_code}__TIME__%{time_total}', url], opts);
  const mTime = out.match(/__TIME__([0-9.]+)/);
  const ms = mTime ? Math.round(Number(mTime[1]) * 1000) : null;
  const mCode = out.match(/__HTTP__(\d+)/);
  const code = mCode ? mCode[1] : '?';
  if (rc === 28) return { status: 'TIMEOUT', loc: 'TIMEOUT', colo: '-', ms };
  if (rc !== 0) return { status: `ERR(${rc})`, loc: `ERR(${rc})`, colo: '-', ms };
  const { loc, colo } = parseCfTrace(out);
  if (code === '200' && colo !== '-') return { status: 'PASS', loc, colo, ms };
  return { status: `HTTP(${code})`, loc, colo, ms };
}

export async function probeNodeConnectivity({ proxyUrl = '', timeoutSec = 8 } = {}) {
  const opts = { proxyUrl, timeoutSec };

  const pGoogleAi = (async () => {
    const { rc, out } = await runCurl(
      [
        '-H',
        'Content-Type: application/json',
        '-d',
        '{"contents":[{"parts":[{"text":"hi"}]}]}',
        '-w',
        '\n__TIME__%{time_total}',
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=dummy-probe-key'
      ],
      opts
    );
    return parseGoogleAiProbe(rc, out);
  })();

  const pGeminiWeb = (async () => {
    const { rc, out } = await runCurl(
      [
        '-L',
        '-A',
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        '-w',
        '\n__HTTP__%{http_code}',
        'https://gemini.google.com/'
      ],
      opts
    );
    if (rc !== 0) return { http: `ERR(${rc})`, cc: '-' };
    const mCode = out.match(/__HTTP__(\d+)/);
    return { http: mCode ? mCode[1] : '?', cc: parseGeminiCountryCode(out) };
  })();

  const [ai, web, cf] = await Promise.all([
    pGoogleAi,
    pGeminiWeb,
    probeCfTraceUrl('https://www.cloudflare.com/cdn-cgi/trace', opts)
  ]);

  return {
    aiStatus: ai.status,
    aiMs: ai.ms,
    googleCc: web.cc,
    geminiHttp: web.http,
    cfLoc: cf.loc,
    cfColo: cf.colo,
    cfMs: cf.ms
  };
}

async function fetchSubscriptionBody(entry, { timeoutSec = 12 } = {}) {
  const src = String(entry.url || '').trim();
  if (!src) return { body: '', status: '订阅地址为空' };
  if (!/^https?:\/\//i.test(src)) {
    if (fs.existsSync(src)) {
      return { body: fs.readFileSync(src, 'utf8'), status: '本地文件' };
    }
    return { body: '', status: '本地文件不存在' };
  }
  const uas = ['clash-verge/v2.2.3', 'clash.meta'];
  let lastErr = '拉取失败';
  for (const ua of uas) {
    const { rc, out } = await runCurl(['-L', '-A', ua, '-w', '\n__HTTP__%{http_code}', src], { timeoutSec });
    const m = out.match(/\n__HTTP__(\d+)$/);
    const code = m ? Number(m[1]) : 0;
    const body = m ? out.slice(0, m.index) : out;
    if (rc === 0 && code >= 200 && code < 300 && body.trim()) {
      return { body, status: '实时刷新' };
    }
    if (code === 404) {
      lastErr = 'HTTP 404（订阅链接可能已失效）';
      break;
    }
    lastErr = code ? `HTTP ${code}` : `ERR(${rc})`;
  }
  if (entry.cacheFile && fs.existsSync(entry.cacheFile)) {
    return { body: fs.readFileSync(entry.cacheFile, 'utf8'), status: `本地缓存（实时刷新失败：${lastErr}）` };
  }
  return { body: '', status: lastErr };
}

async function httpJsonDirect(url, { method = 'GET', body = null, timeoutMs = 3000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    return text ? JSON.parse(text) : {};
  } finally {
    clearTimeout(timer);
  }
}

export function createNodeScannerEngine({
  userDir,
  stateDir,
  probeImpl = probeNodeConnectivity,
  env = process.env
} = {}) {
  const resolvedUserDir = userDir || path.join(os.homedir(), '.gemini', 'antigravity', 'isdou-theme', 'user');
  const resolvedStateDir = stateDir || path.join(path.dirname(resolvedUserDir), 'state');
  const subsSecretPath = path.join(resolvedStateDir, 'node-scanner-subs.json');

  let activeScan = {
    id: '',
    running: false,
    startedAt: 0,
    finishedAt: 0,
    total: 0,
    done: 0,
    iface: '',
    sourcesStatus: [],
    results: [],
    error: ''
  };
  let activeMihomoProc = null;
  let activeTmpDir = '';
  let cancelRequested = false;
  let lastCurrentCheck = null;

  function readCustomSubs() {
    const raw = readJsonSafe(subsSecretPath, []);
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((x) => x && typeof x === 'object' && typeof x.url === 'string' && x.url.trim())
      .map((x) => ({
        id: String(x.id || 'sub-' + crypto.createHash('sha1').update(x.url).digest('hex').slice(0, 8)),
        name: String(x.name || '自定义订阅').trim().slice(0, 48),
        url: String(x.url).trim(),
        origin: 'custom'
      }));
  }

  function writeCustomSubs(list) {
    writeJsonAtomic(subsSecretPath, list, 0o600);
  }

  function cleanupScanResources() {
    if (activeMihomoProc) {
      try { activeMihomoProc.kill('SIGTERM'); } catch {}
      const proc = activeMihomoProc;
      setTimeout(() => {
        try { proc.kill('SIGKILL'); } catch {}
      }, 1500).unref?.();
      activeMihomoProc = null;
    }
    if (activeTmpDir) {
      const dir = activeTmpDir;
      activeTmpDir = '';
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    }
  }

  function sanitizeSubsForUi(subs) {
    return subs.map((s) => {
      let hostHint = '';
      try {
        hostHint = /^https?:\/\//i.test(s.url) ? new URL(s.url).hostname : path.basename(s.url);
      } catch {
        hostHint = 'local';
      }
      return {
        id: s.id,
        name: s.name,
        origin: s.origin,
        hostHint
      };
    });
  }

  function buildEnvironmentSummary() {
    const mihomoBin = findMihomoBinary({ env });
    const customSubs = readCustomSubs();
    const cvSubs = discoverClashVergeSubscriptions();
    const seen = new Set(customSubs.map((s) => s.url));
    const merged = [...customSubs, ...cvSubs.filter((s) => !seen.has(s.url))];
    return {
      mihomoAvailable: Boolean(mihomoBin),
      mihomoPath: mihomoBin,
      subscriptions: sanitizeSubsForUi(merged),
      lastCurrentCheck,
      scan: {
        ...activeScan,
        results: activeScan.results.slice(0, 200)
      }
    };
  }

  async function checkCurrentExit({ timeoutSec = 8 } = {}) {
    const startMs = Date.now();
    const probe = await probeImpl({ proxyUrl: '', timeoutSec });
    const classified = classifyNode('当前出口节点', probe);
    lastCurrentCheck = {
      checkedAt: Date.now(),
      durationMs: Date.now() - startMs,
      ...classified,
      result: probe
    };
    return { ok: true, current: lastCurrentCheck };
  }

  async function runBatchScanAsync({ usOnly = false, workers = 6, timeoutSec = 8 } = {}) {
    const mihomoBin = findMihomoBinary({ env });
    if (!mihomoBin) {
      activeScan.running = false;
      activeScan.error = '未检测到 verge-mihomo 或 mihomo 内核（安装 Clash Verge 或 mihomo 后可批量扫描订阅节点；当前可直接使用「秒测当前出口」）。';
      return;
    }

    const customSubs = readCustomSubs();
    const cvSubs = discoverClashVergeSubscriptions();
    const seen = new Set(customSubs.map((s) => s.url));
    const candidates = [...customSubs, ...cvSubs.filter((s) => !seen.has(s.url))];
    if (candidates.length === 0) {
      activeScan.running = false;
      activeScan.error = '未发现任何订阅源，请先在下方添加 Clash 订阅链接或导入 Clash Verge 订阅。';
      return;
    }

    const iface = await detectPhysicalInterface();
    activeScan.iface = iface;

    const tmpdir = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-node-scan-'));
    activeTmpDir = tmpdir;

    try {
      const providersYaml = [];
      const providerKeys = [];
      const sourcesStatus = [];

      for (let i = 0; i < candidates.length; i++) {
        if (cancelRequested) break;
        const entry = candidates[i];
        const { body, status } = await fetchSubscriptionBody(entry);
        if (!body) {
          sourcesStatus.push({ name: entry.name, status, count: 0 });
          continue;
        }
        const pkey = `sub_${i}_${entry.id.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 10)}`;
        const provPath = path.join(tmpdir, `${pkey}.dat`);
        fs.writeFileSync(provPath, body, 'utf8');
        const prefix = candidates.length > 1 ? `[${entry.name}] ` : '';
        providersYaml.push(`  ${pkey}:`, '    type: file', `    path: ${JSON.stringify(provPath)}`);
        if (prefix) {
          providersYaml.push('    override:', `      additional-prefix: ${JSON.stringify(prefix)}`);
        }
        providerKeys.push(pkey);
        sourcesStatus.push({ name: entry.name, status, count: 0, _pkey: pkey });
      }

      if (cancelRequested) {
        activeScan.error = '扫描已取消';
        return;
      }
      if (providerKeys.length === 0) {
        activeScan.error = '订阅拉取均失败，请检查订阅链接或网络状态';
        activeScan.sourcesStatus = sourcesStatus;
        return;
      }

      const workerCount = Math.max(1, Math.min(Number(workers) || 6, 10));
      const ports = await allocFreePorts(workerCount + 1);
      const apiPort = ports[0];
      const workerPorts = ports.slice(1);

      const useBlock = `[${providerKeys.join(', ')}]`;
      const cfgLines = [
        'mixed-port: 0',
        'allow-lan: false',
        'mode: rule',
        'log-level: silent',
        ...(iface ? [`interface-name: ${iface}`] : []),
        `external-controller: 127.0.0.1:${apiPort}`,
        'dns:',
        '  enable: true',
        '  nameserver:',
        '    - 223.5.5.5',
        '    - 119.29.29.29',
        'proxy-providers:',
        ...providersYaml,
        'proxy-groups:'
      ];
      for (let w = 0; w < workerCount; w++) {
        cfgLines.push(`  - name: W${w}`, '    type: select', `    use: ${useBlock}`);
      }
      cfgLines.push('listeners:');
      for (let w = 0; w < workerCount; w++) {
        cfgLines.push(
          `  - name: L${w}`,
          '    type: mixed',
          '    listen: 127.0.0.1',
          `    port: ${workerPorts[w]}`,
          `    proxy: W${w}`
        );
      }
      cfgLines.push('rules:', '  - MATCH,DIRECT');

      const cfgPath = path.join(tmpdir, 'scanner-mihomo.yaml');
      fs.writeFileSync(cfgPath, cfgLines.join('\n') + '\n', 'utf8');

      const proc = spawn(mihomoBin, ['-d', tmpdir, '-f', cfgPath], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
      });
      activeMihomoProc = proc;

      let rawNodes = [];
      for (let attempt = 0; attempt < 40; attempt++) {
        if (cancelRequested || proc.exitCode !== null) break;
        try {
          const data = await httpJsonDirect(`http://127.0.0.1:${apiPort}/proxies/W0`, { timeoutMs: 1500 });
          if (Array.isArray(data?.all) && data.all.length > 0) {
            rawNodes = data.all;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 200));
      }

      if (!rawNodes.length) {
        activeScan.error = cancelRequested ? '扫描已取消' : '未能从 mihomo 读取到订阅节点（可能订阅格式不受支持）';
        return;
      }

      let nodes = rawNodes.filter((n) => !isInfoNode(n));
      if (usOnly) nodes = nodes.filter((n) => US_NODE_RE.test(n));

      activeScan.total = nodes.length;
      activeScan.sourcesStatus = sourcesStatus.map(({ _pkey, ...rest }) => rest);

      let cursor = 0;
      const runWorker = async (wIdx, port) => {
        const proxyUrl = `http://127.0.0.1:${port}`;
        const ctrlUrl = `http://127.0.0.1:${apiPort}/proxies/W${wIdx}`;
        while (!cancelRequested && cursor < nodes.length) {
          const nodeName = nodes[cursor++];
          try {
            await httpJsonDirect(ctrlUrl, { method: 'PUT', body: { name: nodeName }, timeoutMs: 2500 });
            const probe = await probeImpl({ proxyUrl, timeoutSec });
            const classified = classifyNode(nodeName, probe);
            activeScan.results.push({ name: nodeName, ...classified, result: probe });
          } catch (err) {
            const probe = {
              aiStatus: 'ERR',
              aiMs: null,
              googleCc: '-',
              cfLoc: '-',
              cfColo: '-',
              cfMs: null
            };
            activeScan.results.push({
              name: nodeName,
              tier: 5,
              tag: 'fail',
              verdict: `探测失败 (${err?.message || 'error'})`,
              result: probe
            });
          }
          activeScan.done += 1;
          activeScan.results.sort(
            (a, b) =>
              a.tier - b.tier ||
              (a.result?.aiMs ?? a.result?.cfMs ?? 99999) - (b.result?.aiMs ?? b.result?.cfMs ?? 99999) ||
              a.name.localeCompare(b.name)
          );
        }
      };

      await Promise.all(workerPorts.map((port, idx) => runWorker(idx, port)));
      if (cancelRequested) activeScan.error = '扫描已停止（保留已完成部分结果）';
    } catch (err) {
      activeScan.error = err?.message || '批量扫描异常';
    } finally {
      activeScan.running = false;
      activeScan.finishedAt = Date.now();
      cleanupScanResources();
    }
  }

  async function handleAction(req = {}) {
    const action = String(req?.action || 'getStatus').trim();

    if (action === 'getStatus') {
      return { ok: true, ...buildEnvironmentSummary() };
    }

    if (action === 'checkCurrent') {
      const res = await checkCurrentExit({ timeoutSec: Number(req?.timeoutSec) || 8 });
      return { ...res, ...buildEnvironmentSummary() };
    }

    if (action === 'addSubscription') {
      const name = String(req?.name || '自定义订阅').trim().slice(0, 48);
      const url = String(req?.url || '').trim();
      if (!url || (!/^https?:\/\//i.test(url) && !fs.existsSync(url))) {
        throw new Error('请输入有效的 http(s) 订阅链接或本地订阅文件路径');
      }
      const list = readCustomSubs();
      if (list.some((x) => x.url === url)) {
        throw new Error('该订阅链接已存在');
      }
      list.push({
        id: 'sub-' + crypto.randomUUID().slice(0, 8),
        name: name || '自定义订阅',
        url,
        origin: 'custom'
      });
      writeCustomSubs(list);
      return { ok: true, ...buildEnvironmentSummary() };
    }

    if (action === 'removeSubscription') {
      const id = String(req?.id || '').trim();
      const list = readCustomSubs().filter((x) => x.id !== id);
      writeCustomSubs(list);
      return { ok: true, ...buildEnvironmentSummary() };
    }

    if (action === 'startScan') {
      if (activeScan.running) {
        return { ok: true, alreadyRunning: true, ...buildEnvironmentSummary() };
      }
      cancelRequested = false;
      activeScan = {
        id: crypto.randomUUID().slice(0, 8),
        running: true,
        startedAt: Date.now(),
        finishedAt: 0,
        total: 0,
        done: 0,
        iface: '',
        sourcesStatus: [],
        results: [],
        error: ''
      };
      void runBatchScanAsync({
        usOnly: Boolean(req?.usOnly),
        workers: Number(req?.workers) || 6,
        timeoutSec: Number(req?.timeoutSec) || 8
      });
      return { ok: true, ...buildEnvironmentSummary() };
    }

    if (action === 'cancelScan') {
      cancelRequested = true;
      cleanupScanResources();
      activeScan.running = false;
      activeScan.finishedAt = Date.now();
      return { ok: true, ...buildEnvironmentSummary() };
    }

    throw new Error(`不支持的节点扫描操作: ${action}`);
  }

  return {
    handleAction,
    stop: cleanupScanResources
  };
}
