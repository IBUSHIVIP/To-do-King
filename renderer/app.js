'use strict';

/* ============================================================
   To-do King · 渲染层
   ============================================================ */

const api = window.todoApi;
const $ = (id) => document.getElementById(id);

const els = {
  card: $('card'),
  stage: $('stage'),
  sheet: $('sheet'),
  hdTitle: $('hdTitle'),
  hdDel: $('hdDel'),
  hdSub: $('hdSub'),
  hdArc: $('hdArc'),
  hdUpd: $('hdUpd'),
  hdUpdTxt: $('hdUpdTxt'),
  progress: $('progress'),
  dock: $('dock'),
  dockCount: $('dockCount'),
  dockNext: $('dockNext'),
  dockArc: $('dockArc'),
  dockBar: $('dockBar'),
  list: $('list'),
  scroller: $('scroller'),
  empty: $('empty'),
  btnAdd: $('btnAdd'),
  btnSettings: $('btnSettings'),
  btnBack: $('btnBack'),
  panel: $('panel'),
  panelBody: $('panelBody'),
  panelOutline: $('panelOutline'),
  dropMask: $('dropMask'),
  composer: $('composer'),
  composerInput: $('composerInput'),
  composerGroup: $('composerGroup'),
  composerGroupTxt: $('composerGroupTxt'),
  composerGroupMenu: $('composerGroupMenu'),
  composerPick: $('composerPick'),
  composerCancel: $('composerCancel'),
  composerRemind: $('composerRemind'),
  composerTime: $('composerTime'),
  remindPop: $('remindPop'),
  remindPrev: $('remindPrev'),
  remindNext: $('remindNext'),
  remindMonth: $('remindMonth'),
  remindToday: $('remindToday'),
  remindDays: $('remindDays'),
  remindH: $('remindH'),
  remindM: $('remindM'),
  remindHUp: $('remindHUp'),
  remindHDown: $('remindHDown'),
  remindMUp: $('remindMUp'),
  remindMDown: $('remindMDown'),
  remindPreview: $('remindPreview'),
  remindClear: $('remindClear'),
  remindOk: $('remindOk'),
  composerLevel: $('composerLevel'),
  composerNewTitle: $('composerNewTitle'),
  composerOk: $('composerOk'),
  groupBar: $('groupBar'),
  fileName: $('fileName'),
  fileTag: $('fileTag'),
  toast: $('toast'),
  tabs: $('tabs'),
  viewTodo: $('viewTodo'),
  viewMusic: $('viewMusic'),
  viewClip: $('viewClip'),
  clipList: $('clipList'),
  clipScroller: $('clipScroller'),
  clipEmpty: $('clipEmpty'),
  clipClear: $('clipClear'),
  clipNote: $('clipNote'),
  dockClip: $('dockClip'),
  dockClipCount: $('dockClipCount'),
  dockClipTitle: $('dockClipTitle'),
  dockDev: $('dockDev'),
  dockDevCount: $('dockDevCount'),
  dockDevTitle: $('dockDevTitle'),
  viewDevices: $('viewDevices'),
  devList: $('devList'),
  devScroller: $('devScroller'),
  devEmpty: $('devEmpty'),
  devCount: $('devCount'),
  devAgo: $('devAgo'),
  devRefresh: $('devRefresh'),
  devMore: $('devMore'),
  devDet: $('devDet'),
  devDetTitle: $('devDetTitle'),
  devDetBody: $('devDetBody'),
  devDetClose: $('devDetClose'),
  dockSetCount: $('dockSetCount'),
  dockSetTitle: $('dockSetTitle'),
  sheetBgVid: $('sheetBgVid'),
  tabDot: $('tabDot'),
  dockEq: $('dockEq'),
  dockNow: $('dockNow'),
  dockArtImg: $('dockArtImg'),
  dockArtPh: $('dockArtPh'),
  dockNowTitle: $('dockNowTitle'),
  musicProg: $('musicProg'),
  musicKnob: $('musicKnob'),
  musicRefresh: $('musicRefresh'),
  musicArt: $('musicArt'),
  musicImg: $('musicImg'),
  musicGlyph: $('musicGlyph'),
  musicEq: $('musicEq'),
  musicTitle: $('musicTitle'),
  musicSub: $('musicSub'),
  musicFill: $('musicFill'),
  musicPos: $('musicPos'),
  musicDur: $('musicDur'),
  musicSrc: $('musicSrc'),
  musicLyric: $('musicLyric'),
  musicLyricIn: $('musicLyricIn'),
  musicLyricEmpty: $('musicLyricEmpty'),
  musicPlayBtn: $('musicPlayBtn')
};

const DEFAULT_STACK = '"Microsoft YaHei UI","Microsoft YaHei","Segoe UI",system-ui,sans-serif';
const RING_HD = 2 * Math.PI * 9.6;
const RING_DOCK = 2 * Math.PI * 7.6;

const state = {
  settings: {
    accent: '#4c6fff',
    surface: 1,
    fontFamily: '',
    fontSize: 14.5,
    titleSize: 23,
    fontWeight: 500,
    lineHeight: 1.55,
    letterSpacing: 0,
    radius: 12,
    clamp: 2,
    dock: true,
    alwaysOnTop: true,
    scale: 1
  },
  theme: null,
  geometry: { zoom: 1, padx: 14, padt: 8, padb: 10, openH: 552 },
  md: { path: '', content: '' },
  paths: null,            // { base, userdata, inInstallDir }：数据目录 / 内核缓存目录
  nodes: [],
  sections: [],
  group: null,
  mode: 'dock',
  tab: 'todo',
  now: null,
  nowAt: 0,
  lyric: { key: '', lines: [] },
  lyricIdx: -1,
  lyricSig: '',
  dockLyric: '',
  clip: { items: [], max: 60, enabled: true, count: 0 },
  clipSig: '',
  devices: null,           // { ok, at, total, devices[] }：主进程推来的最近一帧
  devicesOn: true,
  devSig: '',
  devSeen: null,           // 上一帧的设备 id 集合，用来判断插上 / 拔掉
  devFresh: null,          // 这一帧里新插上的 id，做一次入场动画
  panelOpen: false,
  composerOpen: false,
  composerGroup: '__new__',   // 当前选中的标题：行号字符串，或 '__new__'
  autoStart: false,
  hover: false,
  pointerY: null,
  scrollRaf: 0,
  modeSeq: 0,
  editing: null,
  dragBusy: false,
  update: null,
  remindPick: { date: '', hm: '' },   // 新建面板里选中的提醒时间（date 为空 = 今天）
};

/* ---------------- 工具 ---------------- */

function rgbTriplet(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(String(hex || ''));
  if (!m) return '76,111,255';
  return `${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)}`;
}

let toastTimer = 0;
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2000);
}

/* ---------------- 「暂不自动收起」的唯一开关 ----------------
   设置面板本身不算忙——鼠标移出卡片就该收成顶部小条，
   以前这里把 panelOpen 也算进 busy，导致进了设置就再也收不回去。
   真正需要占住 busy 的只有这几种：
     1) 新建输入框、就地编辑（光标可能停在面板边缘）
     2) 拖文件进来导入
     3) 设置里的原生弹层：下拉框、取色器、拖滑块、选文件对话框
        ——这些弹层会挂到卡片外面，光标必然离开窗口
   弹层靠「占位 + 超时兜底」处理，绝不会永久卡住。 */
const holds = new Map();   // reason -> 过期时间戳
let holdTick = 0;

function syncBusy() {
  api.setBusy(!!state.composerOpen || !!state.editing || !!state.dragBusy || !!state.dragRow || holds.size > 0);
}

function holdBusy(reason, ms) {
  holds.set(reason, Date.now() + (ms || 8000));
  if (!holdTick) {
    holdTick = setInterval(() => {
      const now = Date.now();
      let changed = false;
      holds.forEach((t, k) => {
        if (t <= now) {
          holds.delete(k);
          changed = true;
        }
      });
      if (changed) syncBusy();
      if (!holds.size) {
        clearInterval(holdTick);
        holdTick = 0;
      }
    }, 400);
  }
  syncBusy();
}

function dropBusy(reason) {
  if (holds.delete(reason)) syncBusy();
}

function basename(p) {
  return String(p || '').split(/[\\/]/).pop() || 'todos.md';
}

function stripTags(html) {
  return String(html || '').replace(/<[^>]+>/g, '');
}

