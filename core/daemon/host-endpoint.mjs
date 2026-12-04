import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  decodeWslOutput,
  isValidWslDistroName,
  parseWslRunningQuietOutput,
  readPersistedWslDistro
} from '../installer/wsl.mjs';

const exec = promisify(execFile);
const isHostBinary = file => /^antigravity(?:\s*-\s*insiders)?(?:\.exe)?$/i.test(path.basename(file));
const isWslRelayBinary = file => /^(?:wslrelay|wslhost)\.exe$/i.test(path.basename(file));
const localHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);

export const WSL_PORT_OWNER_SCRIPT = [
  'target=":$1"',
  'remaining=" "',
  'for f in /proc/net/tcp /proc/net/tcp6; do',
  '  [ -r "$f" ] || continue',
  '  while read -r _ loc _ st _ _ _ _ _ ino _; do',
  '    case "$st:$loc:$ino" in',
  '      0A:*"$target":*[1-9]*)',
  '        case "$remaining" in',
  '          *" $ino "*) ;;',
  '          *) remaining="${remaining}${ino} " ;;',
  '        esac',
  '        ;;',
  '    esac',
  '  done < "$f"',
  'done',
  '[ "$remaining" != " " ] || exit 1',
  'for p in /proc/[0-9]*; do',
  '  exe=$(readlink "$p/exe" 2>/dev/null) || continue',
  '  clean_exe=${exe%" (deleted)"}',
  '  case "$clean_exe" in',
  '    */.antigravity-server/*/language_server*|*/.antigravity-server/*/language-server*|*/antigravity*/language_server*|*/Antigravity*/language_server*)',
  '      for fd in "$p"/fd/*; do',
  '        lk=$(readlink "$fd" 2>/dev/null) || continue',
  '        case "$lk" in',
  '          socket:\\[*?\\])',
  '            ino=${lk#socket:\\[}',
  '            ino=${ino%\\]}',
  '            case "$remaining" in',
  '              *" $ino "*) remaining="${remaining%% $ino *} ${remaining#* $ino }" ;;',
  '            esac',
  '            ;;',
  '        esac',
  '      done',
  '      ;;',
  '  esac',
  'done',
  'case "$remaining" in',
  '  *[0-9]*) exit 1 ;;',
  '  *) exit 0 ;;',
  'esac'
].join('\n');

export async function wslOwnsWorkbenchPort(webPort, hostExe, {
  platform = process.platform,
  env = process.env,
  fsImpl = fsSync,
  execImpl = exec
} = {}) {
  if (platform !== 'win32' || !Number.isInteger(webPort) || webPort <= 0 || webPort > 65535) {
    return false;
  }
  const wslExe = path.win32.join(env.SystemRoot || 'C:\\Windows', 'System32', 'wsl.exe');
  if (!fsImpl.existsSync(wslExe)) return false;

  const appData = env.APPDATA || path.win32.join(os.homedir(), 'AppData', 'Roaming');
  const isInsiders = /insiders/i.test(path.win32.basename(String(hostExe || '')));
  const orderedAppDirs = isInsiders
    ? ['Antigravity - Insiders', 'Antigravity']
    : ['Antigravity', 'Antigravity - Insiders'];

  const distros = [];
  for (const dirName of orderedAppDirs) {
    const persisted = readPersistedWslDistro(path.win32.join(appData, dirName), { fsImpl });
    if (persisted && !distros.includes(persisted)) distros.push(persisted);
  }

  try {
    const { stdout } = await execImpl(wslExe, ['--list', '--running', '--quiet'], {
      encoding: 'buffer',
      windowsHide: true,
      timeout: 2500
    });
    for (const d of parseWslRunningQuietOutput(stdout)) {
      if (!distros.includes(d)) distros.push(d);
    }
  } catch {}

  if (distros.length === 0) return false;

  const hexPort = webPort.toString(16).toUpperCase().padStart(4, '0');
  for (const distro of distros) {
    if (!isValidWslDistroName(distro)) continue;
    try {
      await execImpl(
        wslExe,
        ['-d', distro, '--exec', 'sh', '-c', WSL_PORT_OWNER_SCRIPT, 'sh', hexPort],
        { windowsHide: true, timeout: 3000 }
      );
      return true;
    } catch {}
  }
  return false;
}

