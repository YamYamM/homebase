/* toolbar.js — header buttons and appearance (theme, pattern, density) preferences. */
(function () {
  const HB = window.HB;
  const { byId, toast } = HB.dom;
  const state = () => HB.store.state;

  /* ---- Appearance: reflect saved preferences into the page and the controls ---- */
  function applyAppearance() {
    const { theme, pattern, density, groupByCategory, openNewTab } = state().settings;
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-density', density);
    document.body.setAttribute('data-pattern', pattern);

    byId('selTheme').value = theme;
    byId('selPattern').value = pattern;
    byId('selDensity').value = density;
    byId('btnToggleGroup').textContent = `Group: ${groupByCategory ? 'On' : 'Off'}`;
    byId('btnToggleTarget').textContent = `Open: ${openNewTab ? 'New Tab' : 'Same Tab'}`;
  }

  function bindSelect(id, key) {
    byId(id).onchange = e => HB.store.update(s => { s.settings[key] = e.target.value; }, ['appearance']);
  }

  function bindToggle(id, key) {
    byId(id).onclick = () => HB.store.update(s => { s.settings[key] = !s.settings[key]; }, ['prefs']);
  }

  /* ---- Customize popover ---- */
  function positionCustomizePopover() {
    const popover = byId('customizePopover');
    const btn = byId('btnCustomize');
    if (!popover || !btn || !popover.classList.contains('open')) return;
    const rect = btn.getBoundingClientRect();
    const popRect = popover.getBoundingClientRect();
    const isCollapsed = byId('appShell')?.classList.contains('sidebar-collapsed');
    const left = isCollapsed
      ? Math.min(rect.right + 10, window.innerWidth - popRect.width - 12)
      : Math.max(12, Math.min(rect.left, window.innerWidth - popRect.width - 12));
    const top = Math.max(12, rect.top - popRect.height - 8);
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  }

  function setCustomizeOpen(open) {
    const popover = byId('customizePopover');
    const btn = byId('btnCustomize');
    if (!popover || !btn) return;
    popover.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
    if (open) positionCustomizePopover();
  }

  const isCustomizeOpen = () => byId('customizePopover')?.classList.contains('open');
  const closeCustomize = () => setCustomizeOpen(false);

  /* ---- Actions ---- */
  async function resetLayout() {
    closeCustomize();
    if (!state().shortcuts.length) return toast('No shortcuts to sort');
    const ok = await HB.dom.dialog({
      title: 'Reset Layout',
      message: 'Sort all shortcuts alphabetically (A–Z)? Custom grid positions will be cleared.',
      buttons: [
        { label: 'Cancel', value: false },
        { label: 'Sort A–Z', value: true, className: 'btn-primary' }
      ]
    });
    if (!ok) return;
    HB.store.update(s => {
      s.shortcuts.forEach(sc => { delete sc.position; delete sc.slot; });
      s.shortcuts.sort((a, b) => a.title.localeCompare(b.title));
    }, ['shortcuts']);
    toast('Shortcuts sorted A–Z');
  }

  async function refreshIcons() {
    closeCustomize();
    const targets = state().shortcuts.filter(sc => !sc.iconData && !sc.emoji);
    if (!targets.length) return toast('All eligible shortcuts already have cached icons');
    toast(`Fetching icons for ${targets.length} shortcut(s)...`);
    let updated = 0;
    for (const sc of targets) {
      const dataUrl = await HB.icons.fetchFavicon(sc.url, true);
      if (dataUrl) { sc.iconData = dataUrl; updated++; }
    }
    HB.store.update(() => {}, ['shortcuts']);
    toast(`Cached ${updated} new website icon(s)`);
  }

  function contrastTextColor(hex) {
    const clean = (hex || '').replace('#', '');
    if (clean.length !== 6) return '';
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#0b1120' : '#ffffff';
  }

  function ensureBoardTabSizing(tabs) {
    if (tabs.style.getPropertyValue('--board-tab-min')) return;
    const probe = HB.dom.h('span', {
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
    }
  }

  /* ---- Utility tabs (Notes, Todos, Focus) manual ordering ---- */
  let utilityDrag = null;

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

  function cleanupUtilityDrag() {
    if (!utilityDrag) return;
    const finished = utilityDrag;
    utilityDrag = null;
    document.body.classList.remove('is-card-dragging');
    if (finished.tab.parentElement === document.body) finished.tab.remove();
    if (finished.placeholder?.parentElement) finished.placeholder.remove();
  }

  function beginUtilityTabDrag(event, tab, tabKey) {
    if (event.button !== 0) return;
    const container = tab.parentElement;
    if (!container || !container.classList.contains('board-tabs-right')) return;
    const rect = tab.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    utilityDrag = {
      tabKey,
      tab,
      container,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - rect.left,
      width: rect.width,
      height: rect.height,
      top: rect.top,
      minLeft: containerRect.left,
      maxLeft: Math.max(containerRect.left, containerRect.right - rect.width),
      moved: false,
      placeholder: null
    };
  }

  function moveUtilityTabDrag(event) {
    if (!utilityDrag || event.pointerId !== utilityDrag.pointerId) return;
    const dx = event.clientX - utilityDrag.startX;
    const dy = event.clientY - utilityDrag.startY;
    if (!utilityDrag.moved) {
      if (Math.hypot(dx, dy) < 5) return;
      utilityDrag.moved = true;
      const placeholder = HB.dom.h('div', { className: 'board-tab-placeholder' });
      placeholder.style.width = `${utilityDrag.width}px`;
      placeholder.style.height = `${utilityDrag.height}px`;
      utilityDrag.placeholder = placeholder;
      utilityDrag.container.insertBefore(placeholder, utilityDrag.tab);

      utilityDrag.tab.classList.add('drag-floating');
      utilityDrag.tab.style.width = `${utilityDrag.width}px`;
      utilityDrag.tab.style.height = `${utilityDrag.height}px`;
      utilityDrag.tab.style.top = `${utilityDrag.top}px`;
      document.body.appendChild(utilityDrag.tab);
      document.body.classList.add('is-card-dragging');
    }

    const clampedLeft = Math.max(utilityDrag.minLeft, Math.min(utilityDrag.maxLeft, event.clientX - utilityDrag.offsetX));
    utilityDrag.tab.style.left = `${clampedLeft}px`;

    const siblings = Array.from(utilityDrag.container.querySelectorAll('.board-tab-utility:not(.drag-floating)'));
    const nextTab = siblings.find(el => {
      const r = el.getBoundingClientRect();
      return event.clientX < r.left + r.width / 2;
    });
    if (nextTab) {
      if (utilityDrag.placeholder.nextElementSibling !== nextTab) {
        utilityDrag.container.insertBefore(utilityDrag.placeholder, nextTab);
      }
    } else {
      utilityDrag.container.appendChild(utilityDrag.placeholder);
    }
  }

  function endUtilityTabDrag(event) {
    if (!utilityDrag || (event.pointerId != null && event.pointerId !== utilityDrag.pointerId)) return;
    const finished = utilityDrag;
    utilityDrag = null;
    if (!finished.moved) return;

    document.body.classList.remove('is-card-dragging');
    const nextOrder = [];
    Array.from(finished.container.children).forEach(child => {
      if (child === finished.placeholder) nextOrder.push(finished.tabKey);
      else if (child.dataset?.utilityTab) nextOrder.push(child.dataset.utilityTab);
    });

    finished.tab.dataset.dragMoved = 'true';
    if (finished.tab.parentElement === document.body) finished.tab.remove();
    if (finished.placeholder?.parentElement) finished.placeholder.remove();

    HB.store.setUtilityTabOrder(nextOrder);
    renderProfiles();
  }

  function utilityTab({ id, tabKey, emoji, label, badge, badgeVariant = '', active, onActivate }) {
    const tab = HB.dom.h('div', {
      id,
      className: `board-tab board-tab-utility${active ? ' active' : ''}`,
      role: 'tab',
      tabIndex: 0,
      'aria-selected': String(active),
      title: `${label} — drag or Shift+←/→ to reorder`,
      dataset: { utilityTab: tabKey },
      onclick: () => {
        if (tab.dataset.dragMoved === 'true') {
          tab.dataset.dragMoved = 'false';
          return;
        }
        onActivate();
      },
      onkeydown: e => {
        if (e.shiftKey && e.key === 'ArrowLeft') {
          e.preventDefault();
          moveUtilityTabBy(tabKey, -1);
          return;
        }
        if (e.shiftKey && e.key === 'ArrowRight') {
          e.preventDefault();
          moveUtilityTabBy(tabKey, 1);
          return;
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onActivate();
        }
      },
      onpointerdown: e => beginUtilityTabDrag(e, tab, tabKey)
    },
      HB.dom.h('span', { className: 'board-tab-emoji', 'aria-hidden': 'true', text: emoji }),
      HB.dom.h('span', { className: 'board-tab-label', text: label }),
      badge ? HB.dom.h('span', { className: `board-tab-badge${badgeVariant ? ' ' + badgeVariant : ''}`, text: badge }) : null
    );
    tab.draggable = false;
    return tab;
  }

  function renderProfiles() {
    cleanupUtilityDrag();
    const tabs = byId('boardTabs');
    if (!tabs) return;
    const { profiles = [], settings } = state();
    const activeTab = settings.activeTab || 'board';
    const activeId = settings.activeProfileId || (profiles[0] && profiles[0].id) || '';
    const canDelete = profiles.length > 1;
    HB.dom.clear(tabs);
    ensureBoardTabSizing(tabs);

    profiles.forEach(p => {
      const isActive = activeTab === 'board' && p.id === activeId;
      const hasColor = Boolean(p.color);
      const tabStyle = hasColor
        ? { background: p.color, color: contrastTextColor(p.color) }
        : undefined;
      const tab = HB.dom.h('div', {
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
        p.emoji && HB.dom.h('span', { className: 'board-tab-emoji', 'aria-hidden': 'true', text: p.emoji }),
        HB.dom.h('span', { className: 'board-tab-label', text: p.name }),
        canDelete && HB.dom.h('button', {
          type: 'button',
          className: 'board-tab-close',
          title: 'Delete board',
          'aria-label': `Delete ${p.name}`,
          text: '✕',
          onclick: e => {
            e.stopPropagation();
            deleteProfile(p);
          }
        })
      );
      tabs.appendChild(tab);
    });

    tabs.appendChild(HB.dom.h('button', {
      type: 'button',
      className: 'board-tab-add',
      id: 'btnNewBoardTab',
      title: 'New Board',
      'aria-label': 'New Board',
      text: '+',
      onclick: createProfile
    }));

    const todos = settings.todos || [];
    const today = HB.todosModel?.todayISO ? HB.todosModel.todayISO() : '';
    const activeTodos = todos.filter(t => !t.done);
    const overdueCount = today ? activeTodos.filter(t => t.dueDate && t.dueDate < today).length : 0;
    const todoBadge = activeTodos.length
      ? String(activeTodos.length)
      : (todos.length ? '✓' : '');
    const todoBadgeVariant = overdueCount > 0 ? 'is-danger' : (!activeTodos.length && todos.length ? 'is-done' : '');
    const notes = Array.isArray(settings.notes) ? settings.notes : [];
    const notesBadge = notes.length ? String(notes.length) : '';
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const pomoTodayCount = (settings.pomoHistory || []).filter(item => Number(item.completedAt) >= todayStart).length;
    const pomoBadge = pomoTodayCount ? String(pomoTodayCount) : '';
    const utilityDefs = {
      notes: {
        id: 'tabNotes',
        tabKey: 'notes',
        emoji: '📝',
        label: 'Notes',
        badge: notesBadge,
        active: activeTab === 'notes',
        onActivate: () => HB.store.setActiveTab('notes')
      },
      todos: {
        id: 'tabTodos',
        tabKey: 'todos',
        emoji: '☑',
        label: 'Todos',
        badge: todoBadge,
        badgeVariant: todoBadgeVariant,
        active: activeTab === 'todos',
        onActivate: () => HB.store.setActiveTab('todos')
      },
      pomodoro: {
        id: 'tabPomodoro',
        tabKey: 'pomodoro',
        emoji: '🍅',
        label: 'Focus',
        badge: pomoBadge,
        active: activeTab === 'pomodoro',
        onActivate: () => HB.store.setActiveTab('pomodoro')
      }
    };
    const utilityOrder = settings.utilityTabOrder || HB.constants.UTILITY_TABS;
    tabs.appendChild(HB.dom.h('div', { className: 'board-tabs-right' },
      utilityOrder.map(key => utilityDefs[key] ? utilityTab(utilityDefs[key]) : null)
    ));
  }

  async function createProfile() {
    closeCustomize();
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
    closeCustomize();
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

  /* ---- Manage Boards modal (mirrors Manage Categories) ---- */
  const newBoardDraft = { color: '', emoji: '' };
  let activeBoardPickerAnchor = null;

  function closeBoardPicker() {
    const pop = byId('boardPickerPopover');
    if (!pop) return;
    pop.classList.remove('open');
    pop.setAttribute('aria-hidden', 'true');
    activeBoardPickerAnchor = null;
  }

  function openBoardPicker({ anchor, mode, current, onSelect }) {
    const pop = byId('boardPickerPopover');
    if (!pop) return;
    if (pop.classList.contains('open') && activeBoardPickerAnchor === anchor) {
      closeBoardPicker();
      return;
    }

    activeBoardPickerAnchor = anchor;
    HB.dom.clear(pop);

    if (mode === 'color') {
      pop.appendChild(HB.dom.h('div', { class: 'cat-picker-header' },
        HB.dom.h('span', { text: 'Choose Color' }),
        current ? HB.dom.h('button', {
          type: 'button',
          className: 'btn btn-sm',
          text: 'Clear',
          onclick: () => { onSelect(''); closeBoardPicker(); }
        }) : null
      ));
      pop.appendChild(HB.dom.h('div', { class: 'cat-picker-palette' },
        HB.constants.SWATCHES.map(hex => HB.dom.h('button', {
          type: 'button',
          className: `swatch ${(current || '').toLowerCase() === hex.toLowerCase() ? 'selected' : ''}`,
          style: { background: hex },
          title: hex,
          'aria-label': `Color ${hex}`,
          onclick: () => { onSelect(hex); closeBoardPicker(); }
        }))
      ));
    } else {
      pop.appendChild(HB.dom.h('div', { class: 'cat-picker-header' },
        HB.dom.h('span', { text: 'Choose Emoji' }),
        current ? HB.dom.h('button', {
          type: 'button',
          className: 'btn btn-sm',
          text: 'Clear',
          onclick: () => { onSelect(''); closeBoardPicker(); }
        }) : null
      ));
      pop.appendChild(HB.dom.h('div', { class: 'cat-picker-emojis' },
        HB.constants.EMOJIS.map(emoji => HB.dom.h('button', {
          type: 'button',
          className: `emoji-btn ${current === emoji ? 'selected' : ''}`,
          text: emoji,
          onclick: () => { onSelect(current === emoji ? '' : emoji); closeBoardPicker(); }
        }))
      ));
    }

    pop.classList.add('open');
    pop.setAttribute('aria-hidden', 'false');

    const rect = anchor.getBoundingClientRect();
    const popRect = pop.getBoundingClientRect();
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - popRect.width - 12));
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const top = spaceBelow >= popRect.height || rect.top < popRect.height + 12
      ? rect.bottom + 6
      : rect.top - popRect.height - 6;

    pop.style.left = `${left}px`;
    pop.style.top = `${Math.max(12, top)}px`;
  }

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
    renderBoardManageList();
  }

  function renderBoardManageList() {
    const list = byId('boardManageList');
    if (!list) return;
    const { profiles = [], settings } = state();
    const activeId = settings.activeProfileId;
    HB.dom.clear(list);

    profiles.forEach((prof, index) => {
      const isActive = prof.id === activeId;
      const colorBtn = HB.dom.h('button', {
        type: 'button',
        className: 'cat-color-btn',
        title: 'Choose board color',
        'aria-label': `Color for ${prof.name}`,
        onclick: () => openBoardPicker({
          anchor: colorBtn,
          mode: 'color',
          current: prof.color || '',
          onSelect: hex => {
            applyBoardColorButton(colorBtn, hex);
            HB.store.update(() => { prof.color = hex; }, ['profiles']);
          }
        })
      });
      applyBoardColorButton(colorBtn, prof.color || '');

      const emojiBtn = HB.dom.h('button', {
        type: 'button',
        className: `cat-emoji-btn ${prof.emoji ? '' : 'empty'}`,
        text: prof.emoji || '😀',
        title: 'Choose board emoji',
        'aria-label': `Emoji for ${prof.name}`,
        onclick: () => openBoardPicker({
          anchor: emojiBtn,
          mode: 'emoji',
          current: prof.emoji || '',
          onSelect: emoji => {
            applyBoardEmojiButton(emojiBtn, emoji);
            HB.store.update(() => { prof.emoji = emoji; }, ['profiles']);
          }
        })
      });

      const nameInput = HB.dom.h('input', {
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

      const row = HB.dom.h('div', { className: 'cat-manage-row' },
        colorBtn,
        emojiBtn,
        nameInput,
        HB.dom.h('span', { style: 'font-size:0.75rem;color:var(--text-dim);', text: countBoardShortcuts(prof) }),
        HB.dom.h('button', { type: 'button', className: 'btn btn-sm', title: 'Move Up', text: '↑', onclick: () => swapBoard(index, index - 1) }),
        HB.dom.h('button', { type: 'button', className: 'btn btn-sm', title: 'Move Down', text: '↓', onclick: () => swapBoard(index, index + 1) }),
        HB.dom.h('button', {
          type: 'button',
          className: `btn btn-sm ${isActive ? 'btn-primary' : ''}`,
          title: isActive ? 'Current board' : 'Switch to this board',
          text: isActive ? '★ Active' : 'Switch',
          onclick: () => {
            HB.store.switchProfile(prof.id);
            renderBoardManageList();
          }
        }),
        HB.dom.h('button', {
          type: 'button',
          className: 'btn btn-sm btn-danger',
          title: 'Delete',
          text: '✕',
          onclick: async () => {
            await deleteProfile(prof);
            renderBoardManageList();
          }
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
    renderBoardManageList();
    toast(`Board "${name}" added`);
  }

  function openBoardManager() {
    closeCustomize();
    closeBoardPicker();
    syncNewBoardDraftUI();
    renderBoardManageList();
    HB.dom.modal.open('boardModal');
  }

  function closeBoardModal() {
    closeBoardPicker();
    HB.dom.modal.close('boardModal');
  }

  function init() {
    byId('btnAddShortcut').onclick = () => HB.shortcutModal.open();
    byId('btnResetLayout').onclick = resetLayout;
    byId('btnRefreshIcons').onclick = refreshIcons;
    byId('btnManageBoards').onclick = openBoardManager;
    byId('btnAddBoard').onclick = addBoardFromModal;
    byId('btnNewBoardColor').onclick = e => openBoardPicker({
      anchor: e.currentTarget,
      mode: 'color',
      current: newBoardDraft.color,
      onSelect: hex => { newBoardDraft.color = hex; syncNewBoardDraftUI(); }
    });
    byId('btnNewBoardEmoji').onclick = e => openBoardPicker({
      anchor: e.currentTarget,
      mode: 'emoji',
      current: newBoardDraft.emoji,
      onSelect: emoji => { newBoardDraft.emoji = emoji; syncNewBoardDraftUI(); }
    });
    byId('newBoardInput').onkeydown = e => {
      if (e.key === 'Enter') { e.preventDefault(); addBoardFromModal(); }
    };
    byId('closeBoardModal').onclick = closeBoardModal;
    byId('doneBoardModal').onclick = closeBoardModal;
    byId('boardModal').addEventListener('keydown', e => {
      if (e.key === 'Escape' && byId('boardPickerPopover')?.classList.contains('open')) {
        e.stopPropagation();
        closeBoardPicker();
      }
    });
    document.addEventListener('click', e => {
      if (byId('boardPickerPopover')?.classList.contains('open') &&
          !e.target.closest('#boardPickerPopover') &&
          !e.target.closest('.cat-color-btn') &&
          !e.target.closest('.cat-emoji-btn')) {
        closeBoardPicker();
      }
    });
    byId('btnCommandPalette').onclick = () => HB.commandPalette?.open();
    byId('btnCustomize').onclick = e => {
      e.stopPropagation();
      setCustomizeOpen(!isCustomizeOpen());
    };
    document.addEventListener('click', e => {
      if (isCustomizeOpen() && !e.target.closest('#customizeWrap')) closeCustomize();
    });
    window.addEventListener('resize', positionCustomizePopover);
    window.addEventListener('pointermove', moveUtilityTabDrag);
    window.addEventListener('pointerup', endUtilityTabDrag);
    window.addEventListener('pointercancel', endUtilityTabDrag);

    bindToggle('btnToggleGroup', 'groupByCategory');
    bindToggle('btnToggleTarget', 'openNewTab');
    bindSelect('selTheme', 'theme');
    bindSelect('selPattern', 'pattern');
    bindSelect('selDensity', 'density');

    applyAppearance(); // before icons load, so there is no theme flash
    renderProfiles();
    ['appearance', 'prefs'].forEach(topic => HB.store.on(topic, applyAppearance));
    ['tab', 'todos', 'notes', 'pomo'].forEach(topic => HB.store.on(topic, renderProfiles));
    HB.store.on('profiles', () => {
      renderProfiles();
      const list = byId('boardManageList');
      if (byId('boardModal')?.classList.contains('open') && (!list || !list.contains(document.activeElement))) {
        renderBoardManageList();
      }
    });
  }

  HB.toolbar = { closeCustomize, isCustomizeOpen, openBoardManager };
  HB.app.register('toolbar', init);
})();
