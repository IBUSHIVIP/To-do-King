'use strict';

/* ============================================================
   To-do King · 正在播放（Windows 媒体会话 SMTC）
   通过 Windows PowerShell 5.1 读取系统媒体会话，
   子进程每秒输出一行 JSON，这里解析后交给主进程广播。
   ============================================================ */

const { spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');

const PS = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const EMPTY = { ok: false, reason: 'none', status: 'Closed', title: '', artist: '', app: '' };

class NowPlaying {
  constructor({ scriptPath, controlPath, onUpdate }) {
    this.scriptPath = scriptPath;
    this.controlPath = controlPath;
    this.onUpdate = onUpdate;
    this.proc = null;
    this.rl = null;
    this.stopped = false;
    this.retry = null;
    this.last = Object.assign({}, EMPTY);
  }

  start() {
    if (process.platform !== 'win32') {
      this.push(EMPTY);
      return;
    }
    this.stopped = false;
    this.spawnWatcher();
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

    this.rl = readline.createInterface({ input: this.proc.stdout });
    this.rl.on('line', (line) => {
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
      this.push(EMPTY);
      this.scheduleRetry();
    });

    this.proc.on('error', (err) => {
      console.error('[now] proc error', err);
    });
  }

  scheduleRetry() {
    if (this.stopped || this.retry) return;
    this.retry = setTimeout(() => {
      this.retry = null;
      this.spawnWatcher();
    }, 3000);
  }

  push(data) {
    const next = Object.assign({}, EMPTY, data);
    // 封面只在换曲时下发，这里保留住，避免每秒都丢
    if (!next.art && this.last.art && this.last.key === next.key) next.art = this.last.art;
    this.last = next;
    if (typeof this.onUpdate === 'function') this.onUpdate(next);
  }

  get() {
    return this.last;
  }

  /** 播放控制：toggle / play / pause / next / prev */
  control(action) {
    if (process.platform !== 'win32') return;
    const allowed = ['toggle', 'play', 'pause', 'next', 'prev'];
    if (!allowed.includes(action)) return;
    try {
      const p = spawn(PS, [
        '-NoProfile', '-ExecutionPolicy', 'Bypass',
        '-File', this.controlPath, '-Action', action
      ], { windowsHide: true, stdio: 'ignore' });
      p.on('error', () => {});
    } catch (err) {
      console.error('[now] control failed', err);
    }
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.retry);
    this.retry = null;
    if (this.rl) {
      this.rl.close();
      this.rl = null;
    }
    if (this.proc) {
      try {
        this.proc.kill();
      } catch {
        /* 忽略 */
      }
      this.proc = null;
    }
  }
}

module.exports = { NowPlaying };