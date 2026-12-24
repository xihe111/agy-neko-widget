#Requires -Version 5.1
$ErrorActionPreference = 'Stop'

$PluginDest = Join-Path $env:USERPROFILE '.gemini\config\plugins\agy-neko-widget'

Write-Host '=== Antigravity Neko Widget Uninstaller ===' -ForegroundColor Cyan

# 1. Gracefully stop running widget if present
try {
    Invoke-WebRequest -Uri 'http://127.0.0.1:47891/quit?force=1' -Method Post -TimeoutSec 1 -UseBasicParsing | Out-Null
    Write-Host 'Stopped running widget instance.' -ForegroundColor Yellow
} catch {
    # Widget not running; ignore
}

# 2. Remove Antigravity plugin registration
if (Test-Path $PluginDest) {
    Remove-Item -Path $PluginDest -Recurse -Force
    Write-Host "Removed plugin directory: $PluginDest" -ForegroundColor Green
} else {
    Write-Host "Plugin directory not found (already removed): $PluginDest" -ForegroundColor Yellow
}

Write-Host 'Done. Your local project folder and custom config.json / user-assets were preserved.' -ForegroundColor Green
