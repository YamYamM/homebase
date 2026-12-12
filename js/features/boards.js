/* boards.js — board & utility tab bar, tab reordering, and the "Manage Boards" modal. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, byId, clear, toast } = HB.dom;
  const state = () => HB.store.state;
  const PICKER_ID = 'boardPickerPopover';

  function contrastTextColor(hex) {
    const clean = (hex || '').replace('#', '');
    if (clean.length !== 6) return '';
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#0b1120' : '#ffffff';
  }

  let boardTabSizingApplied = false;

  function ensureBoardTabSizing(tabs) {
    if (boardTabSizingApplied) return;
    const probe = h('span', {
      className: 'board-tab-label',
      text: 'Personal',
      style: 'position:absolute;visibility:hidden;pointer-events:none;min-width:0;max-width:none;font-weight:600;'
    });
    tabs.appendChild(probe);
    const minW = Math.ceil(probe.getBoundingClientRect().width);
    probe.remove();
    if (minW > 0) {
      tabs.style.setProperty('--board-tab-min', `${minW}px`);
      tabs.style.setProperty('--board-tab-max', `${Math.ceil(minW * 1.2)}px`);
      boardTabSizingApplied = true;
    }
  }

  /* ---- Utility tabs (Notes, Todos, Focus) manual ordering ---- */
  let suppressTabClick = false;

  const utilityDragger = HB.ui.createListDrag({
    axis: 'x',
    threshold: 5,
    itemSelector: '.board-tab-utility',
    placeholderClass: 'board-tab-placeholder',
    draggingClass: 'drag-floating',
    bodyClass: 'is-card-dragging',
    getId: el => el.dataset.utilityTab,
    onCommit(orderedIds) {
      suppressTabClick = true;
      setTimeout(() => { suppressTabClick = false; }, 0);
      HB.store.setUtilityTabOrder(orderedIds);
    }
  });

  function moveUtilityTabBy(tabKey, delta) {
    const order = [...(state().settings.utilityTabOrder || HB.constants.UTILITY_TABS)];
    const idx = order.indexOf(tabKey);
    const targetIdx = idx + delta;
    if (idx === -1 || targetIdx < 0 || targetIdx >= order.length) return;
    [order[idx], order[targetIdx]] = [order[targetIdx], order[idx]];
    HB.store.setUtilityTabOrder(order);
    const el = document.querySelector(`.board-tab-utility[data-utility-tab="${tabKey}"]`);
    if (el) el.focus();
  }

  function utilityTab({ id, tabKey, emoji, label, badge, badgeVariant = '', active, onActivate }) {
    const tab = h('div', {
      id,
      className: `board-tab board-tab-utility${active ? ' active' : ''}`,
      role: 'tab',
      tabIndex: 0,
      'aria-selected': String(active),
      title: `${label} — drag or Shift+←/→ to reorder`,
      dataset: { utilityTab: tabKey },
      onclick: () => {
        if (suppressTabClick) return;
        onActivate();
      },
      onkeydown: e => {
        if (e.shiftKey && e.key === 'ArrowLeft') { e.preventDefault(); moveUtilityTabBy(tabKey, -1); return; }
        if (e.shiftKey && e.key === 'ArrowRight') { e.preventDefault(); moveUtilityTabBy(tabKey, 1); return; }
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onActivate(); }
      },
      onpointerdown: e => utilityDragger.start(e, tab, tab.parentElement)
    },
      h('span', { className: 'board-tab-emoji', 'aria-hidden': 'true', text: emoji }),
      h('span', { className: 'board-tab-label', text: label }),
      badge ? h('span', { className: `board-tab-badge${badgeVariant ? ' ' + badgeVariant : ''}`, text: badge }) : null
    );
    tab.draggable = false;
    return tab;
  }

  function renderProfiles() {
    utilityDragger.cancel();
    const tabs = byId('boardTabs');
    if (!tabs) return;
    const { profiles = [], settings } = state();
    const activeTab = settings.activeTab || 'board';
    const activeId = settings.activeProfileId || (profiles[0] && profiles[0].id) || '';
    const canDelete = profiles.length > 1;
    clear(tabs);
    ensureBoardTabSizing(tabs);

    profiles.forEach(p => {
      const isActive = activeTab === 'board' && p.id === activeId;
      const hasColor = Boolean(p.color);
      const tabStyle = hasColor
        ? { background: p.color, color: contrastTextColor(p.color) }
        : undefined;
      const tab = h('div', {
        className: `board-tab${isActive ? ' active' : ''}${hasColor ? ' has-color' : ''}`,
        role: 'tab',
        tabIndex: 0,
        'aria-selected': String(isActive),
        title: p.name,
        style: tabStyle,
        onclick: () => HB.store.switchProfile(p.id),
        onkeydown: e => {
          if (e.target !== tab) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            HB.store.switchProfile(p.id);
          }
        }
      },
        p.emoji && h('span', { className: 'board-tab-emoji', 'aria-hidden': 'true', text: p.emoji }),
        h('span', { className: 'board-tab-label', text: p.name }),
        canDelete && h('button', {
          type: 'button',
          className: 'board-tab-close',
          title: 'Delete board',
          'aria-label': `Delete ${p.name}`,
          text: '✕',
          onclick: e => { e.stopPropagation(); deleteProfile(p); }
        })
      );
      tabs.appendChild(tab);
    });

    tabs.appendChild(h('button', {
      type: 'button',
      className: 'board-tab-add',
      id: 'btnNewBoardTab',
      title: 'New Board',
      'aria-label': 'New Board',
      text: '+',
      onclick: createProfile
    }));

    const todos = settings.todos || [];
    const today = HB.date.todayISO();
    const activeTodos = todos.filter(t => !t.done);
    const overdueCount = activeTodos.filter(t => t.dueDate && t.dueDate < today).length;
    const todoBadge = activeTodos.length ? String(activeTodos.length) : (todos.length ? '✓' : '');
    const todoBadgeVariant = overdueCount > 0 ? 'is-danger' : (!activeTodos.length && todos.length ? 'is-done' : '');
    const notes = Array.isArray(settings.notes) ? settings.notes : [];
    const notesBadge = notes.length ? String(notes.length) : '';
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const pomoTodayCount = (settings.pomoHistory || []).filter(item => Number(item.completedAt) >= todayStart).length;
    const pomoBadge = pomoTodayCount ? String(pomoTodayCount) : '';
    const alarms = settings.alarms || [];
    const activeAlarmsCount = alarms.filter(a => a.enabled).length;
    const missedAlarmsCount = alarms.filter(a => Number.isFinite(a.missedAt) && a.missedAt > 0).length;
    const ringingCount = HB.alarms ? HB.alarms.getRinging().length : 0;
    const alarmBadge = ringingCount ? '!' : (missedAlarmsCount ? String(missedAlarmsCount) : (activeAlarmsCount ? String(activeAlarmsCount) : ''));
    const alarmBadgeVariant = (ringingCount || missedAlarmsCount) ? 'is-danger' : '';

    const utilityDefs = {
      notes: {
        id: 'tabNotes', tabKey: 'notes', emoji: '📝', label: 'Notes',
        badge: notesBadge, active: activeTab === 'notes',
        onActivate: () => HB.store.setActiveTab('notes')
      },
      todos: {
        id: 'tabTodos', tabKey: 'todos', emoji: '☑', label: 'Todos',
        badge: todoBadge, badgeVariant: todoBadgeVariant, active: activeTab === 'todos',
        onActivate: () => HB.store.setActiveTab('todos')
      },
      pomodoro: {
        id: 'tabPomodoro', tabKey: 'pomodoro', emoji: '🍅', label: 'Focus',
        badge: pomoBadge, active: activeTab === 'pomodoro',
        onActivate: () => HB.store.setActiveTab('pomodoro')
      },
      alarms: {
        id: 'tabAlarms', tabKey: 'alarms', emoji: '⏰', label: 'Alarms',
        badge: alarmBadge, badgeVariant: alarmBadgeVariant, active: activeTab === 'alarms',
        onActivate: () => HB.store.setActiveTab('alarms')
      }
    };
    const utilityOrder = settings.utilityTabOrder || HB.constants.UTILITY_TABS;
    tabs.appendChild(h('div', { className: 'board-tabs-right' },
      utilityOrder.map(key => utilityDefs[key] ? utilityTab(utilityDefs[key]) : null)
    ));
  }

  async function createProfile() {
    HB.toolbar?.closeCustomize();
    const rawName = await HB.dom.dialog({
      title: 'New Board',
      message: 'Enter a name for the new shortcut board (e.g. Work, Homelab):',
      input: { placeholder: 'Work' },
      buttons: [
        { label: 'Cancel', value: false },
        { label: 'Create Board', value: true, className: 'btn-primary' }
      ]
    });
    const name = typeof rawName === 'string' ? rawName.trim() : '';
    if (!name) return;
    const id = HB.store.addProfile(name);
    HB.store.switchProfile(id);
    toast(`Switched to "${name}"`);
  }

  async function deleteProfile(prof) {
    HB.toolbar?.closeCustomize();
    const { profiles = [], settings } = state();
    if (profiles.length <= 1) return toast('At least one board is required');
    const target = prof || profiles.find(p => p.id === settings.activeProfileId);
    if (!target) return;
    const ok = await HB.dom.dialog({
      title: `Delete "${target.name}"?`,
      message: 'This will permanently delete this board and its shortcuts.',
      buttons: [
        { label: 'Cancel', value: false },
        { label: 'Delete Board', value: true, className: 'btn-danger' }
      ]
    });
    if (!ok) return;
    HB.store.deleteProfile(target.id);
    toast('Board deleted');
  }

  /* ---- Manage Boards modal ---- */
  const newBoardDraft = { color: '', emoji: '' };
  const closePicker = () => HB.ui.closePicker(PICKER_ID);
  const openPicker = opts => HB.ui.openPicker({ popoverId: PICKER_ID, allowClearColor: true, ...opts });

  function applyBoardColorButton(btn, color) {
    if (!btn) return;
    btn.style.background = color || 'transparent';
    btn.style.borderStyle = color ? 'solid' : 'dashed';
  }

  function applyBoardEmojiButton(btn, emoji) {
    if (!btn) return;
    btn.textContent = emoji || '😀';
    btn.classList.toggle('empty', !emoji);
  }

  function syncNewBoardDraftUI() {
    applyBoardColorButton(byId('btnNewBoardColor'), newBoardDraft.color);
    applyBoardEmojiButton(byId('btnNewBoardEmoji'), newBoardDraft.emoji);
  }

  function countBoardShortcuts(prof) {
    if (prof.id === state().settings.activeProfileId) return state().shortcuts.length;
    return (prof.shortcuts || []).length;
  }

  function swapBoard(index, otherIndex) {
    const { profiles = [] } = state();
    if (otherIndex < 0 || otherIndex >= profiles.length) return;
    HB.store.update(s => {
      [s.profiles[index], s.profiles[otherIndex]] = [s.profiles[otherIndex], s.profiles[index]];
    }, ['profiles']);
  }

  function renderBoardManageList() {
    const list = byId('boardManageList');
    if (!list) return;
    const { profiles = [], settings } = state();
    const activeId = settings.activeProfileId;
    clear(list);

    profiles.forEach((prof, index) => {
      const isActive = prof.id === activeId;
      const colorBtn = h('button', {
        type: 'button',
        className: 'cat-color-btn',
        title: 'Choose board color',
        'aria-label': `Color for ${prof.name}`,
        onclick: () => openPicker({
          anchor: colorBtn,
          mode: 'color',
          current: prof.color || '',
          onSelect: hex => {
            applyBoardColorButton(colorBtn, hex);
            HB.store.update(s => {
              const target = s.profiles.find(p => p.id === prof.id);
              if (target) target.color = hex;
            }, ['profiles']);
          }
        })
      });
      applyBoardColorButton(colorBtn, prof.color || '');

      const emojiBtn = h('button', {
        type: 'button',
        className: `cat-emoji-btn ${prof.emoji ? '' : 'empty'}`,
        text: prof.emoji || '😀',
        title: 'Choose board emoji',
        'aria-label': `Emoji for ${prof.name}`,
        onclick: () => openPicker({
          anchor: emojiBtn,
          mode: 'emoji',
          current: prof.emoji || '',
          onSelect: emoji => {
            applyBoardEmojiButton(emojiBtn, emoji);
            HB.store.update(s => {
              const target = s.profiles.find(p => p.id === prof.id);
              if (target) target.emoji = emoji;
            }, ['profiles']);
          }
        })
      });

      const nameInput = h('input', {
        type: 'text',
        className: 'form-control',
        value: prof.name,
        style: 'padding:5px 8px;flex:1;',
        'aria-label': `Board name for ${prof.name}`,
        onchange: () => {
          const val = nameInput.value.trim();
          if (val && val !== prof.name) HB.store.renameProfile(prof.id, val);
          else nameInput.value = prof.name;
        }
      });

      const row = h('div', { className: 'cat-manage-row' },
        colorBtn,
        emojiBtn,
        nameInput,
        h('span', { style: 'font-size:0.75rem;color:var(--text-dim);', text: countBoardShortcuts(prof) }),
        h('button', { type: 'button', className: 'btn btn-sm', title: 'Move Up', text: '↑', onclick: () => swapBoard(index, index - 1) }),
        h('button', { type: 'button', className: 'btn btn-sm', title: 'Move Down', text: '↓', onclick: () => swapBoard(index, index + 1) }),
        h('button', {
          type: 'button',
          className: `btn btn-sm ${isActive ? 'btn-primary' : ''}`,
          title: isActive ? 'Current board' : 'Switch to this board',
          text: isActive ? '★ Active' : 'Switch',
          onclick: () => HB.store.switchProfile(prof.id)
        }),
        h('button', {
          type: 'button',
          className: 'btn btn-sm btn-danger',
          title: 'Delete',
          text: '✕',
          onclick: () => deleteProfile(prof)
        })
      );
      list.appendChild(row);
    });
  }

  function addBoardFromModal() {
    const input = byId('newBoardInput');
    if (!input) return;
    const name = input.value.trim();
    if (!name) return toast('Enter a board name');
    HB.store.addProfile(name, { color: newBoardDraft.color, emoji: newBoardDraft.emoji });
    input.value = '';
    newBoardDraft.emoji = '';
    syncNewBoardDraftUI();
    toast(`Board "${name}" added`);
  }

  function openManager() {
    HB.toolbar?.closeCustomize();
    closePicker();
    syncNewBoardDraftUI();
    renderBoardManageList();
    HB.dom.modal.open('boardModal');
  }

  function closeBoardModal() {
    closePicker();
    HB.dom.modal.close('boardModal');
  }

  function init() {
    const btnManage = byId('btnManageBoards');
    const btnAdd = byId('btnAddBoard');
    const btnColor = byId('btnNewBoardColor');
    const btnEmoji = byId('btnNewBoardEmoji');
    const newInput = byId('newBoardInput');
    const btnClose = byId('closeBoardModal');
    const btnDone = byId('doneBoardModal');
    const boardModal = byId('boardModal');

    if (btnManage) btnManage.onclick = openManager;
    if (btnAdd) btnAdd.onclick = addBoardFromModal;
    if (btnColor) {
      btnColor.onclick = e => openPicker({
        anchor: e.currentTarget, mode: 'color', current: newBoardDraft.color,
        onSelect: hex => { newBoardDraft.color = hex; syncNewBoardDraftUI(); }
      });
    }
    if (btnEmoji) {
      btnEmoji.onclick = e => openPicker({
        anchor: e.currentTarget, mode: 'emoji', current: newBoardDraft.emoji,
        onSelect: emoji => { newBoardDraft.emoji = emoji; syncNewBoardDraftUI(); }
      });
    }
    if (newInput) {
      newInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); addBoardFromModal(); }
      });
    }
    if (btnClose) btnClose.onclick = closeBoardModal;
    if (btnDone) btnDone.onclick = closeBoardModal;
    if (boardModal) {
      boardModal.addEventListener('keydown', e => {
        if (e.key === 'Escape' && byId(PICKER_ID)?.classList.contains('open')) {
          e.stopPropagation();
          closePicker();
        }
      });
    }
    HB.events.on('modal:closed', id => { if (id === 'boardModal') closePicker(); });

    renderProfiles();
    ['tab', 'todos', 'notes', 'pomo', 'alarms', 'appearance'].forEach(topic => HB.store.on(topic, renderProfiles));
    HB.events.on('alarms:ringing', renderProfiles);
    HB.store.on('profiles', () => {
      renderProfiles();
      const list = byId('boardManageList');
      if (byId('boardModal')?.classList.contains('open') && (!list || !list.contains(document.activeElement))) {
        renderBoardManageList();
      }
    });
  }

  HB.boards = { openManager, renderProfiles };
  HB.app.register('boards', init);
})();
