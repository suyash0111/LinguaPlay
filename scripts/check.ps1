$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
$pythonExecutable = Join-Path $projectRoot ".venv\Scripts\python.exe"

if (-not (Test-Path -LiteralPath $pythonExecutable)) {
    throw "LinguaPlay's virtual environment is missing. Run scripts/setup.ps1 first."
}

Push-Location (Join-Path $projectRoot "backend")
try {
    & $pythonExecutable -m ruff check .
    if ($LASTEXITCODE -ne 0) { throw "Backend lint failed." }
    & $pythonExecutable -m pytest --basetemp (Join-Path $projectRoot "cache/pytest")
    if ($LASTEXITCODE -ne 0) { throw "Backend tests failed." }
} finally {
    Pop-Location
}

Push-Location (Join-Path $projectRoot "extension")
try {
    npm run typecheck
    if ($LASTEXITCODE -ne 0) { throw "Extension type-check failed." }
    npm test
    if ($LASTEXITCODE -ne 0) { throw "Extension tests failed." }
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Extension build failed." }
} finally {
    Pop-Location
}

Write-Host "All LinguaPlay automated checks passed." -ForegroundColor Green

