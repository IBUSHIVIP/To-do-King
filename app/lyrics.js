'use strict';

/* ============================================================
   To-do King · 歌词
   歌名歌手都在手，歌词找网易云：
     有 rid（青听音乐给的网易云 ID）就直接取歌词
     没有就按「歌名 歌手」搜一下，取第一个结果
   结果按曲目缓存到 config/lyrics-cache.json，切回来不用再请求。
   拿不到就返回空，界面退回只显示歌名，不影响别的功能。
   ============================================================ */

const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');

const API_LYRIC = 'https://music.163.com/api/song/lyric';
const API_SEARCH = 'https://music.163.com/api/search/get';
const CACHE_MAX = 80;
const TIMEOUT = 8000;

const META = /^\s*[\[［]?\s*(作词|作曲|编曲|制作人|监制|混音|母带|录音|和声|吉他|贝斯|鼓|弦乐|出品|发行|统筹|策划|OP|SP)\s*[:：]/i;

function request(url) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    let req;
    try {
      req = https.get(url, {
        timeout: TIMEOUT,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)',
          Referer: 'https://music.163.com/',
          Accept: 'application/json'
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
          if (size > 2 * 1024 * 1024) {
            res.destroy();
            return finish(null);
          }
          chunks.push(d);
        });
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          try {
            finish(JSON.parse(text));
          } catch {
            finish(null);
          }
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
  });
}

/* [00:12.34] 一句，一行里可能有多个时间标签 */
function parseLrc(text) {
  const out = [];
  String(text || '').split(/\r?\n/).forEach((line) => {
    const tags = [...line.matchAll(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
    if (!tags.length) return;
    const body = line.replace(/\[[^\]]*\]/g, '').trim();
    if (!body) return;
    if (META.test(body)) return;
    tags.forEach((m) => {
      const ms = m[3] ? Number(m[3].padEnd(3, '0')) : 0;
      const t = Number(m[1]) * 60 + Number(m[2]) + ms / 1000;
      out.push([Number(t.toFixed(2)), body]);
    });
  });
  out.sort((a, b) => a[0] - b[0]);
  /* 同一句连着的重复行（有的歌词每句写两遍）留一条 */
  const dedup = [];
  out.forEach((row) => {
    const prev = dedup[dedup.length - 1];
    if (prev && prev[1] === row[1] && row[0] - prev[0] < 0.35) return;
    dedup.push(row);
  });
  return dedup;
}

class Lyrics {
  constructor(cacheFile, onChange) {
    this.file = cacheFile;
    this.onChange = onChange;
    this.data = this.load();
    this.mem = new Map();       // key -> lines
    this.inflight = new Map();  // key -> Promise
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return raw && typeof raw === 'object' ? raw : {};
    } catch {
      return {};
    }
  }

  save() {
    try {
      const keys = Object.keys(this.data);
      if (keys.length > CACHE_MAX) {
        keys.sort((a, b) => (this.data[a].at || 0) - (this.data[b].at || 0));
        keys.slice(0, keys.length - CACHE_MAX).forEach((k) => delete this.data[k]);
      }
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.data), 'utf8');
    } catch {
      /* 缓存写不进去不影响听歌 */
    }
  }

  keyOf(track) {
    if (!track) return '';
    if (track.rid) return `rid:${track.rid}`;
    const t = String(track.title || '').trim();
    if (!t) return '';
    return `q:${t}|${String(track.artist || '').trim()}`;
  }

  /* 同步取缓存，没有就返回 null 并在后台拉 */
  get(track) {
    const key = this.keyOf(track);
    if (!key) return null;
    if (this.mem.has(key)) return this.mem.get(key);
    const hit = this.data[key];
    if (hit && Array.isArray(hit.lines)) {
      this.mem.set(key, hit.lines);
      return hit.lines;
    }
    this.fetch(track, key);
    return null;
  }

  fetch(track, key) {
    if (this.inflight.has(key)) return this.inflight.get(key);
    const job = (async () => {
      let lines = [];
      let id = track && track.rid ? String(track.rid) : '';
      if (!id) id = await this.searchId(track);
      if (id) lines = await this.byId(id);
      if (lines.length) {
        this.mem.set(key, lines);
        this.data[key] = { at: Date.now(), lines };
        this.save();
        if (typeof this.onChange === 'function') this.onChange(key, lines);
      } else {
        /* 记一个空结果，免得每次切歌都重试同一首 */
        this.data[key] = { at: Date.now(), lines: [] };
        this.mem.set(key, []);
        this.save();
      }
      return lines;
    })();
    this.inflight.set(key, job);
    job.finally(() => this.inflight.delete(key));
    return job;
  }

  async searchId(track) {
    const kw = [track.title, track.artist].filter(Boolean).join(' ').trim();
    if (!kw) return '';
    const url = `${API_SEARCH}?s=${encodeURIComponent(kw)}&type=1&limit=1`;
    const json = await request(url);
    const songs = json && json.result && json.result.songs;
    return songs && songs.length ? String(songs[0].id) : '';
  }

  async byId(id) {
    const url = `${API_LYRIC}?id=${encodeURIComponent(id)}&lv=1&kv=1&tv=-1`;
    const json = await request(url);
    if (!json) return [];
    const lrc = json.lrc && json.lrc.lyric ? json.lrc.lyric : '';
    const tr = json.tlyric && json.tlyric.lyric ? json.tlyric.lyric : '';
    const lines = parseLrc(lrc);
    if (!lines.length) return [];
    if (tr) {
      const map = new Map(parseLrc(tr).map((r) => [Math.round(r[0] * 100), r[1]]));
      lines.forEach((row) => {
        const t = map.get(Math.round(row[0] * 100));
        if (t) row[2] = t;
      });
    }
    return lines;
  }
}

module.exports = { Lyrics, parseLrc };