param(
    [Parameter(Mandatory)][long]$RunId,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-fA-F]{40}$')][string]$ExpectedCommit,
    [switch]$IncludeEvidence,
    [ValidatePattern('^https://[a-zA-Z0-9.-]+(:[0-9]+)?/api/v1/?$')][string]$ExpectedCatalog
)

$ErrorActionPreference = 'Stop'
$repo = 'liyimil/SHUFa'
$run = gh api "repos/$repo/actions/runs/$RunId" | ConvertFrom-Json
if ($LASTEXITCODE -or $run.head_repository.full_name -ne $repo -or
    $run.head_sha -ne $ExpectedCommit -or $run.path -ne '.github/workflows/android-preview.yml') {
    throw 'Unexpected repository, revision or workflow.'
}
if ($run.conclusion -ne 'success') {
    throw "Preview is not ready: $($run.status) $($run.conclusion)"
}
$target = Join-Path $PSScriptRoot "../build/android-preview/$RunId"
$apk = Join-Path $target 'calligraphy-preview.apk'
$sums = Join-Path $target 'SHA256SUMS'
function Get-PreviewArtifact([string]$Name, [string[]]$Files) {
    $missing = @($Files | Where-Object { !(Test-Path -LiteralPath (Join-Path $target $_) -PathType Leaf) })
    if (!$missing.Count) { return }
    gh run download $RunId --repo $repo --name $Name --dir $target
    if ($LASTEXITCODE) { throw "Artifact download failed: $Name" }
    foreach ($item in $Files) {
        if (!(Test-Path -LiteralPath (Join-Path $target $item) -PathType Leaf)) {
            throw "Missing artifact file: $item"
        }
    }
}
Get-PreviewArtifact 'calligraphy-android-arm64' @(
    'calligraphy-preview.apk', 'SHA256SUMS', 'preview-permissions.txt',
    'preview-package.txt', 'preview-signature.txt'
)
$checksum = (Get-Content -LiteralPath $sums -Raw).Trim()
if ($checksum -notmatch '^([a-fA-F0-9]{64})  calligraphy-preview\.apk$') {
    throw 'Unexpected checksum format.'
}
$actual = Get-FileHash -LiteralPath $apk -Algorithm SHA256
if ($Matches[1] -ne $actual.Hash) { throw 'Checksum mismatch. Do not install.' }
$version = $run.run_number
$package = Get-Content -LiteralPath (Join-Path $target 'preview-package.txt') -Raw
if (!$package.StartsWith("package: name='com.calligraphy.learning' versionCode='$version' versionName='0.1.$version' ")) {
    throw 'Preview package name or version does not match this run.'
}
$permissions = Get-Content -LiteralPath (Join-Path $target 'preview-permissions.txt') -Raw
if (!$permissions.Contains("uses-permission: name='android.permission.CAMERA'") -or
    $permissions -match 'android\.permission\.(RECORD_AUDIO|SYSTEM_ALERT_WINDOW)' -or
    (!$ExpectedCatalog -and $permissions -match 'android\.permission\.INTERNET')) {
    throw 'Unexpected preview permissions.'
}
if ($ExpectedCatalog) {
    if ($run.event -ne 'workflow_dispatch' -or !$permissions.Contains("uses-permission: name='android.permission.INTERNET'")) {
        throw 'Expected a manually dispatched catalog preview.'
    }
    Get-PreviewArtifact 'calligraphy-android-arm64' @('preview-catalog.txt')
    if ((Get-Content -LiteralPath (Join-Path $target 'preview-catalog.txt') -Raw).Trim() -cne $ExpectedCatalog) {
        throw 'Catalog URL differs from the trusted endpoint.'
    }
}
# These are the hosted apksigner results, not a substitute for Android's install-time verification.
$signature = Get-Content -LiteralPath (Join-Path $target 'preview-signature.txt')
if ($signature -notcontains 'Verified using v2 scheme (APK Signature Scheme v2): true' -or
    $signature -notcontains 'Number of signers: 1' -or
    $signature -notcontains 'Signer #1 certificate SHA-256 digest: fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c') {
    throw 'Signer report diverges from preview 112. Stop and check upgrade compatibility; do not uninstall.'
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead($actual.Path)
try {
    foreach ($entry in 'assets/index.android.bundle', 'lib/arm64-v8a/libreactnative.so', 'lib/x86_64/libreactnative.so') {
        if (!$archive.GetEntry($entry).Length) { throw "Missing APK entry: $entry" }
    }
} finally {
    $archive.Dispose()
}
Write-Output "Android 0.1.$version : package, permission and signer reports match; bundle and native libraries present."
$actual | Format-List Path,Hash
if ($IncludeEvidence) {
    Get-PreviewArtifact 'android-emulator-home' @('emulator-home.png')
    Get-PreviewArtifact 'android-draft-checks' @('draft-library.png', 'draft-practice.png', 'draft-profile.png', 'draft-camera-denied.png', 'draft-review-zoom.png')
    Write-Output "Android preview #$($run.run_number) / run $RunId / $ExpectedCommit"
    Get-ChildItem -LiteralPath $target -Filter 'draft-ocr-*.json' | ForEach-Object {
        Get-Content -LiteralPath $_.FullName -Raw -Encoding utf8 | ConvertFrom-Json
    } | Format-Table source,expected,candidate,method,matchedWork,outcome
}
