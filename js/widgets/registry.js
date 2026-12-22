/*
 * widgets/registry.js — board widget registry, per-widget size bounds,
 * 12-column grid packing, and Homarr-style collision resolution.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { clamp, uid } = HB.dom;

  const registry = new Map();
  const order = [];

  function register(def) {
    if (!def || !def.type) return;
    if (!registry.has(def.type)) order.push(def.type);
    registry.set(def.type, {
      allowMultiple: true,
      defaultSize: { w: 4, h: 3 },
      minSize: { w: 2, h: 2 },
      maxSize: { w: 12, h: 8 },
      presets: [],
      ...def
    });
  }

  function get(type) {
    return registry.get(type) || null;
  }

  function list() {
    return order.map(type => registry.get(type)).filter(Boolean);
  }

  const MAX_WIDGET_HEIGHT = 12;

  function getSizeBounds(typeOrWidget, cols = HB.constants.WIDGET_GRID_COLS || 12) {
    const isObj = typeOrWidget && typeof typeOrWidget === 'object';
    const type = isObj ? typeOrWidget.type : typeOrWidget;
    const custom = isObj && typeOrWidget.config && typeof typeOrWidget.config.sizeBounds === 'object'
      ? typeOrWidget.config.sizeBounds
      : null;
    const def = get(type);

    const defMinW = def ? Math.min(def.minSize.w, cols) : 1;
    const defMaxW = def ? Math.min(def.maxSize.w, cols) : cols;
    const defMinH = def ? Math.min(def.minSize.h, MAX_WIDGET_HEIGHT) : 1;
    const defMaxH = def ? Math.min(def.maxSize.h, MAX_WIDGET_HEIGHT) : 10;

    let minW = custom && Number.isFinite(Number(custom.minW)) ? clamp(Math.round(Number(custom.minW)), 1, cols) : defMinW;
    let maxW = custom && Number.isFinite(Number(custom.maxW)) ? clamp(Math.round(Number(custom.maxW)), 1, cols) : defMaxW;
    let minH = custom && Number.isFinite(Number(custom.minH)) ? clamp(Math.round(Number(custom.minH)), 1, MAX_WIDGET_HEIGHT) : defMinH;
    let maxH = custom && Number.isFinite(Number(custom.maxH)) ? clamp(Math.round(Number(custom.maxH)), 1, MAX_WIDGET_HEIGHT) : defMaxH;

    if (minW > maxW) maxW = minW;
    if (minH > maxH) maxH = minH;

    return {
      minW,
      minH,
      maxW,
      maxH,
      defaultMinW: defMinW,
      defaultMinH: defMinH,
      defaultMaxW: defMaxW,
      defaultMaxH: defMaxH,
      isCustom: !!custom
    };
  }

  function clampSize(typeOrWidget, w, h, cols = HB.constants.WIDGET_GRID_COLS || 12) {
    const type = typeOrWidget && typeof typeOrWidget === 'object' ? typeOrWidget.type : typeOrWidget;
    const def = get(type);
    const bounds = getSizeBounds(typeOrWidget, cols);
    return {
      w: clamp(Math.round(Number(w) || (def ? def.defaultSize.w : 4)), bounds.minW, bounds.maxW),
      h: clamp(Math.round(Number(h) || (def ? def.defaultSize.h : 3)), bounds.minH, bounds.maxH)
    };
  }

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function getShortcutWidth(cardStyle, cols = HB.constants.WIDGET_GRID_COLS || 12) {
    return cardStyle === 'icons' ? 1 : (cols >= 6 ? 2 : 1);
  }

  function hasValidSlot(sc) {
    return Boolean(
      sc && sc.slot && typeof sc.slot === 'object' &&
      Number.isInteger(sc.slot.col) && Number.isInteger(sc.slot.row) &&
      sc.slot.col >= 0 && sc.slot.row >= 0
    );
  }

  function findNextFreeSpot(items, w, h, cols = HB.constants.WIDGET_GRID_COLS || 12, startY = 0) {
    const safeW = Math.min(w, cols);
    const baseY = Math.max(0, startY);
    const maxY = Math.max(baseY, items.reduce((acc, it) => Math.max(acc, (it.y || 0) + (it.h || 1)), 0));
    for (let y = baseY; y <= maxY + 1; y++) {
      for (let x = 0; x <= cols - safeW; x++) {
        const candidate = { x, y, w: safeW, h };
        if (!items.some(it => rectsOverlap(candidate, it))) {
          return { x, y };
        }
      }
    }
    return { x: 0, y: maxY };
  }

  /**
   * Push overlapping items downward cleanly while keeping every anchor fixed
   * at its requested (x, y, w, h) and leaving non-colliding items completely sticky.
   */
  function resolveCanvasLayout(items, anchorIds = [], cols = HB.constants.WIDGET_GRID_COLS || 12) {
    const anchorSet = anchorIds instanceof Set
      ? anchorIds
      : new Set(Array.isArray(anchorIds) ? anchorIds : (anchorIds ? [anchorIds] : []));
    const listCopy = items.map(it => {
      const w = Math.min(it.w, cols);
      return {
        ...it,
        w,
        x: clamp(it.x, 0, Math.max(0, cols - w)),
        y: Math.max(0, it.y)
      };
    });

    const anchors = listCopy.filter(it => anchorSet.has(it.id));
    const others = listCopy
      .filter(it => !anchorSet.has(it.id))
      .sort((a, b) => (a.y - b.y) || (a.x - b.x));

    const placed = [...anchors];
    others.forEach(item => {
      let guard = 0;
      while (guard < 250) {
        const hit = placed.find(other => rectsOverlap(item, other));
        if (!hit) break;
        item.y = hit.y + hit.h;
        guard++;
      }
      placed.push(item);
    });

    const byIdMap = new Map(placed.map(it => [it.id, it]));
    return items.map(it => byIdMap.get(it.id) || it);
  }

  /**
   * Push overlapping widgets downward cleanly while keeping `anchorId` fixed
   * at its requested (x, y, w, h) position.
   */
  function resolveCollisions(items, anchorId, cols = HB.constants.WIDGET_GRID_COLS || 12) {
    return resolveCanvasLayout(items, anchorId ? [anchorId] : [], cols);
  }

  function getStandaloneShortcutIds(widgets) {
    return new Set(
      (widgets || [])
        .filter(w => w.type === 'shortcut' && w.config?.shortcutId)
        .map(w => w.config.shortcutId)
    );
  }

  /**
   * Guarantee every shortcut has a canonical 12-column sticky slot without
   * disturbing any shortcut that already has one.
   */
  function ensureStickySlots(state, cols = HB.constants.WIDGET_GRID_COLS || 12) {
    if (!state || !Array.isArray(state.shortcuts)) return false;
    const scW = getShortcutWidth(state.settings?.cardStyle || 'detailed', cols);
    const widgets = (state.widgets || []).filter(w => w.type !== 'category');
    const standaloneIds = getStandaloneShortcutIds(widgets);
    const occupied = [];

    widgets.forEach(w => {
      const clamped = clampSize(w, w.w, w.h, cols);
      const tileW = Math.min(clamped.w, cols);
      occupied.push({
        x: clamp(w.x, 0, Math.max(0, cols - tileW)),
        y: Math.max(0, w.y),
        w: tileW,
        h: clamped.h
      });
    });

    state.shortcuts.forEach(sc => {
      if (standaloneIds.has(sc.id) || !hasValidSlot(sc)) return;
      occupied.push({
        x: clamp(sc.slot.col, 0, Math.max(0, cols - scW)),
        y: sc.slot.row,
        w: scW,
        h: 1
      });
    });

    let changed = false;
    state.shortcuts.forEach(sc => {
      if (hasValidSlot(sc)) return;
      const standalone = (state.widgets || []).find(w => w.type === 'shortcut' && w.config?.shortcutId === sc.id);
      if (standalone) {
        sc.slot = { col: Math.max(0, standalone.x), row: Math.max(0, standalone.y) };
        changed = true;
        return;
      }
      const pos = findNextFreeSpot(occupied, scW, 1, cols);
      sc.slot = { col: pos.x, row: pos.y };
      occupied.push({ x: pos.x, y: pos.y, w: scW, h: 1 });
      changed = true;
    });

    return changed;
  }

  /**
   * Assign a sticky slot to a newly created shortcut right away, keeping all
   * existing shortcuts locked in their current positions.
   */
  function assignShortcutSlot(state, shortcut, cols = HB.constants.WIDGET_GRID_COLS || 12) {
    if (!state || !shortcut) return null;
    ensureStickySlots(state, cols);
    const scW = getShortcutWidth(state.settings?.cardStyle || 'detailed', cols);
    const widgets = (state.widgets || []).filter(w => w.type !== 'category');
    const standaloneIds = getStandaloneShortcutIds(widgets);
    const occupied = [];

    widgets.forEach(w => {
      const clamped = clampSize(w, w.w, w.h, cols);
      const tileW = Math.min(clamped.w, cols);
      occupied.push({
        x: clamp(w.x, 0, Math.max(0, cols - tileW)),
        y: Math.max(0, w.y),
        w: tileW,
        h: clamped.h
      });
    });

    (state.shortcuts || []).forEach(sc => {
      if (sc.id === shortcut.id || standaloneIds.has(sc.id) || !hasValidSlot(sc)) return;
      occupied.push({
        x: clamp(sc.slot.col, 0, Math.max(0, cols - scW)),
        y: sc.slot.row,
        w: scW,
        h: 1
      });
    });

    const pos = findNextFreeSpot(occupied, scW, 1, cols);
    shortcut.slot = { col: pos.x, row: pos.y };
    return shortcut.slot;
  }

  /**
   * Find the best visible spot for a newly added widget inside [firstRow, lastRow]:
   *  1. Completely free visible spot (no widget or card overlap).
   *  2. Visible spot free of other widgets, preferring earliest row & fewest pushed cards.
   *  3. Fallback to (0, firstRow) so the widget still appears directly in view.
   */
  function findVisibleWidgetSpot({
    visibleWidgets = [],
    shortcutRects = [],
    w,
    h,
    cols = HB.constants.WIDGET_GRID_COLS || 12,
    firstRow = 0,
    lastRow = 4
  } = {}) {
    const safeW = Math.min(w, cols);
    const startY = Math.max(0, firstRow);
    const endY = Math.max(startY, lastRow);

    // Pass 1: completely free spot in the visible viewport.
    for (let y = startY; y <= endY; y++) {
      for (let x = 0; x <= cols - safeW; x++) {
        const cand = { x, y, w: safeW, h };
        if (!visibleWidgets.some(it => rectsOverlap(cand, it)) &&
            !shortcutRects.some(it => rectsOverlap(cand, it))) {
          return { x, y };
        }
      }
    }

    // Pass 2: visible spot free of other widgets (cards will be pushed to make space).
    for (let y = startY; y <= endY; y++) {
      let best = null;
      for (let x = 0; x <= cols - safeW; x++) {
        const cand = { x, y, w: safeW, h };
        if (visibleWidgets.some(it => rectsOverlap(cand, it))) continue;
        const cardHits = shortcutRects.reduce((n, sc) => n + (rectsOverlap(cand, sc) ? 1 : 0), 0);
        if (!best || cardHits < best.cardHits) {
          best = { x, y, cardHits };
        }
      }
      if (best) return { x: best.x, y: best.y };
    }

    // Pass 3: visible viewport is packed with widgets — insert right at the top visible row.
    return { x: 0, y: startY };
  }

  /**
   * Resolve collisions across the active board (both widgets and sticky cards when
   * ungrouped, or all widgets when grouped), keeping `anchorIds` fixed.
   */
  function resolveBoardState(state, anchorIds = [], cols = HB.constants.WIDGET_GRID_COLS || 12) {
    if (!state) return;
    if (!Array.isArray(state.widgets)) state.widgets = [];
    const grouped = !!state.settings?.groupByCategory;

    if (grouped) {
      state.widgets = resolveCanvasLayout(state.widgets, anchorIds, cols);
      return;
    }

    ensureStickySlots(state, cols);
    const scW = getShortcutWidth(state.settings?.cardStyle || 'detailed', cols);
    const visibleWidgets = state.widgets.filter(w => w.type !== 'category');
    const hiddenCats = state.widgets.filter(w => w.type === 'category');
    const standaloneIds = getStandaloneShortcutIds(visibleWidgets);

    const combined = [];
    visibleWidgets.forEach(w => {
      const clamped = clampSize(w, w.w, w.h, cols);
      combined.push({
        ...w,
        _kind: 'widget',
        w: Math.min(clamped.w, cols),
        h: clamped.h
      });
    });

    (state.shortcuts || []).forEach(sc => {
      if (standaloneIds.has(sc.id) || !hasValidSlot(sc)) return;
      combined.push({
        id: `sc-${sc.id}`,
        shortcutId: sc.id,
        _kind: 'shortcut',
        x: clamp(sc.slot.col, 0, Math.max(0, cols - scW)),
        y: sc.slot.row,
        w: scW,
        h: 1
      });
    });

    const resolved = resolveCanvasLayout(combined, anchorIds, cols);
    const resolvedWidgets = new Map();
    const resolvedSlots = new Map();
    resolved.forEach(it => {
      if (it._kind === 'widget') {
        const { _kind, ...clean } = it;
        resolvedWidgets.set(clean.id, clean);
      } else if (it._kind === 'shortcut') {
        resolvedSlots.set(it.shortcutId, { col: it.x, row: it.y });
      }
    });

    state.widgets = [
      ...visibleWidgets.map(w => resolvedWidgets.get(w.id) || w),
      ...hiddenCats
    ];
    (state.shortcuts || []).forEach(sc => {
      const next = resolvedSlots.get(sc.id);
      if (next) sc.slot = next;
    });
  }

  /**
   * Place a widget into the best visible spot on the board (pushing cards and
   * colliding items cleanly out of the way to create space).
   */
  function placeWidgetVisibly(state, widget, visibleRange = { firstRow: 0, lastRow: 4 }, { excludeShortcutId = null } = {}) {
    if (!state || !widget) return;
    const cols = HB.constants.WIDGET_GRID_COLS || 12;
    if (!Array.isArray(state.widgets)) state.widgets = [];
    const grouped = !!state.settings?.groupByCategory;
    if (!grouped) ensureStickySlots(state, cols);

    const visibleWidgets = grouped
      ? state.widgets
      : state.widgets.filter(w => w.type !== 'category');

    const visibleWidgetRects = visibleWidgets.map(w => {
      const c = clampSize(w, w.w, w.h, cols);
      const tw = Math.min(c.w, cols);
      return { x: clamp(w.x, 0, Math.max(0, cols - tw)), y: Math.max(0, w.y), w: tw, h: c.h };
    });

    const shortcutRects = [];
    if (!grouped) {
      const scW = getShortcutWidth(state.settings?.cardStyle || 'detailed', cols);
      const standaloneIds = getStandaloneShortcutIds(visibleWidgets);
      (state.shortcuts || []).forEach(sc => {
        if (sc.id === excludeShortcutId || standaloneIds.has(sc.id) || !hasValidSlot(sc)) return;
        shortcutRects.push({
          x: clamp(sc.slot.col, 0, Math.max(0, cols - scW)),
          y: sc.slot.row,
          w: scW,
          h: 1
        });
      });
    }

    const spot = findVisibleWidgetSpot({
      visibleWidgets: visibleWidgetRects,
      shortcutRects,
      w: widget.w,
      h: widget.h,
      cols,
      firstRow: visibleRange.firstRow,
      lastRow: visibleRange.lastRow
    });
    widget.x = spot.x;
    widget.y = spot.y;

    state.widgets.push(widget);
    resolveBoardState(state, [widget.id], cols);
  }

  /**
   * Pack widgets tightly top-left without overlaps, preserving reading order
   * (top-to-bottom, left-to-right) to eliminate gaps after toggling Group or removing items.
   */
  function packAll(items, cols = HB.constants.WIDGET_GRID_COLS || 12) {
    const sorted = [...items].sort((a, b) => (a.y - b.y) || (a.x - b.x));
    const placed = [];
    const byId = new Map();
    sorted.forEach(item => {
      const clamped = clampSize(item, item.w, item.h, cols);
      const pos = findNextFreeSpot(placed, clamped.w, clamped.h, cols);
      const next = { ...item, x: pos.x, y: pos.y, w: clamped.w, h: clamped.h };
      placed.push(next);
      byId.set(next.id, next);
    });
    return items.map(it => byId.get(it.id) || it);
  }

  function createWidget(type, { config = {}, w, h, existing = [], x, y } = {}) {
    const def = get(type);
    if (!def) return null;
    const cols = HB.constants.WIDGET_GRID_COLS || 12;
    const size = clampSize(type, w || def.defaultSize.w, h || def.defaultSize.h, cols);
    const pos = (Number.isInteger(x) && Number.isInteger(y))
      ? { x: clamp(x, 0, Math.max(0, cols - size.w)), y: Math.max(0, y) }
      : findNextFreeSpot(existing, size.w, size.h, cols);
    return {
      id: uid('wg'),
      type,
      x: pos.x,
      y: pos.y,
      w: size.w,
      h: size.h,
      config: { ...config }
    };
  }

  HB.widgets = {
    register,
    get,
    list,
    getSizeBounds,
    clampSize,
    getShortcutWidth,
    hasValidSlot,
    rectsOverlap,
    findNextFreeSpot,
    findVisibleWidgetSpot,
    placeWidgetVisibly,
    resolveCanvasLayout,
    resolveCollisions,
    resolveBoardState,
    ensureStickySlots,
    assignShortcutSlot,
    packAll,
    createWidget
  };
})();
