'use strict';

/* ============================================================
   To-do King · 把 assets/icon.svg 渲成 1024 的母版 png
   ------------------------------------------------------------
   为什么要绕一层 Electron：SVG 里的渐变、圆角、evenodd 填充要按浏览器
   的规则精确还原，交给 Chromium 画比用 python 手动算路径靠谱得多。
   跑法（会顺带调 python 出 ico / 托盘图）：

       npm run icon

   单独跑这一步：

       npx electron tools/render-svg-icon.js
   ============================================================ */

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'assets', 'icon-master.png');
const PAGE = path.join(__dirname, 'icon-render.html');
const SIZE = 1024;

// 固定 1 倍缩放，免得 125% 系统缩放把截图画成 1280
app.commandLine.appendSwitch('force-device-scale-factor', '1');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: SIZE,
    height: SIZE,
    useContentSize: true,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    webPreferences: {
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  try {
    await win.loadFile(PAGE);
    // 图还有解码时间，给一帧缓冲再截
    await new Promise((r) => setTimeout(r, 400));
    const img = await win.capturePage();
    const size = img.getSize();
    if (!size.width || !size.height) throw new Error('截图是空的，检查 icon-render.html');
    fs.writeFileSync(OUT, img.toPNG());
    console.log(`icon-master.png 已生成：${size.width}×${size.height} → ${OUT}`);
  } catch (err) {
    console.error('[render icon failed]', err);
    process.exitCode = 1;
  } finally {
    win.destroy();
    app.quit();
  }
});