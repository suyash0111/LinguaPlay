$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$models = Join-Path $root 'models'
$checksums = [ordered]@{
    'translate-de_en-1_3' = 'BECC2B0011F8249FCB89BE9ECB75BA0D876B1FAB93C28EE6FF0420936897D637'
    'translate-en_de-1_3' = '6CD847F0C06C9C66013E6B0932E07FD54A6D90894659C02BF6C5247B72FB25B1'
}
$python = Join-Path $root '.venv/Scripts/python.exe'

if (-not (Test-Path -LiteralPath $python)) {
    throw 'Create the LinguaPlay virtual environment first. See README.md.'
}

$pipTemp = Join-Path $root 'cache/translation-install'
New-Item -ItemType Directory -Path $pipTemp -Force | Out-Null
$previousTemp = $env:TEMP
$previousTmp = $env:TMP
try {
    $env:TEMP = $pipTemp
    $env:TMP = $pipTemp
    & $python -m pip install --disable-pip-version-check --no-cache-dir -r (Join-Path $root 'backend/requirements-translation.txt')
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the translation libraries.' }
} finally {
    $env:TEMP = $previousTemp
    $env:TMP = $previousTmp
}

foreach ($modelName in $checksums.Keys) {
    $package = Join-Path $models "$modelName.argosmodel"
    $checksum = $checksums[$modelName]
    if (-not (Test-Path -LiteralPath $package) -or (Get-FileHash -LiteralPath $package).Hash -ne $checksum) {
        & curl.exe --fail --location --max-time 300 --output $package "https://data.argosopentech.com/argospm/v1/$modelName.argosmodel"
        if ($LASTEXITCODE -ne 0) { throw "Could not download the Argos model $modelName." }
    }

    if ((Get-FileHash -LiteralPath $package).Hash -ne $checksum) {
        throw "The downloaded Argos model $modelName did not match its expected SHA-256 checksum."
    }

    & tar.exe -xf $package -C $models "$modelName/model/config.json" "$modelName/model/model.bin" "$modelName/model/shared_vocabulary.json" "$modelName/sentencepiece.model"
    if ($LASTEXITCODE -ne 0) { throw "Could not extract the Argos model $modelName." }
}

Write-Output 'German and English translation models are ready. Restart the LinguaPlay backend.'
