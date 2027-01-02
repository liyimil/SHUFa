param(
    [switch]$CheckOnly,
    [ValidatePattern('^https://[a-zA-Z0-9.-]+(:[0-9]+)?/api/v1/?$')][string]$CatalogUrl,
    [string]$Sdk = $env:ANDROID_HOME
)

$ErrorActionPreference = 'Stop'
if (!$Sdk) { $Sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$mobile = Join-Path $PSScriptRoot '..\apps\mobile'
$adb = Join-Path $Sdk 'platform-tools\adb.exe'
$missing = @()
foreach ($part in 'platform-tools\adb.exe', 'platforms\android-36\android.jar', 'build-tools\36.0.0\apksigner.bat', 'build-tools\36.0.0\aapt.exe', 'ndk\27.1.12297006\source.properties') {
    if (!(Test-Path -LiteralPath (Join-Path $Sdk $part))) { $missing += $part }
}
if (Test-Path -LiteralPath $adb) {
    & $adb devices -l
    if ($LASTEXITCODE) { throw 'ADB device check failed.' }
}
if ($missing.Count) {
    throw "Open Android Studio > SDK Manager. Missing under ${Sdk}: $($missing -join ', ')"
}
$jdk = $env:JAVA_HOME
if (!$jdk) { $jdk = "$env:ProgramFiles\Android\Android Studio\jbr" }
if (!(Test-Path "$jdk\bin\java.exe")) { throw 'Set JAVA_HOME to a JDK (17 or 21).' }
if (!(Test-Path "$mobile\node_modules\expo")) { throw 'Run pnpm install --frozen-lockfile first.' }
if ($CheckOnly) { return }

$original = @{}
foreach ($key in 'ANDROID_HOME','ANDROID_SDK_ROOT','JAVA_HOME','NODE_ENV','EXPO_NO_DOTENV','ANDROID_OFFLINE_PREVIEW','EXPO_PUBLIC_API_BASE_URL','EXPO_PUBLIC_CATALOG_URL') {
    $original[$key] = [Environment]::GetEnvironmentVariable($key)
}
Push-Location $mobile
try {
    $env:ANDROID_HOME = $env:ANDROID_SDK_ROOT = $Sdk
    $env:JAVA_HOME = $jdk
    $env:NODE_ENV = 'production'
    $env:EXPO_NO_DOTENV = '1'
    $env:ANDROID_OFFLINE_PREVIEW = if ($CatalogUrl) { '0' } else { '1' }
    $env:EXPO_PUBLIC_CATALOG_URL = $CatalogUrl
    $env:EXPO_PUBLIC_API_BASE_URL = $null
    # Refresh Expo manifest settings even if an older android/ already exists.
    pnpm exec expo prebuild --platform android --no-install
    if ($LASTEXITCODE) { throw 'Expo prebuild failed.' }
    $manifest = 'android\app\src\main\AndroidManifest.xml'
    if (!(Select-String -LiteralPath $manifest -SimpleMatch 'android:allowBackup="false"' -Quiet)) {
        throw 'Expected local draft backups to be disabled.'
    }
    & .\android\gradlew.bat -p android :app:assembleRelease '-PreactNativeArchitectures=arm64-v8a,x86_64' '-Pandroid.overridePathCheck=true'
    if ($LASTEXITCODE) { throw 'Android build failed. For native path errors use a short ASCII checkout path.' }
    $apk = Resolve-Path 'android\app\build\outputs\apk\release\app-release.apk'
    & "$Sdk\build-tools\36.0.0\apksigner.bat" verify --verbose $apk.Path
    if ($LASTEXITCODE) { throw 'APK signature verification failed.' }
    $permissions = & "$Sdk\build-tools\36.0.0\aapt.exe" dump permissions $apk.Path
    if ($LASTEXITCODE -or !($permissions -match 'android\.permission\.CAMERA') -or
        ($permissions -match 'android\.permission\.(RECORD_AUDIO|SYSTEM_ALERT_WINDOW)') -or
        ([bool]($permissions -match 'android\.permission\.INTERNET') -ne [bool]$CatalogUrl)) {
        throw 'APK permissions do not match selected build. Do not install.'
    }
    Write-Output "Internal preview only: $($apk.Path)"
    Get-FileHash $apk.Path -Algorithm SHA256
} finally {
    foreach ($key in $original.Keys) {
        [Environment]::SetEnvironmentVariable($key, $original[$key])
    }
    Pop-Location
}
