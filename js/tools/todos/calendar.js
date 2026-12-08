/* todos/calendar.js — month calendar grid & selected-day task panel for Todos. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h } = HB.dom;
  const M = HB.todosModel;

  function render(filteredTodos, { ui, today, pomoMap, pomoState, sort, store, buildTaskRow, onRenderList, onAddForDay }) {
    function shiftMonth(delta) {
      const dt = new Date(ui.calendarYear, ui.calendarMonth + delta, 1);
      ui.calendarYear = dt.getFullYear();
      ui.calendarMonth = dt.getMonth();
      onRenderList();
    }

    function jumpToday() {
      const dt = M.parseISODate(today) || new Date();
      ui.calendarYear = dt.getFullYear();
      ui.calendarMonth = dt.getMonth();
      ui.calendarSelectedDate = today;
      onRenderList();
    }

    const grid = M.getCalendarGrid(ui.calendarYear, ui.calendarMonth);
    const { byDate, undated } = M.groupTodosByDate(filteredTodos);
    const undatedActiveCount = undated.filter(t => !t.done).length;
    const selectedDate = ui.calendarSelectedDate || today;

    const header = h('div', { className: 'todo-cal-header' },
      h('div', { className: 'todo-cal-nav' },
        h('button', {
          type: 'button',
          className: 'btn btn-sm',
          title: 'Previous month',
          'aria-label': 'Previous month',
          text: '‹',
          onclick: () => shiftMonth(-1)
        }),
        h('span', { className: 'todo-cal-title', text: grid.label }),
        h('button', {
          type: 'button',
          className: 'btn btn-sm',
          title: 'Next month',
          'aria-label': 'Next month',
          text: '›',
          onclick: () => shiftMonth(1)
        }),
        h('button', {
          type: 'button',
          className: 'btn btn-sm',
          text: 'Today',
          onclick: jumpToday
        })
      ),
      undatedActiveCount ? h('button', {
        type: 'button',
        className: 'todo-cal-undated-btn',
        title: 'View tasks without a due date',
        text: `${undatedActiveCount} undated`,
        onclick: () => store.update(s => { s.settings.todoView = 'active'; }, ['todos'])
      }) : null
    );

    const gridEl = h('div', { className: 'todo-cal-grid', role: 'grid', 'aria-label': grid.label });
    M.WEEKDAY_SHORT.forEach(dow => {
      gridEl.appendChild(h('div', { className: 'todo-cal-dow', role: 'columnheader', text: dow }));
    });

    grid.cells.forEach(cell => {
      const dayItems = byDate.get(cell.iso) || [];
      const activeItems = M.sortTodos(dayItems.filter(t => !t.done), sort);
      const doneItems = dayItems.filter(t => t.done);
      const ordered = [...activeItems, ...doneItems];
      const maxPills = 3;
      const visible = ordered.slice(0, maxPills);
      const overflow = ordered.length - visible.length;

      const cellEl = h('div', {
        role: 'gridcell',
        tabIndex: 0,
        'aria-selected': String(cell.iso === selectedDate),
        className: [
          'todo-cal-cell',
          cell.inMonth ? '' : 'is-other-month',
          cell.iso === today ? 'is-today' : '',
          cell.iso === selectedDate ? 'is-selected' : '',
          ordered.length ? 'has-tasks' : ''
        ].filter(Boolean).join(' '),
        onclick: () => {
          ui.calendarSelectedDate = cell.iso;
          if (!cell.inMonth) {
            const dt = M.parseISODate(cell.iso);
            if (dt) {
              ui.calendarYear = dt.getFullYear();
              ui.calendarMonth = dt.getMonth();
            }
          }
          onRenderList();
        },
        onkeydown: e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            cellEl.click();
          }
        }
      });

      cellEl.appendChild(h('div', { className: 'todo-cal-day-top' },
        h('span', { className: 'todo-cal-day-num', text: String(cell.day) }),
        activeItems.length ? h('span', { className: 'todo-cal-day-count', text: String(activeItems.length) }) : null
      ));

      if (visible.length) {
        const pills = h('div', { className: 'todo-cal-pills' });
        visible.forEach(todo => {
          const isOverdue = !todo.done && cell.iso < today;
          const priCls = todo.priority ? `p${todo.priority}` : '';
          pills.appendChild(h('button', {
            type: 'button',
            className: [
              'todo-cal-pill',
              todo.done ? 'done' : '',
              isOverdue ? 'overdue' : '',
              priCls ? `priority-${priCls}` : ''
            ].filter(Boolean).join(' '),
            title: todo.text,
            text: todo.text,
            onclick: e => {
              e.stopPropagation();
              ui.calendarSelectedDate = cell.iso;
              ui.expandedIds.add(todo.id);
              onRenderList();
            }
          }));
        });
        if (overflow > 0) {
          pills.appendChild(h('div', { className: 'todo-cal-more', text: `+${overflow} more` }));
        }
        cellEl.appendChild(pills);
      }

      gridEl.appendChild(cellEl);
    });

    const selectedItems = byDate.get(selectedDate) || [];
    const selectedActive = M.sortTodos(selectedItems.filter(t => !t.done), sort);
    const selectedDone = selectedItems.filter(t => t.done).sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));

    const dayPanel = h('div', { className: 'todo-cal-day-panel' },
      h('div', { className: 'todo-cal-day-header' },
        h('div', { className: 'todo-cal-day-heading' },
          h('span', { text: M.formatLongDate(selectedDate) }),
          selectedDate === today ? h('span', { className: 'todo-badge todo-badge-due status-today', text: 'Today' }) : null,
          h('span', { className: 'todo-cal-day-sub', text: `${selectedActive.length} active${selectedDone.length ? ` · ${selectedDone.length} done` : ''}` })
        ),
        h('button', {
          type: 'button',
          className: 'btn btn-sm',
          text: '+ Add for day',
          onclick: () => onAddForDay(selectedDate)
        })
      )
    );

    if (!selectedActive.length && !selectedDone.length) {
      dayPanel.appendChild(h('div', { className: 'todo-empty', text: 'No tasks due on this day.' }));
    } else {
      if (selectedActive.length) {
        const ul = h('ul', { className: 'todo-list' });
        selectedActive.forEach(todo => ul.appendChild(buildTaskRow(todo, { today, pomoMap, pomoState, allowDrag: false, visibleActive: selectedActive })));
        dayPanel.appendChild(ul);
      }
      if (selectedDone.length) {
        const doneUl = h('ul', { className: 'todo-list todo-completed-list todo-cal-done-list' });
        selectedDone.forEach(todo => doneUl.appendChild(buildTaskRow(todo, { today, pomoMap, pomoState, allowDrag: false, visibleActive: [] })));
        dayPanel.appendChild(doneUl);
      }
    }

    return h('div', { className: 'todo-calendar' }, header, gridEl, dayPanel);
  }

  HB.todosCalendar = { render };
})();
