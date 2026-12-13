'use strict';

/* ============================================================
   To-do King · 青听音乐会话
   Windows 媒体会话（SMTC）里这个播放器只上报一个应用名，
   歌名、歌手、专辑、封面全是空。但它自己把完整播放状态写在
   %APPDATA%\qingmuiscpc\data\playbackSession.json 里，
   我们读这一份来补全「详细信息」，封面顺便缓存成 data URL。
   ============================================================ */

const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');

const CACHE_MAX = 24;          // 最多缓存这么多张封面
const ART_MAX_BYTES = 3 * 1024 * 1024;

function sessionFile() {
  const appData = process.env.APPDATA;
  if (!appData) return null;
  return path.join(appData, 'qingmuiscpc', 'data', 'playbackSession.json');
}

/* "04:10" / "267" / 250.0 都转成秒 */
function toSec(v) {
  if (v === null || v === undefined || v === '') return 0;
  const s = String(v).trim();
  if (/^\d+:\d{1,2}$/.test(s)) {
    const [m, sec] = s.split(':').map(Number);
    return m * 60 + sec;
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function guessMime(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF') return 'image/webp';
  if (buf.length > 4 && buf[0] === 0x89 && buf[1] === 0x50) return 'image/png';
  return 'image/jpeg';
}

class QingtingSession {
  constructor() {
    this.file = sessionFile();
    this.mtime = 0;
    this.song = null;
    this.progress = 0;
    this.updatedAt = 0;
    this.arts = new Map();       // url -> dataURL
    this.pending = new Set();    // 正在下载的 url
  }

  /* 只在文件变动时真读，700ms 一帧不会把磁盘打爆 */
  read() {
    if (!this.file) return null;
    let st;
    try {
      st = fs.statSync(this.file);
    } catch {
      this.song = null;
      return null;
    }
    if (st.mtimeMs === this.mtime && this.song) {
      return { song: this.song, progress: this.progress, updatedAt: this.updatedAt };
    }
    this.mtime = st.mtimeMs;
    let raw;
    try {
      raw = fs.readFileSync(this.file, 'utf8');
    } catch {
      return this.song ? { song: this.song, progress: this.progress, updatedAt: this.updatedAt } : null;
    }
    let json;
    try {
      json = JSON.parse(raw);
    } catch {
      /* 正写到一半，下一帧再读 */
      return this.song ? { song: this.song, progress: this.progress, updatedAt: this.updatedAt } : null;
    }
    const song = json && json.currentSong;
    if (!song || !song.name) {
      this.song = null;
      return null;
    }
    this.song = {
      rid: String(song.rid || song.providerTrackId || ''),
      name: String(song.name || ''),
      artist: String(song.artist || ''),
      album: String(song.album || ''),
      cover: String(song.cover || ''),
      level: String(song.level || ''),
      source: String(song.source || ''),
      duration: toSec(song.duration)
    };
    this.progress = toSec(json.progressSeconds);
    this.updatedAt = Number(json.updatedAt) || 0;
    return { song: this.song, progress: this.progress, updatedAt: this.updatedAt };
  }

  /* 封面：缓存里有就同步给，没有就后台下，下完由 onArt 通知重发一帧 */
  art(url, onArt) {
    if (!url) return null;
    const hit = this.arts.get(url);
    if (hit) return hit;
    if (this.pending.has(url)) return null;
    this.pending.add(url);
    this.download(url, (dataUrl) => {
      this.pending.delete(url);
      if (!dataUrl) return;
      this.arts.set(url, dataUrl);
      while (this.arts.size > CACHE_MAX) {
        const first = this.arts.keys().next().value;
        this.arts.delete(first);
      }
      if (typeof onArt === 'function') onArt(dataUrl, url);
    });
    return null;
  }

  download(url, cb) {
    if (!/^https?:\/\//i.test(url)) return cb(null);
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      cb(v);
    };
    let req;
    try {
      req = https.get(url, {
        timeout: 8000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
          Referer: 'https://music.163.com/'
        }
      }, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return finish(null);
        }
        const chunks = [];
        let size = 0;
        res.on('data', (d) => {
          size += d.length;
          if (size > ART_MAX_BYTES) {
            res.destroy();
            return finish(null);
          }
          chunks.push(d);
        });
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          if (!buf.length) return finish(null);
          finish(`data:${guessMime(buf)};base64,${buf.toString('base64')}`);
        });
        res.on('error', () => finish(null));
      });
    } catch {
      return finish(null);
    }
    req.on('timeout', () => {
      req.destroy();
      finish(null);
    });
    req.on('error', () => finish(null));
  }
}

module.exports = { QingtingSession };