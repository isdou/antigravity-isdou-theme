#!/usr/bin/env bash
set -euo pipefail

# isdou 主题 macOS / Linux / WSL 一键安装引导脚本
# 用法示例：
#   curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash
#   curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash -s -- --dark
#   curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash -s -- --no-colab-studio
#   curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash -s -- --ref awesome

REPO="${ISDOU_THEME_REPO:-isdou/antigravity-isdou-theme}"
REQ_TAG="${ISDOU_THEME_VERSION:-latest}"

log() {
  printf '[isdou-theme] %s\n' "$*"
}

fail() {
  printf '[isdou-theme] 错误：%s\n' "$*" >&2
  exit 1
}

is_wsl_windows_target() {
  [ "${ISDOU_WSL_HOST_BRIDGE:-1}" != "0" ] || return 1
  if [ -z "${WSL_DISTRO_NAME:-}" ] && [ -z "${WSL_INTEROP:-}" ]; then
    grep -qiE 'microsoft|wsl' /proc/version 2>/dev/null || return 1
  fi
  [ ! -x /usr/bin/antigravity ] &&
    [ ! -x /usr/bin/antigravity-insiders ] &&
    [ ! -f /usr/share/antigravity/resources/app/package.json ] &&
    [ ! -f /opt/Antigravity/resources/app/package.json ]
}

find_wsl_powershell() {
  local p
  for p in \
    "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe" \
    "/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe"; do
    if [ -x "$p" ]; then
      printf '%s\n' "$p"
      return 0
    fi
  done
  if command -v powershell.exe >/dev/null 2>&1; then
    command -v powershell.exe
    return 0
  fi
  return 1
}

win_to_wsl_path() {
  local raw="${1%$'\r'}"
  [ -n "$raw" ] || return 1
  if command -v wslpath >/dev/null 2>&1; then
    wslpath -u "$raw" 2>/dev/null && return 0
  fi
  if [[ "$raw" =~ ^([A-Za-z]):[\\/](.*)$ ]]; then
    local drv="${BASH_REMATCH[1],,}"
    local rest="${BASH_REMATCH[2]//\\//}"
    printf '/mnt/%s/%s\n' "$drv" "$rest"
    return 0
  fi
  return 1
}

wsl_to_win_path() {
  local raw="$1"
  [ -n "$raw" ] || return 1
  if command -v wslpath >/dev/null 2>&1; then
    wslpath -w "$raw" 2>/dev/null | tr -d '\r' && return 0
  fi
  if [[ "$raw" =~ ^/mnt/([a-zA-Z])/(.*)$ ]]; then
    local drv="${BASH_REMATCH[1]^^}"
    local rest="${BASH_REMATCH[2]//\//\\}"
    printf '%s:\\%s\n' "$drv" "$rest"
    return 0
  fi
  return 1
}

is_node_ok() {
  local bin="$1"
  [ -x "$bin" ] || return 1
  local ver
  ver="$("$bin" -v 2>/dev/null | tr -d '\r' || true)"
  ver="${ver#v}"
  local major="${ver%%.*}"
  local rest="${ver#*.}"
  local minor="${rest%%.*}"
  [ -n "$major" ] && [ -n "$minor" ] || return 1
  if [ "$major" -gt 22 ] 2>/dev/null; then
    return 0
  fi
  if [ "$major" -eq 22 ] 2>/dev/null && [ "$minor" -ge 13 ] 2>/dev/null; then
    return 0
  fi
  return 1
}

