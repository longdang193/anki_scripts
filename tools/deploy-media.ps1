# Unified deployment script for all Anki card types (Windows PowerShell)
# Usage: .\tools\deploy-media.ps1 [gv|sa2|wavesurfer|all]
#   gv         - Deploy german_vocab package only
#   sa2        - Deploy speaking_a2 package only
#   wavesurfer - Deploy wavesurfer_anki package only
#   all        - Deploy all packages (default)

param(
    [string]$Package = "all"
)

# Edit this path or set $env:ANKI_MEDIA_PATH or $env:ANKI_MEDIA before running
$ankiMedia = $null

if ($env:ANKI_MEDIA_PATH) {
    $ankiMedia = $env:ANKI_MEDIA_PATH
} elseif ($env:ANKI_MEDIA) {
    $ankiMedia = $env:ANKI_MEDIA
} else {
    # Auto-detect common locations
    $possiblePaths = @(
        "$env:USERPROFILE\AppData\Roaming\Anki2\User 1\collection.media",
        "$env:LOCALAPPDATA\Anki2\User 1\collection.media"
    )
    
    foreach ($path in $possiblePaths) {
        if (Test-Path $path) {
            $ankiMedia = $path
            break
        }
    }
}

if (-not $ankiMedia -or -not (Test-Path $ankiMedia)) {
    Write-Host "Could not auto-detect Anki media folder." -ForegroundColor Red
    Write-Host "Set `$env:ANKI_MEDIA or `$env:ANKI_MEDIA_PATH, e.g.:"
    Write-Host "  `$env:ANKI_MEDIA = 'C:\path\to\collection.media'; .\tools\deploy-media.ps1"
    exit 1
}

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $scriptDir

# Load configuration from deploy-config.json
$configFile = Join-Path $scriptDir "deploy-config.json"
if (-not (Test-Path $configFile)) {
    Write-Host "Error: Configuration file not found: $configFile" -ForegroundColor Red
    exit 1
}

$config = Get-Content $configFile | ConvertFrom-Json

# --- Matching bundle generation (TF integration) ---
# Generate packages/matching/_matching_front_bundle.js from packages/matching/front.decoded.js
# so Anki can load it as a normal media JS file.
try {
    $matchingDecoded = Join-Path $root "packages\matching\front.decoded.js"
    $matchingBundleOut = Join-Path $root "packages\matching\_matching_front_bundle.js"

    if (Test-Path $matchingDecoded) {
        $decodedJs = Get-Content -Raw -Encoding UTF8 $matchingDecoded
        $header = @"
// Auto-generated for Anki media.
// Source: packages/matching/front.decoded.js
//
// This file is intentionally a raw JS bundle that exposes window.Matching.mount.
// Do not edit directly; edit packages/matching/front.decoded.js instead.

"@
        Set-Content -Path $matchingBundleOut -Value ($header + $decodedJs) -Encoding UTF8
    } else {
        Write-Host "Warning: missing matching decoded bundle: $matchingDecoded" -ForegroundColor Yellow
    }
} catch {
    Write-Host "Warning: failed to generate matching bundle: $_" -ForegroundColor Yellow
}

Write-Host "Deploying to: $ankiMedia" -ForegroundColor Green
Write-Host "Package: $Package" -ForegroundColor Green
Write-Host ""

# Deploy shared scripts (always deployed)
Write-Host "Deploying shared scripts..." -ForegroundColor Cyan
$sharedScripts = $config.sharedScripts.PSObject.Properties

foreach ($prop in $sharedScripts) {
    $relPath = $prop.Name
    $destName = $prop.Value
    
    # Convert forward slashes to backslashes for Windows paths
    $relPath = $relPath -replace '/', '\'
    $src = Join-Path $root $relPath
    $dest = Join-Path $ankiMedia $destName
    
    if (-not (Test-Path $src)) {
        Write-Host "Warning: missing source file $src" -ForegroundColor Yellow
        continue
    }
    
    Copy-Item -Path $src -Destination $dest -Force
    Write-Host "  Copied $(Split-Path -Leaf $src) -> $destName" -ForegroundColor Gray
}

# Deploy shared styles (always deployed)
Write-Host ""
Write-Host "Deploying shared styles..." -ForegroundColor Cyan
$sharedStyles = $config.sharedStyles.PSObject.Properties

