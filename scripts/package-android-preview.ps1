# Package only verified build files and their matching guide screenshots.
param(
    [Parameter(Mandatory)][long]$RunId,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-fA-F]{40}$')][string]$ExpectedCommit,
    [switch]$CheckOnly
)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    & "$PSScriptRoot/get-android-preview.ps1" -RunId $RunId -ExpectedCommit $ExpectedCommit -IncludeEvidence
    $source = "build/android-preview/$RunId"
    $package = Get-Content "$source/preview-package.txt" -Raw
    if ($package -notmatch "versionCode='(\d+)'") { throw 'Missing version' }
    $version = $Matches[1]
    $guide = Get-Content ANDROID_PREVIEW.md -Encoding utf8 -Raw
    $hash = (Get-FileHash "$source/calligraphy-preview.apk").Hash
    if (!$guide.Contains("$source/calligraphy-preview.apk") -or
        !$guide.Contains("0.1.$version") -or !$guide.ToUpperInvariant().Contains($hash)) {
        throw 'Update the installation guide for this exact APK before packaging.'
    }
    $files = @('ANDROID_PREVIEW.md','ANDROID_DEVICE.md','ANDROID_GOAL.md','scripts/check-android-device.ps1')
    foreach ($file in 'calligraphy-preview.apk','SHA256SUMS','preview-package.txt','preview-permissions.txt','preview-signature.txt') {
        $files += "$source/$file"
    }
    $files += @(Get-ChildItem $source -File -Filter 'draft-ocr-*.json' | ForEach-Object { "$source/$($_.Name)" })
    foreach ($name in 'draft-reference-restored.png','draft-review-current.png','draft-review-zoom.png') {
        $files += "$source/$name"
    }
    foreach ($doc in @($files | Where-Object { $_.EndsWith('.md') })) {
        $body = Get-Content $doc -Encoding utf8 -Raw
        foreach ($link in [regex]::Matches($body, '\]\((?!https?://)([^)#]+)')) {
            $path = $link.Groups[1].Value
            if ($files -contains $path) { continue }
            if ($path -notmatch "^docs/android-$version/([a-z0-9-]+\.png)$") {
                throw "Unexpected local link: $path"
            }
            $original = "$source/$($Matches[1])"
            if ((Get-FileHash $original).Hash -ne (Get-FileHash $path).Hash) {
                throw "Screenshot differs from build: $path"
            }
            $files += $path
        }
    }
    foreach ($file in $files) {
        if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing file: $file" }
    }
    if ($CheckOnly) { Write-Output "Validated $($files.Count) files for $version"; return }
    $target = "build/MoXi-Android-$version.zip"
    if (Test-Path -LiteralPath $target) { throw "Refusing to replace $target" }
    tar.exe -a -cf $target @files
    if ($LASTEXITCODE) { throw 'Packaging failed' }
    $zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path $target).Path)
    try {
        if ($zip.Entries.Count -ne $files.Count) { throw 'File count differs' }
        foreach ($file in $files) {
            $stream = $zip.GetEntry($file).Open()
            try {
                if ((Get-FileHash -InputStream $stream).Hash -ne (Get-FileHash $file).Hash) {
                    throw "Archive mismatch: $file"
                }
            } finally { $stream.Dispose() }
        }
    } finally { $zip.Dispose() }
    Get-FileHash $target
} finally { Pop-Location }
