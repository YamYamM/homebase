/*
 * notes/model.js — pure domain helpers for Notes: inline #tag extraction,
 * [[wiki-link]] & backlink resolution, search/board/tag filtering, stats,
 * relative timestamps, Daily Notes, and starter templates.
 */
(function () {
  const HB = (window.HB = window.HB || {});

  const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function todayISO(now = new Date()) {
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  }

  function parseISODate(iso) {
    if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    return dt;
  }

  function formatRelativeTime(ts, now = Date.now()) {
    const num = Number(ts);
    if (!num) return '';
    const diffSec = Math.max(0, Math.floor((now - num) / 1000));
    if (diffSec < 45) return 'Just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDays = Math.floor(diffHr / 24);
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays}d ago`;
    const dt = new Date(num);
    const sameYear = dt.getFullYear() === new Date(now).getFullYear();
    const base = `${MONTH_SHORT[dt.getMonth()]} ${dt.getDate()}`;
    return sameYear ? base : `${base}, ${dt.getFullYear()}`;
  }

  /** Strip fenced code blocks and inline code spans before scanning for #tags or [[links]]. */
  function stripCodeForScan(content) {
    return String(content || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/~~~[\s\S]*?~~~/g, ' ')
      .replace(/`[^`\n]+`/g, ' ');
  }

  /**
   * Extract inline #tags (supporting nested #work/project-a) while ignoring
   * ATX headings (# Title), code blocks, inline code, and URL fragments.
   */
  function extractInlineTags(content) {
    const cleaned = stripCodeForScan(content)
      .replace(/https?:\/\/[^\s<>()]+/gi, ' ')
      .replace(/^[ \t]*#{1,6}[ \t]+/gm, '');
    const tags = [];
    const seen = new Set();
    const regex = /(?:^|[\s(\[{])#([a-z][a-z0-9_/-]{0,39})/gi;
    let match;
    while ((match = regex.exec(cleaned)) !== null) {
      const tag = match[1].replace(/\/+$/, '').toLowerCase();
      if (tag && !seen.has(tag)) {
        seen.add(tag);
        tags.push(tag);
      }
    }
    return tags;
  }

  function getNoteTags(note) {
    const manual = Array.isArray(note?.tags) ? note.tags : [];
    const inline = extractInlineTags(note?.content || '');
    return [...new Set([...manual, ...inline].map(t => String(t).toLowerCase().replace(/^#/, '').trim()).filter(Boolean))];
  }

  /** Extract [[Target]] or [[Target|Alias]] references outside code blocks/spans. */
  function extractWikiLinks(content) {
    const cleaned = stripCodeForScan(content);
    const links = [];
    const seen = new Set();
    const regex = /\[\[([^\]|\n]+?)(?:\|([^\]\n]+?))?\]\]/g;
    let match;
    while ((match = regex.exec(cleaned)) !== null) {
      const target = match[1].trim();
      const label = (match[2] || match[1]).trim();
      const key = target.toLowerCase();
      if (target && !seen.has(key)) {
        seen.add(key);
        links.push({ target, label });
      }
    }
    return links;
  }

  function stripMarkdownSyntax(line) {
    return String(line || '')
      .replace(/^[ \t]*#{1,6}[ \t]+/, '')
      .replace(/^[ \t]*>[ \t]?/, '')
      .replace(/^[ \t]*[-*+][ \t]+\[[ xX]\][ \t]+/, '')
      .replace(/^[ \t]*[-*+][ \t]+/, '')
      .replace(/^[ \t]*\d+\.[ \t]+/, '')
      .replace(/\[\[([^\]|\n]+?)\|([^\]\n]+?)\]\]/g, '$2')
      .replace(/\[\[([^\]\n]+?)\]\]/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_~`]+/g, '')
      .trim();
  }

  function displayTitle(note) {
    if (!note) return 'Untitled Note';
    const explicit = String(note.title || '').trim();
    if (explicit) return explicit;
    const lines = String(note.content || '').split(/\r?\n/);
    for (const line of lines) {
      const clean = stripMarkdownSyntax(line);
      if (clean) return clean.slice(0, 80);
    }
    return 'Untitled Note';
  }

  function extractSnippet(note, maxLen = 110) {
    const explicit = String(note?.title || '').trim();
    const lines = String(note?.content || '')
      .split(/\r?\n/)
      .map(l => stripMarkdownSyntax(l))
      .filter(Boolean);
    if (!lines.length) return 'Empty note';
    // If title was derived from the first content line, skip it in the snippet.
    const startIdx = !explicit && lines.length > 1 ? 1 : 0;
    const joined = lines.slice(startIdx).join(' · ').replace(/\s+/g, ' ').trim();
    if (!joined) return 'Empty note';
    return joined.length > maxLen ? `${joined.slice(0, maxLen - 1)}…` : joined;
  }

  function computeStats(content) {
    const text = String(content || '');
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = text.length;
    const lines = text ? text.split(/\r?\n/).length : 0;
    const readingMinutes = words ? Math.max(1, Math.ceil(words / 200)) : 0;
    let tasksTotal = 0;
    let tasksDone = 0;
    const taskRegex = /^[ \t]*[-*+][ \t]+\[([ xX])\](?:[ \t]|$)/gm;
    let match;
    while ((match = taskRegex.exec(text)) !== null) {
      tasksTotal += 1;
      if (match[1].toLowerCase() === 'x') tasksDone += 1;
    }
    return { words, chars, lines, readingMinutes, tasksTotal, tasksDone };
  }

  function resolveWikiNote(targetTitle, notes = []) {
    const key = String(targetTitle || '').trim().toLowerCase();
    if (!key) return null;
    return notes.find(n => displayTitle(n).toLowerCase() === key)
      || notes.find(n => String(n.title || '').trim().toLowerCase() === key)
      || null;
  }

  function findBacklinks(note, notes = []) {
    if (!note) return [];
    const targetKey = displayTitle(note).toLowerCase();
    const explicitKey = String(note.title || '').trim().toLowerCase();
    return notes.filter(other => {
      if (other.id === note.id) return false;
      return extractWikiLinks(other.content).some(link => {
        const k = link.target.toLowerCase();
        return k === targetKey || (explicitKey && k === explicitKey);
      });
    });
  }

  function isDailyNote(note) {
    if (!note) return false;
    return !!note.dailyDate || getNoteTags(note).includes('daily');
  }

  function sortNotes(list, sortBy = 'updated') {
    const copy = [...list];
    copy.sort((a, b) => {
      if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
      if (sortBy === 'title') {
        return displayTitle(a).localeCompare(displayTitle(b));
      }
      if (sortBy === 'created') {
        return (b.createdAt || 0) - (a.createdAt || 0);
      }
      return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
    });
    return copy;
  }

  function matchesCriteria(note, { boardFilter = 'all', activeProfileId = '', tagFilter = '', search = '' }) {
    if (boardFilter === 'current' && note.boardId !== activeProfileId) return false;
    if (boardFilter === 'unassigned' && note.boardId) return false;
    if (!['all', 'current', 'unassigned'].includes(boardFilter) && note.boardId !== boardFilter) return false;

    const tags = getNoteTags(note);
    if (tagFilter && !tags.includes(tagFilter)) return false;

    if (search) {
      const q = search.toLowerCase();
      const haystack = [
        note.title || '',
        displayTitle(note),
        note.content || '',
        ...tags.map(t => `#${t}`)
      ].join(' ').toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  }

  function queryNotes(notes = [], { view = 'all', sort = 'updated', boardFilter = 'all', activeProfileId = '', tagFilter = '', search = '' } = {}) {
    const filtered = notes.filter(note => matchesCriteria(note, { boardFilter, activeProfileId, tagFilter, search }));
    let viewItems = filtered;
    if (view === 'pinned') viewItems = filtered.filter(n => n.pinned);
    else if (view === 'daily') viewItems = filtered.filter(isDailyNote);

    const items = sortNotes(viewItems, sort);
    const allTags = [...new Set(notes.flatMap(getNoteTags))].sort();

    return {
      items,
      allTags,
      counts: {
        all: notes.length,
        pinned: notes.filter(n => n.pinned).length,
        daily: notes.filter(isDailyNote).length
      }
    };
  }

  function buildDailyNote(today = todayISO(), boardId = '') {
    const dt = parseISODate(today);
    const weekday = dt ? WEEKDAY_NAMES[dt.getDay()] : '';
    const title = weekday ? `📅 ${today} (${weekday})` : `📅 ${today}`;
    const content = [
      `# ${title}`,
      '',
      '## Focus',
      '- [ ] ',
      '',
      '## Notes',
      '- ',
      '',
      '#daily'
    ].join('\n');
    return {
      title,
      content,
      dailyDate: today,
      boardId: boardId || '',
      tags: ['daily']
    };
  }

  const TEMPLATES = [
    {
      id: 'scratch',
      label: '📝 Scratchpad',
      build: () => ({
        title: 'Scratchpad',
        content: '# Scratchpad\n\n- \n',
        tags: []
      })
    },
    {
      id: 'meeting',
      label: '🤝 Meeting Notes',
      build: (today = todayISO()) => ({
        title: `Meeting · ${today}`,
        content: [
          `# Meeting · ${today}`,
          '',
          '**Attendees:** ',
          '**Agenda:** ',
          '',
          '## Notes',
          '- ',
          '',
          '## Action Items',
          '- [ ] ',
          '',
          '#meeting'
        ].join('\n'),
        tags: ['meeting']
      })
    },
    {
      id: 'snippet',
      label: '💻 Code Snippet',
      build: () => ({
        title: 'Code Snippet',
        content: [
          '# Code Snippet',
          '',
          'Context or usage notes…',
          '',
          '```js',
          '// Paste snippet here',
          '```',
          '',
          '#snippet'
        ].join('\n'),
        tags: ['snippet']
      })
    },
    {
      id: 'decision',
      label: '🧭 Tech / Design Note',
      build: (today = todayISO()) => ({
        title: `Design Note · ${today}`,
        content: [
          `# Design Note · ${today}`,
          '',
          '## Context',
          '',
          '## Options Considered',
          '- Option A: ',
          '- Option B: ',
          '',
          '## Decision',
          '',
          '#design'
        ].join('\n'),
        tags: ['design']
      })
    }
  ];

  HB.notesModel = {
    todayISO,
    parseISODate,
    formatRelativeTime,
    extractInlineTags,
    getNoteTags,
    extractWikiLinks,
    resolveWikiNote,
    findBacklinks,
    displayTitle,
    extractSnippet,
    computeStats,
    isDailyNote,
    sortNotes,
    queryNotes,
    buildDailyNote,
    TEMPLATES
  };
})();
