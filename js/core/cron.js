/* cron.js — 5-field cron expression parser shared by the Cron tool and Alarms. */
(function () {
  const HB = (window.HB = window.HB || {});

  function parseField(expr, min, max, { wrapSevenToZero = false } = {}) {
    const allowed = new Set();
    const isWildcard = expr === '*';
    if (isWildcard) {
      for (let v = min; v <= max; v++) allowed.add(v);
      return { allowed, isWildcard };
    }
    const maxInput = wrapSevenToZero ? 7 : max;
    const segments = expr.split(',');
    for (const part of segments) {
      if (!part) throw new Error(`Empty token in "${expr}"`);
      const slashParts = part.split('/');
      if (slashParts.length > 2) throw new Error(`Invalid step syntax "${part}"`);
      const [rangePart, stepStr] = slashParts;
      let step = 1;
      if (stepStr !== undefined) {
        if (!/^\d+$/.test(stepStr)) throw new Error(`Invalid step "${part}"`);
        step = Number(stepStr);
        if (step <= 0) throw new Error(`Step must be > 0 in "${part}"`);
      }

      let start, end;
      if (rangePart === '*') {
        start = min;
        end = max;
      } else if (rangePart.includes('-')) {
        const bounds = rangePart.split('-');
        if (bounds.length !== 2 || !/^\d+$/.test(bounds[0]) || !/^\d+$/.test(bounds[1])) {
          throw new Error(`Invalid range "${part}"`);
        }
        start = Number(bounds[0]);
        end = Number(bounds[1]);
        if (start < min || end > maxInput || start > end) throw new Error(`Out-of-bounds range "${part}"`);
      } else {
        if (!/^\d+$/.test(rangePart)) throw new Error(`Invalid value "${part}"`);
        start = Number(rangePart);
        if (start < min || start > maxInput) throw new Error(`Out of bounds "${part}"`);
        end = stepStr !== undefined ? max : start;
      }

      for (let v = start; v <= end; v += step) {
        allowed.add(wrapSevenToZero && v === 7 ? 0 : v);
      }
    }
    return { allowed, isWildcard };
  }

  function compile(expr) {
    const parts = String(expr || '').trim().split(/\s+/);
    if (parts.length !== 5 || !parts[0]) {
      throw new Error('Expected 5 fields: minute hour day-of-month month day-of-week');
    }
    const [fMin, fHour, fDom, fMonth, fDow] = parts;
    return {
      parts,
      minSet: parseField(fMin, 0, 59),
      hourSet: parseField(fHour, 0, 23),
      domSet: parseField(fDom, 1, 31),
      monthSet: parseField(fMonth, 1, 12),
      dowSet: parseField(fDow, 0, 6, { wrapSevenToZero: true })
    };
  }

  function nextRuns(expr, count = 5, fromDate = new Date()) {
    const { parts, minSet, hourSet, domSet, monthSet, dowSet } = compile(expr);
    const bothDayRestricted = !domSet.isWildcard && !dowSet.isWildcard;

    const results = [];
    const cursor = new Date(fromDate instanceof Date ? fromDate.getTime() : Number(fromDate));
    cursor.setSeconds(0, 0);
    cursor.setMinutes(cursor.getMinutes() + 1);

    // Search up to 1 year ahead (525,600 minutes) using O(1) Set lookups
    for (let i = 0; i < 525600 && results.length < count; i++) {
      if (!monthSet.allowed.has(cursor.getMonth() + 1)) {
        cursor.setMonth(cursor.getMonth() + 1, 1);
        cursor.setHours(0, 0, 0, 0);
        continue;
      }
      const domMatch = domSet.allowed.has(cursor.getDate());
      const dowMatch = dowSet.allowed.has(cursor.getDay());
      const dayMatch = bothDayRestricted ? (domMatch || dowMatch) : (domMatch && dowMatch);
      if (!dayMatch) {
        cursor.setDate(cursor.getDate() + 1);
        cursor.setHours(0, 0, 0, 0);
        continue;
      }
      if (!hourSet.allowed.has(cursor.getHours())) {
        cursor.setHours(cursor.getHours() + 1, 0, 0, 0);
        continue;
      }
      if (minSet.allowed.has(cursor.getMinutes())) {
        results.push(new Date(cursor.getTime()));
      }
      cursor.setMinutes(cursor.getMinutes() + 1);
    }
    return { parts, results };
  }

  function nextRun(expr, fromDate = new Date()) {
    const { results } = nextRuns(expr, 1, fromDate);
    return results.length ? results[0] : null;
  }

  function validate(expr) {
    try {
      const { parts } = compile(expr);
      return { ok: true, error: '', parts };
    } catch (err) {
      return { ok: false, error: err.message, parts: [] };
    }
  }

  HB.cron = { parseField, nextRuns, nextRun, validate };
})();
