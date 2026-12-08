/* categories.js — category pills above the grid, and the "Manage Categories" modal. */
(function () {
  const HB = window.HB;
  const { h, byId, clear, toast, modal } = HB.dom;
  const { ALL_CATEGORIES, SWATCHES, EMOJIS } = HB.constants;
  const state = () => HB.store.state;
  const newDraft = { emoji: '', color: SWATCHES[0] };
  let activeAnchor = null;
  let rowDrag = null;

  /* ---- Data operations (the only code that mutates categories) ---- */

  function add({ name, emoji = '', color }) {
    const category = { id: HB.dom.uid('cat'), name, emoji, color, hidden: false, isDefault: false };
    HB.store.update(s => { s.categories.push(category); }, ['categories']);
    return category;
  }

  function setActive(id) {
    HB.store.update(s => { s.settings.activeCategory = id; }, ['filter']);
  }

  function countIn(categoryId) {
    return state().shortcuts.filter(sc => sc.categoryId === categoryId).length;
  }

  /* ---- Category bar ---- */

  function pill({ active = false, onclick }, ...content) {
    return h('button', { class: `cat-pill ${active ? 'active' : ''}`, onclick }, ...content);
  }

  function renderBar() {
    const bar = byId('categoryBar');
    const active = state().settings.activeCategory;
    clear(bar);

    bar.appendChild(pill({ active: active === ALL_CATEGORIES, onclick: () => setActive(ALL_CATEGORIES) }, `All (${state().shortcuts.length})`));

    state().categories.filter(c => !c.hidden).forEach(cat => {
      bar.appendChild(pill({ active: active === cat.id, onclick: () => setActive(cat.id) },
        h('span', { class: 'cat-dot', style: { background: cat.color } }),
        `${cat.emoji ? cat.emoji + ' ' : ''}${cat.name} (${countIn(cat.id)})`
      ));
    });
  }

  /* ---- Manage modal ---- */

  function openManager() {
    HB.toolbar?.closeCustomize?.();
    closePicker();
    syncNewDraftUI();
    renderManageList();
    modal.open('categoryModal');
  }

  function closeCategoryModal() {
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
    const count = countIn(cat.id);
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
    mutate(s => {
      if (action === 'move') s.shortcuts.forEach(sc => { if (sc.categoryId === cat.id) sc.categoryId = fallback.id; });
      else s.shortcuts = s.shortcuts.filter(sc => sc.categoryId !== cat.id);
      s.categories = s.categories.filter(c => c.id !== cat.id);
      if (s.settings.activeCategory === cat.id) s.settings.activeCategory = ALL_CATEGORIES;
    }, ['categories', 'shortcuts', 'filter']);
  }

  function toggleHidden(cat) {
    mutate(s => {
      const target = s.categories.find(c => c.id === cat.id);
      target.hidden = !target.hidden;
      if (target.hidden && s.settings.activeCategory === cat.id) s.settings.activeCategory = ALL_CATEGORIES;
    }, ['categories', 'filter']);
  }

  function makeDefault(cat) {
    mutate(s => { s.categories.forEach(c => { c.isDefault = c.id === cat.id; }); });
  }

  function closePicker() {
    const pop = byId('catPickerPopover');
    if (!pop) return;
    pop.classList.remove('open');
    pop.setAttribute('aria-hidden', 'true');
    activeAnchor = null;
  }

  function openPicker({ anchor, mode, current, onSelect }) {
    const pop = byId('catPickerPopover');
    if (!pop) return;
    if (pop.classList.contains('open') && activeAnchor === anchor) {
      closePicker();
      return;
    }

    activeAnchor = anchor;
    clear(pop);

    if (mode === 'color') {
      pop.appendChild(h('div', { class: 'cat-picker-header' }, h('span', { text: 'Choose Color' })));
      pop.appendChild(h('div', { class: 'cat-picker-palette' },
        SWATCHES.map(hex => h('button', {
          type: 'button',
          class: `swatch ${(current || '').toLowerCase() === hex.toLowerCase() ? 'selected' : ''}`,
          style: { background: hex },
          title: hex,
          'aria-label': `Color ${hex}`,
          onclick: () => { onSelect(hex); closePicker(); }
        }))
      ));
    } else {
      pop.appendChild(h('div', { class: 'cat-picker-header' },
        h('span', { text: 'Choose Emoji' }),
        current ? h('button', {
          type: 'button',
          class: 'btn btn-sm',
          text: 'Clear',
          onclick: () => { onSelect(''); closePicker(); }
        }) : null
      ));
      pop.appendChild(h('div', { class: 'cat-picker-emojis' },
        EMOJIS.map(emoji => h('button', {
          type: 'button',
          class: `emoji-btn ${current === emoji ? 'selected' : ''}`,
          text: emoji,
          onclick: () => { onSelect(current === emoji ? '' : emoji); closePicker(); }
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

  function manageRow(cat, index) {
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
          HB.store.update(() => { cat.color = hex; }, ['categories']);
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
          HB.store.update(() => { cat.emoji = emoji; }, ['categories']);
        }
      })
    });
    const name = h('input', {
      type: 'text', class: 'form-control', value: cat.name, style: 'padding:5px 8px;flex:1;',
      onchange: () => {
        const value = name.value.trim();
        if (value) HB.store.update(() => { cat.name = value; }, ['categories']);
      }
    });
    const button = (title, text, onclick, extra = '') => h('button', { type: 'button', class: `btn btn-sm ${extra}`, title, text, onclick });

    const dragHandle = h('span', { class: 'cat-drag-handle', title: 'Drag to reorder', 'aria-hidden': 'true', text: '⋮⋮' });
    const row = h('div', { class: 'cat-manage-row', dataset: { categoryId: cat.id } },
      dragHandle,
      colorBtn,
      emojiBtn,
      name,
      h('span', { style: 'font-size:0.75rem;color:var(--text-dim);', text: countIn(cat.id) }),
      button('Move Up', '↑', () => swap(index, index - 1)),
      button('Move Down', '↓', () => swap(index, index + 1)),
      button('Toggle Visibility', cat.hidden ? 'Hidden' : 'Visible', () => toggleHidden(cat)),
      button('Set Default', cat.isDefault ? '★ Default' : '☆', () => makeDefault(cat)),
      button('Delete', '✕', () => remove(cat), 'btn-danger')
    );
    dragHandle.addEventListener('pointerdown', e => beginRowDrag(e, row, cat));
    return row;
  }

  function beginRowDrag(event, row, cat) {
    if (event.button !== 0) return;
    event.preventDefault();
    closePicker();
    const rect = row.getBoundingClientRect();
    const list = row.parentElement;
    const placeholder = h('div', { class: 'cat-manage-placeholder' });
    placeholder.style.height = `${rect.height}px`;
    list.insertBefore(placeholder, row);

    row.classList.add('drag-floating');
    row.style.width = `${rect.width}px`;
    row.style.left = `${rect.left}px`;
    row.style.top = `${rect.top}px`;
    document.body.appendChild(row);
    document.body.classList.add('is-group-dragging');

    rowDrag = {
      cat,
      row,
      list,
      placeholder,
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top
    };
  }

  function moveRowDrag(event) {
    if (!rowDrag || event.pointerId !== rowDrag.pointerId) return;
    rowDrag.row.style.left = `${event.clientX - rowDrag.offsetX}px`;
    rowDrag.row.style.top = `${event.clientY - rowDrag.offsetY}px`;

    const siblings = Array.from(rowDrag.list.querySelectorAll('.cat-manage-row'));
    const nextRow = siblings.find(el => {
      const r = el.getBoundingClientRect();
      return event.clientY < r.top + r.height / 2;
    });
    if (nextRow) {
      if (rowDrag.placeholder.nextElementSibling !== nextRow) {
        rowDrag.list.insertBefore(rowDrag.placeholder, nextRow);
      }
    } else {
      rowDrag.list.appendChild(rowDrag.placeholder);
    }
  }

  function endRowDrag(event) {
    if (!rowDrag || (event.pointerId != null && event.pointerId !== rowDrag.pointerId)) return;
    const finished = rowDrag;
    rowDrag = null;

    document.body.classList.remove('is-group-dragging');
    const nextEl = finished.placeholder.nextElementSibling;
    const nextCatId = nextEl?.classList.contains('cat-manage-row') ? nextEl.dataset.categoryId : null;

    if (finished.row.parentElement === document.body) finished.row.remove();
    if (finished.placeholder.parentElement) finished.placeholder.remove();

    mutate(s => {
      const idx = s.categories.findIndex(c => c.id === finished.cat.id);
      if (idx === -1) return;
      const [moved] = s.categories.splice(idx, 1);
      if (nextCatId) {
        const targetIdx = s.categories.findIndex(c => c.id === nextCatId);
        s.categories.splice(targetIdx >= 0 ? targetIdx : s.categories.length, 0, moved);
      } else {
        s.categories.push(moved);
      }
    });
  }

  function renderManageList() {
    closePicker();
    const list = clear(byId('catManageList'));
    state().categories.forEach((cat, index) => list.appendChild(manageRow(cat, index)));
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

    document.addEventListener('pointerdown', e => {
      const pop = byId('catPickerPopover');
      if (!pop?.classList.contains('open')) return;
      if (pop.contains(e.target) || activeAnchor?.contains(e.target)) return;
      closePicker();
    });
    byId('categoryModal').addEventListener('keydown', e => {
      if (e.key === 'Escape' && byId('catPickerPopover')?.classList.contains('open')) {
        e.stopPropagation();
        closePicker();
      }
    });

    window.addEventListener('pointermove', moveRowDrag);
    window.addEventListener('pointerup', endRowDrag);
    window.addEventListener('pointercancel', endRowDrag);

    ['categories', 'shortcuts', 'filter'].forEach(topic => HB.store.on(topic, renderBar));
    HB.events.on('app:ready', renderBar);
  }

  HB.categories = { add, setActive, openManager };
  HB.app.register('categories', init);
})();
