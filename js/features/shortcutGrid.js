/*
 * shortcutGrid.js — responsive grid of shortcut cards, utility-tab hosting,
 * context menu, and 2D snap-to-grid + category-group drag-and-drop.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, byId, $$, clear, clamp } = HB.dom;
  const { normalizeUrl } = HB.url;
  const { ALL_CATEGORIES, SWATCHES } = HB.constants;
  const state = () => HB.store.state;

  const DRAG_THRESHOLD = 6;
  const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
  let activeTabCleanup = null;
  let renderedTab = null;
  let tabLoadSeq = 0;

  /* ---------------- Filtering ---------------- */

  function visibleShortcuts() {
    const { settings, categories, shortcuts } = state();
    const query = (HB.search?.getQuery() || '').toLowerCase();
    const catMap = new Map(categories.map(c => [c.id, c]));
    return shortcuts.filter(sc => {
      const cat = catMap.get(sc.categoryId);
      if (cat && cat.hidden && settings.activeCategory === ALL_CATEGORIES) return false;
      if (settings.activeCategory !== ALL_CATEGORIES && sc.categoryId !== settings.activeCategory) return false;
      if (!query) return true;
      return `${sc.title} ${sc.url} ${sc.desc || ''} ${cat ? cat.name : ''}`.toLowerCase().includes(query);
    });
  }

  /* ---------------- Rendering ---------------- */

  function syncBoardChrome(isBoard) {
    const searchRow = document.querySelector('.search-row');
    if (searchRow) {
      searchRow.hidden = !isBoard;
      searchRow.style.display = isBoard ? '' : 'none';
    }
    if (!isBoard) HB.categories?.closeDropdown?.();
  }

  function renderUtilityTab(container, tabId) {
    const stub = HB.tools?.get(tabId);
    if (!stub) return;
    const seq = ++tabLoadSeq;
    const body = h('div', { class: 'tab-tool-body' });
    const tabIconName = `tab-${tabId}`;
    const iconEl = HB.ui.hasIcon(tabIconName)
      ? h('span', { class: 'tab-tool-icon', 'aria-hidden': 'true' }, HB.ui.icon(tabIconName))
      : h('span', { class: 'tab-tool-icon', 'aria-hidden': 'true', text: stub.icon });
    const surface = h('section', { class: 'tab-tool-surface', 'aria-label': stub.title },
      h('header', { class: 'tab-tool-header' },
        iconEl,
        h('h2', { class: 'tab-tool-title', text: stub.title })
      ),
      body
    );
    container.appendChild(surface);

    const mount = tool => {
      if (!tool || typeof tool.render !== 'function' || seq !== tabLoadSeq || !body.isConnected) return;
      const cleanup = tool.render(body, {
        root: body,
        store: HB.store,
        events: HB.events,
        dom: HB.dom,
        setBadge: () => {}
      });
      if (typeof cleanup === 'function') activeTabCleanup = cleanup;
    };

    if (!stub.lazy && typeof stub.render === 'function') {
      mount(stub);
    } else {
      HB.tools.load(tabId)
        .then(mount)
        .catch(err => {
          console.error(`[grid] utility tab "${tabId}" failed to load`, err);
          if (seq === tabLoadSeq && body.isConnected) {
            body.appendChild(h('div', { class: 'status-text', text: `Failed to load ${stub.title}: ${err.message}` }));
          }
        });
    }
  }

  function render({ force = false } = {}) {
    const activeTab = state().settings.activeTab || 'board';
    const isBoard = activeTab === 'board';

    // Never tear down and remount an already-mounted utility tab on unrelated board/appearance events.
    if (!isBoard && renderedTab === activeTab && !force) return;

    cancelActiveDrags();
    HB.boardCanvas?.cleanup?.();
    tabLoadSeq += 1;
    if (activeTabCleanup) {
      activeTabCleanup();
      activeTabCleanup = null;
    }
    renderedTab = activeTab;
    const container = clear(byId('gridContainer'));
    syncBoardChrome(isBoard);
    if (!isBoard) {
      renderUtilityTab(container, activeTab);
      return;
    }

    const items = visibleShortcuts();
    const { settings, categories, shortcuts, widgets = [] } = state();
    const hasQuery = Boolean(HB.search?.getQuery());
    const isFiltered = hasQuery || settings.activeCategory !== ALL_CATEGORIES;

    if (!items.length && (isFiltered || !widgets.length)) {
      const actions = h('div', { class: 'empty-state-actions' });
      if (isFiltered) {
        actions.appendChild(h('button', {
          type: 'button',
          class: 'btn btn-sm btn-primary',
          text: 'Clear filter',
          onclick: () => {
            HB.search?.clear({ blur: false });
            if (settings.activeCategory !== ALL_CATEGORIES) HB.categories.setActive(ALL_CATEGORIES);
            else render();
          }
        }));
        if (hasQuery) {
          actions.appendChild(h('button', {
            type: 'button',
            class: 'btn btn-sm',
            text: 'Search Web',
            onclick: () => HB.search?.launchWebSearch(HB.search.getQuery())
          }));
        }
      }
      actions.appendChild(h('button', {
        type: 'button',
        class: `btn btn-sm ${isFiltered ? '' : 'btn-primary'}`,
        text: '+ Add Shortcut',
        onclick: () => HB.shortcutModal.open()
      }));
      if (!isFiltered) {
        actions.appendChild(h('button', {
          type: 'button',
          class: 'btn btn-sm',
          text: '+ Add Widget',
          onclick: () => HB.widgetPicker?.open()
        }));
      }
      container.appendChild(h('div', { class: 'empty-state' },
        !shortcuts.length ? h('img', { class: 'empty-state-art', src: 'assets/empty-desk.jpg', alt: '', decoding: 'async' }) : null,
        h('p', { text: shortcuts.length ? 'No shortcuts match your current filter.' : 'No shortcuts yet. Add your first shortcut or widget, or import browser bookmarks from Customize.' }),
        actions
      ));
      return;
    }

    if (isFiltered) {
      container.appendChild(buildGrid(items, settings.activeCategory));
      layoutAll();
      return;
    }

    const canvasResult = HB.boardCanvas
      ? HB.boardCanvas.render(container, {
          visibleShortcuts: items,
          buildCard,
          groupByCategory: settings.groupByCategory
        })
      : { renderedCount: 0, hasCategoryWidgets: false, renderedShortcuts: false };

    if (!settings.groupByCategory) {
      if (!canvasResult.renderedShortcuts && items.length) {
        container.appendChild(buildGrid(items, settings.activeCategory));
      }
    } else if (!canvasResult.hasCategoryWidgets && items.length) {
      categories.filter(c => !c.hidden).forEach(cat => {
        const group = items.filter(sc => sc.categoryId === cat.id);
        if (group.length) container.appendChild(renderSection(cat, group));
      });
    }
    layoutAll();
  }

  function renderSection(cat, items) {
    const collapsed = !!state().collapsedSections[cat.id];
    const header = h('div', { class: 'section-header' },
      h('div', { class: 'section-header-left' },
        h('span', { class: 'section-drag-handle', title: 'Drag group to reorder', 'aria-hidden': 'true' }, HB.ui.icon('grip')),
        h('button', {
          class: 'section-title-btn', type: 'button',
          onclick: () => {
            if (suppressGroupClick) return;
            HB.store.update(s => { s.collapsedSections[cat.id] = !collapsed; }, ['shortcuts']);
          }
        },
          h('span', { text: collapsed ? '▸' : '▾' }),
          h('span', { class: 'cat-dot', style: { background: cat.color } }),
          h('span', { text: `${cat.emoji ? cat.emoji + ' ' : ''}${cat.name}` }),
          h('span', { style: 'color:var(--text-dim);font-weight:400;', text: `(${items.length})` })
        )
      ),
      h('button', { class: 'btn btn-sm', type: 'button', text: '+ Add here', onclick: () => HB.shortcutModal.open(null, cat.id) })
    );
    const section = h('section', { class: 'section-group', dataset: { categoryId: cat.id } }, header);
    header.addEventListener('pointerdown', event => {
      if (event.target.closest('.btn')) return;
      groupDragger.start(event, section, section.parentElement);
    });
    if (!collapsed) section.appendChild(buildGrid(items, cat.id));
    return section;
  }

  function buildGrid(items, categoryId) {
    return h('div', { class: 'cards-grid', dataset: { categoryId: categoryId || ALL_CATEGORIES } },
      items.map(sc => buildCard(sc)));
  }

  function buildCard(sc, { pinnedCopy = false } = {}) {
    const target = sc.target === 'default' ? (state().settings.openNewTab ? '_blank' : '_self') : sc.target;
    const tooltip = `${sc.title}${sc.desc ? ' — ' + sc.desc : ''}\n${sc.url}`;
    const card = h('a', {
      class: 'card',
      href: normalizeUrl(sc.url) || '#',
      target,
      rel: target === '_blank' ? 'noopener noreferrer' : null,
      title: tooltip,
      dataset: { id: sc.id }
    });
    card.draggable = false;

    card.append(
      buildIcon(sc),
      h('div', { class: 'card-body' },
        h('div', { class: 'card-title-row' },
          sc.pinned ? h('span', { class: 'card-pin-badge', title: 'Pinned', text: '★' }) : null,
          h('span', { class: 'card-title', text: sc.title })
        ),
        h('div', { class: 'card-sub', text: sc.desc || sc.url.replace(/^https?:\/\//i, '').replace(/\/$/, '') })
      ),
      buildActions(sc)
    );

    if (!pinnedCopy) {
      card.addEventListener('pointerdown', event => beginDrag(event, card, sc));
      card.addEventListener('keydown', event => nudgeSlot(event, card, sc));
    }
    card.addEventListener('contextmenu', event => {
      event.preventDefault();
      openContextMenu(event.clientX, event.clientY, sc);
    });
    card.addEventListener('click', event => {
      if (card.dataset.dragMoved === 'true') {
        event.preventDefault();
        event.stopPropagation();
        card.dataset.dragMoved = 'false';
      }
    });
    return card;
  }

  function buildIcon(sc) {
    const icon = h('div', { class: 'card-icon' });
    const fallbackColor = sc.color || SWATCHES[0];
    icon.style.background = sc.iconData ? 'var(--bg-input)' : fallbackColor;
    icon.style.color = sc.iconData ? 'var(--text)' : (HB.ui.contrastTextColor(fallbackColor) || 'var(--accent-fg)');
    if (sc.emoji) {
      icon.textContent = sc.emoji;
      icon.style.fontSize = '1.25rem';
    } else if (sc.iconData) {
      const img = h('img', { src: sc.iconData, alt: '' });
      img.onerror = () => {
        img.remove();
        icon.style.background = fallbackColor;
        icon.textContent = HB.icons.getMonogram(sc.title, sc.url);
      };
      icon.appendChild(img);
    } else {
      icon.textContent = HB.icons.getMonogram(sc.title, sc.url);
    }
    return icon;
  }

  function deleteShortcut(sc) {
    const snapshot = { ...sc };
    const originalIndex = state().shortcuts.findIndex(item => item.id === sc.id);
    HB.store.update(s => { s.shortcuts = s.shortcuts.filter(item => item.id !== sc.id); }, ['shortcuts']);
    HB.store.deleteIcon(snapshot.id);
    HB.dom.toast(`Deleted "${snapshot.title}"`, {
      label: 'Undo',
      onClick: () => {
        HB.store.update(s => {
          if (s.shortcuts.some(item => item.id === snapshot.id)) return;
          const insertAt = originalIndex >= 0 ? Math.min(originalIndex, s.shortcuts.length) : s.shortcuts.length;
          s.shortcuts.splice(insertAt, 0, snapshot);
        }, ['shortcuts']);
        if (snapshot.iconData) HB.store.saveIcon(snapshot.id, snapshot.iconData);
      }
    });
  }

  function buildActions(sc) {
    const stop = fn => e => { e.preventDefault(); e.stopPropagation(); fn(e); };
    return h('div', { class: 'card-actions' },
      h('button', { type: 'button', class: 'icon-btn', title: 'Edit', 'aria-label': `Edit ${sc.title}`, text: '✎', onclick: stop(() => HB.shortcutModal.open(sc.id)) }),
      h('button', { type: 'button', class: 'icon-btn', title: 'More actions', 'aria-label': `More actions for ${sc.title}`, text: '⋯', onclick: stop(e => {
        const r = e.currentTarget.getBoundingClientRect();
        openContextMenu(r.left, r.bottom + 4, sc);
      }) }),
      h('button', {
        type: 'button', class: 'icon-btn', title: 'Delete', 'aria-label': `Delete ${sc.title}`, text: '🗑',
        onclick: stop(() => deleteShortcut(sc))
      })
    );
  }

  /* ---------------- Context Menu ---------------- */

  function closeContextMenu() {
    const menu = byId('cardContextMenu');
    if (!menu || !menu.classList.contains('open')) return false;
    menu.classList.remove('open');
    menu.setAttribute('aria-hidden', 'true');
    return true;
  }

  function openContextMenu(x, y, sc) {
    const menu = clear(byId('cardContextMenu'));
    const safeUrl = normalizeUrl(sc.url);
    const item = (label, onclick, cls = '') => h('button', {
      type: 'button',
      class: `context-menu-item ${cls}`.trim(),
      text: label,
      onclick: () => { closeContextMenu(); onclick(); }
    });

    const existingTile = (state().widgets || []).find(w => w.type === 'shortcut' && w.config?.shortcutId === sc.id);

    menu.append(
      item('↗ Open in New Tab', () => { if (safeUrl) window.open(safeUrl, '_blank', 'noopener,noreferrer'); }),
      item('📋 Copy URL', () => { if (safeUrl) HB.dom.copyText(safeUrl, 'URL copied'); }),
      item(sc.pinned ? '☆ Unpin' : '★ Pin to Top', () => {
        HB.store.update(s => {
          const target = s.shortcuts.find(t => t.id === sc.id);
          if (target) target.pinned = !target.pinned;
        }, ['shortcuts']);
      }),
      item(existingTile ? '▦ Remove Tile from Canvas' : '▦ Place as Canvas Tile', () => {
        if (existingTile) {
          HB.store.update(s => {
            s.widgets = (s.widgets || []).filter(w => w.id !== existingTile.id);
          }, ['widgets']);
          HB.dom.toast('Removed tile from canvas');
        } else {
          const w = state().settings.cardStyle === 'icons' ? 1 : 2;
          const created = HB.widgets.createWidget('shortcut', {
            config: { shortcutId: sc.id },
            w,
            h: 1,
            existing: []
          });
          if (created) {
            const visibleRange = HB.boardCanvas?.getVisibleRowRange?.(1) || { firstRow: 0, lastRow: 4 };
            HB.boardCanvas?.prepareFlip?.({ addedId: created.id });
            HB.store.update(s => {
              HB.widgets.placeWidgetVisibly(s, created, visibleRange, { excludeShortcutId: sc.id });
            }, ['widgets', 'shortcuts']);
            HB.dom.toast(`Placed "${sc.title}" on canvas`);
          }
        }
      }),
      item('⧉ Duplicate', () => {
        const dupId = HB.dom.uid('sc');
        HB.boardCanvas?.prepareFlip?.({ addedId: `sc-${dupId}` });
        HB.store.update(s => {
          const dup = { ...sc, id: dupId, title: `${sc.title} (Copy)`, pinned: false };
          delete dup.slot;
          HB.widgets?.assignShortcutSlot?.(s, dup);
          s.shortcuts.push(dup);
        }, ['shortcuts']);
        if (sc.iconData) HB.store.saveIcon(dupId, sc.iconData);
        HB.dom.toast('Shortcut duplicated');
      }),
      h('div', { class: 'context-menu-sep' }),
      item('✎ Edit', () => HB.shortcutModal.open(sc.id)),
      item('🗑 Delete', () => deleteShortcut(sc), 'danger')
    );

    menu.classList.add('open');
    menu.setAttribute('aria-hidden', 'false');
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rect = menu.getBoundingClientRect();
    menu.style.left = `${Math.min(x, vw - rect.width - 10)}px`;
    menu.style.top = `${Math.min(y, vh - rect.height - 10)}px`;
  }

  /* ---------------- Grid Slot Layout ---------------- */

  function getGridMetrics(grid) {
    const style = getComputedStyle(grid);
    const cols = Math.max(1, style.gridTemplateColumns.split(' ').filter(Boolean).length);
    const colGap = parseFloat(style.columnGap) || 14;
    const rowGap = parseFloat(style.rowGap) || 14;
    const gridRect = grid.getBoundingClientRect();
    const colWidth = Math.max(1, (gridRect.width - colGap * (cols - 1)) / cols);
    const sample = grid.querySelector('.card:not(.drag-floating)');
    const rowHeight = sample ? sample.offsetHeight : 82;
    return { cols, colGap, rowGap, gridRect, colWidth, rowHeight };
  }

  function patchIcons(updatedIds) {
    if (renderedTab !== 'board') return;
    if (Array.isArray(updatedIds) && !updatedIds.length) return;
    const idSet = Array.isArray(updatedIds) ? new Set(updatedIds) : null;
    const scMap = new Map(state().shortcuts.map(sc => [sc.id, sc]));
    const container = byId('gridContainer');
    if (!container) return;

    $$('.card', container).forEach(card => {
      const id = card.dataset.id;
      if (idSet && !idSet.has(id)) return;
      const sc = scMap.get(id);
      if (!sc || !sc.iconData || sc.emoji) return;
      const oldIcon = card.querySelector('.card-icon');
      if (oldIcon) oldIcon.replaceWith(buildIcon(sc));
    });
  }

  function applyGridPlacement(grid, cards, { cols, rowHeight }, shortcutMap) {
    const occupied = new Set();
    const placed = new Map();

    // Pass 1: honor explicit slots that fit within current column count.
    cards.forEach(card => {
      const sc = shortcutMap.get(card.dataset.id);
      if (!sc || !sc.slot) return;
      const col = Number(sc.slot.col);
      const row = Number(sc.slot.row);
      if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || col >= cols || row < 0) return;
      const key = `${col},${row}`;
      if (occupied.has(key)) return;
      occupied.add(key);
      placed.set(card, { col, row });
    });

    // Pass 2: auto-place remaining cards into the next free grid cell.
    let cursorCol = 0;
    let cursorRow = 0;
    cards.forEach(card => {
      if (placed.has(card)) return;
      while (occupied.has(`${cursorCol},${cursorRow}`)) {
        cursorCol += 1;
        if (cursorCol >= cols) {
          cursorCol = 0;
          cursorRow += 1;
        }
      }
      occupied.add(`${cursorCol},${cursorRow}`);
      placed.set(card, { col: cursorCol, row: cursorRow });
    });

    let maxRow = 0;
    placed.forEach(({ col, row }, card) => {
      card.style.gridColumnStart = String(col + 1);
      card.style.gridRowStart = String(row + 1);
      card.dataset.col = String(col);
      card.dataset.row = String(row);
      if (row > maxRow) maxRow = row;
    });

    const totalRows = maxRow + 1;
    grid.style.gridAutoRows = `minmax(${rowHeight}px, auto)`;
    grid.style.gridTemplateRows = `repeat(${totalRows}, minmax(${rowHeight}px, auto))`;
  }

  function layoutAll() {
    const grids = $$('.cards-grid:not(.cards-grid-pinned):not(.widget-cards-grid)');
    if (!grids.length) return;
    const shortcutMap = new Map(state().shortcuts.map(sc => [sc.id, sc]));
    const entries = grids.map(grid => ({ grid, cards: $$('.card', grid) }));

    // Phase 1 (Write): clear previous placements across all grids before measuring.
    entries.forEach(({ cards }) => {
      cards.forEach(card => {
        card.style.gridColumnStart = '';
        card.style.gridRowStart = '';
      });
    });

    // Phase 2 (Read): measure all grids in a single layout pass.
    entries.forEach(entry => {
      entry.metrics = getGridMetrics(entry.grid);
    });

    // Phase 3 (Write): apply placements across all grids.
    entries.forEach(({ grid, cards, metrics }) => {
      applyGridPlacement(grid, cards, metrics, shortcutMap);
    });
  }

  function getMaxCardRow(grid) {
    let maxRow = 0;
    $$('.card', grid).forEach(card => {
      const r = Number(card.dataset.row);
      if (Number.isFinite(r) && r > maxRow) maxRow = r;
    });
    return maxRow;
  }

  /* ---------------- Drag & Drop (snap-to-grid + empty rows + cross-category) ---------------- */

  let drag = null;
  let suppressGroupClick = false;

  const groupDragger = HB.ui.createListDrag({
    axis: 'y',
    threshold: DRAG_THRESHOLD,
    itemSelector: '.section-group',
    placeholderClass: 'section-placeholder',
    draggingClass: 'drag-floating',
    bodyClass: 'is-group-dragging',
    getId: el => el.dataset.categoryId,
    onCommit(orderedIds) {
      suppressGroupClick = true;
      setTimeout(() => { suppressGroupClick = false; }, 0);
      HB.store.update(s => {
        const byIdMap = new Map(s.categories.map(c => [c.id, c]));
        const visibleSet = new Set(orderedIds);
        const reordered = orderedIds.map(id => byIdMap.get(id)).filter(Boolean);
        let idx = 0;
        s.categories = s.categories.map(c => (visibleSet.has(c.id) ? reordered[idx++] : c));
      }, ['categories']);
    }
  });

  function cancelActiveDrags() {
    groupDragger.cancel();
    if (!drag) return;
    const d = drag;
    drag = null;
    document.body.classList.remove('is-card-dragging');
    clearSectionHighlights();
    if (d.moved) {
      if (d.card.parentElement === document.body) d.card.remove();
      if (d.placeholder?.parentElement) d.placeholder.remove();
    }
  }

  function beginDrag(event, card, sc) {
    if (event.button !== 0) return;
    if (event.target.closest('.card-actions, button, input')) return;
    const rect = card.getBoundingClientRect();
    drag = {
      shortcut: sc,
      card,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      initialLeft: rect.left,
      initialTop: rect.top,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      sourceGrid: card.closest('.cards-grid'),
      sourceCategoryId: sc.categoryId,
      sourceCol: Number(card.dataset.col) || 0,
      sourceRow: Number(card.dataset.row) || 0,
      targetCol: Number(card.dataset.col) || 0,
      targetRow: Number(card.dataset.row) || 0,
      targetCategoryId: sc.categoryId,
      moved: false,
      placeholder: null
    };
  }

  function startFloatingDrag(clientX, clientY) {
    drag.moved = true;
    const placeholder = h('div', { class: 'card-placeholder' });
    placeholder.style.minHeight = `${drag.height}px`;
    placeholder.style.gridColumnStart = String(drag.sourceCol + 1);
    placeholder.style.gridRowStart = String(drag.sourceRow + 1);
    drag.placeholder = placeholder;
    drag.sourceGrid.insertBefore(placeholder, drag.card);

    drag.card.classList.add('drag-floating');
    drag.card.style.width = `${drag.width}px`;
    drag.card.style.height = `${drag.height}px`;
    drag.card.style.left = `${drag.initialLeft}px`;
    drag.card.style.top = `${drag.initialTop}px`;
    drag.card.style.transform = `translate3d(${clientX - drag.startX}px, ${clientY - drag.startY}px, 0) scale(1.02)`;
    document.body.appendChild(drag.card);
    document.body.classList.add('is-card-dragging');
  }

  function findDropSection(clientX, clientY) {
    return $$('.section-group').find(sec => {
      const r = sec.getBoundingClientRect();
      return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom + 24;
    }) || null;
  }

  function findDropGrid(clientX, clientY) {
    const grids = $$('.cards-grid:not(.cards-grid-pinned)');
    const direct = grids.find(grid => {
      const r = grid.getBoundingClientRect();
      return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom + 24;
    });
    if (direct) return direct;

    const section = findDropSection(clientX, clientY);
    if (section) return section.querySelector('.cards-grid');
    return null;
  }

  function clearSectionHighlights() {
    $$('.section-group.drag-over').forEach(sec => sec.classList.remove('drag-over'));
  }

  function moveDrag(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) <= DRAG_THRESHOLD) return;
      startFloatingDrag(event.clientX, event.clientY);
    }

    drag.card.style.transform = `translate3d(${event.clientX - drag.startX}px, ${event.clientY - drag.startY}px, 0) scale(1.02)`;

    clearSectionHighlights();
    const targetSection = findDropSection(event.clientX, event.clientY);
    const targetGrid = findDropGrid(event.clientX, event.clientY);

    if (targetGrid) {
      const m = getGridMetrics(targetGrid);
      const col = clamp(Math.floor((event.clientX - m.gridRect.left) / (m.colWidth + m.colGap)), 0, m.cols - 1);
      const maxRow = getMaxCardRow(targetGrid) + 1;
      const row = clamp(Math.floor((event.clientY - m.gridRect.top) / (m.rowHeight + m.rowGap)), 0, maxRow);

      drag.targetCol = col;
      drag.targetRow = row;
      drag.targetCategoryId = targetGrid.dataset.categoryId || drag.sourceCategoryId;

      if (targetSection && drag.targetCategoryId !== drag.sourceCategoryId) {
        targetSection.classList.add('drag-over');
      }
      if (drag.placeholder.parentElement !== targetGrid) {
        targetGrid.appendChild(drag.placeholder);
      }
      drag.placeholder.style.gridColumnStart = String(col + 1);
      drag.placeholder.style.gridRowStart = String(row + 1);
    } else if (targetSection) {
      drag.targetCategoryId = targetSection.dataset.categoryId || drag.sourceCategoryId;
      if (drag.targetCategoryId !== drag.sourceCategoryId) {
        targetSection.classList.add('drag-over');
      }
      if (drag.placeholder.parentElement) drag.placeholder.remove();
    }
  }

  function applyDrop(finished) {
    const sc = finished.shortcut;
    const targetCat = finished.targetCategoryId;
    const categoryChanged = targetCat && targetCat !== ALL_CATEGORIES && targetCat !== sc.categoryId;
    const targetGrid = finished.placeholder.parentElement;

    if (!targetGrid) {
      if (!categoryChanged) {
        render();
        return;
      }
      HB.store.update(s => {
        const item = s.shortcuts.find(x => x.id === sc.id);
        if (!item) return;
        item.categoryId = targetCat;
        delete item.slot;
      }, ['shortcuts']);
      const cat = state().categories.find(c => c.id === targetCat);
      if (cat) HB.dom.toast(`Moved to ${cat.name}`);
      return;
    }

    const col = finished.targetCol;
    const row = finished.targetRow;
    const occupantCard = $$('.card', targetGrid).find(c =>
      Number(c.dataset.col) === col && Number(c.dataset.row) === row
    );
    const occupantId = occupantCard ? occupantCard.dataset.id : null;

    HB.store.update(s => {
      const list = s.shortcuts;
      const item = list.find(x => x.id === sc.id);
      if (!item) return;

      if (occupantId && occupantId !== sc.id) {
        const other = list.find(x => x.id === occupantId);
        if (other && !categoryChanged) {
          other.slot = { col: finished.sourceCol, row: finished.sourceRow };
        } else if (other) {
          delete other.slot;
        }
      }
      if (categoryChanged) item.categoryId = targetCat;
      item.slot = { col, row };
    }, ['shortcuts']);

    if (categoryChanged) {
      const cat = state().categories.find(c => c.id === targetCat);
      if (cat) HB.dom.toast(`Moved to ${cat.name}`);
    }
  }

  function endDrag(event) {
    if (!drag || (event.pointerId != null && event.pointerId !== drag.pointerId)) return;
    const finished = drag;
    drag = null;

    document.body.classList.remove('is-card-dragging');
    clearSectionHighlights();

    if (!finished.moved) return;

    finished.card.dataset.dragMoved = 'true';
    if (finished.card.parentElement === document.body) finished.card.remove();
    applyDrop(finished);
    if (finished.placeholder.parentElement) finished.placeholder.remove();
  }

  /** Keyboard alternative to dragging: Shift+Arrow keys move the focused card across grid slots. */
  function nudgeSlot(event, card, sc) {
    if (!event.shiftKey || !ARROWS.includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();

    const grid = card.closest('.cards-grid:not(.cards-grid-pinned)');
    if (!grid) return;
    const { cols } = getGridMetrics(grid);
    const col = Number(card.dataset.col) || 0;
    const row = Number(card.dataset.row) || 0;
    const nextCol = clamp(col + (event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0), 0, cols - 1);
    const nextRow = Math.max(0, row + (event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0));
    if (nextCol === col && nextRow === row) return;

    const occupantCard = $$('.card', grid).find(c =>
      c !== card && Number(c.dataset.col) === nextCol && Number(c.dataset.row) === nextRow
    );
    const occupantId = occupantCard ? occupantCard.dataset.id : null;

    HB.store.update(s => {
      const item = s.shortcuts.find(x => x.id === sc.id);
      if (!item) return;
      if (occupantId) {
        const other = s.shortcuts.find(x => x.id === occupantId);
        if (other) other.slot = { col, row };
      }
      item.slot = { col: nextCol, row: nextRow };
    }, ['shortcuts']);

    const updated = document.querySelector(`.cards-grid:not(.cards-grid-pinned) .card[data-id="${sc.id}"]`);
    if (updated) updated.focus();
  }

  function init() {
    document.addEventListener('click', e => {
      if (!e.target.closest('#cardContextMenu')) closeContextMenu();
    });

    window.addEventListener('pointermove', moveDrag);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    let lastColTier = window.innerWidth <= 760 ? 1 : window.innerWidth <= 1050 ? 6 : 12;
    window.addEventListener('resize', () => {
      if (drag || groupDragger.isActive() || renderedTab !== 'board') return;
      const nextTier = window.innerWidth <= 760 ? 1 : window.innerWidth <= 1050 ? 6 : 12;
      if (nextTier !== lastColTier) {
        lastColTier = nextTier;
        render();
      } else {
        layoutAll();
      }
    });

    const RENDER_TOPICS = new Set(['shortcuts', 'categories', 'widgets', 'filter', 'prefs', 'tab']);
    HB.events.on('store:changed', topics => {
      if (!Array.isArray(topics)) return;
      if (topics.some(t => RENDER_TOPICS.has(t)) || (renderedTab === 'board' && topics.includes('appearance'))) {
        render();
      }
    });
    HB.events.on('search:changed', () => { if (renderedTab === 'board') render(); });
    HB.events.on('sidebar:collapsed', () => {
      if (!drag && !groupDragger.isActive() && renderedTab === 'board') layoutAll();
    });
    HB.events.on('app:ready', () => render({ force: true }));
    HB.events.on('icons:restored', patchIcons);
    HB.events.on('store:replaced', () => render({ force: true }));
  }

  HB.grid = {
    render,
    closeContextMenu,
    clearSearch: () => HB.search?.clear()
  };
  HB.app.register('grid', init);
})();
