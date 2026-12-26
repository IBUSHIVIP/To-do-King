'use strict';

/* ============================================================
   To-do King · 数据目录搬迁 / 清理 / 升级保底
   ------------------------------------------------------------
   1.13.0 起数据根是「exe 旁边的文件夹」，牵扯三件必须按顺序做的事：
   ① 升级安装前把 data/ config/ 抄到 %TEMP%\To-do King\keep 暂存
      （NSIS 升级会把整个安装目录挪走再删掉）；
   ② 新版本第一次启动把暂存搬回原位；
   ③ 老版本留在 %APPDATA%\To-do King 的数据搬过来之后，把旧目录清掉。

   这些函数不依赖 electron：目录都从参数传进来，纯文件操作，
   方便直接在 Node 里对着临时目录跑测试。
   ============================================================ */

const fs = require('node:fs');
const path = require('node:path');

/* 只清真正的临时缓存；Local Storage / Network 这些留着，免得哪天用上了丢状态 */
const CACHE_NAMES = [
  'Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'DawnGraphiteCache',
  'DawnWebGPUCache', 'GrShaderCache', 'ShaderCache', 'GraphiteDawnCache',
  'blob_storage', 'Shared Dictionary', 'VideoDecodeStats', 'Dictionaries'
];

function copyDirIfExists(from, to) {
  if (!fs.existsSync(from)) return false;
  fs.mkdirSync(to, { recursive: true });
  fs.cpSync(from, to, { recursive: true, force: true });
  return true;
}

function dirSize(dir) {
  let total = 0;
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop();
    let entries = [];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of entries) {
      const p = path.join(cur, ent.name);
      if (ent.isDirectory()) stack.push(p);
      else {
        try {
          total += fs.statSync(p).size;
        } catch {
          /* 文件刚被删 */
        }
      }
    }
  }
  return total;
}

/* 升级/覆盖安装前调用：把用户数据抄到暂存目录 */
function snapshotData({ dataDir, configDir, keepDir, version }) {
  try {
    fs.rmSync(keepDir, { recursive: true, force: true });
    const okData = copyDirIfExists(dataDir, path.join(keepDir, 'data'));
    copyDirIfExists(configDir, path.join(keepDir, 'config'));
    if (!okData) return { ok: false, reason: 'no-data' };
    fs.writeFileSync(path.join(keepDir, 'from.txt'), `${version || ''}\n`, 'utf8');
    return { ok: true, keepDir };
  } catch (err) {
    return { ok: false, reason: String((err && err.message) || err) };
  }
}

/* 启动早期（读设置之前）调用：暂存里有数据、当前目录是空的，就搬回来。
   搬失败绝不删暂存，宁可在 %TEMP% 里多留一份，也别把唯一一份数据弄丢。 */
function restoreKeptData({ dataDir, configDir, keepDir }) {
  if (!fs.existsSync(keepDir)) return { restored: false, touched: false };
  const keptData = path.join(keepDir, 'data');
  const keptMd = path.join(keptData, 'todos.md');
  const newMd = path.join(dataDir, 'todos.md');
  if (!fs.existsSync(keptData) || fs.existsSync(newMd)) {
    // 没有暂存数据，或新位置已经有数据（暂存是上次残留）：直接清掉暂存
    try {
      fs.rmSync(keepDir, { recursive: true, force: true });
    } catch {
      /* 下次启动再清 */
    }
    return { restored: false, touched: true };
  }
  try {
    copyDirIfExists(keptData, dataDir);
    copyDirIfExists(path.join(keepDir, 'config'), configDir);
  } catch (err) {
    return { restored: false, error: String((err && err.message) || err) };
  }
  if (!fs.existsSync(newMd)) {
    return { restored: false, error: '还原后没找到 todos.md，暂存保留' };
  }
  try {
    fs.rmSync(keepDir, { recursive: true, force: true });
  } catch {
    /* 下次启动再清 */
  }
  return { restored: true, touched: true };
}

/* 老版本（1.6.0–1.12.x）把数据放在 %APPDATA%\To-do King：
   先把 data/、config/ 复制到新位置，确认新位置有 todos.md 之后再把旧目录整个删掉
   （里面还有 Chromium 的 Cache / GPUCache / Code Cache，一起清才算干净）。 */
function migrateLegacyBase({ legacyBase, baseDir, dataDir, configDir }) {
  if (!legacyBase) return { migrated: false, cleaned: false };
  if (path.resolve(legacyBase) === path.resolve(baseDir)) return { migrated: false, cleaned: false };
  if (!fs.existsSync(legacyBase)) return { migrated: false, cleaned: false };
  const oldMd = path.join(legacyBase, 'data', 'todos.md');
  const newMd = path.join(dataDir, 'todos.md');
  let migrated = false;
  try {
    if (fs.existsSync(oldMd) && !fs.existsSync(newMd)) {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.mkdirSync(configDir, { recursive: true });
      copyDirIfExists(path.join(legacyBase, 'data'), dataDir);
      copyDirIfExists(path.join(legacyBase, 'config'), configDir);
      migrated = true;
    }
  } catch (err) {
    // 搬迁失败就什么都不删，旧目录留着，下次启动再试
    return { migrated: false, cleaned: false, error: String((err && err.message) || err) };
  }
  // 新位置没有 todos.md 就不清旧目录，免得把唯一一份数据清了；
  // 但旧目录里本来就没有待办也没有设置（只剩内核缓存）时可以直接清。
  const oldHasSettings = fs.existsSync(path.join(legacyBase, 'config', 'settings.json'));
  if (!fs.existsSync(newMd) && (fs.existsSync(oldMd) || oldHasSettings)) {
    return { migrated, cleaned: false };
  }
  try {
    fs.rmSync(legacyBase, { recursive: true, force: true });
    return { migrated, cleaned: true };
  } catch (err) {
    return { migrated, cleaned: false, error: String((err && err.message) || err) };
  }
}

function cacheBytes(userdataDir, names) {
  return (names || CACHE_NAMES).reduce((sum, name) => sum + dirSize(path.join(userdataDir, name)), 0);
}

function clearCaches(userdataDir, names) {
  let freed = 0;
  for (const name of names || CACHE_NAMES) {
    const target = path.join(userdataDir, name);
    if (!fs.existsSync(target)) continue;
    const before = dirSize(target);
    try {
      fs.rmSync(target, { recursive: true, force: true });
      freed += before;
    } catch {
      /* 有文件被占着，跳过 */
    }
  }
  return { freed };
}

module.exports = {
  CACHE_NAMES,
  copyDirIfExists,
  dirSize,
  snapshotData,
  restoreKeptData,
  migrateLegacyBase,
  cacheBytes,
  clearCaches
};
