$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq "AsTask" -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq "IAsyncOperation``1"
})[0]

function Await-WinRt($WinRtTask, $ResultType) {
  $netTask = $asTask.MakeGenericMethod($ResultType).Invoke($null, @($WinRtTask))
  $netTask.Wait(4000) | Out-Null
  if (-not $netTask.IsCompleted) { throw "timeout" }
  return $netTask.Result
}

$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]

function Get-MediaSessions($manager) {
  $list = $manager.GetSessions()
  $items = @()
  for ($i = 0; $i -lt $list.Count; $i++) { $items += $list[$i] }
  return $items
}

function Get-BraveTitles {
  @(Get-Process -Name brave -ErrorAction SilentlyContinue |
    Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } |
    ForEach-Object { $_.MainWindowTitle })
}

$manager = Await-WinRt ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$titles = Get-BraveTitles
$action = if ($env:AIEX_YOUTUBE_ACTION -eq "play") { "play" } else { "pause" }
$done = 0
$already = 0

foreach ($session in (Get-MediaSessions $manager)) {
  $app = [string]$session.SourceAppUserModelId
  $props = $null
  try {
    $props = Await-WinRt ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
  } catch {
    $props = $null
  }
  $title = if ($props) { [string]$props.Title } else { "" }
  $fromBrave = $app -match "brave"
  if (-not $fromBrave -and $title) {
    foreach ($window in $titles) {
      if ($window.IndexOf($title, [StringComparison]::OrdinalIgnoreCase) -ge 0) { $fromBrave = $true }
    }
  }
  if (-not $fromBrave) { continue }

  $status = [string]$session.GetPlaybackInfo().PlaybackStatus
  if ($action -eq "play") {
    if ($status -eq "Paused") {
      $ok = Await-WinRt ($session.TryPlayAsync()) ([bool])
      if ($ok) { $done++ }
    } elseif ($status -eq "Playing") {
      $already++
    }
  } elseif ($status -eq "Playing") {
    $ok = Await-WinRt ($session.TryPauseAsync()) ([bool])
    if ($ok) { $done++ }
  } elseif ($status -eq "Paused") {
    $already++
  }
}

if ($done -gt 0) { exit 0 }
if ($already -gt 0) { exit 5 }
exit 3
