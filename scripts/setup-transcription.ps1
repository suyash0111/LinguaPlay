$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root '.venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $python)) {
    throw 'Create the LinguaPlay virtual environment first. See README.md.'
}

$modelDir = Join-Path $root 'models/faster-whisper-base'
$installCache = Join-Path $root 'cache/transcription-install'
New-Item -ItemType Directory -Path $modelDir, $installCache -Force | Out-Null
$originalTemp = $env:TEMP
$originalTmp = $env:TMP
try {
    $env:TEMP = $installCache
    $env:TMP = $installCache
    & $python -m pip install --disable-pip-version-check --no-cache-dir -r (Join-Path $root 'backend/requirements-transcription.txt')
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the local speech recognition runtime.' }
} finally {
    $env:TEMP = $originalTemp
    $env:TMP = $originalTmp
}

$revision = 'ebe41f70d5b6dfa9166e2c581c45c9c0cfc57b66'
$sha256 = 'D01C3014881C9C6F3133C182F3D2887EB6CA1C789A7538C5C007196857A0A6A9'
foreach ($name in @('config.json', 'tokenizer.json', 'vocabulary.txt', 'model.bin')) {
    $outputFile = Join-Path $modelDir $name
    if (Test-Path -LiteralPath $outputFile) {
        if ($name -ne 'model.bin' -or (Get-FileHash -LiteralPath $outputFile).Hash -eq $sha256) { continue }
    }
    $temporaryFile = Join-Path $installCache "$name.download"
    & curl.exe --fail --location --max-time 300 --silent --show-error --output $temporaryFile "https://huggingface.co/Systran/faster-whisper-base/resolve/$revision/$name`?download=true"
    if ($LASTEXITCODE -ne 0) { throw "Could not download $name for the speech model." }
    if ($name -eq 'model.bin' -and (Get-FileHash -LiteralPath $temporaryFile).Hash -ne $sha256) {
        throw 'The speech model did not match the expected SHA-256 checksum.'
    }
    Move-Item -LiteralPath $temporaryFile -Destination $outputFile -Force
}

Write-Output 'Local speech recognition is ready. Restart the LinguaPlay backend.'
