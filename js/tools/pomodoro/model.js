/*
 * pomodoro/model.js — pure analytics, streak, heatmap, and history helpers for Pomodoro.
 * No DOM, no storage. Attached to window.HB.pomodoroModel.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const DAY_MS = 24 * 60 * 60 * 1000;

  const pad2 = n => String(n).padStart(2, '0');

  function startOfDay(date) {
    const d = date instanceof Date ? date : new Date(date);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function localDateKey(ts) {
    const d = ts instanceof Date ? ts : new Date(Number(ts) || Date.now());
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function addDays(date, offset) {
    const d = startOfDay(date);
    d.setDate(d.getDate() + offset);
    return d;
  }

  function formatDuration(seconds) {
    const totalMinutes = Math.round((Number(seconds) || 0) / 60);
    if (totalMinutes <= 0) return '0m';
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    return hours ? (mins ? `${hours}h ${mins}m` : `${hours}h`) : `${mins}m`;
  }

  function formatTimeRange(startedAt, completedAt, durationSeconds) {
    const endMs = Number(completedAt) || Date.now();
    const durMs = (Number(durationSeconds) || 0) * 1000;
    const startMs = Number(startedAt) || Math.max(0, endMs - durMs);
    const fmt = ms => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return `${fmt(startMs)} – ${fmt(endMs)}`;
  }

  function validHistory(history) {
    if (!Array.isArray(history)) return [];
    return history.filter(item => item && Number.isFinite(Number(item.completedAt)));
  }

  function filterByRange(history, range = 'all', now = new Date()) {
    const list = validHistory(history);
    if (range === 'all') return list;
    const today = startOfDay(now);
    let cutoff = 0;
    if (range === 'today') cutoff = today.getTime();
    else if (range === '7d') cutoff = addDays(today, -6).getTime();
    else if (range === '30d') cutoff = addDays(today, -29).getTime();
    return cutoff ? list.filter(item => Number(item.completedAt) >= cutoff) : list;
  }

  function aggregateBucket(list, daysCount = 1) {
    const seconds = list.reduce((sum, item) => sum + Math.max(0, Number(item.durationSeconds) || 0), 0);
    const sessions = list.length;
    return {
      seconds,
      sessions,
      avgDailySeconds: daysCount > 0 ? Math.round(seconds / daysCount) : seconds
    };
  }

  function computeSummary(history, now = new Date()) {
    const all = validHistory(history);
    return {
      today: aggregateBucket(filterByRange(all, 'today', now), 1),
      week: aggregateBucket(filterByRange(all, '7d', now), 7),
      month: aggregateBucket(filterByRange(all, '30d', now), 30),
      allTime: aggregateBucket(all, 1)
    };
  }

  function groupByDateKey(history) {
    const map = new Map();
    validHistory(history).forEach(item => {
      const key = localDateKey(item.completedAt);
      const entry = map.get(key) || { sessions: 0, seconds: 0 };
      entry.sessions += 1;
      entry.seconds += Math.max(0, Number(item.durationSeconds) || 0);
      map.set(key, entry);
    });
    return map;
  }

  function computeStreaks(history, now = new Date()) {
    const byDay = groupByDateKey(history);
    const activeDays = byDay.size;
    if (!activeDays) return { currentStreak: 0, longestStreak: 0, activeDays: 0 };

    const today = startOfDay(now);
    const todayKey = localDateKey(today);
    const yesterdayKey = localDateKey(addDays(today, -1));

    let currentStreak = 0;
    let cursor = byDay.has(todayKey) ? today : (byDay.has(yesterdayKey) ? addDays(today, -1) : null);
    while (cursor && byDay.has(localDateKey(cursor))) {
      currentStreak += 1;
      cursor = addDays(cursor, -1);
    }

    const sortedKeys = [...byDay.keys()].sort();
    let longestStreak = 0;
    let run = 0;
    let prevMs = null;
    sortedKeys.forEach(key => {
      const [y, m, d] = key.split('-').map(Number);
      const ms = new Date(y, m - 1, d).getTime();
      if (prevMs !== null && Math.round((ms - prevMs) / DAY_MS) === 1) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > longestStreak) longestStreak = run;
      prevMs = ms;
    });

    return { currentStreak, longestStreak, activeDays };
  }

  function buildDailySeries(history, days = 7, now = new Date()) {
    const byDay = groupByDateKey(history);
    const today = startOfDay(now);
    const todayKey = localDateKey(today);
    const series = [];

    for (let i = days - 1; i >= 0; i -= 1) {
      const d = addDays(today, -i);
      const key = localDateKey(d);
      const stats = byDay.get(key) || { sessions: 0, seconds: 0 };
      series.push({
        dateKey: key,
        label: d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }),
        shortLabel: days <= 7
          ? d.toLocaleDateString([], { weekday: 'short' })
          : d.toLocaleDateString([], { month: 'short', day: 'numeric' }),
        sessions: stats.sessions,
        seconds: stats.seconds,
        isToday: key === todayKey
      });
    }
    return series;
  }

  function buildHeatmap(history, weeks = 12, now = new Date()) {
    const byDay = groupByDateKey(history);
    const today = startOfDay(now);
    const todayKey = localDateKey(today);
    const endDow = today.getDay(); // 0 = Sun
    const start = addDays(today, -(weeks * 7 - 1 + endDow - 6));

    const columns = [];
    let maxSessions = 0;
    for (let w = 0; w < weeks; w += 1) {
      const col = [];
      for (let dow = 0; dow < 7; dow += 1) {
        const d = addDays(start, w * 7 + dow);
        const key = localDateKey(d);
        const isFuture = d.getTime() > today.getTime();
        const stats = isFuture ? { sessions: 0, seconds: 0 } : (byDay.get(key) || { sessions: 0, seconds: 0 });
        if (stats.sessions > maxSessions) maxSessions = stats.sessions;
        const level = isFuture || stats.sessions === 0
          ? 0
          : (stats.sessions === 1 ? 1 : (stats.sessions <= 3 ? 2 : (stats.sessions <= 5 ? 3 : 4)));
        col.push({
          dateKey: key,
          label: d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }),
          sessions: stats.sessions,
          seconds: stats.seconds,
          level,
          isToday: key === todayKey,
          isFuture
        });
      }
      columns.push(col);
    }
    return { columns, maxSessions };
  }

  function computeHourlyRhythm(history) {
    const buckets = Array.from({ length: 12 }, (_, idx) => {
      const startHour = idx * 2;
      const endHour = startHour + 2;
      return {
        idx,
        startHour,
        label: `${pad2(startHour)}–${pad2(endHour)}`,
        shortLabel: `${pad2(startHour)}h`,
        sessions: 0,
        seconds: 0
      };
    });

    validHistory(history).forEach(item => {
      const ts = Number(item.startedAt) || Number(item.completedAt);
      const hour = new Date(ts).getHours();
      const bucket = buckets[Math.min(11, Math.floor(hour / 2))];
      bucket.sessions += 1;
      bucket.seconds += Math.max(0, Number(item.durationSeconds) || 0);
    });

    let peakBucket = null;
    let maxSeconds = 0;
    buckets.forEach(b => {
      if (b.seconds > maxSeconds) {
        maxSeconds = b.seconds;
        peakBucket = b;
      }
    });

    const formatHour = h => {
      const period = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 === 0 ? 12 : h % 12;
      return `${h12} ${period}`;
    };
    const peakWindow = peakBucket && peakBucket.seconds > 0
      ? `${formatHour(peakBucket.startHour)} – ${formatHour((peakBucket.startHour + 2) % 24)}`
      : 'Not enough data';

    return { buckets, peakWindow, maxSeconds };
  }

  function computeTaskBreakdown(history, todos = [], range = '7d', now = new Date()) {
    const filtered = filterByRange(history, range, now);
    const todoMap = new Map((Array.isArray(todos) ? todos : []).map(t => [String(t.id), t]));
    const groups = new Map();
    let totalSeconds = 0;

    filtered.forEach(item => {
      const taskId = item.taskId ? String(item.taskId) : '';
      const liveTodo = taskId ? todoMap.get(taskId) : null;
      const title = liveTodo ? (liveTodo.text || 'Untitled task') : (item.taskTitle || 'Unlinked focus session');
      const key = taskId || `unlinked:${title}`;
      const secs = Math.max(0, Number(item.durationSeconds) || 0);
      totalSeconds += secs;

      const prev = groups.get(key) || {
        key,
        taskId,
        title,
        sessions: 0,
        seconds: 0,
        isDone: !!(liveTodo && liveTodo.done),
        isUnlinked: !taskId
      };
      prev.sessions += 1;
      prev.seconds += secs;
      groups.set(key, prev);
    });

    const items = [...groups.values()]
      .sort((a, b) => b.seconds - a.seconds || b.sessions - a.sessions)
      .map(item => ({
        ...item,
        pct: totalSeconds > 0 ? Math.round((item.seconds / totalSeconds) * 100) : 0
      }));

    return { totalSeconds, totalSessions: filtered.length, items };
  }

  function groupHistoryByDay(history, { query = '', range = 'all', taskFilter = '' } = {}, now = new Date()) {
    const q = String(query || '').trim().toLowerCase();
    const todayKey = localDateKey(now);
    const yesterdayKey = localDateKey(addDays(now, -1));

    const filtered = filterByRange(history, range, now)
      .filter(item => {
        if (taskFilter) {
          const key = item.taskId ? String(item.taskId) : `unlinked:${item.taskTitle || 'Unlinked focus session'}`;
          if (key !== taskFilter) return false;
        }
        if (q) {
          const title = String(item.taskTitle || 'Unlinked focus session').toLowerCase();
          if (!title.includes(q)) return false;
        }
        return true;
      })
      .slice()
      .sort((a, b) => Number(b.completedAt) - Number(a.completedAt));

    const groups = [];
    const byKey = new Map();
    filtered.forEach(item => {
      const key = localDateKey(item.completedAt);
      let group = byKey.get(key);
      if (!group) {
        const d = new Date(Number(item.completedAt));
        const heading = key === todayKey
          ? 'Today'
          : (key === yesterdayKey
            ? 'Yesterday'
            : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }));
        group = { dateKey: key, heading, totalSeconds: 0, items: [] };
        byKey.set(key, group);
        groups.push(group);
      }
      group.totalSeconds += Math.max(0, Number(item.durationSeconds) || 0);
      group.items.push(item);
    });
    return groups;
  }

  function csvCell(value) {
    const str = String(value ?? '');
    return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  }

  function toCSV(history) {
    const header = ['id', 'date', 'started_at', 'completed_at', 'duration_minutes', 'task_id', 'task_title'];
    const rows = validHistory(history)
      .slice()
      .sort((a, b) => Number(b.completedAt) - Number(a.completedAt))
      .map(item => {
        const completed = new Date(Number(item.completedAt));
        const started = new Date(Number(item.startedAt) || (Number(item.completedAt) - (Number(item.durationSeconds) || 0) * 1000));
        const mins = Math.round((Number(item.durationSeconds) || 0) / 60);
        return [
          item.id || '',
          localDateKey(completed),
          started.toISOString(),
          completed.toISOString(),
          mins,
          item.taskId || '',
          item.taskTitle || 'Unlinked focus session'
        ].map(csvCell).join(',');
      });
    return [header.join(','), ...rows].join('\n');
  }

  HB.pomodoroModel = {
    localDateKey,
    formatDuration,
    formatTimeRange,
    computeSummary,
    computeStreaks,
    buildDailySeries,
    buildHeatmap,
    computeHourlyRhythm,
    computeTaskBreakdown,
    groupHistoryByDay,
    toCSV
  };
})();
