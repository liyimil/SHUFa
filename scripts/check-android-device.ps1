param(
    [Parameter(Mandatory)][string]$Apk,
    [string]$Sdk = $env:ANDROID_HOME,
    [ValidatePattern('^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$')]
    [string]$ExpectedFirstInstall
)

$ErrorActionPreference = 'Stop'
if (!(Test-Path -LiteralPath $Apk -PathType Leaf)) { throw 'APK not found.' }
$expected = (Get-FileHash -LiteralPath $Apk -Algorithm SHA256).Hash
$sums = Join-Path (Split-Path -Parent (Resolve-Path -LiteralPath $Apk).Path) 'SHA256SUMS'
$line = (Get-Content -LiteralPath $sums -Raw).Trim()
if ($line -ne "$expected  calligraphy-preview.apk") { throw 'APK does not match the preview checksum.' }

if (!$Sdk) { $Sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$adb = Join-Path $Sdk 'platform-tools\adb.exe'
if (!(Test-Path -LiteralPath $adb -PathType Leaf)) {
    $adb = (Get-Command adb -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
}
if (!$adb) { throw 'Android Platform-Tools not found. Manual testing does not require ADB.' }

# Use a single USB transport. Do not enumerate or log device identifiers.
function Read-Phone([string[]]$Arguments) {
    $lines = & $adb -d shell @Arguments 2>$null
    if ($LASTEXITCODE -ne 0) { throw 'Check USB authorization, one connected phone, and app installation.' }
    return ($lines -join "`n").Trim()
}

$emulator = Read-Phone @('getprop','ro.kernel.qemu')
if ($emulator -eq '1') { throw 'An emulator is not a phone acceptance test.' }
$packageName = 'com.calligraphy.learning'
$path = Read-Phone @('pm','path',$packageName)
if ($path -notmatch '^package:(/data/app/[a-zA-Z0-9_./=~-]+/base\.apk)$') {
    throw 'Expected one installed standalone APK, not a split installation.'
}
$baseApk = $Matches[1]
$digest = Read-Phone @('sha256sum',$baseApk)
if (($digest -split '\s+')[0] -ne $expected) {
    throw 'Installed APK differs from the selected build. Do not uninstall or clear data.'
}
$details = Read-Phone @('dumpsys','package',$packageName)
if ($details -notmatch '(?m)^\s*versionName=(0\.1\.\d+)\s*$') {
    throw 'Cannot confirm the installed preview version.'
}
$version = $Matches[1]
$timestamps = [regex]::Matches($details, '(?m)^\s*firstInstallTime=(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\s*$')
if ($timestamps.Count -ne 1) {
    throw 'Cannot identify one installation timestamp. Check Android profiles manually.'
}
$installed = $timestamps[0].Groups[1].Value
if ($ExpectedFirstInstall -and $installed -ne $ExpectedFirstInstall) {
    throw 'First installation timestamp changed. Stop and check local data before continuing.'
}
[pscustomobject]@{
    Model = Read-Phone @('getprop','ro.product.model')
    Android = Read-Phone @('getprop','ro.build.version.release')
    Package = $packageName
    Version = $version
    FirstInstall = $installed
    InstalledSha256 = $expected
    CheckedAt = (Get-Date).ToString('o')
}
