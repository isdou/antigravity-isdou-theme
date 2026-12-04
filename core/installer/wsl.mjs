/**
 * core/installer/wsl.mjs — WSL 2 <-> Windows Host Interop, Endpoint Verification & CLI Bridge
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { stripUtf8Bom, isConfirmedDaemonPid } from '../shared.mjs';

const DISTRO_NAME_RE = /^[A-Za-z0-9._-]{1,128}$/;
const CONTAINER_DISTRO_RE = /^(?:docker-desktop|rancher-|podman-)/i;
const WSL_UNC_PREFIX_RE = /^(?:\\\\wsl(?:\.localhost|\$)|\/\/wsl(?:\.localhost|\$))[\\/]/i;

/**
 * 解码 wsl.exe 输出：wsl.exe 自身消息（如 --list）为 UTF-16LE，Linux 子进程输出为 UTF-8
 */
export function decodeWslOutput(buf) {
  if (typeof buf === 'string') return stripUtf8Bom(buf);
  if (!Buffer.isBuffer(buf) || buf.length === 0) return '';
  const text = buf.includes(0) ? buf.toString('utf16le') : buf.toString('utf8');
  return stripUtf8Bom(text);
}

export function isValidWslDistroName(name) {
  const s = String(name || '').trim();
  return Boolean(s && DISTRO_NAME_RE.test(s) && !/^\.+$/.test(s) && !CONTAINER_DISTRO_RE.test(s));
}

export function parseWslRunningQuietOutput(raw) {
  const out = [];
  for (const line of decodeWslOutput(raw).split(/\r?\n/)) {
    const clean = line.replace(/\0/g, '').trim();
    if (isValidWslDistroName(clean) && !out.includes(clean)) {
      out.push(clean);
    }
  }
  return out;
}

/**
 * 读取 Windows 侧 Antigravity 持久化的 wsl_state.json（2.38.0+ Connect to WSL）
 */
export function readPersistedWslDistro(userDataDir, { fsImpl = fs } = {}) {
  if (!userDataDir) return '';
  try {
    const stateFile = path.join(userDataDir, 'wsl_state.json');
    if (!fsImpl.existsSync(stateFile)) return '';
    const parsed = JSON.parse(stripUtf8Bom(fsImpl.readFileSync(stateFile, 'utf8')));
    return isValidWslDistroName(parsed?.distro) ? String(parsed.distro).trim() : '';
  } catch {
    return '';
  }
}

/**
 * 从进程命令行中提取显式传入的 --wsl-distro=<distro> 参数（供重启时原样保留）
 */
