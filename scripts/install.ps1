# Installs the npm dependencies the plugins need, using the Node.js and pnpm bundled with DeepSeek Harness.
# Afterwards register the plugin folders as DSH bundles (see README).
$ErrorActionPreference = 'Stop'

$deps = Join-Path $env:USERPROFILE '.dsh\dsh-runtimes\dsh-primary-runtime\dependencies'
$node = Join-Path $deps 'node\bin\node.exe'
$pnpm = Join-Path $deps 'pnpm\bin\pnpm.mjs'
if (-not (Test-Path $node) -or -not (Test-Path $pnpm)) {
    $node = (Get-Command node -ErrorAction SilentlyContinue).Source
    $pnpmCmd = (Get-Command pnpm -ErrorAction SilentlyContinue).Source
    if (-not $node -or -not $pnpmCmd) { throw 'Node.js and pnpm were not found. Start DeepSeek Harness once, or install Node.js and pnpm.' }
    $pnpm = $null
}

$plugins = Join-Path (Split-Path $PSScriptRoot -Parent) 'plugins'
# Folders with their own dependencies (each has a pnpm-lock.yaml).
$targets = @('append-sources', 'graph-view', 'codex-harness\cli')
$env:CI = 'true'   # no interactive prompts

foreach ($t in $targets) {
    $dir = Join-Path $plugins $t
    if (-not (Test-Path (Join-Path $dir 'package.json'))) { Write-Host "skip $t (not found)"; continue }
    Write-Host "== $t"
    # ssh2's optional native speed-up (cpu-features) is not built; ssh2 works without it.
    $pnpmArgs = @('install', '--frozen-lockfile', '--config.strict-dep-builds=false', '--dir', $dir)
    if ($pnpm) { & $node $pnpm @pnpmArgs } else { & pnpm @pnpmArgs }
    if ($LASTEXITCODE -ne 0) { throw "pnpm install failed in $t" }
}
Write-Host ''
Write-Host "Done. Register the folders under $plugins as DSH bundles (README, step 3)."
