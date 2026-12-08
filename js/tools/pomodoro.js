/* Focus & History workspace tool — Pomodoro KPIs, trend charts, 12-week heatmap, hourly rhythm, task breakdown, and session log. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, clear, toast, download, dialog, clamp } = HB.dom;
  const M = HB.pomodoroModel;

  const PALETTE = [
    'var(--chart-1)',
    'var(--chart-2)',
    'var(--chart-3)',
    'var(--chart-4)',
    'var(--chart-5)',
    'var(--chart-6)'
  ];

  HB.tools.register({
    id: 'pomodoro',
    title: 'Focus & History',
    label: 'Focus',
    icon: '🍅',
    group: 'productivity',

    render(root, ctx) {
      const { store, events } = ctx;
      const settingsOf = () => store.state.settings;
      const historyOf = () => settingsOf().pomoHistory || [];
      const todosOf = () => settingsOf().todos || [];

      const ui = {
        trendView: '7d',
        taskRange: '7d',
        historyRange: 'all',
        historyQuery: '',
        taskFilter: '',
        taskFilterLabel: ''
      };

      const wrap = h('div', { class: 'pomo-dash' });
      root.appendChild(wrap);

      function updateDailyGoal(delta) {
        const current = Number(settingsOf().pomoDailyGoal) || 4;
        const next = clamp(current + delta, 1, 20);
        if (next === current) return;
        store.update(s => { s.settings.pomoDailyGoal = next; }, ['pomo']);
      }

      function deleteSession(session) {
        const snapshot = { ...session };
        const idx = historyOf().findIndex(item => item.id === session.id);
        if (idx === -1) return;

        store.update(s => {
          s.settings.pomoHistory = s.settings.pomoHistory.filter(item => item.id !== session.id);
        }, ['pomo']);

        toast(`Removed ${M.formatDuration(snapshot.durationSeconds)} session`, {
          label: 'Undo',
          onClick: () => {
            store.update(s => {
              if (s.settings.pomoHistory.some(item => item.id === snapshot.id)) return;
              s.settings.pomoHistory = [...s.settings.pomoHistory, snapshot]
                .sort((a, b) => Number(a.completedAt) - Number(b.completedAt))
                .slice(-HB.constants.POMO_HISTORY_LIMIT);
            }, ['pomo']);
          }
        });
      }

      async function clearAllHistory() {
        const count = historyOf().length;
        if (!count) return;
        const confirmed = await dialog({
          title: 'Clear Focus History',
          message: `Delete all ${count} recorded focus ${count === 1 ? 'session' : 'sessions'}? This cannot be undone.`,
          buttons: [
            { label: 'Cancel', value: false },
            { label: 'Clear History', value: true, className: 'btn-danger' }
          ]
        });
        if (!confirmed) return;
        store.update(s => { s.settings.pomoHistory = []; }, ['pomo']);
        toast('Focus history cleared');
      }

      function exportCSV() {
        const history = historyOf();
        if (!history.length) {
          toast('No focus sessions to export yet.');
          return;
        }
        const dateTag = M.localDateKey(Date.now());
        download(`homebase-focus-history-${dateTag}.csv`, M.toCSV(history), 'text/csv;charset=utf-8');
        toast(`Exported ${history.length} focus ${history.length === 1 ? 'session' : 'sessions'}`);
      }

      /* ---------------- Section Builders ---------------- */

      function buildToolbar(history) {
        return h('div', { class: 'pomo-dash-toolbar' },
          h('div', { class: 'pomo-dash-toolbar-note', text: 'Stored locally in your browser · linked automatically with Todos' }),
          h('div', { class: 'pomo-dash-toolbar-actions' },
            h('button', {
              type: 'button',
              class: 'btn btn-sm',
              text: '⬇ Export CSV',
              disabled: !history.length,
              onclick: exportCSV
            })
          )
        );
      }

      function buildKpiGrid(summary, streaks, rhythm) {
        const dailyGoal = Number(settingsOf().pomoDailyGoal) || 4;
        const goalPct = Math.min(100, Math.round((summary.today.sessions / dailyGoal) * 100));

        const todayCard = h('div', { class: 'pomo-kpi-card is-accent' },
          h('div', { class: 'pomo-kpi-top' },
            h('span', { class: 'pomo-kpi-label', text: 'Today' }),
            h('div', { class: 'pomo-goal-stepper', title: 'Daily session goal' },
              h('button', { type: 'button', class: 'pomo-goal-btn', 'aria-label': 'Decrease daily goal', text: '−', onclick: () => updateDailyGoal(-1) }),
              h('span', { class: 'pomo-goal-text', text: `${summary.today.sessions}/${dailyGoal}` }),
              h('button', { type: 'button', class: 'pomo-goal-btn', 'aria-label': 'Increase daily goal', text: '+', onclick: () => updateDailyGoal(1) })
            )
          ),
          h('div', { class: 'pomo-kpi-value', text: M.formatDuration(summary.today.seconds) }),
          h('div', { class: 'pomo-kpi-sub', text: `${summary.today.sessions} ${summary.today.sessions === 1 ? 'session' : 'sessions'} · ${goalPct}% of goal` }),
          h('div', { class: 'pomo-kpi-progress' },
            h('div', { class: 'pomo-kpi-progress-fill', style: `width:${goalPct}%` })
          )
        );

        const weekCard = h('div', { class: 'pomo-kpi-card' },
          h('span', { class: 'pomo-kpi-label', text: 'Last 7 Days' }),
          h('div', { class: 'pomo-kpi-value', text: M.formatDuration(summary.week.seconds) }),
          h('div', { class: 'pomo-kpi-sub', text: `${summary.week.sessions} ${summary.week.sessions === 1 ? 'session' : 'sessions'} · avg ${M.formatDuration(summary.week.avgDailySeconds)}/day` })
        );

        const streakCard = h('div', { class: 'pomo-kpi-card' },
          h('span', { class: 'pomo-kpi-label', text: 'Consistency Streak' }),
          h('div', { class: 'pomo-kpi-value', text: `${streaks.currentStreak} ${streaks.currentStreak === 1 ? 'day' : 'days'}` }),
          h('div', { class: 'pomo-kpi-sub', text: `Best: ${streaks.longestStreak}d · ${streaks.activeDays} active ${streaks.activeDays === 1 ? 'day' : 'days'}` })
        );

        const allTimeCard = h('div', { class: 'pomo-kpi-card' },
          h('span', { class: 'pomo-kpi-label', text: 'All-Time & Peak' }),
          h('div', { class: 'pomo-kpi-value', text: M.formatDuration(summary.allTime.seconds) }),
          h('div', { class: 'pomo-kpi-sub', text: `${summary.allTime.sessions} total · Peak: ${rhythm.peakWindow}` })
        );

        return h('div', { class: 'pomo-kpi-grid' }, todayCard, weekCard, streakCard, allTimeCard);
      }

      function buildTrendCard(history, rhythm) {
        const views = [
          { id: '7d', label: '7 Days' },
          { id: '30d', label: '30 Days' },
          { id: 'heatmap', label: '12-Week Heatmap' },
          { id: 'rhythm', label: 'Hourly Rhythm' }
        ];

        const switcher = h('div', { class: 'pomo-seg-group', role: 'tablist', 'aria-label': 'Trend view' },
          views.map(v => h('button', {
            type: 'button',
            class: `pomo-seg-btn${ui.trendView === v.id ? ' active' : ''}`,
            text: v.label,
            onclick: () => { ui.trendView = v.id; render(); }
          }))
        );

        const body = h('div', { class: 'pomo-trend-body' });

        if (ui.trendView === '7d' || ui.trendView === '30d') {
          const days = ui.trendView === '7d' ? 7 : 30;
          const series = M.buildDailySeries(history, days);
          const dailyGoal = Number(settingsOf().pomoDailyGoal) || 4;
          const maxSessions = Math.max(dailyGoal, ...series.map(d => d.sessions), 1);
          const goalPct = Math.round((dailyGoal / maxSessions) * 100);

          const barsWrap = h('div', { class: `pomo-bar-chart${days > 7 ? ' is-dense' : ''}` },
            h('div', {
              class: 'pomo-goal-line',
              style: `bottom:${goalPct}%`,
              title: `Daily goal: ${dailyGoal} sessions`
            }, h('span', { class: 'pomo-goal-line-tag', text: `Goal ${dailyGoal}` }))
          );

          series.forEach((day, i) => {
            const pct = day.sessions > 0 ? Math.max(8, Math.round((day.sessions / maxSessions) * 100)) : 0;
            const showLabel = days <= 7 || day.isToday || i % 5 === 0;
            const tip = `${day.label}: ${day.sessions} ${day.sessions === 1 ? 'session' : 'sessions'} (${M.formatDuration(day.seconds)})`;
            barsWrap.appendChild(h('div', { class: `pomo-bar-col${day.isToday ? ' is-today' : ''}`, title: tip },
              h('div', { class: 'pomo-bar-track' },
                day.sessions > 0
                  ? h('div', { class: 'pomo-bar-fill', style: `height:${pct}%` },
                      days <= 7 ? h('span', { class: 'pomo-bar-count', text: String(day.sessions) }) : null
                    )
                  : null
              ),
              h('span', { class: 'pomo-bar-label', text: showLabel ? day.shortLabel : '' })
            ));
          });
          body.appendChild(barsWrap);
        } else if (ui.trendView === 'heatmap') {
          const { columns } = M.buildHeatmap(history, 12);
          const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
          const grid = h('div', { class: 'pomo-heatmap-wrap' },
            h('div', { class: 'pomo-heatmap-days' },
              dayNames.map((d, idx) => h('span', { text: idx % 2 === 1 ? d : '' }))
            ),
            h('div', { class: 'pomo-heatmap-grid' },
              columns.map(col => h('div', { class: 'pomo-heatmap-col' },
                col.map(cell => h('div', {
                  class: `pomo-heatmap-cell level-${cell.level}${cell.isToday ? ' is-today' : ''}${cell.isFuture ? ' is-future' : ''}`,
                  title: cell.isFuture ? '' : `${cell.label}: ${cell.sessions} ${cell.sessions === 1 ? 'session' : 'sessions'} (${M.formatDuration(cell.seconds)})`
                }))
              ))
            )
          );
          const legend = h('div', { class: 'pomo-heatmap-legend' },
            h('span', { text: 'Less' }),
            [0, 1, 2, 3, 4].map(lvl => h('span', { class: `pomo-heatmap-cell level-${lvl}` })),
            h('span', { text: 'More' })
          );
          body.appendChild(grid);
          body.appendChild(legend);
        } else {
          const maxSec = Math.max(rhythm.maxSeconds, 1);
          const chart = h('div', { class: 'pomo-bar-chart is-rhythm' },
            rhythm.buckets.map(b => {
              const pct = b.seconds > 0 ? Math.max(8, Math.round((b.seconds / maxSec) * 100)) : 0;
              const isPeak = b.seconds > 0 && b.seconds === rhythm.maxSeconds;
              const tip = `${b.label}: ${b.sessions} ${b.sessions === 1 ? 'session' : 'sessions'} (${M.formatDuration(b.seconds)})`;
              return h('div', { class: `pomo-bar-col${isPeak ? ' is-peak' : ''}`, title: tip },
                h('div', { class: 'pomo-bar-track' },
                  b.seconds > 0 ? h('div', { class: 'pomo-bar-fill', style: `height:${pct}%` }) : null
                ),
                h('span', { class: 'pomo-bar-label', text: b.shortLabel })
              );
            })
          );
          body.appendChild(chart);
        }

        return h('section', { class: 'pomo-dash-card' },
          h('div', { class: 'pomo-card-head' },
            h('h3', { text: 'Activity Trends' }),
            switcher
          ),
          body
        );
      }

      function buildTaskCard(history, todos) {
        const ranges = [
          { id: 'today', label: 'Today' },
          { id: '7d', label: '7D' },
          { id: '30d', label: '30D' },
          { id: 'all', label: 'All' }
        ];
        const switcher = h('div', { class: 'pomo-seg-group' },
          ranges.map(r => h('button', {
            type: 'button',
            class: `pomo-seg-btn${ui.taskRange === r.id ? ' active' : ''}`,
            text: r.label,
            onclick: () => { ui.taskRange = r.id; render(); }
          }))
        );

        const breakdown = M.computeTaskBreakdown(history, todos, ui.taskRange);
        const body = h('div', { class: 'pomo-task-body' });

        if (!breakdown.items.length) {
          body.appendChild(h('div', { class: 'pomo-empty-inline', text: 'No completed focus sessions in this range.' }));
        } else {
          const stacked = h('div', { class: 'pomo-stacked-bar' },
            breakdown.items.slice(0, 6).map((item, idx) => h('div', {
              class: 'pomo-stacked-seg',
              style: `width:${Math.max(item.pct, 2)}%;background:${PALETTE[idx % PALETTE.length]}`,
              title: `${item.title}: ${M.formatDuration(item.seconds)} (${item.pct}%)`
            }))
          );
          body.appendChild(stacked);

          const list = h('div', { class: 'pomo-task-list' },
            breakdown.items.map((item, idx) => {
              const active = ui.taskFilter === item.key;
              return h('button', {
                type: 'button',
                class: `pomo-task-row-btn${active ? ' active' : ''}`,
                title: active ? 'Click to clear task filter' : 'Click to filter session log by this task',
                onclick: () => {
                  if (active) {
                    ui.taskFilter = '';
                    ui.taskFilterLabel = '';
                  } else {
                    ui.taskFilter = item.key;
                    ui.taskFilterLabel = item.title;
                  }
                  render();
                }
              },
                h('span', { class: 'pomo-task-dot', style: `background:${PALETTE[idx % PALETTE.length]}` }),
                h('span', { class: `pomo-task-name${item.isDone ? ' is-done' : ''}`, text: item.title }),
                h('span', { class: 'pomo-task-meta', text: `${item.sessions}× · ${M.formatDuration(item.seconds)} (${item.pct}%)` })
              );
            })
          );
          body.appendChild(list);
        }

        return h('section', { class: 'pomo-dash-card' },
          h('div', { class: 'pomo-card-head' },
            h('h3', { text: 'Focus by Task' }),
            switcher
          ),
          body
        );
      }

      function buildHistoryCard(history) {
        const searchInput = h('input', {
          type: 'search',
          class: 'pomo-history-search',
          placeholder: 'Search sessions by task…',
          value: ui.historyQuery,
          'aria-label': 'Search focus session history',
          oninput: e => {
            ui.historyQuery = e.target.value;
            renderHistoryList();
          }
        });

        const rangeSelect = h('select', {
          class: 'pomo-history-select',
          'aria-label': 'Filter history by date range',
          onchange: e => {
            ui.historyRange = e.target.value;
            renderHistoryList();
          }
        },
          h('option', { value: 'all', text: 'All time', selected: ui.historyRange === 'all' }),
          h('option', { value: 'today', text: 'Today', selected: ui.historyRange === 'today' }),
          h('option', { value: '7d', text: 'Last 7 days', selected: ui.historyRange === '7d' }),
          h('option', { value: '30d', text: 'Last 30 days', selected: ui.historyRange === '30d' })
        );

        const listContainer = h('div', { class: 'pomo-log-groups' });

        function renderHistoryList() {
          clear(listContainer);
          const groups = M.groupHistoryByDay(history, {
            query: ui.historyQuery,
            range: ui.historyRange,
            taskFilter: ui.taskFilter
          });

          if (!groups.length) {
            listContainer.appendChild(h('div', {
              class: 'pomo-empty-inline',
              text: history.length ? 'No sessions match your current filter.' : 'No completed focus sessions recorded yet.'
            }));
            return;
          }

          groups.forEach(group => {
            listContainer.appendChild(h('div', { class: 'pomo-log-group' },
              h('div', { class: 'pomo-log-group-head' },
                h('span', { text: group.heading }),
                h('span', { class: 'pomo-log-group-total', text: `${group.items.length} ${group.items.length === 1 ? 'session' : 'sessions'} · ${M.formatDuration(group.totalSeconds)}` })
              ),
              h('ul', { class: 'pomo-log-list' },
                group.items.map(item => h('li', { class: 'pomo-log-item' },
                  h('span', { class: 'pomo-log-time', text: M.formatTimeRange(item.startedAt, item.completedAt, item.durationSeconds) }),
                  h('span', { class: 'pomo-log-dur', text: M.formatDuration(item.durationSeconds) }),
                  h('span', { class: `pomo-log-task${item.taskId ? '' : ' is-unlinked'}`, text: item.taskTitle || 'Unlinked focus session' }),
                  h('button', {
                    type: 'button',
                    class: 'pomo-log-del',
                    title: 'Delete session',
                    'aria-label': 'Delete focus session',
                    text: '✕',
                    onclick: () => deleteSession(item)
                  })
                ))
              )
            ));
          });
        }

        renderHistoryList();

        const filterChip = ui.taskFilter
          ? h('button', {
              type: 'button',
              class: 'pomo-filter-chip',
              text: `Task: ${ui.taskFilterLabel} ✕`,
              onclick: () => { ui.taskFilter = ''; ui.taskFilterLabel = ''; render(); }
            })
          : null;

        return h('section', { class: 'pomo-dash-card' },
          h('div', { class: 'pomo-card-head' },
            h('h3', { text: 'Session History' }),
            h('div', { class: 'pomo-history-controls' },
              filterChip,
              searchInput,
              rangeSelect,
              history.length ? h('button', { type: 'button', class: 'btn btn-sm', text: 'Clear All', onclick: clearAllHistory }) : null
            )
          ),
          listContainer
        );
      }

      /* ---------------- Render ---------------- */

      function render() {
        const activeSearch = document.activeElement?.classList?.contains('pomo-history-search');
        const selStart = activeSearch ? document.activeElement.selectionStart : null;
        const selEnd = activeSearch ? document.activeElement.selectionEnd : null;

        const history = historyOf();
        const todos = todosOf();
        clear(wrap);

        wrap.appendChild(buildToolbar(history));

        if (!history.length) {
          wrap.appendChild(h('div', { class: 'pomo-empty-state' },
            h('div', { class: 'pomo-empty-icon', text: '🍅' }),
            h('h3', { text: 'No focus sessions recorded yet' }),
            h('p', { text: 'Start a focus session in the sidebar timer (and optionally link a Todo). Completed sessions, streaks, heatmaps, and task breakdowns will appear here automatically.' })
          ));
          return;
        }

        const summary = M.computeSummary(history);
        const streaks = M.computeStreaks(history);
        const rhythm = M.computeHourlyRhythm(history);

        wrap.appendChild(buildKpiGrid(summary, streaks, rhythm));
        wrap.appendChild(h('div', { class: 'pomo-dash-split' },
          buildTrendCard(history, rhythm),
          buildTaskCard(history, todos)
        ));
        wrap.appendChild(buildHistoryCard(history));

        if (activeSearch) {
          const nextSearch = wrap.querySelector('.pomo-history-search');
          if (nextSearch) {
            nextSearch.focus();
            if (selStart !== null) nextSearch.setSelectionRange(selStart, selEnd);
          }
        }
      }

      render();

      const unsubPomo = store.on('pomo', render);
      const unsubTodos = store.on('todos', render);

      return () => {
        if (typeof unsubPomo === 'function') unsubPomo();
        if (typeof unsubTodos === 'function') unsubTodos();
      };
    }
  });
})();
