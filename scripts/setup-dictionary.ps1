$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$models = Join-Path $root 'models'
$python = Join-Path $root '.venv/Scripts/python.exe'
$archive = Join-Path $models 'freedict-deu-eng-1.9-fd1.src.tar.xz'
$checksum = '31C7143AE53074A5F357B80F4A6CCCE8FA26F77A237476EDCA1353D5783293A0A8AEF3A47F087DE3E0C38F5AA7064196B7347886E1049116DC2964C6532397BC'

if (-not (Test-Path -LiteralPath $python)) {
    throw 'Create the LinguaPlay virtual environment first. See README.md.'
}

$pipTemp = Join-Path $root 'cache/dictionary-install'
New-Item -ItemType Directory -Path $pipTemp -Force | Out-Null
$previousTemp = $env:TEMP
$previousTmp = $env:TMP
try {
    $env:TEMP = $pipTemp
    $env:TMP = $pipTemp
    & $python -m pip install --disable-pip-version-check --no-cache-dir -r (Join-Path $root 'backend/requirements-dictionary.txt')
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the German grammar model.' }
} finally {
    $env:TEMP = $previousTemp
    $env:TMP = $previousTmp
}

if (-not (Test-Path -LiteralPath $archive) -or (Get-FileHash -LiteralPath $archive -Algorithm SHA512).Hash -ne $checksum) {
    & curl.exe --fail --silent --show-error --location --max-time 300 --output $archive 'https://download.freedict.org/dictionaries/deu-eng/1.9-fd1/freedict-deu-eng-1.9-fd1.src.tar.xz'
    if ($LASTEXITCODE -ne 0) { throw 'Could not download the FreeDict German-English dictionary.' }
}

Push-Location (Join-Path $root 'backend')
try {
    & $python -m app.index_freedict
    if ($LASTEXITCODE -ne 0) { throw 'Could not build the FreeDict lookup index.' }
} finally {
    Pop-Location
}

Write-Output 'German word lookup is ready. Restart the LinguaPlay backend.'
