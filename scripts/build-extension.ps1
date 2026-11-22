$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot

Push-Location (Join-Path $projectRoot "extension")
try {
    npm run build
    if ($LASTEXITCODE -ne 0) {
        throw "Extension build failed."
    }
} finally {
    Pop-Location
}

Write-Host "Extension output: $projectRoot\extension\dist" -ForegroundColor Green

