# Install the optional Desktop microphone permission bridge. No collection writes.
[CmdletBinding(SupportsShouldProcess=$true)]
param([string]$AddonsPath = (Join-Path $env:APPDATA 'Anki2\addons21'))
$ErrorActionPreference = 'Stop'
if (-not (Test-Path -LiteralPath $AddonsPath -PathType Container)) {
    throw 'Anki addons21 folder not found; supply -AddonsPath.'
}
$root = (Resolve-Path -LiteralPath $AddonsPath).Path
$source = Join-Path (Split-Path -Parent $PSScriptRoot) 'packages\langcloze_voice\desktop_addon\__init__.py'
$destination = Join-Path $root 'langcloze_voice_desktop'
$file = Join-Path $destination '__init__.py'
if (Test-Path -LiteralPath $destination) {
    $existing = Get-Item -LiteralPath $destination -Force
    if (-not $existing.PSIsContainer -or ($existing.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Unexpected or redirected add-on destination.'
    }
    if (-not (Test-Path -LiteralPath $file) -and (Get-ChildItem -LiteralPath $destination -Force | Select-Object -First 1)) {
        throw 'Existing destination has unrecognized files.'
    }
}
if (Test-Path -LiteralPath $file) {
    if ((Get-Item -LiteralPath $file -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw 'Refusing a redirected add-on file.'
    }
    if ((Get-FileHash -LiteralPath $file).Hash -eq (Get-FileHash -LiteralPath $source).Hash) {
        Write-Output 'Langcloze microphone bridge is already current.'; return
    }
    if (-not (Select-String -LiteralPath $file -SimpleMatch 'Optional Langcloze desktop microphone permission bridge' -Quiet)) {
        throw 'Existing destination contains an unrecognized add-on.'
    }
}
if ($PSCmdlet.ShouldProcess($destination, 'Install optional Langcloze microphone permission bridge')) {
    New-Item -ItemType Directory -Force -Path $destination | Out-Null
    Copy-Item -LiteralPath $source -Destination $file -Force
    if ((Get-FileHash -LiteralPath $file).Hash -ne (Get-FileHash -LiteralPath $source).Hash) {
        throw 'Installed add-on hash did not match.'
    }
    Write-Output 'Installed Langcloze microphone bridge. Restart Anki Desktop.'
}
