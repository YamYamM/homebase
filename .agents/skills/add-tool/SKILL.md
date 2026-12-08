---
name: add-tool
description: Scaffold and wire a new sidebar workspace tool in homebase. Use when adding a new tool to the Productivity, Developer Tools, or Utilities sidebar groups. Do not use when editing core board features, modals, or existing tools.
---

Follow these steps to add a new sidebar workspace tool to `homebase` without breaking offline (`file://`) compatibility.

## 1. Create the Tool Script

Add `js/tools/<tool-id>.js` wrapped in a classic IIFE that registers with `HB.tools.register(...)`:

```js
/* <tool-id>.js — brief description of the tool. */
(function () {
  const HB = (window.HB = window.HB || {});

  HB.tools.register({
    id: '<tool-id>',
    title: '<Full Panel Title>',
    label: '<Short Sidebar Label>',
    icon: '<single glyph>',
    group: 'utilities', // 'productivity' | 'developer' | 'utilities'
    render(root, ctx) {
      const { h } = ctx.dom;
      root.appendChild(h('div', { class: 'tool-stack' }, /* ... */));
    },
    onOpen(ctx) {
      // Optional: focus input or refresh state when panel opens
    }
  });
})();
```

- Build DOM nodes with `ctx.dom.h(...)` and `textContent`; avoid unsanitized `innerHTML`.
- Use `ctx.dom.copyText(text, msg)` and `ctx.dom.toast(msg)` for clipboard and feedback.
- Use `ctx.setBadge(text)` if the sidebar item should display a live count or status badge.

## 2. Wire the Script in `homepage.html`

Add one `<script src="js/tools/<tool-id>.js"></script>` tag inside the `<!-- Tools -->` block in `homepage.html`, after `js/tools/registry.js` and before `<!-- Features -->`.

## 3. Add Styles (If Needed)

Place tool-specific styles in `css/tools.css`. Use CSS custom properties from `css/base.css` (`--bg`, `--bg-card`, `--bg-input`, `--border`, `--text`, `--text-muted`, `--accent`, `--danger`, `--success`) so all themes (`midnight`, `paper`, `nord`, `oled`) render cleanly.

## 4. Persist State (Only If Needed)

If the tool stores data in `HB.store.state.settings`:
1. Add default values to `defaultState().settings` in `js/core/store.js`.
2. Increment `SCHEMA_VERSION` in `js/core/constants.js`.
3. Append a migration entry to `MIGRATIONS` and enforce invariants in `sanitize(state)` in `js/core/store.js`.
4. Never access `localStorage` or `indexedDB` directly—use `HB.store.update(mutator, topics)`.

## 5. Verify

Run syntax and wiring checks:

```sh
node --check js/tools/<tool-id>.js
grep -rnE '^\s*(import|export)\b' js/tools/<tool-id>.js
```

Open `homepage.html` in a browser, confirm the tool appears in the sidebar and Command Palette (`Cmd/Ctrl + K`), and verify zero console errors.
