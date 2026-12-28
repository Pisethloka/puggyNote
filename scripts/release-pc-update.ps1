param(
  [Parameter(Mandatory = $true)]
  [string]$Version,
  [Parameter(Mandatory = $true)]
  [string]$Notes,
  [string]$KeyPath = "$env:USERPROFILE\.tauri\puggynote.key",
  [string]$Password = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

if (-not (Test-Path $KeyPath)) {
  throw "Signing key not found at $KeyPath"
}

$env:TAURI_SIGNING_PRIVATE_KEY = (Get-Content -Raw $KeyPath)
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = $Password

Write-Host "Building signed puggyNote PC v$Version..."
npx --yes @tauri-apps/cli build

$InstallerName = "puggyNote_${Version}_x64-setup.exe"
$InstallerSrc = Join-Path $RepoRoot "src-tauri\target\release\bundle\nsis\$InstallerName"
$SigSrc = "$InstallerSrc.sig"
$ExeSrc = Join-Path $RepoRoot "src-tauri\target\release\puggyNote.exe"

if (-not (Test-Path $InstallerSrc)) { throw "Missing installer: $InstallerSrc" }
if (-not (Test-Path $SigSrc)) { throw "Missing signature: $SigSrc" }

$SigText = (Get-Content -Raw $SigSrc).Trim()
if ([string]::IsNullOrWhiteSpace($SigText)) { throw "Empty signature file: $SigSrc" }

Stop-Process -Name "puggyNote" -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 600

New-Item -ItemType Directory -Force (Join-Path $RepoRoot "release") | Out-Null
New-Item -ItemType Directory -Force (Join-Path $RepoRoot "updates") | Out-Null

Copy-Item -Force $ExeSrc (Join-Path $RepoRoot "release\puggyNote.exe")
Copy-Item -Force $InstallerSrc (Join-Path $RepoRoot "release\$InstallerName")

$PubDate = [DateTime]::UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ")
$Manifest = [ordered]@{
  version = $Version
  notes = $Notes
  pub_date = $PubDate
  platforms = [ordered]@{
    "windows-x86_64" = [ordered]@{
      signature = $SigText
      url = "https://github.com/Pisethloka/puggyNote/releases/download/v$Version/$InstallerName"
    }
  }
}

$ManifestPath = Join-Path $RepoRoot "updates\pc-latest.json"
$ManifestJson = $Manifest | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText($ManifestPath, $ManifestJson + "`n", [System.Text.UTF8Encoding]::new($false))

Write-Host "Updated $ManifestPath and release\ binaries."
Write-Host "Next steps:"
Write-Host "  1. Commit and push updates\pc-latest.json and release\ on branch production."
Write-Host "  2. Run:"
Write-Host "     gh release create v$Version release\$InstallerName release\puggyNote.exe --target production --title `"puggyNote PC v$Version`" --notes `"$Notes`""
