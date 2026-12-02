#!/usr/bin/env bash
set -euo pipefail

# isdou 主题 macOS / Linux 一键安装引导脚本
# 用法示例：
#   curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash
#   curl -fsSL https://isdou.github.io/antigravity-isdou-theme/install.sh | bash -s -- --dark

REPO="${ISDOU_THEME_REPO:-isdou/antigravity-isdou-theme}"
REQ_TAG="${ISDOU_THEME_VERSION:-latest}"

log() {
  printf '[isdou-theme] %s\n' "$*"
}

fail() {
  printf '[isdou-theme] 错误：%s\n' "$*" >&2
  exit 1
}

is_node_ok() {
  local bin="$1"
  [ -x "$bin" ] || return 1
  local ver
  ver="$("$bin" -v 2>/dev/null || true)"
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
    if is_node_ok "$p"; then
      printf '%s\n' "$p"
      return 0
    fi
  done
  return 1
}

command -v curl >/dev/null 2>&1 || fail "未检测到 curl，请先安装 curl。"

NODE_BIN="$(find_node22 || true)"
if [ -z "$NODE_BIN" ]; then
  if command -v brew >/dev/null 2>&1; then
    log "未检测到 Node.js >= 22.13.0，正在通过 Homebrew 安装 node@22..."
    brew install node@22 >/dev/null 2>&1 || brew install node@22
    NODE_BIN="$(find_node22 || true)"
  fi
fi

if [ -z "$NODE_BIN" ]; then
  fail "需要 Node.js >= 22.13.0。macOS 请先运行 'brew install node@22'，或前往 https://nodejs.org 安装 Node 22+ 后重试。"
fi

log "使用 Node.js: $("$NODE_BIN" -v) ($NODE_BIN)"

if [ "$REQ_TAG" = "latest" ]; then
  API_URL="https://api.github.com/repos/${REPO}/releases/latest"
else
  API_URL="https://api.github.com/repos/${REPO}/releases/tags/${REQ_TAG}"
fi

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/isdou-theme.XXXXXX")"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

RELEASE_JSON="$TMP_DIR/release.json"
curl -fsSL -H "User-Agent: antigravity-isdou-theme-installer" "$API_URL" -o "$RELEASE_JSON" \
  || fail "获取 GitHub Release 元数据失败，请检查网络连接（如处受限网络环境，请检查代理后重试）。"

META_LINE="$("$NODE_BIN" -e '
  const fs = require("node:fs");
  const rel = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  const zip = (rel.assets || []).find(a => /^antigravity-isdou-theme-v.*\.zip$/i.test(a.name || ""));
  if (!zip || !zip.browser_download_url) {
    console.error("Release 中未找到安装包 ZIP");
    process.exit(2);
  }
  console.log([rel.tag_name || "", zip.name, zip.browser_download_url, zip.digest || ""].join("\t"));
' "$RELEASE_JSON")" || fail "解析发行版信息失败。"

IFS=$'\t' read -r TAG_NAME ZIP_NAME ZIP_URL ZIP_DIGEST <<< "$META_LINE"
ZIP_PATH="$TMP_DIR/$ZIP_NAME"
UNPACK_DIR="$TMP_DIR/pkg"
mkdir -p "$UNPACK_DIR"

log "正在下载 ${TAG_NAME} (${ZIP_NAME})..."
curl -fsSL -L -H "User-Agent: antigravity-isdou-theme-installer" "$ZIP_URL" -o "$ZIP_PATH" \
  || fail "下载安装包失败：${ZIP_URL}"

if [ -n "$ZIP_DIGEST" ]; then
  "$NODE_BIN" -e '
    const fs = require("node:fs");
    const crypto = require("node:crypto");
    const expected = process.argv[2].replace(/^sha256:/i, "").toLowerCase();
    if (!expected) process.exit(0);
    const actual = crypto.createHash("sha256").update(fs.readFileSync(process.argv[1])).digest("hex").toLowerCase();
    if (actual !== expected) {
      console.error(`SHA-256 校验失败: expected=${expected} actual=${actual}`);
      process.exit(3);
    }
  ' "$ZIP_PATH" "$ZIP_DIGEST" || fail "安装包 SHA-256 校验未通过。"
  log "SHA-256 校验通过。"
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
for arg in ${1+"$@"}; do
  if [ "$arg" = "--auto-update" ] || [ "$arg" = "--no-auto-update" ]; then
    AUTO_FLAG=""
    break
  fi
done

log "正在安装并热注入主题..."
if [ "$#" -gt 0 ]; then
  if [ -n "$AUTO_FLAG" ]; then
    "$NODE_BIN" --disable-warning=ExperimentalWarning "$INSTALL_DIR/install.mjs" install "$AUTO_FLAG" "$@"
  else
    "$NODE_BIN" --disable-warning=ExperimentalWarning "$INSTALL_DIR/install.mjs" install "$@"
  fi
else
  "$NODE_BIN" --disable-warning=ExperimentalWarning "$INSTALL_DIR/install.mjs" install "$AUTO_FLAG"
fi
