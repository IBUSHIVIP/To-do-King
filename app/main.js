'use strict';

/* ============================================================
   To-do King · 主进程
   - 窗口吸附在主屏顶部正中（灵动岛式）
   - dock：只露出一条窄条；鼠标移入自动展开成完整面板
   - open：完整面板；鼠标移出（且不在面板内）自动收回 dock
   ============================================================ */

const {
  app, BrowserWindow, ipcMain, dialog, Tray, Menu, Notification,
  nativeImage, nativeTheme, screen, shell, powerMonitor
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const https = require('node:https');
const { spawn } = require('node:child_process');
const theme = require('./theme');
const { NowPlaying } = require('./now-playing');
const { ClipboardHistory } = require('./clipboard-history');
const { QingtingSession } = require('./qingting');
const { Lyrics } = require('./lyrics');
const { DeviceMonitor } = require('./devices');
const paths = require('./paths');

/* 源码根（开发时=项目根；打包后=app.asar 根） */
const APP_DIR = path.join(__dirname, '..');
/* 绿色版（electron-builder 的 portable 目标）会把程序解到 %TEMP% 再跑，
   此时 process.execPath 指向临时目录，真正的 exe 位置由这两个环境变量给出 */
const PORTABLE_DIR = process.env.PORTABLE_EXECUTABLE_DIR || '';
const PORTABLE_EXE = process.env.PORTABLE_EXECUTABLE_FILE || '';
/* 真实可执行文件路径：开机自启的快捷方式要指向它，不能指到临时目录 */
const REAL_EXE = PORTABLE_EXE || process.execPath;

/* ---------------- 数据根：整个软件一个文件夹 ----------------
   1.13.0 起不再往 %APPDATA% 里散东西：安装版把 data/、config/ 和 Chromium 的
   userdata/（Cache、GPUCache、Code Cache 这些）全都放在 exe 旁边的文件夹里。
   软件装在哪，数据就在哪，搬走整个目录就是完整备份。
   唯一例外是装到 Program Files 这类没写权限的位置，只能退回 %APPDATA%
   （否则连设置都存不下来），此时行为与 1.12.x 一致。 */
const LEGACY_BASE = path.join(app.getPath('appData'), 'To-do King'); // 1.6.0–1.12.x 的安装版数据目录
/* exe 所在目录（安装版=程序目录；绿色版=真身目录）：搬迁、静默安装都要用它 */
const EXE_DIR = path.dirname(REAL_EXE);

function isWritable(dir) {
  try {
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

let BASE_DIR;
let BASE_IS_EXE_DIR = false;   // 数据是否跟着 exe 走（决定升级/迁移的整套逻辑）
if (!app.isPackaged) {
  BASE_DIR = APP_DIR;              // 开发时=项目根
} else if (isWritable(EXE_DIR)) {
  BASE_DIR = EXE_DIR;              // 安装版 / 绿色版=exe 旁边
  BASE_IS_EXE_DIR = true;
} else {
  BASE_DIR = LEGACY_BASE;          // 装到只读目录才退回 %APPDATA%
}

/* Chromium 自己的缓存目录（Cache / GPUCache / Code Cache / Local Storage…）
   默认在 userData 里；挪到 <数据根>\userdata，缓存也就不会再留在 %APPDATA%。
   必须在 app ready 之前改，晚一步 Chromium 就按老路径建好了。 */
const USERDATA_DIR = path.join(BASE_DIR, 'userdata');
if (app.isPackaged && BASE_IS_EXE_DIR) {
  try {
    app.setPath('userData', USERDATA_DIR);
    app.setPath('sessionData', USERDATA_DIR);   // Electron 21+ 的缓存路径从这里派生
  } catch (err) {
    console.error('[paths] userData 改到安装目录失败', err);
  }
}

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

/* 背景文件：data/background.<ext>，图片 / GIF / 视频都往这一个位置放 */
const BG_FILE_RE = /^background\.(png|jpe?g|webp|bmp|gif|mp4|webm|m4v|mov|ogv)$/i;
const BG_VIDEO_RE = /^\.(mp4|webm|m4v|mov|ogv)$/i;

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
/* 卡片上方在窗口内留出的透明余量：切换动画落位时会往上弹一下，
   没有这块余量，面板顶边会被窗口边缘切平（弹出那一下的圆角会变直角）。
   窗口整体上移同样的距离，所以卡片在屏幕上的位置不变。 */
const PADT = 8;

/* 吸附在左/右侧时的布局（逻辑像素，渲染层用同一套数字，改这里要同步 styles.css）：
   收起时窗口 = [外侧透明 10][胶囊 40][外侧透明 10]，
   展开时窗口 = [外侧透明 10][面板 400][内侧透明 14]，左上角不动、只往内侧长。
   胶囊在侧边是竖着的：把 400×40 的小条整体转 90°，占 40 宽、400 高。 */
const SIDE = {
  gap: 8,        // 胶囊外边离屏幕边缘的距离
  padOut: 10,    // 窗口在外侧留的透明余量（给阴影）
  padIn: 14      // 面板内侧留的透明余量
};

/* 四个边都能吸：上下横躺，左右竖贴 */
const DOCK_SIDES = ['top', 'left', 'right', 'bottom'];

/* 小条「尾巴」那一小块（CSS 像素，和 styles.css 的 .dock__grip 同宽）。
   鼠标停在这一块上不展开面板，按住它才能拖动胶囊——否则一悬停面板就弹开，
   鼠标根本按不住小条，拖动等于不能用。 */
const GRIP = 44;

/* 抓手段在屏幕坐标里的范围：小条「条尾」那一小格。
   顶 / 底吸附时是右侧 44×40 的一格；左右吸附时胶囊整条转了 90°，
   本地右侧 = 屏幕上方（吸左边）/ 下方（吸右边）。只用于吸附态。 */
function gripBand(b, side, k) {
  const g = Math.round(GRIP * k);
  const padx = Math.round(PADX * k);
  const padt = Math.round(PADT * k);
  const thick = Math.round(CARD.dock.h * k);
  if (side === 'top' || side === 'bottom') {
    const cardRight = b.x + b.width - padx;
    const y = side === 'bottom'
      ? b.y + b.height - Math.round(PADB_DOCK * k) - thick
      : b.y + padt;
    return { x: cardRight - g, y, width: g, height: thick };
  }
  const cardLeft = side === 'left'
    ? b.x + Math.round(SIDE.padOut * k)
    : b.x + b.width - Math.round(SIDE.padOut * k) - thick;
  const capTop = b.y + padt;
  const y = side === 'left' ? capTop : capTop + Math.round(CARD.dock.w * k) - g;
  return { x: cardLeft, y, width: thick, height: g };
}

function sideOf() {
  const s = state.settings && state.settings.dockSide;
  return DOCK_SIDES.includes(s) ? s : 'top';
}

/* 拖到哪块屏幕就吸在哪块屏幕上：记住显示器 id，拔了/换了就回主屏 */
function workArea() {
  const want = String((state.settings && state.settings.dockDisplay) || '');
  if (want) {
    const d = screen.getAllDisplays().find((x) => String(x.id) === want);
    if (d) return d.workArea;
  }
  return screen.getPrimaryDisplay().workArea;
}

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
  bgImage: '',         // 自定义背景图（存在 data/ 下的副本路径，空 = 不启用）
  bgFade: 70,          // 背景图透明度 %：100 = 完全透明（等于没开）
  dock: true,          // 吸附顶部，悬停自动展开
  alwaysOnTop: true,
  remind: true,        // 行尾写了 HH:MM 的待办到点提醒（展开卡片）
  autoUpdate: true,    // 启动后自动检查新版本
  mdPath: '',
  clipEnabled: true,   // 记录剪贴板历史
  clipImages: true,    // 连图片一起记（存在 data/clips/）
  clipMax: 60,         // 最多保留多少条
  devicesOn: true,     // 外接设备面板（常驻 PowerShell 读 PnP）
  devicesTick: 5,      // 设备扫描间隔（秒），2–30
  dockSide: 'top',     // 吸附位置：top 顶部 / left 左侧 / right 右侧 / bottom 底部（拖动胶囊也能改）
  dockPos: 0.5,        // 沿这条边的位置 0–1：0 = 贴起点，1 = 贴终点，0.5 = 居中
  dockDisplay: '',     // 吸附在哪块屏幕（显示器 id），空 = 主屏
  lastRunVersion: ''   // 上次跑的是哪个版本，升级后第一次启动要顺手清旧安装包
};

/* 首次运行生成的模板：只放最基础的两个待办，别一上来就塞一堆示例 */
const SAMPLE_MD = `# 今天

- [ ] 喝够八杯水
- [ ] 打印报告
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
  swapTimer: null,       // 切换动画期间延后改窗口尺寸的定时器
  collapseTimer: null,   // 淡出后真正收起的定时器
  animating: false,
  seq: 0,
  lastSentSeq: 0,
  internalMove: false,
  remindItems: [],       // 当前正在提醒的那几条（「标记完成/稍后」回来时按这个处理）
  remindTimer: null,     // 主进程侧的到点检查定时器
  remindFired: {}        // 已提醒过的 key，避免一分钟内反复弹
};

let win = null;
let tray = null;
let nowPlaying = null;
let clipHistory = null;
let devices = null;
const CLIP_FILE = path.join(DATA_DIR, 'clipboard.json');
/* 播放详情 / 歌词：青听音乐把完整曲目写在它自己的会话文件里，
   SMTC 只给一个应用名，靠这一份补齐歌名歌手专辑封面 */
let qingting = null;
let lyrics = null;
const lyricState = { key: '', lines: [] };

/* ---------------- 目录 / 设置 ---------------- */

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(CONFIG_DIR, { recursive: true });
}

/* ---------------- 数据搬迁 / 清理 / 升级保底 ----------------
   1.13.0 的数据根改成「exe 旁边」，牵扯三件必须按顺序做的事：
   ① 升级安装前先把 data/ config/ 抄到 %TEMP% 暂存（NSIS 会把整个安装目录删掉）；
   ② 新版本第一次启动，把暂存的数据搬回原位；
   ③ 老版本留在 %APPDATA%\To-do King 的数据搬过来之后，把这个目录清掉。 */

/* 暂存目录：%TEMP%\To-do King\keep（安装包也放同级的 update\） */
const TEMP_ROOT = path.join(app.getPath('temp'), 'To-do King');
const KEEP_DIR = path.join(TEMP_ROOT, 'keep');

function copyDirIfExists(from, to) {
  return paths.copyDirIfExists(from, to);
}

/* 升级/覆盖安装前调用：把用户数据抄到暂存目录，装完由新版本自己搬回来。 */
function snapshotBeforeUpdate() {
  if (!app.isPackaged || !BASE_IS_EXE_DIR) return false;
  const res = paths.snapshotData({
    dataDir: DATA_DIR,
    configDir: CONFIG_DIR,
    keepDir: KEEP_DIR,
    version: app.getVersion()
  });
  if (res.ok) console.log('[update] 已暂存数据到', KEEP_DIR);
  else console.error('[update] 暂存数据失败', res.reason);
  return !!res.ok;
}

/* 启动早期（读设置之前）调用：暂存里有数据而当前目录是空的，就搬回来 */
function restoreAfterUpdate() {
  const res = paths.restoreKeptData({ dataDir: DATA_DIR, configDir: CONFIG_DIR, keepDir: KEEP_DIR });
  if (res.restored) console.log('[update] 已把升级前的数据搬回', BASE_DIR);
  else if (res.error) console.error('[update] 还原数据失败，暂存仍在', KEEP_DIR, res.error);
}

/* 1.6.0–1.12.x 的安装版把数据放在 %APPDATA%\To-do King：搬过来、把旧目录清掉。
   绿色版不碰这里——它本来就自带数据，不能顺手把另一份安装的数据搬走再删掉。 */
function migrateLegacyBase() {
  if (!app.isPackaged || !BASE_IS_EXE_DIR || PORTABLE_DIR) return;
  const res = paths.migrateLegacyBase({
    legacyBase: LEGACY_BASE,
    baseDir: BASE_DIR,
    dataDir: DATA_DIR,
    configDir: CONFIG_DIR
  });
  if (res.migrated) console.log('[migrate] 已把 %APPDATA% 的数据搬到', BASE_DIR);
  if (res.cleaned) console.log('[migrate] 已清理旧数据目录', LEGACY_BASE);
  else if (res.error) console.warn('[migrate] 旧目录没搬完/没清掉，下次启动再试：', res.error);
}

/* 老版本存下来的 mdPath 可能指在程序目录或 %APPDATA% 里，数据搬走后要改到新位置 */
function remapMdPath(p) {
  if (!p) return p;
  for (const root of [EXE_DIR, LEGACY_BASE]) {
    if (!root) continue;
    const rel = path.relative(root, p);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) continue;
    const moved = path.join(BASE_DIR, rel);
    if (fs.existsSync(moved)) return moved;
  }
  return p;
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
  restoreAfterUpdate();
  migrateLegacyBase();
  migrateSettings();
  let raw = {};
  try {
    raw = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
  } catch {
    raw = {};
  }
  const merged = Object.assign({}, DEFAULTS, raw);
  // 老版本把待办文件指在程序目录里，升级后要跟着数据一起改到新位置
  merged.mdPath = remapMdPath(merged.mdPath);
  // 液态玻璃的「透」靠的是光泽分层（顶部高光、斜向 sheen、噪点、强调色晕），
  // 底色保持 1 不透，避免桌面文字透过卡片。想要更通透由用户在设置里下调「玻璃浓度」。
  if (merged.glassRev !== 2) {
    if (merged.surface !== 1) merged.surface = DEFAULTS.surface;
    merged.glassRev = 2;
  }
  return merged;
}

/* ---------------- 升级后清理旧安装包 ----------------
   设置里下载的更新包落在 %TEMP%\To-do King\update，装完没人管就一直躺着（一个 80 多 MB）。
   升级到新版本后第一次启动时，把「不是当前版本」的安装包删掉；
   当前版本那一个留着——万一要重装，不用重新下载 80 MB。
   顺便扫一眼 %TEMP% 根目录，清掉 1.12.x 及以前留在那里的包。 */
const INSTALLER_RE = /^To-do[\s._-]*King[\s._-]*Setup[\s._-]*(\d+\.\d+\.\d+)[\s._-]*\.exe$/i;

function sweepInstallers(dir, removed) {
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return;
  }
  const cur = app.getVersion();
  for (const name of names) {
    const m = INSTALLER_RE.exec(name);
    if (!m || m[1] === cur) continue;
    try {
      fs.unlinkSync(path.join(dir, name));
      removed.push(name);
    } catch {
      /* 安装程序还占着句柄，下次启动再清 */
    }
  }
}

function cleanupOldInstallers() {
  const removed = [];
  sweepInstallers(path.join(TEMP_ROOT, 'update'), removed);
  sweepInstallers(app.getPath('temp'), removed);
  if (removed.length) console.log('[update] 已清理旧安装包:', removed.join(', '));
  return removed;
}

/* ---------------- 数据目录 / 缓存 ----------------
   数据都在 exe 旁边，用户想备份就整个目录复制走，想省空间就点「清理缓存」
   清掉 Chromium 的 Cache / GPUCache / Code Cache（浏览器内核的临时文件，
   删了只会重新生成，不碰 todos.md 和 config）。 */

function dataStats() {
  const userdata = app.getPath('userData');
  return {
    base: BASE_DIR,
    userdata,
    inInstallDir: BASE_IS_EXE_DIR,
    totals: {
      data: paths.dirSize(DATA_DIR),
      config: paths.dirSize(CONFIG_DIR),
      cache: paths.cacheBytes(userdata)
    }
  };
}

function clearCaches() {
  const res = paths.clearCaches(app.getPath('userData'));
  if (res.freed) console.log('[cache] 已清理', (res.freed / 1048576).toFixed(1), 'MB 缓存');
  return { freed: res.freed, totals: dataStats().totals };
}

/* 版本号和上次记下的不一样 = 刚升级（或第一次装）到这一版 */
function markRunVersion() {
  const cur = app.getVersion();
  if (state.settings.lastRunVersion === cur) return;
  state.settings.lastRunVersion = cur;
  persist();
  // 延后几秒再删：安装程序常常还在收尾，文件句柄没放开
  setTimeout(() => cleanupOldInstallers(), 4000);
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
  const wa = workArea();
  const isOpen = mode === 'open';
  // 缩放对两种形态都生效，否则调过缩放后展开时宽度也会跟着变
  const k = num(state.settings.scale, 1, 0.8, 1.5);
  const side = sideOf();
  // 沿边位置：窗口在「两端各留 gap」的可移动区间里按比例摆
  const pos = num(state.settings.dockPos, 0.5, 0, 1);

  if (side === 'left' || side === 'right') {
    /* 左右吸附：窗口左上角固定（竖向不动，展开/收起时胶囊不跟着跳），
       只有「往内侧伸出去的那一半」在变——收起时只有窄窄一条，展开时整块面板 */
    const railT = Math.round(CARD.dock.h * k);       // 胶囊厚度 40
    const k_openW = Math.round(CARD.open.w * k);
    const openW = Math.round((SIDE.padOut + CARD.open.w + SIDE.padIn) * k);
    const dockW = Math.round((SIDE.padOut + CARD.dock.h + SIDE.padOut) * k);
    const width = isOpen ? openW : dockW;
    const height = isOpen
      ? Math.round((PADT + CARD.open.h + PADB_OPEN) * k)
      : Math.round((PADT + CARD.dock.w + PADB_DOCK) * k);
    const x = side === 'left'
      ? Math.round(wa.x + SIDE.gap - SIDE.padOut * k)
      : Math.round(wa.x + wa.width - SIDE.gap + SIDE.padOut * k - width);
    // 竖着放：按「胶囊这条 400 长的边」算位置，展开/收起时胶囊不会跟着上下挪
    const capLen = Math.round(CARD.dock.w * k);
    const roomY = Math.max(0, wa.height - SIDE.gap * 2 - capLen);
    const y = Math.round(wa.y + SIDE.gap + roomY * pos - PADT * k);
    return {
      zoom: k,
      padx: PADX,
      padt: PADT,
      padb: isOpen ? PADB_OPEN : PADB_DOCK,
      openH: CARD.open.h,
      side,
      railT,
      openW: k_openW,
      bounds: { x, y, width, height }
    };
  }

  const card = isOpen ? CARD.open : CARD.dock;
  const cw = Math.round(card.w * k);
  const ch = Math.round(card.h * k);
  const padb = isOpen ? PADB_OPEN : PADB_DOCK;
  const width = cw + PADX * 2;
  const height = ch + padb + PADT;
  const roomX = Math.max(0, wa.width - SIDE.gap * 2 - cw);
  // pos 说的是「卡片自己」在这条边上的位置：两端各留 gap，pos=0.5 就是正中
  const cardX = Math.round(wa.x + SIDE.gap + roomX * pos);
  const x = cardX - PADX;
  // 顶部：卡片贴屏幕上沿；底部：卡片贴屏幕下沿，面板往上长
  const y = side === 'bottom'
    ? Math.round(wa.y + wa.height - SIDE.gap - ch - PADT)
    : wa.y + TOP_GAP - PADT;
  return {
    zoom: k,
    padx: PADX,
    padt: PADT,
    padb,
    // 展开态的逻辑高度（未乘缩放）：渲染层用它把面板一次性排好版，
    // 形变过程中窗口只是「揭开」这块已经定型的画面，内部不再逐帧重排
    openH: CARD.open.h,
    side,
    railT: Math.round(CARD.dock.h * k),
    openW: cw,
    bounds: {
      x,
      y,
      width,
      height
    }
  };
}


/* 形态切换：窗口不再补间长高，改成「瞬切 + 渲染层演两张卡交替」
   原因：交替动画要两张卡同台，一张从窗口下沿升上来、一张退到后面，
   所以窗口必须在动画开始前就是展开态的尺寸（多出来的都是透明区），
   收起时反过来——先把动画演完，最后再把窗口收回去。
   SWAP_MS 必须和 renderer/styles.css 里的 --swap-dur 一致。 */
const SWAP_MS = 560;
// 调试用：TK_SLOW=5 把切换动画放慢 5 倍，方便逐帧看（同时回传给渲染层当 --swap-dur）
const SWAP_SLOW = Number(process.env.TK_SLOW) || 1;
// 调试用：TK_NO_ANIM=1 关掉切换动画（形态切换仍然改窗口尺寸），
// 用来把「Windows 重排透明窗口」和「渲染层演动画」两块开销分开量
const NO_SWAP_ANIM = process.env.TK_NO_ANIM === '1';
const swapDur = () => Math.round(SWAP_MS * SWAP_SLOW);

function swapTo(mode, animate) {
  if (!win || win.isDestroyed()) return;
  const target = metrics(mode).bounds;
  const ms = swapDur();
  clearTimeout(state.swapTimer);
  state.swapTimer = null;

  if (!animate) {
    win.setBounds(target);
    state.animating = false;
    return;
  }

  state.animating = true;
  if (mode === 'open') {
    // 先把窗口撑开：透明区域看不见，面板随后从下沿升上来
    win.setBounds(target);
    state.swapTimer = setTimeout(() => {
      state.swapTimer = null;
      state.animating = false;
      healOnce();          // 动画刚停，补一次精确校正
    }, ms);
  } else {
    // 动画期间窗口保持大尺寸，否则面板会被窗口边缘切掉
    state.swapTimer = setTimeout(() => {
      state.swapTimer = null;
      if (!win || win.isDestroyed()) return;
      win.setBounds(target);
      state.animating = false;
      healOnce();
    }, ms);
  }
}

function applyMode(mode, opts) {
  const options = opts || {};
  if (!win || win.isDestroyed()) {
    state.mode = mode;
    return;
  }
  // 形态没变（换分辨率、调缩放、改设置后的重排）不需要演交替动画，直接对齐尺寸
  const animate = options.animate !== false && state.mode !== mode && !NO_SWAP_ANIM;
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
    side: m.side,
    railT: m.railT,
    animate,
    swapMs: swapDur(),
    seq
  };
  // 任何一次形态切换都要作废上一次还没发出去的 ui:mode
  clearTimeout(state.modeTimer);
  state.modeTimer = null;

  // 两个方向都立刻通知渲染层：它需要从头就开始演动画
  state.lastSentSeq = seq;
  send('ui:mode', payload);

  swapTo(mode, animate);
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

/* ---------------- 拖着胶囊换边 ----------------
   渲染层按下胶囊 → 这里跟着真实光标搬窗口（不靠 mousemove，窗口自己跟着
   光标跑的时候 DOM 事件会抖）；松手时按「离哪条边最近」吸附，并记住
   沿这条边的位置（dockPos 0–1），下次启动还停在原处。 */
let dragInfo = null;
let dragTimer = null;

function dragBegin() {
  if (!win || win.isDestroyed() || dragInfo) return;
  if (state.mode !== 'dock') return;
  const p = screen.getCursorScreenPoint();
  dragInfo = { cx: p.x, cy: p.y, b: win.getBounds() };
  // 记下「按住的是胶囊上的哪一点」：落位时让这一点还压在光标下，胶囊才不会跳到别处
  dragInfo.gx = p.x - dragInfo.b.x;
  dragInfo.gy = p.y - dragInfo.b.y;
  state.dragging = true;
  state.hoverInAt = 0;
  state.outSince = 0;
  cancelCollapse();
  clearInterval(dragTimer);
  dragTimer = setInterval(() => {
    if (!dragInfo || !win || win.isDestroyed()) return;
    const q = screen.getCursorScreenPoint();
    // 只搬位置，尺寸不动：拖的过程中窗口一直是胶囊那块大小
    win.setBounds({
      x: dragInfo.b.x + (q.x - dragInfo.cx),
      y: dragInfo.b.y + (q.y - dragInfo.cy),
      width: dragInfo.b.width,
      height: dragInfo.b.height
    });
  }, 12);
}

/* 松手：就近吸边 + 记下沿边位置。返回最终落在哪条边 */
function dragFinish() {
  clearInterval(dragTimer);
  dragTimer = null;
  state.dragging = false;
  if (!dragInfo) return sideOf();
  const info = dragInfo;
  dragInfo = null;
  if (!win || win.isDestroyed()) return sideOf();

  const p = screen.getCursorScreenPoint();
  const disp = screen.getDisplayNearestPoint(p);
  const wa = disp.workArea;
  const k = num(state.settings.scale, 1, 0.8, 1.5);
  const dl = p.x - wa.x;
  const dr = wa.x + wa.width - p.x;
  const dt = p.y - wa.y;
  const db = wa.y + wa.height - p.y;
  const near = Math.min(dl, dr, dt, db);
  const side = near === dl ? 'left' : near === dr ? 'right' : near === dt ? 'top' : 'bottom';

  /* 沿边位置：把胶囊这条边放进「两端各留 gap」的区间里算比例。
     用「光标 - 抓取点偏移」还原胶囊自己的左上角，抓哪儿就落哪儿。 */
  const capLen = Math.round(CARD.dock.w * k);
  let pos = 0.5;
  if (side === 'left' || side === 'right') {
    const room = Math.max(1, wa.height - SIDE.gap * 2 - capLen);
    const grabY = Math.min(capLen, Math.max(0, info.gy - PADT * k));
    const cardTop = p.y - grabY;
    pos = (cardTop - wa.y - SIDE.gap) / room;
  } else {
    const room = Math.max(1, wa.width - SIDE.gap * 2 - capLen);
    const grabX = Math.min(capLen, Math.max(0, info.gx - PADX));
    const cardLeft = p.x - grabX;
    pos = (cardLeft - wa.x - SIDE.gap) / room;
  }

  state.settings.dockSide = side;
  state.settings.dockPos = Math.min(1, Math.max(0, pos));
  state.settings.dockDisplay = String(disp.id);
  // 松手时光标多半还压在胶囊上：锁到鼠标移开为止，别一放手就自动展开
  state.hoverLock = true;
  persist();
  // 落位不需要演动画：窗口本来就在光标下面，直接对齐到吸附位置
  applyMode(state.mode, { animate: false });
  send('ui:settings', state.settings);
  return side;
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
  /* 光标坐标缓存：40ms 一次轮询里，绝大多数时刻鼠标根本没动（比如在写代码、
     在看视频），这时候 getBounds + 命中测试全是白跑，直接退出即可。
     注意不能无脑跳过——「悬停 60ms 才展开」「移出 100ms 才收起」这两个计时
     依赖每一帧都进来，所以 hoverInAt / outSince 还在计时、或者正在演动画时，
     必须照常跑完整个判定。 */
  let lastX = -1e9;
  let lastY = -1e9;
  setInterval(() => {
    if (!win || win.isDestroyed() || state.isQuitting) return;
    // 拖胶囊的时候形态和位置都是用户说了算，别插手（否则 40ms 后就被判成「移出」收回去了）
    if (state.dragging) return;
    const pt = screen.getCursorScreenPoint();
    const moved = pt.x !== lastX || pt.y !== lastY;
    if (!moved && !state.animating && !state.hoverInAt && !state.outSince) return;
    lastX = pt.x;
    lastY = pt.y;
    // 顶部那圈透明余量（PADT）不算「碰上了」：否则鼠标贴到屏幕顶边、在别的软件
    // 标签栏上划过去时也会被判定为悬停在卡片上，面板自己弹出来。
    // 吸在左右两侧时同理，把贴着屏幕边的透明余量剔掉。
    const b = win.getBounds();
    const k = num(state.settings.scale, 1, 0.8, 1.5);
    const side = sideOf();
    let ix = 0;
    let iy = 0;
    let ir = 0;
    if (side === 'top') {
      iy = PADT;
    } else if (side === 'left') {
      ix = Math.round(SIDE.padOut * k);
    } else if (side === 'right') {
      ir = Math.round(SIDE.padOut * k);
    } else {
      // 底部：上边的透明余量（PADT）不算碰上，下边贴着屏幕沿也无所谓
      iy = PADT;
    }
    const inside = pt.y >= b.y + iy &&
      hit(pt, { x: b.x + ix, y: b.y + iy, width: b.width - ix - ir, height: b.height - iy });
    // 贴屏幕沿的抓手段：悬在这里不算「碰上」，否则面板一弹开就再也按不住小条了
    const onGrip = state.mode === 'dock' && hit(pt, gripBand(b, side, k));

    if (state.animating) {
      if (inside && state.mode === 'open') state.hoverEntered = true;
      return;
    }

    if (state.mode === 'dock') {
      state.outSince = 0;
      // 刚拖到位的胶囊：先等鼠标离开一次，再恢复「悬停就展开」
      if (state.hoverLock) {
        if (!inside) state.hoverLock = false;
        return;
      }
      if (!state.settings.dock || !inside || onGrip) {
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
      /* 这里保持 false：实测开着后台降频反而更费——窗口收成小条再展开时，
         Chromium 得把整块画面重新栅格化一遍，单次动效 CPU 从 830ms 涨到 1240ms。
         真正的后台省电放在「收进托盘」那一刻（见 win.on('hide')），
         那时没有动画、也没人看得见 */
      backgroundThrottling: false
    }
  });

  win.setAlwaysOnTop(!!state.settings.alwaysOnTop, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  win.loadFile(path.join(APP_DIR, 'renderer', 'index.html'));

  win.once('ready-to-show', () => {
    win.showInactive();
    setTimeout(assertTop, 200);
    setTimeout(() => send('ui:mode', {
      mode: state.mode,
      zoom: m.zoom,
      padx: m.padx,
      padt: m.padt,
      padb: m.padb,
      openH: m.openH,
      // 这条首帧事件也必须带上 side：渲染层收到后会重建 geometry，
      // 早前漏了 side，侧边吸附启动时会被当成「顶部」，胶囊整条横过来压在窗口左上角
      side: m.side,
      railT: m.railT,
      animate: false,
      swapMs: swapDur(),
      seq: state.seq
    }), 60);
  });

  win.on('closed', () => {
    win = null;
  });

  /* 收进托盘（win:hide）时这一帧根本没人看，这时候才让 Chromium 降频省电；
     重新显示立刻解除，免得回来第一帧要重栅格化、动效发涩 */
  win.on('hide', () => {
    try { win.webContents.setBackgroundThrottling(true); } catch { /* 忽略 */ }
  });
  win.on('show', () => {
    try { win.webContents.setBackgroundThrottling(false); } catch { /* 忽略 */ }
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

/* ---------------- 到点提醒的小窗 ----------------
   为什么单独开一个窗口：主窗口收起时只有 400×40 一条，展开又要等动画，
   而且它可能被别的窗口压住。这里开一个 420 宽、置顶、不占任务栏的小卡片，
   屏幕上直接弹出「该做这件事了」，带「标记完成 / 5 分钟后再提醒 / 知道了」。 */

const REMIND_W = 420;
const REMIND_H_MIN = 142;         // 一条时的高度（再高就空出一大块）
const REMIND_H_MAX = 236;         // 四条及以上不再长高，列表自己滚
const REMIND_AUTO_HIDE = 90000;   // 没人理它 90 秒就收起来，系统通知里还留着

let remindWin = null;
let remindHideTimer = 0;

function remindBounds(count) {
  const wa = screen.getPrimaryDisplay().workArea;
  const w = Math.min(REMIND_W, Math.max(320, wa.width - 40));
  /* 高度跟着条数走：一条只有一行字，给 190 会空出一大片 */
  const n = Math.min(Math.max(Number(count) || 1, 1), 4);
  const want = REMIND_H_MIN + (n - 1) * 26;
  const h = Math.min(want, REMIND_H_MAX, Math.max(150, wa.height - 40));
  return {
    x: Math.round(wa.x + (wa.width - w) / 2),
    y: Math.round(wa.y + Math.min(150, Math.round(wa.height * 0.16))),
    width: w,
    height: h
  };
}

function closeReminderWindow() {
  clearTimeout(remindHideTimer);
  remindHideTimer = 0;
  if (remindWin && !remindWin.isDestroyed()) remindWin.close();
  remindWin = null;
}

function notifyReminder(items) {
  if (!Notification.isSupported()) return;
  const names = items.map((i) => i.text).filter(Boolean).join('、');
  const first = items[0] || {};
  const title = items.length > 1 ? `待办提醒 · ${items.length} 条` : '待办提醒';
  const body = (names.length > 110 ? `${names.slice(0, 110)}…` : names)
    + (first.when ? `（${first.when}）` : '');
  try {
    const n = new Notification({
      title,
      body,
      icon: path.join(ASSETS, 'icon.png'),
      silent: false
    });
    n.on('click', () => {
      if (remindWin && !remindWin.isDestroyed()) {
        remindWin.show();
        remindWin.moveTop();
      }
    });
    n.show();
  } catch (err) {
    console.error('[remind notify]', err);
  }
}

function showReminderWindow(items) {
  const list = (Array.isArray(items) ? items : [])
    .filter((i) => i && String(i.text || '').trim());
  if (!list.length) return false;
  state.remindItems = list;

  const b = remindBounds(list.length);
  if (remindWin && !remindWin.isDestroyed()) {
    remindWin.setBounds(b);
    remindWin.webContents.send('remind:data', { items: list });
    remindWin.show();
    remindWin.moveTop();
  } else {
    remindWin = new BrowserWindow({
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      show: false,
      title: '待办提醒',
      icon: path.join(ASSETS, 'icon.png'),
      webPreferences: {
        preload: path.join(__dirname, 'preload-reminder.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        spellcheck: false
      }
    });
    remindWin.setAlwaysOnTop(true, 'screen-saver');
    remindWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    remindWin.loadFile(path.join(APP_DIR, 'renderer', 'reminder.html'));
    remindWin.webContents.once('did-finish-load', () => {
      if (!remindWin || remindWin.isDestroyed()) return;
      remindWin.webContents.send('remind:data', { items: list });
      remindWin.show();
      remindWin.moveTop();
    });
    remindWin.on('closed', () => { remindWin = null; });
  }

  clearTimeout(remindHideTimer);
  remindHideTimer = setTimeout(() => {
    remindHideTimer = 0;
    if (remindWin && !remindWin.isDestroyed()) remindWin.close();
  }, REMIND_AUTO_HIDE);

  notifyReminder(list);
  return true;
}

/* ---------------- 到点检查（放在主进程，别指望渲染层） ----------------
   渲染进程在窗口收进托盘后会被 Chromium 降频，15 秒的 setInterval 可能
   拖到一分钟才跑一次；这里在主进程里读 md、对齐到整分钟后再查，
   窗口藏起来、渲染层睡着了也照样提醒。 */

const REMIND_RE_DATE = /\s+((?:\d{4}-)?\d{1,2}-\d{1,2})\s+(\d{1,2}:\d{2})\s*$/;
const REMIND_RE_TIME = /\s+(\d{1,2}:\d{2})\s*$/;
const REMIND_STATE = 'remind-state.json';

const p2 = (n) => String(n).padStart(2, '0');

function readRemindState() {
  try {
    const raw = fs.readFileSync(path.join(CONFIG_DIR, REMIND_STATE), 'utf8');
    const obj = JSON.parse(raw);
    return obj && typeof obj === 'object' ? obj : {};
  } catch (err) {
    return {};
  }
}

function writeRemindState(obj) {
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    const keys = Object.keys(obj);
    /* 只留最近的 300 条，文件不会越攒越大 */
    if (keys.length > 300) {
      keys.sort((a, b) => (obj[a] || 0) - (obj[b] || 0));
      keys.slice(0, keys.length - 300).forEach((k) => { delete obj[k]; });
    }
    fs.writeFileSync(path.join(CONFIG_DIR, REMIND_STATE), JSON.stringify(obj), 'utf8');
  } catch (err) {
    console.error('[remind state]', err);
  }
}

/* 把「12-15 + 09:30」算成真实时间；认不出来返回 null */
function parseWhen(dateStr, hmStr) {
  const hm = String(hmStr || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!hm) return null;
  const h = Number(hm[1]);
  const mi = Number(hm[2]);
  if (h > 23 || mi > 59) return null;
  const now = new Date();
  let y = now.getFullYear();
  let mo = now.getMonth() + 1;
  let d = now.getDate();
  const ds = String(dateStr || '').trim();
  if (ds) {
    const m = ds.match(/^(?:(\d{4})-)?(\d{1,2})-(\d{1,2})$/);
    if (!m) return null;
    if (m[1]) y = Number(m[1]);
    mo = Number(m[2]);
    d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  }
  const out = new Date(y, mo - 1, d, h, mi, 0, 0);
  if (out.getMonth() !== mo - 1 || out.getDate() !== d) return null;
  return out;
}

function plainText(s) {
  return String(s || '')
    .replace(/^\s*!{1,2}\s*/, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .trim();
}

function checkReminders() {
  if (!state.settings || state.settings.remind === false) return;
  const now = new Date();
  const stamp = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes(), 0, 0);
  const md = readMd();
  const lines = String(md.content || '').split(/\r?\n/);
  const fired = readRemindState();
  const due = [];
  let dirty = false;

  lines.forEach((line, index) => {
    const t = line.match(/^\s*[-*+]\s+\[\s\]\s+(.*)$/);
    if (!t) return;
    let body = t[1];
    let dateStr = '';
    let hm = '';
    const md2 = body.match(REMIND_RE_DATE);
    if (md2) {
      dateStr = md2[1];
      hm = md2[2];
      body = body.slice(0, md2.index);
    } else {
      const t2 = body.match(REMIND_RE_TIME);
      if (!t2) return;
      hm = t2[1];
      body = body.slice(0, t2.index);
    }
    const when = parseWhen(dateStr, hm);
    if (!when || when.getTime() !== stamp.getTime()) return;
    const text = plainText(body);
    if (!text) return;
    const key = `${stamp.getFullYear()}-${p2(stamp.getMonth() + 1)}-${p2(stamp.getDate())}`
      + `|${p2(when.getHours())}:${p2(when.getMinutes())}|${text}`;
    if (fired[key]) return;
    fired[key] = Date.now();
    dirty = true;
    due.push({
      line: index,
      text,
      when: dateStr ? `${dateStr} ${p2(when.getHours())}:${p2(when.getMinutes())}` : `${p2(when.getHours())}:${p2(when.getMinutes())}`
    });
  });

  if (!due.length) return;
  if (dirty) writeRemindState(fired);
  state.remindFired = fired;

  showReminderWindow(due);
  if (win && !win.isDestroyed()) {
    if (!win.isVisible()) win.showInactive();
    win.webContents.send('remind:hit', { items: due });
  }
}

function startRemindWatch() {
  if (state.remindTimer) clearTimeout(state.remindTimer);
  /* 先对齐到下一个整分钟的第 2 秒，之后每 20 秒看一眼 */
  const delay = 60000 - (Date.now() % 60000) + 2000;
  const loop = () => {
    try {
      checkReminders();
    } catch (err) {
      console.error('[remind check]', err);
    }
    state.remindTimer = setTimeout(loop, 20000);
  };
  state.remindTimer = setTimeout(loop, delay);
}

/* ---------------- 正在播放 ---------------- */

const NOW_IDLE_MS = Number(process.env.TK_NOW_IDLE) || 10 * 60 * 1000;   // 十分钟没有任何媒体会话就让监听进程休眠（TK_NOW_IDLE 可调小，调试用）

/* 用青听音乐自己的会话文件补全曲目信息。
   SMTC 在这个播放器上只上报应用名（Title=「青听音乐」、Artist/Album 全空），
   所以只要当前会话是它，就以文件里的为准；换用别的播放器时原样返回。 */
function enrichNow(data) {
  if (!data || typeof data !== 'object') return data;
  const isQt = /qingmusic/i.test(String(data.aumid || '')) || data.app === '青听音乐';
  const snap = isQt && qingting ? qingting.read() : null;

  if (!snap || !snap.song) {
    if (lyricState.key) {
      lyricState.key = '';
      lyricState.lines = [];
      send('ui:lyric', { key: '', lines: [] });
    }
    data.lyricKey = '';
    return data;
  }

  const song = snap.song;
  data.title = song.name || data.title;
  data.artist = song.artist || '';
  data.album = song.album || '';
  data.level = song.level || '';
  data.source = song.source || '';
  data.rid = song.rid || '';
  if (song.duration) data.dur = song.duration;
  /* 进度：SMTC 的 700ms 一帧更细，拿不到具体位置时才用文件里的 */
  if (!(Number(data.pos) > 0) && Number(snap.progress) > 0) data.pos = Math.round(snap.progress * 10) / 10;
  data.key = `qt:${song.rid}|${song.name}|${song.artist}`;
  if (!data.status || data.status === 'Closed') data.status = 'Playing';

  /* 封面：缓存命中就这一帧带上；没命中后台下载，下完再补一帧 */
  const art = qingting.art(song.cover, (dataUrl, url) => {
    if (!dataUrl || url !== song.cover) return;
    if (!nowPlaying) return;
    const cur = nowPlaying.get();
    if (!cur || cur.key !== data.key) return;
    cur.art = dataUrl;
    send('ui:now', cur);
  });
  if (art) data.art = art;

  /* 歌词：换曲就换 key，缓存里有同步给，没有就等拉回来再推 */
  const track = { rid: song.rid, title: song.name, artist: song.artist };
  const key = lyrics ? lyrics.keyOf(track) : '';
  data.lyricKey = key;
  if (key !== lyricState.key) {
    lyricState.key = key;
    lyricState.lines = (lyrics && lyrics.get(track)) || [];
    send('ui:lyric', { key, lines: lyricState.lines });
  }
  return data;
}

function startNowPlaying() {
  qingting = new QingtingSession();
  lyrics = new Lyrics(path.join(CONFIG_DIR, 'lyrics-cache.json'), (key, lines) => {
    /* 拉回来了，如果还是这首就把歌词补推一帧 */
    if (key !== lyricState.key) return;
    lyricState.lines = lines;
    send('ui:lyric', { key, lines });
  });

  nowPlaying = new NowPlaying({
    scriptPath: path.join(SCRIPT_DIR, 'now-playing.ps1'),
    controlPath: path.join(SCRIPT_DIR, 'now-control.ps1'),
    onUpdate: (data) => {
      // 只要还看得到会话（不管在放还是暂停），就认为“有人在用媒体”
      if (data && Number(data.count) > 0) state.nowSessionAt = Date.now();
      enrichNow(data);
      send('ui:now', data);
    }
  });
  state.nowSessionAt = Date.now();
  nowPlaying.start();

  /* 空闲休眠：这个监听是一个常驻 PowerShell，自己就占 70MB 左右。
     十分钟没见到任何媒体会话、音乐页也没人在看，就让它退出；
     重新打开音乐页 / 点刷新 / 在播放控制里操作时由 now:ensure 叫醒
     （渲染层会先用主进程缓存的那一份画出来，不会白屏）。 */
  setInterval(() => {
    if (!nowPlaying || !nowPlaying.isRunning()) return;
    if (Date.now() < (state.nowWarmUntil || 0)) return;
    if (Date.now() - (state.nowSessionAt || 0) < NOW_IDLE_MS) return;
    nowPlaying.stop();
    state.nowSessionAt = 0;
  }, 60 * 1000);
}

/* ---------------- 外接设备 ----------------
   常驻 PowerShell 读 PnP，慢的那部分（型号 / 端口 / 接入时间 / 电量）只在
   第一次见到设备时读一次，之后靠脚本内部缓存；所以真正要付的只有启动时那一轮。
   设置里可以关掉：关掉就整条链路停掉，一个进程都不留。 */

function startDevices() {
  devices = new DeviceMonitor({
    scriptPath: path.join(SCRIPT_DIR, 'devices.ps1'),
    tick: state.settings.devicesTick,
    onUpdate: (data) => send('ui:devices', data)
  });
  if (state.settings.devicesOn !== false) devices.start();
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
function healOnce() {
  if (!win || win.isDestroyed() || state.animating) return;
  // 拖动中窗口本来就该跟着光标走，这时候对齐回吸附点等于把胶囊拽回去
  if (state.dragging) return;
  const want = metrics(state.mode).bounds;
  const cur = win.getBounds();
  const off =
    Math.abs(cur.width - want.width) > 1 || Math.abs(cur.height - want.height) > 1 ||
    Math.abs(cur.x - want.x) > 1 || Math.abs(cur.y - want.y) > 1;
  if (!off) return;
  win.setBounds(want);
  const m = metrics(state.mode);
  send('ui:mode', {
    mode: state.mode,
    zoom: m.zoom,
    padx: m.padx,
    padt: m.padt,
    padb: m.padb,
    openH: m.openH,
    side: m.side,
    railT: m.railT,
    animate: false,
    swapMs: swapDur(),
    seq: state.seq
  });
}

/* 平时低频扫（2.5s）就够：真正可能改乱的时机（换 DPI、唤醒、动画被打断）
   都会在发生时各补一次精确校正，所以不用高频常驻 */
function startHealWatch() {
  setInterval(healOnce, 2500);
}

/* 兜底二：置顶会「静默失效」。
   打开「始终置顶」后，Windows 的 WS_EX_TOPMOST 有可能被外部悄悄摘掉——
   全屏程序退出、远程桌面重连、explorer 重启、显示器热插拔都会触发；
   而 Electron 的 isAlwaysOnTop() 仍然返回 true，光判断它发现不了问题。
   所以定期重新声明一次：setAlwaysOnTop 补回置顶样式，moveTop 把它抬到
   置顶组顶端。这两个调用都不抢焦点、不改变尺寸位置。 */
function assertTop() {
  if (!win || win.isDestroyed() || state.isQuitting) return;
  if (!state.settings || !state.settings.alwaysOnTop) return;
  if (!win.isVisible()) return;
  try {
    // setAlwaysOnTop 只管把 WS_EX_TOPMOST 样式补回来，代价很低
    win.setAlwaysOnTop(true, 'floating');
    // moveTop 会真的插一次 z 序，没必要每次都给：面板展开时（看得见内容）
    // 每次都抬，收成小条时每 4 次（约 32 秒）抬一次就够，
    // 真掉下去的场景（全屏程序退出、RDP 重连、唤醒…）本来就有单独的即时补正
    state.topTick = (state.topTick || 0) + 1;
    if (state.mode === 'open' || state.topTick % 4 === 0) win.moveTop();
  } catch (err) {
    console.error('[topmost]', err);
  }
}

function startTopWatch() {
  // 8s 一次：外部摘掉置顶后最多 8s 内补回，z 序操作比原来少 8 倍
  setInterval(assertTop, 8000);
}

/* ---------------- 自动更新 ----------------
   不引第三方更新库：直接读 GitHub Releases 的 latest，比对版本号，
   用户点「下载」把安装包拉到临时目录，点「安装并重启」再起安装程序。
   这样绿色版、安装版都能用同一套逻辑（绿色版只提示去 Releases 下载）。 */
const REPO_SLUG = 'IBUSHIVIP/To-do-King';
const GH_HOME = `https://github.com/${REPO_SLUG}`;
const API_HOME = `https://api.github.com/repos/${REPO_SLUG}`;
const UPDATE_INTERVAL = 6 * 60 * 60 * 1000;   // 自动检查间隔 6 小时

const upd = {
  state: 'idle',      // idle | checking | none | available | downloading | ready | error | unsupported
  supported: true,
  portable: !!PORTABLE_DIR,
  version: '',
  assetUrl: '',
  assetName: '',
  pageUrl: '',
  percent: 0,
  error: '',
  file: '',
  at: 0
};
let updPushAt = 0;

/* 绿色版也能查能下，只是不能自己覆盖自己：下完提示手动换 exe。
   开发态（没打包）没有安装包可谈，直接标成不支持。 */
const IS_PORTABLE = !!PORTABLE_DIR;

function canUpdate() {
  /* TK_UPD_TEST=1 让开发态也能真的走一遍检查流程，方便验证更新逻辑（不影响正常使用） */
  return app.isPackaged || process.env.TK_UPD_TEST === '1';
}

function pushUpdate(force) {
  const now = Date.now();
  if (!force && now - updPushAt < 200) return;
  updPushAt = now;
  send('ui:update', Object.assign({}, upd, { supported: canUpdate() }));
}

/* 一次底层请求，返回状态码 / 头 / 正文，不自动抛错，交给调用方判断。
   follow=false 时停在第一个 3xx，用来读 Location（不需要跟到下载站）。 */
function fetchRaw(url, opt) {
  const o = opt || {};
  const method = o.method || 'GET';
  const follow = o.follow !== false;
  const hop = o.hop || 0;
  const headers = Object.assign({ 'User-Agent': 'To-do-King-Updater' }, o.headers || {});
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method, headers, timeout: o.timeout || 15000 }, (res) => {
      const loc = res.headers.location;
      if (follow && res.statusCode >= 300 && res.statusCode < 400 && loc && hop < 5) {
        res.resume();
        let next = loc;
        try { next = new URL(loc, url).href; } catch (err) { /* 保持原样 */ }
        fetchRaw(next, Object.assign({}, o, { hop: hop + 1 })).then(resolve, reject);
        return;
      }
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { buf += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, location: loc, body: buf }));
    });
    req.on('timeout', () => req.destroy(new Error('请求超时')));
    req.on('error', reject);
    req.end();
  });
}

