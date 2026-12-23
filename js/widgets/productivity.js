/*
 * widgets/productivity.js — 5 offline-first productivity widgets:
 *   focus-stats, calendar, countdowns, habits, link-list
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, clear, uid } = HB.dom;
  const state = () => HB.store.state;

  function todayIso(d = new Date()) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function updateWidgetConfig(widgetId, patchFn) {
    HB.store.update(s => {
      const target = (s.widgets || []).find(w => w.id === widgetId);
      if (!target) return;
      const next = { ...(target.config || {}) };
      patchFn(next);
      target.config = next;
    }, ['widgets']);
  }

  /* =====================================================================
   * 1. Focus Stats / Daily Progress
   * ===================================================================== */
  HB.widgets.register({
    type: 'focus-stats',
    title: 'Focus Stats',
    description: 'Today’s completed Pomodoros vs. daily goal and task progress.',
    icon: 'timer',
    allowMultiple: false,
    defaultSize: { w: 3, h: 2 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 5, h: 3 },
    presets: [
      { label: '3×2', w: 3, h: 2 },
      { label: '4×2', w: 4, h: 2 },
      { label: '4×3', w: 4, h: 3 }
    ],

    getHeader() {
      return {
        title: 'Focus Stats',
        headerAction: {
          label: 'History',
          title: 'Open Pomodoro tab',
          onClick: () => HB.store.setActiveTab('pomodoro')
        }
      };
    },

    render(bodyEl) {
      function paint() {
        clear(bodyEl);
        const s = state().settings;
        const today = todayIso();
        const history = (s.pomoHistory || []).filter(item => {
          const ts = item.startedAt || item.completedAt;
          return ts && todayIso(new Date(ts)) === today;
        });
        const sessions = history.length;
        const goal = Math.max(1, Number(s.pomoDailyGoal) || 4);
        const focusMins = Math.round(history.reduce((sum, x) => sum + (Number(x.durationSeconds) || 0), 0) / 60);

        const todos = s.todos || [];
        const doneToday = todos.filter(t => t.done && t.completedAt && todayIso(new Date(t.completedAt)) === today).length;
        const openTodos = todos.filter(t => !t.done).length;

        const pct = Math.min(100, Math.round((sessions / goal) * 100));
        const r = 24;
        const circ = 2 * Math.PI * r;
        const offset = circ * (1 - pct / 100);

        const svgNS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('viewBox', '0 0 60 60');
        svg.setAttribute('class', 'wg-ring-svg');
        const bgCircle = document.createElementNS(svgNS, 'circle');
        bgCircle.setAttribute('cx', '30');
        bgCircle.setAttribute('cy', '30');
        bgCircle.setAttribute('r', String(r));
        bgCircle.setAttribute('class', 'wg-ring-track');
        const fgCircle = document.createElementNS(svgNS, 'circle');
        fgCircle.setAttribute('cx', '30');
        fgCircle.setAttribute('cy', '30');
        fgCircle.setAttribute('r', String(r));
        fgCircle.setAttribute('class', 'wg-ring-fill');
        fgCircle.setAttribute('stroke-dasharray', String(circ));
        fgCircle.setAttribute('stroke-dashoffset', String(offset));
        svg.append(bgCircle, fgCircle);

        bodyEl.appendChild(
          h('div', { class: 'wg-focus-stats' },
            h('div', { class: 'wg-ring-wrap' },
              svg,
              h('span', { class: 'wg-ring-label', text: `${sessions}/${goal}` })
            ),
            h('div', { class: 'wg-stat-cols' },
              h('div', { class: 'wg-stat-item' },
                h('strong', { text: `${focusMins}m` }),
                h('span', { text: 'Focused' })
              ),
              h('div', { class: 'wg-stat-item' },
                h('strong', { text: String(doneToday) }),
                h('span', { text: 'Done today' })
              ),
              h('div', { class: 'wg-stat-item' },
                h('strong', { text: String(openTodos) }),
                h('span', { text: 'Open tasks' })
              )
            )
          )
        );
      }

      paint();
      const u1 = HB.store.on('pomo', paint);
      const u2 = HB.store.on('todos', paint);
      return () => {
        if (u1) u1();
        if (u2) u2();
      };
    }
  });

  /* =====================================================================
   * 2. Mini Calendar
   * ===================================================================== */
  HB.widgets.register({
    type: 'calendar',
    title: 'Mini Calendar',
    description: 'Compact month calendar highlighting Todo due dates and alarms.',
    icon: 'tool-cron',
    allowMultiple: true,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    maxSize: { w: 6, h: 5 },
    presets: [
      { label: '3×3', w: 3, h: 3 },
      { label: '4×4', w: 4, h: 4 },
      { label: '5×4', w: 5, h: 4 }
    ],

    getHeader() {
      return { title: 'Calendar' };
    },

    render(bodyEl) {
      const now = new Date();
      let viewYear = now.getFullYear();
      let viewMonth = now.getMonth();
      let selectedIso = todayIso(now);

      function paint() {
        clear(bodyEl);
        const today = todayIso();
        const todos = state().settings.todos || [];
        const dueSet = new Set(todos.filter(t => !t.done && t.dueDate).map(t => t.dueDate));
        const alarmSet = new Set(
          (state().settings.alarms || [])
            .filter(a => a.enabled && a.nextTriggerAt)
            .map(a => todayIso(new Date(a.nextTriggerAt)))
        );

        const monthLabel = new Date(viewYear, viewMonth, 1)
          .toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

        const nav = h('div', { class: 'wg-cal-nav' },
          h('button', {
            type: 'button', class: 'icon-btn', title: 'Previous month', text: '‹',
            onclick: () => { viewMonth -= 1; if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; } paint(); }
          }),
          h('span', { class: 'wg-cal-month', text: monthLabel }),
          h('button', {
            type: 'button', class: 'icon-btn', title: 'Next month', text: '›',
            onclick: () => { viewMonth += 1; if (viewMonth > 11) { viewMonth = 0; viewYear += 1; } paint(); }
          })
        );

        const grid = h('div', { class: 'wg-cal-grid' });
        ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].forEach(d => {
          grid.appendChild(h('span', { class: 'wg-cal-dow', text: d }));
        });

        const firstDay = new Date(viewYear, viewMonth, 1);
        const startOffset = (firstDay.getDay() + 6) % 7;
        const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

        for (let i = 0; i < startOffset; i++) {
          grid.appendChild(h('span', { class: 'wg-cal-pad' }));
        }

        for (let day = 1; day <= daysInMonth; day++) {
          const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const hasTodo = dueSet.has(iso);
          const hasAlarm = alarmSet.has(iso);
          const btn = h('button', {
            type: 'button',
            class: `wg-cal-day${iso === today ? ' is-today' : ''}${iso === selectedIso ? ' is-selected' : ''}`,
            onclick: () => { selectedIso = iso; paint(); }
          },
            h('span', { text: String(day) }),
            (hasTodo || hasAlarm)
              ? h('span', { class: 'wg-cal-dots' },
                  hasTodo ? h('i', { class: 'wg-cal-dot-todo' }) : null,
                  hasAlarm ? h('i', { class: 'wg-cal-dot-alarm' }) : null
                )
              : null
          );
          grid.appendChild(btn);
        }

        const dayTodos = todos.filter(t => !t.done && t.dueDate === selectedIso);
        const footer = h('div', { class: 'wg-cal-footer' },
          dayTodos.length
            ? dayTodos.slice(0, 2).map(t => h('span', { class: 'wg-cal-event', text: `• ${t.text}` }))
            : [h('span', { class: 'wg-cal-none', text: selectedIso === today ? 'No tasks due today' : `No tasks due ${selectedIso}` })]
        );

        bodyEl.append(nav, grid, footer);
      }

      paint();
      const u1 = HB.store.on('todos', paint);
      const u2 = HB.store.on('alarms', paint);
      return () => {
        if (u1) u1();
        if (u2) u2();
      };
    }
  });

  /* =====================================================================
   * 3. Countdowns / Deadlines
   * ===================================================================== */
  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function parseCountdownTarget(item) {
    if (!item || !item.date) return NaN;
    if (String(item.date).includes('T')) {
      const d = new Date(item.date);
      return Number.isFinite(d.getTime()) ? d.getTime() : NaN;
    }
    const rawTime = (item.time || '').trim();
    const validTime = /^\d{2}:\d{2}(:\d{2})?$/.test(rawTime)
      ? (rawTime.length === 5 ? `${rawTime}:00` : rawTime)
      : '00:00:00';
    const d = new Date(`${item.date}T${validTime}`);
    return Number.isFinite(d.getTime()) ? d.getTime() : NaN;
  }

  function formatCountdownBadge(targetMs, nowMs, precision) {
    if (!Number.isFinite(targetMs)) return 'Invalid date';
    const diffMs = targetMs - nowMs;
    const isPast = diffMs < 0;
    const absMs = Math.abs(diffMs);
    const suffix = isPast ? 'ago' : 'left';

    if (precision === 'minute') {
      if (absMs < 60000) return isPast ? 'Just now' : '<1m left';
      const totalMin = isPast ? Math.floor(absMs / 60000) : Math.ceil(absMs / 60000);
      const days = Math.floor(totalMin / 1440);
      const hours = Math.floor((totalMin % 1440) / 60);
      const mins = totalMin % 60;
      if (days > 0) return `${days}d ${hours}h ${mins}m ${suffix}`;
      if (hours > 0) return `${hours}h ${mins}m ${suffix}`;
      return `${mins}m ${suffix}`;
    }

    if (absMs < 1000) return 'Now!';
    const totalSec = isPast ? Math.floor(absMs / 1000) : Math.ceil(absMs / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (days > 0) return `${days}d ${pad2(hours)}h ${pad2(mins)}m ${pad2(secs)}s ${suffix}`;
    if (hours > 0) return `${hours}h ${pad2(mins)}m ${pad2(secs)}s ${suffix}`;
    if (mins > 0) return `${mins}m ${pad2(secs)}s ${suffix}`;
    return `${secs}s ${suffix}`;
  }

  HB.widgets.register({
    type: 'countdowns',
    title: 'Countdowns',
    description: 'Track days, hours, minutes, and seconds remaining until launches, trips, or deadlines.',
    icon: 'tool-time',
    allowMultiple: true,
    defaultSize: { w: 4, h: 2 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 6, h: 4 },
    presets: [
      { label: '3×2', w: 3, h: 2 },
      { label: '4×2', w: 4, h: 2 },
      { label: '6×3', w: 6, h: 3 }
    ],

    getHeader() {
      return { title: 'Countdowns' };
    },

    render(bodyEl, widget) {
      clear(bodyEl);
      const precision = widget.config?.precision === 'minute' ? 'minute' : 'second';
      const nameInput = h('input', { type: 'text', class: 'widget-inline-input wg-cd-name-input', placeholder: 'Event name...' });
      const dateInput = h('input', { type: 'date', class: 'widget-inline-input wg-date-input', title: 'Target date' });
      const timeInput = h('input', { type: 'time', class: 'widget-inline-input wg-time-input', title: 'Target time (optional, defaults to 00:00)' });

      function addEvent() {
        const label = nameInput.value.trim();
        const date = dateInput.value;
        const time = timeInput.value;
        if (!label || !date) {
          HB.dom.toast(!label ? 'Enter an event name' : 'Pick a target date');
          return;
        }
        const entry = time ? { id: uid('cd'), label, date, time } : { id: uid('cd'), label, date };
        updateWidgetConfig(widget.id, cfg => {
          cfg.items = [...(cfg.items || []), entry];
        });
        nameInput.value = '';
        dateInput.value = '';
        timeInput.value = '';
      }

      nameInput.addEventListener('keydown', e => { if (e.key === 'Enter') addEvent(); });
      dateInput.addEventListener('keydown', e => { if (e.key === 'Enter') addEvent(); });
      timeInput.addEventListener('keydown', e => { if (e.key === 'Enter') addEvent(); });

      const form = h('div', { class: 'widget-inline-form wg-cd-form' },
        nameInput,
        dateInput,
        timeInput,
        h('button', { type: 'button', class: 'btn btn-sm btn-primary', text: '+', title: 'Add countdown', onclick: addEvent })
      );

      const listEl = h('div', { class: 'wg-cd-list' });
      const items = [...(widget.config?.items || [])].sort((a, b) => {
        const ta = parseCountdownTarget(a);
        const tb = parseCountdownTarget(b);
        if (!Number.isFinite(ta) && !Number.isFinite(tb)) return 0;
        if (!Number.isFinite(ta)) return 1;
        if (!Number.isFinite(tb)) return -1;
        return ta - tb;
      });

      const rowRefs = [];

      if (!items.length) {
        listEl.appendChild(h('div', { class: 'widget-empty-compact', text: 'Add an upcoming date and time above.' }));
      } else {
        const nowMs = Date.now();
        items.forEach(item => {
          const targetMs = parseCountdownTarget(item);
          const diffMs = targetMs - nowMs;
          const badgeEl = h('span', {
            class: 'wg-cd-badge',
            text: formatCountdownBadge(targetMs, nowMs, precision)
          });
          const cls = diffMs < 0 ? 'is-past' : diffMs <= 3 * 86400000 ? 'is-soon' : '';
          const rowEl = h('div', { class: `wg-cd-row ${cls}`.trim() },
            h('div', { class: 'wg-cd-info' },
              h('span', { class: 'wg-cd-label', text: item.label }),
              h('span', { class: 'wg-cd-date', text: item.time ? `${item.date} ${item.time}` : item.date })
            ),
            badgeEl,
            h('button', {
              type: 'button', class: 'icon-btn', title: 'Remove', text: '✕',
              onclick: () => updateWidgetConfig(widget.id, cfg => {
                cfg.items = (cfg.items || []).filter(x => x.id !== item.id);
              })
            })
          );
          rowRefs.push({ rowEl, badgeEl, targetMs });
          listEl.appendChild(rowEl);
        });
      }

      bodyEl.append(form, listEl);

      if (!rowRefs.length) return;
      const intervalMs = precision === 'minute' ? 15000 : 1000;
      const timerId = setInterval(() => {
        const nowMs = Date.now();
        rowRefs.forEach(({ rowEl, badgeEl, targetMs }) => {
          const diffMs = targetMs - nowMs;
          badgeEl.textContent = formatCountdownBadge(targetMs, nowMs, precision);
          rowEl.classList.toggle('is-past', diffMs < 0);
          rowEl.classList.toggle('is-soon', diffMs >= 0 && diffMs <= 3 * 86400000);
        });
      }, intervalMs);

      return () => clearInterval(timerId);
    },

    renderConfig(container, widget, onSave) {
      const current = widget.config?.precision === 'minute' ? 'minute' : 'second';
      const sel = h('select', { class: 'form-control' },
        h('option', { value: 'second', text: 'By second (e.g. 2d 05h 12m 09s)', selected: current === 'second' }),
        h('option', { value: 'minute', text: 'By minute (e.g. 2d 5h 12m)', selected: current === 'minute' })
      );
      container.appendChild(h('div', { class: 'form-group' }, h('label', { text: 'Countdown Precision' }), sel));
      return () => onSave({ precision: sel.value });
    }
  });

  /* =====================================================================
   * 4. Habit / Streak Tracker
   * ===================================================================== */
  HB.widgets.register({
    type: 'habits',
    title: 'Habit Tracker',
    description: 'Daily checkoffs with a 7-day mini streak grid.',
    icon: 'tab-todos',
    allowMultiple: true,
    defaultSize: { w: 4, h: 3 },
    minSize: { w: 3, h: 3 },
    maxSize: { w: 6, h: 5 },
    presets: [
      { label: '4×3', w: 4, h: 3 },
      { label: '6×3', w: 6, h: 3 },
      { label: '6×4', w: 6, h: 4 }
    ],

    getHeader() {
      return { title: 'Habits' };
    },

    render(bodyEl, widget) {
      clear(bodyEl);
      const input = h('input', { type: 'text', class: 'widget-inline-input', placeholder: 'New daily habit...' });
      function addHabit() {
        const name = input.value.trim();
        if (!name) return;
        updateWidgetConfig(widget.id, cfg => {
          cfg.habits = [...(cfg.habits || []), { id: uid('hab'), name, days: {} }];
        });
        input.value = '';
      }
      input.addEventListener('keydown', e => { if (e.key === 'Enter') addHabit(); });

      const form = h('div', { class: 'widget-inline-form' },
        input,
        h('button', { type: 'button', class: 'btn btn-sm btn-primary', text: '+', title: 'Add habit', onclick: addHabit })
      );

      const last7 = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        last7.push(todayIso(d));
      }
      const today = last7[6];

      const listEl = h('div', { class: 'wg-habit-list' });
      const habits = widget.config?.habits || [];

      if (!habits.length) {
        listEl.appendChild(h('div', { class: 'widget-empty-compact', text: 'Add a daily habit to start tracking streaks.' }));
      } else {
        habits.forEach(hab => {
          const days = hab.days || {};
          const doneToday = !!days[today];
          let streak = 0;
          for (let i = 0; i < 60; i++) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            if (days[todayIso(d)]) streak++;
            else if (i > 0) break;
          }

          const toggleToday = () => {
            updateWidgetConfig(widget.id, cfg => {
              cfg.habits = (cfg.habits || []).map(x => {
                if (x.id !== hab.id) return x;
                const nextDays = { ...(x.days || {}) };
                if (nextDays[today]) delete nextDays[today];
                else nextDays[today] = true;
                return { ...x, days: nextDays };
              });
            });
          };

          listEl.appendChild(
            h('div', { class: 'wg-habit-row' },
              h('button', {
                type: 'button',
                class: `wg-habit-check${doneToday ? ' is-done' : ''}`,
                title: doneToday ? 'Uncheck today' : 'Mark done today',
                text: doneToday ? '✓' : '',
                onclick: toggleToday
              }),
              h('span', { class: 'wg-habit-name', text: hab.name }),
              h('div', { class: 'wg-habit-dots', title: 'Last 7 days' },
                last7.map(iso => h('span', { class: `wg-habit-dot${days[iso] ? ' is-on' : ''}` }))
              ),
              h('span', { class: 'wg-habit-streak', text: `${streak}d` }),
              h('button', {
                type: 'button', class: 'icon-btn', title: 'Remove habit', text: '✕',
                onclick: () => updateWidgetConfig(widget.id, cfg => {
                  cfg.habits = (cfg.habits || []).filter(x => x.id !== hab.id);
                })
              })
            )
          );
        });
      }

      bodyEl.append(form, listEl);
    }
  });

  /* =====================================================================
   * 5. Compact Link List
   * ===================================================================== */
  HB.widgets.register({
    type: 'link-list',
    title: 'Compact Link List',
    description: 'Ultra-dense vertical bookmark list for reference docs and frequent links.',
    icon: 'external',
    allowMultiple: true,
    defaultSize: { w: 3, h: 3 },
    minSize: { w: 2, h: 2 },
    maxSize: { w: 6, h: 6 },
    presets: [
      { label: '3×3', w: 3, h: 3 },
      { label: '3×5', w: 3, h: 5 },
      { label: '4×4', w: 4, h: 4 }
    ],

    getHeader(widget) {
      const filter = widget.config?.categoryId || 'all';
      if (filter === 'pinned') return { title: 'Links · Pinned' };
      const cat = (state().categories || []).find(c => c.id === filter);
      return { title: cat ? `${cat.emoji ? cat.emoji + ' ' : ''}${cat.name}` : 'Quick Links', dotColor: cat?.color || '' };
    },

    render(bodyEl, widget) {
      clear(bodyEl);
      const filter = widget.config?.categoryId || 'all';
      const all = state().shortcuts || [];
      const items = filter === 'pinned'
        ? all.filter(s => s.pinned)
        : filter === 'all'
          ? all
          : all.filter(s => s.categoryId === filter);

      if (!items.length) {
        bodyEl.appendChild(h('div', { class: 'widget-empty-compact', text: 'No links match this filter.' }));
        return;
      }

      bodyEl.appendChild(HB.widgets.buildCompactLinkList(items));
    },

    renderConfig(container, widget, onSave) {
      const cats = state().categories || [];
      const current = widget.config?.categoryId || 'all';
      const sel = h('select', { class: 'form-control' },
        h('option', { value: 'all', text: 'All Shortcuts', selected: current === 'all' }),
        h('option', { value: 'pinned', text: '★ Pinned Only', selected: current === 'pinned' }),
        ...cats.map(c => h('option', {
          value: c.id,
          text: `${c.emoji ? c.emoji + ' ' : ''}${c.name}`,
          selected: c.id === current
        }))
      );
      container.appendChild(h('div', { class: 'form-group' }, h('label', { text: 'Show Links From' }), sel));
      return () => onSave({ categoryId: sel.value });
    }
  });
})();
