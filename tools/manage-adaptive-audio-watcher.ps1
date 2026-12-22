[CmdletBinding(SupportsShouldProcess=$true)]
param(
    [ValidateSet('Install','Remove','Status')]
    [string]$Action = 'Status',
    [string]$Python = ''
)
$ErrorActionPreference = 'Stop'
$TaskName = 'Anki Scripts - Adaptive WORD Audio'
if ($Action -eq 'Status') {
    Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue |
        Select-Object TaskName, State, Actions
    return
}
if ($Action -eq 'Remove') {
    $Existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($Existing -and $PSCmdlet.ShouldProcess($TaskName, 'Stop and unregister watcher')) {
        if ($Existing.State -eq 'Running') { Stop-ScheduledTask -TaskName $TaskName }
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    }
    return
}
if (-not $Python) {
    $Python = (Get-Command python.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
}
$Python = (Resolve-Path -LiteralPath $Python).Path
# pythonw avoids opening a console on every Windows login. The task status
# remains available via -Action Status; use the documented foreground command
# to troubleshoot index refresh errors.
$Pythonw = Join-Path (Split-Path -Parent $Python) 'pythonw.exe'
if (-not (Test-Path -LiteralPath $Pythonw -PathType Leaf)) {
    throw 'Select an installed Windows Python interpreter (pythonw.exe required).'
}
$Watcher = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'sync_adaptive_word_audio.py')).Path
$UserId = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$TaskAction = New-ScheduledTaskAction -Execute $Pythonw -Argument ('"{0}" --apply --watch' -f $Watcher) -WorkingDirectory $PSScriptRoot
$Trigger = New-ScheduledTaskTrigger -AtLogOn -User $UserId
$Principal = New-ScheduledTaskPrincipal -UserId $UserId -LogonType Interactive -RunLevel Limited
$Settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable
if ($PSCmdlet.ShouldProcess($TaskName, 'Register and start current-user watcher at login')) {
    # Reinstallation replaces only this named task and starts its new action.
    $Existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($Existing -and $Existing.State -eq 'Running') {
        Stop-ScheduledTask -TaskName $TaskName
    }
    Register-ScheduledTask -TaskName $TaskName -Action $TaskAction -Trigger $Trigger -Principal $Principal -Settings $Settings -Force | Out-Null
    Start-ScheduledTask -TaskName $TaskName
}

