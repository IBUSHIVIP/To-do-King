# 关闭开机自启：删除「启动」文件夹里的快捷方式
$lnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'To-do King.lnk'
if (Test-Path -LiteralPath $lnk) {
  Remove-Item -LiteralPath $lnk -Force
  Write-Host '已关闭开机自启'
} else {
  Write-Host '当前没有开启开机自启'
}