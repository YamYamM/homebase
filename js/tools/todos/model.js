/*
 * todos/model.js — pure domain helpers for Todos: local ISO dates, natural-language
 * quick-add parsing, recurrence scheduling, filtering/sorting, and Pomodoro aggregation.
 */
(function () {
  const HB = (window.HB = window.HB || {});

  const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  const WEEKDAY_ALIASES = {
    sun: 0, sunday: 0,
    mon: 1, monday: 1,
    tue: 2, tues: 2, tuesday: 2,
    wed: 3, wednesday: 3,
    thu: 4, thur: 4, thurs: 4, thursday: 4,
    fri: 5, friday: 5,
    sat: 6, saturday: 6
  };

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatISODate(date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function todayISO(now = new Date()) {
    return formatISODate(now);
  }

  function parseISODate(iso) {
    if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    return dt;
  }

  function addDaysISO(iso, days) {
    const dt = parseISODate(iso);
    if (!dt) return '';
    dt.setDate(dt.getDate() + days);
    return formatISODate(dt);
  }

  function addMonthsISO(iso, months) {
    const dt = parseISODate(iso);
    if (!dt) return '';
    const origDay = dt.getDate();
    dt.setDate(1);
    dt.setMonth(dt.getMonth() + months);
    const maxDay = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
    dt.setDate(Math.min(origDay, maxDay));
    return formatISODate(dt);
  }

  function nextWeekdayISO(fromIso, targetDow, forceNextWeek = false) {
    const dt = parseISODate(fromIso);
    if (!dt) return '';
    const currentDow = dt.getDay();
    let delta = (targetDow - currentDow + 7) % 7;
    if (delta === 0 || forceNextWeek) {
      delta = delta === 0 ? 7 : delta + (forceNextWeek ? 7 : 0);
    }
    return addDaysISO(fromIso, delta);
  }

  function diffDaysISO(fromIso, toIso) {
    const a = parseISODate(fromIso);
    const b = parseISODate(toIso);
    if (!a || !b) return 0;
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  function formatShortDate(iso) {
    const dt = parseISODate(iso);
    if (!dt) return iso;
    const nowYear = new Date().getFullYear();
    const base = `${MONTH_SHORT[dt.getMonth()]} ${dt.getDate()}`;
    return dt.getFullYear() !== nowYear ? `${base}, ${dt.getFullYear()}` : base;
  }

  function formatLongDate(iso) {
    const dt = parseISODate(iso);
    if (!dt) return iso;
    const nowYear = new Date().getFullYear();
    const base = `${WEEKDAY_NAMES[dt.getDay()]}, ${MONTH_SHORT[dt.getMonth()]} ${dt.getDate()}`;
    return dt.getFullYear() !== nowYear ? `${base}, ${dt.getFullYear()}` : base;
  }

  function getCalendarGrid(year, month) {
    const first = new Date(year, month, 1);
    const startDow = first.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = Math.ceil((startDow + daysInMonth) / 7) * 7;
    const gridStart = new Date(year, month, 1 - startDow);
    const cells = [];

    for (let i = 0; i < totalCells; i++) {
      const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      cells.push({
        iso: formatISODate(dt),
        day: dt.getDate(),
        inMonth: dt.getMonth() === month && dt.getFullYear() === year
      });
    }

    return {
      year,
      month,
      label: `${MONTH_NAMES[month]} ${year}`,
      cells
    };
  }

  function groupTodosByDate(todos) {
    const byDate = new Map();
    const undated = [];
    todos.forEach(todo => {
      if (todo.dueDate) {
        if (!byDate.has(todo.dueDate)) byDate.set(todo.dueDate, []);
        byDate.get(todo.dueDate).push(todo);
      } else {
        undated.push(todo);
      }
    });
    return { byDate, undated };
  }

  function describeDue(dueDate, today = todayISO()) {
    if (!dueDate) return null;
    const diff = diffDaysISO(today, dueDate);
    if (diff < 0) {
      const abs = Math.abs(diff);
      return {
        label: abs === 1 ? 'Yesterday' : `${abs}d overdue`,
        status: 'overdue',
        daysDiff: diff
      };
    }
    if (diff === 0) return { label: 'Today', status: 'today', daysDiff: 0 };
    if (diff === 1) return { label: 'Tomorrow', status: 'tomorrow', daysDiff: 1 };
    if (diff <= 6) {
      const dt = parseISODate(dueDate);
      return { label: dt ? WEEKDAY_SHORT[dt.getDay()] : dueDate, status: 'soon', daysDiff: diff };
    }
    return { label: formatShortDate(dueDate), status: 'future', daysDiff: diff };
  }

  function isMyDay(todo, today = todayISO()) {
    return !!todo && todo.myDayDate === today;
  }

  function nextRecurrenceDate(baseIso, recurrence, today = todayISO()) {
    const anchor = baseIso && baseIso >= today ? baseIso : today;
    if (recurrence === 'daily') return addDaysISO(anchor, 1);
    if (recurrence === 'weekdays') {
      let next = addDaysISO(anchor, 1);
      let dt = parseISODate(next);
      while (dt && (dt.getDay() === 0 || dt.getDay() === 6)) {
        next = addDaysISO(next, 1);
        dt = parseISODate(next);
      }
      return next;
    }
    if (recurrence === 'weekly') return addDaysISO(anchor, 7);
    if (recurrence === 'monthly') return addMonthsISO(anchor, 1);
    return anchor;
  }

  /**
   * Toggle completion state for a task, handling recurring tasks by advancing
   * their due date and resetting subtasks rather than closing them permanently.
   */
  function applyToggleDone(todo, nextDone, today = todayISO()) {
    const snapshot = {
      ...todo,
      tags: [...(todo.tags || [])],
      subtasks: (todo.subtasks || []).map(s => ({ ...s }))
    };

    if (nextDone && todo.recurrence) {
      const nextDueDate = nextRecurrenceDate(todo.dueDate || today, todo.recurrence, today);
      return {
        advanced: true,
        nextDueDate,
        previousSnapshot: snapshot,
        nextTodo: {
          ...todo,
          done: false,
          completedAt: null,
          dueDate: nextDueDate,
          myDayDate: todo.myDayDate === today && nextDueDate > today ? '' : todo.myDayDate,
          subtasks: (todo.subtasks || []).map(sub => ({ ...sub, done: false }))
        }
      };
    }

    return {
      advanced: false,
      previousSnapshot: snapshot,
      nextTodo: {
        ...todo,
        done: !!nextDone,
        completedAt: nextDone ? Date.now() : null
      }
    };
  }

  /**
   * Parse natural-language tokens from quick-add input.
   * Suppressed keys (e.g., user clicked 'x' on a preview chip) are left as literal text.
   */
  function parseQuickAdd(raw, { profiles = [], today = todayISO(), suppressed = [] } = {}) {
    const suppressedSet = new Set(suppressed);
    let working = ` ${String(raw || '').trim()} `;
    const chips = [];

    let priority = 0;
    let dueDate = '';
    let recurrence = '';
    let boardId = '';
    let boardName = '';
    let pomoTarget = 0;
    let myDay = false;
    const tags = [];

    const strip = (regex, onMatch) => {
      working = working.replace(regex, (...args) => {
        const consumed = onMatch(...args);
        return consumed ? ' ' : args[0];
      });
    };

    // 1. My Day token (*today or !today)
    if (!suppressedSet.has('myDay')) {
      strip(/(?:^|\s)(\*today|!today)(?=\s|$)/i, () => {
        myDay = true;
        return true;
      });
      if (myDay) chips.push({ key: 'myDay', kind: 'myDay', label: '☀ My Day' });
    }

    // 2. Priority (!1, !p1, !high, !!!, etc.)
    if (!suppressedSet.has('priority')) {
      strip(/(?:^|\s)(!p?[123]|!(?:high|med|medium|low)|!{1,3})(?=\s|$)/i, (_full, tok) => {
        const t = tok.toLowerCase();
        if (t === '!1' || t === '!p1' || t === '!high' || t === '!!!') priority = 1;
        else if (t === '!2' || t === '!p2' || t === '!med' || t === '!medium' || t === '!!') priority = 2;
        else if (t === '!3' || t === '!p3' || t === '!low' || t === '!') priority = 3;
        return priority > 0;
      });
      if (priority > 0) {
        const names = { 1: 'P1 High', 2: 'P2 Med', 3: 'P3 Low' };
        chips.push({ key: 'priority', kind: 'priority', label: `⚑ ${names[priority]}` });
      }
    }

    // 3. Pomodoro estimate (~3p, ~2pomo, ~4pomos)
    if (!suppressedSet.has('pomoTarget')) {
      strip(/(?:^|\s)~(\d{1,2})p(?:omos?)?(?=\s|$)/i, (_full, num) => {
        const val = Math.max(1, Math.min(20, parseInt(num, 10)));
        if (!Number.isFinite(val)) return false;
        pomoTarget = val;
        return true;
      });
      if (pomoTarget > 0) chips.push({ key: 'pomoTarget', kind: 'pomo', label: `🍅 ${pomoTarget}p` });
    }

    // 4. Board association (@"Board Name" or @BoardName)
    if (!suppressedSet.has('board') && profiles.length) {
      strip(/(?:^|\s)@(?:"([^"]+)"|([a-z0-9_-]+))(?=\s|$)/i, (_full, quoted, bare) => {
        const query = (quoted || bare || '').toLowerCase();
        const match = profiles.find(p => p.name.toLowerCase() === query)
          || profiles.find(p => p.name.toLowerCase().startsWith(query));
        if (!match) return false;
        boardId = match.id;
        boardName = match.name;
        return true;
      });
      if (boardId) chips.push({ key: 'board', kind: 'board', label: `⌂ ${boardName}` });
    }

    // 5. #tags
    strip(/(?:^|\s)#([a-z0-9_-]{1,32})(?=\s|$)/gi, (_full, rawTag) => {
      const tag = rawTag.toLowerCase();
      if (suppressedSet.has(`tag:${tag}`)) return false;
      if (!tags.includes(tag)) tags.push(tag);
      return true;
    });
    tags.forEach(tag => chips.push({ key: `tag:${tag}`, kind: 'tag', label: `#${tag}` }));

    // 6. Recurrence
    if (!suppressedSet.has('recurrence')) {
      strip(/(?:^|\s)(every\s+weekday|weekdays|every\s+day|daily|every\s+week|weekly|every\s+month|monthly)(?=\s|$)/i, (_full, phrase) => {
        const p = phrase.toLowerCase().replace(/\s+/g, ' ');
        if (p === 'every day' || p === 'daily') recurrence = 'daily';
        else if (p === 'every weekday' || p === 'weekdays') recurrence = 'weekdays';
        else if (p === 'every week' || p === 'weekly') recurrence = 'weekly';
        else if (p === 'every month' || p === 'monthly') recurrence = 'monthly';
        return !!recurrence;
      });
      if (recurrence) chips.push({ key: 'recurrence', kind: 'recurrence', label: `↻ ${recurrence}` });
    }

    // 7. Due date (explicit ISO, relative offsets, weekdays, today/tomorrow)
    if (!suppressedSet.has('dueDate')) {
      strip(/(?:^|\s)(\d{4}-\d{2}-\d{2})(?=\s|$)/, (_full, iso) => {
        if (!parseISODate(iso)) return false;
        dueDate = iso;
        return true;
      });
      if (!dueDate) {
        strip(/(?:^|\s)(?:in\s+|\+)(\d{1,3})\s*([dw])(?=\s|$)/i, (_full, count, unit) => {
          const n = parseInt(count, 10);
          if (!Number.isFinite(n) || n <= 0) return false;
          dueDate = addDaysISO(today, unit.toLowerCase() === 'w' ? n * 7 : n);
          return true;
        });
      }
      if (!dueDate) {
        strip(/(?:^|\s)(today|tod|tomorrow|tmr|next\s+week)(?=\s|$)/i, (_full, phrase) => {
          const p = phrase.toLowerCase().replace(/\s+/g, ' ');
          if (p === 'today' || p === 'tod') dueDate = today;
          else if (p === 'tomorrow' || p === 'tmr') dueDate = addDaysISO(today, 1);
          else if (p === 'next week') dueDate = nextWeekdayISO(today, 1, false);
          return !!dueDate;
        });
      }
      if (!dueDate) {
        strip(/(?:^|\s)(next\s+)?(sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat)(?=\s|$)/i, (_full, nextPrefix, dayName) => {
          const dow = WEEKDAY_ALIASES[dayName.toLowerCase()];
          if (dow === undefined) return false;
          dueDate = nextWeekdayISO(today, dow, !!nextPrefix);
          return true;
        });
      }
      if (dueDate) {
        const desc = describeDue(dueDate, today);
        chips.push({ key: 'dueDate', kind: 'dueDate', label: `📅 ${desc ? desc.label : dueDate}` });
      }
    }

    const cleanedText = working.replace(/\s+/g, ' ').trim();
    const fallbackText = String(raw || '').replace(/\s+/g, ' ').trim();

    return {
      text: cleanedText || fallbackText,
      priority,
      dueDate,
      recurrence,
      boardId,
      pomoTarget,
      myDay,
      tags,
      chips
    };
  }

  function upcomingBucket(dueDate, today = todayISO()) {
    const diff = diffDaysISO(today, dueDate);
    if (diff === 1) return 'Tomorrow';
    if (diff <= 7) return 'Next 7 Days';
    return 'Later';
  }

  function sortTodos(list, sortBy = 'manual') {
    if (sortBy === 'manual') return list;
    const copy = [...list];
    const priRank = p => (p >= 1 && p <= 3 ? p : 99);
    const dueRank = d => (d || '9999-12-31');

    copy.sort((a, b) => {
      if (sortBy === 'priority') {
        const diff = priRank(a.priority) - priRank(b.priority);
        if (diff !== 0) return diff;
        return dueRank(a.dueDate).localeCompare(dueRank(b.dueDate));
      }
      if (sortBy === 'dueDate') {
        const diff = dueRank(a.dueDate).localeCompare(dueRank(b.dueDate));
        if (diff !== 0) return diff;
        return priRank(a.priority) - priRank(b.priority);
      }
      if (sortBy === 'created') {
        return (b.createdAt || 0) - (a.createdAt || 0);
      }
      return 0;
    });
    return copy;
  }

  function matchesCriteria(todo, { boardFilter = 'all', activeProfileId = '', tagFilter = '', search = '' }) {
    if (boardFilter === 'current' && todo.boardId !== activeProfileId) return false;
    if (boardFilter === 'unassigned' && todo.boardId) return false;
    if (!['all', 'current', 'unassigned'].includes(boardFilter) && todo.boardId !== boardFilter) return false;

    if (tagFilter && !(todo.tags || []).includes(tagFilter)) return false;

    if (search) {
      const q = search.toLowerCase();
      const haystack = [
        todo.text,
        todo.notes || '',
        ...(todo.tags || []).map(t => `#${t}`),
        ...(todo.subtasks || []).map(s => s.text)
      ].join(' ').toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  }

  function queryTodos(todos, { view = 'active', sort = 'manual', today = todayISO(), boardFilter = 'all', activeProfileId = '', tagFilter = '', search = '' } = {}) {
    const filtered = todos.filter(todo => matchesCriteria(todo, { boardFilter, activeProfileId, tagFilter, search }));
    const incomplete = filtered.filter(t => !t.done);
    const completed = filtered
      .filter(t => t.done)
      .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));

    let viewItems;
    if (view === 'today') {
      viewItems = incomplete.filter(t => isMyDay(t, today) || (t.dueDate && t.dueDate <= today));
    } else if (view === 'upcoming') {
      viewItems = incomplete.filter(t => t.dueDate && t.dueDate > today);
    } else {
      viewItems = incomplete;
    }

    const effectiveSort = view === 'upcoming' && sort === 'manual' ? 'dueDate' : sort;
    const active = sortTodos(viewItems, effectiveSort);

    return {
      filtered,
      active,
      completed,
      counts: {
        today: todos.filter(t => !t.done && (isMyDay(t, today) || (t.dueDate && t.dueDate <= today))).length,
        active: todos.filter(t => !t.done).length,
        upcoming: todos.filter(t => !t.done && t.dueDate && t.dueDate > today).length,
        overdue: todos.filter(t => !t.done && t.dueDate && t.dueDate < today).length
      }
    };
  }

  function aggregatePomoByTask(pomoHistory = []) {
    const map = new Map();
    pomoHistory.forEach(item => {
      if (!item || !item.taskId) return;
      const key = String(item.taskId);
      const prev = map.get(key) || { sessions: 0, totalSeconds: 0 };
      prev.sessions += 1;
      prev.totalSeconds += Number(item.durationSeconds) || 0;
      map.set(key, prev);
    });
    return map;
  }

  function extractUrls(text) {
    if (!text) return [];
    const matches = String(text).match(/https?:\/\/[^\s<>()]+/gi) || [];
    return [...new Set(matches.map(u => u.replace(/[.,;!?]+$/, '')))];
  }

  HB.todosModel = {
    WEEKDAY_NAMES,
    WEEKDAY_SHORT,
    todayISO,
    parseISODate,
    formatISODate,
    addDaysISO,
    addMonthsISO,
    nextWeekdayISO,
    diffDaysISO,
    formatShortDate,
    formatLongDate,
    getCalendarGrid,
    groupTodosByDate,
    describeDue,
    isMyDay,
    nextRecurrenceDate,
    applyToggleDone,
    parseQuickAdd,
    upcomingBucket,
    sortTodos,
    queryTodos,
    aggregatePomoByTask,
    extractUrls
  };
})();
