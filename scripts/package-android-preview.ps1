# Package only verified build files and their matching guide screenshots.
param(
    [Parameter(Mandatory)][long]$RunId,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-fA-F]{40}$')][string]$ExpectedCommit,
    [switch]$CheckOnly,
    [ValidatePattern('^https://[a-zA-Z0-9.-]+(:[0-9]+)?/api/v1/?$')][string]$ExpectedCatalog
)
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
    $mode = @{}
    if ($ExpectedCatalog) { $mode.ExpectedCatalog = $ExpectedCatalog }
    & "$PSScriptRoot/get-android-preview.ps1" -RunId $RunId -ExpectedCommit $ExpectedCommit -IncludeEvidence @mode
    $source = "build/android-preview/$RunId"
    $package = Get-Content "$source/preview-package.txt" -Raw
    if ($package -notmatch "versionCode='(\d+)'") { throw 'Missing version' }
    $version = $Matches[1]
    $guidePath = if ([int]$version -ge 126) { "ANDROID_PREVIEW_$version.md" } else { 'ANDROID_PREVIEW.md' }
    $guide = Get-Content $guidePath -Encoding utf8 -Raw
    $hash = (Get-FileHash "$source/calligraphy-preview.apk").Hash
    if (!$guide.Contains("$source/calligraphy-preview.apk") -or
        !$guide.Contains("0.1.$version") -or !$guide.ToUpperInvariant().Contains($hash)) {
        throw 'Update the installation guide for this exact APK before packaging.'
    }
    $files = @($guidePath,'ANDROID_DEVICE.md','scripts/check-android-device.ps1')
    if ($guidePath -eq 'ANDROID_PREVIEW.md') { $files += 'ANDROID_GOAL.md' }
    if ($ExpectedCatalog) {
        if (!$guide.Contains($ExpectedCatalog) -or !$guide.Contains('android.permission.INTERNET')) {
            throw 'Guide must disclose network permission and catalog endpoint.'
        }
        $files += "$source/preview-catalog.txt"
    }
    foreach ($file in 'calligraphy-preview.apk','SHA256SUMS','preview-package.txt','preview-permissions.txt','preview-signature.txt') {
        $files += "$source/$file"
    }
    $cases = @{
        liang2 = @('2023.162.2','永','梁启超《对联书法》')
        wen = @('1998.169','水','文徵明《赐锦诗》')
        song = @('1961.421.2','水','宋理宗《王維詩》')
    }
    if ([int]$version -ge 114) { $cases['song-white'] = $cases.song }
    foreach ($case in $cases.Keys) {
        $path = "$source/draft-ocr-$case.json"
        $report = Get-Content -LiteralPath $path -Encoding utf8 -Raw | ConvertFrom-Json
        $id, $char, $work = $cases[$case]
        if ($report.source -ne $id -or $report.expected -ne $char -or
            $report.outcome -ne 'correct' -or $report.candidate -ne $char -or
            $report.method -notin 'shape','ocr' -or
            $null -eq $report.difference -or $report.difference -lt 0 -or $report.difference -ge 15 -or
            ($report.method -eq 'shape' -and $report.matchedWork -ne $work)) {
            throw "Unexpected museum match report: $path"
        }
        $files += $path
    }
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
    if ([int]$version -ge 119) {
        $screens = @(
            'phrase-water','phrase-return','rare-search','song-square','song-practice',
            'song-return','lookup-restored','source-restored','wen-tian','camera-denied',
            'grid-restored','practice-again','review-zoom','version','ocr-water',
            'matched-song-white','ocr-song-white','water','empty-search','library',
            'unfavorite-restored','ocr-prompts','measured-water','ocr-liang2',
            'ocr-song','ocr-wen','matched-song'
        )
        if ([int]$version -ge 129) {
            $screens += @('compact-home','compact-water','scroll-restored')
        }
        if ([int]$version -ge 126) {
            $screens += @('calendar','daily-restored','gallery','gallery-filtered','lookup-before','practice-list','resume-home','scroll-focus','scroll-zoom','water-pair-zoom','album')
        }
        $required = @('emulator-home.png') + @($screens | ForEach-Object { "draft-$_.png" })
        foreach ($name in $required) {
            if ($files -notcontains "docs/android-$version/$name") {
                throw "Guide does not link to required screenshot: $name"
            }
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