function escapeAttr(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/* ---------------- 主题 ---------------- */

function applyTheme(t) {
  if (!t || !t.palette) return;
  state.theme = t;
  const p = t.palette;
  const root = document.documentElement;
  const dark = t.scheme === 'dark';

  root.style.setProperty('--panel-a-rgb', rgbTriplet(p.panelTop));
  root.style.setProperty('--panel-b-rgb', rgbTriplet(p.panelBottom));
  root.style.setProperty('--text', p.text);
  root.style.setProperty('--line-rgb', rgbTriplet(p.line));
  root.style.setProperty('--accent', t.accent);
  root.style.setProperty('--accent-rgb', rgbTriplet(t.accent));
  root.style.setProperty('--sheen-a', dark ? '.10' : '.9');
  root.style.setProperty('--shadow', dark
    ? '0 10px 26px -18px rgba(0,0,0,.62)'
    : '0 10px 26px -20px rgba(15,23,42,.26)');
  root.dataset.scheme = t.scheme;
}

/* ---------------- 排版 ---------------- */

/* 本地路径 → CSS 能吃的 file:// 地址（盘符、空格、中文都要转义） */
function cssFileUrl(p) {
  let s = String(p || '').replace(/\\/g, '/');
  if (/^[a-zA-Z]:/.test(s)) s = 'file:///' + s;
  return encodeURI(s).replace(/#/g, '%23').replace(/\?/g, '%3F').replace(/"/g, '%22');
}

/* 背景是「静图/gif」还是「视频」：gif 交给 CSS 背景自己动，视频用一层 <video> 画 */
const BG_VIDEO_RE = /\.(mp4|webm|m4v|mov|ogv)$/i;

function isVideoBg(p) {
  return BG_VIDEO_RE.test(String(p || ''));
}

function bgVideo() {
  return els.sheetBgVid || null;
}

/* 视频背景的播放控制：有片就放，没片就把 src 摘掉（否则解码器一直挂着），
   收成吸附条时暂停——那时候看不见，没必要占 GPU */
function syncBgMedia(replay) {
  const vid = bgVideo();
  if (!vid) return;
  const path = (state.settings && state.settings.bgImage) || '';
  const on = !!path && isVideoBg(path);
  const src = on ? cssFileUrl(path) : '';
  const cur = vid.getAttribute('src') || '';

  if (!on) {
    if (cur) {
      vid.pause();
      vid.removeAttribute('src');
      vid.load();
    }
    vid.hidden = true;
    return;
  }

  if (cur !== src || replay) {
    if (cur !== src) {
      vid.src = src;
      vid.load();
    }
    vid.hidden = false;
    const p = vid.play();
    if (p && p.catch) p.catch(() => {});
    return;
  }

  vid.hidden = false;
  const docked = els.card.dataset.state === 'dock';
  if (docked) {
    if (!vid.paused) vid.pause();
  } else if (vid.paused) {
    const p = vid.play();
    if (p && p.catch) p.catch(() => {});
  }
}

function applySettings(s) {
  state.settings = Object.assign({}, state.settings, s || {});
  const st = state.settings;
  const root = document.documentElement.style;

  root.setProperty(
    '--font-family',
    st.fontFamily ? `"${st.fontFamily}",${DEFAULT_STACK}` : DEFAULT_STACK
  );
  root.setProperty('--fs', `${st.fontSize}px`);
  root.setProperty('--fs-title', `${st.titleSize}px`);
  root.setProperty('--fw', String(st.fontWeight));
  root.setProperty('--lh', String(st.lineHeight));
  root.setProperty('--ls', `${st.letterSpacing}px`);
  root.setProperty('--radius', `${st.radius}px`);
  root.setProperty('--clamp', String(st.clamp));

  // 自定义背景：bgFade 是「透明度」，100% 就是完全看不见
  const fadeRaw = Number(st.bgFade);
  const fade = Math.min(100, Math.max(0, Number.isFinite(fadeRaw) ? fadeRaw : 70));
  const video = !!st.bgImage && isVideoBg(st.bgImage);
  root.setProperty('--bg-image', st.bgImage && !video ? `url("${cssFileUrl(st.bgImage)}")` : 'none');
  root.setProperty('--bg-alpha', String((100 - fade) / 100));
  syncBgMedia();

  // 设置里的开关一改，收起态的胶囊统计要跟着变
  if (typeof paintDockSet === 'function') paintDockSet();
  // 设备面板的开关也在这个设置里，改完顺手重画一遍（关掉时按钮要变灰）
  state.devicesOn = st.devicesOn !== false;
  if (typeof renderDevices === 'function' && els.devList) renderDevices();
}

/* ---------------- 布局（窗口尺寸变化后重排舞台） ---------------- */

function layout() {
  const g = state.geometry || {};
  const z = Number(g.zoom) || 1;
  const padx = g.padx || 0;
  const padt = g.padt || 0;
  const padb = g.padb || 0;
  const side = ['left', 'right', 'bottom'].includes(g.side) ? g.side : 'top';
  els.card.dataset.side = side;
  if (side === 'left' || side === 'right') {
    // 侧边吸附：留白全写在 CSS 的绝对偏移里（见 styles.css 的 data-side 段），
    // 舞台直接铺满窗口，缩放仍然由 --zoom 统一处理
    els.stage.style.left = '0px';
    els.stage.style.top = '0px';
    els.stage.style.width = `calc(100% / ${z})`;
    els.stage.style.height = `calc(100% / ${z})`;
  } else {
    // 顶 / 底吸附：舞台按留白内缩，底部那份留白在下面（胶囊贴屏幕下沿）
    els.stage.style.left = `${padx}px`;
    els.stage.style.top = `${padt}px`;
    els.stage.style.width = `calc((100% - ${padx * 2}px) / ${z})`;
    els.stage.style.height = `calc((100% - ${padt + padb}px) / ${z})`;
  }
  document.documentElement.style.setProperty('--zoom', String(z));
  // 展开态的逻辑高度：面板按这个高度排版一次，之后窗口长高只是把
  // 已经画好的画面往下揭开，避免每帧重排 + 背景渐变被重新拉伸（就是那道「格栅」）
  if (g.openH) document.documentElement.style.setProperty('--open-h', `${g.openH}px`);
}

/* ---------------- 渲染 ---------------- */

function ringOffset(len, percent) {
  return len * (1 - Math.max(0, Math.min(1, percent)));
}

/* 吸附态「下一项」：标题级别越小优先级越高，先看一级标题下的未完成项 */
function pickNext(sections, tasks) {
  const ranked = (sections || [])
    .filter((s) => s.total > 0)
    .slice()
    .sort((a, b) => (a.level || 9) - (b.level || 9) || a.line - b.line);
  for (let i = 0; i < ranked.length; i += 1) {
    const t = ranked[i].tasks.find((x) => !x.done);
    if (t) return t;
  }
  return tasks.find((t) => !t.done) || null;
}

/* 标题筛选栏：全部 + 每个标题一个 chip，级别小的排前面 */
function renderGroupBar() {
  const sections = state.sections || [];
  const tasks = (state.nodes || []).filter((n) => n.kind === 'task');
  const total = tasks.length;
  const done = tasks.filter((t) => t.done).length;
  const out = [];

  out.push(
    `<button class="chip${state.group === null ? ' is-on' : ''}" data-group="all" type="button">
       <span class="chip__txt">全部</span>
       <span class="chip__num">${done}/${total}</span>
     </button>`
  );

  const ranked = sections
    .filter((s) => s.line >= 0)
    .slice()
    .sort((a, b) => (a.level || 9) - (b.level || 9) || a.line - b.line);

  ranked.forEach((s) => {
    const on = state.group === s.line;
    out.push(
      `<button class="chip${on ? ' is-on' : ''}" data-group="${s.line}" type="button"
               title="${escapeAttr(s.text || '未命名标题')}">
         <span class="chip__lv">H${s.level || 1}</span>
         <span class="chip__txt">${MD.inline(s.text || '未命名')}</span>
         ${s.total ? `<span class="chip__num">${s.done}/${s.total}</span>` : ''}
       </button>`
    );
  });

  out.push(
    `<button class="chip" data-group="new" type="button" title="在这个文件里新建一个标题">
       <span class="chip__txt">＋ 标题</span>
     </button>`
  );

  els.groupBar.innerHTML = out.join('');
  els.groupBar.hidden = !out.length;
}

function render() {
  /* 外部改了 md 或切了分类导致整表重建时，先收掉正在进行的就地编辑，
     否则那个 contenteditable 会变成孤儿节点，输入的内容也写不回去 */
  if (state.editing) {
    const stale = state.editing;
    state.editing = null;
    if (stale.el && stale.el.isConnected) {
      stale.el.removeAttribute('contenteditable');
      stale.el.classList.remove('is-editing');
    }
    syncBusy();
  }
  const parsed = MD.parse(state.md.content);
  state.nodes = parsed.nodes;

  const sections = MD.sections(parsed.nodes);
  state.sections = sections;
  // 选中标题被删掉了就退回「全部」
  if (state.group !== null && !sections.some((s) => s.line === state.group)) state.group = null;

  const tasks = parsed.nodes.filter((n) => n.kind === 'task');
  const total = tasks.length;
  const done = tasks.filter((t) => t.done).length;
  const globalPercent = total ? done / total : 0;

  const active = state.group === null ? null : sections.find((s) => s.line === state.group) || null;

  renderGroupBar(sections);

  // 头部：选了某个标题就只看它；「全部」就显示整份文件的合计，
  // 别再拿第一组冒充（之前切到全部后标题还挂着「5号的待办事件」）
  const headTitle = active ? (active.text || '待办') : (total ? '全部待办' : '待办清单');
  const headSub = active
    ? (active.total ? `${active.total} 项待办 · 已完成 ${active.done}` : '这个标题下还没有待办')
    : (total ? `${total} 项待办 · 已完成 ${done}` : '暂无待办');
  els.hdTitle.textContent = headTitle;
  /* 选中某个标题时它不在列表里，删除入口挪到头部标题旁边 */
  if (els.hdDel) els.hdDel.hidden = !(active && state.tab === 'todo');
  state.head = { title: headTitle, sub: headSub };

  const percent = active && active.total ? active.done / active.total : globalPercent;
  els.hdArc.style.strokeDashoffset = String(ringOffset(RING_HD, percent));
  els.progress.title = `完成 ${Math.round(percent * 100)}%`;
  renderHeader();

  els.dockArc.style.strokeDashoffset = String(ringOffset(RING_DOCK, globalPercent));
  els.dockCount.textContent = `${done}/${total}`;
  els.dockBar.style.width = `${Math.round(globalPercent * 100)}%`;
  const nextTask = pickNext(sections, tasks);
  els.dockNext.textContent = nextTask
    ? stripTags(nextTask.html)
    : total ? '全部完成' : '暂无待办';

  els.fileName.textContent = basename(state.md.path);
  state.dockTodo = {
    next: nextTask ? stripTags(nextTask.html) : '',
    total,
    done
  };
  refreshDockTitle();

  const keepTop = els.scroller.scrollTop;
  // 「全部」时列表里把每个标题都显示出来（头部已经改成「全部待办」，不会重复）
  els.list.innerHTML = buildList(parsed.nodes, null, active);
  // 给每一行编号，展开动画按这个序号错峰浮现
  Array.from(els.list.children).forEach((el, i) => {
    el.style.setProperty('--ri', String(Math.min(i, 12)));
  });
  const isEmpty = active ? active.total === 0 : (total === 0 && parsed.nodes.length === 0);
  els.empty.hidden = !isEmpty;
  els.scroller.style.visibility = isEmpty ? 'hidden' : 'visible';
  els.scroller.scrollTop = keepTop;
  updateFade();
  renderMusic();
}

/* ---------------- 头部标题（跟随分类） ---------------- */

function renderHeader() {
  if (state.tab === 'music') {
    const n = state.now || {};
    const has = !!n.ok && !!(n.title || n.artist);
    els.hdTitle.textContent = has ? (n.title || '正在播放') : '正在播放';
    if (!has) {
      els.hdSub.textContent = '没有检测到播放中的媒体';
      return;
    }
    const bits = [n.artist, n.album].filter(Boolean);
    const statusText = n.status === 'Playing' ? '正在播放' : n.status === 'Paused' ? '已暂停' : '未在播放';
    els.hdSub.textContent = bits.length
      ? bits.join(' · ')
      : `${statusText}${n.app ? ' · ' + n.app : ''}`;
    return;
  }
  if (state.tab === 'clip') {
    const items = (state.clip && state.clip.items) || [];
    const imgs = items.filter((it) => it.kind === 'image').length;
    const texts = items.length - imgs;
    els.hdTitle.textContent = '剪贴板';
    els.hdSub.textContent = items.length
      ? `${texts} 条文字 · ${imgs} 张图片 · 点一下复制回剪贴板`
      : '还没有记录';
    return;
  }
  if (state.tab === 'devices') {
    const list = (state.devices && Array.isArray(state.devices.devices)) ? state.devices.devices : [];
    const online = !!(state.devices && state.devices.ok);
    els.hdTitle.textContent = '外接设备';
    els.hdSub.textContent = state.devicesOn === false
      ? '面板已关闭 · 到设置里重新打开'
      : list.length
        ? `${list.length} 台已连接 · 插拔会自动更新`
        : (online ? '插上键鼠、耳机或 U 盘试试' : '正在识别外接设备…');
    return;
  }
  const h = state.head || { title: '待办', sub: '' };
  els.hdTitle.textContent = h.title;
  els.hdSub.textContent = h.sub;
}

/* ---------------- 正在播放 ---------------- */

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

/* 当前播放到第几秒：SMTC 每 700ms 给一次，之间用本地时间补，进度条和歌词才不跳 */
function playPos() {
  const n = state.now || {};
  const dur = Number(n.dur) || 0;
  let pos = Number(n.pos) || 0;
  if (n.status === 'Playing' && state.nowAt) pos += (Date.now() - state.nowAt) / 1000;
  return dur > 0 ? Math.min(pos, dur) : Math.max(0, pos);
}

function paintProgress() {
  const n = state.now || {};
  const dur = Number(n.dur) || 0;
  const pos = playPos();
  const pct = dur > 0 ? Math.min(1, pos / dur) : 0;
  els.musicFill.style.width = `${(pct * 100).toFixed(2)}%`;
  els.musicKnob.style.left = `${(pct * 100).toFixed(2)}%`;
  els.musicPos.textContent = fmtTime(pos);
  els.musicDur.textContent = dur > 0 ? fmtTime(dur) : '0:00';
  // 胶囊底部的细线在音乐分类下画播放进度
  if (state.tab === 'music') els.dockBar.style.width = `${Math.round(pct * 100)}%`;
}

/* ---------------- 歌词 ----------------
   时间轴来自后端给的 [[秒, 原文, 译文?]...]，这里只做三件事：
   找当前行、把面板里的歌词滚到中间、把胶囊里的那行字换掉。 */

function lyricIndex(pos) {
  const lines = (state.lyric && state.lyric.lines) || [];
  if (!lines.length) return -1;
  let lo = 0;
  let hi = lines.length - 1;
  let hit = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (Number(lines[mid][0]) <= pos) {
      hit = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return hit;
}

/* 面板：整首一次性铺进去，靠 transform 滚，切行不会闪 */
function buildLyricBody() {
  const lines = (state.lyric && state.lyric.lines) || [];
  const sig = `${state.lyric.key}|${lines.length}`;
  if (sig === state.lyricSig) return;
  state.lyricSig = sig;
  state.lyricIdx = -1;
  els.musicLyricIn.innerHTML = '';
  lines.forEach((row, i) => {
    const p = document.createElement('p');
    p.className = 'lyric-line';
    p.dataset.i = String(i);
    const a = document.createElement('span');
    a.textContent = row[1];
    p.append(a);
    if (row[2]) {
      const b = document.createElement('em');
      b.textContent = row[2];
      p.append(b);
    }
    els.musicLyricIn.append(p);
  });
  els.musicLyric.classList.toggle('is-empty', !lines.length);
}

function paintLyric() {
  const lines = (state.lyric && state.lyric.lines) || [];
  const n = state.now || {};
  const playing = n.status === 'Playing';
  const has = !!n.ok && !!(n.title || n.artist);

  if (!lines.length) {
    els.musicLyric.classList.add('is-empty');
    els.musicLyricEmpty.textContent = !has ? '暂无歌词'
      : playing || n.status === 'Paused' ? '这首歌还没找到歌词' : '暂无歌词';
    setDockLyric(has ? (n.title || n.artist) : '未在播放', !!(playing));
    return;
  }
  els.musicLyric.classList.remove('is-empty');

  const idx = lyricIndex(playPos());
  if (idx !== state.lyricIdx) {
    state.lyricIdx = idx;
    els.musicLyricIn.querySelectorAll('.lyric-line.is-on').forEach((el) => el.classList.remove('is-on'));
    const cur = els.musicLyricIn.querySelector(`.lyric-line[data-i="${Math.max(0, idx)}"]`);
    if (cur) cur.classList.add('is-on');
    /* 面板：让当前行停在中间。当前行是两行高（原文 + 译文），所以按实测位置算，不按固定行高 */
    const mid = els.musicLyric.clientHeight / 2;
    const y = idx < 0 || !cur ? 0 : mid - (cur.offsetTop + cur.offsetHeight / 2);
    els.musicLyricIn.style.transform = `translateY(${y}px)`;
    setDockLyric(String(lines[Math.max(0, idx)][1] || ''), true);
  }
}

/* 胶囊里那行歌词：两层交替做上滑，换句不闪 */
let dockLyricSlot = 0;
function setDockLyric(text, playing) {
  const next = String(text || '');
  els.dockNow.classList.toggle('is-playing', !!playing);
  if (next === state.dockLyric) return;
  state.dockLyric = next;
  const spans = els.dockNowTitle ? [...els.dockNowTitle.querySelectorAll('.ly')] : [];
  if (spans.length < 2) return;
  const cur = spans[dockLyricSlot];
  const nxt = spans[dockLyricSlot ? 0 : 1];
  dockLyricSlot = dockLyricSlot ? 0 : 1;
  const inner = nxt.querySelector('span') || nxt;
  inner.textContent = next;
  nxt.classList.remove('is-out', 'is-marquee');
  nxt.classList.add('is-in');
  if (cur) {
    cur.classList.remove('is-in', 'is-marquee');
    cur.classList.add('is-out');
    /* 淡出那层清空文字，免得读屏/抓文本时两句话粘在一起 */
    const old = cur.querySelector('span') || cur;
    setTimeout(() => {
      if (cur.classList.contains('is-out')) old.textContent = '';
    }, 420);
  }
  /* 量一下这行到底有多宽：放不下就来回滚，能放下就老实待着。
     必须等条子布局稳定再量——窗口刚从展开收成吸附时，容器还是 0 或几十像素，
     这时候量出来的「超出」是假的，会把短句也判成要滚 */
  setTimeout(() => {
    if (state.dockLyric !== next || !nxt.classList.contains('is-in')) return;
    fitDockLyric(nxt, inner);
  }, 120);
}

function fitDockLyric(ly, inner) {
  const box = els.dockNowTitle ? els.dockNowTitle.clientWidth : 0;
  if (!ly || !inner || box < 100) return;
  const over = inner.scrollWidth - box;
  if (over <= 6) {
    ly.classList.remove('is-marquee');
    ly.style.removeProperty('--mq-x');
    ly.style.removeProperty('--mq-dur');
    return;
  }
  const dur = Math.min(26, Math.max(6, (over / 26) * 2 + 3));
  ly.style.setProperty('--mq-x', `${-over}px`);
  ly.style.setProperty('--mq-dur', `${dur.toFixed(1)}s`);
  ly.classList.add('is-marquee');
}

/* 窗口尺寸变了（展开↔吸附、缩放变化）就重新量一次当前这句 */
window.addEventListener('resize', () => {
  if (!els.dockNowTitle) return;
  const ly = els.dockNowTitle.querySelector('.ly.is-in');
  if (ly) fitDockLyric(ly, ly.querySelector('span') || ly);
});

/* ---------------- 设置形态的胶囊 ----------------
   在设置界面收起成小条时，只露三样东西：软件图标（小条左侧常驻）、齿轮、「设置」。
   开关开了几项这种统计不再往外摆，挪到悬停提示里 */
const DOCK_SWITCHES = [
  ['dock', '吸附'],
  ['alwaysOnTop', '置顶'],
  ['autoUpdate', '自动更新'],
  ['clipEnabled', '剪贴板'],
  ['clipImages', '图片'],
  ['devicesOn', '设备']
];

function paintDockSet() {
  if (!els.dockSetTitle) return;
  els.dockSetTitle.textContent = '设置';
  if (!state.panelOpen) {
    els.dock.title = '组件设置 · 鼠标移入展开';
    return;
  }
  const items = DOCK_SWITCHES.map(([k, label]) => [!!(state.settings && state.settings[k]), label]);
  items.push([!!state.autoStart, '自启']);
  const on = items.filter((it) => it[0]);
  els.dock.title = `组件设置 · ${on.length}/${items.length} 项已开启 · 鼠标移入展开`;
}

/* 胶囊顶部的悬停提示：跟着当前分类走 */
function refreshDockTitle() {
  if (state.panelOpen) {
    paintDockSet();
    return;
  }
  const n = state.now || {};
  if (state.tab === 'clip') {
    const items = (state.clip && state.clip.items) || [];
    els.dock.title = items.length
      ? `剪贴板 ${items.length} 条 · 最近：${clipLabel(items[0], 40)} · 鼠标移入展开`
      : '剪贴板还没有记录 · 鼠标移入展开';
    return;
  }
  if (state.tab === 'devices') {
    const list = (state.devices && Array.isArray(state.devices.devices)) ? state.devices.devices : [];
    els.dock.title = list.length
      ? `外接设备 ${list.length} 台 · ${list[0].name}${state.devicesOn === false ? '（面板已关闭）' : ''} · 鼠标移入展开`
      : '没有检测到外接设备 · 鼠标移入展开';
    return;
  }
  if (state.tab === 'music') {
    const has = !!n.ok && !!(n.title || n.artist);
    const playing = n.status === 'Playing';
    els.dock.title = has
      ? `${playing ? '正在播放' : '已暂停'}：${n.title}${n.artist ? ' · ' + n.artist : ''} · 鼠标移入展开`
      : '没有检测到播放中的媒体 · 鼠标移入展开';
    return;
  }
  const d = state.dockTodo || {};
  els.dock.title = d.next
    ? `下一项：${d.next} · 鼠标移入展开`
    : '鼠标移入展开待办';
}

/* 吸附态切到音乐分类时，用曲目/歌词替换待办信息 */
function renderDockMusic() {
  const n = state.now || {};
  const playing = n.status === 'Playing';
  const has = !!n.ok && !!(n.title || n.artist);
  els.dockEq.hidden = !playing;
  /* 文字交给 paintLyric：有歌词滚歌词，没歌词显示歌名 */
  paintLyric();
  if (!has && !state.dockLyric) setDockLyric(n.ok ? '未在播放' : '未检测到媒体', false);
  if (n.art) {
    if (els.dockArtImg.getAttribute('src') !== n.art) els.dockArtImg.src = n.art;
    els.dockArtImg.hidden = false;
    els.dockArtImg.parentElement.classList.add('has-art');
  } else {
    els.dockArtImg.hidden = true;
    els.dockArtImg.removeAttribute('src');
    els.dockArtImg.parentElement.classList.remove('has-art');
  }
  refreshDockTitle();
}

function renderMusic() {
  const n = state.now || {};
  const ok = !!n.ok;
  const playing = n.status === 'Playing';
  const has = ok && !!(n.title || n.artist);
  const artist = has ? [n.artist, n.album].filter(Boolean).join(' · ') : '';
  const statusText = playing ? '正在播放' : n.status === 'Paused' ? '已暂停' : '未在播放';

  els.musicTitle.textContent = has ? (n.title || '未知曲目') : (ok ? '未在播放' : '没有媒体会话');
  els.musicSub.textContent = has
    ? (artist || `${statusText}${n.app ? ' · ' + n.app : ''}`)
    : (ok ? '在任意播放器里放首歌试试' : '点下面的刷新重新扫描系统会话');

  if (has && n.app) {
    const lv = n.level === 'lossless' ? ' · 无损' : n.level === 'hires' ? ' · Hi-Res' : '';
    els.musicSrc.textContent = `来自 ${n.app}${lv} · ${statusText}`;
  } else if (ok && Number(n.count) > 0) {
    els.musicSrc.textContent = `检测到 ${n.count} 个会话，都没在播放`;
  } else {
    els.musicSrc.textContent = 'Windows 媒体会话';
  }
  els.musicSrc.title = n.list ? `会话：${n.list}` : '';

  if (n.art) {
    if (els.musicImg.getAttribute('src') !== n.art) els.musicImg.src = n.art;
    els.musicImg.hidden = false;
    els.musicArt.classList.add('has-art');
  } else if (!has) {
    els.musicImg.hidden = true;
    els.musicImg.removeAttribute('src');
    els.musicArt.classList.remove('has-art');
  }

  els.musicEq.classList.toggle('is-on', playing);
  // SVGElement 没有 HTMLElement 的 hidden 属性反射，直接赋值不会生效，
  // 必须改 attribute，否则播放/暂停两个图标会一直叠在一起
  setIconHidden(els.musicPlayBtn.querySelector('.ico-play'), playing);
  setIconHidden(els.musicPlayBtn.querySelector('.ico-pause'), !playing);

  els.tabDot.hidden = !playing;

  buildLyricBody();
  renderDockMusic();
  paintProgress();
}

/* ---------------- 剪贴板历史 ---------------- */

function timeAgo(at) {
  const t = Number(at) || 0;
  const diff = Date.now() - t;
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  const d = new Date(t);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return `今天 ${hh}:${mm}`;
  if (new Date(today.getTime() - 86400000).toDateString() === d.toDateString()) return `昨天 ${hh}:${mm}`;
  return `${d.getMonth() + 1}-${String(d.getDate()).padStart(2, '0')} ${hh}:${mm}`;
}

/* 一行预览：把换行压成空格，太长由 CSS 截断 */
function clipPreview(text, max) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  const limit = Number(max) || 0;
  return limit && s.length > limit ? s.slice(0, limit) + '…' : s;
}

/* 字节数说人话 */
function clipSize(n) {
  const v = Number(n) || 0;
  if (v >= 1024 * 1024) return (v / 1024 / 1024).toFixed(1) + ' MB';
  if (v >= 1024) return Math.round(v / 1024) + ' KB';
  return (v || 0) + ' B';
}

/* 一条记录在列表 / 胶囊里的短标签 */
function clipLabel(it, max) {
  if (!it) return '';
  if (it.kind === 'image') {
    const dim = it.w && it.h ? ` ${it.w}×${it.h}` : '';
    return `图片${dim}`;
  }
  return clipPreview(it.text, max);
}

function renderClip() {
  const c = state.clip || {};
  const items = Array.isArray(c.items) ? c.items : [];
  const max = Number(c.max) || 60;
  const texts = items.filter((it) => it.kind !== 'image');
  const imgs = items.filter((it) => it.kind === 'image');

  els.clipNote.textContent = c.enabled === false
    ? '记录已关闭 · 在设置里重新打开'
    : `文字 ${texts.length} · 图片 ${imgs.length} · 最多 ${max} 条`;

  els.clipClear.disabled = !items.length;
  els.clipEmpty.hidden = !!items.length;
  els.clipScroller.style.visibility = items.length ? 'visible' : 'hidden';

  /* 只有内容真的变了才重建列表：不然每复制一次就重刷一遍 DOM，
     点得快的时候会点到刚被换掉的节点上，滚动位置也会跳回去 */
  const sig = items.map((it) => `${it.id}:${it.at}`).join('|');
  if (sig !== state.clipSig) {
    state.clipSig = sig;
    const keepTop = els.clipScroller.scrollTop;
    els.clipList.innerHTML = clipColumns(texts, imgs);
    els.clipScroller.scrollTop = keepTop;
  }

  // 吸附胶囊：条数 + 最近一条
  els.dockClipCount.textContent = String(items.length);
  els.dockClipTitle.textContent = items.length ? clipLabel(items[0], 32) : '暂无记录';
  if (state.tab === 'clip') renderHeader();
  refreshDockTitle();
}

/* 一条记录的 HTML */
function clipRowHTML(it) {
  const isImg = it.kind === 'image';
  const tip = isImg
    ? `点击把这张图复制回剪贴板 · ${clipSize(it.bytes)}`
    : clipPreview(it.text, 200);
  const thumb = isImg && it.thumb
    ? `<span class="clip__thumb"><img src="${it.thumb}" alt=""></span>`
    : '';
  const body = isImg
    ? `<span class="clip__txt"><b class="clip__kind">图片</b>${it.w && it.h ? ` ${it.w}×${it.h}` : ''} · ${clipSize(it.bytes)}</span>`
    : `<span class="clip__txt">${MD.escapeHTML(clipPreview(it.text))}</span>`;
  return `
    <div class="clip${isImg ? ' clip--img' : ''}" data-id="${escapeAttr(it.id)}" title="${escapeAttr(tip)}">
      ${thumb}
      ${body}
      <span class="clip__meta">${timeAgo(it.at)}</span>
      <button class="clip__del" data-act="delclip" title="从历史里删掉这一条">
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor"
             stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"></path></svg>
      </button>
    </div>`;
}

/* 一条图片记录的卡片：缩略图在上，尺寸 / 体积 / 时间在下 */
function clipTileHTML(it) {
  const dim = it.w && it.h ? `${it.w}×${it.h}` : '图片';
  const tip = `点击把这张图复制回剪贴板 · ${clipSize(it.bytes)}`;
  return `
    <div class="cliptile" data-id="${escapeAttr(it.id)}" title="${escapeAttr(tip)}">
      <span class="cliptile__img">
        ${it.thumb ? `<img src="${it.thumb}" alt="" draggable="false">` : '<i>无预览</i>'}
      </span>
      <span class="cliptile__meta"><b>${dim}</b><i>${clipSize(it.bytes)}</i></span>
      <span class="cliptile__time">${timeAgo(it.at)}</span>
      <button class="clip__del cliptile__del" data-act="delclip" title="从历史里删掉这一条">
        <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor"
             stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"></path></svg>
      </button>
    </div>`;
}

/* 文字和图片分列：左边一列文字，右边一列图片，各自「新的在上」 */
function clipColumns(texts, imgs) {
  const col = (title, n, body, empty) => `
    <div class="clipcol">
      <div class="clipsect"><span>${title}</span><b>${n}</b></div>
      ${body || `<p class="clipcol__empty">${empty}</p>`}
    </div>`;
  return `<div class="clipcols">
    ${col('文字', texts.length, texts.map(clipRowHTML).join(''), '复制的文字会进这一列')}
    ${col('图片', imgs.length, imgs.map(clipTileHTML).join(''), '复制的图片会进这一列')}
  </div>`;
}

/* ---------------- 分类切换 ---------------- */

/* ---------------- 拖入 .md：合并新增，不覆盖原文件 ---------------- */

const RE_TASK_LINE = /^(\s*)[-*+]\s+\[([ xX])\]\s*(.*)$/;

function rawTaskText(line) {
  const m = String(line || '').match(RE_TASK_LINE);
  return m ? m[3] : String(line || '');
}

function normTask(text) {
  return String(text || '')
    .replace(/^\s*!{1,2}\s*/, '')   // 优先级标记不参与去重
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/* 从标题里抠出日期，用来给新分组找插入位置：2026年12月6号 / 12-06 / 2026/12/6 都认 */
function dateKey(text) {
  const s = String(text || '');
  let m = s.match(/(\d{4})\s*[年\-\/\.]\s*(\d{1,2})\s*[月\-\/\.]\s*(\d{1,2})/);
  let y = null;
  let mo = null;
  let d = null;
  if (m) {
    y = Number(m[1]);
    mo = Number(m[2]);
    d = Number(m[3]);
  } else {
    m = s.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/);
    if (m) {
      mo = Number(m[1]);
      d = Number(m[2]);
    }
  }
  if (mo == null || d == null) return null;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  if (y == null) y = new Date().getFullYear();
  return y * 10000 + mo * 100 + d;
}

/* 把另一个 md 里的待办并进来：同标题的追加到该组末尾，新标题按日期插到合适位置 */
async function mergeImported(content, fileName) {
  const curLines = lines();
  const curNodes = MD.parse(state.md.content).nodes;
  const curSecs = MD.sections(curNodes).filter((s) => s.line >= 0);

  const seen = new Set(
    curNodes.filter((n) => n.kind === 'task').map((n) => normTask(rawTaskText(curLines[n.line])))
  );
  const byTitle = new Map(curSecs.map((s) => [String(s.text || '').trim().toLowerCase(), s]));

  const doc = MD.parse(content);
  const impLines = content.split(/\r?\n/);
  let impSecs = MD.sections(doc.nodes).filter((s) => s.line >= 0);

  // 对方文件没写标题：当成一个以文件名命名的新分组
  if (!impSecs.length) {
    const loose = doc.nodes.filter((n) => n.kind === 'task');
    if (!loose.length) return { added: 0, skipped: 0 };
    impSecs = [{
      line: -1,
      level: 1,
      text: String(fileName || '导入的待办').replace(/\.(md|markdown|txt)$/i, ''),
      tasks: loose
    }];
  }

  const inserts = [];
  let added = 0;
  let skipped = 0;

  impSecs.forEach((sec) => {
    const fresh = [];
    (sec.tasks || []).forEach((t) => {
      const raw = rawTaskText(impLines[t.line]).trim();
      if (!raw) return;
      const key = normTask(raw);
      if (seen.has(key)) {
        skipped += 1;
        return;
      }
      seen.add(key);
      added += 1;
      fresh.push(`- [${t.done ? 'x' : ' '}] ${raw}`);
    });
    if (!fresh.length) return;

    const hit = byTitle.get(String(sec.text || '').trim().toLowerCase());
    if (hit) {
      // 已有同名标题：补在这一组最后一条待办后面
      const at = hit.tasks.length ? hit.tasks[hit.tasks.length - 1].line + 1 : hit.line + 1;
      inserts.push({ at, list: fresh });
      return;
    }

    // 新标题：按日期插到第一个更晚的分组前面，找不到就放文件末尾
    const key = dateKey(sec.text);
    let at = curLines.length;
    if (key != null) {
      const later = curSecs.find((s2) => {
        const k2 = dateKey(s2.text);
        return k2 != null && k2 > key;
      });
      if (later) at = later.line;
    }
    const lv = '#'.repeat(Math.min(6, Math.max(1, sec.level || 1)));
    const block = ['', `${lv} ${sec.text || '导入的待办'}`, '', ...fresh];
    // 插到文件最开头时不要留一个空行
    if (at === 0) block.shift();
    inserts.push({ at, list: block });
  });

  if (!added) return { added: 0, skipped };

  // 从后往前插，前面记录的原始行号才不会错位
  inserts.sort((a, b) => b.at - a.at).forEach((ins) => {
    curLines.splice(ins.at, 0, ...ins.list);
  });

  state.group = null;
  await commit(curLines);
  return { added, skipped };
}

/* ---------------- 拖放 ---------------- */

let dragDepth = 0;
let dragTimer = 0;

function dragHasFiles(e) {
  const t = e.dataTransfer && e.dataTransfer.types;
  return !!t && Array.from(t).indexOf('Files') >= 0;
}

function showDropMask(on) {
  els.dropMask.hidden = !on;
}

function endDrag() {
  dragDepth = 0;
  clearTimeout(dragTimer);
  dragTimer = 0;
  showDropMask(false);
  state.dragBusy = false;
  syncBusy();
  if (!state.dragRow) stopEdgeScroll();
}

window.addEventListener('dragenter', (e) => {
  if (!dragHasFiles(e)) return;
  e.preventDefault();
  dragDepth += 1;
  // 吸附态太小，拖东西过来先展开，不然没地方放
  if (state.mode !== 'open') api.setMode('open');
  state.dragBusy = true;
  syncBusy();
  showDropMask(true);
  startEdgeScroll();
});

window.addEventListener('dragover', (e) => {
  if (!dragHasFiles(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  showDropMask(true);
  // 拖到窗口外松手时收不到 drop/leave，用这个兜底把状态复原
  clearTimeout(dragTimer);
  dragTimer = setTimeout(() => {
    dragTimer = 0;
    if (dragDepth) endDrag();
  }, 1500);
});

window.addEventListener('dragleave', (e) => {
  if (!dragHasFiles(e)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) endDrag();
});

window.addEventListener('drop', async (e) => {
  if (!dragHasFiles(e)) return;
  e.preventDefault();
  // 先清掉遮罩但保持 busy，导入过程中别自动收起
  dragDepth = 0;
  clearTimeout(dragTimer);
  dragTimer = 0;
  showDropMask(false);
  state.dragBusy = true;
  syncBusy();

  try {
  const files = Array.from(e.dataTransfer.files || []);
  if (!files.length) return;
  if (state.panelOpen) openPanel(false);

  let added = 0;
  let skipped = 0;
  let bad = 0;

  for (const f of files) {
    const p = (api.getPathForFile && api.getPathForFile(f)) || '';
    if (!/\.(md|markdown|txt)$/i.test(p || f.name || '')) {
      bad += 1;
      continue;
    }
    const res = await api.readTextFile(p);
    if (!res || !res.ok) {
      toast(res && res.error ? res.error : '读取失败');
      bad += 1;
      continue;
    }
    const r = await mergeImported(res.content, f.name || basename(p));
    added += r.added;
    skipped += r.skipped;
  }

  if (bad) toast('只支持拖入 .md 文件');
  else if (added) toast(`已导入 ${added} 条待办${skipped ? `，跳过 ${skipped} 条重复` : ''}`);
  else if (skipped) toast(`没有新的待办，${skipped} 条都已存在`);
  else toast('这个文件里没有待办');
  } finally {
    endDrag();
  }
});

/* ---------------- 外接设备 ----------------
   数据来自主进程推来的 ui:devices（常驻 PowerShell 读 PnP）。
   这里只管画：类型图标、名字、连接方式、插在哪个口、接上多久、电量。
   电量只有蓝牙这类真会上报的设备才有，2.4G 接收器读不到就写「—」，不瞎猜。 */

const DEV_ICONS = {
  keyboard: '<rect x="2.5" y="7" width="19" height="10" rx="2.2"></rect><path d="M6.2 10.6h.01M9.2 10.6h.01M12.2 10.6h.01M15.2 10.6h.01M18 10.6h.01M7.6 13.9h8.8"></path>',
  mouse: '<rect x="7.6" y="2.6" width="8.8" height="18.8" rx="4.4"></rect><path d="M12 3.6v5.2"></path>',
  audio: '<path d="M4 14.4v-2.2a8 8 0 0 1 16 0v2.2"></path><rect x="2.4" y="13.2" width="4.2" height="6.8" rx="2.1"></rect><rect x="17.4" y="13.2" width="4.2" height="6.8" rx="2.1"></rect>',
  gamepad: '<path d="M8 8.6h8a4.2 4.2 0 0 1 4.1 3.5l.6 3.7a2.7 2.7 0 0 1-4.8 2l-1.3-1.6H9.4l-1.3 1.6a2.7 2.7 0 0 1-4.8-2l.6-3.7A4.2 4.2 0 0 1 8 8.6z"></path><path d="M7.2 12.4h.01M9.5 10.1h.01M16 12.2h.01M17.9 13.9h.01"></path>',
  storage: '<rect x="3" y="6" width="18" height="12" rx="2.4"></rect><path d="M6.8 10.2h9.4"></path><circle cx="17.2" cy="14.2" r="1.1"></circle>',
  camera: '<path d="M3.4 8.6h3l1.4-2.2h6.6l1.4 2.2h3a1.4 1.4 0 0 1 1.4 1.4v7a1.4 1.4 0 0 1-1.4 1.4H3.4A1.4 1.4 0 0 1 2 17V10a1.4 1.4 0 0 1 1.4-1.4z"></path><circle cx="12" cy="13.6" r="2.9"></circle>',
  hub: '<rect x="2.6" y="9.4" width="18.8" height="7" rx="2.2"></rect><path d="M6.6 12.9h.01M9.6 12.9h.01M12.6 12.9h.01M15.6 12.9h.01M18.4 12.9h.01"></path><path d="M6 9.4V6.2M12 9.4V5M18 9.4V6.2"></path>',
  other: '<circle cx="12" cy="12" r="3.1"></circle><path d="M12 2.6v2.8M12 18.6v2.8M2.6 12h2.8M18.6 12h2.8"></path>'
};

const DEV_KIND_TEXT = {
  keyboard: '键盘', mouse: '鼠标', audio: '音频', gamepad: '手柄',
  camera: '摄像头', storage: '存储', hub: '扩展坞', other: '其他'
};

/* 能力（caps）→ 中文。这些是设备自己声明能干什么，详情页逐条列出来 */
const DEV_CAP_TEXT = {
  keyboard: '键盘输入', mouse: '鼠标输入', media: '多媒体按键', systemkey: '系统按键',
  vendor: '厂商自定义通道', radio: '无线控制集合', audio: '音频', gamepad: '手柄', camera: '摄像头',
  btradio: '蓝牙设备节点'
};

/* 驱动服务名 → 中文。认不出来的原样显示，不硬编 */
const DEV_DRIVER_TEXT = {
  usbccgp: 'USB 复合设备驱动',
  HidUsb: 'HID 输入设备驱动',
  usbaudio: 'USB 音频驱动',
  usbvideo: 'USB 摄像头驱动',
  USBHUB3: 'USB 集线器驱动',
  BTHUSB: '蓝牙无线电驱动',
  BthA2dp: '蓝牙音频（A2DP）',
  BthHFEnum: '蓝牙免手持（HFP）',
  BthAvrcp: '蓝牙遥控（AVRCP）',
  HidBth: '蓝牙 HID 输入',
  disk: '磁盘驱动',
  usbprint: 'USB 打印驱动',
  usbser: 'USB 串口驱动'
};

/* 厂商：先用设备自己报的，再查 VID 表；都没有就留空，别编 */
const DEV_VENDORS = {
  '046D': '罗技 Logitech',
  '045E': '微软 Microsoft',
  '04F2': '群光 Chicony',
  '05AC': 'Apple',
  '0B05': '华硕 ASUS',
  '0C45': '松翰 Sonix',
  '1532': '雷蛇 Razer',
  '1B1C': '海盗船 Corsair',
  '258A': '中颖 SINO WEALTH',
  '2717': '小米 Xiaomi',
  '3837': '迈从 MCHOSE',
  '8087': '英特尔 Intel',
  '2109': '威锋 VIA Labs',
  '05E3': '创惟 Genesys Logic',
  '0424': 'Microchip',
  '1A40': 'Terminus',
  '0781': '闪迪 SanDisk',
  '0480': '东芝 Toshiba',
  '1058': '西数 WD',
  '0BC2': '希捷 Seagate',
  '13FE': '金士顿 Kingston'
};

function devVendor(dev) {
  const own = String(dev.vendor || '').trim();
  if (own) return own;
  return DEV_VENDORS[String(dev.vid || '').toUpperCase()] || '';
}

function devKinds(dev) {
  const parts = String((dev && dev.kind) || '').split(',').filter(Boolean);
  const order = ['keyboard', 'mouse', 'audio', 'gamepad', 'camera', 'storage', 'hub', 'other'];
  const uniq = Array.from(new Set(parts.length ? parts : ['other']));
  // 固定顺序：键盘在前、鼠标在后，列表和文案才不会一会儿一个样
  uniq.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return uniq;
}

function devKindText(dev) {
  return devKinds(dev).map((k) => DEV_KIND_TEXT[k] || DEV_KIND_TEXT.other).join(' · ');
}

function devCaps(dev) {
  return String(dev.caps || '').split(',').filter(Boolean);
}

/* 连接方式：蓝牙 / 2.4G 接收器 / USB 有线 / 集线器上行 */
function devConnText(dev) {
  if (dev.conn === 'bt') return '蓝牙';
  if (dev.kind === 'hub') return 'USB 扩展坞';
  if (dev.conn === 'radio') return '2.4G 无线（接收器）';
  return 'USB 有线';
}

/* 键鼠一体的设备（接收器、复合接口）两个 class 都在，图标按名字挑一个更像的 */
function devIcon(dev) {
  const kinds = devKinds(dev);
  let pick = kinds[0] || 'other';
  if (kinds.includes('keyboard') && kinds.includes('mouse')) {
    pick = /mouse|鼠标/i.test(String(dev.name || '')) ? 'mouse' : 'keyboard';
  }
  const svg = DEV_ICONS[pick] || DEV_ICONS.other;
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"
    stroke-linecap="round" stroke-linejoin="round">${svg}</svg>`;
}

/* 接在哪儿：本机口 / 经某个扩展坞的第几个口 */
let devHubNames = {};   // 系统报文名「USB2.1 Hub」→ 人话「小米扩展坞（USB 2.0）」
function devWhere(dev) {
  const port = Number(dev.port);
  const hasPort = Number.isFinite(port) && port > 0;
  if (dev.conn === 'bt') return '蓝牙无线';
  if (dev.kind === 'hub') return hasPort ? `插在本机 USB 口 ${port}` : 'USB 扩展坞';
  if (dev.hub) return `${devHubNames[dev.hub] || dev.hub}${hasPort ? ` · 口 ${port}` : ''}`;
  return hasPort ? `本机 USB 口 ${port}` : '';
}

function devSince(iso) {
  const t = iso ? new Date(iso).getTime() : 0;
  if (!t) return '';
  const diff = Date.now() - t;
  if (diff < 0) return '';
  if (diff < 60000) return '刚刚接入';
  if (diff < 3600000) return `已连接 ${Math.max(1, Math.floor(diff / 60000))} 分钟`;
  if (diff < 86400000) return `已连接 ${Math.round(diff / 3600000)} 小时`;
  const days = Math.floor(diff / 86400000);
  if (days < 30) return `已连接 ${days} 天`;
  return `已连接 ${Math.floor(days / 30)} 个月`;
}

function devSize(bytes) {
  const b = Number(bytes) || 0;
  if (!b) return '';
  const gb = b / 1073741824;
  return gb >= 1000 ? `${(gb / 1000).toFixed(1)} TB` : `${Math.round(gb)} GB`;
}

function devSpeedTag(dev) {
  const s = `${dev.name || ''} ${dev.model || ''}`;
  if (/USB\s*3/i.test(s)) return 'USB 3.2';
  if (/USB\s*2/i.test(s)) return 'USB 2.0';
  return '';
}

/* 扩展坞的报文名只有「USB2.1 Hub」这种干巴巴的字，列表里换成「小米扩展坞（USB 2.0）」 */
function devTitle(dev) {
  const name = String(dev.name || '未知设备');
  if (dev.kind !== 'hub') return name;
  const vendor = devVendor(dev);
  const short = vendor ? vendor.split(' ')[0] : 'USB';
  const tag = devSpeedTag(dev);
  return `${short}扩展坞${tag ? `（${tag}）` : ''}`;
}

/* 电量是从哪读来的：蓝牙走 Windows 的蓝牙电池属性，蓝牙外设才有 */
function devBattSrcText(dev) {
  if (devSize(dev.size)) return '容量（不是电量）';
  if (dev.battery === null || dev.battery === undefined || dev.battery === '') {
    if (dev.conn === 'radio') return '2.4G 接收器不转发电量';
    if (dev.conn === 'bt') return '这次没上报（部分耳机只在刚连上时报一次）';
    return 'USB 有线不上报电量';
  }
  if (dev.battFrom === 'vendor') return '厂商协议报文（0x0F 状态帧）';
  return dev.conn === 'bt' ? '系统蓝牙电量（耳机经免手持通道上报）' : '系统电池属性';
}

function devBatteryHTML(dev, online) {
  const size = devSize(dev.size);
  if (size) return `<span class="dev__batt is-none">${size}</span>`;
  const raw = dev.battery;
  if (raw === null || raw === undefined || raw === '') {
    // 2.4G 接收器、USB 供电设备在 Windows 里没有电量属性，如实写「—」
    const tip = dev.conn === 'radio'
      ? '2.4G 接收器不向系统转发电量；把这台鼠标切到蓝牙通道，Windows 就会上报百分比'
      : dev.conn === 'bt'
        ? '这台耳机这次没有上报电量（多数耳机只在刚连上时上报一次）'
        : 'USB 有线连接不向 Windows 上报电量';
    return `<span class="dev__batt is-none" title="${online ? tip : '设备不在线'}">电量 —</span>`;
  }
  const n = Math.max(0, Math.min(100, Math.round(Number(raw) || 0)));
  const cls = n <= 15 ? 'is-crit' : n <= 35 ? 'is-low' : '';
  const from = dev.battFrom === 'vendor'
    ? `（厂商状态报文，接收器不向 Windows 转发电量，这个数是直接问接收器要的）`
    : '';
  return `<span class="dev__batt ${cls}" title="电量 ${n}%${from}">
    <span class="dev__battbar"><i style="width:${n}%"></i></span>${n}%</span>`;
}

/* 行右侧上格：扩展坞没有电量，位置让给「下游接了几台」 */
function devRightTopHTML(dev, online) {
  if (dev.kind === 'hub') {
    const n = Number(dev.ifaces) || 0;
    return `<span class="dev__batt is-none" title="这个集线器下游接了 ${n} 台设备">${n ? `${n} 台设备` : '空闲口'}</span>`;
  }
  return devBatteryHTML(dev, online);
}

/* CM 的 problem code → 人话。常见的那几个翻出来，别的给代码 */
const DEV_PROBLEM_TEXT = {
  0: '', 1: '未配置', 3: '驱动加载失败', 10: '无法启动', 12: '资源不足',
  14: '需重启', 18: '需重新安装驱动', 19: '注册表损坏', 21: '正在移除',
  22: '已禁用', 24: '设备未就绪', 28: '驱动未安装', 31: '驱动无法加载',
  32: '驱动服务异常', 37: '驱动初始化失败', 39: '驱动损坏', 43: '设备报告故障',
  45: '当前未接入'
};

function devProblemText(dev) {
  const code = Number(dev.problem) || 0;
  if (!code) return '';
  return DEV_PROBLEM_TEXT[code] || `异常（代码 ${code}）`;
}

function devStateText(dev, online) {
  if (!online) return '已拔下';
  const bad = devProblemText(dev);
  if (bad) return bad;
  // 蓝牙这一条只在节点在线时才出现，所以是「已连接」，不是「已配对」
  if (dev.conn === 'bt') return '已连接';
  if (devKinds(dev).includes('storage')) return '已挂载';
  if (dev.kind === 'hub') return '已连接';
  return '在用';
}

/* 一行里放不下的（型号、接口数、能力）都收进详情页 */
function devRowHTML(dev, online, isNew) {
  const vendor = devVendor(dev);
  const meta = dev.kind === 'hub'
    ? ['扩展坞', String(dev.name || '')].filter(Boolean).join(' · ')
    : [vendor, devKindText(dev), devConnText(dev)].filter(Boolean).join(' · ');
  const sub = [devWhere(dev), devSince(dev.since)].filter(Boolean).join(' · ');
  const name = devTitle(dev);
  const tip = [name, dev.kind === 'hub' ? '' : String(dev.name || ''), meta, sub, online ? '' : '这台设备已经不在位了']
    .filter(Boolean).join('\n');
  return `
    <div class="dev${online ? '' : ' is-off'}${isNew ? ' is-new' : ''}" data-id="${escapeAttr(dev.id)}" title="${escapeAttr(tip)}">
      <span class="dev__ico">${devIcon(dev)}</span>
      <span class="dev__main">
        <b class="dev__name">${MD.escapeHTML(name)}</b>
        <i class="dev__meta">${MD.escapeHTML(meta)}</i>
        ${sub ? `<i class="dev__sub">${MD.escapeHTML(sub)}</i>` : ''}
      </span>
      <span class="dev__right">
        ${devRightTopHTML(dev, online)}
        <i class="dev__state">${devStateText(dev, online)}</i>
      </span>
      <span class="dev__more" aria-hidden="true">›</span>
    </div>`;
}

function devicesAgoText(at) {
  const t = at ? new Date(at).getTime() : 0;
  if (!t) return '';
  const diff = Math.max(0, Date.now() - t);
  if (diff < 15000) return '刚刚刷新';
  if (diff < 60000) return `${Math.round(diff / 1000)} 秒前刷新`;
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前刷新`;
  return '数据较旧';
}

function renderDevices() {
  if (!els.devList) return;
  const on = state.devicesOn !== false;
  const d = state.devices || {};
  const all = Array.isArray(d.devices) ? d.devices.slice() : [];
  const online = !!d.ok;

  /* 排序：键鼠在前，其次是音频、手柄、存储，同类按名字排，列表位置才不会乱跳 */
  const order = ['keyboard', 'mouse', 'audio', 'gamepad', 'camera', 'storage', 'hub', 'other'];
  devHubNames = {};
  all.forEach((x) => { if (x.kind === 'hub' && x.name) devHubNames[x.name] = devTitle(x); });
  all.sort((a, b) => {
    const ka = order.indexOf(devKinds(a)[0]);
    const kb = order.indexOf(devKinds(b)[0]);
    if (ka !== kb) return (ka < 0 ? 9 : ka) - (kb < 0 ? 9 : kb);
    return String(a.name || '').localeCompare(String(b.name || ''), 'zh-Hans-CN');
  });

  /* 插上 / 拔掉：拿上一帧的 id 集合比一下，第一次拿到数据时不弹 */
  const ids = all.map((x) => x.id);
  const fresh = new Set();
  if (state.devSeen) {
    const added = all.filter((x) => !state.devSeen.has(x.id));
    const gone = Array.from(state.devSeen).filter((id) => !ids.includes(id));
    added.forEach((x) => fresh.add(x.id));
    if (added.length === 1 && gone.length === 0) toast(`已接入 ${added[0].name || '新设备'}`);
    else if (added.length > 1 && gone.length === 0) toast(`接入了 ${added.length} 台设备`);
    else if (gone.length && !added.length && state.tab === 'devices') toast('有设备已拔下');
    else if (added.length && gone.length) toast('设备连接有变化');
  }
  state.devSeen = new Set(ids);
  state.devFresh = fresh;

  const sig = `${on ? 1 : 0}|${d.at || ''}|${all.map((x) => `${x.id}:${x.name}:${x.vendor}:${x.conn}:${x.hub}:${x.port}:${x.ifaces}:${x.caps}:${x.driver}:${x.battery}:${x.problem}`).join('|')}`;
  if (sig !== state.devSig) {
    state.devSig = sig;
    const keepTop = els.devScroller.scrollTop;
    if (!on) {
      els.devList.innerHTML = '';
    } else {
      els.devList.innerHTML = all.map((x) => devRowHTML(x, true, fresh.has(x.id))).join('');
      els.devScroller.scrollTop = keepTop;
      // 入场动画只播一次，别在每帧重绘时反复抖
      setTimeout(() => Array.from(els.devList.querySelectorAll('.is-new')).forEach((n) => n.classList.remove('is-new')), 700);
    }
  }

  const n = all.length;
  // 详情开着、那台设备却拔了（或面板被关掉）：把详情收起来，别停在旧数据上
  if (devDetId && (!on || !all.some((x) => x.id === devDetId))) closeDevDetail();
  els.devEmpty.hidden = on && n > 0;
  els.devScroller.style.visibility = on && n > 0 ? 'visible' : 'hidden';
  els.devEmpty.querySelector('p').textContent = on ? '没有检测到外接设备' : '设备面板已关闭';
  els.devEmpty.querySelector('small').textContent = on
    ? '插上键盘、鼠标、耳机或 U 盘，这里会自动出现'
    : '到「设置 › 外接设备」里重新打开就能继续监测';

  const head = els.devCount.parentElement;
  if (head) head.classList.toggle('is-idle', !on || !online);
  els.devCount.textContent = !on
    ? '设备面板已关闭'
    : online
      ? `${n} 台外接设备`
      : '正在识别…';
  els.devAgo.textContent = !on ? '在设置里重新打开' : online ? devicesAgoText(d.at) : '正在扫描…';
  els.devRefresh.disabled = !on;

  // 吸附胶囊：台数 + 最近一台
  if (els.dockDevCount) els.dockDevCount.textContent = String(n);
  if (els.dockDevTitle) {
    els.dockDevTitle.textContent = !on
      ? '面板已关闭'
      : n
        ? `${all[0].name}${n > 1 ? ` 等 ${n} 台` : ''}`
        : (online ? '暂无外接设备' : '正在识别…');
  }
  refreshDockTitle();
}

function setDevices(payload, on) {
  if (payload) state.devices = payload;
  if (typeof on === 'boolean') state.devicesOn = on;
  renderDevices();
}

/* ---------------- 设备详情 ----------------
   点一行展开这一台的完整信息：型号、厂商、连接方式、插在哪个口的哪一级、
   声明了哪些功能、驱动、序列号、VID:PID、接入时间、电量和状态码。
   列表里放不下的都在这儿，不再靠 hover 的 tooltip 猜。 */

let devDetId = null;

function devKV(label, value) {
  return `<div class="devkv"><span class="devkv__k">${MD.escapeHTML(label)}</span>
    <span class="devkv__v">${MD.escapeHTML(value)}</span></div>`;
}

function openDevDetail(id) {
  const all = (state.devices && Array.isArray(state.devices.devices)) ? state.devices.devices : [];
  const dev = all.find((x) => x.id === id);
  if (!dev || !els.devDet) return;
  devDetId = id;
  const all2 = all.filter((x) => x.id !== id);
  const vendor = devVendor(dev);
  const caps = devCaps(dev).map((c) => DEV_CAP_TEXT[c] || c);
  const conn = devConnText(dev);
  const where = devWhere(dev);
  const kids = dev.kind === 'hub' ? all2.filter((x) => x.hub === dev.name) : [];
  const battery = dev.kind === 'hub'
    ? '—（扩展坞由 USB 供电，没有电池）'
    : devSize(dev.size)
      ? `${devSize(dev.size)}（存储容量）`
      : (dev.battery === null || dev.battery === undefined || dev.battery === ''
        ? (dev.conn === 'radio'
          ? '读不到（接收器不转发电量；鼠标切到蓝牙通道就能读到）'
          : dev.conn === 'bt' ? '读不到（这台耳机这次没有上报电量）' : '读不到（USB 有线不上报电量）')
        : `${Math.round(Number(dev.battery))}%`);
  const rows = [
    devKV('设备名', devTitle(dev)),
    dev.kind === 'hub' ? devKV('系统报文名', String(dev.name || '—')) : '',
    devKV('型号 / 系统描述', String(dev.model || '—')),
    devKV('厂商', vendor || (dev.conn === 'bt'
      ? '系统没报（蓝牙设备通常只报名字，不报厂商）'
      : `设备未提供（VID ${String(dev.vid || '—').toUpperCase()} 不在厂商表里）`)),
    devKV('类型', devKindText(dev)),
    devKV('连接方式', conn),
    devKV('所在位置', where || '—'),
    dev.kind === 'hub'
      ? devKV('下游设备', kids.length ? `${kids.length} 台：${kids.map((k) => devTitle(k)).join('、')}` : '暂时没有设备接在这个集线器上')
      : dev.conn === 'bt'
        ? devKV('USB 接口数', '—（蓝牙无线，不占 USB 口）')
        : devKV('USB 接口数', Number(dev.ifaces) ? `${dev.ifaces} 个接口` : '1 个接口'),
    devKV('设备声明能力', caps.length ? caps.join('、') : '—'),
    devKV('驱动', DEV_DRIVER_TEXT[dev.driver] ? `${DEV_DRIVER_TEXT[dev.driver]}（${dev.driver}）` : (dev.driver || '—')),
    devKV('VID : PID', dev.vid ? `${String(dev.vid).toUpperCase()} : ${String(dev.pid).toUpperCase()}` : '—'),
    devKV(dev.conn === 'bt' ? '蓝牙地址' : '序列号 / 地址', String(dev.serial || '—')),
    devKV('接入时间', dev.since ? new Date(dev.since).toLocaleString('zh-CN') : '面板启动时已连接'),
    devKV('电量', battery),
    devKV('电量来源', devBattSrcText(dev)),
    devKV('状态', `${devStateText(dev, true)}${Number(dev.problem) ? `（code ${Number(dev.problem)}）` : ''}`)
  ];

  let evidence = '';
  if (dev.conn === 'radio') {
    evidence = '判定为 2.4G 接收器的依据：设备名里带 Wireless / Receiver，或者一个 USB 设备同时提供键盘 + 鼠标 + 厂商自定义通道——这是一发多接收器的典型特征。接收器后面真正连着的那个键盘/鼠标，Windows 是看不到的；'
      + (dev.battFrom === 'vendor'
        ? '电量是直接向接收器索取它的厂商状态报文（HID feature report 0x0F）读出来的，属于厂商私有协议，不是 Windows 的电池服务。'
        : '所以电量也读不到（接收器不转发电量）；那台鼠标切成蓝牙通道后，Windows 会通过蓝牙电池服务上报百分比。');
  } else if (dev.kind === 'hub') {
    evidence = `${dev.name || '这个集线器'} 是 USB 集线器节点（扩展坞/扩展器）。系统只报「USB2.1 Hub」这类通用名，厂商是靠着 VID ${String(dev.vid || '').toUpperCase()} 认出来的；接在它上面的设备，「所在位置」会写着经它连接。`;
  } else if (dev.conn === 'usb' && devCaps(dev).includes('radio')) {
    evidence = '这台设备声明里有「无线控制集合」——它只是 HID 里的一个用途，不代表真的支持无线（Mix 87-III 只支持有线，也带这个集合）。所以连接方式只按实际插着的接口判断，不拿这个集合当无线证据。';
  } else if (dev.conn === 'bt') {
    evidence = '蓝牙设备：系统把一只耳机的多个服务节点（设备节点、A2DP、AVRCP、免手持、GATT）按蓝牙地址聚合成一条，名字取设备节点上的友好名，'
      + (dev.battery === null || dev.battery === undefined || dev.battery === ''
        ? '电量读不到——这只耳机这次没上报（多数耳机只在刚连上时上报一次，之后才由系统记下来）。'
        : '电量是耳机自己经免手持（HFP）通道报给系统的，跟着就被记在这个耳机的「蓝牙电池」属性上——和 Windows 设置里显示的那个百分比是同一个来源。');
  }

  els.devDetTitle.textContent = devTitle(dev);
  els.devDetBody.innerHTML = rows.join('') +
    (evidence ? `<p class="devdet__note">${MD.escapeHTML(evidence)}</p>` : '') +
    `<div class="devdet__acts">
      <button class="minibtn" type="button" id="devDetCopy">复制信息</button>
      <button class="minibtn" type="button" id="devDetMgr">设备管理器</button>
    </div>`;
  els.devDet.hidden = false;
  requestAnimationFrame(() => els.devDet.classList.add('is-on'));

  const copy = els.devDetBody.querySelector('#devDetCopy');
  if (copy) {
    copy.addEventListener('click', async () => {
      const text = rows.map((r) => r.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).join('\n');
      try {
        await navigator.clipboard.writeText(`${dev.name}\n${text}`);
        toast('设备信息已复制');
      } catch {
        toast('复制失败');
      }
    });
  }
  const mgr = els.devDetBody.querySelector('#devDetMgr');
  if (mgr) mgr.addEventListener('click', () => api.openDeviceManager && api.openDeviceManager());
}

function closeDevDetail() {
  if (!els.devDet || els.devDet.hidden) return;
  devDetId = null;
  els.devDet.classList.remove('is-on');
  setTimeout(() => { if (!devDetId) els.devDet.hidden = true; }, 180);
}

function setTab(tab) {
  state.tab = tab === 'music' ? 'music' : tab === 'clip' ? 'clip' : tab === 'devices' ? 'devices' : 'todo';
  els.card.dataset.tab = state.tab;
  Array.from(els.tabs.querySelectorAll('.tab')).forEach((b) => {
    b.classList.toggle('is-active', b.dataset.tab === state.tab);
  });
  els.viewTodo.hidden = state.tab !== 'todo';
  els.viewMusic.hidden = state.tab !== 'music';
  els.viewClip.hidden = state.tab !== 'clip';
  els.viewDevices.hidden = state.tab !== 'devices';
  if (state.tab !== 'devices') closeDevDetail();
  // 音乐监听进程没人用时会自己休眠（省 70MB），点进音乐页就把它叫醒；
  // 拿回来的是主进程缓存的那一份，先画上，真数据几百毫秒后补
  if (state.tab === 'music' && api.ensureNow) {
    api.ensureNow().then((n) => {
      if (n) {
        state.now = n;
        state.nowAt = Date.now();
      }
      renderMusic();
      renderHeader();
    }).catch(() => {});
  }
  render();
  renderClip();
  renderDevices();
  renderHeader();
  /* 从别的分类切过来时音乐页刚显示出来，高度还是 0，歌词要重新算一次位置 */
  if (state.tab === 'music') {
    state.lyricIdx = -1;
    buildLyricBody();
    paintLyric();
  }
}

function buildList(nodes, skipGroupLine, active) {
  const stats = MD.groupStats(nodes);
  const statByLine = new Map(stats.map((g) => [g.line, g]));
  const out = [];

  nodes.forEach((n) => {
    // 只看某一个标题时，范围外的节点全部略过
    if (active && (n.line < active.start || n.line > active.end)) return;
    switch (n.kind) {
      case 'group': {
        // 第一组已经由大标题表达，列表里不再重复
        if (n.line === skipGroupLine) break;
        if (active && n.line === active.line) break;
        const g = statByLine.get(n.line);
        const count = g && g.total ? `${g.done}/${g.total}` : '';
        out.push(
          `<div class="group" data-line="${n.line}" data-lv="${n.level || 1}">
             <span class="group__text">${n.html || n.text}</span>
             <span class="group__line"></span>
             ${count ? `<span class="group__count">${count}</span>` : ''}
             <button class="group__del" data-act="delgroup" title="删除这个标题（下面的待办会保留）">
               <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor"
                    stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"></path></svg>
             </button>
           </div>`
        );
        break;
      }
      case 'task': {
        /* 没给这条设过颜色就用中性描边（HIG：主题色留给主操作和状态），
           只有标题/待办自带颜色时才把圆环染成那个色 */
        const color = n.color || '';
        out.push(
          `<div class="row${n.done ? ' done' : ''}" data-line="${n.line}" draggable="true" title="${escapeAttr(stripTags(n.html))}">
             <button class="row__ring" data-act="toggle"${color ? ` style="--ring:${color}"` : ''} aria-label="切换完成状态"></button>
             <div class="row__main"><span class="row__title">${n.html}</span></div>
             ${n.time ? `<span class="row__time">${timeLabel(n)}</span>` : ''}
             <button class="row__del" data-act="del" title="删除这一条">
               <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor"
                    stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"></path></svg>
             </button>
           </div>`
        );
        break;
      }
      case 'bullet': {
        const color = n.color || 'color-mix(in srgb, currentColor 40%, transparent)';
        out.push(
          `<div class="row" data-line="${n.line}">
             <span class="bullet__dot" style="background:${color}"></span>
             <div class="row__main"><span class="row__title">${n.html}</span></div>
             ${n.time ? `<span class="row__time">${timeLabel(n)}</span>` : ''}
           </div>`
        );
        break;
      }
      case 'ordered':
        out.push(
          `<div class="row" data-line="${n.line}">
             <span class="num">${n.num}</span>
             <div class="row__main"><span class="row__title">${n.html}</span></div>
           </div>`
        );
        break;
      case 'quote':
        out.push(`<div class="quote" data-line="${n.line}">${n.html}</div>`);
        break;
      case 'code':
        out.push(`<div class="code" data-line="${n.line}">${n.html}</div>`);
        break;
      case 'hr':
        out.push('<div class="hr"></div>');
        break;
      case 'text':
        out.push(`<div class="text" data-line="${n.line}">${n.html}</div>`);
        break;
      default:
        break;
    }
  });

  return out.join('');
}

function updateFade() {
  const s = els.scroller;
  const fade = document.querySelector('.scroller__fade');
  const body = document.querySelector('.body');
  if (fade) fade.style.opacity = s.scrollTop > 6 ? '1' : '0';
  if (body) {
    const more = s.scrollHeight - s.scrollTop - s.clientHeight > 6;
    body.classList.toggle('is-more', more && s.scrollHeight > s.clientHeight + 4);
  }
}

/* ---------------- 写回 md ---------------- */

function lines() {
  return state.md.content.split(/\r?\n/);
}

async function commit(nextLines, focusLine) {
  const eol = /\r\n/.test(state.md.content) ? '\r\n' : '\n';
  state.md.content = nextLines.join(eol);
  render();
  if (typeof focusLine === 'number') {
    requestAnimationFrame(() => {
      const el = els.list.querySelector(`[data-line="${focusLine}"]`);
      if (el) el.scrollIntoView({ block: 'nearest' });
      updateFade();
    });
  }
  const res = await api.writeMd(state.md.content);
  if (!res || !res.ok) toast('保存失败，文件可能被占用');
}

function toggleTask(line) {
  const arr = lines();
  const src = arr[line];
  if (typeof src !== 'string' || !/\[[ xX]\]/.test(src)) return;
  const nextDone = !/\[[xX]\]/.test(src);
  arr[line] = src.replace(/\[[ xX]\]/, nextDone ? '[x]' : '[ ]');
  commit(arr);
}

function removeLine(line) {
  const arr = lines();
  if (line < 0 || line >= arr.length) return;
  arr.splice(line, 1);
  shiftGroupAfterRemove(line);
  commit(arr);
}

/* 删掉一行后，下面所有行号都上移一位；选中的标题跟着挪，否则会指到别的分组 */
function shiftGroupAfterRemove(line) {
  if (state.group === null) return;
  if (state.group === line) state.group = null;
  else if (state.group > line) state.group -= 1;
}

/* 删标题只删那一行 #，底下的待办原样留着（会归到上一个分组） */
function removeHeading(line) {
  const arr = lines();
  if (line < 0 || line >= arr.length) return;
  const src = String(arr[line] || '');
  const isHeading = /^\s*#{1,6}\s+/.test(src) || /^\s*<h[1-6][\s>]/i.test(src);
  if (!isHeading) return;
  arr.splice(line, 1);
  // 顺带收掉因此多出来的空行，别让文件里攒一串空白
  const blank = (s) => s === undefined || !String(s).trim();
  if (blank(arr[line]) && blank(arr[line - 1])) arr.splice(line, 1);
  else if (line === 0 && blank(arr[0])) arr.splice(0, 1);
  shiftGroupAfterRemove(line);
  commit(arr);
  toast('已删除标题，下面的待办还留着');
}

/* ---------------- 就地编辑：标题 / 待办 / 行尾时间 ---------------- */

/* 把一行拆成「前缀（缩进、项目符号、勾选框）+ 可编辑正文 + 行尾时间」。
   编辑只动正文，前后缀原样拼回去，所以 - [ ] 和缩进不会被吃掉。 */
function splitLine(src) {
  let m;
  /* 待办：- [ ] 正文 09:30 */
  if ((m = src.match(/^(\s*[-*+]\s+\[[ xX]\]\s*)([\s\S]*)$/))) return splitTime(m[1], m[2]);
  /* 标题：# 正文 ### */
  if ((m = src.match(/^(\s*#{1,6}\s+)([\s\S]*?)(\s*#*)$/))) {
    return { prefix: m[1], body: m[2], time: '', tail: m[3] || '' };
  }
  /* md 里直接写的 <h2>标题</h2> */
  if ((m = src.match(/^(\s*<h([1-6])[^>]*>)([\s\S]*?)((?:<\/h\2>)?\s*)$/i))) {
    return { prefix: m[1], body: m[3].replace(/<[^>]*>/g, '').trim(), time: '', tail: m[4] || '' };
  }
  if ((m = src.match(/^(\s*[-*+]\s+)([\s\S]*)$/))) return splitTime(m[1], m[2]);
  if ((m = src.match(/^(\s*\d+[.)]\s+)([\s\S]*)$/))) return splitTime(m[1], m[2]);
  if ((m = src.match(/^(\s*>\s?)([\s\S]*)$/))) return { prefix: m[1], body: m[2], time: '', tail: '' };
  return { prefix: (src.match(/^\s*/) || [''])[0], body: src.trim(), time: '', tail: '' };
}

function splitTime(prefix, rest) {
  /* 行尾允许「HH:MM」「MM-DD HH:MM」「YYYY-MM-DD HH:MM」，日期原样带走 */
  const t = rest.match(/\s((?:\d{4}-)?\d{1,2}-\d{1,2}\s+)?(\d{1,2}:\d{2})\s*$/);
  if (t && t.index > 0) {
    return {
      prefix,
      body: rest.slice(0, t.index).trimEnd(),
      date: t[1] ? t[1].trim() : '',
      time: t[2],
      tail: ''
    };
  }
  return { prefix, body: rest, date: '', time: '', tail: '' };
}

function joinLine(parts) {
  const when = parts.time
    ? ' ' + (parts.date ? parts.date + ' ' : '') + parts.time
    : '';
  return parts.prefix + parts.body + (parts.tail || '') + when;
}

/* 双击文字进入编辑：正文直接变成可编辑区，回车存、Esc 撤、点别处也算存 */
function beginEdit(el, line, kind) {
  if (!el || state.editing) return;
  const arr = lines();
  const src = arr[line];
  if (typeof src !== 'string') return;
  const parts = splitLine(src);
  if (!parts) return;

  const info = {
    el,
    line,
    kind: kind || 'body',
    old: el.innerHTML,
    src,
    done: false
  };
  state.editing = info;

  /* 时间那一栏只放时间，正文编辑显示不带时间的原文 */
  el.textContent = info.kind === 'time'
    ? (parts.time ? (parts.date ? `${parts.date} ${parts.time}` : parts.time) : '')
    : parts.body;
  el.classList.add('is-editing');
  el.setAttribute('contenteditable', 'plaintext-only');
  el.spellcheck = false;
  /* 编辑期间别让面板因为鼠标移开就收起来 */
  syncBusy();

  /* 先聚焦再全选，否则选区会被 focus 清掉 */
  el.focus();
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);

  const finish = (save) => {
    if (info.done) return;
    info.done = true;
    el.removeAttribute('contenteditable');
    el.classList.remove('is-editing');
    state.editing = null;
    syncBusy();
    /* 退出编辑就把焦点摘掉：留着焦点会在正文上留一圈系统焦点描边
       （Windows 的焦点环跟着强调色走，这台机器是土黄色，看着像多出一条黄边） */
    if (document.activeElement === el) el.blur();
    if (!save) {
      el.innerHTML = info.old;
      return;
    }
    const next = String(el.textContent || '').replace(/\s+/g, ' ').trim();
    applyEdit(info, next);
  };

  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      finish(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      finish(false);
    }
  });
  el.addEventListener('blur', () => finish(true));
  /* 粘贴只收纯文本，免得把一坨 html 塞进来撑坏 md */
  el.addEventListener('paste', (e) => {
    e.preventDefault();
    const txt = ((e.clipboardData || window.clipboardData).getData('text') || '').replace(/[\r\n]+/g, ' ');
    document.execCommand('insertText', false, txt);
  });
}

function applyEdit(info, next) {
  const arr = lines();
  const src = arr[info.line];
  if (typeof src !== 'string') return;
  const parts = splitLine(src);

  if (info.kind === 'time') {
    if (!next) {
      /* 清空时间 = 把行尾时间（连同日期）删掉 */
      parts.date = '';
      parts.time = '';
      parts.tail = parts.tail || '';
    } else {
      const t = next.match(/^((?:\d{4}-)?\d{1,2}-\d{1,2}\s+)?(\d{1,2}:\d{2})$/);
      if (!t) {
        toast('时间要写成 09:30，或 12-15 09:30');
        render();
        return;
      }
      parts.date = t[1] ? t[1].trim() : '';
      parts.time = t[2];
    }
  } else {
    if (!next) {
      toast('内容不能为空，想删就点右边的 ×');
      render();
      return;
    }
    parts.body = next;
  }

  const out = joinLine(parts);
  if (out === src) return;
  arr[info.line] = out;
  commit(arr, info.line);
  toast(info.kind === 'time' ? '时间已更新' : '已保存修改');
}

function addTask(text, target, when) {
  const value = String(text || '').trim();
  if (!value) return null;
  /* 提醒时间就是行尾那一段：今天写 HH:MM，别的日子写 MM-DD HH:MM */
  const stamp = when && when.hm ? formatWhen(when.date, when.hm) : '';
  const item = stamp ? `- [ ] ${value} ${stamp}` : `- [ ] ${value}`;

  const arr = lines();
  if (!arr.length || (arr.length === 1 && !arr[0].trim())) {
    state.group = 0;
    return commit(['# 今天', '', item], 2);
  }

  // 在文件末尾新建一个标题，并把这条待办放到它下面
  if (target && target.kind === 'new') {
    const level = Math.min(3, Math.max(1, Number(target.level) || 2));
    const title = String(target.title || '').trim() || '今天';
    while (arr.length && !arr[arr.length - 1].trim()) arr.pop();
    const headLine = arr.length + 1;
    arr.push('', '#'.repeat(level) + ' ' + title, '', item);
    state.group = headLine;
    return commit(arr, headLine + 2);
  }

  // 指定了标题：插到这个标题的最后一个待办后面
  if (target && Number(target.line) >= 0) {
    const sec = (state.sections || []).find((s) => s.line === Number(target.line));
    if (sec) {
      const at = sec.tasks.length ? sec.tasks[sec.tasks.length - 1].line + 1 : sec.line + 1;
      arr.splice(at, 0, item);
      return commit(arr, at);
    }
  }

  const nodes = MD.parse(state.md.content).nodes;
  const firstGroup = nodes.find((n) => n.kind === 'group');
  let at = -1;

  if (firstGroup) {
    const nextGroup = nodes.find((n) => n.kind === 'group' && n.line > firstGroup.line);
    const limit = nextGroup ? nextGroup.line : Infinity;
    const groupTasks = nodes.filter(
      (n) => n.kind === 'task' && n.line > firstGroup.line && n.line < limit
    );
    at = groupTasks.length
      ? groupTasks[groupTasks.length - 1].line + 1
      : firstGroup.line + 1;
  }

  if (at < 0) {
    const tasks = nodes.filter((n) => n.kind === 'task');
    if (tasks.length) {
      at = tasks[tasks.length - 1].line + 1;
    } else {
      while (arr.length && !arr[arr.length - 1].trim()) arr.pop();
      at = arr.length;
    }
  }

  arr.splice(at, 0, item);
  return commit(arr, at);
}

/* ---------------- 到点提醒（展示侧） ----------------
   时间判断在主进程（窗口收进托盘后渲染层会被降频，靠不住）：
   主进程算到点后弹独立小窗，再发 remind:hit 过来，这边负责
   切到待办页、展开卡片、把那一条滚进视野并描一圈主题色。 */

const pad2 = (n) => String(n).padStart(2, '0');

/* '9:5' / '09:30' / '0930' 之类都收进来，统一成 HH:MM；不合法返回空串 */
function normHM(v) {
  const s = String(v || '').trim();
  const m = s.match(/^(\d{1,2})[:：](\d{1,2})$/) || s.match(/^(\d{1,2})(\d{2})$/);
  if (!m) return '';
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return '';
  return `${pad2(h)}:${pad2(mi)}`;
}

/* '12-15' / '2026-12-15' 都收；空串表示「没写日期 = 今天」 */
function normDate(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  const m = s.match(/^(?:(\d{4})-)?(\d{1,2})-(\d{1,2})$/);
  if (!m) return '';
  const y = m[1] ? Number(m[1]) : new Date().getFullYear();
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return m[1] ? `${y}-${pad2(mo)}-${pad2(d)}` : `${pad2(mo)}-${pad2(d)}`;
}

function dateToISO(y, mo, d) {
  return `${y}-${pad2(mo)}-${pad2(d)}`;
}

/* 把「12-15 + 09:30」拼成一个真实时间点；不合法返回 null */
function whenToDate(date, hm) {
  const t = normHM(hm);
  if (!t) return null;
  const [h, mi] = t.split(':').map(Number);
  const d = normDate(date);
  let y, mo, day;
  if (!d) {
    const now = new Date();
    y = now.getFullYear();
    mo = now.getMonth() + 1;
    day = now.getDate();
  } else if (d.length > 5) {
    [y, mo, day] = d.split('-').map(Number);
  } else {
    const [m2, d2] = d.split('-').map(Number);
    y = new Date().getFullYear();
    mo = m2;
    day = d2;
  }
  const out = new Date(y, mo - 1, day, h, mi, 0, 0);
  if (out.getMonth() !== mo - 1 || out.getDate() !== day) return null;  // 2-30 这种
  return out;
}

/* 行尾怎么写：今天只写 HH:MM，今年写 MM-DD HH:MM，跨年写全 */
function formatWhen(date, hm) {
  const t = normHM(hm);
  if (!t) return '';
  const d = normDate(date);
  if (!d) return t;
  const now = new Date();
  const when = whenToDate(d, t);
  if (!when) return t;
  const sameDay = when.getFullYear() === now.getFullYear()
    && when.getMonth() === now.getMonth()
    && when.getDate() === now.getDate();
  if (sameDay) return t;
  if (when.getFullYear() === now.getFullYear()) return `${pad2(when.getMonth() + 1)}-${pad2(when.getDate())} ${t}`;
  return `${when.getFullYear()}-${pad2(when.getMonth() + 1)}-${pad2(when.getDate())} ${t}`;
}

/* 列表右侧显示：今天的只显示时间，别的日子带上日期 */
function timeLabel(n) {
  const t = n && n.time ? n.time : '';
  const d = n && n.date ? n.date : '';
  if (!t) return '';
  if (!d) return t;
  return `${d} ${t}`;
}

function nowHM() {
  const d = new Date();
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function fireReminder(items) {
  const list = (items || []).filter((i) => i && i.text);
  if (!list.length) return;
  const first = list[0];
  const names = list.map((i) => i.text).join('、');
  const short = names.length > 28 ? `${names.slice(0, 28)}…` : names;
  toast(`提醒：${short}`);
  // 占住 busy，别刚展开就被鼠标移出逻辑收回去了
  holdBusy('remind', 15000);
  if (state.tab !== 'todo') setTab('todo');
  state.group = null;          // 清掉「只看某个标题」，保证那一条在视野里
  render();
  api.setMode('open');
  /* 展开是 560ms 的尺寸动画，等窗口长开了再滚：
     早滚会按折叠时的高度算位置，滚不到那一行。 */
  setTimeout(() => {
    let el = els.list.querySelector(`[data-line="${first.line}"]`);
    /* md 被外部改过的话行号会错位，退一步按文字找 */
    if (!el || !el.textContent.includes(first.text.slice(0, 6))) {
      el = [...els.list.querySelectorAll('.row[draggable="true"]')]
        .find((r) => r.textContent.includes(first.text)) || el;
    }
    if (!el) return;
    const sc = el.closest('.scroller');
    el.classList.add('is-remind');
    if (sc) {
      // 滚动条平时是锁着的（overflow:hidden），提醒期间临时放开才能滚
      sc.classList.add('is-remindview');
      el.scrollIntoView({ block: 'center' });
      // 兜底：滚动容器没动就直接按可视区居中算一次
      const er = el.getBoundingClientRect();
      const sr = sc.getBoundingClientRect();
      if (er.top < sr.top || er.bottom > sr.bottom) {
        sc.scrollTop += er.top - sr.top - (sc.clientHeight - er.height) / 2;
      }
      setTimeout(() => sc.classList.remove('is-remindview'), 5200);
    }
    setTimeout(() => el.classList.remove('is-remind'), 4600);
    updateFade();
  }, 640);
}

/* 提醒小窗上按了「标记完成 / 5 分钟后再提醒」 */
function handleRemindAction(payload) {
  const action = payload && payload.action;
  const items = (payload && Array.isArray(payload.items)) ? payload.items : [];
  if (!action || !items.length) return;
  const arr = lines();
  let changed = false;
  /* 主进程给的 text 是剥过 markdown 的纯文本，行里还带着 ** 和链接，比对前先抹平 */
  const flat = (s) => String(s || '').replace(/[*_~`]/g, '').replace(/\[(.*?)\]\([^)]*\)/g, '$1');

  items.forEach((it) => {
    const text = flat(it.text);
    let idx = Number(it.line);
    if (idx < 0 || idx >= arr.length || typeof arr[idx] !== 'string'
      || !flat(arr[idx]).includes(text.slice(0, 6))) {
      idx = arr.findIndex((l) => /^\s*[-*+]\s+\[ \]/.test(l) && flat(l).includes(text));
    }
    if (idx < 0 || typeof arr[idx] !== 'string') return;

    if (action === 'done') {
      const next = arr[idx].replace(/^(\s*[-*+]\s+)\[\s\]/, '$1[x]');
      if (next !== arr[idx]) { arr[idx] = next; changed = true; }
      return;
    }

    if (action === 'snooze') {
      const parts = splitLine(arr[idx]);
      if (!parts) return;
      const next = new Date(Date.now() + 5 * 60 * 1000);
      next.setSeconds(0, 0);
      const hm = `${pad2(next.getHours())}:${pad2(next.getMinutes())}`;
      const sameDay = next.toDateString() === new Date().toDateString();
      parts.date = sameDay ? '' : `${pad2(next.getMonth() + 1)}-${pad2(next.getDate())}`;
      parts.time = hm;
      const line = joinLine(parts);
      if (line !== arr[idx]) { arr[idx] = line; changed = true; }
    }
  });

  if (!changed) return;
  commit(arr);
  toast(action === 'done' ? '已标记完成' : '5 分钟后再提醒');
}

/* ---------------- 形态切换 ---------------- */

function flash(cls, ms) {
  els.card.classList.add(cls);
  setTimeout(() => els.card.classList.remove(cls), ms);
}

/* 两张卡交替：动画靠 class 触发，必须先把同名 class 摘掉再强制重排，
   否则「刚收起就又被悬停展开」时第二次不会重播。
   结束时机听动画自己的 animationend，不要再在 JS 里写死一份时长。 */
let swapSeq = 0;

function playSwap(cls) {
  const my = ++swapSeq;
  els.card.classList.remove('is-swap-open', 'is-swap-dock');
  void els.card.offsetWidth;
  els.card.classList.add(cls);

  const done = () => {
    // 已经开了新一次切换就不管了，别把新的那次提前掐掉
    if (my === swapSeq) els.card.classList.remove(cls);
  };
  // 主动画在哪张卡上：展开看面板，收起看小条（它们都比配角活得久）
  const lead = cls === 'is-swap-open' ? els.sheet : els.dock;
  if (lead) lead.addEventListener('animationend', done, { once: true });
  // 兜底：窗口被隐藏/动画被打断时 animationend 可能不来
  setTimeout(done, 2000);
}

function setMode(mode) {
  if (state.mode === mode) return;
  // 由主进程改窗口尺寸，随后 ui:mode 事件回来再切内容
  api.setMode(mode);
}

function applyModeEvent(payload) {
  if (!payload || !payload.mode) return;
  // 主进程会用递增的 seq 标记每次形态切换；晚到的旧事件直接丢掉，
  // 否则「刚收起又被展开」时会把胶囊样式套在大窗口上（巨型椭圆）
  const seq = Number(payload.seq) || 0;
  if (seq && seq < state.modeSeq) return;
  if (seq) state.modeSeq = seq;

  state.geometry = {
    zoom: payload.zoom || 1,
    padx: payload.padx || 0,
    padt: payload.padt || 0,
    padb: payload.padb || 0,
    openH: payload.openH || 0,
    // 主进程个别事件（老版本的首帧）不带 side，这时沿用上一次的值，
    // 不要回落成 top——否则侧边吸附会把胶囊横过来压在窗口角上
    side: payload.side || (state.geometry && state.geometry.side) || 'top'
  };
  layout();
  // 切换动画的时长由主进程给（正常 560ms，TK_SLOW 调试时会拉长），
  // 这样两侧不会各写一份数字对不上
  if (payload.swapMs) {
    document.documentElement.style.setProperty('--swap-dur', `${payload.swapMs}ms`);
  }
  const changed = state.mode !== payload.mode;
  state.mode = payload.mode;
  els.card.dataset.state = payload.mode;
  // 视频背景跟着显隐走：收起时暂停，展开时接着放
  syncBgMedia();
  els.card.classList.remove('is-closing');
  if (payload.mode === 'open') {
    if (changed) flash('is-opening', 820);
    // 每次展开都从头看
    requestAnimationFrame(() => {
      els.scroller.scrollTop = 0;
      updateFade();
    });
  }
  // 形态真的变了才演交替动画：缩放、分辨率变化这类「同形态重排」不演
  if (changed && payload.animate !== false) {
    playSwap(payload.mode === 'open' ? 'is-swap-open' : 'is-swap-dock');
  }
}

/* ---------------- 鼠标进出 ---------------- */

els.card.addEventListener('pointerenter', () => {
  state.hover = true;
  els.card.classList.add('is-hover');
  api.hover('enter');
});

els.card.addEventListener('pointerleave', () => {
  state.hover = false;
  state.pointerY = null;
  els.card.classList.remove('is-hover');
  stopEdgeScroll();
});

els.card.addEventListener('pointermove', (e) => {
  state.pointerY = e.clientY;
});

els.dock.addEventListener('click', (e) => {
  // 刚拖完那一下不算点击（松手时浏览器还会补一个 click）
  if (Date.now() - (state.dragEndedAt || 0) < 400) return;
  // 抓手段上按一下只是「准备拖」，不该把面板弹开
  if (e.target && e.target.closest && e.target.closest('.dock__grip')) return;
  api.setMode('open');
});

/* ---------------- 拖胶囊换边 ----------------
   按住小条尾巴那一格（抓手段）拖到任意边缘，松手时主进程按最近的边吸附并记住位置。
   只认这一格：别的位置一悬停面板就展开了，根本按不住（这也是以前「拖不动」的原因）。
   位移超过 4px 才算拖。 */
let dockPress = null;

els.dock.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  if (state.mode !== 'dock') return;
  if (!(e.target && e.target.closest && e.target.closest('.dock__grip'))) return;
  dockPress = { x: e.clientX, y: e.clientY, id: e.pointerId, dragging: false };
  try { e.target.setPointerCapture(e.pointerId); } catch { /* 个别环境不支持就算了 */ }
});

els.dock.addEventListener('pointermove', (e) => {
  if (!dockPress || dockPress.id !== e.pointerId || dockPress.dragging) return;
  if (Math.abs(e.clientX - dockPress.x) + Math.abs(e.clientY - dockPress.y) < 4) return;
  dockPress.dragging = true;
  els.card.classList.add('is-dragging');
  // 主进程开始跟着光标搬窗口（不靠这里的 mousemove：窗口自己也在动）
  if (api.dragBegin) api.dragBegin();
});

function endDockPress(e) {
  if (!dockPress) return;
  const wasDrag = dockPress.dragging;
  dockPress = null;
  els.card.classList.remove('is-dragging');
  try { if (e) els.dock.releasePointerCapture(e.pointerId); } catch { /* 忽略 */ }
  if (wasDrag) {
    state.dragEndedAt = Date.now();
    if (api.dragEnd) api.dragEnd();
    // 松手后光标还压在胶囊上，别立刻又悬停展开（主进程那边也会锁到鼠标移开为止）
    state.hoverInAt = 0;
  }
}

els.dock.addEventListener('pointerup', endDockPress);
els.dock.addEventListener('pointercancel', endDockPress);

/* ---------------- 滚动 ---------------- */

function startEdgeScroll() {
  if (state.scrollRaf) return;
  const tick = () => {
    /* 只有「正在拖」的时候才自动贴边滚：拖行排序、拖文件进来。
       以前是鼠标在卡片里就一直跑，指针停在列表上下沿 28px 内列表会自己一路滑，
       看起来像没点任何地方列表自己在动。 */
    if (!state.hover || (!state.dragRow && !state.dragBusy)) {
      state.scrollRaf = 0;
      return;
    }
    const y = state.pointerY;
    if (y != null && els.scroller.scrollHeight > els.scroller.clientHeight + 1) {
      const r = els.scroller.getBoundingClientRect();
      const edge = 28;
      let dy = 0;
      if (y > r.top - 20 && y < r.top + edge) {
        dy = -(1 - Math.max(0, y - (r.top - 20)) / (edge + 20)) * 6.5;
      } else if (y < r.bottom + 20 && y > r.bottom - edge) {
        dy = (1 - Math.max(0, r.bottom + 20 - y) / (edge + 20)) * 6.5;
      }
      if (dy) els.scroller.scrollTop += dy, updateFade();
    }
    state.scrollRaf = requestAnimationFrame(tick);
  };
  state.scrollRaf = requestAnimationFrame(tick);
}

function stopEdgeScroll() {
  if (state.scrollRaf) cancelAnimationFrame(state.scrollRaf);
  state.scrollRaf = 0;
}

els.scroller.addEventListener('scroll', updateFade, { passive: true });

// 按住列表拖动内容
let drag = null;
els.scroller.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  if (e.target.closest('button, a')) return;
  // 待办行自己带拖拽排序，别在这里再抢一次手势
  if (e.target.closest('.row[draggable="true"]')) return;
  drag = { y: e.clientY, top: els.scroller.scrollTop };
});
window.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dy = e.clientY - drag.y;
  if (Math.abs(dy) > 3) {
    els.scroller.classList.add('is-scrolling');
    els.scroller.scrollTop = drag.top - dy;
  }
});
window.addEventListener('pointerup', () => {
  if (!drag) return;
  els.scroller.classList.remove('is-scrolling');
  drag = null;
});

/* ---------------- 列表交互 ---------------- */

els.list.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const row = btn.closest('[data-line]');
  if (!row) return;
  const line = Number(row.dataset.line);
  if (btn.dataset.act === 'toggle') toggleTask(line);
  else if (btn.dataset.act === 'del') removeLine(line);
  else if (btn.dataset.act === 'delgroup') removeHeading(line);
});

/* ---------------- 拖拽排序：只允许在同一个标题内换位置 ----------------
   跨标题拖动没意义（那是「搬家」，md 里得连着标题一起动），
   所以只要落点不在同一段就直接不认，鼠标会显示禁止符号。 */

const rowDrag = { line: -1, section: -1, over: -1, after: false };

function sectionOfTask(line) {
  return (state.sections || []).find((s) => s.tasks.some((t) => t.line === line)) || null;
}

function clearDropMarks() {
  els.list.querySelectorAll('.is-drop-above, .is-drop-below').forEach((el) => {
    el.classList.remove('is-drop-above', 'is-drop-below');
  });
}

function endRowDrag() {
  els.list.querySelectorAll('.row.is-dragging').forEach((el) => el.classList.remove('is-dragging'));
  clearDropMarks();
  rowDrag.line = -1;
  rowDrag.section = -1;
  rowDrag.over = -1;
  rowDrag.after = false;
  if (!state.dragBusy) stopEdgeScroll();
  if (state.dragRow) {
    state.dragRow = false;
    syncBusy();
  }
}

/* 把 fromLine 那一条挪到 toLine 前/后 */
async function moveTaskRow(fromLine, toLine, after) {
  const arr = lines();
  if (typeof arr[fromLine] !== 'string' || fromLine === toLine) return;
  const moving = arr.splice(fromLine, 1)[0];
  const base = fromLine < toLine ? toLine - 1 : toLine;
  const at = after ? base + 1 : base;
  arr.splice(at, 0, moving);
  await commit(arr, at);
  toast('顺序已调整');
}

els.list.addEventListener('dragstart', (e) => {
  if (state.editing) { e.preventDefault(); return; }
  const row = e.target.closest('.row[draggable="true"]');
  if (!row) return;
  const line = Number(row.dataset.line);
  const sec = sectionOfTask(line);
  if (!sec) return;
  rowDrag.line = line;
  rowDrag.section = sec.line;
  rowDrag.over = -1;
  row.classList.add('is-dragging');
  try {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(line));
  } catch (err) { /* 某些环境下 setData 会抛，忽略 */ }
  state.dragRow = true;
  syncBusy();
  startEdgeScroll();
});

els.list.addEventListener('dragover', (e) => {
  if (rowDrag.line < 0) return;
  const row = e.target.closest('.row[draggable="true"]');
  if (!row) return;
  const line = Number(row.dataset.line);
  if (line === rowDrag.line) return;
  const sec = sectionOfTask(line);
  if (!sec || sec.line !== rowDrag.section) return;   // 别的标题下不收
  e.preventDefault();
  try { e.dataTransfer.dropEffect = 'move'; } catch (err) {}
  const rect = row.getBoundingClientRect();
  const after = e.clientY > rect.top + rect.height / 2;
  clearDropMarks();
  row.classList.add(after ? 'is-drop-below' : 'is-drop-above');
  rowDrag.over = line;
  rowDrag.after = after;
});

els.list.addEventListener('drop', (e) => {
  if (rowDrag.line < 0) return;
  const row = e.target.closest('.row[draggable="true"]');
  if (!row) return;
  e.preventDefault();
  e.stopPropagation();
  const from = rowDrag.line;
  const fromSection = rowDrag.section;
  const line = Number(row.dataset.line);
  const sec = sectionOfTask(line);
  const rect = row.getBoundingClientRect();
  const after = e.clientY > rect.top + rect.height / 2;
  endRowDrag();
  if (!sec || sec.line !== fromSection) return;
  if (line === from) return;
  moveTaskRow(from, line, after);
});

els.list.addEventListener('dragend', endRowDrag);

/* 双击就地编辑：点标题改标题、点正文改文字、点时间改时间 */
els.list.addEventListener('dblclick', (e) => {
  if (state.editing) return;
  const timeEl = e.target.closest('.row__time');
  const row = (timeEl || e.target).closest('[data-line]');
  if (!row) return;
  const line = Number(row.dataset.line);

  if (timeEl) {
    beginEdit(timeEl, line, 'time');
    return;
  }

  const title =
    e.target.closest('.group__text') ||
    e.target.closest('.row__title') ||
    row.querySelector('.row__title') ||
    row.querySelector('.group__text');

  if (title) {
    beginEdit(title, line, 'body');
    return;
  }
  /* 引用、普通段落这类没有标题节点的行，整行当编辑区 */
  if (row.matches('.quote, .text')) beginEdit(row, line, 'body');
});

/* 只看某个标题时，标题从列表里消失了，所以大标题也能双击改 */
els.hdTitle.addEventListener('dblclick', () => {
  if (state.tab !== 'todo' || state.editing) return;
  if (state.group === null) {
    toast('先在上面选一个标题，再双击改它');
    return;
  }
  beginEdit(els.hdTitle, state.group, 'body');
});

els.btnAdd.addEventListener('click', () => openComposer());
els.fileTag.addEventListener('click', () => api.revealMd());
if (els.hdDel) {
  els.hdDel.addEventListener('click', () => {
    if (state.group === null) return;
    const line = state.group;
    removeHeading(line);
  });
}

/* 剪贴板：点整行 = 复制回去，点 ✕ = 从历史里删掉 */
els.clipList.addEventListener('click', async (e) => {
  /* 左列是文字行 .clip，右列是图片卡 .cliptile，两种都要能点 */
  const row = e.target.closest('.clip, .cliptile');
  if (!row) return;
  const id = row.dataset.id;
  if (e.target.closest('[data-act="delclip"]')) {
    await api.removeClip(id);
    toast('已删除这条记录');
    return;
  }
  const res = await api.copyClip(id);
  if (res && res.ok) toast(res.kind === 'image' ? '图片已复制回剪贴板' : '已复制到剪贴板');
  else toast((res && res.error) || '复制失败');
  if (state.tab === 'clip') renderClip();
});

els.clipClear.addEventListener('click', async () => {
  const items = (state.clip && state.clip.items) || [];
  if (!items.length) return;
  await api.clearClip();
  toast('已清空剪贴板历史');
});

/* 分类切换 */
els.tabs.addEventListener('click', (e) => {
  const btn = e.target.closest('.tab');
  if (!btn || btn.dataset.tab === state.tab) return;
  setTab(btn.dataset.tab);
});

/* 设备页的两颗按钮 */
els.devRefresh.addEventListener('click', async () => {
  els.devRefresh.disabled = true;
  try {
    await api.refreshDevices();
    toast('正在重新扫描外接设备…');
  } catch {
    toast('刷新失败');
  } finally {
    setTimeout(() => { els.devRefresh.disabled = state.devicesOn === false; }, 1500);
  }
});

els.devMore.addEventListener('click', () => {
  if (api.openDeviceManager) api.openDeviceManager();
});

/* 点一台设备 → 从下沿滑出详情层；点遮罩以外或按 Esc 关掉 */
els.devList.addEventListener('click', (e) => {
  const row = e.target.closest('.dev');
  if (!row) return;
  openDevDetail(row.dataset.id);
});
if (els.devDetClose) els.devDetClose.addEventListener('click', closeDevDetail);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && devDetId) closeDevDetail();
});

/* 播放控制 */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function setIconHidden(el, hide) {
  if (!el) return;
  if (hide) el.setAttribute('hidden', '');
  else el.removeAttribute('hidden');
}

async function syncNow() {
  const fresh = await api.getNow();
  if (fresh) {
    state.now = fresh;
    state.nowAt = Date.now();
    renderMusic();
    renderHeader();
  }
}

async function doNow(action, position) {
  const n = state.now || {};
  const aumid = n.aumid || '';
  const before = { title: n.title || '', dur: Number(n.dur) || 0, status: n.status || '' };
  // 先给个即时反馈，别等 PowerShell 起来了才有反应
  if (action === 'toggle' && n.ok) {
    n.status = n.status === 'Playing' ? 'Paused' : 'Playing';
    state.nowAt = Date.now();
    renderMusic();
    renderHeader();
  }
  const res = await api.controlNow(action, aumid, position);
  if (res === 'none') toast('没有找到可控制的媒体会话');
  else if (res === 'unsupported') toast('这个播放器不支持该操作');
  else if (res === 'fail') toast('播放器拒绝了这次操作');
  else if (res === 'error') toast('控制失败，稍后再试');
  // 等一次轮询再取真实状态，避免界面和实际状态对不上
  await sleep(res === 'ok' ? 260 : 60);
  await syncNow();

  // 回执 ok 但界面没变化 = 播放器收下了指令却没执行，得说清楚，别让人以为按钮坏了
  if (res === 'ok') {
    const a = state.now || {};
    const sameTrack = String(a.title || '') === before.title && Number(a.dur || 0) === before.dur;
    if ((action === 'next' || action === 'prev') && sameTrack) {
      toast('播放器没有响应切歌指令');
    } else if (action === 'toggle' && String(a.status || '') === before.status) {
      toast('播放器没有响应播放/暂停');
    }
  }
}

els.viewMusic.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-now]');
  if (!btn) return;
  const act = btn.dataset.now;
  btn.disabled = true;
  try {
    await doNow(act);
  } finally {
    btn.disabled = false;
  }
});

/* 进度条点击跳转 */
els.musicProg.addEventListener('click', (e) => {
  const n = state.now || {};
  const dur = Number(n.dur) || 0;
  if (!n.ok || dur <= 0) return;
  const r = els.musicProg.getBoundingClientRect();
  const ratio = Math.min(1, Math.max(0, (e.clientX - r.left) / Math.max(1, r.width)));
  const target = ratio * dur;
  els.musicFill.style.width = `${(ratio * 100).toFixed(2)}%`;
  els.musicKnob.style.left = `${(ratio * 100).toFixed(2)}%`;
  els.musicPos.textContent = fmtTime(target);
  els.musicProg.classList.add('is-seek');
  doNow('seek', target).finally(() => els.musicProg.classList.remove('is-seek'));
});

/* 手动重新扫描媒体会话 */
els.musicRefresh.addEventListener('click', async () => {
  els.musicRefresh.disabled = true;
  toast('正在重新扫描媒体会话…');
  try {
    await api.refreshNow();
    await sleep(1200);
    await syncNow();
    const n = state.now || {};
    if (n.ok) toast(`已连接：${n.app || '媒体会话'}`);
    else if (Number(n.count) > 0) toast(`找到 ${n.count} 个会话，但都没在播放`);
    else toast('没有找到任何媒体会话');
  } finally {
    els.musicRefresh.disabled = false;
  }
});

/* 新建待办时的标题选择：按级别排序，尾巴上挂一个「新建标题」
   用窗口内自绘的下拉，不用原生 <select>——原生弹层在无边框透明窗口里
   会掉到窗口下方、被贴边裁掉或压不到最上层，表现就是「点了选不动」。 */
function composerGroupItems() {
  const secs = (state.sections || [])
    .filter((s) => s.line >= 0)
    .slice()
    .sort((a, b) => (a.level || 9) - (b.level || 9) || a.line - b.line);
  const items = secs.map((s) => ({
    value: String(s.line),
    level: s.level || 1,
    text: s.text || '未命名'
  }));
  items.push({ value: '__new__', level: 0, text: '新建标题' });
  return items;
}

function fillComposerGroups(preferNew) {
  const items = composerGroupItems();
  const secs = items.filter((it) => it.value !== '__new__');

  els.composerGroupMenu.innerHTML = items
    .map((it) => {
      const badge = it.level ? `<span class="pick__lv">${it.level}</span>` : '<span class="pick__lv pick__lv--new">＋</span>';
      return `<div class="pick__item" role="option" data-val="${it.value}">${badge}<span class="pick__itxt">${MD.escapeHTML(it.text)}</span></div>`;
    })
    .join('');

  if (preferNew || !secs.length) {
    state.composerGroup = '__new__';
  } else if (state.group !== null && secs.some((it) => it.value === String(state.group))) {
    state.composerGroup = String(state.group);
  } else {
    state.composerGroup = secs[0].value;
  }
  els.composerNewTitle.value = '';
  paintComposerPick();
  syncComposerMode();
}

/* 把当前选中项画到按钮上 + 更新菜单里的高亮 */
function paintComposerPick() {
  const items = composerGroupItems();
  const cur = items.find((it) => it.value === state.composerGroup) || items[0];
  if (!cur) return;
  state.composerGroup = cur.value;
  els.composerGroupTxt.textContent = cur.level ? `${'#'.repeat(cur.level)} ${cur.text}` : '新标题';
  els.composerGroupTxt.classList.toggle('is-new', !cur.level);
  els.composerGroupMenu.querySelectorAll('.pick__item').forEach((el) => {
    el.classList.toggle('is-on', el.dataset.val === cur.value);
  });
}

function setComposerGroup(v) {
  state.composerGroup = String(v);
  paintComposerPick();
  syncComposerMode();
}

function composerMenuOpen() {
  return !els.composerGroupMenu.hidden;
}

function openComposerMenu(open) {
  const want = open === undefined ? !composerMenuOpen() : !!open;
  els.composerGroupMenu.hidden = !want;
  els.composerPick.classList.toggle('is-open', want);
  els.composerGroup.setAttribute('aria-expanded', String(want));
  if (want) {
    const on = els.composerGroupMenu.querySelector('.pick__item.is-on');
    if (on) on.scrollIntoView({ block: 'nearest' });
    const first = els.composerGroupMenu.querySelector('.pick__item.is-on') || els.composerGroupMenu.firstElementChild;
    if (first) first.classList.add('is-cursor');
  }
}

function syncComposerMode() {
  const isNew = state.composerGroup === '__new__';
  els.composerLevel.hidden = !isNew;
  els.composerNewTitle.hidden = !isNew;
  if (isNew) requestAnimationFrame(() => els.composerNewTitle.focus());
}

function composerTarget() {
  if (state.composerGroup === '__new__') {
    return { kind: 'new', level: Number(els.composerLevel.value) || 2, title: els.composerNewTitle.value };
  }
  return { line: Number(state.composerGroup) };
}

function submitComposer() {
  const value = els.composerInput.value;
  if (!value.trim()) { els.composerInput.focus(); return; }
  const target = composerTarget();
  if (target.kind === 'new' && !String(target.title || '').trim()) {
    toast('先给新标题起个名字');
    els.composerNewTitle.focus();
    return;
  }
  addTask(value, target, state.remindPick);
  els.composerInput.value = '';
  if (target.kind === 'new') els.composerNewTitle.value = '';
  closeRemindPop();
  state.remindPick = { date: '', hm: '' };
  paintComposerRemind();
  els.composerInput.focus();
  toast('已添加');
}

/* 「提醒」小胶囊：没选时间是灰的，选了就换成主题色并把时间显示出来 */
function paintComposerRemind() {
  if (!els.composerRemind || !els.composerTime) return;
  const pick = state.remindPick || { date: '', hm: '' };
  const on = !!(pick.hm);
  els.composerRemind.classList.toggle('has-time', on);
  els.composerTime.value = on ? formatWhen(pick.date, pick.hm) : '';
  /* 带日期的写法更长，宽度跟着内容走，别把右边的提示挤掉 */
  els.composerTime.style.width = on ? `${Math.min(88, 10 + els.composerTime.value.length * 6.2)}px` : '34px';
}

/* ---------------- 日期 + 时间选择面板 ----------------
   原生 time/date 弹层在 400 宽的窗口里会被裁，这里全自己画：
   月历（可翻月、点「今天」回今天）+ 时/分步进 + 预览。 */

/* 面板里的「当前正在编辑的」值：跟确定前的临时状态分开存 */
const pick = { year: 0, month: 0, day: 0, hm: '09:00', hasDate: true };

function pickReset(from) {
  const base = from && from.hm ? whenToDate(from.date, from.hm) : null;
  const d = base && !isNaN(base.getTime()) ? base : nextRoundHalf();
  pick.year = d.getFullYear();
  pick.month = d.getMonth();
  pick.day = d.getDate();
  pick.hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  pick.hasDate = true;
}

/* 没选过时间时的默认值：下一个整点或半点 */
function nextRoundHalf() {
  const d = new Date(Date.now() + 60 * 1000);
  const m = d.getMinutes();
  d.setMinutes(m <= 30 ? 30 : 60, 0, 0);
  return d;
}

function pickStamp() {
  return new Date(pick.year, pick.month, pick.day,
    Number(pick.hm.slice(0, 2)), Number(pick.hm.slice(3, 5)), 0, 0);
}

function paintRemindPop() {
  if (!els.remindPop) return;
  const now = new Date();
  if (els.remindMonth) els.remindMonth.textContent = `${pick.year} 年 ${pick.month + 1} 月`;

  const first = new Date(pick.year, pick.month, 1);
  const lead = (first.getDay() + 6) % 7;          // 周一为一周第一天
  const daysInMonth = new Date(pick.year, pick.month + 1, 0).getDate();
  const prevDays = new Date(pick.year, pick.month, 0).getDate();
  const cells = [];
  for (let i = lead - 1; i >= 0; i--) {
    cells.push({ d: prevDays - i, out: true, month: pick.month - 1 });
  }
  for (let d = 1; d <= daysInMonth; d++) cells.push({ d, out: false, month: pick.month });
  while (cells.length % 7) {
    cells.push({ d: cells.length - lead - daysInMonth + 1, out: true, month: pick.month + 1 });
  }

  if (els.remindDays) {
    els.remindDays.innerHTML = '';
    cells.forEach((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'remind-day';
      b.textContent = String(c.d);
      const isToday = !c.out
        && pick.year === now.getFullYear() && pick.month === now.getMonth() && c.d === now.getDate();
      const isOn = !c.out && c.d === pick.day;
      if (c.out) b.classList.add('is-out');
      if (isToday) b.classList.add('is-today');
      if (isOn) b.classList.add('is-on');
      b.addEventListener('click', () => {
        if (c.out) {
          const shift = new Date(pick.year, c.month, c.d);
          pick.year = shift.getFullYear();
          pick.month = shift.getMonth();
          pick.day = shift.getDate();
        } else {
          pick.day = c.d;
        }
        paintRemindPop();
      });
      els.remindDays.append(b);
    });
  }

  if (els.remindH) els.remindH.textContent = pick.hm.slice(0, 2);
  if (els.remindM) els.remindM.textContent = pick.hm.slice(3, 5);
  if (els.remindPreview) {
    const stamp = pickStamp();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const that = new Date(stamp.getFullYear(), stamp.getMonth(), stamp.getDate());
    const diff = Math.round((that - today) / 86400000);
    let label = `${stamp.getMonth() + 1} 月 ${stamp.getDate()} 日`;
    if (diff === 0) label = '今天';
    else if (diff === 1) label = '明天';
    else if (diff === 2) label = '后天';
    else if (diff === -1) label = '昨天';
    els.remindPreview.textContent = `${label} ${pick.hm}`;
    els.remindPreview.style.color = diff < 0 || (diff === 0 && stamp.getTime() <= now.getTime())
      ? 'color-mix(in srgb, #ff453a 70%, var(--text-faint))'
      : '';
  }
}

function openRemindPop() {
  if (!els.remindPop) return;
  if (!els.remindPop.hidden) return;
  pickReset(state.remindPick);
  paintRemindPop();
  els.remindPop.hidden = false;
  els.composerRemind.classList.add('is-open');
}

function closeRemindPop() {
  if (els.remindPop) els.remindPop.hidden = true;
  if (els.composerRemind) els.composerRemind.classList.remove('is-open');
}

/* 时/分步进：时循环 0-23，分按 5 走 */
function stepPick(kind, dir) {
  let [h, m] = pick.hm.split(':').map(Number);
  if (kind === 'h') h = (h + dir + 24) % 24;
  else m = (m + dir * 5 + 60) % 60;
  pick.hm = `${pad2(h)}:${pad2(m)}`;
  paintRemindPop();
}

if (els.composerRemind) {
  els.composerRemind.addEventListener('click', () => {
    if (els.remindPop && !els.remindPop.hidden) closeRemindPop();
    else openRemindPop();
  });
}
if (els.remindPrev) {
  els.remindPrev.addEventListener('click', () => {
    pick.month -= 1;
    if (pick.month < 0) { pick.month = 11; pick.year -= 1; }
    paintRemindPop();
  });
}
if (els.remindNext) {
  els.remindNext.addEventListener('click', () => {
    pick.month += 1;
    if (pick.month > 11) { pick.month = 0; pick.year += 1; }
    paintRemindPop();
  });
}
if (els.remindToday) {
  els.remindToday.addEventListener('click', () => {
    const now = new Date();
    pick.year = now.getFullYear();
    pick.month = now.getMonth();
    pick.day = now.getDate();
    paintRemindPop();
  });
}
if (els.remindHUp) els.remindHUp.addEventListener('click', () => stepPick('h', 1));
if (els.remindHDown) els.remindHDown.addEventListener('click', () => stepPick('h', -1));
if (els.remindMUp) els.remindMUp.addEventListener('click', () => stepPick('m', 1));
if (els.remindMDown) els.remindMDown.addEventListener('click', () => stepPick('m', -1));

/* 滚轮也能调时/分，鼠标悬在数字上直接滚就行 */
[[els.remindH, 'h'], [els.remindM, 'm']].forEach(([val, kind]) => {
  if (!val || !val.parentElement) return;
  val.parentElement.addEventListener('wheel', (e) => {
    e.preventDefault();
    stepPick(kind, e.deltaY < 0 ? 1 : -1);
  }, { passive: false });
});

if (els.remindClear) {
  els.remindClear.addEventListener('click', () => {
    state.remindPick = { date: '', hm: '' };
    paintComposerRemind();
    closeRemindPop();
  });
}
if (els.remindOk) {
  els.remindOk.addEventListener('click', () => {
    const stamp = pickStamp();
    const now = new Date();
    if (stamp.getTime() < now.getTime() - 30000) {
      toast('这个时间已经过去了');
      return;
    }
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const that = new Date(stamp.getFullYear(), stamp.getMonth(), stamp.getDate());
    const dateStr = that.getTime() === today.getTime()
      ? ''
      : `${pad2(stamp.getMonth() + 1)}-${pad2(stamp.getDate())}`;
    /* 跨年的才写全日期，列表里别太长 */
    const dateFull = stamp.getFullYear() !== now.getFullYear()
      ? `${stamp.getFullYear()}-${pad2(stamp.getMonth() + 1)}-${pad2(stamp.getDate())}`
      : dateStr;
    state.remindPick = { date: dateFull, hm: pick.hm };
    paintComposerRemind();
    closeRemindPop();
  });
}

/* 点面板以外的地方就收起（点弹出层本身不算） */
document.addEventListener('mousedown', (e) => {
  if (!els.remindPop || els.remindPop.hidden) return;
  if (els.remindPop.contains(e.target)) return;
  if (els.composerRemind && els.composerRemind.contains(e.target)) return;
  closeRemindPop();
});

if (els.composerTime) {
  els.composerTime.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (els.remindPop && !els.remindPop.hidden) closeRemindPop();
      else closeComposer();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      submitComposer();
    }
  });
}

function openComposer(opts) {
  const preferNew = !!(opts && opts.newHeading);
  els.composer.hidden = false;
  els.composerInput.value = '';
  state.remindPick = { date: '', hm: '' };
  paintComposerRemind();
  state.composerOpen = true;
  openComposerMenu(false);
  closeRemindPop();
  fillComposerGroups(preferNew);
  syncBusy();
  if (!preferNew) requestAnimationFrame(() => els.composerInput.focus());
}

function closeComposer() {
  openComposerMenu(false);
  closeRemindPop();
  els.composer.hidden = true;
  els.composerInput.value = '';
  els.composerNewTitle.value = '';
  state.remindPick = { date: '', hm: '' };
  paintComposerRemind();
  state.composerOpen = false;
  // 收起后把焦点从输入框上摘掉，否则 Esc 之后会留一圈焦点描边
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  syncBusy();
}

els.composerInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    submitComposer();
  } else if (e.key === 'Escape') {
    e.stopPropagation();
    closeComposer();
  }
});

els.composerNewTitle.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    els.composerInput.focus();
  } else if (e.key === 'Escape') {
    e.stopPropagation();
    closeComposer();
  }
});

/* 标题下拉：点按钮开合，点条目选择，方向键移动，Esc/外点关闭 */
els.composerGroup.addEventListener('click', (e) => {
  e.preventDefault();
  openComposerMenu();
});

els.composerGroup.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    openComposerMenu(true);
    movePickCursor(e.key === 'ArrowDown' ? 1 : -1);
  } else if (e.key === 'Enter' && composerMenuOpen()) {
    e.preventDefault();
    const cur = els.composerGroupMenu.querySelector('.pick__item.is-cursor');
    if (cur) {
      setComposerGroup(cur.dataset.val);
      openComposerMenu(false);
      if (state.composerGroup === '__new__') els.composerNewTitle.focus();
      else els.composerInput.focus();
    }
  } else if (e.key === 'Escape') {
    e.stopPropagation();
    openComposerMenu(false);
    els.composerInput.focus();
  }
});

function movePickCursor(step) {
  const list = [...els.composerGroupMenu.querySelectorAll('.pick__item')];
  if (!list.length) return;
  let i = list.findIndex((el) => el.classList.contains('is-cursor'));
  if (i < 0) i = list.findIndex((el) => el.classList.contains('is-on'));
  list.forEach((el) => el.classList.remove('is-cursor'));
  i = (i + step + list.length) % list.length;
  list[i].classList.add('is-cursor');
  list[i].scrollIntoView({ block: 'nearest' });
}

els.composerGroupMenu.addEventListener('click', (e) => {
  const item = e.target.closest('.pick__item');
  if (!item) return;
  setComposerGroup(item.dataset.val);
  openComposerMenu(false);
  if (state.composerGroup === '__new__') els.composerNewTitle.focus();
  else els.composerInput.focus();
});

els.composerGroupMenu.addEventListener('mousemove', (e) => {
  const item = e.target.closest('.pick__item');
  if (!item) return;
  els.composerGroupMenu.querySelectorAll('.pick__item').forEach((el) => el.classList.remove('is-cursor'));
  item.classList.add('is-cursor');
});

els.composerOk.addEventListener('click', submitComposer);
els.composerCancel.addEventListener('click', closeComposer);

/* 点面板别处收起下拉 */
document.addEventListener('pointerdown', (e) => {
  if (!composerMenuOpen()) return;
  if (els.composerPick.contains(e.target)) return;
  openComposerMenu(false);
}, true);

/* 标题筛选栏 */
els.groupBar.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  const v = chip.dataset.group;
  if (v === 'new') { openComposer({ newHeading: true }); return; }
  state.group = v === 'all' ? null : Number(v);
  els.scroller.scrollTop = 0;
  render();
});

/* ---------------- 设置面板 ---------------- */

els.btnSettings.addEventListener('click', () => openPanel(true));
els.btnBack.addEventListener('click', () => openPanel(false));

function openPanel(open) {
  state.panelOpen = open;
  els.panel.classList.toggle('is-open', open);
  els.panel.setAttribute('aria-hidden', String(!open));
  // 收起时胶囊要换回「齿轮 + 开关统计」，展开时恢复原样
  els.card.classList.toggle('is-set', open);
  if (open) {
    paintDockSet();
  } else {
    // 退出设置：标题和底部细线都还原成待办的口径
    refreshDockTitle();
    const d = state.dockTodo || { total: 0, done: 0 };
    els.dockBar.style.width = `${d.total ? Math.round((d.done / d.total) * 100) : 0}%`;
  }
  // 关掉设置时把弹层占位一起清干净，别留下「永远不收起」的残留
  if (!open) holds.clear();
  syncBusy();
  if (open) buildPanel();
}

/* 设置里的原生弹层（下拉框 / 取色器 / 滑块 / 选文件对话框）会把光标
   带到卡片外面，这些时刻临时占住 busy，否则面板会在操作中途收起来。
   全部带超时兜底，事件没回来也不会卡死。 */
els.panelBody.addEventListener('pointerdown', (e) => {
  const t = e.target;
  if (!t || !t.closest) return;
  if (t.closest('select')) { holdBusy('select', 15000); return; }
  if (t.closest('input[type="color"]')) { holdBusy('color', 30000); return; }
  if (t.closest('input[type="range"]')) holdBusy('range', 8000);
});

els.panelBody.addEventListener('change', (e) => {
  const t = e.target;
  if (!t || !t.closest) return;
  if (t.closest('select')) dropBusy('select');
  else if (t.matches('input[type="color"]')) dropBusy('color');
});

els.panelBody.addEventListener('focusout', (e) => {
  const t = e.target;
  if (t && t.closest && t.closest('select')) dropBusy('select');
});

document.addEventListener('pointerup', () => dropBusy('range'));

const FONT_CANDIDATES = [
  'Microsoft YaHei UI', 'Microsoft YaHei', '微软雅黑', 'DengXian', '等线', 'SimHei', '黑体',
  'SimSun', '宋体', 'KaiTi', '楷体', 'FangSong', '仿宋', 'YouYuan', '幼圆',
  'STZhongsong', '华文中宋', 'STXihei', '华文细黑', 'HarmonyOS Sans SC', 'MiSans',
  'Alibaba PuHuiTi 3.0', 'Source Han Sans SC', 'Noto Sans SC', 'OPPO Sans',
  'Smiley Sans', '霞鹜文楷', 'LXGW WenKai', 'Source Han Serif SC', '思源宋体',
  'Segoe UI', 'Segoe UI Variable Text', 'Inter', 'Cascadia Code', 'Consolas', 'JetBrains Mono'
];

const ACCENTS = ['#4c6fff', '#7c5cff', '#bf5af2', '#ff375f', '#ff9f0a', '#30d158', '#64d2ff'];

function detectFonts() {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const probe = 'mmmmmmmmmmlli 汉字测试 WWW 123';
  const bases = ['monospace', 'serif', 'sans-serif'];
  const baseWidths = bases.map((b) => {
    ctx.font = `72px ${b}`;
    return ctx.measureText(probe).width;
  });
  return FONT_CANDIDATES.filter((name) => bases.some((b, i) => {
    ctx.font = `72px "${name}", ${b}`;
    return Math.abs(ctx.measureText(probe).width - baseWidths[i]) > 0.5;
  }));
}

let fontsCache = null;

function setRow(title, control, valueEl) {
  const row = document.createElement('div');
  row.className = 'set';
  // 滑块要占满右侧那一列，不然短短一截不好拖
  if (control.querySelector && control.querySelector('input[type="range"]')) row.classList.add('set--fill');
  const label = document.createElement('span');
  label.className = 'set__label';
  label.textContent = title;
  row.append(label);
  if (valueEl) row.append(valueEl);
  row.append(control);
  return row;
}

function sectionTitle(text, key) {
  const el = document.createElement('div');
  el.className = 'sect';
  el.textContent = text;
  if (key) el.dataset.sect = key;
  return el;
}

/* 设置大纲：把面板里的每个分组做成胶囊，点击滚过去，滚动时高亮当前分组 */

/* 点大纲时先锁住高亮：靠后的分组滚不到判定线（下面没内容了），
   不锁的话会同时亮两个，看起来像「点了没反应」。
   锁一直留到用户自己滚轮 / 拖滚动条 / 点面板为止。 */
let outlineLock = -1;

function releaseOutlineLock() {
  if (outlineLock < 0) return;
  outlineLock = -1;
  paintOutline();
}

function paintOutline() {
  if (!state.panelOpen) return;
  const btns = Array.from(els.panelOutline.children);
  if (!btns.length) return;
  const bodyBox = els.panelBody.getBoundingClientRect();
  const secs = Array.from(els.panelBody.querySelectorAll('.sect'));
  let idx = 0;
  secs.forEach((s, i) => {
    if (s.getBoundingClientRect().top - bodyBox.top <= 46) idx = i;
  });
  // 滚到底时最后一组未必能顶到判定线（它下面没有内容了），单独兜一下
  if (secs.length && els.panelBody.scrollTop + els.panelBody.clientHeight >= els.panelBody.scrollHeight - 2) {
    idx = secs.length - 1;
  }
  if (outlineLock >= 0) idx = outlineLock;
  btns.forEach((b, i) => b.classList.toggle('is-on', i === idx));
}

function buildOutline() {
  const secs = Array.from(els.panelBody.querySelectorAll('.sect'));
  els.panelOutline.innerHTML = '';
  outlineLock = -1;
  secs.forEach((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = s.textContent;
    b.dataset.idx = String(i);
    b.addEventListener('click', () => {
      const body = els.panelBody;
      const max = Math.max(0, body.scrollHeight - body.clientHeight);
      const top = s.getBoundingClientRect().top - body.getBoundingClientRect().top
        + body.scrollTop - 4;
      const target = Math.min(max, Math.max(0, top));
      // 卡片收起成吸附条时面板高度为 0，这时候滚也滚不动，直接跳过
      if (max > 0 && body.clientHeight > 0 && Math.abs(target - body.scrollTop) > 1) {
        body.scrollTo({ top: target, behavior: 'smooth' });
      }
      outlineLock = i;
      paintOutline();
    });
    els.panelOutline.append(b);
  });
  els.panelOutline.hidden = !secs.length;
  paintOutline();
}

/* 吸附位置：三选一的小分段控件（顶部正中 / 左侧 / 右侧） */
function makeSeg(key, options) {
  const wrap = document.createElement('div');
  wrap.className = 'seg3';
  // 老设置文件里可能还没有这个键，默认落在第一项上，别三段全灰
  const cur = state.settings[key] === undefined ? options[0].value : state.settings[key];
  state.settings[key] = cur;
  const btns = options.map((opt) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'seg3__btn';
    b.textContent = opt.label;
    b.title = opt.hint || '';
    b.setAttribute('aria-pressed', String(cur === opt.value));
    b.addEventListener('click', () => {
      if (state.settings[key] === opt.value) return;
      state.settings[key] = opt.value;
      btns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      api.updateSettings({ [key]: opt.value });
    });
    return b;
  });
  wrap.append(...btns);
  return wrap;
}

function makeSlider(key, min, max, step, unit, digits) {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:8px';
  const input = document.createElement('input');
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(state.settings[key]);
  const val = document.createElement('span');
  val.className = 'set__val';
  const fmt = (v) => `${Number(v).toFixed(digits)}${unit}`;
  val.textContent = fmt(state.settings[key]);
  const paint = (v) => {
    input.style.setProperty('--pct', `${((Number(v) - min) / (max - min)) * 100}%`);
  };
  paint(state.settings[key]);
  input.addEventListener('input', () => {
    const v = Number(input.value);
    val.textContent = fmt(v);
    paint(v);
    state.settings[key] = v;
    applySettings({ [key]: v });
    api.updateSettings({ [key]: v });
  });
  wrap.append(input, val);
  return wrap;
}

function makeSwitch(key) {
  const btn = document.createElement('button');
  btn.className = 'switch';
  btn.type = 'button';
  btn.setAttribute('aria-checked', String(!!state.settings[key]));
  btn.addEventListener('click', () => {
    const next = btn.getAttribute('aria-checked') !== 'true';
    btn.setAttribute('aria-checked', String(next));
    state.settings[key] = next;
    api.updateSettings({ [key]: next });
    paintDockSet();
    // 设备面板的开关直接决定那一页显示什么（关了要显示「已关闭」并停掉刷新按钮）
    if (key === 'devicesOn') {
      state.devicesOn = next;
      renderDevices();
      renderHeader();
    }
  });
  return btn;
}

function buildPanel() {
  if (!state.panelOpen) return;
  const body = els.panelBody;
  body.innerHTML = '';

  /* ------- 主题配色 ------- */
  body.append(sectionTitle('配色', 'theme'));

  const t = state.theme || { mode: 'auto', accent: '#4c6fff', scheme: 'dark' };
  const modeRow = document.createElement('div');
  modeRow.className = 'set';
  const modeLabel = document.createElement('span');
  modeLabel.className = 'set__label';
  modeLabel.textContent = '主题';
  const seg = document.createElement('div');
  seg.className = 'seg';
  [['auto', '跟随系统'], ['light', '浅色'], ['dark', '深色']].forEach(([v, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.setAttribute('aria-pressed', String(t.mode === v));
    b.addEventListener('click', async () => {
      const res = await api.updateTheme({ mode: v });
      if (res && res.ok) {
        applyTheme(res.theme);
        buildPanel();
      }
    });
    seg.append(b);
  });
  modeRow.append(modeLabel, seg);
  body.append(modeRow);

  // 强调色
  const sw = document.createElement('div');
  sw.className = 'swatches';
  ACCENTS.forEach((c) => {
    const b = document.createElement('button');
    b.className = 'sw';
    b.type = 'button';
    b.style.background = c;
    b.title = c;
    b.setAttribute('aria-pressed', String((t.accent || '').toLowerCase() === c.toLowerCase()));
    b.addEventListener('click', async () => {
      const res = await api.updateTheme({ accent: c });
      if (res && res.ok) {
        applyTheme(res.theme);
        buildPanel();
      }
    });
    sw.append(b);
  });

  const picker = document.createElement('input');
  picker.type = 'color';
  picker.value = t.accent || '#4c6fff';
  picker.title = '自定义强调色';
  picker.addEventListener('change', async () => {
    const res = await api.updateTheme({ accent: picker.value });
    if (res && res.ok) {
      applyTheme(res.theme);
      buildPanel();
    }
  });
  sw.append(picker);
  body.append(setRow('主题色', sw));

  // 主题文件
  const fileRow = document.createElement('div');
  fileRow.className = 'set set--wide';
  const fileLabel = document.createElement('span');
  fileLabel.className = 'set__label';
  fileLabel.textContent = '配色文件';
  fileLabel.title = 'config/theme.json';
  const fileBtns = document.createElement('div');
  fileBtns.className = 'pathrow';

  const edit = document.createElement('button');
  edit.className = 'minibtn';
  edit.type = 'button';
  edit.textContent = '编辑';
  edit.addEventListener('click', async () => {
    const err = await api.openTheme();
    if (err) toast('没有可打开它的程序，可手动用编辑器打开');
  });

  const reload = document.createElement('button');
  reload.className = 'minibtn';
  reload.type = 'button';
  reload.textContent = '重载';
  reload.addEventListener('click', async () => {
    const next = await api.readTheme();
    applyTheme(next);
    buildPanel();
    toast(next.error || '已重新读取 theme.json');
  });

  const reset = document.createElement('button');
  reset.className = 'minibtn';
  reset.type = 'button';
  reset.textContent = '恢复默认';
  reset.addEventListener('click', async () => {
    const res = await api.resetTheme();
    if (res && res.theme) applyTheme(res.theme);
    buildPanel();
    toast('已恢复默认配色');
  });

  fileBtns.append(edit, reload, reset);
  fileRow.append(fileLabel, fileBtns);
  body.append(fileRow);

  const note = document.createElement('div');
  note.className = 'note';
  note.textContent = 'theme.json 里 mode=auto 时跟随 Windows 应用主题；dark / light 两套色板可任意改，保存后立即生效。';
  body.append(note);

  /* ------- 文字 ------- */
  body.append(sectionTitle('文字', 'type'));

  if (!fontsCache) fontsCache = detectFonts();
  const selWrap = document.createElement('div');
  selWrap.style.cssText = 'flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:6px';
  const sel = document.createElement('select');
  sel.className = 'sel';
  sel.style.maxWidth = 'none';
  sel.style.width = '100%';

  const opts = [{ v: '', t: '系统默认' }]
    .concat(fontsCache.map((f) => ({ v: f, t: f })))
    .concat([{ v: '__custom', t: '自定义字体名…' }]);
  opts.forEach((o) => {
    const option = document.createElement('option');
    option.value = o.v;
    option.textContent = o.t;
    sel.append(option);
  });
  const current = state.settings.fontFamily;
  if (current && !fontsCache.includes(current)) {
    const option = document.createElement('option');
    option.value = current;
    option.textContent = current;
    sel.append(option);
  }
  sel.value = current || '';

  const custom = document.createElement('input');
  custom.type = 'text';
  custom.className = 'txt';
  custom.placeholder = '例如 HarmonyOS Sans SC';
  custom.hidden = !(current && !FONT_CANDIDATES.includes(current));
  custom.value = current || '';

  sel.addEventListener('change', () => {
    if (sel.value === '__custom') {
      custom.hidden = false;
      custom.focus();
      return;
    }
    custom.hidden = true;
    applySettings({ fontFamily: sel.value });
    api.updateSettings({ fontFamily: sel.value });
  });

  const commitCustom = () => {
    const v = custom.value.trim();
    applySettings({ fontFamily: v });
    api.updateSettings({ fontFamily: v });
    toast(v ? `已切换字体：${v}` : '已恢复系统字体');
  };
  custom.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') commitCustom();
  });

  selWrap.append(sel, custom);
  const fontRow = document.createElement('div');
  fontRow.className = 'set set--wide';
  const fl = document.createElement('span');
  fl.className = 'set__label';
  fl.textContent = '字体';
  fontRow.append(fl, selWrap);
  body.append(fontRow);

  body.append(setRow('字号', makeSlider('fontSize', 12, 20, 0.5, 'px', 1)));
  body.append(setRow('标题字号', makeSlider('titleSize', 16, 30, 0.5, 'px', 1)));

  const weightSel = document.createElement('select');
  weightSel.className = 'sel';
  [[300, '细'], [400, '常规'], [500, '中黑'], [600, '加粗'], [700, '特粗']].forEach(([v, t2]) => {
    const o = document.createElement('option');
    o.value = String(v);
    o.textContent = `${t2} ${v}`;
    weightSel.append(o);
  });
  weightSel.value = String(state.settings.fontWeight);
  weightSel.addEventListener('change', () => {
    const v = Number(weightSel.value);
    applySettings({ fontWeight: v });
    api.updateSettings({ fontWeight: v });
  });
  body.append(setRow('字重', weightSel));

  body.append(setRow('行高', makeSlider('lineHeight', 1.3, 2.2, 0.05, '', 2)));
  body.append(setRow('字间距', makeSlider('letterSpacing', -0.5, 2, 0.1, 'px', 1)));

  const clampSel = document.createElement('select');
  clampSel.className = 'sel';
  [[1, '单行省略'], [2, '两行折行'], [3, '三行折行']].forEach(([v, t2]) => {
    const o = document.createElement('option');
    o.value = String(v);
    o.textContent = t2;
    clampSel.append(o);
  });
  clampSel.value = String(state.settings.clamp);
  clampSel.addEventListener('change', () => {
    const v = Number(clampSel.value);
    applySettings({ clamp: v });
    api.updateSettings({ clamp: v });
  });
  body.append(setRow('长文本', clampSel));

  /* ------- 外观 ------- */
  body.append(sectionTitle('外观', 'look'));
  body.append(setRow('卡片圆角', makeSlider('radius', 12, 40, 1, 'px', 0)));
  body.append(setRow('整体缩放', makeSlider('scale', 0.8, 1.5, 0.05, '', 2)));

  /* 自定义背景图 */
  const bgRow = document.createElement('div');
  bgRow.className = 'set set--wide';
  const bgLabel = document.createElement('span');
  bgLabel.className = 'set__label';
  bgLabel.textContent = '背景（图 / GIF / 视频）';
  const bgRight = document.createElement('div');
  bgRight.className = 'pathrow';
  const bgPath = document.createElement('span');
  bgPath.className = 'path';
  bgPath.textContent = state.settings.bgImage ? basename(state.settings.bgImage) : '未设置';
  bgPath.title = state.settings.bgImage || '';

  const bgPick = document.createElement('button');
  bgPick.className = 'minibtn';
  bgPick.type = 'button';
  bgPick.textContent = '选择';
  bgPick.addEventListener('click', async () => {
    // 原生选文件对话框是模态的，光标会离开卡片，先占住 busy
    holdBusy('dialog', 120000);
    let res = null;
    try {
      res = await api.chooseBg();
    } finally {
      dropBusy('dialog');
    }
    if (!res) return;
    if (res.error) { toast(res.error); return; }
    state.settings.bgImage = res.path;
    applySettings({ bgImage: res.path });
    bgPath.textContent = basename(res.path);
    bgPath.title = res.path;
    toast(res.video ? '动态壁纸已更新' : '背景已更新');
  });

  const bgClear = document.createElement('button');
  bgClear.className = 'minibtn';
  bgClear.type = 'button';
  bgClear.textContent = '清除';
  bgClear.addEventListener('click', async () => {
    await api.clearBg();
    state.settings.bgImage = '';
    applySettings({ bgImage: '' });
    bgPath.textContent = '未设置';
    bgPath.title = '';
    toast('已去掉背景图');
  });

  bgRight.append(bgPath, bgPick, bgClear);
  bgRow.append(bgLabel, bgRight);
  body.append(bgRow);

  body.append(setRow('背景透明度', makeSlider('bgFade', 0, 100, 5, '%', 0)));

  const bgNote = document.createElement('div');
  bgNote.className = 'note';
  bgNote.textContent =
    '支持静态图、GIF 动图和 mp4 / webm 视频壁纸；文件会复制一份到 data/ 里，换电脑或升级都不会丢。透明度拉到 100% 就是完全看不见，等于关掉；建议 60~80%，字更清楚。视频壁纸在收成吸附条时会自动暂停，不占显卡。';
  body.append(bgNote);

  /* ------- 行为 ------- */
  body.append(sectionTitle('行为', 'behavior'));
  body.append(setRow('吸附在屏幕边缘（悬停展开）', makeSwitch('dock')));
  body.append(setRow('吸附位置', makeSeg('dockSide', [
    { value: 'top', label: '顶部', hint: '横躺在屏幕顶边' },
    { value: 'bottom', label: '底部', hint: '横躺在屏幕底边，面板往上展开' },
    { value: 'left', label: '左侧', hint: '竖着贴屏幕左边' },
    { value: 'right', label: '右侧', hint: '竖着贴屏幕右边' }
  ])));
  const sideNote = document.createElement('div');
  sideNote.className = 'note';
  sideNote.textContent = '贴左右两侧时，小条会转成竖条贴着屏幕边，鼠标移上去面板从内侧滑出来。要换边就按住小条尾巴那一格（专门空出来的把手，鼠标停在上面不会展开），往别的边一拖，松手就吸在那里；拖到哪儿就记在哪儿，换块屏幕也行。';
  body.append(sideNote);
  body.append(setRow('始终置顶', makeSwitch('alwaysOnTop')));
  body.append(setRow('待办到点提醒', makeSwitch('remind')));
  const remindNote = document.createElement('div');
  remindNote.className = 'note';
  remindNote.textContent = '待办行尾写了时间（比如 09:30）就会在那分钟把卡片展开提醒你，双击行尾的时间可以改；新建待办时底部的「提醒」也能直接选。';
  body.append(remindNote);
  body.append(setRow('开机自启动', makeAutoStartSwitch()));
  const startupNote = document.createElement('div');
  startupNote.className = 'note';
  startupNote.textContent = '开机自启动是在「启动」文件夹里放一个快捷方式，随时可以在这里关掉；绿色版换了存放位置后需要重新开一次。';
  body.append(startupNote);

  /* ------- 剪贴板 ------- */
  body.append(sectionTitle('剪贴板', 'clip'));
  body.append(setRow('记录剪贴板历史', makeSwitch('clipEnabled')));
  body.append(setRow('同时记录图片', makeSwitch('clipImages')));
  body.append(setRow('最多保留', makeSlider('clipMax', 10, 300, 10, ' 条', 0)));

  const clipRow = document.createElement('div');
  clipRow.className = 'set set--wide';
  const clipLabel = document.createElement('span');
  clipLabel.className = 'set__label';
  clipLabel.textContent = '记录文件';
  const clipBtns = document.createElement('div');
  clipBtns.className = 'pathrow';
  const clipPath = document.createElement('span');
  clipPath.className = 'path';
  clipPath.textContent = (state.clip && state.clip.path) || 'data/clipboard.json';
  clipPath.title = clipPath.textContent;

  const clipOpen = document.createElement('button');
  clipOpen.className = 'minibtn';
  clipOpen.type = 'button';
  clipOpen.textContent = '打开';
  clipOpen.addEventListener('click', () => api.revealClip());

  const clipWipe = document.createElement('button');
  clipWipe.className = 'minibtn';
  clipWipe.type = 'button';
  clipWipe.textContent = '清空';
  clipWipe.addEventListener('click', async () => {
    await api.clearClip();
    toast('已清空剪贴板历史');
  });

  clipBtns.append(clipPath, clipOpen, clipWipe);
  clipRow.append(clipLabel, clipBtns);
  body.append(clipRow);

  const clipNote = document.createElement('div');
  clipNote.className = 'note';
  const cstat = (state.clip && state.clip.stats) || { count: 0, imageCount: 0, imageBytes: 0 };
  clipNote.textContent =
    `文字存进 clipboard.json，图片存进同目录的 clips/（长边压到 1280 以内，当前 ${cstat.imageCount} 张、占 ${clipSize(cstat.imageBytes)}）。` +
    '单条文字超过 2 万字符会跳过；超出上限的旧记录连图片文件一起删掉。';
  body.append(clipNote);

  /* ------- 外接设备 ------- */
  body.append(sectionTitle('外接设备', 'devices'));
  body.append(setRow('监测外接设备', makeSwitch('devicesOn')));
  body.append(setRow('扫描间隔', makeSlider('devicesTick', 2, 30, 1, ' 秒', 0)));
  const devNote = document.createElement('div');
  devNote.className = 'note';
  devNote.textContent =
    '外接键盘、鼠标、耳机、手柄、U 盘插上就会出现在「设备」里，拔掉也会自己消失。' +
    '插上 / 拔掉时顺便弹一句提示。电量只有蓝牙这类会上报的设备才有，2.4G 接收器读不到就写「电量 —」。' +
    '关掉这一项会停掉后台的监听进程（省几十 MB 内存）。';
  body.append(devNote);

  /* ------- 数据源 ------- */
  body.append(sectionTitle('数据源', 'source'));
  const pathRow = document.createElement('div');
  pathRow.className = 'set set--wide';
  const pl = document.createElement('span');
  pl.className = 'set__label';
  pl.textContent = '待办文件';
  const pr = document.createElement('div');
  pr.className = 'pathrow';
  const pathText = document.createElement('span');
  pathText.className = 'path';
  pathText.textContent = state.md.path || '未选择';
  pathText.title = state.md.path || '';
  const choose = document.createElement('button');
  choose.className = 'minibtn';
  choose.type = 'button';
  choose.textContent = '选择';
  choose.addEventListener('click', async () => {
    // 系统文件对话框是模态的，光标会离开卡片，先占住 busy
    holdBusy('dialog', 120000);
    let md = null;
    try {
      md = await api.chooseMd();
    } finally {
      dropBusy('dialog');
    }
    if (!md) return;
    state.md = md;
    render();
    buildPanel();
    toast('已切换待办文件');
  });
  const reloadMd = document.createElement('button');
  reloadMd.className = 'minibtn';
  reloadMd.type = 'button';
  reloadMd.textContent = '重载';
  reloadMd.addEventListener('click', async () => {
    state.md = await api.readMd();
    render();
    toast('已重新载入');
  });
  pr.append(pathText, choose, reloadMd);
  pathRow.append(pl, pr);
  body.append(pathRow);

  /* 数据目录：1.13.0 起 data / config / userdata 都在 exe 旁边，备份就是复制这个文件夹 */
  const dirRow = document.createElement('div');
  dirRow.className = 'set set--wide';
  const dirLabel = document.createElement('span');
  dirLabel.className = 'set__label';
  dirLabel.textContent = '数据目录';
  const dirRight = document.createElement('div');
  dirRight.className = 'pathrow';
  const dirText = document.createElement('span');
  dirText.className = 'path';
  dirText.textContent = (state.paths && state.paths.base) || '—';
  dirText.title = dirText.textContent;
  const openDir = document.createElement('button');
  openDir.className = 'minibtn';
  openDir.type = 'button';
  openDir.textContent = '打开';
  openDir.title = '在资源管理器里打开数据目录';
  openDir.addEventListener('click', async () => {
    await api.revealData();
    toast('已打开数据目录');
  });
  dirRight.append(dirText, openDir);
  dirRow.append(dirLabel, dirRight);
  body.append(dirRow);

  /* 缓存：Chromium 内核的 Cache / GPUCache / Code Cache，删了只会重新生成 */
  const cacheRow = document.createElement('div');
  cacheRow.className = 'set set--wide';
  const cacheLabel = document.createElement('span');
  cacheLabel.className = 'set__label';
  cacheLabel.textContent = '缓存';
  const cacheRight = document.createElement('div');
  cacheRight.className = 'pathrow';
  const cacheText = document.createElement('span');
  cacheText.className = 'path path--num';
  cacheText.textContent = '统计中…';
  cacheText.title = '浏览器内核的临时文件，随时可以清';
  const clearCacheBtn = document.createElement('button');
  clearCacheBtn.className = 'minibtn';
  clearCacheBtn.type = 'button';
  clearCacheBtn.textContent = '清理';
  cacheRight.append(cacheText, clearCacheBtn);
  cacheRow.append(cacheLabel, cacheRight);
  body.append(cacheRow);

  const paintCache = (stats) => {
    const t = (stats && stats.totals) || { data: 0, config: 0, cache: 0 };
    cacheText.textContent = clipSize(t.cache);
    dirText.textContent = (stats && stats.base) || dirText.textContent;
    dirText.title = dirText.textContent;
  };
  api.paths().then((stats) => {
    state.paths = Object.assign({}, state.paths, stats);
    paintCache(stats);
  }).catch(() => {
    cacheText.textContent = '—';
  });
  clearCacheBtn.addEventListener('click', async () => {
    clearCacheBtn.disabled = true;
    const res = await api.clearCache();
    clearCacheBtn.disabled = false;
    paintCache(res);
    toast(res && res.freed > 0 ? `已清理 ${clipSize(res.freed)} 缓存` : '没有可清理的缓存');
  });

  const dirNote = document.createElement('div');
  dirNote.className = 'note';
  dirNote.textContent =
    '数据、设置和内核缓存都在这个目录（userdata/ 是 Chromium 的缓存）；备份直接复制整个目录，' +
    '升级安装会先把数据暂存一份，装完自动搬回来。';
  body.append(dirNote);

  /* ------- 更新 ------- */
  body.append(sectionTitle('更新', 'update'));

  const updRow = document.createElement('div');
  updRow.className = 'set set--wide';
  const updLabel = document.createElement('span');
  updLabel.className = 'set__label';
  updLabel.textContent = '当前版本';
  const updRight = document.createElement('div');
  updRight.className = 'pathrow';
  const updVer = document.createElement('span');
  updVer.className = 'path';
  updVer.textContent = 'v' + (state.version || '—');
  updVer.title = '升级不会动你的 todos.md';
  const updBtn = document.createElement('button');
  updBtn.className = 'minibtn';
  updBtn.type = 'button';
  updBtn.textContent = '检查更新';
  const updPage = document.createElement('button');
  updPage.className = 'minibtn';
  updPage.type = 'button';
  updPage.textContent = '发布页';
  updPage.title = '在浏览器里打开发布页，绿色版从这里手动下载新版';
  updPage.addEventListener('click', () => api.openReleases());
  updRight.append(updVer, updBtn, updPage);
  updRow.append(updLabel, updRight);
  body.append(updRow);

  const updStatus = document.createElement('div');
  updStatus.className = 'note';
  body.append(updStatus);

  body.append(setRow('自动检查更新', makeSwitch('autoUpdate')));

  const updNote = document.createElement('div');
  updNote.className = 'note';
  updNote.textContent =
    '开启后每次启动都会自动查一次，六小时后再查一次；查到只提示，装不装由你决定。安装版点「安装」会静默覆盖原目录（不弹安装向导），装完自动打开新版本；绿色版下载完给你打开文件夹、自己替换 exe。数据在数据目录（exe 旁边）里，升级前会先暂存一份，装完自动搬回来。';
  body.append(updNote);

  updateEls = { status: updStatus, btn: updBtn };
  paintUpdate();

  updBtn.addEventListener('click', async () => {
    const cur = state.update || {};
    if (cur.state === 'ready') {
      const res = await api.installUpdate();
      if (!res || !res.ok) toast((res && res.error) || '启动安装程序失败');
      else if (res.manual) toast('把新 exe 拖到原位置替换即可，todos.md 不会动');
      else if (res.silent) toast('正在静默安装，装完会自动打开新版本');
      else toast('正在退出并启动安装向导');
      return;
    }
    if (cur.state === 'available') {
      if (!cur.assetUrl) {
        api.openReleases();
        return;
      }
      state.update = Object.assign({}, cur, { state: 'downloading', percent: 0 });
      paintUpdate();
      state.update = await api.downloadUpdate();
      paintUpdate();
      return;
    }
    state.update = Object.assign({}, cur, { state: 'checking' });
    paintUpdate();
    state.update = await api.checkUpdate();
    paintUpdate();
    if (state.update && state.update.state === 'available') toast(`发现新版本 v${state.update.version}`);
    else if (state.update && state.update.state === 'none') toast('已经是最新版本');
  });

  buildOutline();
}

/* ---------------- 更新面板 ---------------- */

let updateEls = {};

/* 有新版本就冒头：展开态头上一个小胶囊，吸附态给图标套圈，
   这样不开设置也知道该升级了。不依赖设置页是否已经建好。 */
function paintUpdHint() {
  const u = state.update || { state: 'idle' };
  const hasNew = u.state === 'available' || u.state === 'ready';
  if (els.hdUpd) {
    els.hdUpd.hidden = !hasNew;
    if (hasNew) {
      els.hdUpdTxt.textContent = u.state === 'ready' ? '待安装' : '新版本';
      els.hdUpd.title =
        u.state === 'ready' ? `v${u.version} 已下载，点这里安装` : `发现新版本 v${u.version}，点这里更新`;
    }
  }
  if (els.card) els.card.dataset.upd = hasNew ? '1' : '0';
}

function paintUpdate() {
  paintUpdHint();
  if (!updateEls.btn) return;
  const u = state.update || { state: 'idle' };

  const btn = updateEls.btn;
  const st = updateEls.status;
  btn.hidden = false;
  btn.disabled = false;

  if (u.supported === false) {
    st.textContent = '开发模式下不检查更新：装好的版本会自动检查，绿色版也能查能下（下完手动替换 exe）。';
    btn.hidden = true;
    return;
  }

  switch (u.state) {
    case 'checking':
      st.textContent = '正在检查新版本…';
      btn.hidden = true;
      break;
    case 'none':
      st.textContent = `已是最新版本${u.version ? `（v${u.version}）` : ''}`;
      btn.textContent = '再查一次';
      break;
    case 'available':
      if (!u.assetUrl) {
        st.textContent = `发现新版本 v${u.version}，但没取到安装包地址，点右边去发布页手动下载。`;
        btn.textContent = '去发布页';
      } else {
        st.textContent = `发现新版本 v${u.version}，可以先下载，装不装由你决定。`;
        btn.textContent = `下载 v${u.version}`;
      }
      break;
    case 'downloading':
      st.textContent = `正在下载安装包 ${u.percent || 0}%…`;
      btn.hidden = true;
      break;
    case 'ready':
      if (u.portable) {
        st.textContent = `v${u.version} 已下载。点右边打开所在文件夹，退出本程序后用新文件替换原 exe，数据不受影响。`;
        btn.textContent = '打开文件夹';
      } else {
        st.textContent = `v${u.version} 已下载完成，点右边安装：直接覆盖原目录，不弹安装向导，装完自动打开新版本。`;
        btn.textContent = '安装并重启';
      }
      break;
    case 'error':
      st.textContent = `检查失败：${u.error || '网络不可用'}`;
      btn.textContent = '重试';
      break;
    default:
      st.textContent = '还没检查过，可以手动查一次。';
      btn.textContent = '检查更新';
  }
}

/* 头上那个「新版本」胶囊：点一下直接进设置，并滚到「更新」那一节 */
if (els.hdUpd) {
  els.hdUpd.addEventListener('click', () => {
    if (!state.panelOpen) openPanel(true);
    const jump = () => {
      const sec = els.panelBody.querySelector('.sect[data-sect="update"]');
      if (!sec) return;
      els.panelBody.scrollTo({ top: Math.max(0, sec.offsetTop - 10), behavior: 'smooth' });
      releaseOutlineLock();
    };
    requestAnimationFrame(() => requestAnimationFrame(jump));
  });
}

/* 开机自启动：读的是系统「启动」文件夹里的快捷方式，不是本地配置 */
function makeAutoStartSwitch() {
  const btn = document.createElement('button');
  btn.className = 'switch';
  btn.type = 'button';
  const paint = (on) => btn.setAttribute('aria-checked', String(!!on));
  paint(state.autoStart);

  btn.addEventListener('click', async () => {
    const next = btn.getAttribute('aria-checked') !== 'true';
    paint(next);
    const res = await api.setAutoStart(next);
    if (res && res.ok) {
      state.autoStart = next;
      paintDockSet();
      toast(next ? '已开启开机自启动' : '已关闭开机自启动');
    } else {
      paint(!next);
      toast((res && res.error) || '设置开机自启动失败');
    }
  });
  return btn;
}

/* ---------------- 启动 ---------------- */

async function init() {
  const data = await api.init();
  state.version = data.version || '';
  state.update = data.update || null;
  paintUpdHint();
  const verEl = document.getElementById('panelVer');
  if (verEl) verEl.textContent = 'v' + (state.version || '—');
  state.md = data.md;
  state.paths = data.paths || null;
  state.autoStart = !!data.autoStart;
  applyTheme(data.theme);
  applySettings(data.settings);
  state.geometry = data.geometry || state.geometry;
  state.mode = data.mode === 'open' ? 'open' : 'dock';
  els.card.dataset.state = state.mode;
  state.now = data.now || null;
  state.nowAt = Date.now();
  if (data.clip) state.clip = data.clip;
  state.devices = data.devices || null;
  state.devicesOn = data.devicesOn !== false;
  layout();
  render();
  renderClip();
  renderDevices();

  /* 设备列表：主进程推一帧就画一帧；同时每 10 秒刷一次「x 秒前刷新」这类时间文案 */
  api.onDevices((payload) => setDevices(payload));
  setInterval(() => {
    if (state.tab !== 'devices') return;
    els.devAgo.textContent = state.devicesOn === false
      ? '在设置里重新打开'
      : state.devices && state.devices.ok
        ? devicesAgoText(state.devices.at)
        : '正在扫描…';
  }, 10000);

  // 到点提醒由主进程守着（窗口收起来后渲染层计时不准），到点推过来再摆现场

  setInterval(() => {
    if (state.tab !== 'music') return;
    const playing = !!(state.now && state.now.status === 'Playing');
    if (playing) paintProgress();
    /* 暂停时也走一次：切歌/拖动进度后歌词要重新定位 */
    if (playing || (state.lyric.lines && state.lyric.lines.length)) paintLyric();
  }, 300);

  api.onNow((payload) => {
    state.now = payload || null;
    state.nowAt = Date.now();
    renderMusic();
    renderHeader();
  });

  api.onLyric((payload) => {
    const data = payload || { key: '', lines: [] };
    state.lyric = { key: data.key || '', lines: Array.isArray(data.lines) ? data.lines : [] };
    state.lyricIdx = -1;
    buildLyricBody();
    paintLyric();
  });

  /* 窗口刚起来时主进程手里可能已经有歌词了 */
  if (api.getLyric) {
    api.getLyric().then((data) => {
      if (!data || !data.key || !Array.isArray(data.lines) || !data.lines.length) return;
      state.lyric = { key: data.key, lines: data.lines };
      state.lyricIdx = -1;
      buildLyricBody();
      paintLyric();
    }).catch(() => {});
  }

  api.onClip((payload) => {
    if (!payload) return;
    state.clip = payload;
    renderClip();
  });

  api.onMdChanged((payload) => {
    if (!payload || typeof payload.content !== 'string') return;
    state.md.path = payload.path || state.md.path;
    state.md.content = payload.content;
    render();
    toast('检测到 .md 文件更新');
  });

  api.onSettings((s) => {
    applySettings(s);
    if (state.panelOpen) buildPanel();
  });

  api.onTheme((t) => {
    applyTheme(t);
    if (state.panelOpen) buildPanel();
  });

  api.onMode((payload) => applyModeEvent(payload));

  api.onRemindHit((payload) => fireReminder(payload && payload.items));
  api.onRemindAction((payload) => handleRemindAction(payload));

  api.onOpenSettings(() => openPanel(true));

  /* 更新状态：主进程每检查/下载一步都会推一次 */
  api.onUpdate((payload) => {
    if (!payload) return;
    const prev = (state.update || {}).state;
    state.update = payload;
    paintUpdate();
    if (payload.state === 'available' && prev !== 'available' && !state.panelOpen) {
      toast(`发现新版本 v${payload.version}，可在设置里更新`);
    }
  });

  // 设置面板滚动时更新大纲高亮
  let outlineRaf = 0;
  els.panelBody.addEventListener('scroll', () => {
    if (outlineRaf) return;
    outlineRaf = requestAnimationFrame(() => {
      outlineRaf = 0;
      paintOutline();
    });
  }, { passive: true });
  // 用户自己接管滚动时，别再锁着刚才点的那一项
  els.panelBody.addEventListener('wheel', releaseOutlineLock, { passive: true });
  els.panelBody.addEventListener('touchstart', releaseOutlineLock, { passive: true });
  els.panelBody.addEventListener('pointerdown', releaseOutlineLock);
  api.onWillCollapse(() => {
    els.card.classList.add('is-closing');
    setTimeout(() => els.card.classList.remove('is-closing'), 340);
  });
  // 刚淡出又移回来了：撤销收起
  api.onCancelCollapse(() => els.card.classList.remove('is-closing'));

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!els.composer.hidden) closeComposer();
      else if (state.panelOpen) openPanel(false);
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      if (state.mode !== 'open') return;
      openComposer();
    }
  });

  if (state.mode === 'open') flash('is-opening', 820);
}

init().catch((err) => {
  console.error(err);
  document.body.innerHTML =
    `<pre style="color:#ff6b78;font:12px monospace;padding:20px;white-space:pre-wrap">启动失败：${String(err)}</pre>`;
});