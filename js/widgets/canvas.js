/*
 * widgets/canvas.js — 12-column Homarr-style board canvas with always-editable
 * hover drag-and-drop, corner resize handles, quick size presets, and collision push-down.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, $$, clear, clamp, toast } = HB.dom;
  const state = () => HB.store.state;

  const DRAG_THRESHOLD = 6;
  let activeCleanups = [];
  let widgetDrag = null;
  let widgetResize = null;

  /* ---- Register standalone Shortcut Tile widget ---- */
  HB.widgets.register({
    type: 'shortcut',
    title: 'Shortcut Tile',
    description: 'Standalone shortcut placed directly on the 12-column canvas.',
    icon: 'external',
    allowMultiple: true,
    defaultSize: { w: 2, h: 1 },
    minSize: { w: 1, h: 1 },
    maxSize: { w: 4, h: 2 },
    presets: [
      { label: '1×1', w: 1, h: 1 },
      { label: '2×1', w: 2, h: 1 },
      { label: '3×1', w: 3, h: 1 }
    ],
    chromeless: true,
    hiddenInPicker: true,

    render(bodyEl, widget, ctx) {
      clear(bodyEl);
      const sc = (state().shortcuts || []).find(s => s.id === widget.config?.shortcutId);
      if (!sc) {
        bodyEl.appendChild(h('div', { class: 'widget-empty-compact', text: 'Shortcut removed' }));
        return;
      }
      const card = ctx.buildCard(sc, { pinnedCopy: true, inWidget: true });
      card.classList.add('widget-standalone-card');
      bodyEl.appendChild(card);
    }
  });

  function getColsForViewport() {
    const w = window.innerWidth;
    if (w <= 760) return 1;
    if (w <= 1050) return 6;
    return HB.constants.WIDGET_GRID_COLS || 12;
  }

  function getCanvasMetrics(canvas) {
    const cols = getColsForViewport();
    const style = getComputedStyle(canvas);
    const gap = parseFloat(style.columnGap) || HB.constants.WIDGET_GAP || 12;
    const rowHeight = HB.constants.WIDGET_ROW_HEIGHT || 84;
    const rect = canvas.getBoundingClientRect();
    const colWidth = Math.max(24, (rect.width - gap * (cols - 1)) / cols);
    return { cols, gap, rowHeight, rect, colWidth };
  }

  function runCleanups() {
    cancelInteractions();
    activeCleanups.forEach(fn => {
      try { fn(); } catch (err) { console.error('[canvas] widget cleanup error', err); }
    });
    activeCleanups = [];
  }

  function cancelInteractions() {
    if (widgetDrag) {
      if (widgetDrag.moved) {
        if (widgetDrag.tile.parentElement === document.body) widgetDrag.tile.remove();
        if (widgetDrag.placeholder?.parentElement) widgetDrag.placeholder.remove();
      }
      document.body.classList.remove('is-card-dragging');
      widgetDrag = null;
    }
    if (widgetResize) {
      if (widgetResize.badge?.parentElement) widgetResize.badge.remove();
      widgetResize.tile.classList.remove('is-resizing');
      document.body.classList.remove('is-widget-resizing');
      widgetResize = null;
    }
  }

  /**
   * When Group is ON and a board has shortcuts in non-hidden categories but zero
   * category widgets yet, seed resizable Category Group widgets once.
   */
  function seedCategoryWidgetsIfNeeded(groupByCategory) {
    if (!groupByCategory) return;
    const s = state();
    if (!Array.isArray(s.widgets)) s.widgets = [];
    const hasCatWidget = s.widgets.some(w => w.type === 'category');
    if (hasCatWidget) return;

    const catsWithItems = (s.categories || []).filter(cat =>
      !cat.hidden && (s.shortcuts || []).some(sc => sc.categoryId === cat.id)
    );
    if (!catsWithItems.length) return;

    catsWithItems.forEach(cat => {
      const count = (s.shortcuts || []).filter(sc => sc.categoryId === cat.id).length;
      const rows = count > 6 ? 4 : 3;
      const created = HB.widgets.createWidget('category', {
        config: { categoryId: cat.id },
        w: 6,
        h: rows,
        existing: s.widgets
      });
      if (created) s.widgets.push(created);
    });
    HB.store.save();
  }

  function removeWidget(widget) {
    const snapshot = { ...widget, config: { ...(widget.config || {}) } };
    const def = HB.widgets.get(widget.type);
    HB.store.update(s => {
      s.widgets = (s.widgets || []).filter(w => w.id !== widget.id);
    }, ['widgets']);
    toast(`Removed ${def ? def.title : 'widget'}`, {
      label: 'Undo',
      onClick: () => {
        HB.store.update(s => {
          if (!Array.isArray(s.widgets)) s.widgets = [];
          if (s.widgets.some(w => w.id === snapshot.id)) return;
          s.widgets.push(snapshot);
          s.widgets = HB.widgets.resolveCollisions(s.widgets, snapshot.id);
        }, ['widgets']);
      }
    });
  }

  function applyPreset(widgetId, w, h) {
    HB.store.update(s => {
      const target = (s.widgets || []).find(it => it.id === widgetId);
      if (!target) return;
      const cols = HB.constants.WIDGET_GRID_COLS || 12;
      const clamped = HB.widgets.clampSize(target, w, h, cols);
      target.w = clamped.w;
      target.h = clamped.h;
      target.x = clamp(target.x, 0, Math.max(0, cols - target.w));
      s.widgets = HB.widgets.resolveCollisions(s.widgets, target.id, cols);
    }, ['widgets']);
  }

  /* ---- Pointer Drag (2D snap-to-grid) ---- */

  function beginWidgetDrag(event, tile, widget, canvas) {
    if (event.button !== 0) return;
    if (event.target.closest('button, input, select, textarea, a, .widget-resize-handle')) return;
    if (getColsForViewport() <= 1) return;

    const rect = tile.getBoundingClientRect();
    widgetDrag = {
      widget,
      tile,
      canvas,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      targetX: widget.x,
      targetY: widget.y,
      moved: false,
      placeholder: null
    };
  }

  function onPointerMove(event) {
    if (widgetResize && event.pointerId === widgetResize.pointerId) {
      const r = widgetResize;
      const m = getCanvasMetrics(r.canvas);
      const dx = event.clientX - r.startX;
      const dy = event.clientY - r.startY;
      const dCols = Math.round(dx / (m.colWidth + m.gap));
      const dRows = Math.round(dy / (m.rowHeight + m.gap));
      const maxAvailableW = Math.max(1, m.cols - r.widget.x);
      const next = HB.widgets.clampSize(r.widget, r.origW + dCols, r.origH + dRows, m.cols);
      r.nextW = Math.min(next.w, maxAvailableW);
      r.nextH = next.h;
      r.tile.style.gridColumn = `${r.widget.x + 1} / span ${r.nextW}`;
      r.tile.style.gridRow = `${r.widget.y + 1} / span ${r.nextH}`;
      r.badge.textContent = `${r.nextW}×${r.nextH}`;
      return;
    }

    if (!widgetDrag || event.pointerId !== widgetDrag.pointerId) return;
    const d = widgetDrag;
    const dx = event.clientX - d.startX;
    const dy = event.clientY - d.startY;
    if (!d.moved) {
      if (Math.hypot(dx, dy) <= DRAG_THRESHOLD) return;
      d.moved = true;
      const ph = h('div', { class: 'widget-placeholder' });
      ph.style.gridColumn = `${d.widget.x + 1} / span ${d.widget.w}`;
      ph.style.gridRow = `${d.widget.y + 1} / span ${d.widget.h}`;
      d.placeholder = ph;
      d.canvas.insertBefore(ph, d.tile);

      d.tile.classList.add('widget-floating');
      d.tile.style.width = `${d.width}px`;
      d.tile.style.height = `${d.height}px`;
      d.tile.style.left = `${event.clientX - d.offsetX}px`;
      d.tile.style.top = `${event.clientY - d.offsetY}px`;
      document.body.appendChild(d.tile);
      document.body.classList.add('is-card-dragging');
    }

    d.tile.style.left = `${event.clientX - d.offsetX}px`;
    d.tile.style.top = `${event.clientY - d.offsetY}px`;

    const m = getCanvasMetrics(d.canvas);
    const tileLeft = event.clientX - d.offsetX - m.rect.left;
    const tileTop = event.clientY - d.offsetY - m.rect.top;
    const col = clamp(Math.round(tileLeft / (m.colWidth + m.gap)), 0, Math.max(0, m.cols - d.widget.w));
    const row = Math.max(0, Math.round(tileTop / (m.rowHeight + m.gap)));
    d.targetX = col;
    d.targetY = row;
    d.placeholder.style.gridColumn = `${col + 1} / span ${Math.min(d.widget.w, m.cols)}`;
    d.placeholder.style.gridRow = `${row + 1} / span ${d.widget.h}`;
  }

  function onPointerUp(event) {
    if (widgetResize && (event.pointerId == null || event.pointerId === widgetResize.pointerId)) {
      const r = widgetResize;
      widgetResize = null;
      if (r.badge?.parentElement) r.badge.remove();
      r.tile.classList.remove('is-resizing');
      document.body.classList.remove('is-widget-resizing');

      if (r.nextW !== r.origW || r.nextH !== r.origH) {
        HB.store.update(s => {
          const target = (s.widgets || []).find(w => w.id === r.widget.id);
          if (!target) return;
          target.w = r.nextW;
          target.h = r.nextH;
          s.widgets = HB.widgets.resolveCollisions(s.widgets, target.id, HB.constants.WIDGET_GRID_COLS || 12);
        }, ['widgets']);
      }
      return;
    }

    if (!widgetDrag || (event.pointerId != null && event.pointerId !== widgetDrag.pointerId)) return;
    const d = widgetDrag;
    widgetDrag = null;
    document.body.classList.remove('is-card-dragging');
    if (!d.moved) return;

    if (d.isShortcutItem) d.tile.dataset.dragMoved = 'true';
    if (d.tile.parentElement === document.body) d.tile.remove();
    if (d.placeholder?.parentElement) d.placeholder.remove();

    const targetX = d.targetX;
    const targetY = d.targetY;

    if (d.isShortcutItem) {
      const renderedCards = $$('.canvas-shortcut-card', d.canvas);
      const renderedPos = new Map();
      renderedCards.forEach(el => {
        const id = el.dataset.id;
        const c = Number(el.dataset.col);
        const r = Number(el.dataset.row);
        if (id && Number.isInteger(c) && Number.isInteger(r)) {
          renderedPos.set(id, { col: c, row: r });
        }
      });

      HB.store.update(s => {
        const list = s.shortcuts || [];
        // Freeze current visual positions of sibling shortcuts so they don't snap to top-left.
        list.forEach(item => {
          if (item.id !== d.shortcutId && !item.slot && renderedPos.has(item.id)) {
            item.slot = renderedPos.get(item.id);
          }
        });

        const sc = list.find(item => item.id === d.shortcutId);
        if (!sc) return;

        // If dropping onto another shortcut, swap them cleanly instead of bouncing to top-left.
        const targetRect = { x: targetX, y: targetY, w: d.widget.w, h: d.widget.h };
        const occupant = list.find(item =>
          item.id !== sc.id && item.slot &&
          HB.widgets.rectsOverlap(targetRect, { x: item.slot.col, y: item.slot.row, w: d.widget.w, h: 1 })
        );
        if (occupant) {
          occupant.slot = { col: d.widget.x, row: d.widget.y };
        }
        sc.slot = { col: targetX, row: targetY };

        // Push any widgets that collide with this shortcut downward.
        const cols = HB.constants.WIDGET_GRID_COLS || 12;
        const virtualItems = [
          { id: '__sc_anchor__', x: targetX, y: targetY, w: d.widget.w, h: d.widget.h },
          ...(s.widgets || [])
        ];
        const resolved = HB.widgets.resolveCollisions(virtualItems, '__sc_anchor__', cols);
        s.widgets = resolved.filter(it => it.id !== '__sc_anchor__');
      }, ['shortcuts', 'widgets']);
      return;
    }

    HB.store.update(s => {
      const target = (s.widgets || []).find(w => w.id === d.widget.id);
      if (!target) return;
      const cols = HB.constants.WIDGET_GRID_COLS || 12;
      target.x = targetX;
      target.y = targetY;
      s.widgets = HB.widgets.resolveCollisions(s.widgets, target.id, cols);

      // Push any colliding placed shortcuts downward below the moved widget instead of bouncing to top-left.
      const cardStyle = s.settings.cardStyle || 'detailed';
      const scW = cardStyle === 'icons' ? 1 : 2;
      const movedRect = { x: target.x, y: target.y, w: target.w, h: target.h };
      (s.shortcuts || []).forEach(sc => {
        if (!sc.slot) return;
        const scRect = { x: sc.slot.col, y: sc.slot.row, w: scW, h: 1 };
        if (HB.widgets.rectsOverlap(movedRect, scRect)) {
          sc.slot = { col: sc.slot.col, row: target.y + target.h };
        }
      });
    }, ['widgets', 'shortcuts']);
  }

  function beginWidgetResize(event, tile, widget, canvas) {
    if (event.button !== 0 || getColsForViewport() <= 1) return;
    event.preventDefault();
    event.stopPropagation();

    const badge = h('div', { class: 'widget-size-badge', text: `${widget.w}×${widget.h}` });
    tile.appendChild(badge);
    tile.classList.add('is-resizing');
    document.body.classList.add('is-widget-resizing');

    widgetResize = {
      widget,
      tile,
      canvas,
      badge,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origW: widget.w,
      origH: widget.h,
      nextW: widget.w,
      nextH: widget.h
    };
  }

  /* ---- Render Tile ---- */

  function buildControls(widget, def) {
    const controls = h('div', { class: 'widget-controls' });

    if (def.presets && def.presets.length) {
      const presetsWrap = h('div', { class: 'widget-presets' });
      def.presets.forEach(p => {
        const isCurrent = widget.w === p.w && widget.h === p.h;
        presetsWrap.appendChild(
          h('button', {
            type: 'button',
            class: `widget-preset-btn${isCurrent ? ' active' : ''}`,
            title: `Resize to ${p.label}`,
            text: p.label,
            onclick: e => {
              e.stopPropagation();
              applyPreset(widget.id, p.w, p.h);
            }
          })
        );
      });
      controls.appendChild(presetsWrap);
    }

    if (typeof def.renderConfig === 'function' || def.resizable !== false) {
      controls.appendChild(
        h('button', {
          type: 'button',
          class: 'icon-btn widget-ctrl-btn',
          title: `${def.title} settings`,
          'aria-label': `${def.title} settings`,
          text: '⚙',
          onclick: e => {
            e.stopPropagation();
            HB.widgetPicker?.openConfig(widget.id);
          }
        })
      );
    }

    controls.appendChild(
      h('button', {
        type: 'button',
        class: 'icon-btn widget-ctrl-btn widget-ctrl-danger',
        title: `Remove ${def.title}`,
        'aria-label': `Remove ${def.title}`,
        text: '✕',
        onclick: e => {
          e.stopPropagation();
          removeWidget(widget);
        }
      })
    );
    return controls;
  }

  function renderTile(widget, canvas, ctx, cols) {
    const def = HB.widgets.get(widget.type);
    if (!def) return null;

    const bounds = HB.widgets.getSizeBounds(widget, cols);
    const clamped = HB.widgets.clampSize(widget, widget.w, widget.h, cols);
    const tileW = Math.min(clamped.w, cols);
    const tileX = clamp(widget.x, 0, Math.max(0, cols - tileW));

    const tile = h('section', {
      class: `widget-tile widget-type-${widget.type}${def.chromeless ? ' widget-chromeless' : ''}`,
      dataset: { widgetId: widget.id, widgetType: widget.type }
    });

    if (cols > 1) {
      tile.style.gridColumn = `${tileX + 1} / span ${tileW}`;
      tile.style.gridRow = `${widget.y + 1} / span ${clamped.h}`;
    }

    const controls = buildControls(widget, def);

    if (!def.chromeless) {
      const hdrInfo = typeof def.getHeader === 'function'
        ? def.getHeader(widget)
        : { title: def.title };
      const headerLeft = h('div', { class: 'widget-header-left' },
        h('span', { class: 'widget-drag-grip', title: 'Drag widget to reposition', 'aria-hidden': 'true' }, HB.ui.icon('grip')),
        hdrInfo.dotColor ? h('span', { class: 'cat-dot', style: { background: hdrInfo.dotColor } }) : null,
        h('h3', { class: 'widget-title', text: hdrInfo.title || def.title }),
        hdrInfo.meta ? h('span', { class: 'widget-meta', text: hdrInfo.meta }) : null
      );
      const headerRight = h('div', { class: 'widget-header-right' },
        hdrInfo.headerAction
          ? h('button', {
              type: 'button',
              class: 'btn btn-sm widget-header-action',
              title: hdrInfo.headerAction.title || hdrInfo.headerAction.label,
              text: hdrInfo.headerAction.label,
              onclick: e => { e.stopPropagation(); hdrInfo.headerAction.onClick(); }
            })
          : null,
        controls
      );
      const header = h('header', { class: 'widget-header' }, headerLeft, headerRight);
      header.addEventListener('pointerdown', e => beginWidgetDrag(e, tile, widget, canvas));
      tile.appendChild(header);
    } else {
      const floatBar = h('div', { class: 'widget-chromeless-bar' },
        h('span', { class: 'widget-drag-grip', title: 'Drag tile', 'aria-hidden': 'true' }, HB.ui.icon('grip')),
        controls
      );
      floatBar.addEventListener('pointerdown', e => beginWidgetDrag(e, tile, widget, canvas));
      tile.appendChild(floatBar);
    }

    const body = h('div', { class: 'widget-body' });
    tile.appendChild(body);

    if (def.resizable !== false) {
      const resizeHandle = h('div', {
        class: 'widget-resize-handle',
        title: `Drag to resize (${bounds.minW}×${bounds.minH} – ${bounds.maxW}×${bounds.maxH})`,
        'aria-hidden': 'true'
      });
      resizeHandle.addEventListener('pointerdown', e => beginWidgetResize(e, tile, widget, canvas));
      tile.appendChild(resizeHandle);
    }

    try {
      const cleanup = def.render(body, widget, ctx);
      if (typeof cleanup === 'function') activeCleanups.push(cleanup);
    } catch (err) {
      console.error(`[canvas] widget "${widget.type}" failed to render`, err);
      body.appendChild(h('div', { class: 'widget-empty-compact', text: `Widget error: ${err.message}` }));
    }
    return tile;
  }

  function beginShortcutCanvasDrag(event, tile, virtualRect, shortcutId, canvas) {
    if (event.button !== 0) return;
    if (event.target.closest('.card-actions, button, input')) return;
    if (getColsForViewport() <= 1) return;

    const rect = tile.getBoundingClientRect();
    widgetDrag = {
      isShortcutItem: true,
      shortcutId,
      widget: virtualRect,
      tile,
      canvas,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      targetX: virtualRect.x,
      targetY: virtualRect.y,
      moved: false,
      placeholder: null
    };
  }

  function render(container, { visibleShortcuts, buildCard, groupByCategory }) {
    runCleanups();
    seedCategoryWidgetsIfNeeded(groupByCategory);

    const allWidgets = state().widgets || [];
    const widgetsToShow = groupByCategory
      ? allWidgets
      : allWidgets.filter(w => w.type !== 'category');

    const shortcutsOnCanvas = !groupByCategory
      ? (visibleShortcuts || []).filter(sc =>
          !widgetsToShow.some(w => w.type === 'shortcut' && w.config?.shortcutId === sc.id)
        )
      : [];

    if (!widgetsToShow.length && !shortcutsOnCanvas.length) {
      return { renderedCount: 0, hasCategoryWidgets: false, renderedShortcuts: false };
    }

    const cols = getColsForViewport();
    const canvas = h('div', {
      class: 'board-canvas',
      dataset: { cols: String(cols) }
    });

    const ctx = { visibleShortcuts, buildCard };
    const occupied = [];

    widgetsToShow.forEach(w => {
      const tile = renderTile(w, canvas, ctx, cols);
      if (tile) {
        canvas.appendChild(tile);
        const clamped = HB.widgets.clampSize(w, w.w, w.h, cols);
        const tileW = Math.min(clamped.w, cols);
        const tileX = clamp(w.x, 0, Math.max(0, cols - tileW));
        occupied.push({ x: tileX, y: w.y, w: tileW, h: clamped.h });
      }
    });

    if (shortcutsOnCanvas.length) {
      const cardStyle = state().settings.cardStyle || 'detailed';
      const defaultW = cardStyle === 'icons' ? 1 : (cols >= 6 ? 2 : 1);
      const tileW = Math.min(defaultW, cols);

      const placedMap = new Map();

      // Pass 1: honor every shortcut's explicit slot first (pushing down locally if blocked, never snapping to top-left).
      shortcutsOnCanvas.forEach(sc => {
        if (!sc.slot || !Number.isInteger(sc.slot.col) || !Number.isInteger(sc.slot.row) ||
            sc.slot.col < 0 || sc.slot.row < 0) return;
        const safeCol = clamp(sc.slot.col, 0, Math.max(0, cols - tileW));
        let row = sc.slot.row;
        let guard = 0;
        while (guard < 200) {
          const cand = { x: safeCol, y: row, w: tileW, h: 1 };
          if (!occupied.some(o => HB.widgets.rectsOverlap(cand, o))) break;
          row += 1;
          guard += 1;
        }
        const rect = { id: `sc-${sc.id}`, x: safeCol, y: row, w: tileW, h: 1 };
        occupied.push(rect);
        placedMap.set(sc.id, rect);
      });

      // Pass 2: auto-place shortcuts that have no explicit slot yet.
      shortcutsOnCanvas.forEach(sc => {
        if (placedMap.has(sc.id)) return;
        const pos = HB.widgets.findNextFreeSpot(occupied, tileW, 1, cols);
        const rect = { id: `sc-${sc.id}`, x: pos.x, y: pos.y, w: tileW, h: 1 };
        occupied.push(rect);
        placedMap.set(sc.id, rect);
      });

      shortcutsOnCanvas.forEach(sc => {
        const rect = placedMap.get(sc.id);
        const card = buildCard(sc, { pinnedCopy: true, inWidget: true });
        card.classList.add('canvas-shortcut-card');
        card.dataset.col = String(rect.x);
        card.dataset.row = String(rect.y);
        if (cols > 1) {
          card.style.gridColumn = `${rect.x + 1} / span ${rect.w}`;
          card.style.gridRow = `${rect.y + 1} / span ${rect.h}`;
        }
        card.addEventListener('pointerdown', e => beginShortcutCanvasDrag(e, card, rect, sc.id, canvas));
        card.addEventListener('click', e => {
          if (card.dataset.dragMoved === 'true') {
            e.preventDefault();
            e.stopPropagation();
            card.dataset.dragMoved = 'false';
          }
        });
        canvas.appendChild(card);
      });
    }

    container.appendChild(canvas);
    return {
      renderedCount: widgetsToShow.length,
      hasCategoryWidgets: widgetsToShow.some(w => w.type === 'category'),
      renderedShortcuts: shortcutsOnCanvas.length > 0
    };
  }

  function init() {
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }

  /**
   * Tightly pack the active board's visible widgets and clear scattered shortcut slots
   * so everything snaps neatly into the 12-column grid with zero gaps.
   */
  function autoPack({ silent = false } = {}) {
    const cols = HB.constants.WIDGET_GRID_COLS || 12;
    HB.store.update(s => {
      const grouped = !!s.settings.groupByCategory;
      if (!Array.isArray(s.widgets)) s.widgets = [];

      if (grouped) {
        // Ensure every visible category with shortcuts has a category widget before packing.
        const hasCatWidget = s.widgets.some(w => w.type === 'category');
        if (!hasCatWidget) {
          const catsWithItems = (s.categories || []).filter(cat =>
            !cat.hidden && (s.shortcuts || []).some(sc => sc.categoryId === cat.id)
          );
          catsWithItems.forEach(cat => {
            const count = (s.shortcuts || []).filter(sc => sc.categoryId === cat.id).length;
            const created = HB.widgets.createWidget('category', {
              config: { categoryId: cat.id },
              w: 6,
              h: count > 6 ? 4 : 3,
              existing: s.widgets
            });
            if (created) s.widgets.push(created);
          });
        }
        s.widgets = HB.widgets.packAll(s.widgets, cols);
      } else {
        const visible = s.widgets.filter(w => w.type !== 'category');
        const hiddenCats = s.widgets.filter(w => w.type === 'category');
        const packedVisible = HB.widgets.packAll(visible, cols);
        s.widgets = [...packedVisible, ...hiddenCats];
        (s.shortcuts || []).forEach(sc => { delete sc.slot; });
      }
    }, ['widgets', 'shortcuts']);

    if (!silent) toast('Board auto-packed');
  }

  HB.boardCanvas = {
    render,
    cleanup: runCleanups,
    cancelInteractions,
    autoPack
  };
  HB.app.register('boardCanvas', init);
})();
