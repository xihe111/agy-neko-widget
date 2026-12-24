#Requires -Version 5.1
$ErrorActionPreference = 'Stop'

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$PluginDest = Join-Path $env:USERPROFILE '.gemini\config\plugins\agy-neko-widget'
$HooksDest = Join-Path $PluginDest 'hooks'
$Csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'

Write-Host '=== Antigravity Neko Widget Installer ===' -ForegroundColor Cyan
Write-Host "Widget directory : $RootDir"
Write-Host "Plugin directory : $PluginDest"

# 1. Check prerequisites
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw 'Node.js is not installed or not in PATH. Please install Node.js 18+ first.'
}
$NpmCmd = if (Get-Command npm.cmd -ErrorAction SilentlyContinue) {
    'npm.cmd'
} elseif (Get-Command npm -ErrorAction SilentlyContinue) {
    'npm'
} else {
    throw 'npm is not installed or not in PATH. Please install Node.js 18+ (with npm) first.'
}
if (-not (Test-Path $Csc)) {
    throw "C# compiler not found at $Csc (.NET Framework 4.x required)."
}

# 2. Prepare shared slim Electron runtime (%LOCALAPPDATA%\agy-electron-runtime\dist)
$SharedDist = Join-Path $env:LOCALAPPDATA 'agy-electron-runtime\dist'
$SharedExe = Join-Path $SharedDist 'electron.exe'

if (Test-Path $SharedExe) {
    Write-Host "`n[1/4] Shared Electron runtime already ready at $SharedDist (skipping download)." -ForegroundColor Green
} else {
    Write-Host "`n[1/4] Installing & slimming shared Electron runtime..." -ForegroundColor Yellow
    Push-Location $RootDir
    try {
        & $NpmCmd install --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) {
            throw "npm install failed with exit code $LASTEXITCODE"
        }

        $ElectronExe = Join-Path $RootDir 'node_modules\electron\dist\electron.exe'
        $ElectronInstallJs = Join-Path $RootDir 'node_modules\electron\install.js'
        if (-not (Test-Path $ElectronExe)) {
            if (Test-Path $ElectronInstallJs) {
                Write-Host 'Electron binary missing (postinstall skipped); running electron/install.js...' -ForegroundColor Yellow
                & node $ElectronInstallJs
                if ($LASTEXITCODE -ne 0) {
                    throw 'Failed to download Electron binary. Check your network or set ELECTRON_MIRROR.'
                }
            }
            if (-not (Test-Path $ElectronExe)) {
                throw "Electron binary not found at $ElectronExe. Check your network or set ELECTRON_MIRROR and retry."
            }
        }

        # Extract core runtime to shared directory, prune unused locales/licenses, and LZX-compress
        $SrcDist = Join-Path $RootDir 'node_modules\electron\dist'
        New-Item -ItemType Directory -Force -Path $SharedDist | Out-Null
        Copy-Item -Path (Join-Path $SrcDist '*') -Destination $SharedDist -Recurse -Force
        Remove-Item (Join-Path $SharedDist 'LICENSES.chromium.html') -Force -ErrorAction SilentlyContinue
        $KeepLocales = @('zh-CN.pak', 'zh-TW.pak', 'en-US.pak')
        Get-ChildItem (Join-Path $SharedDist 'locales') -File -ErrorAction SilentlyContinue | Where-Object {
            $KeepLocales -notcontains $_.Name
        } | Remove-Item -Force
        & compact.exe /c /s:"$SharedDist" /i /q /exe:lzx | Out-Null

        # Clean bulky local node_modules so the widget directory stays ~3 MB
        Remove-Item (Join-Path $RootDir 'node_modules') -Recurse -Force -ErrorAction SilentlyContinue
        Remove-Item (Join-Path $RootDir 'package-lock.json') -Force -ErrorAction SilentlyContinue
    } finally {
        Pop-Location
    }
}

# 3. Compile native C# helpers
Write-Host "`n[2/4] Compiling native Windows helpers..." -ForegroundColor Yellow
New-Item -ItemType Directory -Force -Path $HooksDest | Out-Null

$TrackerSrc = Join-Path $RootDir 'native\win-tracker.cs'
$TrackerOut = Join-Path $RootDir 'native\win-tracker.exe'
& $Csc /nologo /optimize /target:exe /out:$TrackerOut $TrackerSrc
if ($LASTEXITCODE -ne 0) { throw 'Failed to compile win-tracker.cs' }

$LauncherSrc = Join-Path $RootDir 'native\launcher.cs'
$LauncherOut = Join-Path $RootDir 'Antigravity猫娘挂件.exe'
& $Csc /nologo /optimize /target:winexe /out:$LauncherOut $LauncherSrc
if ($LASTEXITCODE -ne 0) { throw 'Failed to compile launcher.cs' }

$HookSrc = Join-Path $RootDir 'native\hook-data.cs'
$NotifySrc = Join-Path $RootDir 'native\notify-done.cs'
$NotifyOut = Join-Path $HooksDest 'notify-done.exe'
& $Csc /nologo /optimize /target:winexe /reference:System.Web.Extensions.dll /out:$NotifyOut $HookSrc $NotifySrc
if ($LASTEXITCODE -ne 0) { throw 'Failed to compile notify-done.cs' }

$StateSrc = Join-Path $RootDir 'native\notify-state.cs'
$StateOut = Join-Path $HooksDest 'notify-state.exe'
& $Csc /nologo /optimize /target:winexe /reference:System.Web.Extensions.dll /out:$StateOut $HookSrc $StateSrc
if ($LASTEXITCODE -ne 0) { throw 'Failed to compile notify-state.cs' }

# 4. Install Antigravity plugin files
Write-Host "`n[3/4] Installing Antigravity plugin..." -ForegroundColor Yellow
$PluginSrc = Join-Path $RootDir 'plugin'
Copy-Item -Path (Join-Path $PluginSrc '*') -Destination $PluginDest -Recurse -Force

# Write widget-path.json as UTF-8 without BOM
$PathConfigObj = @{ widgetDir = $RootDir }
$PathConfigJson = $PathConfigObj | ConvertTo-Json -Depth 2
$PathConfigFile = Join-Path $PluginDest 'widget-path.json'
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($PathConfigFile, $PathConfigJson + "`n", $Utf8NoBom)

$KeyFile = Join-Path $PluginDest 'widget.key'
if (!(Test-Path -LiteralPath $KeyFile)) {
    $KeyBytes = New-Object byte[] 32
    $Rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $Rng.GetBytes($KeyBytes) } finally { $Rng.Dispose() }
    [System.IO.File]::WriteAllText($KeyFile, [Convert]::ToBase64String($KeyBytes), $Utf8NoBom)
}

Write-Host "`n[4/4] Installation complete!" -ForegroundColor Green
Write-Host 'Next steps:'
Write-Host '  1. Restart Antigravity and make sure "agy-neko-widget" is enabled in Plugins Manager.'
Write-Host '  2. Or double-click "Antigravity猫娘挂件.exe" to launch the widget directly.'
