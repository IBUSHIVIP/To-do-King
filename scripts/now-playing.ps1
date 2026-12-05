# ============================================================
#  now-playing.ps1 —— 读取 Windows 系统媒体会话（SMTC）
#  每 1 秒输出一行 JSON，供 Electron 主进程解析
#  需要 Windows PowerShell 5.1（有 WinRT 支持）
# ============================================================
param([int]$IntervalMs = 1000)

$ErrorActionPreference = 'SilentlyContinue'
$OutputEncoding = [System.Text.Encoding]::UTF8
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
[Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime] | Out-Null

function Get-Manager {
  Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
}

function Get-ArtBase64($props) {
  try {
    $thumb = $props.Thumbnail
    if (-not $thumb) { return $null }
    $stream = Await ($thumb.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
    $size = [uint32]$stream.Size
    if ($size -le 0 -or $size -gt 4000000) { return $null }
    $reader = [Windows.Storage.Streams.DataReader]::new($stream.GetInputStreamAt(0))
    $null = Await ($reader.LoadAsync($size)) ([uint32])
    $buffer = New-Object byte[] $size
    $reader.ReadBytes($buffer)
    $reader.Dispose()
    $stream.Dispose()
    $b64 = [Convert]::ToBase64String($buffer)
    $mime = if ($b64.StartsWith('/9j/')) { 'image/jpeg' } else { 'image/png' }
    return "data:$mime;base64,$b64"
  } catch {
    return $null
  }
}

function Friendly-AppName($id) {
  if (-not $id) { return '' }
  switch -Wildcard ($id) {
    '*qingmusic*' { return '青听音乐' }
    '*cloudmusic*' { return '网易云音乐' }
    '*QQMusic*' { return 'QQ 音乐' }
    '*Spotify*' { return 'Spotify' }
    '*msedge*' { return 'Edge' }
    '*chrome*' { return 'Chrome' }
    '*firefox*' { return 'Firefox' }
    '*foobar*' { return 'foobar2000' }
    '*PotPlayer*' { return 'PotPlayer' }
    '*vlc*' { return 'VLC' }
    '*ZuneMusic*' { return '媒体播放器' }
    default {
      $tail = ($id -split '[\\!\.]')[-1]
      if ($tail) { return $tail } else { return $id }
    }
  }
}

$mgr = Get-Manager
$lastKey = ''
$lastArt = ''

while ($true) {
  $payload = $null
  try {
    if (-not $mgr) { $mgr = Get-Manager }
    $sessions = $mgr.GetSessions()
    $pick = $null
    foreach ($s in $sessions) {
      if ($s.GetPlaybackInfo().PlaybackStatus -eq 'Playing') { $pick = $s; break }
    }
    if (-not $pick -and $sessions.Count -gt 0) { $pick = $sessions[0] }

    if (-not $pick) {
      $payload = @{ ok = $false; reason = 'none' }
    } else {
      $props = Await ($pick.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $info = $pick.GetPlaybackInfo()
      $timeline = $pick.GetTimelineProperties()

      $title = [string]$props.Title
      $artist = [string]$props.Artist
      $album = [string]$props.AlbumTitle
      $app = Friendly-AppName ([string]$pick.SourceAppUserModelId)
      $status = [string]$info.PlaybackStatus

      $pos = 0.0
      $dur = 0.0
      if ($timeline) {
        $pos = [math]::Max(0, $timeline.Position.TotalSeconds - $timeline.StartTime.TotalSeconds)
        $dur = [math]::Max(0, ($timeline.EndTime - $timeline.StartTime).TotalSeconds)
      }

      $key = "$title|$artist|$app"
      $art = $null
      if ($key -ne $lastKey) {
        $lastArt = Get-ArtBase64 $props
        $art = $lastArt
        $lastKey = $key
      }

      $payload = @{
        ok     = $true
        title  = $title
        artist = $artist
        album  = $album
        app    = $app
        status = $status
        pos    = [math]::Round($pos, 1)
        dur    = [math]::Round($dur, 0)
      }
      if ($key -ne '') { $payload.key = $key }
      if ($null -ne $art) { $payload.art = $art }
    }
  } catch {
    $mgr = $null
    $payload = @{ ok = $false; reason = 'error'; message = "$($_.Exception.Message)" }
  }

  $json = $payload | ConvertTo-Json -Compress -Depth 4
  [Console]::Out.WriteLine($json)
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds $IntervalMs
}