find_node22() {
  local candidates=()
  if command -v node >/dev/null 2>&1; then
    candidates+=("$(command -v node)")
  fi
  candidates+=(
    "/opt/homebrew/opt/node@22/bin/node"
    "/opt/homebrew/bin/node"
    "/usr/local/opt/node@22/bin/node"
    "/usr/local/bin/node"
  )
  local p
  for p in \
    "$HOME"/.nvm/versions/node/v22*/bin/node \
    "$HOME"/.nvm/versions/node/v23*/bin/node \
    "$HOME"/.nvm/versions/node/v24*/bin/node \
    "$HOME"/.volta/tools/image/node/*/bin/node \
    "$HOME"/.local/share/fnm/node-versions/v22*/installation/bin/node \
    "$HOME"/.fnm/node-versions/v22*/installation/bin/node; do
    [ -e "$p" ] && candidates+=("$p")
  done

  for p in "${candidates[@]}"; do
    case "$p" in
      *.exe|/mnt/[a-zA-Z]/*) continue ;;
    esac
    if is_node_ok "$p"; then
      printf '%s\n' "$p"
      return 0
    fi
  done
  return 1
}

probe_wsl_windows_env() {
  local ps_bin="$1"
  "$ps_bin" -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command '
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    $ErrorActionPreference = "SilentlyContinue"
    function Test-Node22([string]$p) {
      if (-not $p -or -not (Test-Path -LiteralPath $p)) { return $false }
      $v = (& $p -v 2>$null)
      if ($v -match "^v?(\d+)\.(\d+)\.") {
        $maj = [int]$Matches[1]; $min = [int]$Matches[2]
        return ($maj -gt 22) -or ($maj -eq 22 -and $min -ge 13)
      }
      return $false
    }
    $cands = @()
    $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source) { $cands += $cmd.Source }
    if ($env:ProgramFiles) { $cands += (Join-Path $env:ProgramFiles "nodejs\node.exe") }
    if ($env:LOCALAPPDATA) { $cands += (Join-Path $env:LOCALAPPDATA "Programs\nodejs\node.exe") }
    if ($env:USERPROFILE) {
      $cands += (Join-Path $env:USERPROFILE ".volta\bin\node.exe")
      $cands += (Join-Path $env:USERPROFILE "scoop\apps\nodejs-lts\current\node.exe")
      $cands += (Join-Path $env:USERPROFILE "scoop\apps\nodejs\current\node.exe")
    }
    foreach ($nvmDir in @($env:NVM_HOME, (Join-Path $env:APPDATA "nvm"))) {
      if ($nvmDir -and (Test-Path -LiteralPath $nvmDir)) {
        Get-ChildItem -LiteralPath $nvmDir -Directory | Sort-Object Name -Descending | ForEach-Object { $cands += (Join-Path $_.FullName "node.exe") }
      }
    }
    foreach ($fnmBase in @((Join-Path $env:APPDATA "fnm\node-versions"), (Join-Path $env:LOCALAPPDATA "fnm\node-versions"))) {
      if ($fnmBase -and (Test-Path -LiteralPath $fnmBase)) {
        Get-ChildItem -LiteralPath $fnmBase -Directory | Sort-Object Name -Descending | ForEach-Object { $cands += (Join-Path $_.FullName "installation\node.exe") }
      }
    }
    $nodeExe = ""
    foreach ($c in $cands) { if (Test-Node22 $c) { $nodeExe = $c; break } }
    $wg = Get-Command winget.exe -ErrorAction SilentlyContinue
    $wgExe = if ($wg -and $wg.Source) { $wg.Source } else { "" }
    Write-Output ("{0}`t{1}`t{2}`t{3}" -f $nodeExe, $env:USERPROFILE, [IO.Path]::GetTempPath(), $wgExe)
  ' 2>/dev/null | tr -d '\r'
}

command -v curl >/dev/null 2>&1 || fail "未检测到 curl，请先安装 curl。"

WSL_MODE=0
PS_BIN=""
WIN_NODE_WSL=""
WIN_USERPROFILE_WSL=""
WIN_TEMP_WSL=""

if is_wsl_windows_target; then
  PS_BIN="$(find_wsl_powershell || true)"
  if [ -n "$PS_BIN" ]; then
    WSL_MODE=1
  fi
fi

NODE_BIN="$(find_node22 || true)"
if [ "$WSL_MODE" = "1" ]; then
  WIN_PROBE="$(probe_wsl_windows_env "$PS_BIN" || true)"
  IFS=$'\t' read -r WIN_NODE_RAW WIN_PROFILE_RAW WIN_TEMP_RAW WIN_WINGET_RAW <<< "$WIN_PROBE"
  if [ -z "${WIN_NODE_RAW:-}" ] && [ -n "${WIN_WINGET_RAW:-}" ]; then
    WIN_WINGET_WSL="$(win_to_wsl_path "$WIN_WINGET_RAW" || true)"
    if [ -n "$WIN_WINGET_WSL" ] && [ -x "$WIN_WINGET_WSL" ]; then
      log "Windows 宿主侧未检测到 Node.js >= 22.13.0，正在通过 winget 安装 Node.js LTS..."
      "$WIN_WINGET_WSL" install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements || true
      WIN_PROBE="$(probe_wsl_windows_env "$PS_BIN" || true)"
      IFS=$'\t' read -r WIN_NODE_RAW WIN_PROFILE_RAW WIN_TEMP_RAW WIN_WINGET_RAW <<< "$WIN_PROBE"
    fi
  fi
  if [ -n "${WIN_NODE_RAW:-}" ]; then
    WIN_NODE_WSL="$(win_to_wsl_path "$WIN_NODE_RAW" || true)"
  fi
  if [ -n "${WIN_PROFILE_RAW:-}" ]; then
    WIN_USERPROFILE_WSL="$(win_to_wsl_path "$WIN_PROFILE_RAW" || true)"
  fi
  if [ -n "${WIN_TEMP_RAW:-}" ]; then
    WIN_TEMP_WSL="$(win_to_wsl_path "$WIN_TEMP_RAW" || true)"
  fi
fi

if [ -z "$NODE_BIN" ] && [ -z "$WIN_NODE_WSL" ]; then
  if command -v brew >/dev/null 2>&1; then
    log "未检测到 Node.js >= 22.13.0，正在通过 Homebrew 安装 node@22..."
    brew install node@22 >/dev/null 2>&1 || brew install node@22
    NODE_BIN="$(find_node22 || true)"
  fi
fi

JS_BIN="${NODE_BIN:-$WIN_NODE_WSL}"
if [ -z "$JS_BIN" ]; then
  if [ "$WSL_MODE" = "1" ]; then
    fail "WSL 模式下宿主 Antigravity 运行于 Windows 侧，需要 Windows 安装 Node.js >= 22.13.0。请运行 'winget.exe install -e --id OpenJS.NodeJS.LTS' 后重试。"
  fi
  fail "需要 Node.js >= 22.13.0。macOS 请先运行 'brew install node@22'，或前往 https://nodejs.org 安装 Node 22+ 后重试。"
fi

log "使用 Node.js: $("$JS_BIN" -v | tr -d '\r') ($JS_BIN)"

if [ "$REQ_TAG" = "latest" ]; then
  API_URL="https://api.github.com/repos/${REPO}/releases/latest"
else
  API_URL="https://api.github.com/repos/${REPO}/releases/tags/${REQ_TAG}"
fi

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/isdou-theme.XXXXXX")"
WIN_STAGE_DIR=""
cleanup() {
  rm -rf "$TMP_DIR"
  if [ -n "$WIN_STAGE_DIR" ] && [ -d "$WIN_STAGE_DIR" ]; then
    rm -rf "$WIN_STAGE_DIR"
  fi
}
trap cleanup EXIT

RELEASE_JSON="$TMP_DIR/release.json"
curl -fsSL -H "User-Agent: antigravity-isdou-theme-installer" "$API_URL" -o "$RELEASE_JSON" \
  || fail "获取 GitHub Release 元数据失败，请检查网络连接（如处受限网络环境，请检查代理后重试）。"

META_LINE="$("$JS_BIN" -e '
  const fs = require("node:fs");
  const rel = JSON.parse(fs.readFileSync(0, "utf8"));
  const zip = (rel.assets || []).find(a => /^antigravity-isdou-theme-v.*\.zip$/i.test(a.name || ""));
  if (!zip || !zip.browser_download_url) {
    console.error("Release 中未找到安装包 ZIP");
    process.exit(2);
  }
  console.log([rel.tag_name || "", zip.name, zip.browser_download_url, zip.digest || ""].join("\t"));
' < "$RELEASE_JSON" | tr -d '\r')" || fail "解析发行版信息失败。"

IFS=$'\t' read -r TAG_NAME ZIP_NAME ZIP_URL ZIP_DIGEST <<< "$META_LINE"
ZIP_PATH="$TMP_DIR/$ZIP_NAME"
UNPACK_DIR="$TMP_DIR/pkg"
mkdir -p "$UNPACK_DIR"

log "正在下载 ${TAG_NAME} (${ZIP_NAME})..."
curl -fsSL -L -H "User-Agent: antigravity-isdou-theme-installer" "$ZIP_URL" -o "$ZIP_PATH" \
  || fail "下载安装包失败：${ZIP_URL}"

if [ -n "$ZIP_DIGEST" ]; then
  EXPECTED_HEX="${ZIP_DIGEST#sha256:}"
  EXPECTED_HEX="$(printf '%s' "$EXPECTED_HEX" | tr 'A-F' 'a-f')"
  if [ -n "$EXPECTED_HEX" ]; then
    if command -v sha256sum >/dev/null 2>&1; then
      ACTUAL_HEX="$(sha256sum "$ZIP_PATH" | awk '{print tolower($1)}')"
    else
      ACTUAL_HEX="$("$JS_BIN" -e '
        const fs = require("node:fs");
        const crypto = require("node:crypto");
        console.log(crypto.createHash("sha256").update(fs.readFileSync(0)).digest("hex").toLowerCase());
      ' < "$ZIP_PATH" | tr -d '\r')"
    fi
    if [ "$ACTUAL_HEX" != "$EXPECTED_HEX" ]; then
      fail "安装包 SHA-256 校验未通过: expected=${EXPECTED_HEX} actual=${ACTUAL_HEX}"
    fi
    log "SHA-256 校验通过。"
  fi
fi

if command -v unzip >/dev/null 2>&1; then
  unzip -q "$ZIP_PATH" -d "$UNPACK_DIR"
elif command -v ditto >/dev/null 2>&1; then
  ditto -x -k "$ZIP_PATH" "$UNPACK_DIR"
elif command -v python3 >/dev/null 2>&1; then
  python3 -m zipfile -e "$ZIP_PATH" "$UNPACK_DIR"
else
  fail "未找到解压工具（unzip / ditto / python3）。"
fi

INSTALL_DIR="$UNPACK_DIR"
if [ ! -f "$INSTALL_DIR/install.mjs" ]; then
  SUB_FOUND="$(find "$UNPACK_DIR" -maxdepth 2 -name install.mjs -print -quit || true)"
  [ -n "$SUB_FOUND" ] || fail "安装包内缺少 install.mjs。"
  INSTALL_DIR="$(dirname "$SUB_FOUND")"
fi

AUTO_FLAG="--auto-update"
SYNC_USER=0
for arg in ${1+"$@"}; do
  if [ "$arg" = "--auto-update" ] || [ "$arg" = "--no-auto-update" ]; then
    AUTO_FLAG=""
  fi
  if [ "$arg" = "--sync-user" ]; then
    SYNC_USER=1
  fi
done

INSTALL_ARGS=("install")
if [ -n "$AUTO_FLAG" ]; then
  INSTALL_ARGS+=("$AUTO_FLAG")
fi
if [ "$#" -gt 0 ]; then
  INSTALL_ARGS+=("$@")
fi

log "正在安装并热注入主题..."
if [ -n "$NODE_BIN" ]; then
  "$NODE_BIN" --disable-warning=ExperimentalWarning "$INSTALL_DIR/install.mjs" "${INSTALL_ARGS[@]}"
elif [ "$WSL_MODE" = "1" ] && [ -n "$WIN_NODE_WSL" ]; then
  if [ -f "$HOME/.config/systemd/user/antigravity-isdou-theme.service" ]; then
    systemctl --user disable --now antigravity-isdou-theme.service >/dev/null 2>&1 || true
    rm -f "$HOME/.config/systemd/user/antigravity-isdou-theme.service"
    systemctl --user daemon-reload >/dev/null 2>&1 || true
  fi
  STAGE_PARENT="${WIN_TEMP_WSL:-$WIN_USERPROFILE_WSL}"
  [ -n "$STAGE_PARENT" ] && [ -d "$STAGE_PARENT" ] || fail "无法访问 Windows 宿主临时目录。"
  WIN_STAGE_DIR="$(mktemp -d "${STAGE_PARENT%/}/isdou-wsl-stage.XXXXXX")"
  cp -R "$INSTALL_DIR"/. "$WIN_STAGE_DIR"/
  WIN_STAGE_MJS="$(wsl_to_win_path "$WIN_STAGE_DIR/install.mjs" || true)"
  [ -n "$WIN_STAGE_MJS" ] || fail "无法转换安装脚本的 Windows 路径。"
  ISDOU_WSL_HOST_BRIDGE=0 "$WIN_NODE_WSL" --disable-warning=ExperimentalWarning "$WIN_STAGE_MJS" "${INSTALL_ARGS[@]}"

  if [ -n "$WIN_USERPROFILE_WSL" ] && [ -d "$WIN_USERPROFILE_WSL/.gemini/antigravity/isdou-theme" ]; then
    WIN_TARGET_WSL="$WIN_USERPROFILE_WSL/.gemini/antigravity/isdou-theme"
    WSL_MIRROR="$HOME/.gemini/antigravity/isdou-theme"
    mkdir -p "$WSL_MIRROR"
    for f in package.json install.mjs SKILL.md README.md README.en.md LICENSE; do
      [ -f "$WIN_TARGET_WSL/$f" ] && cp -f "$WIN_TARGET_WSL/$f" "$WSL_MIRROR/$f"
    done
    if [ -d "$WIN_TARGET_WSL/core" ]; then
      rm -rf "$WSL_MIRROR/core"
      cp -R "$WIN_TARGET_WSL/core" "$WSL_MIRROR/core"
    fi
    if [ -d "$WIN_TARGET_WSL/user" ]; then
      if [ -d "$WSL_MIRROR/user" ] && [ ! -L "$WSL_MIRROR/user" ] && [ "$SYNC_USER" = "0" ]; then
        for uf in "$WSL_MIRROR/user"/*; do
          [ -f "$uf" ] || continue
          bn="$(basename "$uf")"
          [ -e "$WIN_TARGET_WSL/user/$bn" ] || cp "$uf" "$WIN_TARGET_WSL/user/$bn"
        done
      fi
      rm -rf "$WSL_MIRROR/user"
      ln -s "$WIN_TARGET_WSL/user" "$WSL_MIRROR/user" 2>/dev/null || cp -R "$WIN_TARGET_WSL/user" "$WSL_MIRROR/user"
    fi
  fi
fi