async function listenerImages(ports, { platform = process.platform, execImpl = exec } = {}) {
  const images = new Map(ports.map(port => [port, new Set()]));
  if (platform === 'darwin') {
    await Promise.all(ports.map(async port => {
      const { stdout } = await execImpl('/usr/sbin/lsof', ['-nP', '-a', '-iTCP:' + port, '-sTCP:LISTEN', '-t'], { timeout: 2500 });
      for (const pid of new Set(stdout.trim().split(/\s+/))) {
        const command = await execImpl('/bin/ps', ['-p', pid, '-o', 'comm='], { timeout: 1000 });
        images.get(port).add(await fs.realpath(command.stdout.trim()));
      }
    }));
  } else if (platform === 'win32') {
    // All interpolated values are validated integer ports.
    const script = `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Get-NetTCPConnection -State Listen -LocalPort ${ports.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { $p=(Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).Path; if ($p) { Write-Output ("{0}|{1}" -f $_.LocalPort,$p) } }`;
    const { stdout } = await execImpl('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 5000 });
    for (const line of String(stdout).trim().split(/\r?\n/)) {
      const sep = line.indexOf('|');
      if (sep > 0) images.get(Number(line.slice(0, sep)))?.add(line.slice(sep + 1).toLowerCase());
    }
  } else if (platform === 'linux') {
    const sockets = new Map();
    for (const table of ['tcp', 'tcp6']) {
      const raw = await fs.readFile('/proc/net/' + table, 'utf8').catch(() => '');
      for (const line of raw.trim().split('\n').slice(1)) {
        const fields = line.trim().split(/\s+/);
        const port = Number.parseInt(fields[1]?.split(':')[1], 16);
        if (fields[3] === '0A' && images.has(port)) sockets.set('socket:[' + fields[9] + ']', port);
      }
    }
    for (const pid of await fs.readdir('/proc')) {
      if (!/^\d+$/.test(pid)) continue;
      const base = '/proc/' + pid;
      try {
        const exe = await fs.readlink(base + '/exe');
        if (!isHostBinary(exe) && !/language[_-]server/i.test(path.basename(exe))) continue;
        for (const fd of await fs.readdir(base + '/fd')) {
          const port = sockets.get(await fs.readlink(base + '/fd/' + fd).catch(() => ''));
          if (port) images.get(port).add(exe);
        }
      } catch { /* Other users' processes and exited descriptors are not candidates. */ }
    }
  }
  return images;
}

// Loopback servers are shared by all local applications. Require both listeners to belong
// to the same installation (or Antigravity's provisioned WSL language_server) before treating
// an HTTP workbench as an Antigravity document.
export async function ownsWorkbenchEndpoint(debugPort, urlText, runtimeOpts = {}) {
  const platform = runtimeOpts.platform || process.platform;
  const pathApi = platform === 'win32' ? path.win32 : path;
  try {
    const url = new URL(urlText);
    const loopbackWeb = ['http:', 'https:'].includes(url.protocol) && localHosts.has(url.hostname);
    const webPort = loopbackWeb ? Number(url.port || (url.protocol === 'https:' ? 443 : 80)) : null;
    const ports = [...new Set([debugPort, ...(webPort ? [webPort] : [])])];
    if (!ports.every(p => Number.isInteger(p) && p > 0 && p <= 65535)) return false;
    const images = runtimeOpts.images || await listenerImages(ports, runtimeOpts);
    for (const host of images.get(debugPort) || []) {
      if (!isHostBinary(pathApi.basename(host))) continue;
      const root = platform === 'darwin' ? pathApi.dirname(pathApi.dirname(host)) : pathApi.dirname(host);
      if (platform === 'darwin' && !/\/antigravity(?: - insiders)?\.app\/Contents$/i.test(root)) continue;
      if (!loopbackWeb) return true;
      const servers = [...(images.get(webPort) || [])];
      if (servers.length && servers.every(exe => exe === host || exe.startsWith(root + pathApi.sep))) return true;
      if (platform === 'win32' && servers.every(exe => isWslRelayBinary(pathApi.basename(exe)))) {
        if (await wslOwnsWorkbenchPort(webPort, host, runtimeOpts)) return true;
      }
    }
  } catch { /* Missing process information grants no access. */ }
  return false;
}
