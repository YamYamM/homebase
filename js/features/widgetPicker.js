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

    const created = HB.widgets.createWidget(type, { config, existing: [] });
    if (!created) return;

    const visibleRange = HB.boardCanvas?.getVisibleRowRange?.(created.h) || { firstRow: 0, lastRow: 4 };
    HB.boardCanvas?.prepareFlip?.({ addedId: created.id });

    HB.store.update(s => {
      if (!Array.isArray(s.widgets)) s.widgets = [];
      if (type === 'category' && !s.settings.groupByCategory) {
        if (HB.boardCanvas?.applyGroupModeTransition) {
          HB.boardCanvas.applyGroupModeTransition(s, true);
        } else {
          s.settings.groupByCategory = true;
        }
      }
      HB.widgets.placeWidgetVisibly(s, created, visibleRange);
      if (s.settings.groupByCategory) HB.boardCanvas?.markGroupedCustomized?.(s);
    }, ['widgets', 'shortcuts', 'prefs']);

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
    const hasCustomConfig = def && typeof def.renderConfig === 'function';
    const isResizable = def && def.resizable !== false;
    if (!def || (!hasCustomConfig && !isResizable)) return;

    const titleEl = byId('widgetConfigTitle');
    const bodyEl = byId('widgetConfigBody');
    if (titleEl) titleEl.textContent = `${def.title} Settings`;
    clear(bodyEl);

    let customPatch = null;
    const customCommit = hasCustomConfig
      ? def.renderConfig(bodyEl, widget, nextConfig => {
          customPatch = nextConfig;
        })
      : null;

    let readBounds = null;
    if (isResizable) {
      const cols = HB.constants.WIDGET_GRID_COLS || 12;
      const maxHLimit = 12;
      const bounds = HB.widgets.getSizeBounds(widget, cols);

      const makeNumInput = (val, max, label) => h('input', {
        type: 'number',
        class: 'form-control widget-bounds-input',
        min: 1,
        max,
        step: 1,
        value: String(val),
        'aria-label': label
      });

      const minWIn = makeNumInput(bounds.minW, cols, 'Minimum width in columns');
      const maxWIn = makeNumInput(bounds.maxW, cols, 'Maximum width in columns');
      const minHIn = makeNumInput(bounds.minH, maxHLimit, 'Minimum height in rows');
      const maxHIn = makeNumInput(bounds.maxH, maxHLimit, 'Maximum height in rows');

      const resetBoundsBtn = h('button', {
        type: 'button',
        class: 'btn btn-sm',
        text: 'Reset defaults',
        title: `Reset to ${bounds.defaultMinW}×${bounds.defaultMinH} – ${bounds.defaultMaxW}×${bounds.defaultMaxH}`,
        onclick: () => {
          minWIn.value = String(bounds.defaultMinW);
          maxWIn.value = String(bounds.defaultMaxW);
          minHIn.value = String(bounds.defaultMinH);
          maxHIn.value = String(bounds.defaultMaxH);
        }
      });

      const section = h('div', { class: `widget-bounds-section${hasCustomConfig ? ' has-divider' : ''}` },
        h('div', { class: 'widget-bounds-head' },
          h('span', { class: 'widget-bounds-title', text: 'Size Limits (Grid Units)' }),
          resetBoundsBtn
        ),
        h('div', { class: 'widget-bounds-grid' },
          h('label', { class: 'widget-bounds-field' }, h('span', { text: 'Min Width' }), minWIn),
          h('label', { class: 'widget-bounds-field' }, h('span', { text: 'Max Width' }), maxWIn),
          h('label', { class: 'widget-bounds-field' }, h('span', { text: 'Min Height' }), minHIn),
          h('label', { class: 'widget-bounds-field' }, h('span', { text: 'Max Height' }), maxHIn)
        ),
        h('p', {
          class: 'status-text',
          text: `Current: ${widget.w}×${widget.h} · Default: ${bounds.defaultMinW}×${bounds.defaultMinH} – ${bounds.defaultMaxW}×${bounds.defaultMaxH} (max ${cols}×${maxHLimit})`
        })
      );
      bodyEl.appendChild(section);

      readBounds = () => {
        const clampNum = (raw, lo, hi, fallback) => {
          const n = Math.round(Number(raw));
          if (!Number.isFinite(n)) return fallback;
          return Math.min(hi, Math.max(lo, n));
        };
        const minW = clampNum(minWIn.value, 1, cols, bounds.defaultMinW);
        const maxW = Math.max(minW, clampNum(maxWIn.value, 1, cols, bounds.defaultMaxW));
        const minH = clampNum(minHIn.value, 1, maxHLimit, bounds.defaultMinH);
        const maxH = Math.max(minH, clampNum(maxHIn.value, 1, maxHLimit, bounds.defaultMaxH));
        const isDefault = (
          minW === bounds.defaultMinW &&
          maxW === bounds.defaultMaxW &&
          minH === bounds.defaultMinH &&
          maxH === bounds.defaultMaxH
        );
        return isDefault ? null : { minW, minH, maxW, maxH };
      };
    }

    pendingConfigCommit = () => {
      if (typeof customCommit === 'function') customCommit();
      const nextBounds = readBounds ? readBounds() : undefined;

      HB.boardCanvas?.prepareFlip?.();
      HB.store.update(s => {
        const target = (s.widgets || []).find(w => w.id === widgetId);
        if (!target) return;
        const nextCfg = { ...(target.config || {}), ...(customPatch || {}) };
        if (readBounds) {
          if (nextBounds) nextCfg.sizeBounds = nextBounds;
          else delete nextCfg.sizeBounds;
        }
        target.config = nextCfg;

        if (readBounds) {
          const cols = HB.constants.WIDGET_GRID_COLS || 12;
          const clamped = HB.widgets.clampSize(target, target.w, target.h, cols);
          const changed = clamped.w !== target.w || clamped.h !== target.h;
          target.w = clamped.w;
          target.h = clamped.h;
          target.x = HB.dom.clamp(target.x, 0, Math.max(0, cols - target.w));
          if (changed) {
            HB.widgets.resolveBoardState(s, [target.id], cols);
          }
        }
      }, ['widgets', 'shortcuts']);
      toast(`${def.title} updated`);
    };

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
