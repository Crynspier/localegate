<#
.SYNOPSIS
    Validates the curated LocaleGate benchmark-v1 and adversarial-v1 datasets offline.
#>
$ErrorActionPreference = "Stop"

Write-Host "[LocaleGate] Validating benchmark-v1 dataset..." -ForegroundColor Cyan
uv run locale-gate eval validate-dataset
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "[LocaleGate] Validating adversarial-v1 dataset..." -ForegroundColor Cyan
uv run locale-gate eval validate-dataset --adversarial
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
