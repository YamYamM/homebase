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

  function clampSize(type, w, h, cols = HB.constants.WIDGET_GRID_COLS || 12) {
    const def = get(type);
    const minW = def ? Math.min(def.minSize.w, cols) : 1;
    const maxW = def ? Math.min(def.maxSize.w, cols) : cols;
    const minH = def ? def.minSize.h : 1;
    const maxH = def ? def.maxSize.h : 10;
    return {
      w: clamp(Math.round(Number(w) || (def ? def.defaultSize.w : 4)), minW, maxW),
      h: clamp(Math.round(Number(h) || (def ? def.defaultSize.h : 3)), minH, maxH)
    };
  }

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function findNextFreeSpot(items, w, h, cols = HB.constants.WIDGET_GRID_COLS || 12) {
    const safeW = Math.min(w, cols);
    const maxY = items.reduce((acc, it) => Math.max(acc, (it.y || 0) + (it.h || 1)), 0);
    for (let y = 0; y <= maxY + 1; y++) {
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
   * Push overlapping widgets downward cleanly while keeping `anchorId` fixed
   * at its requested (x, y, w, h) position.
   */
  function resolveCollisions(items, anchorId, cols = HB.constants.WIDGET_GRID_COLS || 12) {
    const listCopy = items.map(it => ({ ...it }));
    const anchor = listCopy.find(it => it.id === anchorId);
    if (anchor) {
      anchor.w = Math.min(anchor.w, cols);
      anchor.x = clamp(anchor.x, 0, Math.max(0, cols - anchor.w));
      anchor.y = Math.max(0, anchor.y);
    }

    // Sort top-to-bottom, left-to-right, keeping anchor prioritized first.
    const sorted = [...listCopy].sort((a, b) => {
      if (a.id === anchorId) return -1;
      if (b.id === anchorId) return 1;
      return (a.y - b.y) || (a.x - b.x);
    });

    const placed = [];
    sorted.forEach(item => {
      item.w = Math.min(item.w, cols);
      item.x = clamp(item.x, 0, Math.max(0, cols - item.w));
      item.y = Math.max(0, item.y);
      if (item.id !== anchorId) {
        let guard = 0;
        while (guard < 200) {
          const hit = placed.find(other => rectsOverlap(item, other));
          if (!hit) break;
          item.y = hit.y + hit.h;
          guard++;
        }
      }
      placed.push(item);
    });

    const byIdMap = new Map(placed.map(it => [it.id, it]));
    return items.map(it => byIdMap.get(it.id) || it);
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
      const clamped = clampSize(item.type, item.w, item.h, cols);
      const pos = findNextFreeSpot(placed, clamped.w, clamped.h, cols);
      const next = { ...item, x: pos.x, y: pos.y, w: clamped.w, h: clamped.h };
      placed.push(next);
      byId.set(next.id, next);
    });
    return items.map(it => byId.get(it.id) || it);
  }

  function createWidget(type, { config = {}, w, h, existing = [] } = {}) {
    const def = get(type);
    if (!def) return null;
    const cols = HB.constants.WIDGET_GRID_COLS || 12;
    const size = clampSize(type, w || def.defaultSize.w, h || def.defaultSize.h, cols);
    const pos = findNextFreeSpot(existing, size.w, size.h, cols);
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
    clampSize,
    rectsOverlap,
    findNextFreeSpot,
    resolveCollisions,
    packAll,
    createWidget
  };
})();
