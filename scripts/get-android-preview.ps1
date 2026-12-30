param(
    [Parameter(Mandatory)][long]$RunId,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-fA-F]{40}$')][string]$ExpectedCommit,
    [switch]$IncludeEvidence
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
Get-PreviewArtifact 'calligraphy-android-arm64' @('calligraphy-preview.apk', 'SHA256SUMS', 'preview-permissions.txt')
$checksum = (Get-Content -LiteralPath $sums -Raw).Trim()
if ($checksum -notmatch '^([a-fA-F0-9]{64})  calligraphy-preview\.apk$') {
    throw 'Unexpected checksum format.'
}
$actual = Get-FileHash -LiteralPath $apk -Algorithm SHA256
if ($Matches[1] -ne $actual.Hash) { throw 'Checksum mismatch. Do not install.' }
$actual | Format-List Path,Hash
if ($IncludeEvidence) {
    Get-PreviewArtifact 'android-emulator-home' @('emulator-home.png')
    Get-PreviewArtifact 'android-draft-checks' @('draft-library.png', 'draft-practice.png', 'draft-profile.png', 'draft-camera-denied.png', 'draft-review-zoom.png')
    Write-Output "Android preview #$($run.run_number) / run $RunId / $ExpectedCommit"
    Get-ChildItem -LiteralPath $target -Filter 'draft-ocr-*.json' | ForEach-Object {
        Get-Content -LiteralPath $_.FullName -Raw -Encoding utf8 | ConvertFrom-Json
    } | Format-Table source,expected,candidate,method,matchedWork,outcome
}
