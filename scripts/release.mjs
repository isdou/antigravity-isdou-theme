#!/usr/bin/env node
/**
 * 自动化发版与多渠道同步脚本（GitHub Release + npm + Homebrew Tap + 本机热装）
 *
 * 用法示例：
 *   npm run release -- patch             # 自动递增修订号 (如 0.5.5 -> 0.5.6) 并全渠道发布
 *   npm run release -- 0.6.0             # 指定版本号发布
 *   npm run release -- --dry-run patch   # 仅预览变更与命令，不修改文件、不打标签、不推送
 *   npm run release -- 0.5.6 --otp=123456
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractReleaseNoteTitles, upsertReleaseNote } from './sync-release-notes.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');
const MAIN_REPO = 'isdou/antigravity-isdou-theme';
const TAP_REPO = 'isdou/homebrew-tap';
const HOMEPAGE_URL = 'https://theme.isdou.dev/';
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export function compareSemver(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

/** 根据当前版本与 bump 规则（patch / minor / major / X.Y.Z）计算并校验目标版本号 */
export function resolveNextVersion(currentVersion, spec) {
  const cur = String(currentVersion || '').trim().replace(/^v/i, '');
  if (!SEMVER_RE.test(cur)) {
    throw new Error(`当前版本号格式无效: ${currentVersion}`);
  }
  const cleanSpec = String(spec || '').trim();
  if (!cleanSpec) {
    throw new Error('请指定目标版本（如 patch、minor、major 或 0.5.6）。');
  }
  const [maj, min, pat] = cur.split('.').map(Number);
  let next;
  if (cleanSpec === 'patch') next = `${maj}.${min}.${pat + 1}`;
  else if (cleanSpec === 'minor') next = `${maj}.${min + 1}.0`;
  else if (cleanSpec === 'major') next = `${maj + 1}.0.0`;
  else {
    next = cleanSpec.replace(/^v/i, '');
    if (!SEMVER_RE.test(next)) {
      throw new Error(`无效的版本参数: ${spec}（支持 patch / minor / major / X.Y.Z）`);
    }
  }
  if (compareSemver(next, cur) <= 0) {
    throw new Error(`目标版本 (${next}) 必须高于当前版本 (${cur})。`);
  }
  return next;
}

/** 生成用于 isdou/homebrew-tap 的 Ruby Formula 定义 */
export function renderHomebrewFormula({ version, sha256, repo = MAIN_REPO, homepage = HOMEPAGE_URL }) {
  if (!SEMVER_RE.test(String(version || ''))) {
    throw new Error(`无效的 Formula 版本: ${version}`);
  }
  if (!/^[a-f0-9]{64}$/i.test(String(sha256 || ''))) {
    throw new Error(`无效的 SHA-256 摘要: ${sha256}`);
  }
  const cleanHash = String(sha256).toLowerCase();
  return `class AntigravityIsdouTheme < Formula
  desc "Minimalist UI overhaul, Chinese localization & workflow suite for Google Antigravity"
  homepage "${homepage}"
  url "https://github.com/${repo}/releases/download/v${version}/antigravity-isdou-theme-v${version}.zip"
  sha256 "${cleanHash}"
  license "MIT"

  depends_on "node@22"

  def install
    libexec.install Dir["*"]
    (bin/"antigravity-isdou-theme").write <<~EOS
      #!/bin/bash
      exec "#{Formula["node@22"].opt_bin}/node" --disable-warning=ExperimentalWarning "#{libexec}/install.mjs" "$@"
    EOS
    chmod 0755, bin/"antigravity-isdou-theme"
  end

  def caveats
    <<~EOS
      Activate and subscribe to automatic updates with:
        antigravity-isdou-theme install --auto-update

      For English UI only:
        antigravity-isdou-theme install --without i18n --auto-update

      Revert cleanly anytime:
        antigravity-isdou-theme uninstall
    EOS
  end

  test do
    assert_match "antigravity-isdou-theme CLI Usage", shell_output("#{bin}/antigravity-isdou-theme --help")
  end
end
`;
}

