param(
    [string]$PythonExecutable = ""
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
$virtualPython = Join-Path $projectRoot ".venv\Scripts\python.exe"

if (-not (Test-Path -LiteralPath $virtualPython)) {
    if ([string]::IsNullOrWhiteSpace($PythonExecutable)) {
        $pythonCommand = Get-Command python -ErrorAction SilentlyContinue
        if ($null -eq $pythonCommand) {
            throw "Python 3.11+ was not found. Install Python or pass -PythonExecutable with its full path."
        }
        $PythonExecutable = $pythonCommand.Source
    }

    & $PythonExecutable -m venv (Join-Path $projectRoot ".venv")
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to create the Python virtual environment."
    }
}

& $virtualPython -m pip install -r (Join-Path $projectRoot "backend\requirements-dev.txt")
if ($LASTEXITCODE -ne 0) {
    throw "Backend dependency installation failed."
}

Push-Location (Join-Path $projectRoot "extension")
try {
    npm install
    if ($LASTEXITCODE -ne 0) {
        throw "Extension dependency installation failed."
    }
} finally {
    Pop-Location
}

Write-Host "LinguaPlay setup is complete." -ForegroundColor Green

