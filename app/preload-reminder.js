'use strict';

/* 提醒小窗专用：只给它三个能力，别把主窗口那一整套 API 递过去 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('remindApi', {
  action: (kind) => ipcRenderer.send('remind:act', String(kind || 'dismiss')),
  onShow: (cb) => ipcRenderer.on('remind:data', (_e, data) => cb(data))
});