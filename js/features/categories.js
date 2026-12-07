/* categories.js — category pills above the grid, and the "Manage Categories" modal. */
(function () {
  const HB = window.HB;
  const { h, byId, clear, toast, modal } = HB.dom;
  const { ALL_CATEGORIES } = HB.constants;
  const state = () => HB.store.state;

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

    bar.appendChild(pill({ onclick: openManager }, '⚙ Manage'));
  }

  /* ---- Manage modal ---- */

  function openManager() {
    renderManageList();
    modal.open('categoryModal');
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

  function manageRow(cat, index) {
    // Colour/emoji/name edits don't rebuild the list: that would steal focus mid-edit.
    const color = h('input', {
      type: 'color', value: cat.color, title: 'Category color',
      style: 'width:28px;height:28px;border:none;background:none;cursor:pointer;',
      onchange: () => HB.store.update(() => { cat.color = color.value; }, ['categories'])
    });
    const emoji = h('input', {
      type: 'text', class: 'form-control', value: cat.emoji || '', placeholder: '😀', title: 'Category emoji', maxlength: 4,
      style: 'padding:5px 4px;width:40px;text-align:center;',
      onchange: () => HB.store.update(() => { cat.emoji = emoji.value.trim(); }, ['categories'])
    });
    const name = h('input', {
      type: 'text', class: 'form-control', value: cat.name, style: 'padding:5px 8px;flex:1;',
      onchange: () => {
        const value = name.value.trim();
        if (value) HB.store.update(() => { cat.name = value; }, ['categories']);
      }
    });
    const button = (title, text, onclick, extra = '') => h('button', { type: 'button', class: `btn btn-sm ${extra}`, title, text, onclick });

    return h('div', { class: 'cat-manage-row' },
      color,
      emoji,
      name,
      h('span', { style: 'font-size:0.75rem;color:var(--text-dim);', text: countIn(cat.id) }),
      button('Move Up', '↑', () => swap(index, index - 1)),
      button('Move Down', '↓', () => swap(index, index + 1)),
      button('Toggle Visibility', cat.hidden ? 'Hidden' : 'Visible', () => toggleHidden(cat)),
      button('Set Default', cat.isDefault ? '★ Default' : '☆', () => makeDefault(cat)),
      button('Delete', '✕', () => remove(cat), 'btn-danger')
    );
  }

  function renderManageList() {
    const list = clear(byId('catManageList'));
    state().categories.forEach((cat, index) => list.appendChild(manageRow(cat, index)));
  }

  function addFromForm() {
    const input = byId('newCatInput');
    const raw = input.value.trim();
    if (!raw) return;
    const match = raw.match(/^(\p{Extended_Pictographic})\s*(.+)$/u);
    input.value = '';
    add({ name: match ? match[2] : raw, emoji: match ? match[1] : '', color: byId('newCatColor').value });
    renderManageList();
  }

  function init() {
    byId('btnAddCategory').onclick = addFromForm;
    if (byId('btnManageCats')) byId('btnManageCats').onclick = openManager;
    byId('closeCategoryModal').onclick = () => modal.close('categoryModal');
    byId('doneCategoryModal').onclick = () => modal.close('categoryModal');

    ['categories', 'shortcuts', 'filter'].forEach(topic => HB.store.on(topic, renderBar));
    HB.events.on('app:ready', renderBar);
  }

  HB.categories = { add, setActive, openManager };
  HB.app.register('categories', init);
})();
