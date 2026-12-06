'use strict';

/* ============================================================
   To-do King · 主进程
   - 窗口吸附在主屏顶部正中（灵动岛式）
   - dock：只露出一条窄条；鼠标移入自动展开成完整面板
   - open：完整面板；鼠标移出（且不在面板内）自动收回 dock
   ============================================================ */

const {
  app, BrowserWindow, ipcMain, dialog, Tray, Menu,
  nativeImage, nativeTheme, screen, shell
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const theme = require('./theme');
const { NowPlaying } = require('./now-playing');
const { ClipboardHistory } = require('./clipboard-history');

/* 源码根（开发时=项目根；打包后=app.asar 根） */
const APP_DIR = path.join(__dirname, '..');
/* 绿色版（electron-builder 的 portable 目标）会把程序解到 %TEMP% 再跑，
   此时 process.execPath 指向临时目录，真正的 exe 位置由这两个环境变量给出 */
const PORTABLE_DIR = process.env.PORTABLE_EXECUTABLE_DIR || '';
const PORTABLE_EXE = process.env.PORTABLE_EXECUTABLE_FILE || '';
/* 数据根（开发时=项目根；打包后=exe 所在目录，方便绿色版） */
const BASE_DIR = app.isPackaged
  ? (PORTABLE_DIR || path.dirname(process.execPath))
  : APP_DIR;
/* 真实可执行文件路径：开机自启的快捷方式要指向它，不能指到临时目录 */
const REAL_EXE = PORTABLE_EXE || process.execPath;

const DATA_DIR = path.join(BASE_DIR, 'data');
const CONFIG_DIR = path.join(BASE_DIR, 'config');
const ASSETS = path.join(APP_DIR, 'assets');
/* 媒体脚本必须在 asar 外面（PowerShell 读不了 asar 虚拟路径） */
const SCRIPT_DIR = app.isPackaged
  ? path.join(process.resourcesPath, 'scripts')
  : path.join(APP_DIR, 'scripts');
const SETTINGS_PATH = path.join(CONFIG_DIR, 'settings.json');
const THEME_PATH = path.join(CONFIG_DIR, 'theme.json');
const DEFAULT_MD = path.join(DATA_DIR, 'todos.md');

/* 卡片本体尺寸（逻辑像素）与窗口留白（阴影用）
   dock / open 宽度必须一致：形变时只往下长，才像灵动岛 */
const CARD_W = 400;
const CARD = {
  dock: { w: CARD_W, h: 40 },
  open: { w: CARD_W, h: 552 }
};
const PADX = 14;
const PADB_DOCK = 10;
const PADB_OPEN = 16;
const TOP_GAP = 8;   // 卡片顶部离屏幕顶端的距离，做出悬浮椭圆的观感

const DEFAULTS = {
  scale: 1,
  surface: 1,          // 玻璃浓度：越小越透，1 = 完全不透（默认不透，玻璃感由光泽分层提供）
  fontFamily: '',
  fontSize: 14.5,
  titleSize: 23,
  fontWeight: 500,
  lineHeight: 1.55,
  letterSpacing: 0,
  radius: 12,
  clamp: 2,
  dock: true,          // 吸附顶部，悬停自动展开
  alwaysOnTop: true,
  mdPath: '',
  clipEnabled: true,   // 记录剪贴板历史
  clipImages: true,    // 连图片一起记（存在 data/clips/）
  clipMax: 60          // 最多保留多少条
};

const SAMPLE_MD = `# 今天

- [ ] !! 先做今天最重要的那一件事 09:30
- [ ] 回复两封邮件 11:00
- [ ] 出门走 20 分钟 18:00
- [x] 整理一下桌面 21:00

# 本周

- [ ] 读完手上那本书的一章
- [ ] 做一次文件备份
- [ ] 周末买点菜

# 备忘

> 直接编辑这个 md 文件，组件会自动刷新
- 勾选条目会写回这个文件
- 主题配色在 config/theme.json 里改
`;

const state = {
  settings: null,
  themeData: null,
  themeError: '',
  mode: 'dock',          // dock | open
  busy: false,           // 面板/输入框打开时不自动收起
  isQuitting: false,
  selfWriteAt: 0,
  watchedMd: null,
  watchedTheme: null,
  saveTimer: null,
  leaveTimer: null,
  hoverInAt: 0,          // 光标在胶囊里的起始时间（防“路过就弹开”）
  outSince: 0,           // 光标离开窗口的起始时间
  hoverEntered: false,   // 这一次展开过程中光标进来过，才允许自动收起
  morphTimer: null,
  modeTimer: null,       // 「收起后延迟下发 ui:mode」的定时器，必须可取消
  collapseTimer: null,   // 淡出后真正收起的定时器
  animating: false,
  seq: 0,
  lastSentSeq: 0,
  internalMove: false
};

let win = null;
let tray = null;
let nowPlaying = null;
let clipHistory = null;
const CLIP_FILE = path.join(DATA_DIR, 'clipboard.json');

/* ---------------- 目录 / 设置 ---------------- */

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
}

