'use strict';

/* ============================================================
   To-do King · 正在播放（Windows 媒体会话 SMTC）
   通过 Windows PowerShell 5.1 读取系统媒体会话，
   子进程每 700ms 输出一行 JSON，这里解析后交给主进程广播。
   控制指令走 now-control.ps1，按 aumid 精确指定会话。
   ============================================================ */

const { spawn } = require('node:child_process');
const readline = require('node:readline');

const PS = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const EMPTY = {
  ok: false, reason: 'none', status: 'Closed',
  title: '', artist: '', album: '', app: '', aumid: '', list: ''
};

const STALL_MS = 8000;   // 超过这么久没收到任何一行，就认为监听进程卡死了
const RETRY_MS = 1500;

class NowPlaying {
  constructor({ scriptPath, controlPath, onUpdate }) {
    this.scriptPath = scriptPath;
    this.controlPath = controlPath;
    this.onUpdate = onUpdate;
    this.proc = null;
    this.rl = null;
    this.stopped = false;
    this.retry = null;
    this.watchdog = null;
    this.lastLineAt = 0;
    this.last = Object.assign({}, EMPTY);
  }

  start() {
    if (process.platform !== 'win32') {
      this.push(EMPTY);
      return;
    }
    this.stopped = false;
    this.spawnWatcher();
    this.startWatchdog();
  }

  /* 监听进程卡住/被杀会由这里发现并重启 */
  startWatchdog() {
    if (this.watchdog) clearInterval(this.watchdog);
    this.lastLineAt = Date.now();
    this.watchdog = setInterval(() => {
      if (this.stopped || !this.proc) return;
      if (Date.now() - this.lastLineAt < STALL_MS) return;
      console.error('[now] watcher stalled, restarting');
      this.killProc();
      this.scheduleRetry(0);
    }, 3000);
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
        '-File', this.scriptPath
      ], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch (err) {
      console.error('[now] spawn failed', err);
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
      this.push(data);
    });

    this.proc.on('exit', () => {
      this.proc = null;
      if (this.stopped) return;
      this.push(Object.assign({}, EMPTY, { reason: 'restarting' }));
      this.scheduleRetry();
    });

    this.proc.on('error', (err) => {
      console.error('[now] proc error', err);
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
    const next = Object.assign({}, EMPTY, data);
    // 封面只在换曲时下发，这里保留住，避免每次轮询都丢
    if (!next.art && this.last.art && this.last.key && this.last.key === next.key) {
      next.art = this.last.art;
    }
    this.last = next;
    if (typeof this.onUpdate === 'function') this.onUpdate(next);
  }

  get() {
    return this.last;
  }

  /* 手动刷新：杀掉监听进程立刻重建，强制重新请求会话管理器 */
  reconnect() {
    this.killProc();
    this.push(Object.assign({}, EMPTY, { reason: 'restarting' }));
    return new Promise((resolve) => {
      setTimeout(() => {
        if (!this.stopped) this.spawnWatcher();
        resolve();
      }, 120);
    });
  }

  /**
   * 播放控制：toggle / play / pause / next / prev / seek
   * aumid：目标会话的 SourceAppUserModelId（拿不到就退回“正在播放的那个”）
   * position：seek 的目标秒数
   * 返回 'ok' | 'fail' | 'none' | 'error'
   */
  control(action, opts) {
    const options = opts || {};
    if (process.platform !== 'win32') return Promise.resolve('none');
    const allowed = ['toggle', 'play', 'pause', 'next', 'prev', 'seek'];
    if (!allowed.includes(action)) return Promise.resolve('error');

    const args = [
      '-NoProfile', '-ExecutionPolicy', 'Bypass',
      '-File', this.controlPath, '-Action', action
    ];
    if (options.aumid) args.push('-App', String(options.aumid));
    if (action === 'seek') args.push('-Position', String(Math.max(0, Number(options.position) || 0)));

    return new Promise((resolve) => {
      let out = '';
      let done = false;
      const finish = (v) => {
        if (done) return;
        done = true;
        resolve(v);
      };
      let p;
      try {
        p = spawn(PS, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      } catch (err) {
        console.error('[now] control failed', err);
        return finish('error');
      }
      p.stdout.setEncoding('utf8');
      p.stdout.on('data', (d) => { out += d; });
      p.on('error', () => finish('error'));
      p.on('close', () => {
        const text = out.trim().split(/\r?\n/).pop() || '';
        if (text.startsWith('ok')) return finish('ok');
        if (text.startsWith('none')) return finish('none');
        if (text.startsWith('unsupported')) return finish('unsupported');
        if (text.startsWith('fail')) return finish('fail');
        finish('error');
      });
      setTimeout(() => {
        if (!done) {
          try { p.kill(); } catch { /* 忽略 */ }
          finish('error');
        }
      }, 6000);
    });
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.retry);
    this.retry = null;
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
    this.killProc();
  }

  /* 监听进程在不在。这个 PowerShell 常驻要 70MB 上下，
     所以没人听歌的时候会主动让它退出，靠 ensure() 再叫醒 */
  isRunning() {
    return !!this.proc;
  }

  /* 按需拉起：已经在跑就什么都不做，空闲退出过就重新起 */
  ensure() {
    if (process.platform !== 'win32') return;
    this.stopped = false;
    if (this.proc) return;
    clearTimeout(this.retry);
    this.retry = null;
    this.startWatchdog();
    this.spawnWatcher();
  }
}

module.exports = { NowPlaying };