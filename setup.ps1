# Batto one-time setup: installs dependencies and generates icons.
# Put your own logo at assets\logo-source.jpg (a square JPG/PNG works best) before running if you want a custom icon.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$assets = Join-Path $PSScriptRoot 'assets'
New-Item -ItemType Directory -Force -Path $assets | Out-Null
$logoSrc = Join-Path $assets 'logo-source.jpg'

Write-Host 'Installing dependencies (this can take a minute)...' -ForegroundColor Cyan
npm install

Write-Host 'Ensuring Electron binary is downloaded...' -ForegroundColor Cyan
if (Test-Path 'node_modules\electron\install.js') {
  node node_modules\electron\install.js
}

if (Test-Path $logoSrc) {
  Write-Host 'Generating icons...' -ForegroundColor Cyan
  npx electron scripts/make-icons.js
} else {
  Write-Host 'No assets\logo-source.jpg found - skipping icon generation (the tray will use a blank icon).' -ForegroundColor Yellow
}

Write-Host ''
Write-Host 'Done! Start Batto with:  npm start' -ForegroundColor Green
Write-Host 'Try the demo cycle with: npm run demo' -ForegroundColor Green
