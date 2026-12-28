'use strict';

/* ============================================================
   To-do King · 外接设备
   这块要读的是 Windows 的 PnP 信息（型号名、插在哪个口、接入时间、电量），
   Node 侧没有现成 API，所以沿用「正在播放」那套做法：常驻一个 PowerShell 5.1
   子进程，每行一条 JSON。

   为什么要常驻：这台机器上单次 PnP 查询很贵（类过滤枚举 ~0.4s，属性 ~3s），
   每次重新起进程再查一遍要 6s 以上。脚本里做了两件事来摊平成本：
     1) 属性按 InstanceId 缓存，只有新设备才去读；
     2) 每轮只做一次便宜的类过滤枚举，签名没变就只发 tick 心跳。
   ============================================================ */

const { spawn } = require('node:child_process');
const readline = require('node:readline');

const PS = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const EMPTY = { ok: false, at: '', total: 0, devices: [] };

const STALL_MS = 90000;   // 脚本每轮至少发一行，这么久没动静就是卡死了
const RETRY_MS = 2000;

class DeviceMonitor {
  constructor({ scriptPath, tick = 5, onUpdate }) {
    this.scriptPath = scriptPath;
    this.tick = Math.max(2, Math.min(30, Number(tick) || 5));
    this.onUpdate = onUpdate;
    this.proc = null;
    this.rl = null;
    this.stopped = true;
    this.retry = null;
    this.watchdog = null;
    this.lastLineAt = 0;
    this.last = Object.assign({}, EMPTY);
  }

  start() {
    if (process.platform !== 'win32') return;
    this.stopped = false;
    this.spawnWatcher();
    this.startWatchdog();
  }

  startWatchdog() {
    if (this.watchdog) clearInterval(this.watchdog);
    this.lastLineAt = Date.now();
    this.watchdog = setInterval(() => {
      if (this.stopped || !this.proc) return;
      if (Date.now() - this.lastLineAt < STALL_MS) return;
      console.error('[devices] watcher stalled, restarting');
      this.killProc();
      this.scheduleRetry(0);
    }, 5000);
  }

  killProc() {
    if (this.rl) {
      try { this.rl.close(); } catch { /* 忽略 */ }
      this.rl = null;
    }
    if (this.proc) {
      try { this.proc.kill(); } catch { /* 忽略 */ }
      this.proc = null;
    }
  }

  spawnWatcher() {
    if (this.stopped) return;
    try {
      this.proc = spawn(PS, [
        '-NoProfile', '-ExecutionPolicy', 'Bypass',
        '-File', this.scriptPath, '-Tick', String(this.tick)
      ], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch (err) {
      console.error('[devices] spawn failed', err);
      this.scheduleRetry();
      return;
    }

    this.lastLineAt = Date.now();
    this.proc.stdout.setEncoding('utf8');
    this.rl = readline.createInterface({ input: this.proc.stdout, crlfDelay: Infinity });
    this.rl.on('line', (line) => {
      this.lastLineAt = Date.now();
      const text = String(line || '').trim();
      if (!text || text[0] !== '{') return;
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        return;
      }
      if (data.type !== 'snapshot') return;
      this.push({
        ok: true,
        at: data.at || '',
        total: Number(data.total) || 0,
        devices: Array.isArray(data.devices) ? data.devices : []
      });
    });

    this.proc.on('exit', () => {
      this.proc = null;
      if (this.stopped) return;
      this.scheduleRetry();
    });

    this.proc.on('error', (err) => {
      console.error('[devices] proc error', err);
    });
  }

  scheduleRetry(delay) {
    if (this.stopped || this.retry) return;
    this.retry = setTimeout(() => {
      this.retry = null;
      this.spawnWatcher();
    }, Number.isFinite(delay) ? delay : RETRY_MS);
  }

  push(data) {
    this.last = data;
    if (typeof this.onUpdate === 'function') this.onUpdate(data);
  }

  get() {
    return this.last;
  }

  /* 手动刷新：重启监听进程，缓存清空 = 属性全部重读一遍 */
  reconnect() {
    this.killProc();
    return new Promise((resolve) => {
      setTimeout(() => {
        if (!this.stopped) this.spawnWatcher();
        resolve(true);
      }, 120);
    });
  }

  /* 设置里关掉这个功能时把进程收掉，省 60MB 上下 */
  setEnabled(on) {
    if (on) {
      if (this.stopped) {
        this.start();
      } else if (!this.proc) {
        this.ensure();
      }
      return;
    }
    this.stopped = true;
    clearTimeout(this.retry);
    this.retry = null;
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
    this.killProc();
  }

  setTick(sec) {
    const next = Math.max(2, Math.min(30, Number(sec) || 5));
    if (next === this.tick) return;
    this.tick = next;
    if (!this.stopped) {
      this.killProc();
      this.spawnWatcher();
    }
  }

  isRunning() {
    return !!this.proc;
  }

  ensure() {
    if (process.platform !== 'win32') return;
    this.stopped = false;
    if (this.proc) return;
    clearTimeout(this.retry);
    this.retry = null;
    this.startWatchdog();
    this.spawnWatcher();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.retry);
    this.retry = null;
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
    this.killProc();
  }
}

module.exports = { DeviceMonitor };
