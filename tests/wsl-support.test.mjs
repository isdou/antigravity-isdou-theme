import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import {
  WSL_PORT_OWNER_SCRIPT,
  ownsWorkbenchEndpoint,
  wslOwnsWorkbenchPort
} from '../core/daemon/host-endpoint.mjs';
import {
  decodeWslOutput,
  detectWslRuntime,
  extractWslDistroSwitch,
  isWslUncPath,
  maybeDelegateCliToWindowsHost,
  parseWslRunningQuietOutput,
  prepareReadableSqlitePath,
  readPersistedWslDistro,
  resolveWslUncConversationsDirs,
  windowsPathToWslPath,
  wslPathToWindowsPath
} from '../core/installer/wsl.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

test('WSL output decoder, distro filter, wsl_state.json reader and --wsl-distro switch extractor work cleanly', () => {
  const utf16Raw = Buffer.from('\uFEFFUbuntu-24.04\r\ndocker-desktop\r\npodman-machine-default\r\nDebian\r\n', 'utf16le');
  assert.deepEqual(parseWslRunningQuietOutput(utf16Raw), ['Ubuntu-24.04', 'Debian']);
  assert.equal(decodeWslOutput(Buffer.from('hello\n', 'utf8')), 'hello\n');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-wsl-state-'));
  try {
    fs.writeFileSync(path.join(tmp, 'wsl_state.json'), JSON.stringify({ distro: 'Ubuntu-24.04' }), 'utf8');
    assert.equal(readPersistedWslDistro(tmp), 'Ubuntu-24.04');
    fs.writeFileSync(path.join(tmp, 'wsl_state.json'), JSON.stringify({ distro: 'docker-desktop' }), 'utf8');
    assert.equal(readPersistedWslDistro(tmp), '');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  assert.equal(
    extractWslDistroSwitch('"C:\\Program Files\\Antigravity\\Antigravity.exe" --remote-debugging-port=0 --wsl-distro=Ubuntu-24.04'),
    '--wsl-distro=Ubuntu-24.04'
  );
  assert.equal(extractWslDistroSwitch('Antigravity.exe --wsl-distro=../bad'), '');

  assert.equal(
    windowsPathToWslPath('C:\\Users\\zhijie\\AppData\\Roaming', { spawnSyncImpl: () => ({ status: 1 }) }),
    '/mnt/c/Users/zhijie/AppData/Roaming'
  );
  assert.equal(
    wslPathToWindowsPath('/mnt/c/Users/zhijie/.gemini', { spawnSyncImpl: () => ({ status: 1 }) }),
    'C:\\Users\\zhijie\\.gemini'
  );
});

test('WSL_PORT_OWNER_SCRIPT verifies Antigravity language_server socket ownership and rejects untrusted listeners', { skip: process.platform === 'win32' }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-wsl-proc-'));
  try {
    const procRoot = path.join(tmp, 'proc');
    fs.mkdirSync(path.join(procRoot, 'net'), { recursive: true });
    const binsDir = path.join(tmp, 'home', 'zhijie', '.antigravity-server', 'bin', '2.38.0');
    const usrBinDir = path.join(tmp, 'usr', 'bin');
    fs.mkdirSync(binsDir, { recursive: true });
    fs.mkdirSync(usrBinDir, { recursive: true });
    const lsBin = path.join(binsDir, 'language_server');
    const nodeBin = path.join(usrBinDir, 'node');
    fs.writeFileSync(lsBin, '');
    fs.writeFileSync(nodeBin, '');

    // PID 101: Antigravity WSL language_server holding socket:[55001] (port 54321 = 0xD431) and client socket:[88888]
    fs.mkdirSync(path.join(procRoot, '101', 'fd'), { recursive: true });
    fs.symlinkSync(lsBin, path.join(procRoot, '101', 'exe'));
    fs.symlinkSync('socket:[88888]', path.join(procRoot, '101', 'fd', '3'));
    fs.symlinkSync('socket:[55001]', path.join(procRoot, '101', 'fd', '7'));

    // PID 202: User dev server (/usr/bin/node) holding socket:[66002] (port 3000 = 0x0BB8)
    fs.mkdirSync(path.join(procRoot, '202', 'fd'), { recursive: true });
    fs.symlinkSync(nodeBin, path.join(procRoot, '202', 'exe'));
    fs.symlinkSync('socket:[66002]', path.join(procRoot, '202', 'fd', '12'));

    fs.writeFileSync(
      path.join(procRoot, 'net', 'tcp'),
      [
        '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode',
        '   0: 0100007F:D431 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 55001 1 0000000000000000 100 0 0 10 0',
        '   1: 0100007F:0BB8 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 66002 1 0000000000000000 100 0 0 10 0'
      ].join('\n') + '\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(procRoot, 'net', 'tcp6'),
      '  sl  local_address                         remote_address                        st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode\n',
      'utf8'
    );

    const scriptUnderMockProc = WSL_PORT_OWNER_SCRIPT.replaceAll('/proc', procRoot);
    const runProbe = (hexPort) =>
      spawnSync('/bin/sh', ['-c', scriptUnderMockProc, 'sh', hexPort], { encoding: 'utf8' });

    assert.equal(runProbe('D431').status, 0, 'WSL language_server 监听端口应校验通过');
    assert.equal(runProbe('0BB8').status, 1, 'WSL 内普通 node 开发服务器端口必须被拒绝');
    assert.equal(runProbe('9999').status, 1, '无监听的端口必须返回失败');

    // 若同一端口在 IPv6 上还存在非 language_server 持有的监听 inode，也必须拒绝
    fs.writeFileSync(
      path.join(procRoot, 'net', 'tcp6'),
      [
        '  sl  local_address                         remote_address                        st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode',
        '   0: 00000000000000000000000000000001:D431 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 66002 1 0000000000000000 100 0 0 10 0'
      ].join('\n') + '\n',
      'utf8'
    );
    assert.equal(runProbe('D431').status, 1, '混合非受信监听者的端口必须被拒绝');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('ownsWorkbenchEndpoint on win32 supports local LS, WSL NAT relay, and WSL mirrored mode while blocking dev servers', async () => {
  const hostExe = 'c:\\users\\jay\\appdata\\local\\programs\\antigravity\\antigravity.exe';
  const localLsExe = 'c:\\users\\jay\\appdata\\local\\programs\\antigravity\\resources\\bin\\language_server.exe';
  const wslRelayExe = 'c:\\program files\\wsl\\wslrelay.exe';
  const nodeExe = 'c:\\program files\\nodejs\\node.exe';

  let wslCalls = 0;
  const mockFs = {
    existsSync: (p) => {
      const s = String(p).toLowerCase();
      return s.endsWith('\\wsl.exe') || s.endsWith('\\antigravity\\wsl_state.json');
    },
    readFileSync: () => JSON.stringify({ distro: 'Ubuntu-24.04' })
  };

  // 1. Windows 本地模式：直接命中同目录 language_server.exe，不调用 wsl.exe
  assert.equal(
    await ownsWorkbenchEndpoint(9222, 'https://127.0.0.1:51000/', {
      platform: 'win32',
      images: new Map([
        [9222, new Set([hostExe])],
        [51000, new Set([localLsExe])]
      ]),
      fsImpl: mockFs,
      execImpl: async () => {
        wslCalls += 1;
        return { stdout: '' };
      }
    }),
    true
  );
  assert.equal(wslCalls, 0);

  // 2. Windows 本地普通 node.exe 开发端口：立即拒绝，不调用 wsl.exe
  assert.equal(
    await ownsWorkbenchEndpoint(9222, 'http://localhost:3000/', {
      platform: 'win32',
      images: new Map([
        [9222, new Set([hostExe])],
        [3000, new Set([nodeExe])]
      ]),
      fsImpl: mockFs,
      execImpl: async () => {
        wslCalls += 1;
        return { stdout: '' };
      }
    }),
    false
  );
  assert.equal(wslCalls, 0);

  // 3. Connect to WSL (NAT 模式 wslrelay.exe 转发) + WSL 内为 Antigravity language_server -> 放行
  const wslExecMock = async (_cmd, args) => {
    wslCalls += 1;
    if (args.includes('--list')) {
      return { stdout: Buffer.from('Ubuntu-24.04\r\n', 'utf16le') };
    }
    const hexPort = args[args.length - 1];
    if (args.includes('Ubuntu-24.04') && hexPort === (54321).toString(16).toUpperCase().padStart(4, '0')) {
      return { stdout: '' };
    }
    throw new Error('non-zero exit');
  };

  assert.equal(
    await ownsWorkbenchEndpoint(9222, 'https://127.0.0.1:54321/', {
      platform: 'win32',
      env: { SystemRoot: 'C:\\Windows', APPDATA: 'C:\\Users\\jay\\AppData\\Roaming' },
      images: new Map([
        [9222, new Set([hostExe])],
        [54321, new Set([wslRelayExe])]
      ]),
      fsImpl: mockFs,
      execImpl: wslExecMock
    }),
    true
  );

  // 4. Connect to WSL (Mirrored 网络模式，Win32 Get-NetTCPConnection 无记录) + WSL 内为 language_server -> 放行
  assert.equal(
    await ownsWorkbenchEndpoint(9222, 'https://127.0.0.1:54321/', {
      platform: 'win32',
      env: { SystemRoot: 'C:\\Windows', APPDATA: 'C:\\Users\\jay\\AppData\\Roaming' },
      images: new Map([
        [9222, new Set([hostExe])],
        [54321, new Set()]
      ]),
      fsImpl: mockFs,
      execImpl: wslExecMock
    }),
    true
  );

  // 5. Connect to WSL 模式下内置浏览器访问 WSL 内的 localhost:3000 (非 language_server) -> 严格拒绝
  assert.equal(
    await ownsWorkbenchEndpoint(9222, 'http://localhost:3000/', {
      platform: 'win32',
      env: { SystemRoot: 'C:\\Windows', APPDATA: 'C:\\Users\\jay\\AppData\\Roaming' },
      images: new Map([
        [9222, new Set([hostExe])],
        [3000, new Set([wslRelayExe])]
      ]),
      fsImpl: mockFs,
      execImpl: wslExecMock
    }),
    false
  );

  // 6. wslOwnsWorkbenchPort 在非 win32 平台安全返回 false
  assert.equal(await wslOwnsWorkbenchPort(54321, hostExe, { platform: 'darwin' }), false);
});

test('resolveWslUncConversationsDirs & prepareReadableSqlitePath handle WSL UNC paths safely', () => {
  assert.equal(isWslUncPath('\\\\wsl.localhost\\Ubuntu-24.04\\home\\jay\\.gemini\\antigravity\\conversations\\a.db'), true);
  assert.equal(isWslUncPath('\\\\wsl$\\Ubuntu\\home\\jay\\a.db'), true);
  assert.equal(isWslUncPath('/Users/jay/.gemini/antigravity/conversations/a.db'), false);

  const existing = new Set([
    '\\\\wsl.localhost\\Ubuntu-24.04\\home',
    '\\\\wsl.localhost\\Ubuntu-24.04\\home\\jay\\.gemini\\antigravity\\conversations'
  ]);
  const dirs = resolveWslUncConversationsDirs('Ubuntu-24.04', '.gemini/antigravity', {
    fsImpl: {
      existsSync: (p) => existing.has(p),
      readdirSync: () => [{ name: 'jay', isDirectory: () => true }]
    }
  });
  assert.deepEqual(dirs, ['\\\\wsl.localhost\\Ubuntu-24.04\\home\\jay\\.gemini\\antigravity\\conversations']);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-wsl-db-snap-'));
  try {
    const fakeUncDb = '\\\\wsl.localhost\\Ubuntu-24.04\\home\\jay\\conv.db';
    const fakeFiles = new Map([
      [fakeUncDb, { content: Buffer.from('sqlite-main-v1'), mtimeMs: 1000 }],
      [`${fakeUncDb}-wal`, { content: Buffer.from('wal-frames-v1'), mtimeMs: 1005 }]
    ]);
    const hybridFs = {
      mkdirSync: (...a) => fs.mkdirSync(...a),
      existsSync: (p) => (fakeFiles.has(p) ? true : fs.existsSync(p)),
      statSync: (p, opts) => {
        if (fakeFiles.has(p)) {
          const item = fakeFiles.get(p);
          return { mtimeMs: item.mtimeMs, size: item.content.length };
        }
        return fs.statSync(p, opts);
      },
      readFileSync: (p, enc) => (fakeFiles.has(p) ? fakeFiles.get(p).content : fs.readFileSync(p, enc)),
      writeFileSync: (...a) => fs.writeFileSync(...a),
      unlinkSync: (...a) => fs.unlinkSync(...a),
      copyFileSync: (src, dest) => {
        if (fakeFiles.has(src)) {
          fs.writeFileSync(dest, fakeFiles.get(src).content);
        } else {
          fs.copyFileSync(src, dest);
        }
      }
    };

    const snapPath = prepareReadableSqlitePath(fakeUncDb, { fsImpl: hybridFs, tmpRoot: tmp });
    assert.notEqual(snapPath, fakeUncDb);
    assert.equal(fs.readFileSync(snapPath, 'utf8'), 'sqlite-main-v1');
    assert.equal(fs.readFileSync(`${snapPath}-wal`, 'utf8'), 'wal-frames-v1');

    // WAL checkpoint 清空后再次读取，旧的本地 -wal 必须同步清理
    fakeFiles.delete(`${fakeUncDb}-wal`);
    fakeFiles.set(fakeUncDb, { content: Buffer.from('sqlite-main-v2'), mtimeMs: 2000 });
    const snapPath2 = prepareReadableSqlitePath(fakeUncDb, { fsImpl: hybridFs, tmpRoot: tmp });
    assert.equal(snapPath2, snapPath);
    assert.equal(fs.readFileSync(snapPath2, 'utf8'), 'sqlite-main-v2');
    assert.equal(fs.existsSync(`${snapPath2}-wal`), false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('maybeDelegateCliToWindowsHost bridges WSL install/update to Windows host Node, cleans stale WSL unit, and symlinks user dir', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-wsl-bridge-'));
  try {
    const fakeWinRoot = path.join(tmp, 'mnt', 'c');
    const fakeWinProfileWsl = path.join(fakeWinRoot, 'Users', 'jay');
    const fakeWinTempWsl = path.join(fakeWinProfileWsl, 'AppData', 'Local', 'Temp');
    const fakeWinNodeWsl = path.join(fakeWinRoot, 'Program Files', 'nodejs', 'node.exe');
    const fakePsBin = path.join(fakeWinRoot, 'Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const fakeWslHome = path.join(tmp, 'wsl-home');

    fs.mkdirSync(fakeWinTempWsl, { recursive: true });
    fs.mkdirSync(path.dirname(fakeWinNodeWsl), { recursive: true });
    fs.mkdirSync(path.dirname(fakePsBin), { recursive: true });
    fs.writeFileSync(fakeWinNodeWsl, '');
    fs.writeFileSync(fakePsBin, '');

    // 预置旧版遗留的 WSL systemd 单元与用户自定义配置，验证自动清理与无损迁移
    const staleUnit = path.join(fakeWslHome, '.config', 'systemd', 'user', 'antigravity-isdou-theme.service');
    fs.mkdirSync(path.dirname(staleUnit), { recursive: true });
    fs.writeFileSync(staleUnit, '[Unit]\nDescription=stale\n', 'utf8');
    const preWslCustomCss = path.join(fakeWslHome, '.gemini', 'antigravity', 'isdou-theme', 'user', 'my-note.css');
    fs.mkdirSync(path.dirname(preWslCustomCss), { recursive: true });
    fs.writeFileSync(preWslCustomCss, '/* keep-me */', 'utf8');

    const winTargetWsl = path.join(fakeWinProfileWsl, '.gemini', 'antigravity', 'isdou-theme');
    const recordedCalls = [];

    const mockFs = Object.create(fs);
    mockFs.existsSync = (p) => {
      if (p === '/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe') return true;
      if (
        p === '/usr/bin/antigravity' ||
        p === '/usr/bin/antigravity-insiders' ||
        p === '/usr/share/antigravity/resources/app/package.json' ||
        p === '/opt/Antigravity/resources/app/package.json'
      ) {
        return false;
      }
      return fs.existsSync(p);
    };

    const mockSpawnSync = (cmd, argv, opts) => {
      recordedCalls.push({ cmd, argv, env: opts?.env });
      if (String(cmd).endsWith('powershell.exe')) {
        return {
          status: 0,
          stdout: JSON.stringify({
            userProfile: 'C:\\Users\\jay',
            appData: 'C:\\Users\\jay\\AppData\\Roaming',
            tempDir: 'C:\\Users\\jay\\AppData\\Local\\Temp',
            hasAntigravity: true,
            nodeExe: 'C:\\Program Files\\nodejs\\node.exe',
            wingetExe: ''
          })
        };
      }
      if (cmd === 'wslpath') {
        const flag = argv[0];
        const target = argv[1];
        if (flag === '-u') {
          const rel = target.replace(/^[A-Za-z]:\\/, '').replace(/\\/g, '/');
          return { status: 0, stdout: `${fakeWinRoot}/${rel}\n` };
        }
        if (flag === '-w') {
          const rel = path.relative(fakeWinRoot, target).split(path.sep).join('\\');
          return { status: 0, stdout: `C:\\${rel}\n` };
        }
      }
      if (cmd === fakeWinNodeWsl) {
        // 断言暂存目录已经包含完整安装包，且模拟 Windows 侧完成安装落盘
        const winEntryArg = argv[1];
        assert.match(winEntryArg, /^C:\\Users\\jay\\AppData\\Local\\Temp\\isdou-wsl-stage-.*\\install\.mjs$/);
        assert.equal(opts?.env?.ISDOU_WSL_HOST_BRIDGE, '0');
        fs.mkdirSync(path.join(winTargetWsl, 'core'), { recursive: true });
        fs.mkdirSync(path.join(winTargetWsl, 'user'), { recursive: true });
        fs.writeFileSync(path.join(winTargetWsl, 'install.mjs'), '// win-installed\n', 'utf8');
        fs.writeFileSync(path.join(winTargetWsl, 'package.json'), '{"name":"antigravity-isdou-theme"}\n', 'utf8');
        fs.writeFileSync(path.join(winTargetWsl, 'core', 'daemon.mjs'), '// daemon\n', 'utf8');
        fs.writeFileSync(path.join(winTargetWsl, 'user', 'config.json'), '{"preset":"linear-dark"}\n', 'utf8');
        return { status: 0 };
      }
      return { status: 0, stdout: '' };
    };

    assert.deepEqual(
      detectWslRuntime({ platform: 'linux', env: { WSL_DISTRO_NAME: 'Ubuntu-24.04' }, fsImpl: mockFs }),
      { isWsl: true, bridgeEnabled: true, hasLinuxAntigravity: false }
    );

    // 显式指定 --target-dir 时绝不劫持
    assert.equal(
      maybeDelegateCliToWindowsHost({
        subcommand: 'install',
        rawArgs: ['install', '--target-dir', '/tmp/custom'],
        hasExplicitTargetDir: true,
        sourceRootDir: REPO_ROOT,
        wslHomeDir: fakeWslHome,
        platform: 'linux',
        env: { WSL_DISTRO_NAME: 'Ubuntu-24.04' },
        fsImpl: mockFs,
        spawnSyncImpl: mockSpawnSync
      }).delegated,
      false
    );

    // 正常在 WSL 内运行 `--dark`（隐式 install）：自动桥接 Windows Node、清理残留 systemd、同步镜像并软链 user 目录
    const res = maybeDelegateCliToWindowsHost({
      subcommand: 'install',
      rawArgs: ['--dark', '--auto-update'],
      hasExplicitTargetDir: false,
      sourceRootDir: REPO_ROOT,
      wslHomeDir: fakeWslHome,
      platform: 'linux',
      env: { WSL_DISTRO_NAME: 'Ubuntu-24.04' },
      fsImpl: mockFs,
      spawnSyncImpl: mockSpawnSync
    });

    assert.deepEqual(res, { delegated: true, exitCode: 0 });
    assert.equal(fs.existsSync(staleUnit), false, '旧版遗留的 WSL systemd service 应被自动清理');

    const wslMirror = path.join(fakeWslHome, '.gemini', 'antigravity', 'isdou-theme');
    assert.equal(fs.existsSync(path.join(wslMirror, 'install.mjs')), true);
    assert.equal(fs.lstatSync(path.join(wslMirror, 'user')).isSymbolicLink(), true);
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(wslMirror, 'user', 'config.json'), 'utf8')).preset,
      'linear-dark'
    );
    assert.equal(fs.readFileSync(path.join(winTargetWsl, 'user', 'my-note.css'), 'utf8'), '/* keep-me */');

    // 暂存目录必须在执行完毕后自动清理
    const remainingStages = fs.readdirSync(fakeWinTempWsl).filter((n) => n.startsWith('isdou-wsl-stage-'));
    assert.deepEqual(remainingStages, []);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
