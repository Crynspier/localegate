<#
.SYNOPSIS
    Bootstraps LocaleGate Python (.venv via uv) and Web (npm) dependencies on Windows.
#>
$ErrorActionPreference = "Stop"

Write-Host "[LocaleGate] Syncing locked Python virtual environment via uv..." -ForegroundColor Cyan
uv sync --locked --all-extras
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if (Test-Path "web/package.json") {
    Write-Host "[LocaleGate] Installing web dashboard dependencies..." -ForegroundColor Cyan
    npm --prefix web ci
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    Write-Host "[LocaleGate] Building web dashboard static bundle..." -ForegroundColor Cyan
    npm --prefix web run build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Host "[LocaleGate] Running environment doctor..." -ForegroundColor Cyan
uv run locale-gate doctor
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
