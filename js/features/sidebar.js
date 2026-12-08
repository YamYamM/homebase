/*
 * sidebar.js — builds the sidebar navigation and the tool panel from the tool registry,
 * and owns sidebar collapse. Tools never touch this file; they only register themselves.
 */
(function () {
  const HB = window.HB;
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

  function buildGroup(group) {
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
      h('div', { class: 'sidebar-group-items' }, HB.tools.inGroup(group.id).map(buildNavItem))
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
      if (group.id === 'productivity') return;
      if (HB.tools.inGroup(group.id).length) nav.appendChild(buildGroup(group));
    });
    HB.tools.list().forEach(tool => {
      if (!TAB_TOOLS.has(tool.id)) mountPanel(tool);
    });
  }

  /* ---------------- Tool panel ---------------- */

  const backdrop = () => byId('toolPanelBackdrop');

  const TAB_TOOLS = new Set(['notes', 'todos', 'pomodoro']);

  function syncNavActive(modalToolId = null) {
    navItems.forEach((item, itemId) => {
      item.classList.toggle('active', itemId === modalToolId);
    });
  }

  function openTool(id) {
    if (TAB_TOOLS.has(id)) {
      if (isToolOpen()) closeTool();
      HB.store.setActiveTab(id);
      return;
    }
    const tool = HB.tools.get(id);
    if (!tool) return;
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

  const isToolOpen = () => backdrop().classList.contains('open');

  /* ---------------- Collapse ---------------- */

  function setCollapsed(collapsed) {
    byId('appShell').classList.toggle('sidebar-collapsed', collapsed);
    const button = byId('btnCollapseSidebar');
    button.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
    button.querySelector('.collapse-glyph').textContent = collapsed ? '»' : '«';
    button.querySelector('.sidebar-footer-label').textContent = collapsed ? 'Expand' : 'Collapse sidebar';
    byId('pomodoroStandalone').setAttribute('aria-label', collapsed ? 'Pomodoro icon. Activate to expand sidebar.' : 'Pomodoro timer');
  }

  function init() {
    mountTools();
    byId('closeToolPanel').onclick = closeTool;
    backdrop().addEventListener('click', e => { if (e.target === backdrop()) closeTool(); });
    byId('btnCollapseSidebar').onclick = () => setCollapsed(!byId('appShell').classList.contains('sidebar-collapsed'));
    // The Pomodoro widget renders its own collapsed-state button, so listen by delegation.
    byId('appSidebar').addEventListener('click', e => { if (e.target.closest('#pomoCollapsedToggle')) setCollapsed(false); });
  }

  HB.sidebar = { openTool, closeTool, isToolOpen, setCollapsed };
  HB.app.register('sidebar', init);
})();
