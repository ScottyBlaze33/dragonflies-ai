# Sync Dragonflies AI web app into Android WebView assets (strictly excluding .env, data/, and dev files)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$wwwDest = Join-Path $PSScriptRoot 'app\src\main\assets\www'

if (Test-Path $wwwDest) {
  Remove-Item -Recurse -Force $wwwDest
}
New-Item -ItemType Directory -Force -Path $wwwDest | Out-Null

foreach ($file in @('index.html', 'manifest.json')) {
  $src = Join-Path $projectRoot $file
  if (Test-Path $src) {
    Copy-Item -Path $src -Destination (Join-Path $wwwDest $file) -Force
  }
}

foreach ($dir in @('css', 'js', 'assets')) {
  $srcDir = Join-Path $projectRoot $dir
  if (Test-Path $srcDir) {
    Copy-Item -Path $srcDir -Destination (Join-Path $wwwDest $dir) -Recurse -Force
  }
}

$count = (Get-ChildItem -Path $wwwDest -Recurse -File).Count
Write-Output "Synced $count web files into $wwwDest (secrets excluded)."
