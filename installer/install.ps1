param(
  [string]$DshHome = '',
  [switch]$NoPause
)

$ErrorActionPreference = 'Stop'

function Wait-Exit {
  if (-not $NoPause) {
    Read-Host '按回车退出'
  }
}

if ([string]::IsNullOrWhiteSpace($DshHome)) {
  $DshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
}

$profileDir = Join-Path $DshHome 'profiles\desktop'
$pluginRoot = Join-Path $profileDir 'plugins'
$target = Join-Path $pluginRoot 'dsh-cookie-guard'
$patchFile = Join-Path $profileDir 'cordis.patch.yml'
$source = Join-Path $PSScriptRoot 'plugin'

Write-Host ''
Write-Host 'DSH 客户端优化插件安装程序' -ForegroundColor Cyan
Write-Host "目标配置: $profileDir"
Write-Host ''

if (-not (Test-Path -LiteralPath (Join-Path $profileDir 'package.json'))) {
  Write-Host '找不到 DSH 桌面配置。' -ForegroundColor Red
  Write-Host '请先启动一次 DeepSeek Harness，进入主界面后完全退出，再运行本脚本。'
  Wait-Exit
  exit 1
}

if (-not (Test-Path -LiteralPath (Join-Path $source 'index.js'))) {
  Write-Host "安装包不完整，缺少 $source\index.js" -ForegroundColor Red
  Wait-Exit
  exit 1
}

$running = Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue
if ($running) {
  Write-Host '检测到 DeepSeek Harness 正在运行。' -ForegroundColor Yellow
  Write-Host '请先完全退出应用（包括托盘图标），再重新运行本脚本，避免配置被覆盖。'
  Wait-Exit
  exit 1
}

New-Item -ItemType Directory -Force -Path $target | Out-Null
Copy-Item -Path (Join-Path $source '*') -Destination $target -Recurse -Force
Write-Host "已复制插件文件到: $target"

$block = @'
# 客户端优化：清理旧端口 dsh-auth Cookie，避免请求头过大导致启动失败。
- insert:
    - id: cookie-guard
      name: ./plugins/dsh-cookie-guard/index.js
'@

$patchText = ''
if (Test-Path -LiteralPath $patchFile) {
  $patchText = [IO.File]::ReadAllText($patchFile)
}

if ($patchText -match '(?m)^\s*-?\s*id:\s*cookie-guard\s*$') {
  Write-Host '配置里已有 cookie-guard 注册，跳过写入。'
} else {
  if ($patchText.Trim() -eq '[]' -or $patchText.Trim() -eq 'null') {
    $patchText = ''
  }
  if ($patchText.Length -gt 0) {
    $backup = "$patchFile.bak-cookieguard-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
    Copy-Item -LiteralPath $patchFile -Destination $backup
    Write-Host "已备份原配置: $backup"
    if (-not $patchText.EndsWith("`n")) { $patchText += "`r`n" }
    if (-not $patchText.EndsWith("`r`n`r`n")) { $patchText += "`r`n" }
  }
  $patchText += ($block -replace "`r?`n", "`r`n") + "`r`n"
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  [IO.File]::WriteAllText($patchFile, $patchText, $utf8)
  Write-Host '已写入插件注册。'
}

Write-Host ''
Write-Host '安装完成。' -ForegroundColor Green
Write-Host '请重新启动 DeepSeek Harness，然后打开 插件 → 客户端优化。'
Write-Host ''
Wait-Exit
