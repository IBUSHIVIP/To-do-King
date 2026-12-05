# ============================================================
#  now-playing.ps1 —— 读取 Windows 系统媒体会话（SMTC）
#  每 700ms 输出一行 JSON，供 Electron 主进程解析
#  需要 Windows PowerShell 5.1（有 WinRT 支持）
#
#  选会话策略：
#    1. 有「正在播放」的，优先沿用上一次选中的那个 app，否则取第一个正在播放的
#    2. 都在暂停/停止时，沿用上一次的 app（这样暂停后信息不会突然消失）
#    3. 再不行就取第一个会话
#  同时输出 list 字段，列出所有会话，方便排查“为什么识别不到”
# ============================================================
param([int]$IntervalMs = 700)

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
  if (-not $id) { return '未知应用' }
  switch -Wildcard ($id) {
    '*qingmusic*'   { return '青听音乐' }
    '*cloudmusic*'  { return '网易云音乐' }
    '*QQMusic*'     { return 'QQ 音乐' }
    '*kugou*'       { return '酷狗音乐' }
    '*kuwo*'        { return '酷我音乐' }
    '*Spotify*'     { return 'Spotify' }
    '*msedge*'      { return 'Edge' }
    '*chrome*'      { return 'Chrome' }
    '*firefox*'     { return 'Firefox' }
    '*opera*'       { return 'Opera' }
    '*brave*'       { return 'Brave' }
    '*foobar*'      { return 'foobar2000' }
    '*PotPlayer*'   { return 'PotPlayer' }
    '*vlc*'         { return 'VLC' }
    '*zunemusic*'   { return '媒体播放器' }
    '*wmplayer*'    { return 'Windows Media Player' }
    '*iTunes*'      { return 'iTunes' }
    '*bilibili*'    { return '哔哩哔哩' }
    '*iqiyi*'       { return '爱奇艺' }
    '*youku*'       { return '优酷' }
    '*tencentvideo*'{ return '腾讯视频' }
    default {
      $tail = ($id -split '[\\!\.]')[-1]
      if ($tail) { return $tail } else { return $id }
    }
  }
}

# PlaybackStatus 是 WinRT 枚举，转成字符串更好判断也更省事
function Status-Text($info) {
  if (-not $info) { return 'Closed' }
  return [string]$info.PlaybackStatus
}

$mgr = $null
$tries = 0
while (-not $mgr -and $tries -lt 10) {
  $tries++
  try { $mgr = Get-Manager } catch { $mgr = $null }
  if (-not $mgr) { Start-Sleep -Milliseconds 400 }
}

$lastKey = ''
$lastApp = ''
$lastArt = ''

while ($true) {
  $payload = $null
  try {
    if (-not $mgr) { $mgr = Get-Manager }
    $sessions = $mgr.GetSessions()
    if ($null -eq $sessions) { $sessions = @() }

    $names = @()
    $playing = @()
    $all = @()
    foreach ($s in $sessions) {
      $st = Status-Text ($s.GetPlaybackInfo())
      $aid = [string]$s.SourceAppUserModelId
      $fname = Friendly-AppName $aid
      $names += "$fname·$st"
      $all += [pscustomobject]@{ S = $s; App = $aid; Name = $fname; Status = $st }
      if ($st -eq 'Playing') { $playing += [pscustomobject]@{ S = $s; App = $aid; Name = $fname; Status = $st } }
    }

    $pick = $null
    if ($playing.Count -gt 0) {
      if ($lastApp) { $pick = $playing | Where-Object { $_.App -eq $lastApp } | Select-Object -First 1 }
      if (-not $pick) { $pick = $playing[0] }
    } elseif ($lastApp -and $all.Count -gt 0) {
      $pick = $all | Where-Object { $_.App -eq $lastApp } | Select-Object -First 1
    }
    if (-not $pick -and $all.Count -gt 0) { $pick = $all[0] }

    $listText = ($names -join ' | ')
    if ($listText.Length -gt 160) { $listText = $listText.Substring(0, 160) }

    if (-not $pick) {
      $lastApp = ''
      $payload = @{ ok = $false; reason = 'none'; count = 0; list = '' }
    } else {
      $session = $pick.S
      $aid = [string]$pick.App
      $app = [string]$pick.Name
      $status = [string]$pick.Status

      $props = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $timeline = $session.GetTimelineProperties()

      $title = ''
      $artist = ''
      $album = ''
      if ($props) {
        $title = [string]$props.Title
        $artist = [string]$props.Artist
        $album = [string]$props.AlbumTitle
      }
      if (-not $title) { $title = if ($artist) { $artist } else { $app } }

      $pos = 0.0
      $dur = 0.0
      if ($timeline) {
        $dur = [math]::Max(0, ($timeline.EndTime - $timeline.StartTime).TotalSeconds)
        $pos = [math]::Max(0, $timeline.Position.TotalSeconds - $timeline.StartTime.TotalSeconds)
        if ($dur -gt 0 -and $pos -gt $dur) { $pos = $dur }
      }

      $key = "$title|$artist|$aid"
      $art = $null
      if ($key -ne $lastKey) {
        $lastArt = Get-ArtBase64 $props
        $art = $lastArt
        $lastKey = $key
      } elseif (-not $lastArt) {
        # 上一轮没拿到封面（流还没准备好），隔几轮再试一次
        if ((Get-Random -Maximum 6) -eq 0) {
          $lastArt = Get-ArtBase64 $props
          if ($lastArt) { $art = $lastArt }
        }
      }

      $payload = @{
        ok     = $true
        title  = $title
        artist = $artist
        album  = $album
        app    = $app
        aumid  = $aid
        status = $status
        pos    = [math]::Round($pos, 1)
        dur    = [math]::Round($dur, 0)
        count  = $all.Count
        list   = $listText
      }
      if ($key -ne '') { $payload.key = $key }
      if ($null -ne $art) { $payload.art = $art }
      $lastApp = $aid
    }
  } catch {
    # 会话被打断（切歌、播放器退出）很常见，不要把管理器整个丢掉
    $payload = @{
      ok      = $false
      reason  = 'error'
      count   = 0
      list    = ''
      message = "$($_.Exception.Message)"
    }
    try {
      $mgr = Get-Manager
    } catch {
      $mgr = $null
    }
  }

  $json = $payload | ConvertTo-Json -Compress -Depth 4
  [Console]::Out.WriteLine($json)
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds $IntervalMs
}