/* categories.js — category filter dropdown beside the search bar, and the "Manage Categories" modal. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, byId, clear, toast, modal } = HB.dom;
  const { ALL_CATEGORIES, SWATCHES } = HB.constants;
  const state = () => HB.store.state;
  const newDraft = { emoji: '', color: SWATCHES[0] };
  const PICKER_ID = 'catPickerPopover';

  const rowDragger = HB.ui.createListDrag({
    axis: 'y',
    threshold: 3,
    itemSelector: '.cat-manage-row',
    placeholderClass: 'cat-manage-placeholder',
    draggingClass: 'drag-floating',
    bodyClass: 'is-group-dragging',
    getId: el => el.dataset.categoryId,
    onCommit(orderedIds) {
      mutate(s => {
        const byIdMap = new Map(s.categories.map(c => [c.id, c]));
        const next = orderedIds.map(id => byIdMap.get(id)).filter(Boolean);
        s.categories.forEach(c => { if (!next.includes(c)) next.push(c); });
        s.categories = next;
      });
    }
  });

  /* ---- Data operations ---- */

  function add({ name, emoji = '', color }) {
    const category = HB.store.normalizeCategory({ id: HB.dom.uid('cat'), name, emoji, color });
    HB.store.update(s => { s.categories.push(category); }, ['categories']);
    return category;
  }

  function setActive(id) {
    HB.store.update(s => { s.settings.activeCategory = id; }, ['filter']);
  }

  function shortcutCounts() {
    const counts = new Map();
    state().shortcuts.forEach(sc => {
      counts.set(sc.categoryId, (counts.get(sc.categoryId) || 0) + 1);
    });
    return counts;
  }

  /* ---- Category dropdown ---- */

  function closeDropdown() {
    const btn = byId('catDropdownBtn');
    const menu = byId('catDropdownMenu');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    if (menu) menu.hidden = true;
  }

  function openDropdown() {
    const btn = byId('catDropdownBtn');
    const menu = byId('catDropdownMenu');
    if (!btn || !menu) return;
    btn.setAttribute('aria-expanded', 'true');
    menu.hidden = false;
    const activeItem = menu.querySelector('.cat-dropdown-item.active') || menu.querySelector('.cat-dropdown-item');
    if (activeItem) activeItem.focus();
  }

  function toggleDropdown() {
    const menu = byId('catDropdownMenu');
    if (!menu) return;
    if (menu.hidden) openDropdown();
    else closeDropdown();
  }

  function dropdownItem({ id, active = false, color = '', label, count }) {
    return h('button', {
      type: 'button',
      role: 'option',
      class: `cat-dropdown-item${active ? ' active' : ''}`,
      'aria-selected': active ? 'true' : 'false',
      dataset: { categoryId: id },
      onclick: () => {
        setActive(id);
        closeDropdown();
        byId('catDropdownBtn')?.focus();
      }
    },
      color ? h('span', { class: 'cat-dot', style: { background: color } }) : null,
      h('span', { class: 'cat-dropdown-item-name', text: label }),
      h('span', { class: 'cat-dropdown-count', text: String(count) })
    );
  }

  function renderDropdown() {
    const btn = byId('catDropdownBtn');
    const menu = byId('catDropdownMenu');
    if (!btn || !menu) return;

    const { categories, shortcuts, settings } = state();
    const active = settings.activeCategory;
    const counts = shortcutCounts();
    const visibleCats = categories.filter(c => !c.hidden);
    const activeCat = visibleCats.find(c => c.id === active);

    clear(btn);
    if (activeCat) {
      btn.classList.add('is-filtered');
      btn.appendChild(h('span', { class: 'cat-dot', style: { background: activeCat.color } }));
      btn.appendChild(h('span', {
        class: 'cat-dropdown-label',
        text: `${activeCat.emoji ? activeCat.emoji + ' ' : ''}${activeCat.name}`
      }));
      btn.appendChild(h('span', { class: 'cat-dropdown-count', text: String(counts.get(activeCat.id) || 0) }));
    } else {
      btn.classList.remove('is-filtered');
      btn.appendChild(h('span', { class: 'cat-dropdown-label', text: 'All' }));
      btn.appendChild(h('span', { class: 'cat-dropdown-count', text: String(shortcuts.length) }));
    }
    btn.appendChild(h('span', { class: 'cat-dropdown-caret', 'aria-hidden': 'true' }, HB.ui.icon('chevron-down')));

    clear(menu);
    menu.appendChild(dropdownItem({
      id: ALL_CATEGORIES,
      active: !activeCat,
      label: 'All Categories',
      count: shortcuts.length
    }));

    visibleCats.forEach(cat => {
      menu.appendChild(dropdownItem({
        id: cat.id,
        active: active === cat.id,
        color: cat.color,
        label: `${cat.emoji ? cat.emoji + ' ' : ''}${cat.name}`,
        count: counts.get(cat.id) || 0
      }));
    });
  }

  /* ---- Manage modal ---- */

  const closePicker = () => HB.ui.closePicker(PICKER_ID);
  const openPicker = opts => HB.ui.openPicker({ popoverId: PICKER_ID, ...opts });

  function openManager() {
    HB.toolbar?.closeCustomize?.();
    closePicker();
    syncNewDraftUI();
    renderManageList();
    modal.open('categoryModal');
  }

  function closeCategoryModal() {
    rowDragger.cancel();
    closePicker();
    modal.close('categoryModal');
  }

  function mutate(fn, topics = ['categories']) {
    HB.store.update(fn, topics);
    renderManageList();
  }

  function swap(index, otherIndex) {
    if (otherIndex < 0 || otherIndex >= state().categories.length) return;
    mutate(s => { [s.categories[index], s.categories[otherIndex]] = [s.categories[otherIndex], s.categories[index]]; });
  }

  async function remove(cat) {
    if (state().categories.length <= 1) return toast('At least one category is required');
    const fallback = state().categories.find(c => c.id !== cat.id);
    const count = shortcutCounts().get(cat.id) || 0;
    let action = 'move';
    if (count > 0) {
      action = await HB.dom.dialog({
        title: `Delete "${cat.name}"?`,
        message: `This category has ${count} shortcut(s). Move them to "${fallback.name}" or delete them too?`,
        buttons: [
          { label: 'Cancel', value: null },
          { label: 'Delete All', value: 'delete', className: 'btn-danger' },
          { label: `Move to ${fallback.name}`, value: 'move', className: 'btn-primary' }
        ]
      });
      if (!action) return;
    }
    const deletedIds = action === 'delete'
      ? state().shortcuts.filter(sc => sc.categoryId === cat.id).map(sc => sc.id)
      : [];
    mutate(s => {
      if (action === 'move') s.shortcuts.forEach(sc => { if (sc.categoryId === cat.id) sc.categoryId = fallback.id; });
      else s.shortcuts = s.shortcuts.filter(sc => sc.categoryId !== cat.id);
      s.categories = s.categories.filter(c => c.id !== cat.id);
      if (s.settings.activeCategory === cat.id) s.settings.activeCategory = ALL_CATEGORIES;
    }, ['categories', 'shortcuts', 'filter']);
    deletedIds.forEach(id => HB.store.deleteIcon(id));
  }

  function toggleHidden(catId) {
    mutate(s => {
      const target = s.categories.find(c => c.id === catId);
      if (!target) return;
      target.hidden = !target.hidden;
      if (target.hidden && s.settings.activeCategory === catId) s.settings.activeCategory = ALL_CATEGORIES;
    }, ['categories', 'filter']);
  }

  function makeDefault(catId) {
    mutate(s => { s.categories.forEach(c => { c.isDefault = c.id === catId; }); });
  }

  function applyEmojiButton(btn, emoji) {
    btn.textContent = emoji || '😀';
    btn.classList.toggle('empty', !emoji);
  }

  function syncNewDraftUI() {
    const colorBtn = byId('btnNewCatColor');
    const emojiBtn = byId('btnNewCatEmoji');
    if (colorBtn) colorBtn.style.background = newDraft.color;
    if (emojiBtn) applyEmojiButton(emojiBtn, newDraft.emoji);
  }

  function manageRow(cat, index, count) {
    // Colour/emoji/name edits don't rebuild the list: that would steal focus mid-edit.
    const colorBtn = h('button', {
      type: 'button',
      class: 'cat-color-btn',
      style: { background: cat.color },
      title: 'Choose category color',
      'aria-label': `Color for ${cat.name}`,
      onclick: () => openPicker({
        anchor: colorBtn,
        mode: 'color',
        current: cat.color,
        onSelect: hex => {
          colorBtn.style.background = hex;
          HB.store.update(s => {
            const target = s.categories.find(c => c.id === cat.id);
            if (target) target.color = hex;
          }, ['categories']);
        }
      })
    });
    const emojiBtn = h('button', {
      type: 'button',
      class: `cat-emoji-btn ${cat.emoji ? '' : 'empty'}`,
      text: cat.emoji || '😀',
      title: 'Choose category emoji',
      'aria-label': `Emoji for ${cat.name}`,
      onclick: () => openPicker({
        anchor: emojiBtn,
        mode: 'emoji',
        current: cat.emoji || '',
        onSelect: emoji => {
          applyEmojiButton(emojiBtn, emoji);
          HB.store.update(s => {
            const target = s.categories.find(c => c.id === cat.id);
            if (target) target.emoji = emoji;
          }, ['categories']);
        }
      })
    });
    const name = h('input', {
      type: 'text', class: 'form-control', value: cat.name, style: 'padding:5px 8px;flex:1;',
      onchange: () => {
        const value = name.value.trim();
        if (value) {
          HB.store.update(s => {
            const target = s.categories.find(c => c.id === cat.id);
            if (target) target.name = value;
          }, ['categories']);
        }
      }
    });
    const button = (title, text, onclick, extra = '') => h('button', { type: 'button', class: `btn btn-sm ${extra}`, title, text, onclick });

    const dragHandle = h('span', { class: 'cat-drag-handle', title: 'Drag to reorder', 'aria-hidden': 'true' }, HB.ui.icon('grip'));
    const row = h('div', { class: 'cat-manage-row', dataset: { categoryId: cat.id } },
      dragHandle,
      colorBtn,
      emojiBtn,
      name,
      h('span', { style: 'font-size:0.75rem;color:var(--text-dim);', text: count }),
      button('Move Up', '↑', () => swap(index, index - 1)),
      button('Move Down', '↓', () => swap(index, index + 1)),
      button('Toggle Visibility', cat.hidden ? 'Hidden' : 'Visible', () => toggleHidden(cat.id)),
      button('Set Default', cat.isDefault ? '★ Default' : '☆', () => makeDefault(cat.id)),
      button('Delete', '✕', () => remove(cat), 'btn-danger')
    );
    dragHandle.addEventListener('pointerdown', e => {
      e.preventDefault();
      closePicker();
      rowDragger.start(e, row, row.parentElement);
    });
    return row;
  }

  function renderManageList() {
    rowDragger.cancel();
    closePicker();
    const list = byId('catManageList');
    if (!list) return;
    clear(list);
    const counts = shortcutCounts();
    state().categories.forEach((cat, index) => list.appendChild(manageRow(cat, index, counts.get(cat.id) || 0)));
  }

  function addFromForm() {
    const input = byId('newCatInput');
    const raw = input.value.trim();
    if (!raw) return;
    const match = raw.match(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*(.+)$/u);
    input.value = '';
    add({
      name: match ? match[2] : raw,
      emoji: match ? match[1] : newDraft.emoji,
      color: newDraft.color
    });
    newDraft.emoji = '';
    syncNewDraftUI();
    renderManageList();
  }

  function init() {
    byId('btnAddCategory').onclick = addFromForm;
    byId('newCatInput').addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); addFromForm(); }
    });
    byId('btnNewCatColor').onclick = e => openPicker({
      anchor: e.currentTarget,
      mode: 'color',
      current: newDraft.color,
      onSelect: hex => { newDraft.color = hex; syncNewDraftUI(); }
    });
    byId('btnNewCatEmoji').onclick = e => openPicker({
      anchor: e.currentTarget,
      mode: 'emoji',
      current: newDraft.emoji,
      onSelect: emoji => { newDraft.emoji = emoji; syncNewDraftUI(); }
    });

    if (byId('btnManageCats')) byId('btnManageCats').onclick = openManager;
    byId('closeCategoryModal').onclick = closeCategoryModal;
    byId('doneCategoryModal').onclick = closeCategoryModal;

    byId('categoryModal').addEventListener('keydown', e => {
      if (e.key === 'Escape' && byId(PICKER_ID)?.classList.contains('open')) {
        e.stopPropagation();
        closePicker();
      }
    });
    HB.events.on('modal:closed', id => {
      if (id === 'categoryModal') {
        rowDragger.cancel();
        closePicker();
      }
    });

    const dropdown = byId('catDropdown');
    const dropdownBtn = byId('catDropdownBtn');
    const dropdownMenu = byId('catDropdownMenu');
    if (dropdownBtn && dropdownMenu) {
      dropdownBtn.addEventListener('click', toggleDropdown);
      dropdownBtn.addEventListener('keydown', e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          openDropdown();
        }
      });
      dropdownMenu.addEventListener('keydown', e => {
        const items = [...dropdownMenu.querySelectorAll('.cat-dropdown-item')];
        const idx = items.indexOf(document.activeElement);
        if (e.key === 'Escape') {
          e.preventDefault();
          closeDropdown();
          dropdownBtn.focus();
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          items[(idx + 1) % items.length]?.focus();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          items[(idx - 1 + items.length) % items.length]?.focus();
        } else if (e.key === 'Tab') {
          closeDropdown();
        }
      });
      document.addEventListener('click', e => {
        if (dropdown && !dropdown.contains(e.target)) closeDropdown();
      });
    }

    ['categories', 'shortcuts', 'filter'].forEach(topic => HB.store.on(topic, renderDropdown));
    HB.events.on('app:ready', renderDropdown);
  }

  HB.categories = { add, setActive, openManager, closeDropdown };
  HB.app.register('categories', init);
})();
