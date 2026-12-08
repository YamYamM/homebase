/* commandPalette.js — Cmd/Ctrl+K quick launcher for shortcuts, tools, categories, and actions. */
(function () {
  const HB = window.HB;
  const { h, byId, clear, modal } = HB.dom;
  const { normalizeUrl } = HB.url;

  let selectedIdx = 0;
  let currentItems = [];

  function buildItems(query) {
    const q = query.trim().toLowerCase();
    const { shortcuts, categories, settings, profiles = [] } = HB.store.state;
    const items = [];

    shortcuts.forEach(sc => {
      items.push({
        kind: 'Shortcut',
        title: sc.title,
        search: `${sc.title} ${sc.url} ${sc.desc || ''}`.toLowerCase(),
        run: () => {
          const target = sc.target === 'default' ? (settings.openNewTab ? '_blank' : '_self') : sc.target;
          window.open(normalizeUrl(sc.url), target, target === '_blank' ? 'noopener,noreferrer' : undefined);
        }
      });
    });

    HB.tools.list().forEach(tool => {
      items.push({
        kind: 'Tool',
        title: `${tool.icon} ${tool.title}`,
        search: `${tool.title} ${tool.label || ''} ${tool.group}`.toLowerCase(),
        run: () => HB.sidebar.openTool(tool.id)
      });
    });

    categories.filter(c => !c.hidden).forEach(cat => {
      items.push({
        kind: 'Category',
        title: `${cat.emoji ? cat.emoji + ' ' : ''}${cat.name}`,
        search: `category ${cat.name}`.toLowerCase(),
        run: () => HB.categories.setActive(cat.id)
      });
    });

    profiles.forEach(p => {
      if (p.id !== settings.activeProfileId) {
        items.push({
          kind: 'Board',
          title: `Switch to "${p.name}"`,
          search: `board profile switch ${p.name}`.toLowerCase(),
          run: () => HB.store.switchProfile(p.id)
        });
      }
    });

    const actions = [
      { title: 'Add New Shortcut', search: 'add shortcut new create', run: () => HB.shortcutModal.open() },
      { title: 'Open Todos / Add Task', search: 'open todos tasks quick add', run: () => { HB.store.setActiveTab('todos'); setTimeout(() => byId('todoQuickInput')?.focus(), 0); } },
      { title: 'Open Focus & History', search: 'open focus pomodoro stats history', run: () => HB.store.setActiveTab('pomodoro') },
      { title: 'Manage Boards', search: 'manage boards profiles tabs edit', run: () => HB.toolbar.openBoardManager() },
      { title: 'Manage Categories', search: 'manage categories edit', run: () => HB.categories.openManager() },
      { title: `Toggle Group by Category (${settings.groupByCategory ? 'On' : 'Off'})`, search: 'toggle group category', run: () => byId('btnToggleGroup').click() },
      { title: `Toggle Open Target (${settings.openNewTab ? 'New Tab' : 'Same Tab'})`, search: 'toggle open target tab', run: () => byId('btnToggleTarget').click() },
      { title: 'Export JSON Backup', search: 'export backup json', run: () => byId('btnExport').click() },
      { title: 'Refresh Missing Icons', search: 'refresh fetch icons', run: () => byId('btnRefreshIcons').click() }
    ];
    actions.forEach(a => items.push({ kind: 'Action', ...a }));

    const activeTodos = (settings.todos || []).filter(t => !t.done);
    activeTodos.forEach(todo => {
      const tagStr = (todo.tags || []).map(t => `#${t}`).join(' ');
      items.push({
        kind: 'Todo',
        title: `✓ Complete: ${todo.text}`,
        search: `todo task complete done ${todo.text} ${tagStr}`.toLowerCase(),
        run: () => {
          if (!HB.todosModel?.applyToggleDone) return;
          const today = HB.todosModel.todayISO();
          const result = HB.todosModel.applyToggleDone(todo, true, today);
          HB.store.update(s => {
            const idx = s.settings.todos.findIndex(t => t.id === todo.id);
            if (idx !== -1) s.settings.todos[idx] = result.nextTodo;
          }, ['todos']);
          HB.dom.toast(result.advanced ? `Completed · Next due ${result.nextDueDate}` : `Completed "${todo.text}"`);
        }
      });
      if (HB.pomodoro?.focusTask) {
        items.push({
          kind: 'Focus',
          title: `🍅 Focus: ${todo.text}`,
          search: `focus pomodoro todo task ${todo.text} ${tagStr}`.toLowerCase(),
          run: () => HB.pomodoro.focusTask(todo.id)
        });
      }
    });

    const filtered = q ? items.filter(it => it.search.includes(q)) : items.slice(0, 18);

    if (q) {
      const stripped = query.trim().replace(/^(?:todo|task)\s+/i, '').trim();
      if (stripped && HB.todosModel?.parseQuickAdd) {
        const today = HB.todosModel.todayISO();
        const parsed = HB.todosModel.parseQuickAdd(stripped, { profiles, today });
        const createItem = {
          kind: 'New Todo',
          title: `+ Add Todo: "${parsed.text}"`,
          search: q,
          run: () => {
            const newTodo = HB.store.normalizeTodo({
              id: HB.dom.uid('todo'),
              text: parsed.text,
              done: false,
              createdAt: Date.now(),
              priority: parsed.priority,
              dueDate: parsed.dueDate,
              myDayDate: parsed.myDay ? today : '',
              recurrence: parsed.recurrence,
              tags: parsed.tags,
              boardId: parsed.boardId,
              pomoTarget: parsed.pomoTarget
            });
            HB.store.update(s => { s.settings.todos.unshift(newTodo); }, ['todos']);
            HB.dom.toast(`Added "${newTodo.text}"`);
          }
        };
        if (/^(?:todo|task)\s+/i.test(query.trim()) || !filtered.length) filtered.unshift(createItem);
        else filtered.push(createItem);
      }
    }

    return filtered;
  }

  function renderList() {
    const list = clear(byId('cmdList'));
    currentItems = buildItems(byId('cmdInput').value);
    selectedIdx = Math.min(selectedIdx, Math.max(0, currentItems.length - 1));

    if (!currentItems.length) {
      list.appendChild(h('div', { class: 'status-text', style: 'padding:14px;text-align:center;', text: 'No matching commands or shortcuts' }));
      return;
    }

    currentItems.forEach((item, idx) => {
      const btn = h('button', {
        type: 'button',
        role: 'option',
        class: `cmd-item ${idx === selectedIdx ? 'selected' : ''}`,
        onclick: () => execute(idx)
      },
        h('div', { class: 'cmd-item-left' }, h('span', { class: 'cmd-item-title', text: item.title })),
        h('span', { class: 'cmd-item-kind', text: item.kind })
      );
      list.appendChild(btn);
    });
  }

  function execute(idx) {
    const item = currentItems[idx];
    if (!item) return;
    modal.close('commandPaletteModal');
    item.run();
  }

  function open() {
    const input = byId('cmdInput');
    input.value = '';
    selectedIdx = 0;
    renderList();
    modal.open('commandPaletteModal');
    input.focus();
  }

  function init() {
    const input = byId('cmdInput');
    input.addEventListener('input', () => { selectedIdx = 0; renderList(); });
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        selectedIdx = currentItems.length ? (selectedIdx + 1) % currentItems.length : 0;
        renderList();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        selectedIdx = currentItems.length ? (selectedIdx - 1 + currentItems.length) % currentItems.length : 0;
        renderList();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        execute(selectedIdx);
      }
    });
  }

  HB.commandPalette = { open };
  HB.app.register('commandPalette', init);
})();
