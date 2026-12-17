# Install or repair the local OCR dependency for screen-act.
# Run from anywhere:  powershell -ExecutionPolicy Bypass -File scripts\install-deps.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
npm install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw "npm install failed: $LASTEXITCODE" }
Write-Host 'screen-act dependencies installed.'
