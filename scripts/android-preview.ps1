param(
    [switch]$CheckOnly,
    [string]$Sdk = $env:ANDROID_HOME
)

$ErrorActionPreference = 'Stop'
if (!$Sdk) { $Sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$mobile = Join-Path $PSScriptRoot '..\apps\mobile'
$adb = Join-Path $Sdk 'platform-tools\adb.exe'
$missing = @()
foreach ($part in 'platform-tools\adb.exe', 'platforms\android-36\android.jar', 'build-tools\36.0.0\apksigner.bat', 'ndk\27.1.12297006\source.properties') {
    if (!(Test-Path -LiteralPath (Join-Path $Sdk $part))) { $missing += $part }
}
if (Test-Path -LiteralPath $adb) {
    & $adb devices -l
    if ($LASTEXITCODE) { throw 'ADB device check failed.' }
}
if ($missing.Count) {
    throw "Open Android Studio > SDK Manager. Missing under ${Sdk}: $($missing -join ', ')"
}
if (!$env:JAVA_HOME) { $env:JAVA_HOME = "$env:ProgramFiles\Android\Android Studio\jbr" }
if (!(Test-Path "$env:JAVA_HOME\bin\java.exe")) { throw 'Set JAVA_HOME to a JDK (17 or 21).' }
if (!(Test-Path "$mobile\node_modules\expo")) { throw 'Run pnpm install --frozen-lockfile first.' }
if ($CheckOnly) { return }

$env:ANDROID_HOME = $env:ANDROID_SDK_ROOT = $Sdk
$env:NODE_ENV = 'production'
Push-Location $mobile
try {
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
    Write-Output "Internal preview only: $($apk.Path)"
    Get-FileHash $apk.Path -Algorithm SHA256
} finally {
    Pop-Location
}
