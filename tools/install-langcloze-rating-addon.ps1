# Install the optional Desktop bridge after reviewing the source. Never touches
# collection data or the Custom Scheduling hook. Run from repo root; use -WhatIf.
[CmdletBinding(SupportsShouldProcess=$true)]
param([string]$AddonsPath = (Join-Path $env:APPDATA 'Anki2\addons21'))
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $AddonsPath -PathType Container)) {
    throw 'Anki addons21 folder not found; supply -AddonsPath for your installation.'
}
$root = (Resolve-Path -LiteralPath $AddonsPath).Path
$source = Join-Path (Split-Path -Parent $PSScriptRoot) 'packages\adaptive_review\langcloze_rating_addon\__init__.py'
$destination = Join-Path $root 'langcloze_rating_addon'
$file = Join-Path $destination '__init__.py'
if (Test-Path -LiteralPath $destination) {
    $existing = Get-Item -LiteralPath $destination -Force
    if (-not $existing.PSIsContainer -or ($existing.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Refusing an unexpected or redirected add-on destination.'
    }
    if (-not (Test-Path -LiteralPath $file) -and (Get-ChildItem -LiteralPath $destination -Force | Select-Object -First 1)) {
        throw 'Existing destination contains unrecognized files; no files were changed.'
    }
}
if ((Test-Path -LiteralPath $file) -and ((Get-Item -LiteralPath $file -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Refusing a redirected add-on file.'
}
if (Test-Path -LiteralPath $file) {
    if ((Get-FileHash -LiteralPath $file).Hash -eq (Get-FileHash -LiteralPath $source).Hash) {
        Write-Output 'Langcloze rating bridge is already current.'; return
    }
    if (-not (Select-String -LiteralPath $file -SimpleMatch 'Langcloze rating bridge: only custom_data' -Quiet)) {
        throw 'Existing destination has an unrecognized add-on; no files were changed.'
    }
}
if ($PSCmdlet.ShouldProcess($destination, 'Install/update the optional Langcloze rating bridge')) {
    New-Item -ItemType Directory -Force -Path $destination | Out-Null
    Copy-Item -LiteralPath $source -Destination $file -Force
    if ((Get-FileHash -LiteralPath $file).Hash -ne (Get-FileHash -LiteralPath $source).Hash) {
        throw 'Installed add-on hash did not match; retry before restarting Anki.'
    }
    Write-Output 'Installed Langcloze rating bridge. Restart Anki Desktop.'
}
