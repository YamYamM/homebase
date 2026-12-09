/* alarms/model.js — pure scheduling, formatting, and sorting helpers for Alarms. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { pad2, localDateKey, parseISODate } = HB.date;

  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const QUICK_PRESETS = [5, 10, 15, 30, 60];
  const CRON_PRESETS = [
    { label: 'Weekdays 9:00', expr: '0 9 * * 1-5' },
    { label: 'Weekdays 18:00', expr: '0 18 * * 1-5' },
    { label: 'Every hour', expr: '0 * * * *' },
    { label: 'Every 30m', expr: '*/30 * * * *' }
  ];

  function parseTimeParts(timeStr) {
    const m = /^(\d{2}):(\d{2})$/.exec(String(timeStr || ''));
    if (!m) return { hour: 9, minute: 0 };
    return { hour: Number(m[1]), minute: Number(m[2]) };
  }

  function allowedDaysForRepeat(repeat, customDays) {
    if (repeat === 'weekdays') return new Set([1, 2, 3, 4, 5]);
    if (repeat === 'weekends') return new Set([0, 6]);
    if (repeat === 'custom') {
      const valid = (Array.isArray(customDays) ? customDays : []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6);
      return valid.length ? new Set(valid) : new Set([0, 1, 2, 3, 4, 5, 6]);
    }
    return new Set([0, 1, 2, 3, 4, 5, 6]);
  }

  /** Compute the next local trigger timestamp (ms) strictly after `nowMs`, or null. */
  function computeNextTrigger(alarm, nowMs = Date.now()) {
    if (!alarm) return null;
    if (alarm.scheduleType === 'cron') {
      if (!alarm.cron || !HB.cron) return null;
      try {
        const next = HB.cron.nextRun(alarm.cron, new Date(nowMs));
        return next ? next.getTime() : null;
      } catch {
        return null;
      }
    }

    const { hour, minute } = parseTimeParts(alarm.time);
    if (alarm.scheduleType === 'once') {
      if (alarm.date) {
        const dt = parseISODate(alarm.date);
        if (!dt) return null;
        dt.setHours(hour, minute, 0, 0);
        const ts = dt.getTime();
        return ts > nowMs ? ts : null;
      }
      const candidate = new Date(nowMs);
      candidate.setHours(hour, minute, 0, 0);
      if (candidate.getTime() <= nowMs) {
        candidate.setDate(candidate.getDate() + 1);
      }
      return candidate.getTime();
    }

    // Recurring
    const allowed = allowedDaysForRepeat(alarm.repeat, alarm.days);
    const base = new Date(nowMs);
    for (let offset = 0; offset <= 7; offset++) {
      const candidate = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset, hour, minute, 0, 0);
      if (candidate.getTime() > nowMs && allowed.has(candidate.getDay())) {
        return candidate.getTime();
      }
    }
    return null;
  }

  function effectiveTriggerAt(alarm) {
    if (!alarm || !alarm.enabled) return null;
    if (Number.isFinite(alarm.snoozedUntil) && alarm.snoozedUntil > 0) return alarm.snoozedUntil;
    return Number.isFinite(alarm.nextTriggerAt) && alarm.nextTriggerAt > 0 ? alarm.nextTriggerAt : null;
  }

  function formatTime(ts) {
    const d = new Date(ts);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function formatSchedule(alarm, nowMs = Date.now()) {
    if (!alarm) return '';
    if (alarm.scheduleType === 'cron') {
      return `Cron · ${alarm.cron || '—'}`;
    }
    if (alarm.scheduleType === 'once') {
      const target = effectiveTriggerAt(alarm);
      if (target) {
        const today = localDateKey(nowMs);
        const tomorrow = localDateKey(nowMs + 86400000);
        const targetKey = localDateKey(target);
        if (targetKey === today) return `Today · ${alarm.time}`;
        if (targetKey === tomorrow) return `Tomorrow · ${alarm.time}`;
        return `${targetKey} · ${alarm.time}`;
      }
      return alarm.date ? `${alarm.date} · ${alarm.time}` : `One-time · ${alarm.time}`;
    }
    if (alarm.repeat === 'daily') return `Daily · ${alarm.time}`;
    if (alarm.repeat === 'weekdays') return `Weekdays · ${alarm.time}`;
    if (alarm.repeat === 'weekends') return `Weekends · ${alarm.time}`;
    const days = (alarm.days || []).length ? alarm.days.map(d => DAY_SHORT[d]).join(', ') : 'Every day';
    return `${days} · ${alarm.time}`;
  }

  function formatCountdown(targetMs, nowMs = Date.now()) {
    if (!Number.isFinite(targetMs)) return '';
    const diffMs = targetMs - nowMs;
    if (diffMs <= 0) return 'now';
    const totalSec = Math.ceil(diffMs / 1000);
    if (totalSec < 60) return `in ${totalSec}s`;
    const totalMin = Math.ceil(diffMs / 60000);
    if (totalMin < 60) return `in ${totalMin}m`;
    const hours = Math.floor(totalMin / 60);
    const mins = totalMin % 60;
    if (hours < 24) return mins ? `in ${hours}h ${mins}m` : `in ${hours}h`;
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours ? `in ${days}d ${remHours}h` : `in ${days}d`;
  }

  function sortAlarms(alarms = []) {
    return [...alarms].sort((a, b) => {
      const aEnabled = !!a.enabled;
      const bEnabled = !!b.enabled;
      if (aEnabled !== bEnabled) return aEnabled ? -1 : 1;
      if (aEnabled && bEnabled) {
        const aDue = effectiveTriggerAt(a) ?? Infinity;
        const bDue = effectiveTriggerAt(b) ?? Infinity;
        if (aDue !== bDue) return aDue - bDue;
      }
      const aMissed = a.missedAt || 0;
      const bMissed = b.missedAt || 0;
      if (aMissed !== bMissed) return bMissed - aMissed;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  }

  HB.alarmsModel = {
    DAY_SHORT,
    QUICK_PRESETS,
    CRON_PRESETS,
    computeNextTrigger,
    effectiveTriggerAt,
    formatTime,
    formatSchedule,
    formatCountdown,
    sortAlarms
  };
})();
