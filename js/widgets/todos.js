/*
 * widgets/todos.js — live Todos checklist widget synced with HB.store.state.settings.todos.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, clear, uid } = HB.dom;

  const PRIO_COLOR = { 1: 'var(--danger)', 2: 'var(--warning)', 3: 'var(--accent)' };

  HB.widgets.register({
    type: 'todos',
    title: 'Todos',
    description: 'Live task checklist synced with your Todos tab.',
    icon: 'tab-todos',
    allowMultiple: true,
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    maxSize: { w: 8, h: 7 },
    presets: [
      { label: '4×4', w: 4, h: 4 },
      { label: '6×4', w: 6, h: 4 },
      { label: '4×6', w: 4, h: 6 }
    ],

    getHeader() {
      const open = (HB.store.state.settings.todos || []).filter(t => !t.done).length;
      return {
        title: 'Todos',
        meta: open ? `(${open})` : '',
        headerAction: {
          label: 'Open',
          title: 'Open full Todos tab',
          onClick: () => HB.store.setActiveTab('todos')
        }
      };
    },

    render(bodyEl) {
      const listEl = h('div', { class: 'widget-todo-list' });
      const input = h('input', {
        type: 'text',
        class: 'widget-inline-input',
        placeholder: 'Add a task and press Enter...',
        'aria-label': 'Add task'
      });

      function addQuickTodo() {
        const raw = input.value.trim();
        if (!raw) return;
        const parsed = HB.todosModel?.parseInput ? HB.todosModel.parseInput(raw) : { text: raw };
        const text = (parsed.text || raw).trim();
        if (!text) return;
        const item = HB.store.normalizeTodo({
          id: uid('todo'),
          text,
          done: false,
          createdAt: Date.now(),
          priority: parsed.priority || 0,
          dueDate: parsed.dueDate || '',
          tags: parsed.tags || [],
          recurrence: parsed.recurrence || ''
        });
        HB.store.update(s => { s.settings.todos.unshift(item); }, ['todos']);
        input.value = '';
      }

      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          addQuickTodo();
        }
      });

      const form = h('div', { class: 'widget-inline-form' },
        input,
        h('button', { type: 'button', class: 'btn btn-sm btn-primary', text: '+', title: 'Add task', onclick: addQuickTodo })
      );

      function renderList() {
        clear(listEl);
        const all = HB.store.state.settings.todos || [];
        const active = all.filter(t => !t.done);
        const sorted = [...active].sort((a, b) => {
          const pa = a.priority || 9;
          const pb = b.priority || 9;
          if (pa !== pb) return pa - pb;
          if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
          if (a.dueDate) return -1;
          if (b.dueDate) return 1;
          return (b.createdAt || 0) - (a.createdAt || 0);
        });

        if (!sorted.length) {
          listEl.appendChild(h('div', { class: 'widget-empty', text: 'All caught up! Add a task above.' }));
          return;
        }

        sorted.slice(0, 24).forEach(todo => {
          const chk = h('input', {
            type: 'checkbox',
            checked: false,
            onchange: () => {
              HB.store.update(s => {
                const target = s.settings.todos.find(t => t.id === todo.id);
                if (target) {
                  target.done = true;
                  target.completedAt = Date.now();
                }
              }, ['todos']);
            }
          });
          const prioDot = todo.priority && PRIO_COLOR[todo.priority]
            ? h('span', { class: 'widget-todo-prio', style: { background: PRIO_COLOR[todo.priority] }, title: `P${todo.priority}` })
            : null;
          listEl.appendChild(
            h('label', { class: 'widget-todo-row' },
              chk,
              prioDot,
              h('span', { class: 'widget-todo-text', text: todo.text }),
              todo.dueDate ? h('span', { class: 'widget-todo-due', text: todo.dueDate.slice(5) }) : null
            )
          );
        });
      }

      clear(bodyEl);
      bodyEl.append(form, listEl);
      renderList();

      const unsub = HB.store.on('todos', renderList);
      return () => { if (unsub) unsub(); };
    }
  });
})();
