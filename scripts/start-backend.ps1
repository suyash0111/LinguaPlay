$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
$pythonExecutable = Join-Path $projectRoot ".venv\Scripts\python.exe"

if (-not (Test-Path -LiteralPath $pythonExecutable)) {
    throw "LinguaPlay's virtual environment is missing. Run scripts/setup.ps1 first."
}

Push-Location (Join-Path $projectRoot "backend")
try {
    & $pythonExecutable "run.py"
} finally {
    Pop-Location
}