/* 从旧版 data/settings.json 迁移一次 */
function migrateSettings() {
  ensureDirs();
  const legacy = path.join(DATA_DIR, 'settings.json');
  if (!fs.existsSync(SETTINGS_PATH) && fs.existsSync(legacy)) {
    try {
      fs.copyFileSync(legacy, SETTINGS_PATH);
    } catch {
      /* 忽略 */
    }
  }
}

function readSettings() {
  migrateSettings();
  let raw = {};
  try {
    raw = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
  } catch {
    raw = {};
  }
  const merged = Object.assign({}, DEFAULTS, raw);
  // 液态玻璃的「透」靠的是光泽分层（顶部高光、斜向 sheen、噪点、强调色晕），
  // 底色保持 1 不透，避免桌面文字透过卡片。想要更通透由用户在设置里下调「玻璃浓度」。
  if (merged.glassRev !== 2) {
    if (merged.surface !== 1) merged.surface = DEFAULTS.surface;
    merged.glassRev = 2;
  }
  return merged;
}

function persist() {
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => {
    try {
      ensureDirs();
      fs.writeFileSync(SETTINGS_PATH, JSON.stringify(state.settings, null, 2) + '\n', 'utf8');
    } catch (err) {
      console.error('[settings] write failed', err);
    }
  }, 220);
}

/* ---------------- 主题 ---------------- */

function loadTheme() {
  ensureDirs();
  theme.ensureThemeFile(THEME_PATH);
  const res = theme.read(THEME_PATH);
  state.themeData = res.data;
  return res;
}

function buildThemePayload() {
  const resolved = theme.resolve(state.themeData || theme.DEFAULT_THEME, nativeTheme.shouldUseDarkColors);
  return Object.assign({}, resolved, { error: state.themeError || '', path: THEME_PATH });
}

function pushTheme() {
  send('ui:theme', buildThemePayload());
  refreshTray();
}

function watchTheme() {
  if (state.watchedTheme) fs.unwatchFile(state.watchedTheme);
  state.watchedTheme = THEME_PATH;
  fs.watchFile(THEME_PATH, { interval: 600 }, () => {
    const res = loadTheme();
    state.themeError = res.error;
    pushTheme();
  });
}

/* ---------------- 待办文件 ---------------- */

function resolveMdPath() {
  let p = state.settings.mdPath;
  if (!p || !fs.existsSync(p)) {
    p = DEFAULT_MD;
    if (!fs.existsSync(p)) {
      ensureDirs();
      fs.writeFileSync(p, SAMPLE_MD, 'utf8');
    }
    state.settings.mdPath = p;
    persist();
  }
  return p;
}

function readMd() {
  const p = resolveMdPath();
  try {
    return { path: p, content: fs.readFileSync(p, 'utf8'), mtime: fs.statSync(p).mtimeMs };
  } catch (err) {
    return { path: p, content: '', error: String(err) };
  }
}

function watchMd(p) {
  if (state.watchedMd) fs.unwatchFile(state.watchedMd);
  state.watchedMd = p;
  let last = 0;
  try {
    last = fs.statSync(p).mtimeMs;
  } catch {
    /* 文件可能稍后才创建 */
  }
  fs.watchFile(p, { interval: 500 }, (cur) => {
    if (!cur || !cur.mtimeMs || cur.mtimeMs === last) return;
    last = cur.mtimeMs;
    if (Date.now() - state.selfWriteAt < 600) return;
    try {
      send('md:changed', { path: p, content: fs.readFileSync(p, 'utf8') });
    } catch {
      /* 忽略 */
    }
  });
}

/* ---------------- 窗口位置 / 形态 ---------------- */

