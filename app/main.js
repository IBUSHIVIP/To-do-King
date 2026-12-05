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

/* 源码根（开发时=项目根；打包后=app.asar 根） */
const APP_DIR = path.join(__dirname, '..');
/* 数据根（开发时=项目根；打包后=exe 所在目录，方便绿色版） */
const BASE_DIR = app.isPackaged ? path.dirname(process.execPath) : APP_DIR;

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

/* 卡片本体尺寸（逻辑像素）与窗口留白（阴影用） */
const CARD = {
  dock: { w: 272, h: 40 },
  open: { w: 400, h: 540 }
};
const PADX = 14;
const PADB_DOCK = 10;
const PADB_OPEN = 16;
const TOP_GAP = 8;   // 卡片顶部离屏幕顶端的距离，做出悬浮椭圆的观感

const DEFAULTS = {
  scale: 1,
  surface: 1,
  fontFamily: '',
  fontSize: 14.5,
  titleSize: 23,
  fontWeight: 500,
  lineHeight: 1.55,
  letterSpacing: 0,
  radius: 26,
  clamp: 2,
  dock: true,          // 吸附顶部，悬停自动展开
  alwaysOnTop: true,
  mdPath: ''
};

const SAMPLE_MD = `# 今天

- [ ] !! 回复导师邮件，附上最新论文进度 09:30
- [ ] 修改 LMOEA 实验图，补高维对比 14:00
- [ ] 背 30 个英语单词 21:00
- [x] 整理今天的工作日志 18:00

# 本周

- [ ] 套磁邮件：华东理工 丁老师
- [ ] 把博士申请材料清单过一遍
- [ ] 预约体检

# 备忘

> 直接编辑这个 md 文件，组件会自动刷新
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
  leaveGuard: 0,
  morphTimer: null,
  internalMove: false
};

let win = null;
let tray = null;
let nowPlaying = null;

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
  return Object.assign({}, DEFAULTS, raw);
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
  const k = isOpen ? num(state.settings.scale, 1, 0.8, 1.5) : 1;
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
    bounds: {
      x: Math.round(wa.x + (wa.width - width) / 2),
      y: wa.y + TOP_GAP,
      width,
      height
    }
  };
}

/* 灵动岛式形变：窗口从椭圆胶囊平滑长成面板（带一点回弹） */
function morphTo(mode, animate) {
  const target = metrics(mode).bounds;
  const from = win.getBounds();
  clearTimeout(state.morphTimer);

  if (!animate) {
    win.setBounds(target);
    return;
  }

  const dur = mode === 'open' ? 380 : 240;
  const start = Date.now();
  // 展开时背部轻微过冲（弹性），收起重在“干脆”
  const ease = mode === 'open'
    ? (t) => {
        const c1 = 1.04;
        const c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
      }
    : (t) => 1 - Math.pow(1 - t, 4);

  const step = () => {
    if (!win || win.isDestroyed()) return;
    const p = Math.min(1, (Date.now() - start) / dur);
    const e = ease(p);
    win.setBounds({
      x: Math.round(from.x + (target.x - from.x) * e),
      y: Math.round(from.y + (target.y - from.y) * e),
      width: Math.max(1, Math.round(from.width + (target.width - from.width) * e)),
      height: Math.max(1, Math.round(from.height + (target.height - from.height) * e))
    });
    if (p < 1) {
      state.morphTimer = setTimeout(step, 10);
    }
  };
  step();
}

function applyMode(mode, opts) {
  const options = opts || {};
  const animate = options.animate !== false;
  state.mode = mode;
  if (!win || win.isDestroyed()) return;
  const m = metrics(mode);
  const payload = {
    mode,
    zoom: m.zoom,
    padx: m.padx,
    padt: m.padt,
    padb: m.padb,
    animate
  };
  // 收起时等形变快结束再换内容，避免小胶囊里塞着大面板的排版
  if (mode === 'dock' && animate) {
    setTimeout(() => send('ui:mode', payload), 200);
  } else {
    send('ui:mode', payload);
  }
  morphTo(mode, animate);
  refreshTray();
}

function cancelCollapse() {
  clearTimeout(state.leaveTimer);
  state.leaveTimer = null;
  state.leaveGuard = 0;
}

function scheduleCollapse() {
  if (!state.settings.dock || state.busy) return;
  cancelCollapse();
  // 只需极短的防抖，鼠标真的离开就立刻收
  state.leaveTimer = setTimeout(tickCollapse, 60);
}

function hit(pt, b) {
  return pt.x >= b.x - 2 && pt.x <= b.x + b.width + 2 && pt.y >= b.y - 2 && pt.y <= b.y + b.height + 2;
}

function tickCollapse() {
  state.leaveTimer = null;
  if (state.mode !== 'open' || !state.settings.dock || state.busy) return;
  const pt = screen.getCursorScreenPoint();
  // 光标还停在窗口里（或将来收缩成的椭圆范围内）就再等等
  const inside = hit(pt, win.getBounds()) || hit(pt, metrics('dock').bounds);
  if (inside && state.leaveGuard < 12) {
    state.leaveGuard += 1;
    state.leaveTimer = setTimeout(tickCollapse, 180);
    return;
  }
  state.leaveGuard = 0;
  // 先让内容淡出，再收缩成椭圆
  send('ui:will-collapse');
  setTimeout(() => {
    if (state.mode === 'open' && state.settings.dock && !state.busy) applyMode('dock', { animate: true });
  }, 110);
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
      animate: false
    }), 60);
  });

  win.on('closed', () => {
    win = null;
  });

  win.webContents.on('render-process-gone', (_e, d) => {
    console.error('[renderer gone]', d);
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
      geometry: { zoom: m.zoom, padx: m.padx, padt: m.padt, padb: m.padb },
      md,
      paths: { md: md.path, theme: THEME_PATH, base: BASE_DIR },
      now: nowPlaying ? nowPlaying.get() : null,
      version: app.getVersion(),
      platform: process.platform
    };
  });

  ipcMain.handle('settings:update', (_e, patch) => {
    const prevScale = state.settings.scale;
    const prevDock = state.settings.dock;
    state.settings = Object.assign({}, state.settings, patch || {});
    if ('alwaysOnTop' in (patch || {}) && win) {
      win.setAlwaysOnTop(!!state.settings.alwaysOnTop, 'floating');
    }
    persist();
    if (state.settings.scale !== prevScale || state.settings.dock !== prevDock) {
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
    if (kind === 'enter') {
      cancelCollapse();
      if (state.settings.dock && state.mode === 'dock') applyMode('open');
    } else if (kind === 'leave') {
      scheduleCollapse();
    }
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

  ipcMain.on('now:control', (_e, action) => {
    if (nowPlaying) nowPlaying.control(String(action));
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
  });
}