'use strict';

/**
 * 极简 Markdown 解析器（无第三方依赖）
 * 只覆盖待办清单常用语法：标题 / 任务 / 无序 / 有序 / 引用 / 分隔线 / 代码 / 行内样式。
 * 每一行都带上原始行号，勾选、删除时直接回写对应行。
 */
(function () {
  const RE_TASK = /^(\s*)[-*+]\s+\[([ xX])\]\s*(.*)$/;
  const RE_BULLET = /^(\s*)[-*+]\s+(.*)$/;
  const RE_ORDERED = /^(\s*)(\d+)[.)]\s+(.*)$/;
  const RE_HEADING = /^(#{1,6})\s+(.*?)\s*#*$/;
  // 有人在 md 里直接写 <h1> 标题（甚至没闭合），也认成分组
  const RE_HTML_HEAD = /^\s*<h([1-6])[^>]*>\s*(.*?)\s*(?:<\/h\1>\s*)?$/i;
  const RE_QUOTE = /^(\s*)>\s?(.*)$/;
  const RE_HR = /^(\s*)(-{3,}|\*{3,}|_{3,})\s*$/;
  // 行尾可以是「HH:MM」、「MM-DD HH:MM」或「YYYY-MM-DD HH:MM」
  const RE_TIME = /\s((?:(\d{4})-)?(\d{1,2})-(\d{1,2})\s+)?(\d{1,2}:\d{2})\s*$/;

  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function inline(raw) {
    let s = escapeHTML(raw);
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    s = s.replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
    // 纯链接自动识别
    s = s.replace(/(^|\s)(https?:\/\/[^\s<]+)/g,
      '$1<a href="$2" target="_blank" rel="noreferrer">$2</a>');
    return s;
  }

  const PRIORITY_COLORS = { 1: '#ff9f0a', 2: '#ff453a' };

  /** 抽离行尾时间与行首优先级标记；带日期的写法会一起抽出来 */
  function extract(raw) {
    let text = raw;
    let time = '';
    let date = '';
    let priority = 0;

    const t = text.match(RE_TIME);
    if (t && t.index > 0 && t[5]) {
      time = t[5];
      /* date 原样保留用户写的样式：'12-15' 或 '2026-12-15' */
      if (t[1]) date = t[1].trim();
      text = text.slice(0, t.index).trimEnd();
    }

    const p = text.match(/^\s*(!{1,2})\s*(.+)$/);
    if (p) {
      priority = p[1].length;
      text = p[2];
    }
    return { text, time, date, priority };
  }

  function parse(markdown) {
    const lines = String(markdown || '').split(/\r?\n/);
    const nodes = [];
    let inFence = false;

    lines.forEach((rawLine, index) => {
      const line = rawLine.replace(/\s+$/, '');

      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        nodes.push({ kind: 'fence', line: index });
        return;
      }
      if (inFence) {
        nodes.push({ kind: 'code', line: index, html: escapeHTML(line) || '&nbsp;' });
        return;
      }
      if (!line.trim()) return;

      let m = line.match(RE_TASK);
      if (m) {
        const { text, time, date, priority } = extract(m[3]);
        if (!text.trim()) return;   // 空的 "- [ ] " 不占一行
        nodes.push({
          kind: 'task',
          line: index,
          done: m[2].toLowerCase() === 'x',
          time,
          date,
          priority,
          color: PRIORITY_COLORS[priority] || '',
          html: inline(text)
        });
        return;
      }

      m = line.match(RE_HTML_HEAD);
      if (m) {
        const text = m[2].replace(/<[^>]*>/g, '').trim();
        nodes.push({
          kind: 'group',
          line: index,
          level: Number(m[1]),
          text,
          html: inline(text)
        });
        return;
      }

      m = line.match(RE_HEADING);
      if (m) {
        nodes.push({
          kind: 'group',
          line: index,
          level: m[1].length,
          text: m[2],
          html: inline(m[2])
        });
        return;
      }

      m = line.match(RE_HR);
      if (m) {
        nodes.push({ kind: 'hr', line: index });
        return;
      }

      m = line.match(RE_QUOTE);
      if (m) {
        nodes.push({ kind: 'quote', line: index, html: inline(m[2]) });
        return;
      }

      m = line.match(RE_ORDERED);
      if (m) {
        nodes.push({ kind: 'ordered', line: index, num: m[2], html: inline(m[3]) });
        return;
      }

      m = line.match(RE_BULLET);
      if (m) {
        const { text, time, date, priority } = extract(m[2]);
        nodes.push({
          kind: 'bullet',
          line: index,
          time,
          date,
          priority,
          color: PRIORITY_COLORS[priority] || '',
          html: inline(text)
        });
        return;
      }

      nodes.push({ kind: 'text', line: index, html: inline(line) });
    });

    return { nodes, lines };
  }

  /** 收集标题分组下包含的行范围，用于统计每组的完成度 */
  function groupStats(nodes) {
    const groups = [];
    let current = null;
    nodes.forEach((node) => {
      if (node.kind === 'group') {
        current = { line: node.line, text: node.text, total: 0, done: 0, start: node.line, end: node.line };
        groups.push(current);
      } else if (node.kind === 'task') {
        if (!current) {
          current = { line: -1, text: '', total: 0, done: 0, start: -1, end: -1 };
          groups.unshift(current);
        }
        current.total += 1;
        if (node.done) current.done += 1;
        current.end = node.line;
      } else if (current) {
        current.end = node.line;
      }
    });
    return groups;
  }

  /**
   * 按标题切分章节：每个标题独占一段，直到下一个标题（任意级别）为止。
   * 级别越小（# 比 ### 小）代表优先级越高，排序时用 level 升序。
   * 返回 [{ line, level, text, start, end, tasks, total, done }]
   */
  function sections(nodes) {
    const out = [];
    let cur = null;

    const push = (node) => {
      cur = {
        line: node ? node.line : -1,
        level: node ? node.level : 0,
        text: node ? node.text : '',
        start: node ? node.line : -1,
        end: node ? node.line : -1,
        tasks: [],
        total: 0,
        done: 0
      };
      out.push(cur);
    };

    nodes.forEach((node) => {
      if (node.kind === 'group') {
        push(node);
        return;
      }
      if (node.kind === 'task') {
        if (!cur) push(null);
        cur.tasks.push(node);
        cur.total += 1;
        if (node.done) cur.done += 1;
        cur.end = node.line;
        return;
      }
      if (cur) cur.end = Math.max(cur.end, node.line);
    });

    // 没有标题的空章节（文件开头直接写待办）不参与筛选列表
    return out.filter((s) => s.line >= 0 || s.tasks.length);
  }

  window.MD = { parse, inline, groupStats, sections, escapeHTML };
})();