function num(v, fallback, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

function metrics(mode) {
  const wa = screen.getPrimaryDisplay().workArea;
  const isOpen = mode === 'open';
  // 缩放对两种形态都生效，否则调过缩放后展开时宽度也会跟着变
  const k = num(state.settings.scale, 1, 0.8, 1.5);
  const card = isOpen ? CARD.open : CARD.dock;
  const cw = Math.round(card.w * k);
  const ch = Math.round(card.h * k);
  const padb = isOpen ? PADB_OPEN : PADB_DOCK;
  const width = cw + PADX * 2;
  const height = ch + padb;
  return {
    zoom: k,
    padx: PADX,
    padt: 0,
    padb,
    // 展开态的逻辑高度（未乘缩放）：渲染层用它把面板一次性排好版，
    // 形变过程中窗口只是「揭开」这块已经定型的画面，内部不再逐帧重排
    openH: CARD.open.h,
    bounds: {
      x: Math.round(wa.x + (wa.width - width) / 2),
      y: wa.y + TOP_GAP,
      width,
      height
    }
  };
}

/* 标准 cubic-bezier 求值：让窗口补间的手感可以由曲线精确控制 */
function cubicBezier(x1, y1, x2, y2) {
  const ca = (a, b) => 1 - 3 * b + 3 * a;
  const cb = (a, b) => 3 * b - 6 * a;
  const cc = (a) => 3 * a;
  const calc = (t, a, b) => ((ca(a, b) * t + cb(a, b)) * t + cc(a)) * t;
  const slope = (t, a, b) => 3 * ca(a, b) * t * t + 2 * cb(a, b) * t + cc(a);
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i += 1) {
      const err = calc(t, x1, x2) - x;
      if (Math.abs(err) < 1e-5) break;
      const s = slope(t, x1, x2);
      if (Math.abs(s) < 1e-6) break;
      t -= err / s;
    }
    t = Math.min(1, Math.max(0, t));
    return calc(t, y1, y2);
  };
}

/* 灵动岛式形变：窗口从圆角小条平滑长成面板
   宽度两个状态一致，所以实际上只有高度在变。

   现在是「弹簧」而不是定时长的贝塞尔曲线。依据：
   - Apple WWDC23《Animate with springs》：位移手感由 damping ratio + response 描述，
     系统自己发起的变化（面板展开、收起）用临界阻尼 damping = 1.0，不回弹；
     回弹只留给「用户甩出去的」那种带惯性的交互（抽屉、卡片投掷）。
   - iOS HIG 里抽屉/面板这一档的 response 是 0.3～0.4s，卡片展开 0.4s。
   临界阻尼的解析解是 x(t) = 1 - (1 + ωt)·e^(-ωt)，ω = 2π / response。
   它的速度曲线是「起步加速度最大、之后单调衰减到 0」，没有贝塞尔曲线
   中段突然加速、末端撞停那种速度断层——那个断层就是之前「生硬」的来源。 */
function springCurve(response, zeta) {
  const w0 = (2 * Math.PI) / response;
  const z = Math.max(0.2, Math.min(2, zeta));
  if (Math.abs(z - 1) < 1e-6) {
    // 临界阻尼：无回弹、settle 最快
    return (t) => (t <= 0 ? 0 : 1 - (1 + w0 * t) * Math.exp(-w0 * t));
  }
  if (z < 1) {
    const wd = w0 * Math.sqrt(1 - z * z);
    return (t) => (t <= 0 ? 0 : 1 - Math.exp(-z * w0 * t)
      * (Math.cos(wd * t) + ((z * w0) / wd) * Math.sin(wd * t)));
  }
  const s = w0 * Math.sqrt(z * z - 1);
  const r1 = -z * w0 + s;
  const r2 = -z * w0 - s;
  return (t) => (t <= 0 ? 0 : 1 - (r2 * Math.exp(r1 * t) - r1 * Math.exp(r2 * t)) / (r2 - r1));
}

/* 每个形态的弹簧参数；dur 由「剩余不到 0.4px」反算出来，
   只是给 setTimeout 一个停止时间，不是动画时长本身 */
const SPRING = {
  open: { response: 0.40, zeta: 1, step: 10, cap: 900 },
  dock: { response: 0.27, zeta: 1, step: 10, cap: 800 }
};

const MORPH = {};
Object.keys(SPRING).forEach((key) => {
  const p = SPRING[key];
  const ease = springCurve(p.response, p.zeta);
  let dur = p.cap;
  for (let t = 0; t <= 1.6; t += 0.002) {
    if (1 - ease(t) < 0.0008) {
      dur = Math.round(t * 1000);
      break;
    }
  }
  MORPH[key] = { dur, step: p.step, ease, response: p.response };
});
// 调试用：TK_SLOW=5 把形变放慢 5 倍，方便逐帧看曲线
const MORPH_SLOW = Number(process.env.TK_SLOW) || 1;

