param(
    [ValidatePattern('^[a-p]{32}$')]
    [string]$ExtensionId,
    [switch]$Unregister
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$hostName = 'com.linguaplay.backend'
$registryPaths = @(
    "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$hostName"
    "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$hostName"
)
$manifestPath = Join-Path $root "cache\$hostName.json"

if ($Unregister) {
    foreach ($path in $registryPaths) {
        if ((Test-Path -LiteralPath $path) -and (Get-Item -LiteralPath $path).GetValue('') -eq $manifestPath) {
            Remove-Item -LiteralPath $path
        }
    }
    Write-Host 'Removed LinguaPlay automatic startup for this checkout.'
    return
}

$dist = Join-Path $root 'extension\dist'
if (-not (Test-Path -LiteralPath (Join-Path $dist 'manifest.json'))) {
    throw 'Build the extension first with scripts/build-extension.ps1.'
}
if (-not (Test-Path -LiteralPath (Join-Path $root '.venv\Scripts\python.exe'))) {
    throw 'Set up the Python environment first with scripts/setup.ps1.'
}

if (-not $ExtensionId) {
    # Chromium derives the ID of an unpacked build from its absolute Windows path.
    $dist = (Resolve-Path -LiteralPath $dist).ProviderPath
    if ($dist -match '^[a-zA-Z]:') { $dist = $dist.Substring(0, 1).ToUpperInvariant() + $dist.Substring(1) }
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $digest = $sha.ComputeHash([Text.Encoding]::Unicode.GetBytes($dist))
        $hex = [BitConverter]::ToString($digest, 0, 16).Replace('-', '')
        $ExtensionId = -join ($hex.ToCharArray() | ForEach-Object { [char](97 + [Convert]::ToInt32([string]$_, 16)) })
    } finally {
        $sha.Dispose()
    }
}

foreach ($path in $registryPaths) {
    if (Test-Path -LiteralPath $path) {
        $existing = (Get-Item -LiteralPath $path).GetValue('')
        if ($existing -and $existing -ne $manifestPath) {
            throw 'A different LinguaPlay checkout already has automatic startup registered.'
        }
    }
}

New-Item -ItemType Directory -Force -Path (Split-Path -Parent $manifestPath) | Out-Null
$manifest = @{
    name = $hostName
    description = 'Starts the LinguaPlay local backend'
    path = Join-Path $PSScriptRoot 'native-backend-host.cmd'
    type = 'stdio'
    allowed_origins = @("chrome-extension://$ExtensionId/")
} | ConvertTo-Json
[IO.File]::WriteAllText($manifestPath, $manifest, [Text.UTF8Encoding]::new($false))
foreach ($path in $registryPaths) {
    if (-not (Test-Path -LiteralPath $path)) { New-Item -Path $path -Force | Out-Null }
    Set-Item -LiteralPath $path -Value $manifestPath
}
Write-Host "Registered LinguaPlay automatic startup for $ExtensionId in Chrome and Edge."
