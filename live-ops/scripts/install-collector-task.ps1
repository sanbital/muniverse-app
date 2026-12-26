$ErrorActionPreference = 'Stop'
$collectorRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$collectorScript = Join-Path $PSScriptRoot 'independent-collector.mjs'
$nodePath = (Get-Command node -ErrorAction Stop).Source
$taskName = 'Muniverse Live Collector'
$taskUser = [Security.Principal.WindowsIdentity]::GetCurrent().Name
function Quote-Literal([string]$value) { return "'" + $value.Replace("'", "''") + "'" }
$command = '$ErrorActionPreference = ''Stop''; $job = Start-Process -FilePath ' +
    (Quote-Literal $nodePath) + ' -ArgumentList ' + (Quote-Literal ('"' + $collectorScript + '"')) +
    ' -WorkingDirectory ' + (Quote-Literal $collectorRoot) +
    ' -WindowStyle Hidden -Wait -PassThru; exit $job.ExitCode'
$encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($command))
$actionParameters = @{
    Execute = "$env:WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe"
    Argument = "-NoProfile -WindowStyle Hidden -EncodedCommand $encoded"
    WorkingDirectory = $collectorRoot
}
$action = New-ScheduledTaskAction @actionParameters
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $taskUser
$principal = New-ScheduledTaskPrincipal -UserId $taskUser -LogonType Interactive -RunLevel Limited
$settingParameters = @{
    MultipleInstances = 'IgnoreNew'
    ExecutionTimeLimit = [TimeSpan]::Zero
    RestartCount = 999
    RestartInterval = New-TimeSpan -Minutes 1
    StartWhenAvailable = $true
    AllowStartIfOnBatteries = $true
    DontStopIfGoingOnBatteries = $true
}
$settings = New-ScheduledTaskSettingsSet @settingParameters
$taskParameters = @{
    TaskName = $taskName
    Action = $action
    Trigger = $trigger
    Principal = $principal
    Settings = $settings
    Description = 'Collect Muniverse dashboard, voting and paid sales every 60 seconds in the background.'
    Force = $true
}
Register-ScheduledTask @taskParameters | Out-Null
[PSCustomObject]@{ TaskName = $taskName; User = $taskUser; HiddenWindows = $true; PeriodSeconds = 60 } | ConvertTo-Json -Compress