function morphTo(mode, animate) {
  const target = metrics(mode).bounds;
  const from = win.getBounds();
  clearTimeout(state.morphTimer);

  if (!animate) {
    win.setBounds(target);
    state.animating = false;
    return;
  }

  const plan = MORPH[mode] || MORPH.open;
  const durMs = plan.dur * MORPH_SLOW;
  const ease = plan.ease;

  state.animating = true;
  const start = Date.now();
  const step = () => {
    if (!win || win.isDestroyed()) {
      state.animating = false;
      return;
    }
    const elapsed = Date.now() - start;
    // 按真实时间取弹簧值：掉帧只会少画几帧，不会把曲线拉变形
    const e = Math.min(1, ease(elapsed / 1000 / MORPH_SLOW));
    win.setBounds({
      x: Math.round(from.x + (target.x - from.x) * e),
      y: Math.round(from.y + (target.y - from.y) * e),
      width: Math.max(1, Math.round(from.width + (target.width - from.width) * e)),
      height: Math.max(1, Math.round(from.height + (target.height - from.height) * e))
    });
    if (elapsed < durMs) {
      state.morphTimer = setTimeout(step, plan.step);
    } else {
      state.animating = false;
      win.setBounds(target);
    }
  };
  step();
}

function applyMode(mode, opts) {
  const options = opts || {};
  const animate = options.animate !== false;
  if (!win || win.isDestroyed()) {
    state.mode = mode;
    return;
  }
  state.mode = mode;
  if (mode === 'dock') state.hoverEntered = false;
  const m = metrics(mode);
  const seq = (state.seq += 1);
  const payload = {
    mode,
    zoom: m.zoom,
    padx: m.padx,
    padt: m.padt,
    padb: m.padb,
    openH: m.openH,
    animate,
    seq
  };
  // 任何一次形态切换都要作废上一次还没发出去的 ui:mode，
  // 否则「刚收起就又被悬停展开」时，晚到的 dock 事件会让
  // 大尺寸窗口套上胶囊圆角 —— 就是那个巨大的椭圆
  clearTimeout(state.modeTimer);
  state.modeTimer = null;

  // 收起时等形变快结束再换内容：面板先被「卷起」，最后 10% 才换成胶囊，
  // 这样不会出现「大壳子里塞着一条小胶囊」的怪画面
  if (mode === 'dock' && animate) {
    const plan = MORPH[mode] || MORPH.dock;
    const holdMs = Math.max(60, Math.round(plan.dur * MORPH_SLOW * 0.9));
    state.modeTimer = setTimeout(() => {
      state.modeTimer = null;
      if (state.mode !== 'dock' || seq !== state.seq) return;
      state.lastSentSeq = seq;
      send('ui:mode', payload);
    }, holdMs);
  } else {
    state.lastSentSeq = seq;
    send('ui:mode', payload);
  }
  morphTo(mode, animate);
  refreshTray();
}

function cancelCollapse() {
  clearTimeout(state.leaveTimer);
  state.leaveTimer = null;
  clearTimeout(state.collapseTimer);
  state.collapseTimer = null;
  state.outSince = 0;
  state.hoverInAt = 0;
  send('ui:cancel-collapse');
}

function hit(pt, b) {
  return pt.x >= b.x - 2 && pt.x <= b.x + b.width + 2 && pt.y >= b.y - 2 && pt.y <= b.y + b.height + 2;
}

/* 先让内容淡出，再收缩成椭圆 */
function collapseNow() {
  if (state.mode !== 'open' || !state.settings.dock || state.busy) return;
  clearTimeout(state.collapseTimer);
  send('ui:will-collapse');
  state.collapseTimer = setTimeout(() => {
    state.collapseTimer = null;
    if (state.mode === 'open' && state.settings.dock && !state.busy) applyMode('dock', { animate: true });
  }, 110);
}

/* ---------------- 展开 / 收起：以光标位置为准 ----------------
   透明置顶窗口在形变过程中 pointerenter / pointerleave 会乱跳
   （窗口每 10ms 改一次尺寸，Chromium 的命中测试会漏事件），
   所以形态不再由 DOM 事件决定，改成主进程每 100ms 看一次真实光标。 */
