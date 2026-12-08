/*
 * registry.js — the tool registry. This is the extension point for sidebar tools.
 *
 * To add a tool: create js/tools/<name>.js, call HB.tools.register(...) in it,
 * and add one <script> tag to homepage.html. Nothing else needs editing.
 *
 *   HB.tools.register({
 *     id: 'hash',                 // unique key
 *     title: 'Hash Text',         // heading shown in the tool panel
 *     label: 'Hash',              // optional shorter sidebar label (defaults to title)
 *     icon: '#',                  // sidebar glyph
 *     group: 'developer',         // a registered group id
 *     surface: 'panel',           // 'panel' (sidebar modal, default) or 'tab' (top-level workspace tab)
 *     render(root, ctx) { ... },  // build UI inside `root`; may return an optional cleanup() function
 *     onOpen(ctx) { ... }         // optional: called each time the panel opens
 *   });
 *
 * ctx = { root, store, events, dom, setBadge(text) }
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h } = HB.dom;
  const groups = new Map();
  const tools = new Map();

  function registerGroup({ id, label, icon, open = false }) {
    if (groups.has(id)) throw new Error(`Tool group "${id}" is already registered`);
    groups.set(id, { id, label, icon, open });
  }

  function register(def) {
    const { id, title, group, render } = def;
    if (!id || !title || typeof render !== 'function') throw new Error('A tool needs an id, a title and a render(root, ctx) function');
    if (tools.has(id)) throw new Error(`Tool "${id}" is already registered`);
    if (!groups.has(group)) throw new Error(`Tool "${id}" uses unknown group "${group}"`);
    const surface = def.surface || (HB.constants.UTILITY_TABS.includes(id) ? 'tab' : 'panel');
    tools.set(id, { label: title, icon: '•', surface, ...def });
  }

  /* Shared UI helpers for developer & utility tools */
  const ui = {
    setOutput(el, text, { error = false, placeholder = false } = {}) {
      el.textContent = text;
      el.dataset.empty = error || placeholder || !text ? '1' : '';
      el.style.color = error ? 'var(--danger)' : '';
    },
    getOutput(el) {
      if (!el || el.dataset.empty === '1') return '';
      return 'value' in el ? el.value : el.textContent;
    },
    copyButton(getText, label = 'Copy', toastMsg = 'Copied') {
      return h('button', {
        type: 'button',
        class: 'btn btn-sm',
        text: label,
        onclick: () => {
          const val = typeof getText === 'function' ? getText() : ui.getOutput(getText);
          if (!val) { HB.dom.toast('Nothing to copy yet'); return; }
          HB.dom.copyText(val, toastMsg);
        }
      });
    }
  };

  registerGroup({ id: 'productivity', label: 'Productivity', icon: '▣', open: false });
  registerGroup({ id: 'developer', label: 'Developer Tools', icon: '⌘', open: false });
  registerGroup({ id: 'utilities', label: 'Utilities', icon: '⚙', open: false });

  HB.tools = {
    registerGroup,
    register,
    ui,
    get: id => tools.get(id),
    list: () => [...tools.values()],
    groups: () => [...groups.values()],
    inGroup: groupId => [...tools.values()].filter(tool => tool.group === groupId)
  };
})();
