/*
 * widgetPicker.js — "+ Add widget" picker modal and per-widget config modal.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, byId, clear, toast } = HB.dom;
  const state = () => HB.store.state;

  const PICKER_ID = 'widgetPickerModal';
  const CONFIG_ID = 'widgetConfigModal';
  const PICKER_CATS = ['All', 'Board', 'Productivity', 'Developer', 'Utilities', 'Ambient'];
  let pendingConfigCommit = null;
  let activeCategory = 'All';

  function inferCategory(def) {
    if (def.category) return def.category;
    if (['category', 'pinned', 'link-list'].includes(def.type)) return 'Board';
    if (['todos', 'notes', 'pomodoro', 'alarms', 'focus-stats', 'calendar', 'countdowns', 'habits'].includes(def.type)) return 'Productivity';
    if (['snippets', 'calculator', 'timestamp', 'keygen'].includes(def.type)) return 'Developer';
    if (['service-status', 'iframe', 'ambient'].includes(def.type)) return 'Ambient';
    return 'Utilities';
  }

  function addWidgetToBoard(type, extraConfig = {}) {
    const def = HB.widgets.get(type);
    if (!def) return;
    const existing = state().widgets || [];
    if (!def.allowMultiple && existing.some(w => w.type === type)) {
      toast(`${def.title} is already on this board`);
      return;
    }

    const config = { ...extraConfig };
    if (type === 'category' && !config.categoryId) {
      const usedIds = new Set(existing.filter(w => w.type === 'category').map(w => w.config?.categoryId));
      const nextCat = (state().categories || []).find(c => !c.hidden && !usedIds.has(c.id))
        || (state().categories || [])[0];
      if (nextCat) config.categoryId = nextCat.id;
    }

    const created = HB.widgets.createWidget(type, { config, existing });
    if (!created) return;

    HB.store.update(s => {
      if (!Array.isArray(s.widgets)) s.widgets = [];
      s.widgets.push(created);
      if (type === 'category' && !s.settings.groupByCategory) {
        s.settings.groupByCategory = true;
      }
    }, ['widgets', 'prefs']);

    toast(`Added ${def.title} (${created.w}×${created.h})`);
  }

  function renderPickerList() {
    const list = byId('widgetPickerList');
    if (!list) return;
    clear(list);
    const existing = state().widgets || [];

    const tabsRow = h('div', { class: 'widget-picker-tabs', role: 'tablist', 'aria-label': 'Widget categories' },
      PICKER_CATS.map(cat => h('button', {
        type: 'button',
        class: `widget-picker-tab${activeCategory === cat ? ' active' : ''}`,
        role: 'tab',
        'aria-selected': String(activeCategory === cat),
        text: cat,
        onclick: () => {
          activeCategory = cat;
          renderPickerList();
        }
      }))
    );

    const grid = h('div', { class: 'widget-picker-grid' });
    HB.widgets.list()
      .filter(def => !def.hiddenInPicker)
      .filter(def => activeCategory === 'All' || inferCategory(def) === activeCategory)
      .forEach(def => {
        const alreadyExists = !def.allowMultiple && existing.some(w => w.type === def.type);
        const iconEl = def.icon && HB.ui.hasIcon(def.icon)
          ? HB.ui.icon(def.icon)
          : h('span', { text: '▦' });

        const btn = h('button', {
          type: 'button',
          class: `widget-picker-card${alreadyExists ? ' is-disabled' : ''}`,
          disabled: alreadyExists,
          onclick: () => {
            if (alreadyExists) return;
            HB.dom.modal.close(PICKER_ID);
            addWidgetToBoard(def.type);
          }
        },
          h('div', { class: 'widget-picker-icon', 'aria-hidden': 'true' }, iconEl),
          h('div', { class: 'widget-picker-copy' },
            h('div', { class: 'widget-picker-title-row' },
              h('strong', { text: def.title }),
              h('span', { class: 'widget-picker-size', text: `${def.defaultSize.w}×${def.defaultSize.h}` })
            ),
            h('span', { class: 'widget-picker-desc', text: alreadyExists ? 'Already on this board' : def.description })
          )
        );
        grid.appendChild(btn);
      });

    list.append(tabsRow, grid);
  }

  function openPicker() {
    renderPickerList();
    HB.dom.modal.open(PICKER_ID);
  }

  function openConfig(widgetId) {
    const widget = (state().widgets || []).find(w => w.id === widgetId);
    if (!widget) return;
    const def = HB.widgets.get(widget.type);
    if (!def || typeof def.renderConfig !== 'function') return;

    const titleEl = byId('widgetConfigTitle');
    const bodyEl = byId('widgetConfigBody');
    if (titleEl) titleEl.textContent = `${def.title} Settings`;
    clear(bodyEl);

    pendingConfigCommit = def.renderConfig(bodyEl, widget, nextConfig => {
      HB.store.update(s => {
        const target = (s.widgets || []).find(w => w.id === widgetId);
        if (target) target.config = { ...(target.config || {}), ...nextConfig };
      }, ['widgets']);
      toast(`${def.title} updated`);
    });

    HB.dom.modal.open(CONFIG_ID);
  }

  function init() {
    ['closeWidgetPicker', 'cancelWidgetPicker'].forEach(id => {
      const btn = byId(id);
      if (btn) btn.onclick = () => HB.dom.modal.close(PICKER_ID);
    });
    ['closeWidgetConfig', 'cancelWidgetConfig'].forEach(id => {
      const btn = byId(id);
      if (btn) btn.onclick = () => {
        pendingConfigCommit = null;
        HB.dom.modal.close(CONFIG_ID);
      };
    });

    const saveBtn = byId('saveWidgetConfig');
    if (saveBtn) {
      saveBtn.onclick = () => {
        if (typeof pendingConfigCommit === 'function') pendingConfigCommit();
        pendingConfigCommit = null;
        HB.dom.modal.close(CONFIG_ID);
      };
    }
  }

  HB.widgetPicker = {
    open: openPicker,
    openConfig,
    addWidget: addWidgetToBoard
  };
  HB.app.register('widgetPicker', init);
})();
