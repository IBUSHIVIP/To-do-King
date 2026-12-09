'use strict';

/* ============================================================
   To-do King · 剪贴板历史
   ------------------------------------------------------------
   - 每 800ms 看一眼系统剪贴板，变了就记一条（文字或图片）
   - 文字：整段存在 data/clipboard.json 里，单条超过 2 万字符不记
   - 图片：以 png 落在 data/clips/ 下（长边超过 1280 会先等比缩小），
           json 里只留 { 文件名 / 宽高 / 指纹 }，列表缩略图运行时现生成
   - 同一段文字 / 同一张图再复制一次只是「提到最前」，不产生重复
   ============================================================ */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { clipboard, nativeImage } = require('electron');

/* 单条文字上限：整篇文档那种长文本不记，否则 json 会越滚越大 */
const MAX_CHARS = 20000;
/* 配置里的条数上限再怎么调也不会超过这个硬顶 */
const HARD_MAX = 500;
const POLL_MS = 900;
/* 图片：长边上限与原始体积上限 */
const MAX_IMG_SIDE = 1280;
const MAX_IMG_BYTES = 24 * 1024 * 1024;
/* 列表缩略图宽度（以 data url 形式随快照送出，约 3KB 一张） */
const THUMB_W = 96;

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
    this.imgDir = path.join(path.dirname(this.file || '.'), 'clips');
    this.onChange = o.onChange || (() => {});
    this.max = HARD_MAX;
    this.enabled = o.enabled !== false;
    this.images = o.images !== false;
    this.items = [];
    this.lastText = '';
    this.lastImg = '';
    this.timer = null;
    this.saveTimer = null;
    this.setMax(o.max);
    this.load();
  }

  setMax(n) {
    const v = Math.round(Number(n));
    this.max = Math.min(HARD_MAX, Math.max(5, Number.isFinite(v) ? v : 60));
    if (this.items.length > this.max) {
      const dropped = this.items.slice(this.max);
      this.items = this.items.slice(0, this.max);
      this.dropFiles(dropped);
      this.save();
      this.emit();
    }
  }

  setEnabled(on) {
    const next = !!on;
    if (next === this.enabled) return;
    this.enabled = next;
    // 重新打开时先把当前剪贴板当基线，避免把「关闭期间复制的东西」当成新记录
    if (next) this.resetBaseline();
    this.emit();
  }

  setImages(on) {
    const next = !!on;
    if (next === this.images) return;
    this.images = next;
    if (next) this.lastImg = this.imageFingerprint();
    this.emit();
  }

  /* ---------------- 落盘 / 读盘 ---------------- */

  load() {
    const raw = readJson(this.file);
    if (raw && Array.isArray(raw.items)) {
      this.items = raw.items.map((it) => this.normalize(it)).filter(Boolean).slice(0, HARD_MAX);
    }
    this.resetBaseline();
  }

  /* 把磁盘上的旧记录补成一个可用的 item；坏掉的（图片文件没了）直接丢弃 */
  normalize(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const at = Number(raw.at) || Date.now();
    if (raw.kind === 'image') {
      const name = typeof raw.file === 'string' ? path.basename(raw.file) : '';
      if (!name) return null;
      const abs = path.join(this.imgDir, name);
      if (!fs.existsSync(abs)) return null;
      const it = {
        id: String(raw.id || newId()),
        kind: 'image',
        file: name,
        fp: String(raw.fp || ''),
        w: Number(raw.w) || 0,
        h: Number(raw.h) || 0,
        bytes: Number(raw.bytes) || 0,
        at
      };
      it.thumb = this.thumbOf(it);
      return it;
    }
    if (typeof raw.text !== 'string' || !raw.text.trim()) return null;
    return { id: String(raw.id || newId()), kind: 'text', text: raw.text, at };
  }

  resetBaseline() {
    this.lastText = this.safeRead();
    this.lastImg = this.imageFingerprint();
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
      // 图片的缩略图是运行期生成的，不写进 json
      const items = this.items.map((it) => {
        if (it.kind === 'image') {
          return { id: it.id, kind: 'image', file: it.file, fp: it.fp, w: it.w, h: it.h, bytes: it.bytes, at: it.at };
        }
        return { id: it.id, kind: 'text', text: it.text, at: it.at };
      });
      fs.writeFileSync(this.file, JSON.stringify({ version: 2, items }, null, 2) + '\n', 'utf8');
    } catch (err) {
      console.error('[clipboard] write failed', err);
    }
  }

  /* ---------------- 读剪贴板 ---------------- */

  safeRead() {
    try {
      return clipboard.readText() || '';
    } catch {
      return '';
    }
  }

  readImage() {
    try {
      const img = clipboard.readImage();
      return img && !img.isEmpty() ? img : null;
    } catch {
      return null;
    }
  }

  /* 便宜一点的指纹：缩到 32 宽再取位图，比每次整张 png 编码省太多 */
  fingerprintOf(img) {
    try {
      const size = img.getSize();
      if (!size.width || !size.height) return '';
      const small = img.resize({ width: 32, height: 32, quality: 'good' });
      const hash = crypto.createHash('sha1').update(small.toBitmap()).digest('hex');
      return `${size.width}x${size.height}:${hash}`;
    } catch {
      return '';
    }
  }

  imageFingerprint() {
    const img = this.readImage();
    return img ? this.fingerprintOf(img) : '';
  }

  thumbOf(it) {
    try {
      const img = nativeImage.createFromPath(path.join(this.imgDir, it.file));
      if (img.isEmpty()) return '';
      const size = img.getSize();
      const w = Math.min(THUMB_W, size.width || THUMB_W);
      const h = Math.max(1, Math.round((size.height || THUMB_W) * (w / (size.width || THUMB_W))));
      const jpg = img.resize({ width: w, height: h, quality: 'good' }).toJPEG(78);
      return `data:image/jpeg;base64,${jpg.toString('base64')}`;
    } catch {
      return '';
    }
  }

  /* ---------------- 轮询 ---------------- */

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.poll(), POLL_MS);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    clearTimeout(this.saveTimer);
    this.flush();
  }

  poll() {
    if (!this.enabled) return;

    // 先问一句「剪贴板里现在有哪些格式」，这个查询很便宜；没有图片格式就
    // 绝不去 readImage()——否则只要剪贴板里躺着一张截图，每轮都要把它整张
    // 解码一遍再缩到 32px 做指纹，纯属白烧 CPU
    const hasImageFormat = this.hasImageFormat();

    // 先看图片：图片优先，避免同一次复制的文字被记成第二条
    const img = this.images && hasImageFormat ? this.readImage() : null;
    if (img) {
      const fp = this.fingerprintOf(img);
      if (fp && fp !== this.lastImg) {
        this.lastImg = fp;
        this.lastText = this.safeRead();
        this.pushImage(img, fp);
      }
      return;
    }
    this.lastImg = '';

    const text = this.safeRead();
    if (!text || text === this.lastText) return;
    this.lastText = text;
    this.pushText(text);
  }

  /* 剪贴板里有没有图片。拿不到格式列表时（少见）就当成有，保持原来的行为 */
  hasImageFormat() {
    try {
      const fmts = clipboard.availableFormats() || [];
      if (!fmts.length) return true;
      return fmts.some((f) => /image|bitmap|dib|png|jpe?g|gif|bmp/i.test(String(f)));
    } catch {
      return true;
    }
  }

  /* ---------------- 写入历史 ---------------- */

  pushText(text) {
    const value = String(text == null ? '' : text);
    if (!value.trim()) return;
    if (value.length > MAX_CHARS) return;

    const hit = this.items.find((it) => it.kind === 'text' && it.text === value);
    if (hit) {
      this.bump(hit);
      return;
    }
    this.items.unshift({ id: newId(), kind: 'text', text: value, at: Date.now() });
    this.trim();
    this.save();
    this.emit();
  }

  pushImage(img, fp) {
    const size = img.getSize();
    if (!size.width || !size.height) return;
    if (Math.max(size.width, size.height) > 8192) return;   // 离谱的大图直接跳过

    const hit = this.items.find((it) => it.kind === 'image' && it.fp === fp);
    if (hit) {
      this.bump(hit);
      return;
    }

    let src = img;
    if (Math.max(size.width, size.height) > MAX_IMG_SIDE) {
      const k = MAX_IMG_SIDE / Math.max(size.width, size.height);
      src = img.resize({
        width: Math.max(1, Math.round(size.width * k)),
        height: Math.max(1, Math.round(size.height * k)),
        quality: 'best'
      });
    }

    let buf;
    try {
      buf = src.toPNG();
    } catch {
      return;
    }
    if (!buf || !buf.length || buf.length > MAX_IMG_BYTES) return;

    const id = newId();
    const name = `${id}.png`;
    try {
      fs.mkdirSync(this.imgDir, { recursive: true });
      fs.writeFileSync(path.join(this.imgDir, name), buf);
    } catch (err) {
      console.error('[clipboard] save image failed', err);
      return;
    }

    const it = {
      id,
      kind: 'image',
      file: name,
      fp,
      w: src.getSize().width,
      h: src.getSize().height,
      bytes: buf.length,
      at: Date.now()
    };
    it.thumb = this.thumbOf(it);
    this.items.unshift(it);
    this.trim();
    this.save();
    this.emit();
  }

  /* 已经存在的同一条：只更新时间并提到最前 */
  bump(hit) {
    hit.at = Date.now();
    this.items = [hit].concat(this.items.filter((it) => it !== hit));
    this.save();
    this.emit();
  }

  trim() {
    if (this.items.length <= this.max) return;
    const dropped = this.items.slice(this.max);
    this.items = this.items.slice(0, this.max);
    this.dropFiles(dropped);
  }

  dropFiles(list) {
    for (const it of list) {
      if (!it || it.kind !== 'image' || !it.file) continue;
      try {
        fs.unlinkSync(path.join(this.imgDir, it.file));
      } catch {
        /* 文件可能已经被手动删了，无所谓 */
      }
    }
  }

  /* ---------------- 对外操作 ---------------- */

  /* 点历史里的某条 = 复制回去，同时把它提到最前 */
  copy(id) {
    const it = this.items.find((x) => x.id === id);
    if (!it) return { ok: false, error: '这一条已经不在了' };

    try {
      if (it.kind === 'image') {
        const img = nativeImage.createFromPath(path.join(this.imgDir, it.file));
        if (img.isEmpty()) return { ok: false, error: '图片文件找不到了' };
        clipboard.writeImage(img);
        this.lastImg = it.fp;
      } else {
        clipboard.writeText(it.text);
        this.lastImg = this.imageFingerprint();
      }
      this.lastText = this.safeRead();
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }

    this.bump(it);
    return { ok: true, kind: it.kind };
  }

  remove(id) {
    const hit = this.items.find((x) => x.id === id);
    if (!hit) return { ok: true };
    this.items = this.items.filter((x) => x !== hit);
    this.dropFiles([hit]);
    this.save();
    this.emit();
    return { ok: true };
  }

  clear() {
    this.dropFiles(this.items);
    this.items = [];
    // 清空后把当前剪贴板当基线，不然下一次轮询又把刚复制的东西记回来
    this.resetBaseline();
    this.flush();
    this.emit();
    return { ok: true };
  }

  stats() {
    const imgs = this.items.filter((it) => it.kind === 'image');
    return {
      count: this.items.length,
      imageCount: imgs.length,
      imageBytes: imgs.reduce((sum, it) => sum + (it.bytes || 0), 0)
    };
  }

  snapshot() {
    return {
      items: this.items.map((it) => (it.kind === 'image'
        ? { id: it.id, kind: 'image', w: it.w, h: it.h, bytes: it.bytes, at: it.at, thumb: it.thumb || '' }
        : { id: it.id, kind: 'text', text: it.text, at: it.at })),
      max: this.max,
      enabled: this.enabled,
      images: this.images,
      path: this.file,
      imgDir: this.imgDir,
      count: this.items.length,
      stats: this.stats()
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

module.exports = { ClipboardHistory, MAX_CHARS, MAX_IMG_SIDE };