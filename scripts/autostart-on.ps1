# 开机自启：在「启动」文件夹里放一个指向 To-do King 的快捷方式
# 打包版优先用 To-do King.exe，源码版回退到 electron.exe

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$base = Split-Path -Parent $here
$packed = Join-Path $base 'To-do King.exe'
$dev    = Join-Path $base 'node_modules\electron\dist\electron.exe'
$lnk    = Join-Path ([Environment]::GetFolderPath('Startup')) 'To-do King.lnk'

$sh = New-Object -ComObject WScript.Shell
$sc = $sh.CreateShortcut($lnk)

if (Test-Path -LiteralPath $packed) {
  $sc.TargetPath = $packed
  $sc.Arguments = ''
  $sc.WorkingDirectory = $base
} elseif (Test-Path -LiteralPath $dev) {
  $sc.TargetPath = $dev
  $sc.Arguments = '"' + $base + '"'
  $sc.WorkingDirectory = $base
} else {
  Write-Host '未找到 To-do King.exe 或 electron.exe，请先安装依赖'
  exit 1
}

$sc.WindowStyle = 1
$sc.Save()
Write-Host ('已开启开机自启 -> ' + $lnk)