function startHoverWatch() {
  setInterval(() => {
    if (!win || win.isDestroyed() || state.isQuitting) return;
    const pt = screen.getCursorScreenPoint();
    const inside = hit(pt, win.getBounds());

    if (state.animating) {
      if (inside && state.mode === 'open') state.hoverEntered = true;
      return;
    }

    if (state.mode === 'dock') {
      state.outSince = 0;
      if (!state.settings.dock || !inside) {
        state.hoverInAt = 0;
        return;
      }
      if (!state.hoverInAt) state.hoverInAt = Date.now();
      // 悬停 60ms 再展开：鼠标只是路过时不弹开，又不会让人等太久
      if (Date.now() - state.hoverInAt >= 60) {
        state.hoverInAt = 0;
        state.hoverEntered = true;
        applyMode('open');
      }
      return;
    }

    // open
    state.hoverInAt = 0;
    if (!state.settings.dock || state.busy) {
      state.outSince = 0;
      return;
    }
    if (inside) {
      state.hoverEntered = true;
      state.outSince = 0;
      if (state.collapseTimer) cancelCollapse();
      return;
    }
    // 从托盘/设置里打开、鼠标从没进来过的，不自动收
    if (!state.hoverEntered) return;
    if (!state.outSince) state.outSince = Date.now();
    if (Date.now() - state.outSince >= 100) {
      state.outSince = 0;
      collapseNow();
    }
  }, 40);
}

