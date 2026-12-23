/*
 * widgets/canvas.js — 12-column Homarr-style board canvas with fluid live-preview
 * drag-and-drop, corner resize handles, FLIP settle animations, sticky cards,
 * and per-mode layout snapshot/restore for Group toggling.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, $$, clear, clamp, toast } = HB.dom;
  const state = () => HB.store.state;

  const DRAG_THRESHOLD = 6;
  const EDGE_SCROLL_ZONE = 68;
  const EDGE_SCROLL_MAX_SPEED = 16;

  let activeCleanups = [];
  let widgetDrag = null;
  let widgetResize = null;
  let autoScrollRaf = null;
  let pendingFlip = null;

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

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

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

  /**
   * Return the grid row range currently visible in the viewport so newly added
   * widgets land right where the user is looking.
   */
  function getVisibleRowRange(widgetH = 3) {
    const target = document.querySelector('.board-canvas') || HB.dom.byId('gridContainer');
    const rowHeight = HB.constants.WIDGET_ROW_HEIGHT || 84;
    const gap = HB.constants.WIDGET_GAP || 12;
    const stride = rowHeight + gap;
    if (!target) return { firstRow: 0, lastRow: 4 };

    const rect = target.getBoundingClientRect();
    const topbar = document.querySelector('.topbar');
    const topbarBottom = topbar ? topbar.getBoundingClientRect().bottom : 64;
    const visibleTop = Math.max(0, topbarBottom + 10);
    const visibleBottom = Math.max(visibleTop + rowHeight, window.innerHeight - 20);

    const firstRow = Math.max(0, Math.floor((visibleTop - rect.top + rowHeight * 0.35) / stride));
    const visibleSpanPx = visibleBottom - Math.max(visibleTop, rect.top);
    const visibleRows = Math.max(1, Math.floor(visibleSpanPx / stride));
    const lastRow = Math.max(firstRow, firstRow + visibleRows - Math.max(1, widgetH));
    return { firstRow, lastRow };
  }

  /* ---- FLIP Capture & Playback ---- */

  function captureCanvasRects(canvas, extraRects = null) {
    const rects = new Map();
    const root = canvas || document.querySelector('.board-canvas');
    if (root) {
      $$('.widget-tile[data-widget-id]', root).forEach(el => {
        rects.set(el.dataset.widgetId, el.getBoundingClientRect());
      });
      $$('.canvas-shortcut-card[data-id]', root).forEach(el => {
        rects.set(`sc-${el.dataset.id}`, el.getBoundingClientRect());
      });
    }
    if (extraRects) {
      extraRects.forEach((rect, key) => rects.set(key, rect));
    }
    return rects;
  }

  function prepareFlip({ canvas = null, settledId = null, addedId = null, extraRects = null } = {}) {
    if (prefersReducedMotion()) return;
    pendingFlip = {
      rects: captureCanvasRects(canvas, extraRects),
      settledId,
      addedId
    };
  }

  function playPendingFlip(canvas) {
    const flip = pendingFlip;
    pendingFlip = null;
    if (!flip || prefersReducedMotion()) return;

    const elements = new Map();
    $$('.widget-tile[data-widget-id]', canvas).forEach(el => {
      elements.set(el.dataset.widgetId, el);
    });
    $$('.canvas-shortcut-card[data-id]', canvas).forEach(el => {
      elements.set(`sc-${el.dataset.id}`, el);
    });

    const animated = [];
    let addedEl = null;

    elements.forEach((el, key) => {
      if (flip.addedId && key === flip.addedId) {
        el.classList.add('widget-just-added');
        addedEl = el;
        setTimeout(() => el.classList.remove('widget-just-added'), 650);
        return;
      }
      const prev = flip.rects.get(key);
      if (!prev) return;
      const next = el.getBoundingClientRect();
      const dx = prev.left - next.left;
      const dy = prev.top - next.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        animated.push({ el, dx, dy, isSettled: key === flip.settledId });
      }
    });

    if (animated.length) {
      animated.forEach(({ el, dx, dy, isSettled }) => {
        el.style.transition = 'none';
        el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        if (isSettled) el.style.zIndex = '30';
      });

      // Single reflow to commit inverted positions before animating to final slots.
      void canvas.offsetHeight;

      animated.forEach(({ el, isSettled }) => {
        el.style.transition = 'transform 210ms cubic-bezier(0.2, 0.9, 0.25, 1)';
        el.style.transform = '';
        let cleaned = false;
        const finish = () => {
          if (cleaned) return;
          cleaned = true;
          el.style.transition = '';
          if (isSettled) el.style.zIndex = '';
        };
        el.addEventListener('transitionend', e => {
          if (e.propertyName === 'transform') finish();
        }, { once: true });
        setTimeout(finish, 260);
      });
    }

    if (addedEl) {
      const r = addedEl.getBoundingClientRect();
      const topbar = document.querySelector('.topbar');
      const minTop = topbar ? topbar.getBoundingClientRect().bottom + 8 : 64;
      if (r.top < minTop || r.bottom > window.innerHeight - 12) {
        addedEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }

  /* ---- Cleanup & Interaction Cancellation ---- */

  function stopAutoScroll() {
    if (autoScrollRaf !== null) {
      cancelAnimationFrame(autoScrollRaf);
      autoScrollRaf = null;
    }
  }

  function resetSiblingPreview(canvas, siblings) {
    if (siblings) {
      siblings.forEach(it => {
        if (it.el) it.el.style.transform = '';
      });
    }
    if (canvas) {
      canvas.classList.remove('is-dragging-active');
      canvas.style.minHeight = '';
    }
  }

  function runCleanups() {
    cancelInteractions();
    activeCleanups.forEach(fn => {
      try { fn(); } catch (err) { console.error('[canvas] widget cleanup error', err); }
    });
    activeCleanups = [];
  }

  function cancelInteractions() {
    stopAutoScroll();
    if (widgetDrag) {
      resetSiblingPreview(widgetDrag.canvas, widgetDrag.siblings);
      if (widgetDrag.moved) {
        if (widgetDrag.tile.parentElement === document.body) widgetDrag.tile.remove();
        if (widgetDrag.placeholder?.parentElement) widgetDrag.placeholder.remove();
      }
      document.body.classList.remove('is-card-dragging');
      widgetDrag = null;
    }
    if (widgetResize) {
      resetSiblingPreview(widgetResize.canvas, widgetResize.siblings);
      if (widgetResize.badge?.parentElement) widgetResize.badge.remove();
      widgetResize.tile.classList.remove('is-resizing');
      document.body.classList.remove('is-widget-resizing');
      widgetResize = null;
    }
  }

  /* ---- Group Mode Layout Snapshot & Restore ---- */

  function seedCategoryWidgetsInState(s, cols = HB.constants.WIDGET_GRID_COLS || 12) {
    if (!Array.isArray(s.widgets)) s.widgets = [];
    if (s.widgets.some(w => w.type === 'category')) return false;

    const catsWithItems = (s.categories || []).filter(cat =>
      !cat.hidden && (s.shortcuts || []).some(sc => sc.categoryId === cat.id)
    );
    if (!catsWithItems.length) return false;

    const placed = [];
    const createdCats = [];

    catsWithItems.forEach(cat => {
      const count = (s.shortcuts || []).filter(sc => sc.categoryId === cat.id).length;
      const rows = count > 6 ? 4 : 3;
      const created = HB.widgets.createWidget('category', {
        config: { categoryId: cat.id },
        w: 6,
        h: rows,
        existing: placed
      });
      if (created) {
        placed.push(created);
        createdCats.push(created);
      }
    });

    if (!createdCats.length) return false;

    // Always place newly created category groups from (0, 0) as if the board were empty,
    // then pack any pre-existing widgets cleanly into the remaining free spots.
    const existingOthers = [...s.widgets].sort((a, b) => (a.y - b.y) || (a.x - b.x));
    existingOthers.forEach(w => {
      const clamped = HB.widgets.clampSize(w, w.w, w.h, cols);
      const pos = HB.widgets.findNextFreeSpot(placed, clamped.w, clamped.h, cols);
      w.x = pos.x;
      w.y = pos.y;
      w.w = clamped.w;
      w.h = clamped.h;
      placed.push(w);
    });
    s.widgets = placed;
    return true;
  }

  function markGroupedCustomized(s) {
    if (!s || !s.settings?.groupByCategory) return;
    if (!s.layoutSnapshots || typeof s.layoutSnapshots !== 'object') {
      s.layoutSnapshots = { ungrouped: null, grouped: null };
    }
    if (!s.layoutSnapshots.grouped) {
      s.layoutSnapshots.grouped = { widgets: {}, shortcuts: {}, customized: true };
    } else {
      s.layoutSnapshots.grouped.customized = true;
    }
  }

  function seedCategoryWidgetsIfNeeded(groupByCategory) {
    if (!groupByCategory) return;
    if (seedCategoryWidgetsInState(state())) {
      HB.store.save();
    }
  }

  function captureModeSnapshot(s, mode, cols = HB.constants.WIDGET_GRID_COLS || 12) {
    if (!s.layoutSnapshots || typeof s.layoutSnapshots !== 'object') {
      s.layoutSnapshots = { ungrouped: null, grouped: null };
    }
    const widgets = {};
    const shortcuts = {};

    if (mode === 'ungrouped') {
      HB.widgets.ensureStickySlots(s, cols);
      (s.widgets || []).forEach(w => {
        if (w.type === 'category') return;
        widgets[w.id] = { x: w.x, y: w.y, w: w.w, h: w.h };
      });
      (s.shortcuts || []).forEach(sc => {
        if (HB.widgets.hasValidSlot(sc)) {
          shortcuts[sc.id] = { col: sc.slot.col, row: sc.slot.row };
        }
      });
      s.layoutSnapshots.ungrouped = { widgets, shortcuts, customized: true };
    } else {
      const customized = Boolean(s.layoutSnapshots.grouped?.customized);
      (s.widgets || []).forEach(w => {
        widgets[w.id] = { x: w.x, y: w.y, w: w.w, h: w.h };
      });
      s.layoutSnapshots.grouped = { widgets, shortcuts: {}, customized };
    }
  }

  /**
   * Switch `s.settings.groupByCategory` inside a store mutator while saving the
   * current mode's exact card/widget positions and restoring the target mode's
   * previously saved positions.
   */
  function applyGroupModeTransition(s, nextGrouped) {
    const cols = HB.constants.WIDGET_GRID_COLS || 12;
    const targetGrouped = Boolean(nextGrouped);
    const wasGrouped = Boolean(s.settings.groupByCategory);
    if (wasGrouped === targetGrouped) return;

    if (!Array.isArray(s.widgets)) s.widgets = [];
    if (!s.layoutSnapshots || typeof s.layoutSnapshots !== 'object') {
      s.layoutSnapshots = { ungrouped: null, grouped: null };
    }

    // 1. Snapshot current layout before switching.
    captureModeSnapshot(s, wasGrouped ? 'grouped' : 'ungrouped', cols);

    // 2. Flip mode.
    s.settings.groupByCategory = targetGrouped;

    // 3. Restore saved snapshot for the mode we are entering.
    if (targetGrouped) {
      const snap = s.layoutSnapshots.grouped;
      const hasCustomGrouped = Boolean(snap && snap.customized && snap.widgets);
      const restoredIds = new Set();

      if (hasCustomGrouped) {
        s.widgets.forEach(w => {
          const saved = snap.widgets[w.id];
          if (!saved) return;
          const clamped = HB.widgets.clampSize(w, saved.w, saved.h, cols);
          w.w = clamped.w;
          w.h = clamped.h;
          w.x = clamp(saved.x, 0, Math.max(0, cols - w.w));
          w.y = Math.max(0, saved.y);
          restoredIds.add(w.id);
        });
      } else {
        // Fresh or un-customized grouped view: rebuild category groups cleanly from (0, 0).
        s.widgets = s.widgets.filter(w => w.type !== 'category');
        s.layoutSnapshots.grouped = null;
      }

      const seeded = seedCategoryWidgetsInState(s, cols);
      // Keep restored grouped widgets anchored while placing any newly added widgets without overlap.
      if (!seeded) {
        if (restoredIds.size) {
          s.widgets = HB.widgets.resolveCanvasLayout(s.widgets, restoredIds, cols);
        } else {
          s.widgets = HB.widgets.resolveCanvasLayout(s.widgets, [], cols);
        }
      }
    } else {
      const snap = s.layoutSnapshots.ungrouped;
      if (!snap) {
        HB.widgets.ensureStickySlots(s, cols);
        return;
      }

      const restoredAnchors = new Set();
      const visibleWidgets = s.widgets.filter(w => w.type !== 'category');
      const newWidgets = [];

      visibleWidgets.forEach(w => {
        const saved = snap.widgets && snap.widgets[w.id];
        if (saved) {
          const clamped = HB.widgets.clampSize(w, saved.w, saved.h, cols);
          w.w = clamped.w;
          w.h = clamped.h;
          w.x = clamp(saved.x, 0, Math.max(0, cols - w.w));
          w.y = Math.max(0, saved.y);
          restoredAnchors.add(w.id);
        } else {
          newWidgets.push(w);
        }
      });

      const standaloneIds = new Set(
        visibleWidgets
          .filter(w => w.type === 'shortcut' && w.config?.shortcutId)
          .map(w => w.config.shortcutId)
      );

      (s.shortcuts || []).forEach(sc => {
        const saved = snap.shortcuts && snap.shortcuts[sc.id];
        if (saved) {
          sc.slot = { col: saved.col, row: saved.row };
          restoredAnchors.add(`sc-${sc.id}`);
        } else if (!standaloneIds.has(sc.id)) {
          // Brand-new shortcut created while grouped: assign cleanly around restored items below.
          delete sc.slot;
        }
      });

      // Place any brand-new widgets added while grouped into free spots without moving restored cards/widgets.
      if (newWidgets.length) {
        const scW = HB.widgets.getShortcutWidth(s.settings?.cardStyle || 'detailed', cols);
        const occupied = [];
        visibleWidgets.forEach(w => {
          if (!restoredAnchors.has(w.id)) return;
          occupied.push({ x: w.x, y: w.y, w: Math.min(w.w, cols), h: w.h });
        });
        (s.shortcuts || []).forEach(sc => {
          if (standaloneIds.has(sc.id) || !HB.widgets.hasValidSlot(sc)) return;
          occupied.push({
            x: clamp(sc.slot.col, 0, Math.max(0, cols - scW)),
            y: sc.slot.row,
            w: scW,
            h: 1
          });
        });
        newWidgets.forEach(w => {
          const clamped = HB.widgets.clampSize(w, w.w, w.h, cols);
          const tileW = Math.min(clamped.w, cols);
          const currentRect = { x: clamp(w.x, 0, Math.max(0, cols - tileW)), y: Math.max(0, w.y), w: tileW, h: clamped.h };
          if (occupied.some(o => HB.widgets.rectsOverlap(currentRect, o))) {
            const free = HB.widgets.findNextFreeSpot(occupied, tileW, clamped.h, cols);
            w.x = free.x;
            w.y = free.y;
          } else {
            w.x = currentRect.x;
            w.y = currentRect.y;
          }
          w.w = tileW;
          w.h = clamped.h;
          occupied.push({ x: w.x, y: w.y, w: w.w, h: w.h });
        });
      }

      // Assign sticky slots to any shortcuts created while grouped.
      HB.widgets.ensureStickySlots(s, cols);
    }
  }

  function setGroupMode(nextGrouped) {
    HB.store.update(s => {
      applyGroupModeTransition(s, nextGrouped);
    }, ['prefs', 'widgets', 'shortcuts']);
  }

  /* ---- Widget Actions ---- */

  function removeWidget(widget) {
    const snapshot = { ...widget, config: { ...(widget.config || {}) } };
    const def = HB.widgets.get(widget.type);
    prepareFlip();
    HB.store.update(s => {
      s.widgets = (s.widgets || []).filter(w => w.id !== widget.id);
      markGroupedCustomized(s);
    }, ['widgets']);
    toast(`Removed ${def ? def.title : 'widget'}`, {
      label: 'Undo',
      onClick: () => {
        prepareFlip({ addedId: snapshot.id });
        HB.store.update(s => {
          if (!Array.isArray(s.widgets)) s.widgets = [];
          if (s.widgets.some(w => w.id === snapshot.id)) return;
          s.widgets.push(snapshot);
          HB.widgets.resolveBoardState(s, [snapshot.id]);
          markGroupedCustomized(s);
        }, ['widgets', 'shortcuts']);
      }
    });
  }

  function applyPreset(widgetId, w, h) {
    prepareFlip();
    HB.store.update(s => {
      const target = (s.widgets || []).find(it => it.id === widgetId);
      if (!target) return;
      const cols = HB.constants.WIDGET_GRID_COLS || 12;
      const clamped = HB.widgets.clampSize(target, w, h, cols);
      target.w = clamped.w;
      target.h = clamped.h;
      target.x = clamp(target.x, 0, Math.max(0, cols - target.w));
      HB.widgets.resolveBoardState(s, [target.id], cols);
      markGroupedCustomized(s);
    }, ['widgets', 'shortcuts']);
  }

  /* ---- Sibling Collection & Live Preview ---- */

  function collectCanvasSiblings(canvas, excludeKey) {
    const siblings = [];
    $$('.widget-tile[data-widget-id]', canvas).forEach(el => {
      const id = el.dataset.widgetId;
      if (!id || id === excludeKey) return;
      siblings.push({
        id,
        kind: 'widget',
        el,
        origX: Number(el.dataset.x) || 0,
        origY: Number(el.dataset.y) || 0,
        w: Number(el.dataset.w) || 1,
        h: Number(el.dataset.h) || 1
      });
    });
    $$('.canvas-shortcut-card[data-id]', canvas).forEach(el => {
      const scId = el.dataset.id;
      const id = `sc-${scId}`;
      if (!scId || id === excludeKey) return;
      siblings.push({
        id,
        shortcutId: scId,
        kind: 'shortcut',
        el,
        origX: Number(el.dataset.col) || 0,
        origY: Number(el.dataset.row) || 0,
        w: Number(el.dataset.w) || 2,
        h: Number(el.dataset.h) || 1
      });
    });
    return siblings;
  }

  function computeDragPreviewMap(d, targetX, targetY, cols) {
    const previewMap = new Map();
    const dragW = Math.min(d.widget.w, cols);
    const dragH = d.widget.h;
    const targetRect = { id: d.dragKey, x: targetX, y: targetY, w: dragW, h: dragH };

    if (d.isShortcutItem) {
      const overlappingCards = d.siblings.filter(it =>
        it.kind === 'shortcut' &&
        HB.widgets.rectsOverlap(targetRect, { x: it.origX, y: it.origY, w: it.w, h: it.h })
      );
      const overlappingWidgets = d.siblings.filter(it =>
        it.kind === 'widget' &&
        HB.widgets.rectsOverlap(targetRect, { x: it.origX, y: it.origY, w: it.w, h: it.h })
      );

      // Case 1: Empty space -> every other card and widget stays 100% sticky!
      if (!overlappingCards.length && !overlappingWidgets.length) {
        d.siblings.forEach(it => previewMap.set(it.id, { x: it.origX, y: it.origY }));
        return previewMap;
      }

      // Case 2: Dropping directly on a single card (no widget overlap) -> clean 1-to-1 swap if source spot is clear.
      if (overlappingCards.length === 1 && !overlappingWidgets.length) {
        const occ = overlappingCards[0];
        const swapRect = { x: clamp(d.origX, 0, Math.max(0, cols - occ.w)), y: d.origY, w: occ.w, h: occ.h };
        const swapBlocked = HB.widgets.rectsOverlap(swapRect, targetRect) || d.siblings.some(other =>
          other.id !== occ.id &&
          HB.widgets.rectsOverlap(swapRect, { x: other.origX, y: other.origY, w: other.w, h: other.h })
        );
        if (!swapBlocked) {
          d.siblings.forEach(it => {
            if (it.id === occ.id) previewMap.set(it.id, { x: swapRect.x, y: swapRect.y });
            else previewMap.set(it.id, { x: it.origX, y: it.origY });
          });
          return previewMap;
        }
      }

      // Case 3: Overlaps widget or multiple cards -> push ONLY colliding items down, keep all others sticky.
      const combined = [
        targetRect,
        ...d.siblings.map(it => ({ id: it.id, x: it.origX, y: it.origY, w: it.w, h: it.h }))
      ];
      const resolved = HB.widgets.resolveCanvasLayout(combined, [d.dragKey], cols);
      resolved.forEach(it => {
        if (it.id !== d.dragKey) previewMap.set(it.id, { x: it.x, y: it.y });
      });
      return previewMap;
    }

    // Dragging a widget: push only colliding widgets and cards downward, leaving everything else sticky.
    const combined = [
      targetRect,
      ...d.siblings.map(it => ({ id: it.id, x: it.origX, y: it.origY, w: it.w, h: it.h }))
    ];
    const resolved = HB.widgets.resolveCanvasLayout(combined, [d.dragKey], cols);
    resolved.forEach(it => {
      if (it.id !== d.dragKey) previewMap.set(it.id, { x: it.x, y: it.y });
    });
    return previewMap;
  }

  function applyLivePreview(d, targetX, targetY, m) {
    const previewMap = computeDragPreviewMap(d, targetX, targetY, m.cols);
    d.previewMap = previewMap;

    const strideX = m.colWidth + m.gap;
    const strideY = m.rowHeight + m.gap;
    let maxRow = targetY + d.widget.h;

    d.siblings.forEach(it => {
      const pos = previewMap.get(it.id) || { x: it.origX, y: it.origY };
      const dx = (pos.x - it.origX) * strideX;
      const dy = (pos.y - it.origY) * strideY;
      it.el.style.transform = (Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25)
        ? `translate3d(${dx}px, ${dy}px, 0)`
        : '';
      const bottom = pos.y + it.h;
      if (bottom > maxRow) maxRow = bottom;
    });

    if (d.placeholder) {
      const spanW = Math.min(d.widget.w, m.cols);
      const px = targetX * strideX;
      const py = targetY * strideY;
      const pw = spanW * m.colWidth + Math.max(0, spanW - 1) * m.gap;
      const ph = d.widget.h * m.rowHeight + Math.max(0, d.widget.h - 1) * m.gap;
      d.placeholder.style.width = `${pw}px`;
      d.placeholder.style.height = `${ph}px`;
      d.placeholder.style.transform = `translate3d(${px}px, ${py}px, 0)`;
    }

    const neededH = maxRow * m.rowHeight + Math.max(0, maxRow - 1) * m.gap;
    d.canvas.style.minHeight = `${Math.max(d.initialCanvasHeight, neededH)}px`;
  }

  function applyResizePreview(r, nextW, nextH, m) {
    const combined = [
      { id: r.widget.id, x: r.origX, y: r.origY, w: nextW, h: nextH },
      ...r.siblings.map(it => ({ id: it.id, x: it.origX, y: it.origY, w: it.w, h: it.h }))
    ];
    const resolved = HB.widgets.resolveCanvasLayout(combined, [r.widget.id], m.cols);
    const byId = new Map(resolved.map(it => [it.id, it]));
    const strideX = m.colWidth + m.gap;
    const strideY = m.rowHeight + m.gap;
    let maxRow = r.origY + nextH;

    r.siblings.forEach(it => {
      const pos = byId.get(it.id) || { x: it.origX, y: it.origY };
      const dx = (pos.x - it.origX) * strideX;
      const dy = (pos.y - it.origY) * strideY;
      it.el.style.transform = (Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25)
        ? `translate3d(${dx}px, ${dy}px, 0)`
        : '';
      const bottom = pos.y + it.h;
      if (bottom > maxRow) maxRow = bottom;
    });

    const neededH = maxRow * m.rowHeight + Math.max(0, maxRow - 1) * m.gap;
    r.canvas.style.minHeight = `${Math.max(r.initialCanvasHeight, neededH)}px`;
  }

  /* ---- Edge Auto-Scroll during Drag ---- */

  function updateDragFromPointer(clientX, clientY) {
    const d = widgetDrag;
    if (!d || !d.moved) return;

    const dx = clientX - d.startX;
    const dy = clientY - d.startY;
    d.tile.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.02)`;

    const m = getCanvasMetrics(d.canvas);
    const tileLeft = clientX - d.offsetX - m.rect.left;
    const tileTop = clientY - d.offsetY - m.rect.top;
    const tileW = Math.min(d.widget.w, m.cols);
    const col = clamp(Math.round(tileLeft / (m.colWidth + m.gap)), 0, Math.max(0, m.cols - tileW));
    const row = Math.max(0, Math.round(tileTop / (m.rowHeight + m.gap)));

    if (col !== d.targetX || row !== d.targetY) {
      d.targetX = col;
      d.targetY = row;
      applyLivePreview(d, col, row, m);
    }
  }

  function tickAutoScroll() {
    autoScrollRaf = null;
    const d = widgetDrag;
    if (!d || !d.moved) return;

    const y = d.lastClientY;
    const vh = window.innerHeight;
    let delta = 0;
    if (y < EDGE_SCROLL_ZONE) {
      delta = -Math.ceil(((EDGE_SCROLL_ZONE - y) / EDGE_SCROLL_ZONE) * EDGE_SCROLL_MAX_SPEED);
    } else if (y > vh - EDGE_SCROLL_ZONE) {
      delta = Math.ceil(((y - (vh - EDGE_SCROLL_ZONE)) / EDGE_SCROLL_ZONE) * EDGE_SCROLL_MAX_SPEED);
    }

    if (delta !== 0) {
      const before = window.scrollY;
      window.scrollBy(0, delta);
      if (window.scrollY !== before) {
        updateDragFromPointer(d.lastClientX, d.lastClientY);
      }
      autoScrollRaf = requestAnimationFrame(tickAutoScroll);
    }
  }

  function ensureAutoScroll() {
    if (autoScrollRaf === null && widgetDrag && widgetDrag.moved) {
      const y = widgetDrag.lastClientY;
      if (y < EDGE_SCROLL_ZONE || y > window.innerHeight - EDGE_SCROLL_ZONE) {
        autoScrollRaf = requestAnimationFrame(tickAutoScroll);
      }
    }
  }

  /* ---- Pointer Drag (2D snap-to-grid with live preview) ---- */

  function beginWidgetDrag(event, tile, widget, canvas) {
    if (event.button !== 0) return;
    if (event.target.closest('button, input, select, textarea, a, .widget-resize-handle')) return;
    if (getColsForViewport() <= 1) return;

    const rect = tile.getBoundingClientRect();
    const origX = Number(tile.dataset.x) || widget.x;
    const origY = Number(tile.dataset.y) || widget.y;
    const tileW = Number(tile.dataset.w) || widget.w;
    const tileH = Number(tile.dataset.h) || widget.h;

    widgetDrag = {
      isShortcutItem: false,
      dragKey: widget.id,
      widget: { ...widget, x: origX, y: origY, w: tileW, h: tileH },
      origX,
      origY,
      tile,
      canvas,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastClientX: event.clientX,
      lastClientY: event.clientY,
      initialLeft: rect.left,
      initialTop: rect.top,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      targetX: origX,
      targetY: origY,
      moved: false,
      placeholder: null,
      siblings: null,
      previewMap: null,
      initialCanvasHeight: 0
    };
  }

  function beginShortcutCanvasDrag(event, tile, virtualRect, shortcutId, canvas) {
    if (event.button !== 0) return;
    if (event.target.closest('.card-actions, button, input')) return;
    if (getColsForViewport() <= 1) return;

    const rect = tile.getBoundingClientRect();
    widgetDrag = {
      isShortcutItem: true,
      shortcutId,
      dragKey: `sc-${shortcutId}`,
      widget: virtualRect,
      origX: virtualRect.x,
      origY: virtualRect.y,
      tile,
      canvas,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastClientX: event.clientX,
      lastClientY: event.clientY,
      initialLeft: rect.left,
      initialTop: rect.top,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      targetX: virtualRect.x,
      targetY: virtualRect.y,
      moved: false,
      placeholder: null,
      siblings: null,
      previewMap: null,
      initialCanvasHeight: 0
    };
  }

  function startFloatingCanvasDrag(d, clientX, clientY) {
    d.moved = true;
    d.siblings = collectCanvasSiblings(d.canvas, d.dragKey);
    d.initialCanvasHeight = d.canvas.getBoundingClientRect().height;
    d.canvas.style.minHeight = `${d.initialCanvasHeight}px`;

    const m = getCanvasMetrics(d.canvas);
    const spanW = Math.min(d.widget.w, m.cols);
    const px = d.origX * (m.colWidth + m.gap);
    const py = d.origY * (m.rowHeight + m.gap);
    const pw = spanW * m.colWidth + Math.max(0, spanW - 1) * m.gap;
    const ph = d.widget.h * m.rowHeight + Math.max(0, d.widget.h - 1) * m.gap;

    const phEl = h('div', { class: 'widget-placeholder widget-placeholder-abs' });
    phEl.style.width = `${pw}px`;
    phEl.style.height = `${ph}px`;
    phEl.style.transform = `translate3d(${px}px, ${py}px, 0)`;
    d.placeholder = phEl;
    d.canvas.appendChild(phEl);

    // Enable smooth CSS transforms for siblings & placeholder after initial placement.
    void d.canvas.offsetHeight;
    d.canvas.classList.add('is-dragging-active');

    d.tile.classList.add('widget-floating');
    d.tile.style.width = `${d.width}px`;
    d.tile.style.height = `${d.height}px`;
    d.tile.style.left = `${d.initialLeft}px`;
    d.tile.style.top = `${d.initialTop}px`;
    d.tile.style.transform = `translate3d(${clientX - d.startX}px, ${clientY - d.startY}px, 0) scale(1.02)`;
    document.body.appendChild(d.tile);
    document.body.classList.add('is-card-dragging');
  }

  function onPointerMove(event) {
    if (widgetResize && event.pointerId === widgetResize.pointerId) {
      const r = widgetResize;
      const m = getCanvasMetrics(r.canvas);
      const dx = event.clientX - r.startX;
      const dy = event.clientY - r.startY;
      const dCols = Math.round(dx / (m.colWidth + m.gap));
      const dRows = Math.round(dy / (m.rowHeight + m.gap));
      const maxAvailableW = Math.max(1, m.cols - r.origX);
      const next = HB.widgets.clampSize(r.widget, r.origW + dCols, r.origH + dRows, m.cols);
      const clampedW = Math.min(next.w, maxAvailableW);
      const clampedH = next.h;

      if (clampedW !== r.nextW || clampedH !== r.nextH) {
        r.nextW = clampedW;
        r.nextH = clampedH;
        r.tile.style.gridColumn = `${r.origX + 1} / span ${r.nextW}`;
        r.tile.style.gridRow = `${r.origY + 1} / span ${r.nextH}`;
        r.badge.textContent = `${r.nextW}×${r.nextH}`;
        applyResizePreview(r, r.nextW, r.nextH, m);
      }
      return;
    }

    if (!widgetDrag || event.pointerId !== widgetDrag.pointerId) return;
    const d = widgetDrag;
    d.lastClientX = event.clientX;
    d.lastClientY = event.clientY;
    const dx = event.clientX - d.startX;
    const dy = event.clientY - d.startY;
    if (!d.moved) {
      if (Math.hypot(dx, dy) <= DRAG_THRESHOLD) return;
      startFloatingCanvasDrag(d, event.clientX, event.clientY);
    }

    updateDragFromPointer(event.clientX, event.clientY);
    ensureAutoScroll();
  }

  function onPointerUp(event) {
    if (widgetResize && (event.pointerId == null || event.pointerId === widgetResize.pointerId)) {
      const r = widgetResize;
      widgetResize = null;

      const changed = r.nextW !== r.origW || r.nextH !== r.origH;
      if (changed) {
        prepareFlip({ canvas: r.canvas });
      }
      resetSiblingPreview(r.canvas, r.siblings);
      if (r.badge?.parentElement) r.badge.remove();
      r.tile.classList.remove('is-resizing');
      document.body.classList.remove('is-widget-resizing');

      if (changed) {
        HB.store.update(s => {
          const target = (s.widgets || []).find(w => w.id === r.widget.id);
          if (!target) return;
          target.w = r.nextW;
          target.h = r.nextH;
          HB.widgets.resolveBoardState(s, [target.id], HB.constants.WIDGET_GRID_COLS || 12);
          markGroupedCustomized(s);
        }, ['widgets', 'shortcuts']);
      }
      return;
    }

    if (!widgetDrag || (event.pointerId != null && event.pointerId !== widgetDrag.pointerId)) return;
    const d = widgetDrag;
    widgetDrag = null;
    stopAutoScroll();
    document.body.classList.remove('is-card-dragging');
    if (!d.moved) return;

    // Capture exact visual positions (including the floating dragged card/widget) for smooth FLIP settle.
    const extraRects = new Map([[d.dragKey, d.tile.getBoundingClientRect()]]);
    prepareFlip({ canvas: d.canvas, settledId: d.dragKey, extraRects });

    resetSiblingPreview(d.canvas, d.siblings);
    if (d.isShortcutItem) d.tile.dataset.dragMoved = 'true';
    if (d.tile.parentElement === document.body) d.tile.remove();
    if (d.placeholder?.parentElement) d.placeholder.remove();

    const targetX = d.targetX;
    const targetY = d.targetY;
    const cols = HB.constants.WIDGET_GRID_COLS || 12;
    const previewMap = d.previewMap || computeDragPreviewMap(d, targetX, targetY, cols);

    if (d.isShortcutItem) {
      HB.store.update(s => {
        HB.widgets.ensureStickySlots(s, cols);
        const list = s.shortcuts || [];
        const sc = list.find(item => item.id === d.shortcutId);
        if (!sc) return;

        // Commit exact previewed positions for every sibling shortcut and widget.
        list.forEach(item => {
          if (item.id === d.shortcutId) return;
          const pos = previewMap.get(`sc-${item.id}`);
          if (pos) item.slot = { col: pos.x, row: pos.y };
        });

        sc.slot = { col: targetX, row: targetY };

        (s.widgets || []).forEach(w => {
          if (w.type === 'category') return;
          const pos = previewMap.get(w.id);
          if (pos) {
            w.x = pos.x;
            w.y = pos.y;
          }
        });
      }, ['shortcuts', 'widgets']);
      return;
    }

    HB.store.update(s => {
      const target = (s.widgets || []).find(w => w.id === d.widget.id);
      if (!target) return;
      if (!s.settings.groupByCategory) HB.widgets.ensureStickySlots(s, cols);

      target.x = targetX;
      target.y = targetY;

      (s.widgets || []).forEach(w => {
        if (w.id === target.id) return;
        const pos = previewMap.get(w.id);
        if (pos) {
          w.x = pos.x;
          w.y = pos.y;
        }
      });

      if (!s.settings.groupByCategory) {
        (s.shortcuts || []).forEach(sc => {
          const pos = previewMap.get(`sc-${sc.id}`);
          if (pos) sc.slot = { col: pos.x, row: pos.y };
        });
      } else {
        markGroupedCustomized(s);
      }
    }, ['widgets', 'shortcuts']);
  }

  function beginWidgetResize(event, tile, widget, canvas) {
    if (event.button !== 0 || getColsForViewport() <= 1) return;
    event.preventDefault();
    event.stopPropagation();

    const origX = Number(tile.dataset.x) || widget.x;
    const origY = Number(tile.dataset.y) || widget.y;
    const origW = Number(tile.dataset.w) || widget.w;
    const origH = Number(tile.dataset.h) || widget.h;

    const badge = h('div', { class: 'widget-size-badge', text: `${origW}×${origH}` });
    tile.appendChild(badge);
    tile.classList.add('is-resizing');
    document.body.classList.add('is-widget-resizing');

    const siblings = collectCanvasSiblings(canvas, widget.id);
    const initialCanvasHeight = canvas.getBoundingClientRect().height;
    canvas.style.minHeight = `${initialCanvasHeight}px`;
    canvas.classList.add('is-dragging-active');

    widgetResize = {
      widget,
      tile,
      canvas,
      badge,
      siblings,
      initialCanvasHeight,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origX,
      origY,
      origW,
      origH,
      nextW: origW,
      nextH: origH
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

    if (typeof def.getHeaderControls === 'function') {
      const extraControls = def.getHeaderControls(widget) || [];
      extraControls.forEach(ctrl => {
        if (!ctrl) return;
        const btn = h('button', {
          type: 'button',
          class: `icon-btn widget-ctrl-btn${ctrl.className ? ' ' + ctrl.className : ''}`,
          title: ctrl.title || ctrl.label || '',
          'aria-label': ctrl.ariaLabel || ctrl.title || ctrl.label || '',
          'aria-pressed': typeof ctrl.pressed === 'boolean' ? String(ctrl.pressed) : null,
          onclick: e => {
            e.stopPropagation();
            if (typeof ctrl.onClick === 'function') ctrl.onClick();
          }
        }, ctrl.icon ? HB.ui.icon(ctrl.icon) : (ctrl.label || ''));
        controls.appendChild(btn);
      });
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
      dataset: {
        widgetId: widget.id,
        widgetType: widget.type,
        x: String(tileX),
        y: String(widget.y),
        w: String(tileW),
        h: String(clamped.h)
      }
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
      const actionBtn = hdrInfo.headerAction
        ? h('button', {
            type: 'button',
            class: `btn btn-sm widget-header-action${hdrInfo.headerAction.placement === 'inline' ? ' widget-header-action-inline' : ''}`,
            title: hdrInfo.headerAction.title || hdrInfo.headerAction.label,
            text: hdrInfo.headerAction.label,
            onclick: e => { e.stopPropagation(); hdrInfo.headerAction.onClick(); }
          })
        : null;
      const isInlineAction = hdrInfo.headerAction?.placement === 'inline';
      const headerLeft = h('div', { class: 'widget-header-left' },
        h('span', { class: 'widget-drag-grip', title: 'Drag widget to reposition', 'aria-hidden': 'true' }, HB.ui.icon('grip')),
        hdrInfo.dotColor ? h('span', { class: 'cat-dot', style: { background: hdrInfo.dotColor } }) : null,
        h('h3', { class: 'widget-title', text: hdrInfo.title || def.title }),
        hdrInfo.meta ? h('span', { class: 'widget-meta', text: hdrInfo.meta }) : null,
        isInlineAction ? actionBtn : null
      );
      const headerRight = h('div', { class: 'widget-header-right' },
        !isInlineAction ? actionBtn : null,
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

  function render(container, { visibleShortcuts, buildCard, groupByCategory }) {
    runCleanups();
    seedCategoryWidgetsIfNeeded(groupByCategory);

    // Ensure every shortcut has a canonical 12-column sticky slot immediately.
    if (HB.widgets.ensureStickySlots(state())) {
      HB.store.save();
    }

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
      pendingFlip = null;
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
      const tileW = Math.min(HB.widgets.getShortcutWidth(cardStyle, cols), cols);
      const placedMap = new Map();

      // Pass 1: honor every shortcut's sticky slot (pushing down locally only if blocked).
      shortcutsOnCanvas.forEach(sc => {
        if (!HB.widgets.hasValidSlot(sc)) return;
        const safeCol = clamp(sc.slot.col, 0, Math.max(0, cols - tileW));
        let row = sc.slot.row;
        let guard = 0;
        while (guard < 250) {
          const cand = { x: safeCol, y: row, w: tileW, h: 1 };
          if (!occupied.some(o => HB.widgets.rectsOverlap(cand, o))) break;
          row += 1;
          guard += 1;
        }
        const rect = { id: `sc-${sc.id}`, x: safeCol, y: row, w: tileW, h: 1 };
        occupied.push(rect);
        placedMap.set(sc.id, rect);
      });

      // Pass 2: fallback for any unslotted shortcut.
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
        card.dataset.w = String(rect.w);
        card.dataset.h = String(rect.h);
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
    playPendingFlip(canvas);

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
   * Tightly pack the active board's visible widgets and re-assign sticky slots
   * so everything snaps neatly into the 12-column grid with zero gaps.
   */
  function autoPack({ silent = false } = {}) {
    const cols = HB.constants.WIDGET_GRID_COLS || 12;
    prepareFlip();
    HB.store.update(s => {
      const grouped = !!s.settings.groupByCategory;
      if (!Array.isArray(s.widgets)) s.widgets = [];

      if (grouped) {
        seedCategoryWidgetsInState(s, cols);
        s.widgets = HB.widgets.packAll(s.widgets, cols);
        markGroupedCustomized(s);
      } else {
        const visible = s.widgets.filter(w => w.type !== 'category');
        const hiddenCats = s.widgets.filter(w => w.type === 'category');
        const packedVisible = HB.widgets.packAll(visible, cols);
        s.widgets = [...packedVisible, ...hiddenCats];
        (s.shortcuts || []).forEach(sc => { delete sc.slot; });
        HB.widgets.ensureStickySlots(s, cols);
      }
    }, ['widgets', 'shortcuts']);

    if (!silent) toast('Board auto-packed');
  }

  HB.boardCanvas = {
    render,
    cleanup: runCleanups,
    cancelInteractions,
    autoPack,
    setGroupMode,
    applyGroupModeTransition,
    markGroupedCustomized,
    getVisibleRowRange,
    prepareFlip
  };
  HB.app.register('boardCanvas', init);
})();
