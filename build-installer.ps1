# Build standalone Windows Installer (NSIS) and Portable Executable for Batto
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "       Batto Windows Build Pipeline      " -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

# 1. Ensure icons exist
Write-Host "`n[1/3] Generating app icons and icon.ico..." -ForegroundColor Yellow
if (Test-Path 'scripts\make-icons.js') {
  node -e "require('electron')" 2>$null
  npx electron scripts\make-icons.js
}

# 2. Package with electron-builder
Write-Host "`n[2/3] Building Windows NSIS Setup & Portable executable..." -ForegroundColor Yellow
npm run dist

# 3. Output results
$distDir = Join-Path $PSScriptRoot 'dist'
Write-Host "`n[3/3] Build finished successfully!" -ForegroundColor Green
Write-Host "Output files in $distDir :" -ForegroundColor Cyan
Get-ChildItem $distDir -Filter "*.exe" | ForEach-Object {
  $sizeMb = [math]::Round($_.Length / 1MB, 2)
  Write-Host "  -> $($_.Name) ($sizeMb MB)" -ForegroundColor Green
}
Write-Host "`nYou can now distribute the installer or run the portable .exe directly!" -ForegroundColor Cyan
