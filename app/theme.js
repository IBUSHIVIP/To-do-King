'use strict';

/* ============================================================
   To-do King · 主题模块
   theme.json 是颜色的唯一来源：跟随系统 / 浅色 / 深色 + 自定义色板
   ============================================================ */

const fs = require('node:fs');

const DEFAULT_THEME = {
  // auto = 跟随 Windows 应用主题；light / dark = 固定
  mode: 'auto',
  // 强调色：按钮、进度环、勾选圆环默认色
  accent: '#4c6fff',
  dark: {
    panelTop: '#252832',
    panelBottom: '#08090d',
    text: '#eef1f7',
    line: '#ffffff',
    sheen: '#ffffff'
  },
  light: {
    panelTop: '#ffffff',
    panelBottom: '#e4e8f1',
    text: '#0d1119',
    line: '#0f1a2e',
    sheen: '#ffffff'
  }
};

/** 去掉行注释与块注释，允许用户在 json 里写笔记 */
function stripComments(text) {
  return String(text)
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
}

function isPlainObject(v) {
  return v && typeof v === 'object' && !Array.isArray(v);
}

function merge(base, patch) {
  const out = Object.assign({}, base);
  if (!isPlainObject(patch)) return out;
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined || v === null) continue;
    out[k] = isPlainObject(v) && isPlainObject(base[k]) ? merge(base[k], v) : v;
  }
  return out;
}

function ensureThemeFile(file) {
  try {
    fs.accessSync(file);
  } catch {
    fs.mkdirSync(require('node:path').dirname(file), { recursive: true });
    write(file, DEFAULT_THEME);
  }
}

function write(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function read(file) {
  let raw = '';
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    return { data: DEFAULT_THEME, error: '无法读取 theme.json，已使用内置主题' };
  }
  try {
    const parsed = JSON.parse(stripComments(raw));
    return { data: merge(DEFAULT_THEME, parsed), error: '' };
  } catch (err) {
    return { data: DEFAULT_THEME, error: 'theme.json 格式有误：' + err.message };
  }
}

/** 解析出当前真正生效的一套颜色 */
function resolve(data, systemDark) {
  const mode = ['auto', 'light', 'dark'].includes(data.mode) ? data.mode : 'auto';
  const scheme = mode === 'auto' ? (systemDark ? 'dark' : 'light') : mode;
  const palette = merge(DEFAULT_THEME[scheme], data[scheme]);
  return {
    mode,
    scheme,
    systemDark: !!systemDark,
    accent: /^#[0-9a-f]{6}$/i.test(data.accent || '') ? data.accent : DEFAULT_THEME.accent,
    palette
  };
}

module.exports = { DEFAULT_THEME, ensureThemeFile, read, write, resolve, merge };