/** 同步更新 package.json、README.md 与 README.en.md 中的版本号标识 */
export function applyVersionUpdates(rootDir, nextVersion) {
  const pkgPath = path.join(rootDir, 'package.json');
  const pkgRaw = fs.readFileSync(pkgPath, 'utf8');
  const pkg = JSON.parse(pkgRaw);
  pkg.version = nextVersion;
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');

  const changed = ['package.json'];
  for (const name of ['README.md', 'README.en.md', 'README.zh-CN.md']) {
    const docPath = path.join(rootDir, name);
    if (!fs.existsSync(docPath)) continue;
    const orig = fs.readFileSync(docPath, 'utf8');
    const updated = orig.replace(/((?:最新正式版|Latest Release)\s+v)\d+\.\d+\.\d+/g, `$1${nextVersion}`);
    if (updated !== orig) {
      fs.writeFileSync(docPath, updated, 'utf8');
      changed.push(name);
    }
  }
  return changed;
}

export function parseReleaseArgs(argv = []) {
  const opts = {
    spec: null,
    dryRun: false,
    allowDirty: false,
    skipNpm: false,
    skipBrew: false,
    skipLocalInstall: false,
    otp: null,
    help: false
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--allow-dirty') opts.allowDirty = true;
    else if (a === '--skip-npm') opts.skipNpm = true;
    else if (a === '--skip-brew') opts.skipBrew = true;
    else if (a === '--skip-local-install') opts.skipLocalInstall = true;
    else if (a.startsWith('--otp=')) opts.otp = a.slice(6).trim();
    else if (a === '--otp' && i + 1 < argv.length) opts.otp = String(argv[++i] || '').trim();
    else if (!a.startsWith('-') && !opts.spec) opts.spec = a;
    else throw new Error(`未知参数: ${a}`);
  }
  return opts;
}

function printUsage() {
  console.log(`antigravity-isdou-theme 发布同步脚本

用法:
  npm run release -- <patch|minor|major|X.Y.Z> [选项]

选项:
  --dry-run             预演版本计算并执行本地检查，不改动文件、不推送、不发包
  --allow-dirty         允许工作区已有未提交改动时继续（不推荐）
  --otp=<6位验证码>     向 npm publish 传递一次性双因素验证码
  --skip-npm            跳过发布到 npm
  --skip-brew           跳过同步更新 ${TAP_REPO}
  --skip-local-install  跳过最后同步更新本机安装目录
  -h, --help            显示帮助`);
}

function run(cmd, args, { cwd = DEFAULT_ROOT, capture = false, allowFail = false } = {}) {
  const res = spawnSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit'
  });
  if (res.status !== 0 && !allowFail) {
    const extra = capture ? `\n${res.stderr || res.stdout || ''}` : '';
    throw new Error(`命令执行失败 (${cmd} ${args.join(' ')})${extra}`);
  }
  return res;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForTagWorkflowAndAssets(tagName) {
  let runId = null;
  for (let i = 0; i < 15; i++) {
    const list = run(
      'gh',
      ['run', 'list', '--repo', MAIN_REPO, '--branch', tagName, '--limit', '1', '--json', 'databaseId'],
      { capture: true, allowFail: true }
    );
    if (list.status === 0) {
      try {
        const parsed = JSON.parse(list.stdout || '[]');
        if (parsed[0]?.databaseId) {
          runId = String(parsed[0].databaseId);
          break;
        }
      } catch {}
    }
    await sleep(2000);
  }
  if (!runId) {
    throw new Error(`未在 GitHub Actions 中找到标签 ${tagName} 的发布工作流。`);
  }
  console.log(`[release] 正在等待 GitHub Actions 发布流水线 (Run ${runId})...`);
  run('gh', ['run', 'watch', runId, '--repo', MAIN_REPO, '--exit-status']);

  const relRes = run('gh', ['release', 'view', tagName, '--repo', MAIN_REPO, '--json', 'url,assets'], {
    capture: true
  });
  const rel = JSON.parse(relRes.stdout);
  const zipAsset = (rel.assets || []).find((a) => a.name === `antigravity-isdou-theme-${tagName}.zip`);
  if (!zipAsset || !/^sha256:([a-f0-9]{64})$/i.test(zipAsset.digest || '')) {
    throw new Error(`Release ${tagName} 中缺少有效 ZIP 资产或 SHA-256 摘要。`);
  }
  return {
    releaseUrl: rel.url,
    zipSha256: zipAsset.digest.replace(/^sha256:/i, '').toLowerCase()
  };
}

