/* commandPalette.js — Cmd/Ctrl+K quick launcher for shortcuts, tools, categories, and actions. */
(function () {
  const HB = (window.HB = window.HB || {});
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
          const safeUrl = normalizeUrl(sc.url);
          if (!safeUrl) return;
          const target = sc.target === 'default' ? (settings.openNewTab ? '_blank' : '_self') : sc.target;
          window.open(safeUrl, target, target === '_blank' ? 'noopener,noreferrer' : undefined);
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
      { title: 'Open Alarms', search: 'open alarms reminders timer meeting', run: () => HB.store.setActiveTab('alarms') },
      { title: 'Manage Boards', search: 'manage boards profiles tabs edit', run: () => HB.boards?.openManager() },
      { title: 'Manage Categories', search: 'manage categories edit', run: () => HB.categories.openManager() },
      { title: `Toggle Group by Category (${settings.groupByCategory ? 'On' : 'Off'})`, search: 'toggle group category', run: () => HB.toolbar?.toggleGroup() },
      { title: `Toggle Open Target (${settings.openNewTab ? 'New Tab' : 'Same Tab'})`, search: 'toggle open target tab', run: () => HB.toolbar?.toggleTarget() },
      { title: 'Export JSON Backup', search: 'export backup json', run: () => HB.backup?.exportBackup() },
      { title: 'Refresh Missing Icons', search: 'refresh fetch icons', run: () => HB.toolbar?.refreshIcons() }
    ];
    actions.forEach(a => items.push({ kind: 'Action', ...a }));

    const activeTodos = (settings.todos || []).filter(t => !t.done);
    activeTodos.forEach(todo => {
      const tagStr = (todo.tags || []).map(t => `#${t}`).join(' ');
      items.push({
        kind: 'Todo',
        title: `✓ Complete: ${todo.text}`,
        search: `todo task complete done ${todo.text} ${tagStr}`.toLowerCase(),
        run: async () => {
          if (!HB.todos) await HB.tools.load('todos');
          if (HB.todos?.toggleDone(todo.id, true)) {
            HB.dom.toast(`Completed "${todo.text}"`);
          }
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
      if (stripped) {
        const createItem = {
          kind: 'New Todo',
          title: `+ Add Todo: "${stripped}"`,
          search: q,
          run: async () => {
            if (!HB.todos) await HB.tools.load('todos');
            const created = HB.todos?.addQuick(stripped);
            if (created) HB.dom.toast(`Added "${created.text}"`);
          }
        };
        if (/^(?:todo|task)\s+/i.test(query.trim()) || !filtered.length) filtered.unshift(createItem);
        else filtered.push(createItem);
      }
    }

    return filtered;
  }

  function updateSelection() {
    const list = byId('cmdList');
    if (!list) return;
    const buttons = list.querySelectorAll('.cmd-item');
    buttons.forEach((btn, idx) => {
      const isSelected = idx === selectedIdx;
      btn.classList.toggle('selected', isSelected);
      btn.setAttribute('aria-selected', String(isSelected));
      if (isSelected) btn.scrollIntoView({ block: 'nearest' });
    });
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
        'aria-selected': String(idx === selectedIdx),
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
    if (!input) return;
    input.addEventListener('input', () => { selectedIdx = 0; renderList(); });
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        selectedIdx = currentItems.length ? (selectedIdx + 1) % currentItems.length : 0;
        updateSelection();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        selectedIdx = currentItems.length ? (selectedIdx - 1 + currentItems.length) % currentItems.length : 0;
        updateSelection();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        execute(selectedIdx);
      }
    });
  }

  HB.commandPalette = { open };
  HB.app.register('commandPalette', init, { defer: true });
})();
