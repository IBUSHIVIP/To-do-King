'use strict';

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('todoApi', {
  init: () => ipcRenderer.invoke('app:init'),

  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),

  /* 拖放：Electron 32+ 拿真实路径只能走 webUtils */
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || '';
    } catch (err) {
      return '';
    }
  },
  readTextFile: (p) => ipcRenderer.invoke('fs:read-text', p),

  /* 开机自启动 */
  getAutoStart: () => ipcRenderer.invoke('app:autostart-get'),
  setAutoStart: (on) => ipcRenderer.invoke('app:autostart-set', !!on),

  /* 数据目录 / 缓存 */
  paths: () => ipcRenderer.invoke('app:paths'),
  revealData: () => ipcRenderer.invoke('app:reveal-data'),
  clearCache: () => ipcRenderer.invoke('app:clear-cache'),

  /* 主题 */
  updateTheme: (patch) => ipcRenderer.invoke('theme:update', patch),
  readTheme: () => ipcRenderer.invoke('theme:read'),
  openTheme: () => ipcRenderer.invoke('theme:open'),
  revealTheme: () => ipcRenderer.invoke('theme:reveal'),
  resetTheme: () => ipcRenderer.invoke('theme:reset'),

  /* 窗口形态 / 悬停 */
  setMode: (mode) => ipcRenderer.invoke('win:mode', mode),
  hover: (kind) => ipcRenderer.send('win:hover', kind),
  dragBegin: () => ipcRenderer.send('win:drag-begin'),
  dragEnd: () => ipcRenderer.invoke('win:drag-end'),
  setBusy: (busy) => ipcRenderer.send('win:busy', busy),

  /* 待办文件 */
  readMd: () => ipcRenderer.invoke('md:read'),
  writeMd: (content) => ipcRenderer.invoke('md:write', content),
  chooseMd: () => ipcRenderer.invoke('md:choose'),
  revealMd: () => ipcRenderer.invoke('md:reveal'),

  /* 自定义背景图 */
  chooseBg: () => ipcRenderer.invoke('bg:choose'),
  clearBg: () => ipcRenderer.invoke('bg:clear'),

  /* 正在播放 */
  getNow: () => ipcRenderer.invoke('now:get'),
  controlNow: (action, aumid, position) =>
    ipcRenderer.invoke('now:control', action, aumid || '', position || 0),
  refreshNow: () => ipcRenderer.invoke('now:refresh'),
  ensureNow: () => ipcRenderer.invoke('now:ensure'),
  getLyric: () => ipcRenderer.invoke('lyric:get'),

  /* 剪贴板历史 */
  getClip: () => ipcRenderer.invoke('clip:list'),
  copyClip: (id) => ipcRenderer.invoke('clip:copy', id),
  removeClip: (id) => ipcRenderer.invoke('clip:remove', id),
  clearClip: () => ipcRenderer.invoke('clip:clear'),
  setClip: (patch) => ipcRenderer.invoke('clip:set', patch),
  revealClip: () => ipcRenderer.invoke('clip:reveal'),

  /* 外接设备 */
  getDevices: () => ipcRenderer.invoke('devices:get'),
  refreshDevices: () => ipcRenderer.invoke('devices:refresh'),
  openDeviceManager: () => ipcRenderer.invoke('devices:manager'),

  /* 自动更新 */
  updateStatus: () => ipcRenderer.invoke('update:status'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  openReleases: () => ipcRenderer.invoke('update:releases'),

  quit: () => ipcRenderer.send('app:quit'),
  hide: () => ipcRenderer.send('win:hide'),
  version: () => ipcRenderer.invoke('app:version'),

  onNow: (cb) => ipcRenderer.on('ui:now', (_e, data) => cb(data)),
  onLyric: (cb) => ipcRenderer.on('ui:lyric', (_e, data) => cb(data)),

  onClip: (cb) => ipcRenderer.on('ui:clip', (_e, data) => cb(data)),
  onDevices: (cb) => ipcRenderer.on('ui:devices', (_e, data) => cb(data)),

  onMdChanged: (cb) => ipcRenderer.on('md:changed', (_e, data) => cb(data)),
  onSettings: (cb) => ipcRenderer.on('ui:settings', (_e, data) => cb(data)),
  onTheme: (cb) => ipcRenderer.on('ui:theme', (_e, data) => cb(data)),
  onMode: (cb) => ipcRenderer.on('ui:mode', (_e, data) => cb(data)),
  onWillCollapse: (cb) => ipcRenderer.on('ui:will-collapse', () => cb()),
  onCancelCollapse: (cb) => ipcRenderer.on('ui:cancel-collapse', () => cb()),
  onOpenSettings: (cb) => ipcRenderer.on('ui:open-settings', () => cb()),
  onUpdate: (cb) => ipcRenderer.on('ui:update', (_e, data) => cb(data)),

  /* 到点提醒：主进程算时间、弹小窗，这边只负责把现场摆好 */
  onRemindHit: (cb) => ipcRenderer.on('remind:hit', (_e, data) => cb(data)),
  onRemindAction: (cb) => ipcRenderer.on('remind:action', (_e, data) => cb(data))
});