function syncHomebrewTap(version, sha256) {
  const tmpTap = fs.mkdtempSync(path.join(os.tmpdir(), 'isdou-tap-sync-'));
  try {
    run('gh', ['repo', 'clone', TAP_REPO, tmpTap], { cwd: os.tmpdir() });
    const formulaDir = path.join(tmpTap, 'Formula');
    const formulaPath = path.join(formulaDir, 'antigravity-isdou-theme.rb');
    fs.mkdirSync(formulaDir, { recursive: true });
    const content = renderHomebrewFormula({ version, sha256 });
    const prev = fs.existsSync(formulaPath) ? fs.readFileSync(formulaPath, 'utf8') : '';
    if (prev === content) {
      console.log(`[release] ${TAP_REPO} 已是 v${version}，无需重复提交。`);
      return { ok: true, changed: false };
    }
    fs.writeFileSync(formulaPath, content, 'utf8');
    run('git', ['add', 'Formula/antigravity-isdou-theme.rb'], { cwd: tmpTap });
    run('git', ['commit', '-m', `chore(formula): bump antigravity-isdou-theme to v${version}`], { cwd: tmpTap });
    run('git', ['push', 'origin', 'main'], { cwd: tmpTap });
    console.log(`[release] 已同步 ${TAP_REPO} 至 v${version}。`);
    return { ok: true, changed: true };
  } finally {
    fs.rmSync(tmpTap, { recursive: true, force: true });
  }
}

