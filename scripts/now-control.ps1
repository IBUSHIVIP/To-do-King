# ============================================================
#  now-control.ps1 —— 控制当前媒体会话
#  用法: powershell -File now-control.ps1 -Action toggle|play|pause|next|prev|probe
#  输出: 一行结果（ok / none / fail）
# ============================================================
param([string]$Action = 'toggle')

$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

[void][System.Reflection.Assembly]::LoadWithPartialName('System.Runtime.WindowsRuntime')

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
  $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await($op, $type) {
  $task = $asTaskGeneric.MakeGenericMethod($type).Invoke($null, @($op))
  $task.Wait(-1) | Out-Null
  $task.Result
}

[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime] | Out-Null

try {
  $mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  $sessions = $mgr.GetSessions()
  if (-not $sessions -or $sessions.Count -eq 0) { Write-Output 'none'; exit 0 }

  $pick = $null
  foreach ($s in $sessions) {
    if ($s.GetPlaybackInfo().PlaybackStatus -eq 'Playing') { $pick = $s; break }
  }
  if (-not $pick) { $pick = $sessions[0] }

  if ($Action -eq 'probe') { Write-Output 'ok'; exit 0 }

  $result = $false
  switch ($Action) {
    'toggle' { $result = Await ($pick.TryTogglePlayPauseAsync()) ([bool]) }
    'play'   { $result = Await ($pick.TryPlayAsync()) ([bool]) }
    'pause'  { $result = Await ($pick.TryPauseAsync()) ([bool]) }
    'next'   { $result = Await ($pick.TrySkipNextAsync()) ([bool]) }
    'prev'   { $result = Await ($pick.TrySkipPreviousAsync()) ([bool]) }
    default  { Write-Output 'unknown'; exit 0 }
  }
  if ($result) { Write-Output 'ok' } else { Write-Output 'fail' }
} catch {
  Write-Output ('error: ' + $_.Exception.Message)
}