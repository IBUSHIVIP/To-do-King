# ============================================================
# To-do King 性能基线 / 回归脚本
#   用法： powershell -ExecutionPolicy Bypass -File scripts\bench.ps1
#          -ProjectPath <项目路径>  -Cycles 8  -IdleSec 20
#
# 它做三件事：
#   1) 用独立的临时 user-data-dir 起一个实例，不碰你正在用的那个
#   2) 空闲采样 IdleSec 秒：各进程内存 + CPU（换算成「单核占比」）
#   3) 连续 Cycles 次展开/收起，量出「单次动效的 CPU 毫秒数」
# 优化前后各跑一次，比这三组数字就行。
# ============================================================
param(
  [string]$ProjectPath = (Split-Path -Parent $PSScriptRoot),
  [string]$ElectronPath = '',
  [int]$Cycles = 8,
  [int]$IdleSec = 20,
  [int]$Port = 9400
)

$ErrorActionPreference = 'Stop'
$udir = Join-Path $env:TEMP ("tdk-bench-" + [Guid]::NewGuid().ToString('N').Substring(0, 8))
# 想测另一个版本（比如 git worktree 出来的旧版）时，用 -ElectronPath 指向本项目的 electron.exe
if (-not $ElectronPath) { $ElectronPath = Join-Path $ProjectPath 'node_modules\electron\dist\electron.exe' }
$exe = $ElectronPath
$cdp = Join-Path $PSScriptRoot 'bench-cdp.mjs'
if (-not (Test-Path $exe)) { throw "找不到 electron：$exe（先在项目里 npm install）" }
$cores = [Environment]::ProcessorCount

function Get-BenchProcs {
  Get-CimInstance Win32_Process -Filter "Name='electron.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine -like "*$udir*" }
}

function Get-Role($cmdLine) {
  if ($cmdLine -match '--type=gpu-process') { return 'GPU 进程' }
  if ($cmdLine -match '--type=renderer') { return '渲染进程' }
  if ($cmdLine -match '--type=utility') { return '网络服务' }
  return '主进程'
}

function Get-Snapshot {
  $procs = Get-BenchProcs
  $main = $procs | Where-Object { $_.CommandLine -notmatch '--type=' } | Select-Object -First 1
  $rows = foreach ($p in $procs) {
    $proc = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue
    if (-not $proc) { continue }
    [pscustomobject]@{
      Role   = Get-Role $p.CommandLine
      Id     = $p.ProcessId
      MemMB  = [math]::Round($proc.WorkingSet64 / 1MB, 1)
      CPUTime = $proc.TotalProcessorTime.TotalSeconds
    }
  }
  $ps = @()
  if ($main) {
    $ps = Get-CimInstance Win32_Process -Filter "ParentProcessId=$($main.ProcessId)" |
      Where-Object { $_.Name -eq 'powershell.exe' }
  }
  foreach ($p in $ps) {
    $proc = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue
    if (-not $proc) { continue }
    $rows += [pscustomobject]@{
      Role = '媒体监听 PS'
      Id   = $p.ProcessId
      MemMB = [math]::Round($proc.WorkingSet64 / 1MB, 1)
      CPUTime = $proc.TotalProcessorTime.TotalSeconds
    }
  }
  return $rows
}

# ---- 起实例 ----
Write-Host "启动测试实例（$ProjectPath）…" -ForegroundColor Cyan
$env:ELECTRON_ENABLE_LOGGING = ''
$appProc = Start-Process -FilePath $exe -PassThru -ArgumentList @(
  "--remote-debugging-port=$Port",
  "--user-data-dir=`"$udir`"",
  "`"$ProjectPath`""
)

$ready = $false
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep -Milliseconds 500
  try {
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/json" -UseBasicParsing -TimeoutSec 2
    if ($r.StatusCode -eq 200) { $ready = $true; break }
  } catch { }
}
if (-not $ready) { throw '实例没起来（调试端口无响应）' }
Start-Sleep -Seconds 3   # 让渲染层、剪贴板、媒体监听都就位

$node = (Get-Command node -ErrorAction SilentlyContinue)
if (-not $node) { $node = $env:DOUBAO_NODE }
function Invoke-JS($expr) {
  & node $cdp $Port $expr | Out-Null
}

# ---- 空闲采样 ----
Write-Host "空闲采样 $IdleSec 秒…" -ForegroundColor Cyan
$before = @{}
foreach ($r in (Get-Snapshot)) { $before[$r.Id] = $r.CPUTime }
Start-Sleep -Seconds $IdleSec
$idle = foreach ($r in (Get-Snapshot)) {
  if ($before.ContainsKey($r.Id)) { $cpu = $r.CPUTime - $before[$r.Id] } else { $cpu = 0 }
  [pscustomobject]@{
    进程    = $r.Role
    内存MB  = $r.MemMB
    '单核CPU%' = [math]::Round($cpu / $IdleSec * 100, 2)
  }
}

# ---- 动效采样 ----
Write-Host "连续 $Cycles 次展开/收起…" -ForegroundColor Cyan
$before = @{}
foreach ($r in (Get-Snapshot)) { $before[$r.Id] = $r.CPUTime }
$t0 = Get-Date
$loop = "(async()=>{for(let i=0;i<$Cycles;i++){await window.todoApi.setMode('open');await new Promise(r=>setTimeout(r,700));await window.todoApi.setMode('dock');await new Promise(r=>setTimeout(r,700));}return 'ok'})()"
Invoke-JS $loop
$elapsed = ((Get-Date) - $t0).TotalSeconds
$animRows = foreach ($r in (Get-Snapshot)) {
  $cpu = if ($before.ContainsKey($r.Id)) { $r.CPUTime - $before[$r.Id] } else { 0 }
  [pscustomobject]@{ 进程 = $r.Role; CPU秒 = [math]::Round($cpu, 2) }
}

# ---- 汇总 ----
$idle | Format-Table -AutoSize
"空闲合计：内存 {0} MB，CPU {1}% 单核（整机 {2}%）" -f `
  [math]::Round((($idle | Measure-Object 内存MB -Sum).Sum), 1), `
  [math]::Round((($idle | Measure-Object '单核CPU%' -Sum).Sum), 2), `
  [math]::Round((($idle | Measure-Object '单核CPU%' -Sum).Sum) / $cores, 3) | Write-Host

$animRows | Format-Table -AutoSize
$total = ($animRows | Measure-Object CPU秒 -Sum).Sum
"动效：{0} 次共 {1} 秒 CPU / 耗时 {2} 秒 → 单次展开+收起 ≈ {3} ms CPU，期间单核占用 {4}%" -f `
  $Cycles, [math]::Round($total, 2), [math]::Round($elapsed, 1), `
  [math]::Round($total / $Cycles * 1000, 0), [math]::Round($total / $elapsed * 100, 1) | Write-Host

# ---- 收尾 ----
Get-BenchProcs | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Stop-Process -Id $appProc.Id -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500
Remove-Item -Recurse -Force $udir -ErrorAction SilentlyContinue
Write-Host "已清理测试实例与临时数据目录。" -ForegroundColor Green