async function main() {
  const opts = parseReleaseArgs(process.argv.slice(2));
  if (opts.help || !opts.spec) {
    printUsage();
    process.exit(opts.help ? 0 : 1);
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(DEFAULT_ROOT, 'package.json'), 'utf8'));
  const nextVersion = resolveNextVersion(pkg.version, opts.spec);
  const tagName = `v${nextVersion}`;

  console.log(`[release] 版本计划: ${pkg.version} -> ${nextVersion} (${tagName})`);

  const dirtyRes = run('git', ['status', '--porcelain'], { capture: true });
  const isDirty = Boolean(dirtyRes.stdout.trim());
  if (isDirty && !opts.allowDirty && !opts.dryRun) {
    throw new Error('工作区存在未提交改动，请先提交/暂存后再发版（或显式传 --allow-dirty）。');
  }

  if (opts.dryRun) {
    console.log('[release] --dry-run 模式：验证检查与测试（不改文件、不推送、不发包）...');
    run('npm', ['run', 'check']);
    run(process.execPath, ['--test', 'tests/*.test.mjs']);
    console.log('\n[release] 预演步骤汇总:');
    console.log(`  1. 更新版本至 ${nextVersion} (package.json, README.md, README.en.md, core/manifest.json)`);
    console.log(`  2. 提交并推送 main + 标签 ${tagName}，等待 GitHub Actions Release`);
    console.log(
      opts.skipBrew
        ? '  3. [跳过] 同步 isdou/homebrew-tap'
        : `  3. 从 Release 读取 ZIP SHA-256 并推送 ${TAP_REPO} (Formula/antigravity-isdou-theme.rb)`
    );
    console.log(opts.skipNpm ? '  4. [跳过] npm publish --access public' : '  4. 发布至 npm: npm publish --access public');
    console.log(opts.skipLocalInstall ? '  5. [跳过] 同步本机安装' : '  5. 同步本机安装: node install.mjs install');
    return;
  }

  // 检查必备登录工具状态
  run('gh', ['auth', 'status'], { capture: true });

  const branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { capture: true }).stdout.trim() || 'main';
  if (branch !== 'main') {
    throw new Error(`请在 main 分支执行发版脚本（当前分支: ${branch}）。`);
  }

  const rollbackTargetFiles = ['package.json', 'README.md', 'README.en.md', 'core/manifest.json'];
  let committed = false;
  try {
    const subject = run('git', ['log', '-1', '--format=%s'], { capture: true }).stdout.trim();
    const titles = extractReleaseNoteTitles(subject);
    upsertReleaseNote(DEFAULT_ROOT, {
      version: nextVersion,
      date: new Date().toISOString().slice(0, 10),
      titles
    });
    applyVersionUpdates(DEFAULT_ROOT, nextVersion);
    run(process.execPath, ['docs/build-site.mjs']);
    run('npm', ['run', 'site:check']);
    run(process.execPath, ['install.mjs', 'build-manifest']);
    run('npm', ['run', 'check']);
    run(process.execPath, ['--test', 'tests/*.test.mjs']);
    run(process.execPath, ['install.mjs', 'pack']);

    // Include only the versioned documentation produced for this release.
    run('git', ['add', 'docs/releases-data.mjs', `docs/changelog/v${nextVersion}`, `docs/zh-cn/changelog/v${nextVersion}`, 'docs/sitemap.xml']);
    const filesToStage = rollbackTargetFiles.filter((f) => fs.existsSync(path.join(DEFAULT_ROOT, f)));
    run('git', ['add', ...filesToStage]);
    run('git', ['commit', '-m', `chore(release): release ${tagName}`]);
    committed = true;
    run('git', ['tag', '-a', tagName, '-m', tagName]);
    run('git', ['push', 'origin', branch, tagName]);
  } catch (err) {
    if (!committed) {
      run('git', ['checkout', '--', ...rollbackTargetFiles], { allowFail: true });
    }
    throw err;
  }

  const { releaseUrl, zipSha256 } = await waitForTagWorkflowAndAssets(tagName);
  console.log(`[release] GitHub Release 已就绪: ${releaseUrl} (sha256=${zipSha256})`);

  const failures = [];

  if (!opts.skipBrew) {
    try {
      syncHomebrewTap(nextVersion, zipSha256);
    } catch (err) {
      failures.push(`Homebrew Tap 同步失败: ${err.message}`);
    }
  }

  if (!opts.skipNpm) {
    const npmArgs = ['publish', '--access', 'public'];
    if (opts.otp) npmArgs.push(`--otp=${opts.otp}`);
    const npmRes = run('npm', npmArgs, { allowFail: true });
    if (npmRes.status !== 0) {
      failures.push(
        'npm 发布未完成（若开启了 2FA，请执行: npm publish --access public --otp=<6位验证码>）'
      );
    } else {
      console.log(`[release] npm 包已发布: https://www.npmjs.com/package/antigravity-isdou-theme`);
    }
  }

  if (!opts.skipLocalInstall) {
    run(process.execPath, ['install.mjs', 'install']);
  }

  console.log(`\n[release] ${tagName} 全流程收尾完成:`);
  console.log(`  - GitHub Release: ${releaseUrl}`);
  if (!opts.skipBrew) console.log(`  - Homebrew Tap:   https://github.com/${TAP_REPO}`);
  if (!opts.skipNpm) console.log(`  - npm Registry:   https://www.npmjs.com/package/antigravity-isdou-theme`);
  console.log(`  - Pages Showcase: ${HOMEPAGE_URL}`);
  console.log(`  - Release Notes:  ${HOMEPAGE_URL}changelog/v${nextVersion}/`);

  if (failures.length > 0) {
    console.error('\n[release] 部分渠道需要手动补全:');
    for (const msg of failures) console.error(`  - ${msg}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  main().catch((err) => {
    console.error(`[release] 错误: ${err?.message || err}`);
    process.exit(1);
  });
}
