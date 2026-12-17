/*
 * sidebar.js — builds the sidebar navigation and the tool panel from the tool registry,
 * and owns sidebar collapse. Tools never touch this file; they only register themselves.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, byId, $$ } = HB.dom;

  /* ---------------- Mounting tools ---------------- */

  const navItems = new Map(); // tool id -> nav button
  const mountedPanels = new Map(); // tool id -> root element
  let openSeq = 0;

  function toolContext(tool, root) {
    return {
      root,
      store: HB.store,
      events: HB.events,
      dom: HB.dom,
      setBadge(text) {
        const item = navItems.get(tool.id);
        if (!item) return;
        let badge = item.querySelector('.sidebar-nav-count');
        if (!badge) badge = item.appendChild(h('span', { class: 'sidebar-nav-count' }));
        badge.textContent = text;
      }
    };
  }

  function buildNavItem(tool) {
    const iconName = `tool-${tool.id}`;
    const iconNode = HB.ui.hasIcon(iconName)
      ? h('span', { class: 'sidebar-nav-icon', 'aria-hidden': 'true' }, HB.ui.icon(iconName))
      : h('span', { class: 'sidebar-nav-icon', 'aria-hidden': 'true', text: tool.icon });
    const item = h('button', {
      class: 'sidebar-nav-item',
      type: 'button',
      title: tool.title,
      'aria-label': tool.title,
      dataset: { ws: tool.id },
      onclick: () => openTool(tool.id)
    },
      iconNode,
      h('span', { class: 'sidebar-nav-label', text: tool.label })
    );
    navItems.set(tool.id, item);
    return item;
  }

  function buildGroup(group, panelTools) {
    const groupIconName = `group-${group.id}`;
    const groupIconNode = HB.ui.hasIcon(groupIconName)
      ? h('span', { class: 'sidebar-group-icon', 'aria-hidden': 'true' }, HB.ui.icon(groupIconName))
      : h('span', { class: 'sidebar-group-icon', 'aria-hidden': 'true', text: group.icon });
    const toggle = h('button', {
      class: 'sidebar-group-toggle', type: 'button', dataset: { group: group.id }, 'aria-expanded': String(group.open),
      onclick: () => toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'))
    },
      groupIconNode,
      h('span', { class: 'sidebar-group-label', text: group.label }),
      h('span', { class: 'sidebar-chevron', 'aria-hidden': 'true' }, HB.ui.icon('chevron-down'))
    );
    return h('div', { class: 'sidebar-group' },
      toggle,
      h('div', { class: 'sidebar-group-items' }, panelTools.map(buildNavItem))
    );
  }

  function mountPanel(tool) {
    let root = mountedPanels.get(tool.id);
    if (root) return root;
    root = h('div', { class: 'ws-panel', id: 'ws-' + tool.id });
    byId('toolPanelBody').appendChild(root);
    mountedPanels.set(tool.id, root);
    try {
      tool.render(root, toolContext(tool, root));
    } catch (err) {
      // One broken tool must not take down the page.
      console.error(`[sidebar] tool "${tool.id}" failed to render`, err);
      root.appendChild(h('div', { class: 'status-text', text: `This tool failed to load: ${err.message}` }));
    }
    return root;
  }

  function mountTools() {
    const nav = byId('toolNav');
    HB.tools.groups().forEach(group => {
      const panelTools = HB.tools.inGroup(group.id).filter(t => t.surface !== 'tab');
      if (panelTools.length) nav.appendChild(buildGroup(group, panelTools));
    });
  }

  /* ---------------- Tool panel ---------------- */

  const backdrop = () => byId('toolPanelBackdrop');

  function syncNavActive(modalToolId = null) {
    navItems.forEach((item, itemId) => {
      item.classList.toggle('active', itemId === modalToolId);
    });
  }

  async function openTool(id) {
    const stub = HB.tools.get(id);
    if (!stub) return;
    if (stub.surface === 'tab') {
      if (isToolOpen()) closeTool();
      HB.store.setActiveTab(id);
      return;
    }

    const seq = ++openSeq;
    syncNavActive(id);
    byId('toolPanelTitle').textContent = stub.title;
    backdrop().classList.add('open');
    backdrop().setAttribute('aria-hidden', 'false');
    document.body.classList.add('tool-panel-open');

    let tool = stub;
    if (stub.lazy || typeof stub.render !== 'function') {
      try {
        tool = await HB.tools.load(id);
      } catch (err) {
        console.error(`[sidebar] tool "${id}" failed to load`, err);
        return;
      }
      if (seq !== openSeq || !isToolOpen()) return;
    }

    const root = mountPanel(tool);
    $$('.ws-panel').forEach(panel => panel.classList.toggle('active', panel === root));
    if (tool.onOpen) tool.onOpen(toolContext(tool, root));
  }

  function closeTool() {
    backdrop().classList.remove('open');
    backdrop().setAttribute('aria-hidden', 'true');
    document.body.classList.remove('tool-panel-open');
    syncNavActive();
  }

  const isToolOpen = () => !!backdrop()?.classList.contains('open');

  /* ---------------- Collapse ---------------- */

  function setCollapsed(collapsed, { persist = true } = {}) {
    byId('appShell')?.classList.toggle('sidebar-collapsed', collapsed);
    const button = byId('btnCollapseSidebar');
    if (button) {
      button.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
      const glyph = button.querySelector('.collapse-glyph');
      const label = button.querySelector('.sidebar-footer-label');
      if (glyph) glyph.replaceChildren(HB.ui.icon(collapsed ? 'chevrons-right' : 'chevrons-left'));
      if (label) label.textContent = collapsed ? 'Expand' : 'Collapse sidebar';
    }
    if (persist && HB.storage?.saveAppearanceCache) {
      HB.storage.saveAppearanceCache({ sidebarCollapsed: !!collapsed });
    }
    HB.events.emit('sidebar:collapsed', collapsed);
  }

  function init() {
    mountTools();
    const cached = HB.storage?.getAppearanceCache?.();
    if (cached && cached.sidebarCollapsed) setCollapsed(true, { persist: false });
    const closeBtn = byId('closeToolPanel');
    if (closeBtn) closeBtn.onclick = closeTool;
    backdrop()?.addEventListener('click', e => { if (e.target === backdrop()) closeTool(); });
    const collapseBtn = byId('btnCollapseSidebar');
    if (collapseBtn) collapseBtn.onclick = () => setCollapsed(!byId('appShell').classList.contains('sidebar-collapsed'));
    byId('appSidebar')?.addEventListener('click', e => { if (e.target.closest('#pomoCollapsedToggle')) setCollapsed(false); });
  }

  HB.sidebar = { openTool, closeTool, isToolOpen, setCollapsed };
  HB.app.register('sidebar', init);
})();
