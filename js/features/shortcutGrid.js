/*
 * shortcutGrid.js — the search box and responsive grid of shortcut cards.
 * Cards can be dragged from anywhere to snap-to-grid slots (including empty rows) or across categories.
 */
(function () {
  const HB = window.HB;
  const { h, byId, $$, clear, clamp } = HB.dom;
  const { normalizeUrl } = HB.url;
  const { ALL_CATEGORIES } = HB.constants;
  const state = () => HB.store.state;

  const DRAG_THRESHOLD = 6;
  const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
  let activeTabCleanup = null;

  /* ---------------- Filtering ---------------- */

  function visibleShortcuts() {
    const { settings, categories, shortcuts } = state();
    const query = byId('searchInput').value.trim().toLowerCase();
    return shortcuts.filter(sc => {
      const cat = categories.find(c => c.id === sc.categoryId);
      if (cat && cat.hidden && settings.activeCategory === ALL_CATEGORIES) return false;
      if (settings.activeCategory !== ALL_CATEGORIES && sc.categoryId !== settings.activeCategory) return false;
      if (!query) return true;
      return `${sc.title} ${sc.url} ${sc.desc || ''} ${cat ? cat.name : ''}`.toLowerCase().includes(query);
    });
  }

  /* ---------------- Rendering ---------------- */

  function syncBoardChrome(isBoard) {
    const searchRow = document.querySelector('.search-row');
    const categoryBar = byId('categoryBar');
    if (searchRow) {
      searchRow.hidden = !isBoard;
      searchRow.style.display = isBoard ? '' : 'none';
    }
    if (categoryBar) {
      categoryBar.hidden = !isBoard;
      categoryBar.style.display = isBoard ? '' : 'none';
    }
  }

  function renderUtilityTab(container, tabId) {
    const tool = HB.tools?.get(tabId);
    if (!tool) return;
    const body = h('div', { class: 'tab-tool-body' });
    const surface = h('section', { class: 'tab-tool-surface', 'aria-label': tool.title },
      h('header', { class: 'tab-tool-header' },
        h('span', { class: 'tab-tool-icon', 'aria-hidden': 'true', text: tool.icon }),
        h('h2', { class: 'tab-tool-title', text: tool.title })
      ),
      body
    );
    container.appendChild(surface);
    const cleanup = tool.render(body, {
      root: body,
      store: HB.store,
      events: HB.events,
      dom: HB.dom,
      setBadge: () => {}
    });
    if (typeof cleanup === 'function') activeTabCleanup = cleanup;
  }

  function render() {
    if (activeTabCleanup) {
      activeTabCleanup();
      activeTabCleanup = null;
    }
    const container = clear(byId('gridContainer'));
    const activeTab = state().settings.activeTab || 'board';
    const isBoard = activeTab === 'board';
    syncBoardChrome(isBoard);
    if (!isBoard) {
      renderUtilityTab(container, activeTab);
      return;
    }

    const items = visibleShortcuts();
    const { settings, categories, shortcuts } = state();
    const hasQuery = !!byId('searchInput').value.trim();
    const isFiltered = hasQuery || settings.activeCategory !== ALL_CATEGORIES;

    if (!items.length) {
      const actions = h('div', { class: 'empty-state-actions' });
      if (isFiltered) {
        actions.appendChild(h('button', {
          type: 'button',
          class: 'btn btn-sm btn-primary',
          text: 'Clear filter',
          onclick: () => {
            byId('searchInput').value = '';
            syncSearchUi();
            if (settings.activeCategory !== ALL_CATEGORIES) HB.categories.setActive(ALL_CATEGORIES);
            else render();
          }
        }));
        if (hasQuery) {
          actions.appendChild(h('button', {
            type: 'button',
            class: 'btn btn-sm',
            text: 'Search Web',
            onclick: () => launchWebSearch(byId('searchInput').value.trim())
          }));
        }
      }
      actions.appendChild(h('button', {
        type: 'button',
        class: `btn btn-sm ${isFiltered ? '' : 'btn-primary'}`,
        text: '+ Add Shortcut',
        onclick: () => HB.shortcutModal.open()
      }));
      container.appendChild(h('div', { class: 'empty-state' },
        h('p', { text: shortcuts.length ? 'No shortcuts match your current filter.' : 'No shortcuts yet. Create your first one to get started.' }),
        actions
      ));
      return;
    }

    const pinned = !hasQuery ? shortcuts.filter(sc => sc.pinned) : [];
    if (pinned.length) {
      container.appendChild(h('section', { class: 'pinned-section' },
        h('div', { class: 'pinned-header' }, h('span', { text: '★' }), h('span', { text: 'Pinned' })),
        h('div', { class: 'cards-grid' }, pinned.map(sc => buildCard(sc)))
      ));
    }

    if (settings.groupByCategory && settings.activeCategory === ALL_CATEGORIES) {
      categories.filter(c => !c.hidden).forEach(cat => {
        const group = items.filter(sc => sc.categoryId === cat.id);
        if (group.length) container.appendChild(renderSection(cat, group));
      });
    } else {
      container.appendChild(buildGrid(items, settings.activeCategory));
    }
    layoutAll();
  }

  function renderSection(cat, items) {
    const collapsed = !!state().collapsedSections[cat.id];
    const header = h('div', { class: 'section-header' },
      h('div', { class: 'section-header-left' },
        h('span', { class: 'section-drag-handle', title: 'Drag group to reorder', 'aria-hidden': 'true', text: '⋮⋮' }),
        h('button', {
          class: 'section-title-btn', type: 'button',
          onclick: () => {
            if (section.dataset.dragMoved === 'true') {
              section.dataset.dragMoved = 'false';
              return;
            }
            HB.store.update(s => { s.collapsedSections[cat.id] = !collapsed; });
            render();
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
    header.addEventListener('pointerdown', event => beginGroupDrag(event, section, cat));
    if (!collapsed) section.appendChild(buildGrid(items, cat.id));
    return section;
  }

  function buildGrid(items, categoryId) {
    return h('div', { class: 'cards-grid', dataset: { categoryId: categoryId || ALL_CATEGORIES } },
      items.map(sc => buildCard(sc)));
  }

  function buildCard(sc) {
    const target = sc.target === 'default' ? (state().settings.openNewTab ? '_blank' : '_self') : sc.target;
    const tooltip = `${sc.title}${sc.desc ? ' — ' + sc.desc : ''}\n${sc.url}`;
    const card = h('a', {
      class: 'card',
      href: normalizeUrl(sc.url),
      target,
      rel: target === '_blank' ? 'noopener noreferrer' : null,
      title: tooltip,
      dataset: { id: sc.id }
    });
    card.draggable = false; // h() skips false values, and anchors are draggable by default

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

    card.addEventListener('pointerdown', event => beginDrag(event, card, sc));
    card.addEventListener('keydown', event => nudgeSlot(event, card, sc));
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
    icon.style.background = sc.iconData ? 'rgba(255,255,255,0.08)' : (sc.color || '#38bdf8');
    icon.style.color = '#071019';
    if (sc.emoji) {
      icon.textContent = sc.emoji;
      icon.style.fontSize = '1.25rem';
    } else if (sc.iconData) {
      const img = h('img', { src: sc.iconData, alt: '' });
      img.onerror = () => {
        img.remove();
        icon.style.background = sc.color || '#38bdf8';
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
    HB.dom.toast(`Deleted "${snapshot.title}"`, {
      label: 'Undo',
      onClick: () => {
        HB.store.update(s => {
          if (s.shortcuts.some(item => item.id === snapshot.id)) return;
          const insertAt = originalIndex >= 0 ? Math.min(originalIndex, s.shortcuts.length) : s.shortcuts.length;
          s.shortcuts.splice(insertAt, 0, snapshot);
        }, ['shortcuts']);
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
    if (!menu) return;
    menu.classList.remove('open');
    menu.setAttribute('aria-hidden', 'true');
  }

  function openContextMenu(x, y, sc) {
    const menu = clear(byId('cardContextMenu'));
    const item = (label, onclick, cls = '') => h('button', {
      type: 'button',
      class: `context-menu-item ${cls}`.trim(),
      text: label,
      onclick: () => { closeContextMenu(); onclick(); }
    });

    menu.append(
      item('↗ Open in New Tab', () => window.open(normalizeUrl(sc.url), '_blank', 'noopener,noreferrer')),
      item('📋 Copy URL', () => HB.dom.copyText(normalizeUrl(sc.url), 'URL copied')),
      item(sc.pinned ? '☆ Unpin' : '★ Pin to Top', () => {
        HB.store.update(s => {
          const target = s.shortcuts.find(t => t.id === sc.id);
          if (target) target.pinned = !target.pinned;
        }, ['shortcuts']);
      }),
      item('⧉ Duplicate', () => {
        HB.store.update(s => {
          s.shortcuts.push({ ...sc, id: HB.dom.uid('sc'), title: `${sc.title} (Copy)`, pinned: false, slot: undefined });
        }, ['shortcuts']);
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

  function layoutGrid(grid) {
    const { cols, rowHeight } = getGridMetrics(grid);
    const cards = $$('.card', grid);
    const occupied = new Set();
    const placed = new Map();
    const shortcuts = state().shortcuts;

    // Pass 1: honor explicit slots that fit within current column count.
    cards.forEach(card => {
      const sc = shortcuts.find(item => item.id === card.dataset.id);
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
    $$('.cards-grid').forEach(grid => layoutGrid(grid));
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
    drag.card.style.left = `${clientX - drag.offsetX}px`;
    drag.card.style.top = `${clientY - drag.offsetY}px`;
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
    const grids = $$('.cards-grid');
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

    drag.card.style.left = `${event.clientX - drag.offsetX}px`;
    drag.card.style.top = `${event.clientY - drag.offsetY}px`;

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
      // Hovering over a collapsed section header: allow dropping into that category.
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

  /* ---- Group drag-and-drop (reorders categories with all their cards) ---- */

  let groupDrag = null;

  function beginGroupDrag(event, section, cat) {
    if (event.button !== 0) return;
    if (event.target.closest('.btn')) return;
    const rect = section.getBoundingClientRect();
    groupDrag = {
      cat,
      section,
      container: section.parentElement,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      moved: false,
      placeholder: null
    };
  }

  function startFloatingGroupDrag(clientX, clientY) {
    groupDrag.moved = true;
    const placeholder = h('div', { class: 'section-placeholder' });
    placeholder.style.height = `${groupDrag.height}px`;
    groupDrag.placeholder = placeholder;
    groupDrag.container.insertBefore(placeholder, groupDrag.section);

    groupDrag.section.classList.add('drag-floating');
    groupDrag.section.style.width = `${groupDrag.width}px`;
    groupDrag.section.style.left = `${clientX - groupDrag.offsetX}px`;
    groupDrag.section.style.top = `${clientY - groupDrag.offsetY}px`;
    document.body.appendChild(groupDrag.section);
    document.body.classList.add('is-group-dragging');
  }

  function moveGroupDrag(event) {
    if (!groupDrag || event.pointerId !== groupDrag.pointerId) return;
    const dx = event.clientX - groupDrag.startX;
    const dy = event.clientY - groupDrag.startY;
    if (!groupDrag.moved) {
      if (Math.hypot(dx, dy) <= DRAG_THRESHOLD) return;
      startFloatingGroupDrag(event.clientX, event.clientY);
    }

    groupDrag.section.style.left = `${event.clientX - groupDrag.offsetX}px`;
    groupDrag.section.style.top = `${event.clientY - groupDrag.offsetY}px`;

    const siblings = $$('.section-group', groupDrag.container);
    const nextSection = siblings.find(sec => {
      const r = sec.getBoundingClientRect();
      return event.clientY < r.top + r.height / 2;
    });
    if (nextSection) {
      if (groupDrag.placeholder.nextElementSibling !== nextSection) {
        groupDrag.container.insertBefore(groupDrag.placeholder, nextSection);
      }
    } else {
      groupDrag.container.appendChild(groupDrag.placeholder);
    }
  }

  function endGroupDrag(event) {
    if (!groupDrag || (event.pointerId != null && event.pointerId !== groupDrag.pointerId)) return;
    const finished = groupDrag;
    groupDrag = null;

    document.body.classList.remove('is-group-dragging');
    if (!finished.moved) return;

    finished.section.dataset.dragMoved = 'true';
    const nextEl = finished.placeholder.nextElementSibling;
    const prevEl = finished.placeholder.previousElementSibling;
    const nextCatId = nextEl?.classList.contains('section-group') ? nextEl.dataset.categoryId : null;
    const prevCatId = prevEl?.classList.contains('section-group') ? prevEl.dataset.categoryId : null;

    if (finished.section.parentElement === document.body) finished.section.remove();
    if (finished.placeholder.parentElement) finished.placeholder.remove();

    HB.store.update(s => {
      const idx = s.categories.findIndex(c => c.id === finished.cat.id);
      if (idx === -1) return;
      const [movedCat] = s.categories.splice(idx, 1);
      if (nextCatId) {
        const targetIdx = s.categories.findIndex(c => c.id === nextCatId);
        s.categories.splice(targetIdx >= 0 ? targetIdx : s.categories.length, 0, movedCat);
      } else if (prevCatId) {
        const targetIdx = s.categories.findIndex(c => c.id === prevCatId);
        s.categories.splice(targetIdx >= 0 ? targetIdx + 1 : s.categories.length, 0, movedCat);
      } else {
        s.categories.push(movedCat);
      }
    }, ['categories']);
  }

  /** Keyboard alternative to dragging: Shift+Arrow keys move the focused card across grid slots. */
  function nudgeSlot(event, card, sc) {
    if (!event.shiftKey || !ARROWS.includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();

    const grid = card.closest('.cards-grid');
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

    const updated = document.querySelector(`.card[data-id="${sc.id}"]`);
    if (updated) updated.focus();
  }

  /* ---------------- Public helpers ---------------- */

  function parseBang(raw) {
    const match = raw.match(/^([a-z]+)\s+(.+)$/i);
    if (!match) return null;
    const bang = HB.constants.SEARCH_BANGS?.[match[1].toLowerCase()];
    return bang ? { ...bang, query: match[2].trim() } : null;
  }

  function launchWebSearch(raw) {
    const bang = parseBang(raw);
    const url = bang ? bang.url + encodeURIComponent(bang.query) : HB.constants.SEARCH_BANGS.ddg.url + encodeURIComponent(raw);
    window.open(url, state().settings.openNewTab ? '_blank' : '_self', 'noopener,noreferrer');
  }

  function syncSearchUi() {
    const input = byId('searchInput');
    const clearBtn = byId('btnClearSearch');
    const kbd = byId('searchKbd');
    const raw = input.value;
    const hasText = raw.length > 0;
    if (clearBtn) clearBtn.hidden = !hasText;
    if (kbd) {
      const bang = parseBang(raw.trim());
      if (bang) kbd.textContent = `↵ ${bang.name}`;
      else kbd.textContent = document.activeElement === input ? (hasText ? '↵' : 'Esc') : '/';
    }
  }

  function clearSearch() {
    const input = byId('searchInput');
    input.value = '';
    input.blur();
    syncSearchUi();
    render();
  }

  function init() {
    const searchInput = byId('searchInput');
    searchInput.addEventListener('input', () => { syncSearchUi(); render(); });
    searchInput.addEventListener('focus', syncSearchUi);
    searchInput.addEventListener('blur', syncSearchUi);
    searchInput.addEventListener('keydown', e => {
      if (e.key === 'Enter' && searchInput.value.trim()) {
        e.preventDefault();
        const raw = searchInput.value.trim();
        if (parseBang(raw) || e.shiftKey) return launchWebSearch(raw);
        const firstCard = byId('gridContainer').querySelector('.card');
        if (firstCard) firstCard.click();
        else launchWebSearch(raw);
      }
    });
    byId('btnClearSearch')?.addEventListener('click', () => {
      searchInput.value = '';
      searchInput.focus();
      syncSearchUi();
      render();
    });
    document.addEventListener('click', e => {
      if (!e.target.closest('#cardContextMenu')) closeContextMenu();
    });
    syncSearchUi();

    window.addEventListener('pointermove', e => { moveDrag(e); moveGroupDrag(e); });
    window.addEventListener('pointerup', e => { endDrag(e); endGroupDrag(e); });
    window.addEventListener('pointercancel', e => { endDrag(e); endGroupDrag(e); });
    window.addEventListener('resize', () => { if (!drag && !groupDrag) layoutAll(); });

    ['shortcuts', 'categories', 'filter', 'prefs', 'appearance', 'tab'].forEach(topic => HB.store.on(topic, render));
    HB.events.on('app:ready', render);
    HB.events.on('icons:restored', render);
  }

  HB.grid = { render, clearSearch };
  HB.app.register('grid', init);
})();
