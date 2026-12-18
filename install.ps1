# isdou 主题 Windows PowerShell 一键安装引导脚本
# 用法示例：
#   irm https://isdou.github.io/antigravity-isdou-theme/install.ps1 | iex
#   $env:ISDOU_THEME_ARGS="--dark"; irm https://isdou.github.io/antigravity-isdou-theme/install.ps1 | iex
#   $env:ISDOU_THEME_ARGS="--ref awesome"; irm https://isdou.github.io/antigravity-isdou-theme/install.ps1 | iex

param(
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$CliArgs = @()
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
} catch {}

$Repo = if ($env:ISDOU_THEME_REPO) { $env:ISDOU_THEME_REPO } else { 'isdou/antigravity-isdou-theme' }
$ReqTag = if ($env:ISDOU_THEME_VERSION) { $env:ISDOU_THEME_VERSION } else { 'latest' }

function Write-IsdouLog([string]$Msg) {
  Write-Host "[isdou-theme] $Msg"
}

function Test-Node22([string]$ExePath) {
  if (-not $ExePath -or -not (Test-Path $ExePath)) { return $false }
  try {
    $raw = (& $ExePath -v 2>$null).Trim()
    if ($raw -match '^v?(\d+)\.(\d+)\.(\d+)') {
      $maj = [int]$Matches[1]
      $min = [int]$Matches[2]
      return ($maj -gt 22) -or ($maj -eq 22 -and $min -ge 13)
    }
  } catch {}
  return $false
}

function Find-Node22 {
  $candidates = @()
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source) { $candidates += $cmd.Source }
  if ($env:ProgramFiles) { $candidates += (Join-Path $env:ProgramFiles 'nodejs\node.exe') }
  if ($env:LOCALAPPDATA) { $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe') }
  if ($env:USERPROFILE) { $candidates += (Join-Path $env:USERPROFILE '.volta\bin\node.exe') }
  if ($env:NVM_HOME -and (Test-Path $env:NVM_HOME)) {
    Get-ChildItem -Path $env:NVM_HOME -Directory -ErrorAction SilentlyContinue | ForEach-Object {
      $candidates += (Join-Path $_.FullName 'node.exe')
    }
  }
  foreach ($c in $candidates) {
    if (Test-Node22 $c) { return $c }
  }
  return $null
}

$NodeBin = Find-Node22
if (-not $NodeBin) {
  $winget = Get-Command winget -ErrorAction SilentlyContinue
  if ($winget) {
    Write-IsdouLog '未检测到 Node.js >= 22.13.0，正在尝试通过 winget 安装 Node.js LTS...'
    try {
      & winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
      $NodeBin = Find-Node22
    } catch {}
  }
}

if (-not $NodeBin) {
  throw '需要 Node.js >= 22.13.0。请先运行 "winget install -e --id OpenJS.NodeJS.LTS" 或从 https://nodejs.org 下载安装后重试。'
}

Write-IsdouLog "使用 Node.js: $((& $NodeBin -v).Trim()) ($NodeBin)"

$ApiUrl = if ($ReqTag -eq 'latest') {
  "https://api.github.com/repos/$Repo/releases/latest"
} else {
  "https://api.github.com/repos/$Repo/releases/tags/$ReqTag"
}

$Headers = @{ 'User-Agent' = 'antigravity-isdou-theme-installer' }
$Release = Invoke-RestMethod -Uri $ApiUrl -Headers $Headers
$ZipAsset = $Release.assets | Where-Object { $_.name -match '^antigravity-isdou-theme-v.*\.zip$' } | Select-Object -First 1
if (-not $ZipAsset -or -not $ZipAsset.browser_download_url) {
  throw '未在最新 Release 中找到主题 ZIP 安装包。'
}

$TmpDir = Join-Path ([IO.Path]::GetTempPath()) ("isdou-theme-" + [Guid]::NewGuid().ToString('N').Substring(0, 8))
$UnpackDir = Join-Path $TmpDir 'pkg'
$ZipPath = Join-Path $TmpDir $ZipAsset.name
New-Item -ItemType Directory -Path $UnpackDir -Force | Out-Null

try {
  Write-IsdouLog "正在下载 $($Release.tag_name) ($($ZipAsset.name))..."
  Invoke-WebRequest -Uri $ZipAsset.browser_download_url -Headers $Headers -OutFile $ZipPath

  if ($ZipAsset.digest -and ($ZipAsset.digest -match '^sha256:([a-fA-F0-9]{64})$')) {
    $expected = $Matches[1].ToLowerInvariant()
    $actual = (Get-FileHash -Path $ZipPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actual -ne $expected) {
      throw "安装包 SHA-256 校验失败: expected=$expected actual=$actual"
    }
    Write-IsdouLog 'SHA-256 校验通过。'
  }

  Expand-Archive -Path $ZipPath -DestinationPath $UnpackDir -Force
  $InstallScript = Join-Path $UnpackDir 'install.mjs'
  if (-not (Test-Path $InstallScript)) {
    $found = Get-ChildItem -Path $UnpackDir -Filter 'install.mjs' -Recurse -Depth 2 | Select-Object -First 1
    if (-not $found) { throw '安装包内缺少 install.mjs。' }
    $UnpackDir = $found.DirectoryName
    $InstallScript = $found.FullName
  }

  $FinalArgs = @()
  if ($CliArgs -and $CliArgs.Count -gt 0) { $FinalArgs += $CliArgs }
  if ($env:ISDOU_THEME_ARGS) {
    $FinalArgs += ($env:ISDOU_THEME_ARGS -split '\s+' | Where-Object { $_ })
  }
  if (-not (($FinalArgs -contains '--auto-update') -or ($FinalArgs -contains '--no-auto-update'))) {
    $FinalArgs += '--auto-update'
  }

  Write-IsdouLog '正在安装并热注入主题...'
  Push-Location $UnpackDir
  try {
    & $NodeBin --disable-warning=ExperimentalWarning $InstallScript install @FinalArgs
    if ($LASTEXITCODE -ne 0) {
      exit $LASTEXITCODE
    }
  } finally {
    Pop-Location
  }
} finally {
  Remove-Item -Path $TmpDir -Recurse -Force -ErrorAction SilentlyContinue
}
