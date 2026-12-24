param(
    [Parameter(Mandatory)][long]$RunId,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-fA-F]{40}$')][string]$ExpectedCommit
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
if (!(Test-Path -LiteralPath $target)) {
    gh run download $RunId --repo $repo --name calligraphy-android-arm64 --dir $target
    if ($LASTEXITCODE) { throw 'Artifact download failed.' }
}
$checksum = (Get-Content -LiteralPath $sums -Raw).Trim()
if ($checksum -notmatch '^([a-fA-F0-9]{64})  calligraphy-preview\.apk$') {
    throw 'Unexpected checksum format.'
}
$actual = Get-FileHash -LiteralPath $apk -Algorithm SHA256
if ($Matches[1] -ne $actual.Hash) { throw 'Checksum mismatch. Do not install.' }
$actual | Format-List Path,Hash
