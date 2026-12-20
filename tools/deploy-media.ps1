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

function Remove-DeploymentFile([string]$path) {
    if (-not [IO.File]::Exists($path)) { return }
    try { [IO.File]::Delete($path) }
    catch { Write-Warning "Could not remove deployment file '$path': $_" }
}

Write-Host "Deploying $Package to: $ankiMedia" -ForegroundColor Cyan
$staged = [System.Collections.Generic.List[object]]::new()
$unchanged = 0
$sourceHashes = @{}
$complete = $false
try {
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

        # Stage all changes on the target volume before replacing any installed asset.
        $temporary = Join-Path $ankiMedia ('.anki-deploy-' + [guid]::NewGuid().ToString('N') + '.tmp')
        $staged.Add([pscustomobject]@{
            Item = $item
            Temporary = $temporary
            Backup = "$temporary.bak"
            Published = $null
        })
        [IO.File]::Copy($item.Source, $temporary)
    }

    foreach ($change in $staged) {
        $destination = $change.Item.Destination
        if ([IO.File]::Exists($destination)) {
            [IO.File]::Replace($change.Temporary, $destination, $change.Backup)
            $change.Published = 'replaced'
        } else {
            [IO.File]::Move($change.Temporary, $destination)
            $change.Published = 'added'
        }
    }
    $complete = $true
} catch {
    $deploymentError = $_
    $rollbackErrors = @(
        for ($i = $staged.Count - 1; $i -ge 0; $i--) {
            $change = $staged[$i]
            $destination = $change.Item.Destination
            try {
                if ([IO.File]::Exists($change.Backup)) {
                    if ([IO.File]::Exists($destination)) {
                        [IO.File]::Replace($change.Backup, $destination, [NullString]::Value)
                    } else {
                        [IO.File]::Move($change.Backup, $destination)
                    }
                } elseif ($change.Published -eq 'added') {
                    [IO.File]::Delete($destination)
                } elseif ($change.Published -eq 'replaced') {
                    throw 'The original backup is missing.'
                }
            } catch {
                "Could not restore '$destination' (backup if present: '$($change.Backup)'): $_"
            }
        }
    )
    if ($rollbackErrors.Count) {
        throw "Deployment failed: $deploymentError. Rollback incomplete: $($rollbackErrors -join '; ')"
    }
    throw
} finally {
    foreach ($change in $staged) {
        Remove-DeploymentFile $change.Temporary
        if ($complete) { Remove-DeploymentFile $change.Backup }
    }
}

foreach ($change in $staged) { Write-Host "  Updated $($change.Item.Name)" }
Write-Host "Done: $($staged.Count) updated, $unchanged unchanged." -ForegroundColor Green
if ($staged.Count) { Write-Host 'Restart the Anki previewer or sync devices to pick up the changes.' }
