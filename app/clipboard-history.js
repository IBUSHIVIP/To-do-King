'use strict';

/* ============================================================
   To-do King · 剪贴板历史
   - 轮询系统剪贴板里的文字，变了就记一条（800ms 一次，够快又不费电）
   - 只记录文字：图片、文件这类剪贴板内容读出来是空字符串，自然跳过
   - 记录存在 data/clipboard.json，跟待办文件一样放在程序目录里
   ============================================================ */

const fs = require('node:fs');
const path = require('node:path');
const { clipboard } = require('electron');

/* 单条上限：整篇文档那种长文本不记，否则 json 会越滚越大 */
const MAX_CHARS = 20000;
/* 配置里的条数上限再怎么调也不会超过这个硬顶 */
const HARD_MAX = 500;
const POLL_MS = 800;

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

class ClipboardHistory {
  constructor(opts) {
    const o = opts || {};
    this.file = o.file;
    this.onChange = o.onChange || (() => {});
    this.max = HARD_MAX;
    this.enabled = o.enabled !== false;
    this.items = [];
    this.last = '';
    this.timer = null;
    this.saveTimer = null;
    this.setMax(o.max);
    this.load();
  }

  setMax(n) {
    const v = Math.round(Number(n));
    this.max = Math.min(HARD_MAX, Math.max(5, Number.isFinite(v) ? v : 60));
    if (this.items.length > this.max) {
      this.items = this.items.slice(0, this.max);
      this.save();
      this.emit();
    }
  }

  setEnabled(on) {
    const next = !!on;
    if (next === this.enabled) return;
    this.enabled = next;
    // 重新打开时先把当前剪贴板当基线，避免把「关闭期间复制的东西」当成新记录
    if (next) this.last = this.safeRead();
    this.emit();
  }

  load() {
    const raw = readJson(this.file);
    if (raw && Array.isArray(raw.items)) {
      this.items = raw.items
        .filter((it) => it && typeof it.text === 'string' && it.text.trim())
        .map((it) => ({
          id: String(it.id || newId()),
          text: it.text,
          at: Number(it.at) || Date.now()
        }))
        .slice(0, HARD_MAX);
    }
    this.last = this.safeRead();
  }

  safeRead() {
    try {
      return clipboard.readText() || '';
    } catch {
      return '';
    }
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.poll(), POLL_MS);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    clearTimeout(this.saveTimer);
    this.save();
  }

  poll() {
    if (!this.enabled) return;
    const text = this.safeRead();
    if (!text || text === this.last) return;
    this.last = text;
    this.push(text);
  }

  /* 新内容进最前面；已存在的同一条只是「提到最前」，不产生重复 */
  push(text) {
    const value = String(text == null ? '' : text);
    if (!value.trim()) return;
    if (value.length > MAX_CHARS) return;

    const hit = this.items.find((it) => it.text === value);
    if (hit) {
      hit.at = Date.now();
      this.items = [hit].concat(this.items.filter((it) => it !== hit));
    } else {
      this.items.unshift({ id: newId(), text: value, at: Date.now() });
    }
    this.trim();
    this.save();
    this.emit();
  }

  trim() {
    if (this.items.length > this.max) this.items = this.items.slice(0, this.max);
  }

  save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 300);
  }

  flush() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify({ version: 1, items: this.items }, null, 2) + '\n', 'utf8');
    } catch (err) {
      console.error('[clipboard] write failed', err);
    }
  }

  /* 点历史里的某条 = 复制回去，同时把它提到最前 */
  copy(id) {
    const it = this.items.find((x) => x.id === id);
    if (!it) return { ok: false, error: '这一条已经不在了' };
    try {
      clipboard.writeText(it.text);
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
    this.last = it.text;
    it.at = Date.now();
    this.items = [it].concat(this.items.filter((x) => x !== it));
    this.save();
    this.emit();
    return { ok: true };
  }

  remove(id) {
    const before = this.items.length;
    this.items = this.items.filter((x) => x.id !== id);
    if (this.items.length !== before) {
      this.save();
      this.emit();
    }
    return { ok: true };
  }

  clear() {
    this.items = [];
    // 清空后把当前剪贴板当基线，不然下一次轮询又把刚复制的东西记回来
    this.last = this.safeRead();
    this.flush();
    this.emit();
    return { ok: true };
  }

  snapshot() {
    return {
      items: this.items,
      max: this.max,
      enabled: this.enabled,
      path: this.file,
      count: this.items.length
    };
  }

  emit() {
    try {
      this.onChange(this.snapshot());
    } catch {
      /* 窗口还没建好时忽略 */
    }
  }
}

module.exports = { ClipboardHistory, MAX_CHARS };