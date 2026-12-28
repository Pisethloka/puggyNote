param(
  [Parameter(Mandatory = $true)]
  [string]$Version,
  [Parameter(Mandatory = $true)]
  [string[]]$Notes,
  [string]$KeystorePath = "$env:USERPROFILE\.android\debug.keystore",
  [string]$KeystorePass = "android",
  [string]$KeyAlias = "androiddebugkey"
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

$NdkDir = Get-ChildItem "$env:ANDROID_HOME\ndk" -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
if (-not $NdkDir) {
  throw "Android NDK not found under $env:ANDROID_HOME\ndk"
}
$env:NDK_HOME = $NdkDir.FullName

Write-Host "Building puggyNote Android v$Version (arm64)..."
npx --yes @tauri-apps/cli android build --apk --target aarch64

$UnsignedApk = Join-Path $RepoRoot "src-tauri\gen\android\app\build\outputs\apk\universal\release\app-universal-release-unsigned.apk"
if (-not (Test-Path $UnsignedApk)) {
  $UnsignedApk = Join-Path $RepoRoot "src-tauri\gen\android\app\build\outputs\apk\arm64\release\app-arm64-release-unsigned.apk"
}
if (-not (Test-Path $UnsignedApk)) {
  throw "Unsigned release APK not found."
}

$BuildTools = Get-ChildItem "$env:ANDROID_HOME\build-tools" -Directory | Sort-Object Name -Descending | Select-Object -First 1
$ZipAlign = Join-Path $BuildTools.FullName "zipalign.exe"
$ApkSigner = Join-Path $BuildTools.FullName "apksigner.bat"

New-Item -ItemType Directory -Force (Join-Path $RepoRoot "release") | Out-Null
New-Item -ItemType Directory -Force (Join-Path $RepoRoot "updates") | Out-Null

$ApkName = "puggyNote_${Version}_arm64.apk"
$AlignedApk = Join-Path $env:TEMP "puggynote-aligned-$Version.apk"
$OutApk = Join-Path $RepoRoot "release\$ApkName"

& $ZipAlign -f -p 4 $UnsignedApk $AlignedApk
& $ApkSigner sign --ks $KeystorePath --ks-pass "pass:$KeystorePass" --ks-key-alias $KeyAlias --key-pass "pass:$KeystorePass" --out $OutApk $AlignedApk
& $ApkSigner verify --print-certs $OutApk
Remove-Item -Force $AlignedApk -ErrorAction SilentlyContinue

$ApkSha256 = (Get-FileHash -Algorithm SHA256 $OutApk).Hash.ToLowerInvariant()
$PubDate = [DateTime]::UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ")
$Manifest = [ordered]@{
  version = $Version
  pubDate = $PubDate
  sha256 = $ApkSha256
  notes = $Notes
  downloadUrl = "https://github.com/Pisethloka/puggyNote/releases/download/mobile-v$Version/$ApkName"
  releaseUrl = "https://github.com/Pisethloka/puggyNote/releases/tag/mobile-v$Version"
}

$ManifestPath = Join-Path $RepoRoot "updates\android-latest.json"
$ManifestJson = $Manifest | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText($ManifestPath, $ManifestJson + "`n", [System.Text.UTF8Encoding]::new($false))

Write-Host "Built and signed $OutApk and updated $ManifestPath."
Write-Host "Next steps:"
Write-Host "  1. Commit and push updates\android-latest.json on branch mobile."
Write-Host "  2. Run:"
Write-Host "     gh release create mobile-v$Version release\$ApkName --target mobile --latest=false --title `"puggyNote Android v$Version`" --notes `"$($Notes -join ' ')`""
