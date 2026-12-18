# Builds the public copy of this repository in a separate folder: tracked files only, the internal
# README replaced by README.public.md, and a scan that refuses to continue while internal markers remain.
# The output folder is a plain directory; commit and push it to the public remote yourself.
#
#   powershell -ExecutionPolicy Bypass -File scripts\export-public.ps1 -Out <folder> [-Markers 'a|b|c']
param(
    [Parameter(Mandatory = $true)][string]$Out,
    # Regular expression of strings that must not appear in the public copy (internal hosts, user names, ...).
    [string]$Markers = ''
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent

if (Test-Path $Out) {
    $existing = Get-ChildItem $Out -Force | Where-Object { $_.Name -ne '.git' }
    $existing | Remove-Item -Recurse -Force
} else {
    New-Item -ItemType Directory -Path $Out | Out-Null
}

$files = git -C $repo ls-files
foreach ($f in $files) {
    if ($f -eq 'README.md' -or $f -eq 'README.public.md') { continue }
    $src = Join-Path $repo $f
    $dst = Join-Path $Out $f
    New-Item -ItemType Directory -Path (Split-Path $dst -Parent) -Force | Out-Null
    Copy-Item -LiteralPath $src -Destination $dst
}
Copy-Item -LiteralPath (Join-Path $repo 'README.public.md') -Destination (Join-Path $Out 'README.md')

if ($Markers) {
    $hits = Get-ChildItem $Out -Recurse -File -Force |
        Where-Object { $_.FullName -notmatch '\\\.git\\' -and $_.Length -lt 20MB -and $_.Extension -notin '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.woff', '.woff2', '.ttf' } |
        Select-String -Pattern $Markers -List
    if ($hits) {
        $hits | ForEach-Object { Write-Host ("internal marker: {0}:{1}" -f $_.Path.Substring($Out.Length + 1), $_.LineNumber) }
        throw 'Internal markers found in the public copy. Fix them before publishing.'
    }
}
Write-Host ("Public copy ready in {0} ({1} files)." -f $Out, $files.Count)