function createWindow() {
  const mode = state.settings.dock ? 'dock' : 'open';
  state.mode = mode;
  const m = metrics(mode);

  win = new BrowserWindow({
    x: m.bounds.x,
    y: m.bounds.y,
    width: m.bounds.width,
    height: m.bounds.height,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    icon: path.join(ASSETS, 'icon.png'),
    title: 'To-do King',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  });

  win.setAlwaysOnTop(!!state.settings.alwaysOnTop, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  win.loadFile(path.join(APP_DIR, 'renderer', 'index.html'));

  win.once('ready-to-show', () => {
    win.showInactive();
    setTimeout(() => send('ui:mode', {
      mode: state.mode,
      zoom: m.zoom,
      padx: m.padx,
      padt: m.padt,
      padb: m.padb,
      animate: false,
      seq: state.seq
    }), 60);
  });

  win.on('closed', () => {
    win = null;
  });

  win.webContents.on('render-process-gone', (_e, d) => {
    console.error('[renderer gone]', d);
    if (state.isQuitting || !win || win.isDestroyed()) return;
    // 渲染进程挂了就自动拉回来，别留一个空窗口
    setTimeout(() => {
      if (!state.isQuitting && win && !win.isDestroyed()) {
        try {
          win.reload();
        } catch (err) {
          console.error('[renderer reload failed]', err);
        }
      }
    }, 800);
  });

  win.webContents.on('unresponsive', () => {
    console.error('[renderer unresponsive]');
  });
}

/* ---------------- 正在播放 ---------------- */

function startNowPlaying() {
  nowPlaying = new NowPlaying({
    scriptPath: path.join(SCRIPT_DIR, 'now-playing.ps1'),
    controlPath: path.join(SCRIPT_DIR, 'now-control.ps1'),
    onUpdate: (data) => send('ui:now', data)
  });
  nowPlaying.start();
}

/* ---------------- 剪贴板历史 ---------------- */

function startClipboard() {
  clipHistory = new ClipboardHistory({
    file: CLIP_FILE,
    max: state.settings.clipMax,
    enabled: state.settings.clipEnabled !== false,
    images: state.settings.clipImages !== false,
    onChange: (snap) => send('ui:clip', snap)
  });
  clipHistory.start();
}

/* 兜底：窗口尺寸被外力改乱（DPI 切换、休眠唤醒、动画被打断）时，
   静默对齐回当前形态，避免出现“胶囊被拉成大椭圆”这种残留 */
function startHealWatch() {
  setInterval(() => {
    if (!win || win.isDestroyed() || state.animating) return;
    const want = metrics(state.mode).bounds;
    const cur = win.getBounds();
    const off =
      Math.abs(cur.width - want.width) > 1 || Math.abs(cur.height - want.height) > 1 ||
      Math.abs(cur.x - want.x) > 1 || Math.abs(cur.y - want.y) > 1;
    if (!off) return;
    win.setBounds(want);
    send('ui:mode', {
      mode: state.mode,
      zoom: metrics(state.mode).zoom,
      padx: PADX,
      padt: 0,
      padb: state.mode === 'open' ? PADB_OPEN : PADB_DOCK,
      animate: false,
      seq: state.seq
    });
  }, 1200);
}

/* ---------------- 开机自启动（写「启动」文件夹里的快捷方式） ---------------- */

const STARTUP_LNK = path.join(
  app.getPath('appData'),
  'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup',
  'To-do King.lnk'
);

function startupTarget() {
  // 打包版直接指向 exe（绿色版要指真身，不能指 %TEMP% 里的临时副本）
  return app.isPackaged
    ? { target: REAL_EXE, args: '' }
    : { target: process.execPath, args: `"${app.getAppPath()}"` };
}

function getAutoStart() {
  try {
    if (!fs.existsSync(STARTUP_LNK)) return false;
    const lnk = shell.readShortcutLink(STARTUP_LNK);
    return !!lnk && !!lnk.target && fs.existsSync(lnk.target);
  } catch {
    return false;
  }
}

function setAutoStart(on) {
  try {
    if (!on) {
      if (fs.existsSync(STARTUP_LNK)) fs.unlinkSync(STARTUP_LNK);
      return { ok: true, on: false };
    }
    fs.mkdirSync(path.dirname(STARTUP_LNK), { recursive: true });
    const t = startupTarget();
    const ok = shell.writeShortcutLink(STARTUP_LNK, 'create', {
      target: t.target,
      args: t.args,
      cwd: path.dirname(t.target),
      description: 'To-do King 桌面待办',
      icon: t.target,
      iconIndex: 0
    });
    return ok ? { ok: true, on: true } : { ok: false, error: '写入启动项失败' };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

/* ---------------- 托盘 ---------------- */

function toggleVisible() {
  if (!win) return;
  if (win.isVisible()) win.hide();
  else win.showInactive();
  refreshTray();
}

function refreshTray() {
  if (!tray) return;
  const open = state.mode === 'open';
  const menu = Menu.buildFromTemplate([
    {
      label: win && win.isVisible() ? '隐藏组件' : '显示组件',
      click: toggleVisible
    },
    {
      label: open ? '收起为顶部小条' : '展开面板',
      click: () => {
        if (!win) return;
        win.showInactive();
        applyMode(open ? 'dock' : 'open');
      }
    },
    { type: 'separator' },
    {
      label: '始终置顶',
      type: 'checkbox',
      checked: !!state.settings.alwaysOnTop,
      click: (item) => {
        state.settings.alwaysOnTop = item.checked;
        win && win.setAlwaysOnTop(item.checked, 'floating');
        persist();
        refreshTray();
      }
    },
    {
      label: '吸附顶部（悬停展开）',
      type: 'checkbox',
      checked: !!state.settings.dock,
      click: (item) => {
        state.settings.dock = item.checked;
        persist();
        if (!item.checked) applyMode('open');
        send('ui:settings', state.settings);
        refreshTray();
      }
    },
    {
      label: '配色跟随系统主题',
      type: 'checkbox',
      checked: (state.themeData && state.themeData.mode) === 'auto',
      click: (item) => {
        patchTheme({ mode: item.checked ? 'auto' : (nativeTheme.shouldUseDarkColors ? 'dark' : 'light') });
      }
    },
    { type: 'separator' },
    { label: '打开待办 .md', click: () => shell.openPath(resolveMdPath()) },
    { label: '编辑主题配置 theme.json', click: () => shell.openPath(THEME_PATH) },
    {
      label: '清空剪贴板历史',
      click: () => {
        if (clipHistory) clipHistory.clear();
      }
    },
    {
      label: '组件设置…',
      click: () => {
        if (!win) return;
        win.showInactive();
        applyMode('open');
        send('ui:open-settings');
      }
    },
    { type: 'separator' },
    { label: '退出', click: () => { state.isQuitting = true; app.quit(); } }
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  const candidates = ['tray.png', 'icon.png'].map((f) => path.join(ASSETS, f));
  let img = nativeImage.createEmpty();
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const loaded = nativeImage.createFromPath(p);
      if (!loaded.isEmpty()) {
        img = loaded.resize({ width: 16, height: 16 });
        break;
      }
    }
  }
  tray = new Tray(img);
  tray.setToolTip('To-do King · 桌面待办');
  tray.on('click', toggleVisible);
  refreshTray();
}

/* ---------------- 主题写入 ---------------- */

function patchTheme(patch) {
  const next = theme.merge(state.themeData || theme.DEFAULT_THEME, patch || {});
  state.themeData = next;
  try {
    theme.write(THEME_PATH, next);
  } catch (err) {
    return { ok: false, error: String(err) };
  }
  pushTheme();
  return { ok: true, theme: buildThemePayload() };
}

/* ---------------- IPC ---------------- */

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function registerIpc() {
  ipcMain.handle('app:init', () => {
    const md = readMd();
    watchMd(md.path);
    watchTheme();
    const m = metrics(state.mode);
    return {
      settings: state.settings,
      theme: buildThemePayload(),
      mode: state.mode,
      geometry: { zoom: m.zoom, padx: m.padx, padt: m.padt, padb: m.padb, openH: m.openH },
      md,
      paths: { md: md.path, theme: THEME_PATH, base: BASE_DIR },
      now: nowPlaying ? nowPlaying.get() : null,
      clip: clipHistory ? clipHistory.snapshot() : null,
      autoStart: getAutoStart(),
      version: app.getVersion(),
      platform: process.platform
    };
  });

  ipcMain.handle('fs:read-text', (_e, p) => {
    try {
      const target = String(p || '');
      if (!target || !fs.existsSync(target)) return { ok: false, error: '找不到这个文件' };
      const st = fs.statSync(target);
      if (!st.isFile()) return { ok: false, error: '这不是文件' };
      if (st.size > 4 * 1024 * 1024) return { ok: false, error: '文件太大，超过 4MB' };
      return { ok: true, path: target, content: fs.readFileSync(target, 'utf8') };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  ipcMain.handle('app:autostart-get', () => getAutoStart());
  ipcMain.handle('app:version', () => app.getVersion());

  ipcMain.handle('app:autostart-set', (_e, on) => {
    const res = setAutoStart(!!on);
    refreshTray();
    return res;
  });

  ipcMain.handle('settings:update', (_e, patch) => {
    const prevScale = state.settings.scale;
    const prevDock = state.settings.dock;
    state.settings = Object.assign({}, state.settings, patch || {});
    if ('alwaysOnTop' in (patch || {}) && win) {
      win.setAlwaysOnTop(!!state.settings.alwaysOnTop, 'floating');
    }
    // 剪贴板相关设置要同步给记录器，否则界面上关掉了后台还在记
    if (clipHistory && ('clipEnabled' in (patch || {}) || 'clipMax' in (patch || {}) || 'clipImages' in (patch || {}))) {
      if ('clipEnabled' in (patch || {})) clipHistory.setEnabled(!!state.settings.clipEnabled);
      if ('clipImages' in (patch || {})) clipHistory.setImages(!!state.settings.clipImages);
      if ('clipMax' in (patch || {})) clipHistory.setMax(state.settings.clipMax);
    }
    persist();
    if (state.settings.scale !== prevScale || state.settings.dock !== prevDock) {
      if (state.settings.dock) state.hoverEntered = true; // 重新开启吸附后，鼠标移开要能收
      applyMode(state.settings.dock ? state.mode : 'open');
    }
    return state.settings;
  });

  /* 主题：mode(mode/light/dark)、accent、或整块色板 */
  ipcMain.handle('theme:update', (_e, patch) => patchTheme(patch));

  ipcMain.handle('theme:read', () => {
    const res = loadTheme();
    state.themeError = res.error;
    return buildThemePayload();
  });

  ipcMain.handle('theme:open', async () => {
    const err = await shell.openPath(THEME_PATH);
    return err || '';
  });

  ipcMain.handle('theme:reveal', () => {
    shell.showItemInFolder(THEME_PATH);
    return true;
  });

  ipcMain.handle('theme:reset', () => {
    theme.write(THEME_PATH, theme.DEFAULT_THEME);
    return patchTheme({});
  });

  ipcMain.handle('win:mode', (_e, mode) => {
    if (mode !== 'dock' && mode !== 'open') return state.mode;
    if (mode === 'open') cancelCollapse();
    applyMode(mode);
    return state.mode;
  });

  ipcMain.on('win:hover', (_e, kind) => {
    if (kind === 'enter') cancelCollapse();
  });

  ipcMain.on('win:busy', (_e, busy) => {
    state.busy = !!busy;
    if (state.busy) cancelCollapse();
  });

  ipcMain.handle('md:read', () => {
    const md = readMd();
    if (state.watchedMd !== md.path) watchMd(md.path);
    return md;
  });

  ipcMain.handle('md:write', (_e, content) => {
    const p = resolveMdPath();
    try {
      fs.writeFileSync(p, content, 'utf8');
      state.selfWriteAt = Date.now();
      return { ok: true, path: p };
    } catch (err) {
      return { ok: false, error: String(err) };
    }
  });

  ipcMain.handle('md:choose', async () => {
    const res = await dialog.showOpenDialog(win, {
      title: '选择待办 Markdown 文件',
      defaultPath: path.dirname(resolveMdPath()),
      properties: ['openFile'],
      filters: [
        { name: 'Markdown', extensions: ['md', 'markdown', 'txt'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    });
    if (res.canceled || !res.filePaths.length) return null;
    const p = res.filePaths[0];
    state.settings.mdPath = p;
    persist();
    const md = readMd();
    watchMd(md.path);
    return md;
  });

  ipcMain.handle('md:reveal', () => {
    shell.showItemInFolder(resolveMdPath());
    return true;
  });

  ipcMain.on('app:quit', () => {
    state.isQuitting = true;
    app.quit();
  });

  ipcMain.handle('now:get', () => (nowPlaying ? nowPlaying.get() : null));

  /* ---------------- 剪贴板历史 ---------------- */

  ipcMain.handle('clip:list', () => (clipHistory ? clipHistory.snapshot() : { items: [], count: 0 }));

  ipcMain.handle('clip:copy', (_e, id) => {
    if (!clipHistory) return { ok: false, error: '剪贴板历史还没准备好' };
    return clipHistory.copy(String(id || ''));
  });

  ipcMain.handle('clip:remove', (_e, id) => {
    if (!clipHistory) return { ok: false };
    return clipHistory.remove(String(id || ''));
  });

  ipcMain.handle('clip:clear', () => {
    if (!clipHistory) return { ok: false };
    return clipHistory.clear();
  });

  ipcMain.handle('clip:set', (_e, patch) => {
    if (!clipHistory) return null;
    const p = patch || {};
    if ('enabled' in p) clipHistory.setEnabled(p.enabled);
    if ('images' in p) clipHistory.setImages(p.images);
    if ('max' in p) clipHistory.setMax(p.max);
    return clipHistory.snapshot();
  });

  ipcMain.handle('clip:reveal', () => {
    // 有图片记录时优先打开图片目录，那里更占地方
    const dir = clipHistory && clipHistory.imgDir;
    if (dir && fs.existsSync(dir) && clipHistory.items.some((it) => it.kind === 'image')) {
      shell.showItemInFolder(path.join(dir, clipHistory.items.find((it) => it.kind === 'image').file));
    } else if (fs.existsSync(CLIP_FILE)) {
      shell.showItemInFolder(CLIP_FILE);
    } else {
      shell.showItemInFolder(DATA_DIR);
    }
    return true;
  });

  ipcMain.handle('now:refresh', async () => {
    if (!nowPlaying) return null;
    await nowPlaying.reconnect();
    return nowPlaying.get();
  });

  ipcMain.handle('now:control', async (_e, action, aumid, position) => {
    if (!nowPlaying) return 'none';
    return nowPlaying.control(String(action), { aumid: aumid || '', position: Number(position) || 0 });
  });

  ipcMain.on('win:hide', () => {
    win && win.hide();
    refreshTray();
  });
}

/* ---------------- 启动 ---------------- */

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      win.showInactive();
      applyMode('open');
    }
  });

  app.whenReady().then(() => {
    state.settings = readSettings();
    loadTheme();
    registerIpc();
    createWindow();
    createTray();
    startNowPlaying();
    startClipboard();
    startHealWatch();
    startHoverWatch();

    nativeTheme.on('updated', () => {
      pushTheme();
    });

    screen.on('display-metrics-changed', () => applyMode(state.mode));
    screen.on('display-added', () => applyMode(state.mode));
    screen.on('display-removed', () => applyMode(state.mode));

    app.on('activate', () => {
      if (!win) createWindow();
    });
  });

  // 常驻托盘：关掉窗口不退出
  app.on('window-all-closed', () => {
    if (state.isQuitting) app.quit();
  });

  app.on('before-quit', () => {
    state.isQuitting = true;
    if (state.watchedMd) fs.unwatchFile(state.watchedMd);
    if (state.watchedTheme) fs.unwatchFile(state.watchedTheme);
    clearTimeout(state.morphTimer);
    if (nowPlaying) nowPlaying.stop();
    if (clipHistory) clipHistory.stop();
  });
}