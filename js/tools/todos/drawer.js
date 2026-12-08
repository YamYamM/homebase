/* todos/drawer.js — inline task details drawer (priority, due date, repeat, board, tags, notes, subtasks). */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, uid } = HB.dom;
  const M = HB.todosModel;

  function build(todo, { ui, profiles, patchTodo }) {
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
    HB.ui.populateBoardSelect(drawerBoard, {
      profiles,
      unassignedLabel: 'Unassigned',
      currentValue: todo.boardId || ''
    });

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

  HB.todosDrawer = { build };
})();
