/* Todos workspace tool — NLP quick-add, smart views, subtasks/notes drawer, drag-reorder, and Pomodoro sync. */
(function () {
  const HB = window.HB;
  const { h, clear, uid, toast, $$ } = HB.dom;
  const M = HB.todosModel;

  function renderLinkedText(text) {
    const str = String(text || '');
    const regex = /(https?:\/\/[^\s<>()]+)/gi;
    const parts = [];
    let last = 0;
    let match;
    while ((match = regex.exec(str)) !== null) {
      if (match.index > last) parts.push(document.createTextNode(str.slice(last, match.index)));
      const url = match[1].replace(/[.,;!?]+$/, '');
      const trailing = match[1].slice(url.length);
      parts.push(h('a', {
        href: url,
        target: '_blank',
        rel: 'noopener noreferrer',
        class: 'todo-inline-link',
        text: url,
        onclick: e => e.stopPropagation()
      }));
      if (trailing) parts.push(document.createTextNode(trailing));
      last = match.index + match[1].length;
    }
    if (last < str.length) parts.push(document.createTextNode(str.slice(last)));
    return parts;
  }

  function formatMinutes(seconds) {
    const mins = Math.round((Number(seconds) || 0) / 60);
    if (!mins) return '0m';
    const hrs = Math.floor(mins / 60);
    return hrs ? `${hrs}h ${mins % 60}m` : `${mins}m`;
  }

  HB.tools.register({
    id: 'todos',
    title: 'Todos',
    icon: '☑',
    group: 'productivity',

    render(root, ctx) {
      const { store } = ctx;
      const settingsOf = () => store.state.settings;
      const todosOf = () => settingsOf().todos;
      const profilesOf = () => store.state.profiles || [];

      const initialNow = new Date();
      const ui = {
        expandedIds: new Set(),
        editingId: null,
        focusSubtaskTodoId: null,
        boardFilter: 'all',
        tagFilter: '',
        search: '',
        calendarYear: initialNow.getFullYear(),
        calendarMonth: initialNow.getMonth(),
        calendarSelectedDate: M.todayISO(initialNow),
        draft: {
          myDay: false,
          priority: 0,
          dueDate: '',
          recurrence: '',
          boardId: '',
          pomoTarget: 0,
          suppressed: []
        }
      };

      /* ---------------- Composer & Pickers ---------------- */

      const quickInput = h('input', {
        type: 'text',
        id: 'todoQuickInput',
        class: 'todo-quick-input',
        placeholder: 'Add a task… try "Ship release tomorrow !1 #dev @Work ~2p weekly"',
        autocomplete: 'off',
        oninput: () => renderPreviewChips(),
        onkeydown: e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            addTask();
          } else if (e.key === 'Escape') {
            quickInput.value = '';
            resetDraft();
            quickInput.blur();
          }
        }
      });

      const chipBar = h('div', { class: 'todo-chip-bar', hidden: true });
      const btnMyDay = h('button', {
        type: 'button',
        class: 'todo-pick-btn',
        title: 'Add to My Day (Today)',
        text: '☀ My Day',
        onclick: () => { ui.draft.myDay = !ui.draft.myDay; syncComposerPickers(); renderPreviewChips(); }
      });
      const selPriority = h('select', {
        class: 'todo-pick-select',
        title: 'Priority',
        'aria-label': 'Task priority',
        onchange: () => { ui.draft.priority = Number(selPriority.value) || 0; renderPreviewChips(); }
      },
        h('option', { value: '0', text: '⚑ Priority' }),
        h('option', { value: '1', text: '⚑ P1 High' }),
        h('option', { value: '2', text: '⚑ P2 Medium' }),
        h('option', { value: '3', text: '⚑ P3 Low' })
      );
      const inpDue = h('input', {
        type: 'date',
        class: 'todo-pick-date',
        title: 'Due date',
        'aria-label': 'Task due date',
        onchange: () => { ui.draft.dueDate = inpDue.value; renderPreviewChips(); }
      });
      const selRecur = h('select', {
        class: 'todo-pick-select',
        title: 'Repeat',
        'aria-label': 'Task recurrence',
        onchange: () => { ui.draft.recurrence = selRecur.value; renderPreviewChips(); }
      },
        ...HB.constants.TODO_RECURRENCE.map(r => h('option', { value: r.value, text: r.value ? `↻ ${r.label}` : '↻ Repeat' }))
      );
      const selBoard = h('select', {
        class: 'todo-pick-select',
        title: 'Link to Board',
        'aria-label': 'Link task to board',
        onchange: () => { ui.draft.boardId = selBoard.value; renderPreviewChips(); }
      });
      const inpPomo = h('input', {
        type: 'number',
        class: 'todo-pick-num',
        min: 0,
        max: 20,
        value: '',
        placeholder: '🍅 Est',
        title: 'Estimated Pomodoro sessions',
        'aria-label': 'Estimated Pomodoro sessions',
        onchange: () => { ui.draft.pomoTarget = Math.max(0, Math.min(20, Math.floor(Number(inpPomo.value) || 0))); renderPreviewChips(); }
      });

      function populateBoardSelect(selectEl, includeEmptyLabel = '⌂ Board') {
        const current = selectEl.value;
        clear(selectEl);
        selectEl.appendChild(h('option', { value: '', text: includeEmptyLabel }));
        profilesOf().forEach(p => {
          selectEl.appendChild(h('option', { value: p.id, text: `${p.emoji ? p.emoji + ' ' : ''}${p.name}` }));
        });
        selectEl.value = profilesOf().some(p => p.id === current) ? current : '';
      }

      function syncComposerPickers() {
        btnMyDay.classList.toggle('active', ui.draft.myDay);
        selPriority.value = String(ui.draft.priority || 0);
        inpDue.value = ui.draft.dueDate || '';
        selRecur.value = ui.draft.recurrence || '';
        selBoard.value = ui.draft.boardId || '';
        inpPomo.value = ui.draft.pomoTarget ? String(ui.draft.pomoTarget) : '';
      }

      function resetDraft() {
        ui.draft = { myDay: false, priority: 0, dueDate: '', recurrence: '', boardId: '', pomoTarget: 0, suppressed: [] };
        syncComposerPickers();
        renderPreviewChips();
      }

      function renderPreviewChips() {
        clear(chipBar);
        const raw = quickInput.value.trim();
        if (!raw) {
          chipBar.hidden = true;
          return;
        }
        const parsed = M.parseQuickAdd(raw, {
          profiles: profilesOf(),
          today: M.todayISO(),
          suppressed: ui.draft.suppressed
        });
        if (!parsed.chips.length) {
          chipBar.hidden = true;
          return;
        }
        chipBar.hidden = false;
        parsed.chips.forEach(chip => {
          chipBar.appendChild(h('span', { class: `todo-nlp-chip kind-${chip.kind}` },
            h('span', { text: chip.label }),
            h('button', {
              type: 'button',
              class: 'todo-chip-x',
              title: 'Keep as literal text',
              'aria-label': `Ignore ${chip.label}`,
              text: '✕',
              onclick: () => {
                ui.draft.suppressed.push(chip.key);
                renderPreviewChips();
              }
            })
          ));
        });
      }

      function addTask() {
        const raw = quickInput.value.trim();
        if (!raw) return;
        const today = M.todayISO();
        const parsed = M.parseQuickAdd(raw, {
          profiles: profilesOf(),
          today,
          suppressed: ui.draft.suppressed
        });
        const activeView = settingsOf().todoView || 'active';
        const myDay = ui.draft.myDay || parsed.myDay || (activeView === 'today' && !parsed.dueDate && !ui.draft.dueDate);
        const dueDate = ui.draft.dueDate || parsed.dueDate || (activeView === 'calendar' ? ui.calendarSelectedDate : '') || '';
        const priority = ui.draft.priority || parsed.priority || 0;
        const recurrence = ui.draft.recurrence || parsed.recurrence || '';
        const boardId = ui.draft.boardId || parsed.boardId || (ui.boardFilter !== 'all' && ui.boardFilter !== 'unassigned'
          ? (ui.boardFilter === 'current' ? settingsOf().activeProfileId : ui.boardFilter)
          : '');
        const pomoTarget = ui.draft.pomoTarget || parsed.pomoTarget || 0;
        const tags = [...parsed.tags];
        if (ui.tagFilter && !tags.includes(ui.tagFilter)) tags.push(ui.tagFilter);

        const newTodo = store.normalizeTodo({
          id: uid('todo'),
          text: parsed.text,
          done: false,
          createdAt: Date.now(),
          priority,
          dueDate,
          myDayDate: myDay ? today : '',
          recurrence,
          tags,
          boardId,
          pomoTarget
        });

        quickInput.value = '';
        resetDraft();
        store.update(s => { s.settings.todos.unshift(newTodo); }, ['todos']);
        quickInput.focus();
      }

      /* ---------------- Mutations & Undo ---------------- */

      function toggleTodo(id, nextDone) {
        const today = M.todayISO();
        const current = todosOf().find(t => t.id === id);
        if (!current) return;

        const result = M.applyToggleDone(current, nextDone, today);
        store.update(s => {
          const idx = s.settings.todos.findIndex(t => t.id === id);
          if (idx !== -1) s.settings.todos[idx] = result.nextTodo;
        }, ['todos']);

        if (result.advanced) {
          const desc = M.describeDue(result.nextDueDate, today);
          toast(`Completed · Next due ${desc ? desc.label : result.nextDueDate}`, {
            label: 'Undo',
            onClick: () => {
              store.update(s => {
                const idx = s.settings.todos.findIndex(t => t.id === id);
                if (idx !== -1) s.settings.todos[idx] = result.previousSnapshot;
              }, ['todos']);
            }
          });
        }
      }

      function deleteTodo(id) {
        const list = todosOf();
        const idx = list.findIndex(t => t.id === id);
        if (idx === -1) return;
        const snapshot = {
          ...list[idx],
          tags: [...(list[idx].tags || [])],
          subtasks: (list[idx].subtasks || []).map(s => ({ ...s }))
        };
        ui.expandedIds.delete(id);
        store.update(s => {
          s.settings.todos = s.settings.todos.filter(t => t.id !== id);
        }, ['todos']);

        toast(`Deleted "${snapshot.text}"`, {
          label: 'Undo',
          onClick: () => {
            store.update(s => {
              if (s.settings.todos.some(t => t.id === snapshot.id)) return;
              const insertAt = Math.min(idx, s.settings.todos.length);
              s.settings.todos.splice(insertAt, 0, snapshot);
            }, ['todos']);
          }
        });
      }

      function clearCompleted(filteredCompleted) {
        if (!filteredCompleted.length) return;
        const idsToRemove = new Set(filteredCompleted.map(t => t.id));
        const snapshots = todosOf()
          .map((todo, index) => ({ index, todo }))
          .filter(item => idsToRemove.has(item.todo.id));

        store.update(s => {
          s.settings.todos = s.settings.todos.filter(t => !idsToRemove.has(t.id));
        }, ['todos']);

        toast(`Cleared ${snapshots.length} completed task(s)`, {
          label: 'Undo',
          onClick: () => {
            store.update(s => {
              snapshots.forEach(({ index, todo }) => {
                if (s.settings.todos.some(t => t.id === todo.id)) return;
                s.settings.todos.splice(Math.min(index, s.settings.todos.length), 0, todo);
              });
            }, ['todos']);
          }
        });
      }

      function patchTodo(id, patcher) {
        store.update(s => {
          const target = s.settings.todos.find(t => t.id === id);
          if (target) patcher(target);
        }, ['todos']);
      }

      /* ---------------- Drag & Drop Reorder (Manual Sort) ---------------- */

      let drag = null;

      function beginRowDrag(event, row, todo) {
        if (event.button !== 0) return;
        const rect = row.getBoundingClientRect();
        drag = {
          todo,
          row,
          listEl: row.parentElement,
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          offsetX: event.clientX - rect.left,
          offsetY: event.clientY - rect.top,
          width: rect.width,
          height: rect.height,
          moved: false,
          placeholder: null
        };
      }

      function moveRowDrag(event) {
        if (!drag || event.pointerId !== drag.pointerId) return;
        const dy = event.clientY - drag.startY;
        const dx = event.clientX - drag.startX;
        if (!drag.moved) {
          if (Math.hypot(dx, dy) <= 5) return;
          drag.moved = true;
          const placeholder = h('li', { className: 'todo-placeholder' });
          placeholder.style.height = `${drag.height}px`;
          drag.placeholder = placeholder;
          drag.listEl.insertBefore(placeholder, drag.row);

          drag.row.classList.add('drag-floating');
          drag.row.style.width = `${drag.width}px`;
          drag.row.style.left = `${event.clientX - drag.offsetX}px`;
          drag.row.style.top = `${event.clientY - drag.offsetY}px`;
          document.body.appendChild(drag.row);
          document.body.classList.add('is-card-dragging');
        }

        drag.row.style.left = `${event.clientX - drag.offsetX}px`;
        drag.row.style.top = `${event.clientY - drag.offsetY}px`;

        const siblings = $$('.todo-item:not(.drag-floating)', drag.listEl);
        const next = siblings.find(el => {
          const r = el.getBoundingClientRect();
          return event.clientY < r.top + r.height / 2;
        });
        if (next) {
          if (drag.placeholder.nextElementSibling !== next) drag.listEl.insertBefore(drag.placeholder, next);
        } else {
          drag.listEl.appendChild(drag.placeholder);
        }
      }

      function endRowDrag(event) {
        if (!drag || (event.pointerId != null && event.pointerId !== drag.pointerId)) return;
        const finished = drag;
        drag = null;
        document.body.classList.remove('is-card-dragging');
        if (!finished.moved) return;

        const nextEl = finished.placeholder.nextElementSibling;
        const nextId = nextEl?.dataset?.id || null;
        if (finished.row.parentElement === document.body) finished.row.remove();
        if (finished.placeholder.parentElement) finished.placeholder.remove();

        if (nextId === finished.todo.id) return renderAll();

        store.update(s => {
          const list = s.settings.todos;
          const fromIdx = list.findIndex(t => t.id === finished.todo.id);
          if (fromIdx === -1) return;
          const [moved] = list.splice(fromIdx, 1);
          if (nextId) {
            const toIdx = list.findIndex(t => t.id === nextId);
            list.splice(toIdx >= 0 ? toIdx : list.length, 0, moved);
          } else {
            const firstDone = list.findIndex(t => t.done);
            list.splice(firstDone >= 0 ? firstDone : list.length, 0, moved);
          }
        }, ['todos']);
      }

      function nudgeRow(event, todo, visibleActive) {
        if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
        if ((settingsOf().todoSort || 'manual') !== 'manual') return;
        const idx = visibleActive.findIndex(t => t.id === todo.id);
        const targetIdx = idx + (event.key === 'ArrowUp' ? -1 : 1);
        if (idx === -1 || targetIdx < 0 || targetIdx >= visibleActive.length) return;
        event.preventDefault();
        const swapId = visibleActive[targetIdx].id;
        store.update(s => {
          const a = s.settings.todos.findIndex(t => t.id === todo.id);
          const b = s.settings.todos.findIndex(t => t.id === swapId);
          if (a !== -1 && b !== -1) {
            [s.settings.todos[a], s.settings.todos[b]] = [s.settings.todos[b], s.settings.todos[a]];
          }
        }, ['todos']);
        const el = listWrap.querySelector(`.todo-item[data-id="${todo.id}"]`);
        if (el) el.focus();
      }

      /* ---------------- Toolbar & Layout Containers ---------------- */

      const summaryBar = h('div', { class: 'todo-summary-bar' });
      const viewTabsEl = h('div', { class: 'todo-view-tabs', role: 'tablist', 'aria-label': 'Todo views' });
      const searchInput = h('input', {
        type: 'text',
        class: 'todo-search-input',
        placeholder: 'Filter tasks, #tags, notes…',
        'aria-label': 'Filter tasks',
        oninput: () => { ui.search = searchInput.value.trim(); renderList(); }
      });
      const filterBoardSel = h('select', {
        class: 'todo-filter-select',
        'aria-label': 'Filter by board',
        onchange: () => { ui.boardFilter = filterBoardSel.value; renderList(); }
      });
      const sortSel = h('select', {
        class: 'todo-filter-select',
        'aria-label': 'Sort tasks',
        onchange: () => { store.update(s => { s.settings.todoSort = sortSel.value; }, ['todos']); }
      },
        h('option', { value: 'manual', text: 'Sort: Manual' }),
        h('option', { value: 'priority', text: 'Sort: Priority' }),
        h('option', { value: 'dueDate', text: 'Sort: Due Date' }),
        h('option', { value: 'created', text: 'Sort: Newest' })
      );
      const tagStripEl = h('div', { class: 'todo-tag-strip', hidden: true });
      const listWrap = h('div', { class: 'todo-list-wrap' });

      function populateFilterBoardSelect() {
        const current = ui.boardFilter;
        clear(filterBoardSel);
        filterBoardSel.append(
          h('option', { value: 'all', text: 'Board: All' }),
          h('option', { value: 'current', text: 'Board: Current' }),
          h('option', { value: 'unassigned', text: 'Board: Unassigned' })
        );
        profilesOf().forEach(p => {
          filterBoardSel.appendChild(h('option', { value: p.id, text: `${p.emoji ? p.emoji + ' ' : ''}${p.name}` }));
        });
        filterBoardSel.value = current;
      }

      /* ---------------- Render Helpers ---------------- */

      function renderSummary(counts, today) {
        clear(summaryBar);
        const history = settingsOf().pomoHistory || [];
        const now = new Date();
        const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const todaySeconds = history
          .filter(item => Number(item.completedAt) >= dayStart)
          .reduce((sum, item) => sum + (Number(item.durationSeconds) || 0), 0);
        const completedToday = todosOf().filter(t => t.done && t.completedAt && t.completedAt >= dayStart).length;

        const stats = h('div', { class: 'todo-summary-stats' },
          h('span', { text: `${counts.active} active` }),
          counts.overdue ? h('span', { class: 'todo-stat-overdue', text: `${counts.overdue} overdue` }) : null,
          h('span', { text: `${completedToday} done today` }),
          todaySeconds ? h('span', { text: `🍅 ${formatMinutes(todaySeconds)} focused` }) : null
        );

        const nextFocusTask = todosOf().find(t => !t.done && (M.isMyDay(t, today) || (t.dueDate && t.dueDate <= today)))
          || todosOf().find(t => !t.done);

        summaryBar.append(
          stats,
          nextFocusTask && HB.pomodoro?.focusTask ? h('button', {
            type: 'button',
            class: 'btn btn-sm',
            title: `Start Pomodoro on "${nextFocusTask.text}"`,
            text: '🍅 Focus Next',
            onclick: () => HB.pomodoro.focusTask(nextFocusTask.id)
          }) : null
        );
      }

      function renderViewTabs(counts) {
        clear(viewTabsEl);
        const activeView = settingsOf().todoView || 'active';
        const defs = [
          { id: 'today', label: '☀ Today', count: counts.today },
          { id: 'active', label: '📥 Active', count: counts.active },
          { id: 'upcoming', label: '📅 Upcoming', count: counts.upcoming },
          { id: 'calendar', label: '🗓 Calendar', count: null },
          { id: 'all', label: '☰ All', count: null }
        ];
        defs.forEach(def => {
          viewTabsEl.appendChild(h('button', {
            type: 'button',
            role: 'tab',
            'aria-selected': String(activeView === def.id),
            className: `todo-view-tab${activeView === def.id ? ' active' : ''}`,
            onclick: () => store.update(s => { s.settings.todoView = def.id; }, ['todos'])
          },
            h('span', { text: def.label }),
            def.count !== null ? h('span', { class: 'todo-tab-count', text: String(def.count) }) : null
          ));
        });
      }

      function renderTagStrip() {
        const allTags = [...new Set(todosOf().flatMap(t => t.tags || []))].sort();
        clear(tagStripEl);
        if (!allTags.length) {
          tagStripEl.hidden = true;
          return;
        }
        tagStripEl.hidden = false;
        tagStripEl.appendChild(h('button', {
          type: 'button',
          className: `todo-tag-pill${!ui.tagFilter ? ' active' : ''}`,
          text: 'All tags',
          onclick: () => { ui.tagFilter = ''; renderList(); }
        }));
        allTags.forEach(tag => {
          tagStripEl.appendChild(h('button', {
            type: 'button',
            className: `todo-tag-pill${ui.tagFilter === tag ? ' active' : ''}`,
            text: `#${tag}`,
            onclick: () => {
              ui.tagFilter = ui.tagFilter === tag ? '' : tag;
              renderList();
            }
          }));
        });
      }

      function buildTaskRow(todo, { today, pomoMap, pomoState, allowDrag, visibleActive }) {
        const isExpanded = ui.expandedIds.has(todo.id);
        const isEditing = ui.editingId === todo.id;
        const isFocusing = pomoState.inFocusSession && pomoState.activeTaskId === todo.id;
        const myDay = M.isMyDay(todo, today);
        const dueDesc = !todo.done ? M.describeDue(todo.dueDate, today) : null;
        const board = todo.boardId ? profilesOf().find(p => p.id === todo.boardId) : null;
        const pomoStats = pomoMap.get(String(todo.id));
        const subtasks = todo.subtasks || [];
        const subDone = subtasks.filter(s => s.done).length;
        const priCls = todo.priority ? `p${todo.priority}` : '';

        const row = h('li', {
          className: [
            'todo-item',
            todo.done ? 'done' : '',
            priCls ? `priority-${priCls}` : '',
            isFocusing ? 'is-focusing' : '',
            isExpanded ? 'is-expanded' : ''
          ].filter(Boolean).join(' '),
          tabIndex: 0,
          dataset: { id: todo.id },
          onkeydown: e => {
            if (e.target !== row) return;
            nudgeRow(e, todo, visibleActive);
          }
        });

        const dragHandle = allowDrag && !todo.done
          ? h('span', {
              className: 'todo-drag-handle',
              title: 'Drag to reorder (or Alt+↑/↓)',
              'aria-hidden': 'true',
              text: '⋮⋮',
              onpointerdown: e => beginRowDrag(e, row, todo)
            })
          : null;

        const checkbox = h('input', {
          type: 'checkbox',
          className: `todo-check ${priCls}`.trim(),
          checked: !!todo.done,
          'aria-label': `Mark "${todo.text}" ${todo.done ? 'incomplete' : 'complete'}`,
          onchange: e => toggleTodo(todo.id, e.target.checked)
        });

        let titleEl;
        if (isEditing) {
          const editInput = h('input', {
            type: 'text',
            className: 'todo-inline-edit',
            value: todo.text,
            onkeydown: e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                const val = editInput.value.trim();
                ui.editingId = null;
                if (val && val !== todo.text) patchTodo(todo.id, t => { t.text = val; });
                else renderList();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                ui.editingId = null;
                renderList();
              }
            },
            onblur: () => {
              if (ui.editingId !== todo.id) return;
              const val = editInput.value.trim();
              ui.editingId = null;
              if (val && val !== todo.text) patchTodo(todo.id, t => { t.text = val; });
              else renderList();
            }
          });
          setTimeout(() => { editInput.focus(); editInput.select(); }, 0);
          titleEl = editInput;
        } else {
          titleEl = h('span', {
            className: 'todo-text',
            title: 'Click to edit',
            onclick: () => { ui.editingId = todo.id; renderList(); }
          }, ...renderLinkedText(todo.text));
        }

        const meta = h('div', { className: 'todo-meta' });
        if (isFocusing) meta.appendChild(h('span', { className: 'todo-badge todo-badge-focusing', text: '🍅 Focusing' }));
        if (todo.priority) {
          const pInfo = HB.constants.TODO_PRIORITIES[todo.priority];
          if (pInfo) meta.appendChild(h('span', { className: `todo-badge todo-badge-${pInfo.cls}`, text: pInfo.short }));
        }
        if (dueDesc) {
          meta.appendChild(h('span', { className: `todo-badge todo-badge-due status-${dueDesc.status}`, text: `📅 ${dueDesc.label}` }));
        }
        if (todo.recurrence) {
          meta.appendChild(h('span', { className: 'todo-badge', text: `↻ ${todo.recurrence}` }));
        }
        if (subtasks.length) {
          meta.appendChild(h('span', {
            className: `todo-badge${subDone === subtasks.length ? ' is-complete' : ''}`,
            text: `☑ ${subDone}/${subtasks.length}`
          }));
        }
        if (todo.notes && todo.notes.trim()) {
          meta.appendChild(h('span', { className: 'todo-badge', title: 'Has notes', text: '📝' }));
        }
        if (board) {
          meta.appendChild(h('span', {
            className: 'todo-badge todo-badge-board',
            style: board.color ? { borderColor: board.color } : undefined,
            text: `${board.emoji ? board.emoji + ' ' : ''}${board.name}`
          }));
        }
        (todo.tags || []).forEach(tag => {
          meta.appendChild(h('button', {
            type: 'button',
            className: 'todo-badge todo-badge-tag',
            text: `#${tag}`,
            onclick: e => {
              e.stopPropagation();
              ui.tagFilter = ui.tagFilter === tag ? '' : tag;
              renderList();
            }
          }));
        });
        if (pomoStats || todo.pomoTarget) {
          const sessions = pomoStats ? pomoStats.sessions : 0;
          const countLabel = todo.pomoTarget ? `${sessions}/${todo.pomoTarget}` : String(sessions);
          const timePart = pomoStats && pomoStats.totalSeconds ? ` · ${formatMinutes(pomoStats.totalSeconds)}` : '';
          meta.appendChild(h('span', { className: 'todo-badge todo-badge-pomo', text: `🍅 ${countLabel}${timePart}` }));
        }

        const actions = h('div', { className: 'todo-row-actions' },
          !todo.done ? h('button', {
            type: 'button',
            className: `icon-btn todo-act-btn${myDay ? ' active' : ''}`,
            title: myDay ? 'Remove from My Day' : 'Add to My Day',
            'aria-label': myDay ? 'Remove from My Day' : 'Add to My Day',
            text: '☀',
            onclick: () => patchTodo(todo.id, t => { t.myDayDate = myDay ? '' : today; })
          }) : null,
          !todo.done && HB.pomodoro?.focusTask ? h('button', {
            type: 'button',
            className: `icon-btn todo-act-btn${isFocusing ? ' active' : ''}`,
            title: isFocusing ? 'Focusing now' : 'Start Pomodoro on this task',
            'aria-label': `Focus on ${todo.text}`,
            text: '▶',
            onclick: () => HB.pomodoro.focusTask(todo.id)
          }) : null,
          h('button', {
            type: 'button',
            className: `icon-btn todo-act-btn${isExpanded ? ' active' : ''}`,
            title: isExpanded ? 'Hide details' : 'Notes, subtasks & details',
            'aria-label': 'Toggle task details',
            text: isExpanded ? '▴' : '▾',
            onclick: () => {
              if (isExpanded) ui.expandedIds.delete(todo.id);
              else ui.expandedIds.add(todo.id);
              renderList();
            }
          }),
          h('button', {
            type: 'button',
            className: 'icon-btn todo-act-btn danger',
            title: 'Delete task',
            'aria-label': `Delete ${todo.text}`,
            text: '✕',
            onclick: () => deleteTodo(todo.id)
          })
        );

        const mainRow = h('div', { className: 'todo-main-row' },
          dragHandle,
          checkbox,
          h('div', { className: 'todo-content' },
            h('div', { className: 'todo-title-line' }, titleEl),
            meta.childNodes.length ? meta : null
          ),
          actions
        );

        row.appendChild(mainRow);
        if (isExpanded) row.appendChild(buildDetailsDrawer(todo));
        return row;
      }

      function buildDetailsDrawer(todo) {
        const noteUrls = M.extractUrls(todo.notes);
        const notesArea = h('textarea', {
          className: 'todo-notes-area',
          placeholder: 'Add notes, links, or context…',
          value: todo.notes || '',
          onchange: () => patchTodo(todo.id, t => { t.notes = notesArea.value; })
        });

        const drawerPriority = h('select', {
          className: 'form-control todo-detail-control',
          onchange: () => patchTodo(todo.id, t => { t.priority = Number(drawerPriority.value) || 0; })
        },
          h('option', { value: '0', text: 'None' }),
          h('option', { value: '1', text: 'P1 · High' }),
          h('option', { value: '2', text: 'P2 · Medium' }),
          h('option', { value: '3', text: 'P3 · Low' })
        );
        drawerPriority.value = String(todo.priority || 0);

        const drawerDue = h('input', {
          type: 'date',
          className: 'form-control todo-detail-control',
          value: todo.dueDate || '',
          onchange: () => patchTodo(todo.id, t => { t.dueDate = drawerDue.value; })
        });

        const drawerRecur = h('select', {
          className: 'form-control todo-detail-control',
          onchange: () => patchTodo(todo.id, t => { t.recurrence = drawerRecur.value; })
        }, ...HB.constants.TODO_RECURRENCE.map(r => h('option', { value: r.value, text: r.label })));
        drawerRecur.value = todo.recurrence || '';

        const drawerBoard = h('select', {
          className: 'form-control todo-detail-control',
          onchange: () => patchTodo(todo.id, t => { t.boardId = drawerBoard.value; })
        });
        populateBoardSelect(drawerBoard, 'Unassigned');
        drawerBoard.value = todo.boardId || '';

        const drawerTags = h('input', {
          type: 'text',
          className: 'form-control todo-detail-control',
          placeholder: 'dev, urgent',
          value: (todo.tags || []).join(', '),
          onchange: () => {
            const nextTags = [...new Set(
              drawerTags.value
                .split(/[,\s]+/)
                .map(t => t.replace(/^#/, '').toLowerCase().trim())
                .filter(Boolean)
            )];
            patchTodo(todo.id, t => { t.tags = nextTags; });
          }
        });

        const drawerPomo = h('input', {
          type: 'number',
          className: 'form-control todo-detail-control',
          min: 0,
          max: 20,
          value: String(todo.pomoTarget || 0),
          onchange: () => patchTodo(todo.id, t => {
            t.pomoTarget = Math.max(0, Math.min(20, Math.floor(Number(drawerPomo.value) || 0)));
          })
        });

        const subtasks = todo.subtasks || [];
        const subList = h('ul', { className: 'todo-subtasks-list' });
        subtasks.forEach(sub => {
          subList.appendChild(h('li', { className: `todo-subtask-item${sub.done ? ' done' : ''}` },
            h('label', null,
              h('input', {
                type: 'checkbox',
                checked: !!sub.done,
                onchange: e => patchTodo(todo.id, t => {
                  const target = t.subtasks.find(s => s.id === sub.id);
                  if (target) target.done = e.target.checked;
                })
              }),
              h('span', { text: sub.text })
            ),
            h('button', {
              type: 'button',
              className: 'icon-btn',
              title: 'Remove subtask',
              text: '✕',
              onclick: () => patchTodo(todo.id, t => {
                t.subtasks = t.subtasks.filter(s => s.id !== sub.id);
              })
            })
          ));
        });

        const subInput = h('input', {
          type: 'text',
          className: 'form-control todo-subtask-input',
          placeholder: 'Add a subtask and press Enter…',
          onkeydown: e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              const text = subInput.value.trim();
              if (!text) return;
              ui.focusSubtaskTodoId = todo.id;
              patchTodo(todo.id, t => {
                t.subtasks.push({ id: uid('sub'), text, done: false });
              });
            }
          }
        });
        if (ui.focusSubtaskTodoId === todo.id) {
          ui.focusSubtaskTodoId = null;
          setTimeout(() => subInput.focus(), 0);
        }

        return h('div', { className: 'todo-drawer' },
          h('div', { className: 'todo-drawer-grid' },
            h('label', { className: 'todo-drawer-field' }, h('span', { text: 'Priority' }), drawerPriority),
            h('label', { className: 'todo-drawer-field' }, h('span', { text: 'Due Date' }), drawerDue),
            h('label', { className: 'todo-drawer-field' }, h('span', { text: 'Repeat' }), drawerRecur),
            h('label', { className: 'todo-drawer-field' }, h('span', { text: 'Board' }), drawerBoard),
            h('label', { className: 'todo-drawer-field' }, h('span', { text: 'Tags' }), drawerTags),
            h('label', { className: 'todo-drawer-field' }, h('span', { text: 'Pomodoro Est.' }), drawerPomo)
          ),
          h('div', { className: 'todo-drawer-section' },
            h('div', { className: 'todo-drawer-label', text: 'Notes' }),
            notesArea,
            noteUrls.length ? h('div', { className: 'todo-note-links' },
              noteUrls.map(url => h('a', {
                href: url,
                target: '_blank',
                rel: 'noopener noreferrer',
                className: 'todo-note-link',
                text: `↗ ${url}`
              }))
            ) : null
          ),
          h('div', { className: 'todo-drawer-section' },
            h('div', { className: 'todo-drawer-label', text: `Subtasks (${subtasks.filter(s => s.done).length}/${subtasks.length})` }),
            subtasks.length ? subList : null,
            subInput
          )
        );
      }

      function shiftCalendarMonth(delta) {
        const dt = new Date(ui.calendarYear, ui.calendarMonth + delta, 1);
        ui.calendarYear = dt.getFullYear();
        ui.calendarMonth = dt.getMonth();
        renderList();
      }

      function jumpCalendarToday(today) {
        const dt = M.parseISODate(today) || new Date();
        ui.calendarYear = dt.getFullYear();
        ui.calendarMonth = dt.getMonth();
        ui.calendarSelectedDate = today;
        renderList();
      }

      function renderCalendarView(filteredTodos, { today, pomoMap, pomoState, sort }) {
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
              onclick: () => shiftCalendarMonth(-1)
            }),
            h('span', { className: 'todo-cal-title', text: grid.label }),
            h('button', {
              type: 'button',
              className: 'btn btn-sm',
              title: 'Next month',
              'aria-label': 'Next month',
              text: '›',
              onclick: () => shiftCalendarMonth(1)
            }),
            h('button', {
              type: 'button',
              className: 'btn btn-sm',
              text: 'Today',
              onclick: () => jumpCalendarToday(today)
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
              renderList();
            },
            onkeydown: e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                cellEl.click();
              }
            }
          });

          const dayTop = h('div', { className: 'todo-cal-day-top' },
            h('span', { className: 'todo-cal-day-num', text: String(cell.day) }),
            activeItems.length ? h('span', { className: 'todo-cal-day-count', text: String(activeItems.length) }) : null
          );
          cellEl.appendChild(dayTop);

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
                  renderList();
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
              onclick: () => {
                ui.draft.dueDate = selectedDate;
                syncComposerPickers();
                quickInput.focus();
              }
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

        listWrap.appendChild(h('div', { className: 'todo-calendar' }, header, gridEl, dayPanel));
      }

      function renderList() {
        const s = settingsOf();
        const today = M.todayISO();
        const view = s.todoView || 'active';
        const sort = s.todoSort || 'manual';
        sortSel.value = sort;

        const result = M.queryTodos(todosOf(), {
          view,
          sort,
          today,
          boardFilter: ui.boardFilter,
          activeProfileId: s.activeProfileId,
          tagFilter: ui.tagFilter,
          search: ui.search
        });

        ctx.setBadge?.(result.counts.active ? String(result.counts.active) : '');
        renderSummary(result.counts, today);
        renderViewTabs(result.counts);
        renderTagStrip();

        clear(listWrap);
        const pomoMap = M.aggregatePomoByTask(s.pomoHistory || []);
        const pomoState = HB.pomodoro?.getState ? HB.pomodoro.getState() : { inFocusSession: false, activeTaskId: '' };

        if (view === 'calendar') {
          renderCalendarView(result.filtered, { today, pomoMap, pomoState, sort });
          return;
        }

        const allowDrag = sort === 'manual' && view !== 'upcoming' && !ui.search && !ui.tagFilter && ui.boardFilter === 'all';

        if (!result.active.length) {
          const emptyMsg = view === 'today'
            ? 'Nothing scheduled for Today. Star a task with ☀ or add a task due today.'
            : view === 'upcoming'
              ? 'No upcoming dated tasks. Add a due date like "tomorrow" or "next mon".'
              : (ui.search || ui.tagFilter || ui.boardFilter !== 'all')
                ? 'No tasks match your current filters.'
                : 'No active tasks. Add one above to get started.';
          listWrap.appendChild(h('div', { class: 'todo-empty', text: emptyMsg }));
        } else if (view === 'upcoming') {
          const buckets = new Map([['Tomorrow', []], ['Next 7 Days', []], ['Later', []]]);
          result.active.forEach(todo => buckets.get(M.upcomingBucket(todo.dueDate, today)).push(todo));
          buckets.forEach((items, label) => {
            if (!items.length) return;
            listWrap.appendChild(h('div', { class: 'todo-group-heading', text: `${label} (${items.length})` }));
            const ul = h('ul', { class: 'todo-list' });
            items.forEach(todo => ul.appendChild(buildTaskRow(todo, { today, pomoMap, pomoState, allowDrag: false, visibleActive: items })));
            listWrap.appendChild(ul);
          });
        } else {
          const ul = h('ul', { class: 'todo-list' });
          result.active.forEach(todo => ul.appendChild(buildTaskRow(todo, { today, pomoMap, pomoState, allowDrag, visibleActive: result.active })));
          listWrap.appendChild(ul);
        }

        if (result.completed.length) {
          const isOpen = !!s.todoCompletedOpen;
          const completedSection = h('div', { class: 'todo-completed-section' },
            h('div', { class: 'todo-completed-header' },
              h('button', {
                type: 'button',
                className: 'todo-completed-toggle',
                'aria-expanded': String(isOpen),
                text: `${isOpen ? '▾' : '▸'} Completed (${result.completed.length})`,
                onclick: () => store.update(st => { st.settings.todoCompletedOpen = !st.settings.todoCompletedOpen; }, ['todos'])
              }),
              h('button', {
                type: 'button',
                className: 'btn btn-sm',
                text: 'Clear Completed',
                onclick: () => clearCompleted(result.completed)
              })
            )
          );
          if (isOpen) {
            const doneUl = h('ul', { class: 'todo-list todo-completed-list' });
            result.completed.forEach(todo => doneUl.appendChild(buildTaskRow(todo, { today, pomoMap, pomoState, allowDrag: false, visibleActive: [] })));
            completedSection.appendChild(doneUl);
          }
          listWrap.appendChild(completedSection);
        }
      }

      function renderAll() {
        populateBoardSelect(selBoard, '⌂ Board');
        populateFilterBoardSelect();
        syncComposerPickers();
        renderPreviewChips();
        renderList();
      }

      root.append(
        summaryBar,
        h('div', { class: 'todo-composer' },
          h('div', { class: 'todo-input-row' },
            quickInput,
            h('button', { type: 'button', class: 'btn btn-primary btn-sm', text: 'Add', onclick: addTask })
          ),
          chipBar,
          h('div', { class: 'todo-pickers-row' },
            btnMyDay,
            selPriority,
            inpDue,
            selRecur,
            selBoard,
            inpPomo
          )
        ),
        h('div', { class: 'todo-controls-bar' },
          viewTabsEl,
          h('div', { class: 'todo-filters-row' },
            searchInput,
            filterBoardSel,
            sortSel
          )
        ),
        tagStripEl,
        listWrap
      );

      window.addEventListener('pointermove', moveRowDrag);
      window.addEventListener('pointerup', endRowDrag);
      window.addEventListener('pointercancel', endRowDrag);

      const unsubTodos = store.on('todos', renderAll);
      const unsubProfiles = store.on('profiles', renderAll);
      const unsubPomo = HB.events.on('pomo:change', renderList);
      renderAll();

      return () => {
        unsubTodos();
        unsubProfiles();
        unsubPomo();
        window.removeEventListener('pointermove', moveRowDrag);
        window.removeEventListener('pointerup', endRowDrag);
        window.removeEventListener('pointercancel', endRowDrag);
      };
    }
  });
})();
