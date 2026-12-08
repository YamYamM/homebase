/*
 * sidebar.js — builds the sidebar navigation and the tool panel from the tool registry,
 * and owns sidebar collapse. Tools never touch this file; they only register themselves.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, byId, $$ } = HB.dom;

  /* ---------------- Mounting tools ---------------- */

  const navItems = new Map(); // tool id -> nav button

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
    const item = h('button', { class: 'sidebar-nav-item', type: 'button', dataset: { ws: tool.id }, onclick: () => openTool(tool.id) },
      h('span', { class: 'sidebar-nav-icon', text: tool.icon }),
      h('span', { class: 'sidebar-nav-label', text: tool.label })
    );
    navItems.set(tool.id, item);
    return item;
  }

  function buildGroup(group, panelTools) {
    const toggle = h('button', {
      class: 'sidebar-group-toggle', type: 'button', dataset: { group: group.id }, 'aria-expanded': String(group.open),
      onclick: () => toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'))
    },
      h('span', { class: 'sidebar-group-icon', text: group.icon }),
      h('span', { class: 'sidebar-group-label', text: group.label }),
      h('span', { class: 'sidebar-chevron', text: '⌄' })
    );
    return h('div', { class: 'sidebar-group' },
      toggle,
      h('div', { class: 'sidebar-group-items' }, panelTools.map(buildNavItem))
    );
  }

  function mountPanel(tool) {
    const root = h('div', { class: 'ws-panel', id: 'ws-' + tool.id });
    byId('toolPanelBody').appendChild(root);
    try {
      tool.render(root, toolContext(tool, root));
    } catch (err) {
      // One broken tool must not take down the page.
      console.error(`[sidebar] tool "${tool.id}" failed to render`, err);
      root.appendChild(h('div', { class: 'status-text', text: `This tool failed to load: ${err.message}` }));
    }
  }

  function mountTools() {
    const nav = byId('toolNav');
    HB.tools.groups().forEach(group => {
      const panelTools = HB.tools.inGroup(group.id).filter(t => t.surface !== 'tab');
      if (panelTools.length) nav.appendChild(buildGroup(group, panelTools));
    });
    HB.tools.list().forEach(tool => {
      if (tool.surface !== 'tab') mountPanel(tool);
    });
  }

  /* ---------------- Tool panel ---------------- */

  const backdrop = () => byId('toolPanelBackdrop');

  function syncNavActive(modalToolId = null) {
    navItems.forEach((item, itemId) => {
      item.classList.toggle('active', itemId === modalToolId);
    });
  }

  function openTool(id) {
    const tool = HB.tools.get(id);
    if (!tool) return;
    if (tool.surface === 'tab') {
      if (isToolOpen()) closeTool();
      HB.store.setActiveTab(id);
      return;
    }
    $$('.ws-panel').forEach(panel => panel.classList.toggle('active', panel.id === 'ws-' + id));
    syncNavActive(id);
    byId('toolPanelTitle').textContent = tool.title;
    backdrop().classList.add('open');
    backdrop().setAttribute('aria-hidden', 'false');
    document.body.classList.add('tool-panel-open');
    if (tool.onOpen) tool.onOpen(toolContext(tool, byId('ws-' + id)));
  }

  function closeTool() {
    backdrop().classList.remove('open');
    backdrop().setAttribute('aria-hidden', 'true');
    document.body.classList.remove('tool-panel-open');
    syncNavActive();
  }

  const isToolOpen = () => !!backdrop()?.classList.contains('open');

  /* ---------------- Collapse ---------------- */

  function setCollapsed(collapsed) {
    byId('appShell')?.classList.toggle('sidebar-collapsed', collapsed);
    const button = byId('btnCollapseSidebar');
    if (button) {
      button.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
      const glyph = button.querySelector('.collapse-glyph');
      const label = button.querySelector('.sidebar-footer-label');
      if (glyph) glyph.textContent = collapsed ? '»' : '«';
      if (label) label.textContent = collapsed ? 'Expand' : 'Collapse sidebar';
    }
    HB.events.emit('sidebar:collapsed', collapsed);
  }

  function init() {
    mountTools();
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
