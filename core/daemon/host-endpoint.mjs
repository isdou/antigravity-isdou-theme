import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const isHostBinary = file => /^antigravity(?:\s*-\s*insiders)?(?:\.exe)?$/i.test(path.basename(file));
const localHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);

async function listenerImages(ports) {
  const images = new Map(ports.map(port => [port, new Set()]));
  if (process.platform === 'darwin') {
    await Promise.all(ports.map(async port => {
      const { stdout } = await exec('/usr/sbin/lsof', ['-nP', '-a', '-iTCP:' + port, '-sTCP:LISTEN', '-t'], { timeout: 2500 });
      for (const pid of new Set(stdout.trim().split(/\s+/))) {
        const command = await exec('/bin/ps', ['-p', pid, '-o', 'comm='], { timeout: 1000 });
        images.get(port).add(await fs.realpath(command.stdout.trim()));
      }
    }));
  } else if (process.platform === 'win32') {
    // All interpolated values are validated integer ports.
    const script = `[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; Get-NetTCPConnection -State Listen -LocalPort ${ports.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { $p=(Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).Path; if ($p) { Write-Output ("{0}|{1}" -f $_.LocalPort,$p) } }`;
    const { stdout } = await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 5000 });
    for (const line of stdout.trim().split(/\r?\n/)) {
      const sep = line.indexOf('|');
      if (sep > 0) images.get(Number(line.slice(0, sep)))?.add(line.slice(sep + 1).toLowerCase());
    }
  } else if (process.platform === 'linux') {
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
// to the same installation before treating an HTTP workbench as an Antigravity document.
export async function ownsWorkbenchEndpoint(debugPort, urlText) {
  try {
    const url = new URL(urlText);
    const loopbackWeb = ['http:', 'https:'].includes(url.protocol) && localHosts.has(url.hostname);
    const webPort = loopbackWeb ? Number(url.port || (url.protocol === 'https:' ? 443 : 80)) : null;
    const ports = [...new Set([debugPort, ...(webPort ? [webPort] : [])])];
    if (!ports.every(p => Number.isInteger(p) && p > 0 && p <= 65535)) return false;
    const images = await listenerImages(ports);
    for (const host of images.get(debugPort)) {
      if (!isHostBinary(host)) continue;
      const root = process.platform === 'darwin' ? path.dirname(path.dirname(host)) : path.dirname(host);
      if (process.platform === 'darwin' && !/\/antigravity(?: - insiders)?\.app\/Contents$/i.test(root)) continue;
      if (!loopbackWeb) return true;
      const servers = [...images.get(webPort)];
      if (servers.length && servers.every(exe => exe === host || exe.startsWith(root + path.sep))) return true;
    }
  } catch { /* Missing process information grants no access. */ }
  return false;
}
