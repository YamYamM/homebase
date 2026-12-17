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
  const loadedScripts = new Map(); // src -> Promise<void>
  const loadingTools = new Map();  // toolId -> Promise<tool>

  function loadScript(src) {
    if (loadedScripts.has(src)) return loadedScripts.get(src);
    const promise = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) { resolve(); return; }
      const el = document.createElement('script');
      el.src = src;
      el.onload = () => resolve();
      el.onerror = () => {
        loadedScripts.delete(src);
        reject(new Error(`Failed to load script: ${src}`));
      };
      document.body.appendChild(el);
    });
    loadedScripts.set(src, promise);
    return promise;
  }

  function registerGroup({ id, label, icon, open = false }) {
    if (groups.has(id)) throw new Error(`Tool group "${id}" is already registered`);
    groups.set(id, { id, label, icon, open });
  }

  function registerLazy(meta) {
    const { id, title, group, scripts } = meta;
    if (!id || !title || !Array.isArray(scripts)) throw new Error('Lazy tool needs id, title, and scripts[]');
    if (!groups.has(group)) throw new Error(`Tool "${id}" uses unknown group "${group}"`);
    if (tools.has(id)) return;
    const surface = meta.surface || (HB.constants.UTILITY_TABS.includes(id) ? 'tab' : 'panel');
    tools.set(id, { label: title, icon: '•', surface, ...meta, lazy: true });
  }

  function register(def) {
    const { id, title, group, render } = def;
    if (!id || !title || typeof render !== 'function') throw new Error('A tool needs an id, a title and a render(root, ctx) function');
    const existing = tools.get(id);
    if (existing && !existing.lazy) throw new Error(`Tool "${id}" is already registered`);
    if (!groups.has(group)) throw new Error(`Tool "${id}" uses unknown group "${group}"`);
    const surface = def.surface || (HB.constants.UTILITY_TABS.includes(id) ? 'tab' : 'panel');
    tools.set(id, { label: title, icon: '•', surface, ...def, lazy: false });
  }

  async function load(id) {
    const tool = tools.get(id);
    if (!tool) return null;
    if (!tool.lazy && typeof tool.render === 'function') return tool;
    if (loadingTools.has(id)) return loadingTools.get(id);

    const promise = (async () => {
      for (const src of (tool.scripts || [])) {
        await loadScript(src);
      }
      return tools.get(id);
    })();
    loadingTools.set(id, promise);
    try {
      return await promise;
    } finally {
      loadingTools.delete(id);
    }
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

  /* Built-in tools manifest — scripts load on demand so initial page render stays fast. */
  [
    { id: 'notes', title: 'Notes', icon: '📝', group: 'productivity', scripts: ['js/tools/notes/model.js', 'js/tools/notes/markdown.js', 'js/tools/notes/toolbar.js', 'js/tools/notes.js'] },
    { id: 'todos', title: 'Todos', icon: '☑', group: 'productivity', scripts: ['js/tools/todos/model.js', 'js/tools/todos/drawer.js', 'js/tools/todos/calendar.js', 'js/tools/todos.js'] },
    { id: 'pomodoro', title: 'Focus & History', label: 'Focus', icon: '🍅', group: 'productivity', scripts: ['js/tools/pomodoro/model.js', 'js/tools/pomodoro.js'] },
    { id: 'alarms', title: 'Alarms', label: 'Alarms', icon: '⏰', group: 'productivity', scripts: ['js/tools/alarms.js'] },
    { id: 'json', title: 'JSON Formatter', icon: '{ }', group: 'developer', scripts: ['js/tools/json.js'] },
    { id: 'diff', title: 'Diff Viewer', icon: '±', group: 'developer', scripts: ['js/tools/diff.js'] },
    { id: 'jwt', title: 'JWT Inspector', icon: '◈', group: 'developer', scripts: ['js/core/encoding.js', 'js/tools/jwt.js'] },
    { id: 'regex', title: 'Regex Tester', icon: '.*', group: 'developer', scripts: ['js/workers/regex-exec.js', 'js/tools/regex.js'] },
    { id: 'color', title: 'Color & Contrast', icon: '◐', group: 'developer', scripts: ['js/tools/color.js'] },
    { id: 'cron', title: 'Cron Parser', icon: '⏱', group: 'developer', scripts: ['js/tools/cron.js'] },
    { id: 'codec', title: 'Base64 / URL Encoder', label: 'Base64 / URL', icon: '↔', group: 'utilities', scripts: ['js/core/encoding.js', 'js/tools/codec.js'] },
    { id: 'time', title: 'Timestamp Converter', icon: '◷', group: 'utilities', scripts: ['js/tools/timestamp.js'] },
    { id: 'gen', title: 'UUID / Password Generator', label: 'UUID / Password', icon: '⚿', group: 'utilities', scripts: ['js/tools/generator.js'] },
    { id: 'hash', title: 'Hash Generator', icon: '#', group: 'utilities', scripts: ['js/tools/hash.js'] },
    { id: 'converter', title: 'Unit & Timezone', icon: '⇄', group: 'utilities', scripts: ['js/tools/converter.js'] }
  ].forEach(registerLazy);

  HB.tools = {
    registerGroup,
    registerLazy,
    register,
    load,
    ui,
    get: id => tools.get(id),
    list: () => [...tools.values()],
    groups: () => [...groups.values()],
    inGroup: groupId => [...tools.values()].filter(tool => tool.group === groupId)
  };
})();
