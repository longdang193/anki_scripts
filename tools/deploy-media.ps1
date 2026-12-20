# Windows PowerShell deployment for Anki media. Package names come from deploy-config.json.
param([string]$Package = "all")

$ErrorActionPreference = 'Stop'
$config = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'deploy-config.json') -Raw | ConvertFrom-Json
$root = Split-Path -Parent $PSScriptRoot

# Resolve the complete package selection before doing any work in the media folder.
$pending = [System.Collections.Generic.Queue[string]]::new()
$selected = [System.Collections.Generic.List[string]]::new()
if ($Package -eq 'all') {
    foreach ($entry in $config.packages.PSObject.Properties) { $pending.Enqueue($entry.Name) }
} else {
    $pending.Enqueue($Package)
}
while ($pending.Count -gt 0) {
    $key = $pending.Dequeue()
    if ($selected -contains $key) { continue }
    if (-not $config.packages.PSObject.Properties[$key]) {
        throw "Unknown deployment package '$key'."
    }
    $selected.Add($key)
    foreach ($dependency in $config.packageDependencies.$key) { $pending.Enqueue($dependency) }
}

$ankiMedia = $env:ANKI_MEDIA_PATH
if (-not $ankiMedia) { $ankiMedia = $env:ANKI_MEDIA }
if (-not $ankiMedia) {
    $ankiMedia = @(
        "$env:USERPROFILE\AppData\Roaming\Anki2\User 1\collection.media"
        "$env:LOCALAPPDATA\Anki2\User 1\collection.media"
    ) | Where-Object { Test-Path -LiteralPath $_ -PathType Container } | Select-Object -First 1
}
if (-not $ankiMedia -or -not (Test-Path -LiteralPath $ankiMedia -PathType Container)) {
    throw 'Anki media folder not found. Set ANKI_MEDIA_PATH or ANKI_MEDIA to an existing folder.'
}
$ankiMedia = (Get-Item -LiteralPath $ankiMedia).FullName

$plan = [System.Collections.Generic.List[object]]::new()
$destinations = @{}
function Add-Copies($entries) {
    if (-not $entries) { return }
    foreach ($entry in $entries.PSObject.Properties) {
        $source = Join-Path $root ($entry.Name -replace '/', '\')
        if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
            throw "Deployment configuration references missing source file: $($entry.Name)"
        }
        foreach ($name in @($entry.Value)) {
            if ($name -isnot [string] -or -not $name.StartsWith('_') -or
                $name.IndexOfAny([IO.Path]::GetInvalidFileNameChars()) -ge 0 -or
                $name.EndsWith('.') -or $name.EndsWith(' ')) {
                throw "Invalid media filename '$name' for $($entry.Name)."
            }
            if ($destinations.ContainsKey($name)) {
                if ($destinations[$name] -ceq $source) { continue }
                throw "Conflicting deployment sources for '$name': $($destinations[$name]) and $source"
            }
            $destination = Join-Path $ankiMedia $name
            if (Test-Path -LiteralPath $destination -PathType Container) {
                throw "Media destination is a directory: $destination"
            }
            $destinations[$name] = $source
            $plan.Add([pscustomobject]@{ Source = $source; Destination = $destination; Name = $name })
        }
    }
}

foreach ($section in @('sharedScripts', 'sharedScriptAliases', 'sharedDataAliases', 'sharedStyles', 'sharedData')) {
    Add-Copies $config.$section
}
foreach ($key in $selected) {
    Add-Copies $config.packages.$key.styles
    Add-Copies $config.packages.$key.scripts
}

function Get-ContentHash([string]$path) {
    $stream = [IO.File]::OpenRead($path)
    try {
        $algorithm = [Security.Cryptography.SHA256]::Create()
        try {
            return [Convert]::ToBase64String($algorithm.ComputeHash($stream))
        } finally {
            $algorithm.Dispose()
        }
    } finally {
        $stream.Dispose()
    }
}

Write-Host "Deploying $Package to: $ankiMedia" -ForegroundColor Cyan
$copied = 0
$unchanged = 0
$sourceHashes = @{}
foreach ($item in $plan) {
    if (Test-Path -LiteralPath $item.Destination -PathType Leaf) {
        if ((Get-Item -LiteralPath $item.Source).Length -eq (Get-Item -LiteralPath $item.Destination).Length) {
            if (-not $sourceHashes.ContainsKey($item.Source)) {
                $sourceHashes[$item.Source] = (Get-ContentHash $item.Source)
            }
            if ($sourceHashes[$item.Source] -ceq (Get-ContentHash $item.Destination)) {
                $unchanged++
                continue
            }
        }
    }

    # Stage beside the target so a failed copy cannot truncate the installed file.
    $temporary = Join-Path $ankiMedia ('.anki-deploy-' + [guid]::NewGuid().ToString('N') + '.tmp')
    try {
        [IO.File]::Copy($item.Source, $temporary)
        if ([IO.File]::Exists($item.Destination)) {
            [IO.File]::Replace($temporary, $item.Destination, [NullString]::Value)
        } else {
            [IO.File]::Move($temporary, $item.Destination)
        }
    } finally {
        if ([IO.File]::Exists($temporary)) { [IO.File]::Delete($temporary) }
    }
    $copied++
    Write-Host "  Updated $($item.Name)"
}
Write-Host "Done: $copied updated, $unchanged unchanged." -ForegroundColor Green
if ($copied) { Write-Host 'Restart the Anki previewer or sync devices to pick up the changes.' }

