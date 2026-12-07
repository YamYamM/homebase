/* Mini-Todos (also feeds the Pomodoro task picker through the 'todos' store topic) */
(function () {
  const HB = window.HB;
  const { h, clear, uid } = HB.dom;

  HB.tools.register({
    id: 'todos',
    title: 'Mini-Todos',
    icon: '☑',
    group: 'productivity',

    render(root, ctx) {
      const { store } = ctx;
      const todosOf = () => store.state.settings.todos;

      const input = h('input', {
        type: 'text',
        placeholder: 'Add a quick task and press Enter...',
        onkeydown: e => { if (e.key === 'Enter') add(); }
      });
      const list = h('ul', { class: 'todo-list' });

      function add() {
        const text = input.value.trim();
        if (!text) return;
        input.value = '';
        store.update(s => { s.settings.todos.push({ id: uid('todo'), text, done: false }); }, ['todos']);
      }

      function toggle(id, done) {
        store.update(s => { s.settings.todos.find(t => t.id === id).done = done; }, ['todos']);
      }

      function remove(id) {
        store.update(s => { s.settings.todos = s.settings.todos.filter(t => t.id !== id); }, ['todos']);
      }

      function renderList() {
        const todos = todosOf();
        ctx.setBadge(`${todos.filter(t => t.done).length}/${todos.length}`);
        clear(list);
        todos.forEach(todo => {
          list.appendChild(h('li', { class: `todo-item ${todo.done ? 'done' : ''}` },
            h('label', null,
              h('input', { type: 'checkbox', checked: !!todo.done, onchange: e => toggle(todo.id, e.target.checked) }),
              h('span', { text: todo.text })
            ),
            h('button', { type: 'button', class: 'icon-btn', text: '✕', onclick: () => remove(todo.id) })
          ));
        });
      }

      root.append(
        h('div', { class: 'todo-input-row' },
          input,
          h('button', { class: 'btn btn-primary btn-sm', text: 'Add', onclick: add }),
          h('button', {
            class: 'btn btn-sm',
            text: 'Clear Done',
            onclick: () => store.update(s => { s.settings.todos = s.settings.todos.filter(t => !t.done); }, ['todos'])
          })
        ),
        list
      );

      store.on('todos', renderList);
      renderList();
    }
  });
})();