export function extractWslDistroSwitch(cmdLine) {
  const s = String(cmdLine || '');
  const m = s.match(/(?:^|\s)--wsl-distro=([^\s"']+)/) || s.match(/(?:^|\s)--wsl-distro=["']([^"']+)["']/);
  if (!m || !isValidWslDistroName(m[1])) return '';
  return `--wsl-distro=${m[1]}`;
}

export function isWslUncPath(filePath) {
  return WSL_UNC_PREFIX_RE.test(String(filePath || ''));
}

/**
 * 解析 Windows 侧访问指定 WSL 发行版内 ~/.gemini/antigravity(-insiders)/conversations 的 UNC 目录列表
 */
export function resolveWslUncConversationsDirs(distro, geminiSubDir = '.gemini/antigravity', { fsImpl = fs } = {}) {
  if (!isValidWslDistroName(distro)) return [];
  const subRel = geminiSubDir.replace(/\//g, '\\');
  const roots = [`\\\\wsl.localhost\\${distro}`, `\\\\wsl$\\${distro}`];
  const found = [];

  for (const uncRoot of roots) {
    let rootReachable = false;
    const homeDir = `${uncRoot}\\home`;
    try {
      if (fsImpl.existsSync(homeDir)) {
        rootReachable = true;
        for (const ent of fsImpl.readdirSync(homeDir, { withFileTypes: true })) {
          if (!ent.isDirectory() || ent.name.startsWith('.')) continue;
          const convDir = `${homeDir}\\${ent.name}\\${subRel}\\conversations`;
          if (fsImpl.existsSync(convDir) && !found.includes(convDir)) {
            found.push(convDir);
          }
        }
      }
    } catch {}

    try {
      const rootConvDir = `${uncRoot}\\root\\${subRel}\\conversations`;
      if (fsImpl.existsSync(rootConvDir) && !found.includes(rootConvDir)) {
        rootReachable = true;
        found.push(rootConvDir);
      }
    } catch {}

    if (rootReachable) break;
  }

  return found;
}

/**
 * 对位于 \\wsl.localhost / \\wsl$ (9P) 上的 SQLite WAL 数据库制作本地临时只读快照，
 * 避免跨内核 9P 文件系统创建/mmap .db-shm 锁冲突导致 SQLITE_IOERR_SHMOPEN 或阻塞 WSL 内 language_server。
 */
export function prepareReadableSqlitePath(dbPath, { fsImpl = fs, tmpRoot = os.tmpdir() } = {}) {
  if (!isWslUncPath(dbPath)) return dbPath;
  const key = crypto.createHash('sha1').update(String(dbPath)).digest('hex').slice(0, 16);
  const snapDir = path.join(tmpRoot, 'ag-isdou-wsl-db');
  fsImpl.mkdirSync(snapDir, { recursive: true });
  const localDb = path.join(snapDir, `${key}.db`);
  const localWal = `${localDb}-wal`;
  const localShm = `${localDb}-shm`;
  const srcWal = `${dbPath}-wal`;

  let sig = '';
  try {
    const st = fsImpl.statSync(dbPath);
    const wst = fsImpl.statSync(srcWal, { throwIfNoEntry: false });
    sig = `${st.mtimeMs}:${st.size}|${wst ? `${wst.mtimeMs}:${wst.size}` : '0:0'}`;
  } catch {
    return dbPath;
  }

  const sigFile = `${localDb}.sig`;
  try {
    if (fsImpl.existsSync(localDb) && fsImpl.existsSync(sigFile) && fsImpl.readFileSync(sigFile, 'utf8') === sig) {
      return localDb;
    }
  } catch {}

  fsImpl.copyFileSync(dbPath, localDb);
  try {
    if (fsImpl.existsSync(srcWal)) {
      fsImpl.copyFileSync(srcWal, localWal);
    } else if (fsImpl.existsSync(localWal)) {
      fsImpl.unlinkSync(localWal);
    }
  } catch {}
  try {
    if (fsImpl.existsSync(localShm)) fsImpl.unlinkSync(localShm);
  } catch {}
  try {
    fsImpl.writeFileSync(sigFile, sig, 'utf8');
  } catch {}
  return localDb;
}

/**
 * 检测当前进程是否运行在 WSL Linux 子系统内，以及 WSL 内部是否安装了原生 Linux 版 Antigravity
 */
export function detectWslRuntime({ platform = process.platform, env = process.env, fsImpl = fs } = {}) {
  if (platform !== 'linux') {
    return { isWsl: false, bridgeEnabled: false, hasLinuxAntigravity: false };
  }
  const bridgeEnabled = env.ISDOU_WSL_HOST_BRIDGE !== '0';
  let isWsl = Boolean(env.WSL_DISTRO_NAME || env.WSL_INTEROP);
  if (!isWsl) {
    try {
      isWsl =
        fsImpl.existsSync('/proc/sys/fs/binfmt_misc/WSLInterop') ||
        fsImpl.existsSync('/proc/sys/fs/binfmt_misc/WSLInterop-late');
    } catch {}
  }
  if (!isWsl) {
    try {
      const ver = fsImpl.readFileSync('/proc/version', 'utf8');
      isWsl = /microsoft|wsl/i.test(ver);
    } catch {}
  }

  const linuxCandidates = [
    '/usr/bin/antigravity',
    '/usr/bin/antigravity-insiders',
    '/usr/share/antigravity/resources/app/package.json',
    '/opt/Antigravity/resources/app/package.json'
  ];
  const hasLinuxAntigravity = linuxCandidates.some((p) => {
    try {
      return fsImpl.existsSync(p);
    } catch {
      return false;
    }
  });

  return { isWsl, bridgeEnabled, hasLinuxAntigravity };
}

export function resolveWslPowerShellBinary({ fsImpl = fs, spawnSyncImpl = spawnSync } = {}) {
  const staticCandidates = [
    '/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe',
    '/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe'
  ];
  for (const p of staticCandidates) {
    try {
      if (fsImpl.existsSync(p)) return p;
    } catch {}
  }
  try {
    const whichRes = spawnSyncImpl('sh', ['-c', 'command -v powershell.exe'], {
      encoding: 'utf8',
      timeout: 1500
    });
    const found = String(whichRes?.stdout || '').trim();
    if (whichRes?.status === 0 && found && fsImpl.existsSync(found)) return found;
  } catch {}

  try {
    const mounts = fsImpl.readFileSync('/proc/mounts', 'utf8');
    for (const line of mounts.split('\n')) {
      const parts = line.split(/\s+/);
      if (parts.length >= 3 && /^(?:C:\\|C:\/)$/i.test(parts[0])) {
        const candidate = `${parts[1].replace(/\/$/, '')}/Windows/System32/WindowsPowerShell/v1.0/powershell.exe`;
        if (fsImpl.existsSync(candidate)) return candidate;
      }
    }
  } catch {}

  return '';
}

export function windowsPathToWslPath(winPath, { spawnSyncImpl = spawnSync, cMountRoot = '/mnt/c' } = {}) {
  const clean = String(winPath || '').trim();
  if (!clean) return '';
  if (clean.startsWith('/')) return clean;

  try {
    const res = spawnSyncImpl('wslpath', ['-u', clean], { encoding: 'utf8', timeout: 1500 });
    const out = String(res?.stdout || '').trim();
    if (res?.status === 0 && out.startsWith('/')) return out;
  } catch {}

  const driveMatch = /^([A-Za-z]):[\\/](.*)$/.exec(clean);
  if (driveMatch) {
    const drive = driveMatch[1].toLowerCase();
    const rest = driveMatch[2].replace(/\\/g, '/');
    const mountPrefix = cMountRoot.replace(/\/c$/i, '');
    return `${mountPrefix}/${drive}/${rest}`.replace(/\/+/g, '/');
  }
  return '';
}

export function wslPathToWindowsPath(wslPath, { spawnSyncImpl = spawnSync } = {}) {
  const clean = String(wslPath || '').trim();
  if (!clean) return '';
  if (/^[A-Za-z]:[\\/]/.test(clean) || clean.startsWith('\\\\')) return clean;

  try {
    const res = spawnSyncImpl('wslpath', ['-w', clean], { encoding: 'utf8', timeout: 1500 });
    const out = String(res?.stdout || '').trim();
    if (res?.status === 0 && out) return out;
  } catch {}

  const mntMatch = /^\/(?:mnt\/)?([a-zA-Z])\/(.*)$/.exec(clean);
  if (mntMatch) {
    return `${mntMatch[1].toUpperCase()}:\\${mntMatch[2].replace(/\//g, '\\')}`;
  }
  return '';
}

/**
 * 从 WSL 内探测 Windows 宿主机的 Antigravity 安装状态与 Node.js >= 22.13.0 路径
 */
export function probeWindowsHostFromWsl({ fsImpl = fs, spawnSyncImpl = spawnSync } = {}) {
  const psBin = resolveWslPowerShellBinary({ fsImpl, spawnSyncImpl });
  if (!psBin) return null;

  const psScript = [
    `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8`,
    `$ErrorActionPreference = 'SilentlyContinue'`,
    `function Test-Node22([string]$p) {`,
    `  if (-not $p -or -not (Test-Path -LiteralPath $p)) { return $false }`,
    `  $v = (& $p -v 2>$null)`,
    `  if ($v -match '^v?(\\d+)\\.(\\d+)\\.') {`,
    `    $maj = [int]$Matches[1]; $min = [int]$Matches[2]`,
    `    return ($maj -gt 22) -or ($maj -eq 22 -and $min -ge 13)`,
    `  }`,
    `  return $false`,
    `}`,
    `$cands = @()`,
    `$cmd = Get-Command node.exe -ErrorAction SilentlyContinue`,
    `if ($cmd -and $cmd.Source) { $cands += $cmd.Source }`,
    `if ($env:ProgramFiles) { $cands += (Join-Path $env:ProgramFiles 'nodejs\\node.exe') }`,
    `if ($env:LOCALAPPDATA) { $cands += (Join-Path $env:LOCALAPPDATA 'Programs\\nodejs\\node.exe') }`,
    `if ($env:USERPROFILE) {`,
    `  $cands += (Join-Path $env:USERPROFILE '.volta\\bin\\node.exe')`,
    `  $cands += (Join-Path $env:USERPROFILE 'scoop\\apps\\nodejs-lts\\current\\node.exe')`,
    `  $cands += (Join-Path $env:USERPROFILE 'scoop\\apps\\nodejs\\current\\node.exe')`,
    `}`,
    `foreach ($nvmDir in @($env:NVM_HOME, (Join-Path $env:APPDATA 'nvm'))) {`,
    `  if ($nvmDir -and (Test-Path -LiteralPath $nvmDir)) {`,
    `    Get-ChildItem -LiteralPath $nvmDir -Directory | Sort-Object Name -Descending | ForEach-Object { $cands += (Join-Path $_.FullName 'node.exe') }`,
    `  }`,
    `}`,
    `foreach ($fnmBase in @((Join-Path $env:APPDATA 'fnm\\node-versions'), (Join-Path $env:LOCALAPPDATA 'fnm\\node-versions'))) {`,
    `  if ($fnmBase -and (Test-Path -LiteralPath $fnmBase)) {`,
    `    Get-ChildItem -LiteralPath $fnmBase -Directory | Sort-Object Name -Descending | ForEach-Object { $cands += (Join-Path $_.FullName 'installation\\node.exe') }`,
    `  }`,
    `}`,
    `$nodeExe = ''`,
    `foreach ($c in $cands) { if (Test-Node22 $c) { $nodeExe = $c; break } }`,
    `$agPaths = @(`,
    `  (Join-Path $env:LOCALAPPDATA 'Programs\\Antigravity\\Antigravity.exe'),`,
    `  (Join-Path $env:ProgramFiles 'Antigravity\\Antigravity.exe'),`,
    `  (Join-Path $env:LOCALAPPDATA 'Programs\\Antigravity - Insiders\\Antigravity - Insiders.exe'),`,
    `  (Join-Path $env:ProgramFiles 'Antigravity - Insiders\\Antigravity - Insiders.exe'),`,
    `  (Join-Path $env:APPDATA 'Antigravity'),`,
    `  (Join-Path $env:APPDATA 'Antigravity - Insiders')`,
    `)`,
    `$hasAg = $false`,
    `foreach ($ap in $agPaths) { if ($ap -and (Test-Path -LiteralPath $ap)) { $hasAg = $true; break } }`,
    `$wg = Get-Command winget.exe -ErrorAction SilentlyContinue`,
    `@{`,
    `  userProfile = [string]$env:USERPROFILE`,
    `  appData = [string]$env:APPDATA`,
    `  tempDir = [string][IO.Path]::GetTempPath()`,
    `  hasAntigravity = [bool]$hasAg`,
    `  nodeExe = [string]$nodeExe`,
    `  wingetExe = if ($wg -and $wg.Source) { [string]$wg.Source } else { '' }`,
    `} | ConvertTo-Json -Compress`
  ].join('\n');

  const res = spawnSyncImpl(psBin, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript], {
    encoding: 'utf8',
    timeout: 8000
  });
  if (!res || res.status !== 0 || !res.stdout) return null;

  try {
    const info = JSON.parse(stripUtf8Bom(String(res.stdout).trim()));
    if (!info || !info.userProfile) return null;
    const cMountMatch = /^(\/.+?)\/Windows\/System32\/WindowsPowerShell/i.exec(psBin);
    const cMountRoot = cMountMatch ? cMountMatch[1] : '/mnt/c';
    return {
      psBin,
      cMountRoot,
      userProfileWin: String(info.userProfile),
      userProfileWsl: windowsPathToWslPath(info.userProfile, { spawnSyncImpl, cMountRoot }),
      tempDirWin: String(info.tempDir || ''),
      tempDirWsl: windowsPathToWslPath(info.tempDir || '', { spawnSyncImpl, cMountRoot }),
      hasAntigravity: Boolean(info.hasAntigravity),
      nodeExeWin: String(info.nodeExe || ''),
      nodeExeWsl: info.nodeExe ? windowsPathToWslPath(info.nodeExe, { spawnSyncImpl, cMountRoot }) : '',
      wingetExeWin: String(info.wingetExe || ''),
      wingetExeWsl: info.wingetExe ? windowsPathToWslPath(info.wingetExe, { spawnSyncImpl, cMountRoot }) : ''
    };
  } catch {
    return null;
  }
}

function copyTreeFiltered(src, dest, fsImpl = fs) {
  fsImpl.mkdirSync(dest, { recursive: true });
  for (const item of fsImpl.readdirSync(src)) {
    if (item === '.DS_Store') continue;
    const s = path.join(src, item);
    const d = path.join(dest, item);
    const st = fsImpl.lstatSync(s);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) {
      copyTreeFiltered(s, d, fsImpl);
    } else if (st.isFile()) {
      fsImpl.copyFileSync(s, d);
    }
  }
}

function stagePackageTree(sourceRootDir, destDir, fsImpl = fs) {
  fsImpl.mkdirSync(destDir, { recursive: true });
  for (const topFile of ['package.json', 'install.mjs', 'SKILL.md', 'README.md', 'README.en.md', 'LICENSE']) {
    const s = path.join(sourceRootDir, topFile);
    if (fsImpl.existsSync(s)) {
      fsImpl.copyFileSync(s, path.join(destDir, topFile));
    }
  }
  for (const sub of ['core', 'user']) {
    const s = path.join(sourceRootDir, sub);
    if (fsImpl.existsSync(s)) {
      copyTreeFiltered(s, path.join(destDir, sub), fsImpl);
    }
  }
  const srcPb = path.join(sourceRootDir, 'plugins', 'project-board');
  if (fsImpl.existsSync(srcPb)) {
    const destPb = path.join(destDir, 'plugins', 'project-board');
    for (const entry of ['plugin.json', 'mcp_config.json', 'SPEC.md', 'assets', 'bin', 'dist', 'skills', 'src']) {
      const s = path.join(srcPb, entry);
      if (!fsImpl.existsSync(s)) continue;
      const d = path.join(destPb, entry);
      fsImpl.mkdirSync(path.dirname(d), { recursive: true });
      if (fsImpl.statSync(s).isDirectory()) copyTreeFiltered(s, d, fsImpl);
      else fsImpl.copyFileSync(s, d);
    }
  }
}

/**
 * 将 Windows 宿主安装目录同步镜像到 WSL ~/.gemini/antigravity/isdou-theme，
 * 并将 WSL 侧 user 目录软链到 Windows 侧 user 目录，实现双端配置实时互通与 CLI 就地可用。
 */
export function syncWslMirrorFromWindowsTarget({
  winTargetWslPath,
  wslMirrorDir,
  syncUser = false,
  fsImpl = fs
}) {
  if (!winTargetWslPath || !wslMirrorDir || !fsImpl.existsSync(winTargetWslPath)) return;
  if (path.resolve(winTargetWslPath) === path.resolve(wslMirrorDir)) return;

  fsImpl.mkdirSync(wslMirrorDir, { recursive: true });
  for (const docFile of ['package.json', 'install.mjs', 'SKILL.md', 'README.md', 'README.en.md', 'LICENSE']) {
    const s = path.join(winTargetWslPath, docFile);
    const d = path.join(wslMirrorDir, docFile);
    if (fsImpl.existsSync(s)) fsImpl.copyFileSync(s, d);
  }

  const winCore = path.join(winTargetWslPath, 'core');
  const wslCore = path.join(wslMirrorDir, 'core');
  if (fsImpl.existsSync(winCore)) {
    fsImpl.rmSync(wslCore, { recursive: true, force: true });
    copyTreeFiltered(winCore, wslCore, fsImpl);
  }

  const winUser = path.join(winTargetWslPath, 'user');
  const wslUser = path.join(wslMirrorDir, 'user');
  if (fsImpl.existsSync(winUser)) {
    try {
      const existingStat = fsImpl.lstatSync(wslUser, { throwIfNoEntry: false });
      if (existingStat && !existingStat.isSymbolicLink() && existingStat.isDirectory() && !syncUser) {
        for (const item of fsImpl.readdirSync(wslUser)) {
          const s = path.join(wslUser, item);
          const d = path.join(winUser, item);
          if (!fsImpl.existsSync(d) && fsImpl.statSync(s).isFile()) {
            fsImpl.copyFileSync(s, d);
          }
        }
      }
      if (existingStat) {
        fsImpl.rmSync(wslUser, { recursive: true, force: true });
      }
      fsImpl.symlinkSync(winUser, wslUser, 'dir');
    } catch {
      if (!fsImpl.existsSync(wslUser)) {
        copyTreeFiltered(winUser, wslUser, fsImpl);
      }
    }
  }
}

/**
 * 清理旧版本在 WSL Linux 内部误注册的 systemd 守护单元与残留进程（Antigravity GUI 实际运行于 Windows 侧时无需 WSL 内部空转轮询）
 */
export function cleanupStaleWslLinuxDaemon({
  wslHomeDir = os.homedir(),
  tmpDir = os.tmpdir(),
  fsImpl = fs,
  spawnSyncImpl = spawnSync
} = {}) {
  try {
    const unitName = 'antigravity-isdou-theme.service';
    const unitPath = path.join(wslHomeDir, '.config', 'systemd', 'user', unitName);
    if (fsImpl.existsSync(unitPath)) {
      spawnSyncImpl('systemctl', ['--user', 'disable', '--now', unitName], { stdio: 'ignore', timeout: 4000 });
      fsImpl.unlinkSync(unitPath);
      spawnSyncImpl('systemctl', ['--user', 'daemon-reload'], { stdio: 'ignore', timeout: 4000 });
    }
  } catch {}

  try {
    for (const f of fsImpl.readdirSync(tmpDir)) {
      if ((f.startsWith('ag-isdou-daemon-') || f.startsWith('ag-codex-daemon-')) && f.endsWith('.pid')) {
        const pidPath = path.join(tmpDir, f);
        const pid = parseInt(String(fsImpl.readFileSync(pidPath, 'utf8')).trim(), 10);
        if (isConfirmedDaemonPid(pid, ['antigravity-isdou-daemon.mjs', 'isdou-theme'])) {
          try {
            process.kill(pid, 'SIGTERM');
          } catch {}
        }
        try {
          fsImpl.unlinkSync(pidPath);
        } catch {}
      }
    }
  } catch {}
}

const HOST_BRIDGED_SUBCOMMANDS = new Set([
  'install',
  'doctor',
  'verify',
  'relaunch',
  'update',
  'rollback',
  'uninstall'
]);

/**
 * 当在 WSL 内运行 install.mjs 且宿主 Antigravity 位于 Windows 侧时，
 * 自动桥接调用 Windows 侧 node.exe 完成安装、守护进程注册与 CDP 热注入。
 */
export function maybeDelegateCliToWindowsHost({
  subcommand,
  rawArgs = [],
  hasExplicitTargetDir = false,
  sourceRootDir,
  installDirName = 'isdou-theme',
  wslHomeDir = os.homedir(),
  platform = process.platform,
  env = process.env,
  fsImpl = fs,
  spawnSyncImpl = spawnSync
}) {
  if (hasExplicitTargetDir || !HOST_BRIDGED_SUBCOMMANDS.has(subcommand)) {
    return { delegated: false };
  }

  const wsl = detectWslRuntime({ platform, env, fsImpl });
  if (!wsl.isWsl || !wsl.bridgeEnabled || wsl.hasLinuxAntigravity) {
    return { delegated: false };
  }

  let host = probeWindowsHostFromWsl({ fsImpl, spawnSyncImpl });
  if (!host || !host.hasAntigravity || !host.userProfileWsl) {
    return { delegated: false };
  }

  if ((!host.nodeExeWin || !host.nodeExeWsl) && subcommand === 'install' && host.wingetExeWsl) {
    console.log('[WSL Bridge] Windows 侧未检测到 Node.js >= 22.13.0，正在通过 winget 安装 Node.js LTS...');
    spawnSyncImpl(
      host.wingetExeWsl,
      ['install', '-e', '--id', 'OpenJS.NodeJS.LTS', '--accept-package-agreements', '--accept-source-agreements'],
      { stdio: 'inherit', timeout: 300000 }
    );
    host = probeWindowsHostFromWsl({ fsImpl, spawnSyncImpl }) || host;
  }

  if (!host.nodeExeWin || !host.nodeExeWsl) {
    console.error(
      '[WSL Bridge] 检测到 Antigravity 桌面客户端运行在 Windows 宿主侧，但 Windows 侧缺少 Node.js >= 22.13.0。\n' +
        '请在终端执行：`winget.exe install -e --id OpenJS.NodeJS.LTS` 或在 Windows 安装 Node.js 22+ 后重试。'
    );
    return { delegated: true, exitCode: 1 };
  }

  const winTargetWinPath = `${host.userProfileWin.replace(/[\\/]+$/, '')}\\.gemini\\antigravity\\${installDirName}`;
  const winTargetWslPath = `${host.userProfileWsl.replace(/\/+$/, '')}/.gemini/antigravity/${installDirName}`;
  const wslMirrorDir = path.join(wslHomeDir, '.gemini', 'antigravity', installDirName);

  const forwardedArgs = [...rawArgs];
  const firstPositional = forwardedArgs.find((a) => !a.startsWith('-'));
  if (!firstPositional) {
    forwardedArgs.unshift(subcommand);
  }

  let stageWslDir = '';
  try {
    let entryWinPath = `${winTargetWinPath}\\install.mjs`;
    let cwdWsl = winTargetWslPath;

    if (subcommand === 'install' || !fsImpl.existsSync(path.join(winTargetWslPath, 'install.mjs'))) {
      const baseTmpWsl = host.tempDirWsl && fsImpl.existsSync(host.tempDirWsl) ? host.tempDirWsl : path.dirname(winTargetWslPath);
      const stamp = `${process.pid}-${Date.now()}`;
      stageWslDir = path.join(baseTmpWsl, `isdou-wsl-stage-${stamp}`);
      stagePackageTree(sourceRootDir, stageWslDir, fsImpl);
      const stageWinDir = wslPathToWindowsPath(stageWslDir, { spawnSyncImpl });
      if (!stageWinDir) {
        throw new Error(`无法将暂存目录转换为 Windows 路径: ${stageWslDir}`);
      }
      entryWinPath = `${stageWinDir.replace(/[\\/]+$/, '')}\\install.mjs`;
      cwdWsl = stageWslDir;
    }

    console.log(`[WSL Bridge] 已定位 Windows 宿主机 Antigravity，正在通过 Windows Node.js 执行 ${subcommand}...`);
    if (subcommand === 'install' || subcommand === 'uninstall' || subcommand === 'update') {
      cleanupStaleWslLinuxDaemon({ wslHomeDir, fsImpl, spawnSyncImpl });
    }
    const childEnv = { ...env, ISDOU_WSL_HOST_BRIDGE: '0' };
    const run = spawnSyncImpl(
      host.nodeExeWsl,
      ['--disable-warning=ExperimentalWarning', entryWinPath, ...forwardedArgs],
      {
        cwd: fsImpl.existsSync(cwdWsl) ? cwdWsl : undefined,
        env: childEnv,
        stdio: 'inherit'
      }
    );

    const exitCode = typeof run?.status === 'number' ? run.status : 1;
    if (exitCode === 0 && ['install', 'update', 'rollback'].includes(subcommand)) {
      const syncUser = forwardedArgs.includes('--sync-user');
      syncWslMirrorFromWindowsTarget({
        winTargetWslPath,
        wslMirrorDir,
        syncUser,
        fsImpl
      });
    }
    return { delegated: true, exitCode };
  } finally {
    if (stageWslDir) {
      try {
        fsImpl.rmSync(stageWslDir, { recursive: true, force: true });
      } catch {}
    }
  }
}
