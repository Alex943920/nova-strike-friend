# NOVA STRIKE FRIEND EDITION — 干净 Windows 10/11 x64 一键构建（需 Rust + Node 22）
# 用法：在 Windows PowerShell 中执行：
#   powershell -ExecutionPolicy Bypass -File PROTECTED_RELEASE\scripts\build_windows.ps1
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$ProjRoot = Split-Path -Parent $Root
$ReleaseOut = Join-Path $ProjRoot 'RELEASE_OUTPUT'
$AppDir = Join-Path $Root 'installer\app'
$ToolsDir = Join-Path $ProjRoot '.build_tools'
New-Item -ItemType Directory -Force -Path $ReleaseOut, $AppDir, $ToolsDir | Out-Null

function Assert-Sha256([string]$Path, [string]$Expected) {
  $h = (Get-FileHash $Path -Algorithm SHA256).Hash.ToLower()
  if ($h -ne $Expected) { throw "SHA256 mismatch for $Path : expected $Expected got $h" }
  Write-Host "SHA256 OK: $Path -> $h"
}

Write-Host '=== 0/6 Check tools (Rust + Node) ==='
foreach ($cmd in @('node', 'npm', 'cargo', 'rustc')) {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { throw "Missing tool: $cmd (install Node 22 and Rust stable x86_64-pc-windows-msvc first)" }
}
Write-Host ('node ' + (node --version) + ' | ' + (rustc --version))

Write-Host '=== 1/6 Verify protected frontend ==='
Assert-Sha256 (Join-Path $Root 'dist\index.html') '6ac875ed6e758006b0150bfbd47c1c414a0e72f4afb7f9d52f971784b5387855'

Write-Host '=== 2/6 Install deps and rebuild protected frontend ==='
Set-Location $Root
npm ci --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { npm install --no-audit --no-fund }
npm run build:frontend
if ($LASTEXITCODE -ne 0) { throw 'frontend build failed' }
Assert-Sha256 (Join-Path $Root 'dist\index.html') '6ac875ed6e758006b0150bfbd47c1c414a0e72f4afb7f9d52f971784b5387855'

Write-Host '=== 3/6 Build Tauri Windows x64 self-contained EXE ==='
npm run tauri -- build --no-bundle --ci
if ($LASTEXITCODE -ne 0) { throw 'tauri build failed' }
$exe = Join-Path $Root 'src-tauri\target\release\nova-strike.exe'
if (-not (Test-Path $exe)) { throw 'nova-strike.exe not produced' }
if ((Get-Item $exe).Length -lt 1500000) { throw 'nova-strike.exe too small — likely missing embedded game resources' }
Copy-Item $exe (Join-Path $AppDir 'nova-strike.exe') -Force
Copy-Item (Join-Path $Root 'src-tauri\icons\icon.ico') (Join-Path $AppDir 'icon.ico') -Force

Write-Host '=== 4/6 Download & verify WebView2 x64 offline installer ==='
$wv = Join-Path $AppDir 'MicrosoftEdgeWebView2RuntimeInstallerX64.exe'
Invoke-WebRequest -Uri 'https://go.microsoft.com/fwlink/?linkid=2124701' -OutFile $wv
Assert-Sha256 $wv '3676000d661ef2532b384d985c4e508862f3f7c0426a9e7c66895c28d9f0c8ac'
$bp = Join-Path $AppDir 'MicrosoftEdgeWebView2Setup.exe'
Invoke-WebRequest -Uri 'https://go.microsoft.com/fwlink/?linkid=2124703' -OutFile $bp
Assert-Sha256 $bp '63e5bf691a7ef836950a28ab98dca63a0572bdadabe15a69588e61cf7f1812a1'

Write-Host '=== 5/6 Locate or install NSIS toolchain ==='
$mk = $null
$candidates = @('C:\Program Files (x86)\NSIS\makensis.exe', 'C:\Program Files\NSIS\makensis.exe')
foreach ($c in $candidates) { if (Test-Path $c) { $mk = $c; break } }
if (-not $mk) { $cmd = Get-Command makensis -ErrorAction SilentlyContinue; if ($cmd) { $mk = $cmd.Source } }
if (-not $mk) {
  Write-Host 'Installing NSIS via Chocolatey...'
  choco install nsis -y --no-progress
  foreach ($c in $candidates) { if (Test-Path $c) { $mk = $c; break } }
}
if (-not $mk) {
  Write-Host 'Downloading NSIS 3.10 from GitHub Release...'
  $nsisZip = Join-Path $ToolsDir 'nsis-3.10.zip'
  $nsisDir = Join-Path $ToolsDir 'nsis'
  Invoke-WebRequest -Uri 'https://github.com/kichik/nsis/releases/download/3.10/nsis-3.10.zip' -OutFile $nsisZip
  Expand-Archive -Path $nsisZip -DestinationPath $nsisDir -Force
  $found = Get-ChildItem -Path $nsisDir -Filter 'makensis.exe' -Recurse | Select-Object -First 1
  if ($found) { $mk = $found.FullName }
}
if (-not $mk -or -not (Test-Path $mk)) { throw 'makensis.exe not found' }
Write-Host "Using makensis: $mk"

