# Creates Batto shortcuts so you can start it from the Desktop or the Start menu.
#   powershell -ExecutionPolicy Bypass -File scripts\create-shortcut.ps1
#   ... -Desktop:$false      skip the Desktop shortcut
#   ... -StartMenu:$false    skip the Start menu shortcut
#   ... -OutDir C:\somewhere put a single shortcut in a folder of your choice (for testing)
param(
  [bool]$Desktop = $true,
  [bool]$StartMenu = $true,
  [string]$OutDir = ""
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$electron = Join-Path $root 'node_modules\electron\dist\electron.exe'
$icon = Join-Path $root 'assets\icon.ico'

if (-not (Test-Path $electron)) {
  Write-Host 'Electron is not installed yet. Run setup.ps1 (or npm install) first.' -ForegroundColor Yellow
  exit 1
}

function New-BattoShortcut([string]$dir) {
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $path = Join-Path $dir 'Batto.lnk'
  $shell = New-Object -ComObject WScript.Shell
  $lnk = $shell.CreateShortcut($path)
  $lnk.TargetPath = $electron
  $lnk.Arguments = '"' + $root + '"'
  $lnk.WorkingDirectory = $root
  $lnk.Description = 'Razer mouse battery widget'
  if (Test-Path $icon) { $lnk.IconLocation = $icon }
  $lnk.Save()
  Write-Host "Created $path" -ForegroundColor Green
}

if ($OutDir) {
  New-BattoShortcut $OutDir
} else {
  if ($Desktop) { New-BattoShortcut ([Environment]::GetFolderPath('Desktop')) }
  if ($StartMenu) { New-BattoShortcut (Join-Path ([Environment]::GetFolderPath('Programs')) 'Batto') }
}
