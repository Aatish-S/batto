# Helper script to initialize git and push Batto to GitHub
param(
  [string]$RepoUrl = ""
)

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

Write-Host "Initializing Git repository for Batto..." -ForegroundColor Cyan

if (-not (Test-Path '.git')) {
  git init
  git branch -M main
  Write-Host "Initialized local git repository on 'main' branch." -ForegroundColor Green
} else {
  Write-Host "Existing git repository found." -ForegroundColor Yellow
}

# Add all files
git add .
git commit -m "feat: initial commit for Batto Razer mouse battery tracker"

Write-Host "`nAll files committed!" -ForegroundColor Green

if ($RepoUrl) {
  git remote remove origin 2>$null
  git remote add origin $RepoUrl
  Write-Host "Configured remote origin: $RepoUrl" -ForegroundColor Cyan
  Write-Host "Pushing to GitHub..." -ForegroundColor Cyan
  git push -u origin main
  Write-Host "Successfully pushed to GitHub!" -ForegroundColor Green
} else {
  Write-Host "`nTo push to your new GitHub repository, run:" -ForegroundColor Yellow
  Write-Host "  git remote add origin https://github.com/<YOUR_USERNAME>/batto.git" -ForegroundColor White
  Write-Host "  git push -u origin main" -ForegroundColor White
  Write-Host "`nOr if using GitHub CLI (gh):" -ForegroundColor Yellow
  Write-Host "  gh repo create batto --public --source=. --push" -ForegroundColor White
}