Write-Host '=== 6/6 Build BOTH NSIS installers (Offline + Lite) ==='
$installerDir = Join-Path $Root 'installer'
$app = Join-Path $installerDir 'app'
$scriptOffline = Join-Path $installerDir 'nova_strike_installer.nsi'
$scriptLite = Join-Path $installerDir 'nova_strike_lite_installer.nsi'
$exeDst = Join-Path $app 'nova-strike.exe'
$icoDst = Join-Path $app 'icon.ico'
$wvDst = Join-Path $app 'MicrosoftEdgeWebView2RuntimeInstallerX64.exe'
$bpDst = Join-Path $app 'MicrosoftEdgeWebView2Setup.exe'

Write-Host "=== DIAGNOSTICS ==="
Write-Host "Current working directory : $(Get-Location)"
Write-Host "Offline NSIS script path  : $scriptOffline (exists=$(Test-Path -LiteralPath $scriptOffline))"
Write-Host "Lite NSIS script path     : $scriptLite (exists=$(Test-Path -LiteralPath $scriptLite))"
Write-Host "App staging absolute dir  : $app (exists=$(Test-Path -LiteralPath $app))"
Write-Host "installer/app full listing:"
Get-ChildItem -LiteralPath $app -Force | Select-Object Name, Length, FullName | Format-Table -AutoSize | Out-String | Write-Host

$targets = @(
  @{ Path = $exeDst; Label = 'nova-strike.exe' },
  @{ Path = $icoDst; Label = 'icon.ico' },
  @{ Path = $wvDst;  Label = 'MicrosoftEdgeWebView2RuntimeInstallerX64.exe' },
  @{ Path = $bpDst;  Label = 'MicrosoftEdgeWebView2Setup.exe' }
)
foreach ($t in $targets) {
  if (-not (Test-Path -LiteralPath $t.Path)) { throw "MISSING required file: $($t.Label) at $($t.Path)" }
  $fi = Get-Item -LiteralPath $t.Path
  Write-Host "VERIFIED $($t.Label): size=$($fi.Length) bytes path=$($fi.FullName)"
  if ($fi.Length -le 0) { throw "EMPTY required file: $($t.Label)" }
}
Write-Host "VERIFIED nova-strike.exe sha256: $((Get-FileHash -LiteralPath $exeDst -Algorithm SHA256).Hash.ToLower())"
if ((Get-FileHash -LiteralPath $wvDst -Algorithm SHA256).Hash.ToLower() -ne '3676000d661ef2532b384d985c4e508862f3f7c0426a9e7c66895c28d9f0c8ac') { throw 'WebView2 offline installer sha256 changed after staging' }
if ((Get-FileHash -LiteralPath $bpDst -Algorithm SHA256).Hash.ToLower() -ne '63e5bf691a7ef836950a28ab98dca63a0572bdadabe15a69588e61cf7f1812a1') { throw 'WebView2 Bootstrapper sha256 changed after staging' }
Write-Host "=== STAGING OK, invoking makensis for BOTH installers ==="

& $mk -V2 $scriptOffline
if ($LASTEXITCODE -ne 0) { throw "offline makensis failed (exit $LASTEXITCODE)" }
$offlineSrc = Join-Path $installerDir 'NOVA_STRIKE_Windows_Setup.exe'
if (-not (Test-Path -LiteralPath $offlineSrc)) { throw 'Offline installer not produced' }
if ((Get-Item -LiteralPath $offlineSrc).Length -lt 100000000) { throw 'Offline installer too small' }
$offlineOut = Join-Path $ReleaseOut 'NOVA_STRIKE_Offline_Setup.exe'
Copy-Item -LiteralPath $offlineSrc -Destination $offlineOut -Force
Write-Host "OFFLINE INSTALLER size: $((Get-Item $offlineOut).Length) bytes"
Get-FileHash -LiteralPath $offlineOut -Algorithm SHA256 | Format-List

& $mk -V2 $scriptLite
if ($LASTEXITCODE -ne 0) { throw "lite makensis failed (exit $LASTEXITCODE)" }
$liteSrc = Join-Path $installerDir 'NOVA_STRIKE_Lite_Setup.exe'
if (-not (Test-Path -LiteralPath $liteSrc)) { throw 'Lite installer not produced' }
if ((Get-Item -LiteralPath $liteSrc).Length -ge 50000000) { throw 'Lite installer too large — offline runtime may have been bundled' }
$liteOut = Join-Path $ReleaseOut 'NOVA_STRIKE_Lite_Setup.exe'
Copy-Item -LiteralPath $liteSrc -Destination $liteOut -Force
Write-Host "LITE INSTALLER size: $((Get-Item $liteOut).Length) bytes"
Get-FileHash -LiteralPath $liteOut -Algorithm SHA256 | Format-List
Write-Host "DONE: $offlineOut ; $liteOut"