foreach ($prop in $sharedStyles) {
    $relPath = $prop.Name
    $destName = $prop.Value
    
    # Convert forward slashes to backslashes for Windows paths
    $relPath = $relPath -replace '/', '\'
    $src = Join-Path $root $relPath
    $dest = Join-Path $ankiMedia $destName
    
    if (-not (Test-Path $src)) {
        Write-Host "Warning: missing source file $src" -ForegroundColor Yellow
        continue
    }
    
    Copy-Item -Path $src -Destination $dest -Force
    Write-Host "  Copied $(Split-Path -Leaf $src) -> $destName" -ForegroundColor Gray
}

# Deploy shared data files (always deployed)
if ($config.sharedData) {
    Write-Host ""
    Write-Host "Deploying shared data files..." -ForegroundColor Cyan
    $sharedData = $config.sharedData.PSObject.Properties

    foreach ($prop in $sharedData) {
        $relPath = $prop.Name
        $destName = $prop.Value
        
        # Convert forward slashes to backslashes for Windows paths
        $relPath = $relPath -replace '/', '\'
        $src = Join-Path $root $relPath
        $dest = Join-Path $ankiMedia $destName
        
        if (-not (Test-Path $src)) {
            Write-Host "Warning: missing source file $src" -ForegroundColor Yellow
            continue
        }
        
        Copy-Item -Path $src -Destination $dest -Force
        Write-Host "  Copied $(Split-Path -Leaf $src) -> $destName" -ForegroundColor Gray
    }
}

# Deploy package-specific files
$packages = $config.packages.PSObject.Properties

# Determine which packages to deploy
if ($Package -eq "all") {
    $packagesToDeploy = $packages | ForEach-Object { $_.Name }
} else {
    $packagesToDeploy = @($Package)
}

$pkgNameMap = @{
    "gv" = "german_vocab"
    "sa2" = "speaking_a2"
    "ls2" = "listening_2"
    "wavesurfer" = "wavesurfer_anki"
}

foreach ($pkgKey in $packagesToDeploy) {
    if (-not $config.packages.$pkgKey) {
        continue
    }
    
    $pkgConfig = $config.packages.$pkgKey
    
    # Deploy styles
    if ($pkgConfig.styles) {
        $pkgDisplayName = $pkgNameMap[$pkgKey]
        if (-not $pkgDisplayName) {
            $pkgDisplayName = $pkgKey
        }
        Write-Host ""
        Write-Host "Deploying $pkgDisplayName styles..." -ForegroundColor Cyan
        
        $styles = $pkgConfig.styles.PSObject.Properties
        foreach ($prop in $styles) {
            $relPath = $prop.Name
            $destName = $prop.Value
            
            # Convert forward slashes to backslashes for Windows paths
            $relPath = $relPath -replace '/', '\'
            $src = Join-Path $root $relPath
            $dest = Join-Path $ankiMedia $destName
            
            if (-not (Test-Path $src)) {
                Write-Host "Warning: missing source file $src" -ForegroundColor Yellow
                continue
            }
            
            Copy-Item -Path $src -Destination $dest -Force
            Write-Host "  Copied $(Split-Path -Leaf $src) -> $destName" -ForegroundColor Gray
        }
    }
    
    # Deploy scripts
    if ($pkgConfig.scripts) {
        $pkgDisplayName = $pkgNameMap[$pkgKey]
        if (-not $pkgDisplayName) {
            $pkgDisplayName = $pkgKey
        }
        Write-Host ""
        Write-Host "Deploying $pkgDisplayName package..." -ForegroundColor Cyan
        
        $scripts = $pkgConfig.scripts.PSObject.Properties
        foreach ($prop in $scripts) {
            $relPath = $prop.Name
            $destName = $prop.Value
            
            # Convert forward slashes to backslashes for Windows paths
            $relPath = $relPath -replace '/', '\'
            $src = Join-Path $root $relPath
            $dest = Join-Path $ankiMedia $destName
            
            if (-not (Test-Path $src)) {
                Write-Host "Warning: missing source file $src" -ForegroundColor Yellow
                continue
            }
            
            Copy-Item -Path $src -Destination $dest -Force
            Write-Host "  Copied $(Split-Path -Leaf $src) -> $destName" -ForegroundColor Gray
        }
    }
}

Write-Host ""
Write-Host "Done. Restart the Anki previewer or sync devices to pick up the changes." -ForegroundColor Green