/* GitHub 的 403 九成是未认证接口限流（60 次/小时/IP，走运营商 NAT 或共用代理时被人一起用光），
   把复位时间和接口原话翻出来，别再只丢一句 HTTP 403 给用户。 */
function rateHint(headers) {
  const h = headers || {};
  const remain = h['x-ratelimit-remaining'];
  const reset = Number(h['x-ratelimit-reset']);
  if (String(remain) === '0' && reset > 0) {
    const min = Math.max(1, Math.ceil((reset * 1000 - Date.now()) / 60000));
    return `GitHub 接口限流（60 次/小时），约 ${min} 分钟后自动恢复`;
  }
  return '';
}

function ghMessage(body) {
  try {
    const j = JSON.parse(body);
    return String(j.message || '').slice(0, 120);
  } catch (err) {
    return '';
  }
}

/* 方案 A：读 Release 里的 latest.yml（electron-builder 生成的清单，不含接口限流，
   还带 version 和文件名）。发布时把这个文件一起传上去就能用，没传就返回 404，往下走方案 B。 */
async function readLatestYml() {
  const r = await fetchRaw(`${GH_HOME}/releases/latest/download/latest.yml`);
  if (r.status !== 200) throw new Error(`latest.yml 不可用（HTTP ${r.status}）`);
  const ver = (r.body.match(/^version:\s*['"]?([0-9][0-9.]*)/m) || [])[1];
  const path = (r.body.match(/^path:\s*['"]?([^'"\r\n]+)/m) || [])[1]
    || (r.body.match(/^\s*-\s*url:\s*['"]?([^'"\r\n]+)/m) || [])[1];
  if (!ver || !path) throw new Error('latest.yml 内容不认识');
  const name = path.trim();
  const hit = await findAssetFile(`${GH_HOME}/releases/latest/download`, name);
  return {
    version: ver,
    assetName: hit ? hit.name : name,
    assetUrl: hit ? hit.url : '',
    pageUrl: `${GH_HOME}/releases`
  };
}

/* GitHub 上传附件会把名字里的空格换成点（To-do King Setup 1.7.1.exe → To-do.King-Setup-1.7.1.exe），
   两种写法都试一遍，用 HEAD 探活，命中就是能下的地址。 */
async function findAssetFile(baseUrl, name) {
  const cands = [name, name.replace(/\s+/g, '.')].filter((v, i, a) => v && a.indexOf(v) === i);
  for (const c of cands) {
    const url = `${baseUrl}/${encodeURIComponent(c)}`;
    try {
      const r = await fetchRaw(url, { method: 'HEAD', follow: false, timeout: 12000 });
      if (r.status === 302 || r.status === 200) return { name: c, url };
    } catch (err) { /* 换下一个候选名 */ }
  }
  return null;
}

/* 方案 B：不碰 api.github.com，只发一个请求给 releases/latest，
   从 302 的 Location 里抠出 v1.7.1 这样的标签，再按命名规则拼附件地址。
   github.com 网页本身没有 60 次/小时的限制，这是现在的首选路径。 */
async function readLatestByRedirect() {
  const r = await fetchRaw(`${GH_HOME}/releases/latest`, { follow: false });
  const loc = String(r.location || '');
  const tag = (loc.match(/\/tag\/([^\s/?#]+)/) || [])[1];
  if (!tag) throw new Error('没能从发布页拿到最新版本号');
  const version = tag.replace(/^v/i, '');
  const prod = String(app.getName() || 'To-do King');
  const base = `${GH_HOME}/releases/download/${encodeURIComponent(tag)}`;
  const names = [
    `${prod} Setup ${version}.exe`,
    `${prod}-Setup-${version}.exe`,
    `To-do King Setup ${version}.exe`,
    `To-do.King-Setup-${version}.exe`,
    `${prod}-${version}-portable.exe`,
    `To-do.King-${version}-portable.exe`
  ];
  let hit = null;
  for (const n of names) {
    hit = await findAssetFile(base, n);
    if (hit) break;
  }
  return {
    version,
    assetName: hit ? hit.name : '',
    assetUrl: hit ? hit.url : '',
    pageUrl: `${GH_HOME}/releases/tag/${encodeURIComponent(tag)}`
  };
}

/* 方案 C：兜底的 GitHub API，把限流和错误原话带出来。 */
async function readLatestByApi() {
  const r = await fetchRaw(`${API_HOME}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' }
  });
  if (r.status !== 200) {
    const hint = rateHint(r.headers);
    const msg = ghMessage(r.body);
    throw new Error(hint || msg || `HTTP ${r.status}`);
  }
  const rel = JSON.parse(r.body);
  const tag = String(rel.tag_name || '');
  const assets = Array.isArray(rel.assets) ? rel.assets : [];
  const exe = assets.find((a) => /setup[-.\s]?\d+\.\d+\.\d+\.exe$/i.test(String(a.name || '')))
    || assets.find((a) => /\.exe$/i.test(String(a.name || '')));
  return {
    version: tag.replace(/^v/i, ''),
    assetName: exe ? String(exe.name || '') : '',
    assetUrl: exe ? String(exe.browser_download_url || '') : '',
    pageUrl: rel.html_url || ''
  };
}

function verNum(v) {
  return String(v || '').replace(/^v/i, '').split(/[.-]/).slice(0, 3)
    .map((x) => parseInt(x, 10) || 0);
}

function isNewer(a, b) {
  const x = verNum(a);
  const y = verNum(b);
  for (let i = 0; i < 3; i += 1) {
    if (x[i] > y[i]) return true;
    if (x[i] < y[i]) return false;
  }
  return false;
}

async function checkUpdate() {
  if (!canUpdate()) {
    upd.supported = false;
    upd.state = 'unsupported';
    pushUpdate(true);
    return Object.assign({}, upd);
  }
  upd.supported = true;
  upd.state = 'checking';
  upd.error = '';
  pushUpdate(true);

  /* 三条路依次试，谁先答复用谁：发布清单 → 发布页跳转 → GitHub 接口。
     以前只有接口一条路，撞上限流就整个检查失败，看着像「不能更新」。 */
  const tiers = [
    ['yml', readLatestYml],
    ['redirect', readLatestByRedirect],
    ['api', readLatestByApi]
  ];
  let got = null;
  const errs = [];
  for (const [name, fn] of tiers) {
    try {
      got = await fn();
      if (got && got.version) break;
      got = null;
    } catch (err) {
      errs.push({ name, msg: String((err && err.message) || err) });
    }
  }

  if (!got) {
    upd.state = 'error';
    // 优先报接口那条的原因（最具体：限流会带恢复时间），否则报第一条
    const apiErr = errs.find((e) => e.name === 'api');
    upd.error = (apiErr && apiErr.msg) || (errs[0] && errs[0].msg) || '网络不可用';
    upd.at = Date.now();
    pushUpdate(true);
    return Object.assign({}, upd, { supported: canUpdate() });
  }

  upd.version = got.version;
  upd.pageUrl = got.pageUrl || `${GH_HOME}/releases`;
  if (isNewer(got.version, app.getVersion())) {
    /* 有新版本但没解析到 exe（比如这次只传了绿色版、或者命名变了）：
       仍然告诉用户有新版，前端会把它引导到发布页手动下 */
    upd.state = 'available';
    upd.assetUrl = got.assetUrl || '';
    upd.assetName = got.assetName || '';
    upd.percent = 0;
  } else {
    upd.state = 'none';
    upd.assetUrl = '';
    upd.assetName = '';
  }
  upd.at = Date.now();
  pushUpdate(true);
  return Object.assign({}, upd, { supported: canUpdate() });
}

function downloadTo(url, target, hop) {
  const depth = hop || 0;
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: { 'User-Agent': 'To-do-King-Updater' },
      timeout: 60000
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && depth < 4) {
        res.resume();
        downloadTo(res.headers.location, target, depth + 1).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const total = Number(res.headers['content-length']) || 0;
      let got = 0;
      const file = fs.createWriteStream(target);
      res.on('data', (chunk) => {
        got += chunk.length;
        if (total) {
          upd.percent = Math.min(99, Math.round((got / total) * 100));
          pushUpdate(false);
        }
      });
      res.pipe(file);
      file.on('finish', () => file.close(() => resolve(target)));
      file.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('下载超时')));
    req.on('error', reject);
  });
}

async function downloadUpdate() {
  if (upd.state !== 'available' || !upd.assetUrl) return Object.assign({}, upd);
  /* 更新包放在 %TEMP%\To-do King\update：不能放进安装目录——安装器会先把整个
     安装目录挪走再删，跑在自己目录里的安装包会被判成「文件被占用」导致升级中断；
     放在这里也不散落在 %TEMP% 根目录，装完由 cleanupOldInstallers 收拾。 */
  const dir = path.join(TEMP_ROOT, 'update');
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {
    /* 建不出来就退回 %TEMP% 根目录 */
  }
  const target = path.join(fs.existsSync(dir) ? dir : app.getPath('temp'),
    upd.assetName || `To-do-King-${upd.version}.exe`);
  upd.state = 'downloading';
  upd.percent = 0;
  upd.error = '';
  pushUpdate(true);
  try {
    if (fs.existsSync(target)) fs.unlinkSync(target);
    await downloadTo(upd.assetUrl, target);
    upd.state = 'ready';
    upd.file = target;
    upd.percent = 100;
  } catch (err) {
    upd.state = 'error';
    upd.error = String((err && err.message) || err);
  }
  pushUpdate(true);
  return Object.assign({}, upd, { supported: canUpdate() });
}

/* 装更新包：装好的版本走静默覆盖安装，不再弹安装向导。
   /S          —— NSIS 静默模式，所有页面跳过，直接装
   --force-run —— 装完自动把新版本拉起来（electron-builder 的静默安装默认不启动）
   /D=<目录>   —— 装回当前 exe 所在目录，覆盖旧文件；NSIS 规定 /D 必须放最后且不能带引号，
                  所以这里用 windowsVerbatimArguments 自己拼命令行，Node 就不会再套一层引号
                  （/D 一旦被引号包住，安装器会把引号当成路径的一部分，装到错误的目录去）。 */
function installUpdate() {
  if (!upd.file || !fs.existsSync(upd.file)) return { ok: false, error: '安装包还没下载好' };
  // 绿色版是临时目录里跑起来的副本，只能把下载好的 exe 交给用户自己替换
  if (IS_PORTABLE) {
    shell.showItemInFolder(upd.file);
    return { ok: true, manual: true };
  }

  let silent = false;
  let dir = '';
  if (app.isPackaged) {
    dir = EXE_DIR;
    try {
      fs.accessSync(dir, fs.constants.W_OK);
      silent = true;
    } catch {
      // 装在 Program Files 这类没写权限的位置，静默装一定失败，退回向导模式
      silent = false;
    }
  }
  // 安装包路径本身带空格时 verbatim 拼不出能跑的启动命令，直接退回向导
  if (silent && upd.file.includes(' ')) silent = false;

  /* 数据现在就在安装目录里，安装器会把整个目录删掉重建：
     先抄一份到 %TEMP%\To-do King\keep，新版本第一次启动自己搬回来。
     抄失败就不装了，宁可让用户手动点向导（向导里也有同样的保底）。 */
  if (silent && BASE_IS_EXE_DIR && !snapshotBeforeUpdate()) {
    return { ok: false, error: '备份待办数据失败，已取消安装' };
  }

  let quitTimer = null;
  try {
    let child;
    if (silent) {
      // file 不能带引号：verbatim 模式下 Node 原样写进命令行，加引号子进程反而找不到
      child = spawn(upd.file, ['/S', '--force-run', `/D=${dir}`], {
        detached: true,
        stdio: 'ignore',
        windowsVerbatimArguments: true
      });
    } else {
      // 开发态或目录不可写：交给安装向导，用户自己点
      child = spawn(upd.file, [], { detached: true, stdio: 'ignore' });
    }
    child.on('error', () => {
      // 静默这条路没起来（路径怪、被杀软拦等），退到向导模式，别让用户以为装完了
      if (quitTimer) clearTimeout(quitTimer);
      try {
        const alt = spawn(upd.file, [], { detached: true, stdio: 'ignore' });
        alt.unref();
      } catch { /* 连向导都拉不起来就只能让用户自己去临时目录点 */ }
    });
    child.unref();
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
  // 安装程序会替换程序目录，先把本进程退掉，避免「文件被占用」
  quitTimer = setTimeout(() => {
    state.isQuitting = true;
    app.quit();
  }, silent ? 700 : 900);
  return { ok: true, silent };
}

function startUpdateWatch() {
  if (!canUpdate() || state.settings.autoUpdate === false) return;
  // 启动就看一眼：等窗口和图都画完（3 秒），有新版会直接冒出来，不用等人翻设置页
  setTimeout(() => {
    if (state.settings && state.settings.autoUpdate !== false) checkUpdate();
  }, 3000);
  setInterval(() => {
    if (state.settings && state.settings.autoUpdate !== false) checkUpdate();
  }, UPDATE_INTERVAL);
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
  if (win.isVisible()) {
    win.hide();
  } else {
    win.showInactive();
    // 从隐藏状态回来时补一次置顶，个别情况下显示会把置顶样式抹掉
    setTimeout(assertTop, 120);
  }
  refreshTray();
}

/* 换吸附位置：设置里和托盘里都走这一个入口，保证窗口先量好再通知渲染层 */
function setDockSide(side) {
  const next = DOCK_SIDES.includes(side) ? side : 'top';
  if (state.settings.dockSide === next) return;
  state.settings.dockSide = next;
  // 手动选边时回中间，沿边位置只在拖动过后才有意义
  state.settings.dockPos = 0.5;
  persist();
  state.hoverInAt = 0;
  state.outSince = 0;
  applyMode(state.settings.dock ? (state.mode === 'open' ? 'open' : 'dock') : 'open');
  send('ui:settings', state.settings);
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
      label: open ? '收起为吸附小条' : '展开面板',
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
      label: '吸附在屏幕边缘（悬停展开）',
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
      label: '吸附位置',
      submenu: [
        { label: '屏幕顶部', type: 'radio', checked: state.settings.dockSide === 'top', click: () => setDockSide('top') },
        { label: '屏幕底部', type: 'radio', checked: state.settings.dockSide === 'bottom', click: () => setDockSide('bottom') },
        { label: '屏幕左侧', type: 'radio', checked: state.settings.dockSide === 'left', click: () => setDockSide('left') },
        { label: '屏幕右侧', type: 'radio', checked: state.settings.dockSide === 'right', click: () => setDockSide('right') }
      ]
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
    // 背景图只存文件名，这里还原成绝对路径；文件被删了就当没设
    const settings = Object.assign({}, state.settings);
    if (settings.bgImage) {
      const candidate = path.join(DATA_DIR, path.basename(settings.bgImage));
      if (fs.existsSync(candidate)) settings.bgImage = candidate;
      else if (!fs.existsSync(settings.bgImage)) settings.bgImage = '';
    }
    return {
      settings,
      theme: buildThemePayload(),
      mode: state.mode,
      geometry: { zoom: m.zoom, padx: m.padx, padt: m.padt, padb: m.padb, openH: m.openH, side: m.side, railT: m.railT },
      md,
      paths: { md: md.path, theme: THEME_PATH, base: BASE_DIR, userdata: app.getPath('userData') },
      now: nowPlaying ? nowPlaying.get() : null,
      clip: clipHistory ? clipHistory.snapshot() : null,
      devices: devices ? devices.get() : null,
      devicesOn: state.settings.devicesOn !== false,
      autoStart: getAutoStart(),
      version: app.getVersion(),
      update: Object.assign({}, upd, { supported: canUpdate() }),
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

  /* ---------------- 数据目录 / 缓存 ---------------- */
  ipcMain.handle('app:paths', () => dataStats());
  ipcMain.handle('app:reveal-data', async () => {
    try {
      await shell.openPath(BASE_DIR);
      return true;
    } catch {
      return false;
    }
  });
  ipcMain.handle('app:clear-cache', () => clearCaches());

  /* ---------------- 自动更新 ---------------- */
  ipcMain.handle('update:status', () => Object.assign({}, upd, { supported: canUpdate() }));
  ipcMain.handle('update:check', () => checkUpdate());
  ipcMain.handle('update:download', () => downloadUpdate());
  ipcMain.handle('update:install', () => installUpdate());
  ipcMain.handle('update:releases', () => {
    shell.openExternal(`https://github.com/${REPO_SLUG}/releases`);
    return true;
  });

  ipcMain.handle('app:autostart-set', (_e, on) => {
    const res = setAutoStart(!!on);
    refreshTray();
    return res;
  });

  ipcMain.handle('settings:update', (_e, patch) => {
    const prevScale = state.settings.scale;
    const prevDock = state.settings.dock;
    const prevSide = state.settings.dockSide;
    const prevPos = state.settings.dockPos;
    state.settings = Object.assign({}, state.settings, patch || {});
    // 吸附位置只认这四边，别的写法当顶部处理，别让窗口跑到屏幕外
    if (!DOCK_SIDES.includes(state.settings.dockSide)) state.settings.dockSide = 'top';
    // 沿边位置 0–1；设置里换了边就回中间，别把上一条边的位置带过去
    state.settings.dockPos = num(state.settings.dockPos, 0.5, 0, 1);
    if (state.settings.dockSide !== prevSide && !('dockPos' in (patch || {}))) state.settings.dockPos = 0.5;
    if ('alwaysOnTop' in (patch || {}) && win) {
      win.setAlwaysOnTop(!!state.settings.alwaysOnTop, 'floating');
    }
    // 刚打开自动更新开关：立刻查一次，别等下一轮 6 小时
    if (patch && patch.autoUpdate === true) setTimeout(() => checkUpdate(), 400);
    // 剪贴板相关设置要同步给记录器，否则界面上关掉了后台还在记
    if (clipHistory && ('clipEnabled' in (patch || {}) || 'clipMax' in (patch || {}) || 'clipImages' in (patch || {}))) {
      if ('clipEnabled' in (patch || {})) clipHistory.setEnabled(!!state.settings.clipEnabled);
      if ('clipImages' in (patch || {})) clipHistory.setImages(!!state.settings.clipImages);
      if ('clipMax' in (patch || {})) clipHistory.setMax(state.settings.clipMax);
    }
    // 设备面板：开关决定要不要养那个常驻 PowerShell，间隔改了要重启监听才生效
    if (devices && ('devicesOn' in (patch || {}) || 'devicesTick' in (patch || {}))) {
      if ('devicesTick' in (patch || {})) devices.setTick(state.settings.devicesTick);
      if ('devicesOn' in (patch || {})) devices.setEnabled(state.settings.devicesOn !== false);
      send('ui:devices', devices.get());
      send('ui:settings', state.settings);
    }
    persist();
    if (state.settings.scale !== prevScale || state.settings.dock !== prevDock || state.settings.dockSide !== prevSide || state.settings.dockPos !== prevPos) {
      // 换位置后原来那点「鼠标还在窗口里」的判断全部作废，重新来
      state.hoverInAt = 0;
      state.outSince = 0;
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

  /* 拖胶囊：渲染层按下就开搬，松手吸附 */
  ipcMain.on('win:drag-begin', () => dragBegin());
  ipcMain.handle('win:drag-end', () => dragFinish());

  ipcMain.handle('win:mode', (_e, mode) => {
    if (mode !== 'dock' && mode !== 'open') return state.mode;
    if (mode === 'open') {
      cancelCollapse();
      // 到点提醒可能在窗口被隐藏时触发，这里顺手把它叫回来
      if (win && !win.isDestroyed() && !win.isVisible()) win.showInactive();
    }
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

  /* ---------------- 到点提醒：独立小窗 + 系统通知 ----------------
     卡片那边（渲染层）算出哪几条到点了，把内容递过来；这里负责
     弹一个置顶的小卡片提醒，同时发一条系统通知做兜底
     （用户在白板/全屏视频里时，置顶窗可能被系统策略压住）。 */
  ipcMain.handle('remind:show', (_e, items) => showReminderWindow(items));

  ipcMain.on('remind:act', (_e, kind) => {
    const list = state.remindItems || [];
    state.remindItems = [];
    closeReminderWindow();
    const action = String(kind || 'dismiss');
    if (action === 'dismiss') return;
    if (win && !win.isDestroyed()) win.webContents.send('remind:action', { action, items: list });
  });

  /* ---------------- 外接设备 ----------------
     渲染层一进来先拿缓存的那一份（可能是空的，第一轮扫描要 5 秒左右），
     之后靠 ui:devices 推送；手动刷新 = 重启监听进程，属性缓存一起清空。 */
  ipcMain.handle('devices:get', () => (devices ? devices.get() : null));
  ipcMain.handle('devices:refresh', async () => {
    if (!devices) startDevices();
    else {
      if (state.settings.devicesOn === false) devices.setEnabled(true);
      else await devices.reconnect();
    }
    return { ok: true };
  });

  /* 设备页右下角那颗按钮：系统设备管理器，留在那儿方便看端口 / 驱动这类细节
     以前是 spawn('mmc.exe')：一来靠 PATH 解析，二来 mmc.exe 带 autoElevate，
     非提权进程直接 CreateProcess 会拿到 ACCESS_DENIED，在 libuv 里就成了
     EACCES，而且这个错误发生在子进程的 'error' 事件里，try/catch 抓不到，
     最后变成主进程未捕获异常整窗弹 Error。现在改成：
     ① 先用 shell.openPath 走 ShellExecute（只有它会拉起 UAC 提权）；
     ② 再不行才用 SystemRoot 下的绝对路径 spawn，并挂 error 兜底。 */
  ipcMain.handle('devices:manager', async () => {
    const root = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
    const msc = path.join(root, 'System32', 'devmgmt.msc');
    try {
      const err = await shell.openPath(msc);
      if (!err) return true;
    } catch {
      /* 落到下面的 spawn */
    }
    try {
      const err = await shell.openPath(msc);
      if (!err) return true;
    } catch {
      /* 落到下面的兜底 */
    }
    // 兜底也走 ShellExecute（cmd 的 start 内部就是 ShellExecuteEx），不会撞上
    // CreateProcess 的提权限制；无论如何都挂 error 监听，避免再变成未捕获异常
    try {
      const child = spawn(process.env.ComSpec || 'cmd.exe',
        ['/c', 'start', '', '/d', msc],
        { detached: true, stdio: 'ignore', windowsHide: true });
      child.on('error', () => {});
      child.unref();
      return true;
    } catch {
      return false;
    }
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

  /* ---------------- 自定义背景图 ---------------- */

  ipcMain.handle('bg:choose', async () => {
    const res = await dialog.showOpenDialog(win, {
      title: '选择背景（图片 / GIF / 视频）',
      defaultPath: DATA_DIR,
      properties: ['openFile'],
      filters: [
        { name: '图片或视频', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'mp4', 'webm', 'm4v'] },
        { name: '图片（含 GIF）', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'] },
        { name: '视频', extensions: ['mp4', 'webm', 'm4v'] }
      ]
    });
    if (res.canceled || !res.filePaths.length) return null;
    const src = res.filePaths[0];
    try {
      const ext = (path.extname(src) || '.png').toLowerCase();
      const dest = path.join(DATA_DIR, `background${ext}`);
      // 换背景时把上一份删掉，data 里只留一份
      for (const f of fs.readdirSync(DATA_DIR)) {
        if (BG_FILE_RE.test(f) && path.join(DATA_DIR, f) !== dest) {
          try { fs.unlinkSync(path.join(DATA_DIR, f)); } catch (e) {}
        }
      }
      // 源文件本身就是上次那份时（用户又选了同一张），拷到自己是会报错的
      if (path.resolve(src) !== path.resolve(dest)) fs.copyFileSync(src, dest);
      state.settings.bgImage = `background${ext}`;
      persist();
      return { path: dest, video: BG_VIDEO_RE.test(ext) };
    } catch (err) {
      return { error: String((err && err.message) || err) };
    }
  });

  ipcMain.handle('bg:clear', () => {
    state.settings.bgImage = '';
    persist();
    try {
      for (const f of fs.readdirSync(DATA_DIR)) {
        if (BG_FILE_RE.test(f)) fs.unlinkSync(path.join(DATA_DIR, f));
      }
    } catch (err) {}
    return { ok: true };
  });

  ipcMain.on('app:quit', () => {
    state.isQuitting = true;
    app.quit();
  });

  ipcMain.handle('now:get', () => (nowPlaying ? nowPlaying.get() : null));
  ipcMain.handle('lyric:get', () => ({ key: lyricState.key, lines: lyricState.lines }));

  /* 音乐页一打开就叫一声：万一监听进程空闲休眠了，这里立刻叫醒，
     两分钟内不因“没会话”再睡回去（够用户翻页、听完一首） */
  ipcMain.handle('now:ensure', () => {
    if (!nowPlaying) return null;
    state.nowWarmUntil = Date.now() + 120 * 1000;
    state.nowSessionAt = Date.now();
    nowPlaying.ensure();
    return nowPlaying.get();
  });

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
    state.nowWarmUntil = Date.now() + 120 * 1000;
    state.nowSessionAt = Date.now();
    nowPlaying.ensure();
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
      setTimeout(assertTop, 120);
    }
  });

  app.whenReady().then(() => {
    state.settings = readSettings();
    markRunVersion();
    loadTheme();
    registerIpc();
    createWindow();
    createTray();
    startNowPlaying();
    startClipboard();
    startDevices();
    startHealWatch();
    startTopWatch();
    startHoverWatch();
    startUpdateWatch();
    startRemindWatch();

    // 睡眠唤醒 / 远程桌面重连之后，置顶和窗口尺寸都容易丢，各补一次
    powerMonitor.on('resume', () => {
      setTimeout(assertTop, 800);
      applyMode(state.mode);
    });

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
    if (devices) devices.stop();
  });
}
