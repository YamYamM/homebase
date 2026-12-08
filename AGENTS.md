# AGENTS.md

## Project Overview

`homebase` is an offline-first personal homepage, speed-dial launcher, and developer workspace built with vanilla HTML, CSS, and JavaScript. It runs directly from disk (`file://`) in any modern browser with zero build steps, zero bundlers, and zero external dependencies. All application data persists locally in `localStorage` (versioned JSON) and IndexedDB (favicon cache).

## Commands

There is no package manager, build step, or automated test runner.

- **Open in browser (macOS):** `open homepage.html`
- **Optional local HTTP server:** `python3 -m http.server 8000` (then visit `http://localhost:8000/homepage.html`)
- **Syntax-check a single JS file:** `node --check js/core/store.js`
- **Syntax-check all JS files:** `find js -name '*.js' -print0 | xargs -0 -n 1 node --check`
- **Check for forbidden ES module syntax (breaks `file://`):** `grep -rnE '^\s*(import|export)\b' js/` (expected: no matches)

## Architecture & Directory Map

```
homebase/
├── homepage.html             # Single HTML entry point, static modals, and ordered <script>/<link> tags
├── css/
│   ├── base.css              # Design tokens (:root & [data-theme]), typography, page chrome, search bar
│   ├── tools.css             # Sidebar tool panels, notes, todos, and developer tool styles
│   ├── components.css        # Cards, buttons, modals, popovers, context menu, and toasts
│   └── layout.css            # App shell, sidebar, responsive grid, and board layout
└── js/
    ├── main.js               # Entry point (loaded last): calls HB.app.start()
    ├── core/
    │   ├── constants.js      # Storage keys, SCHEMA_VERSION, TOPICS, bangs, swatches, emojis, enums
    │   ├── events.js         # Pub/sub bus (HB.events.on / emit)
    │   ├── dom.js            # DOM helpers: $, $$, byId, h(), clear, uid, toast, modal, dialog
    │   ├── url.js            # URL parsing and normalization helpers
    │   ├── encoding.js       # UTF-8 / Base64 / encoding helpers
    │   ├── storage.js        # Sole interface to localStorage and IndexedDB icon cache
    │   ├── store.js          # Single source of truth (HB.store), schema migrations, profiles/boards
    │   └── app.js            # Feature lifecycle: HB.app.register(name, init) & HB.app.start()
    ├── tools/
    │   ├── registry.js       # Sidebar tool registry (HB.tools.register / registerGroup)
    │   ├── notes/            # Notes data model (model.js) and Markdown renderer (markdown.js)
    │   ├── todos/            # Todos data model & natural-language parser (model.js)
    │   └── *.js              # One file per workspace tool (notes, todos, json, diff, jwt, codec,
    │                         #   timestamp, generator, regex, color, cron, hash, converter)
    └── features/
        ├── pomodoro/         # Pomodoro timer split into engine.js, sounds.js, view.js
        └── *.js              # Core UI features: icons, clock, sidebar, toolbar, categories,
                              #   shortcutGrid, shortcutModal, backup, commandPalette, hotkeys
```

### Runtime Lifecycle & Extension Points

- **Classic scripts & single namespace:** Every JS file is an IIFE attaching to `window.HB`. Load order in `homepage.html` is strict: `core` -> `tools` -> `features` -> `main.js`.
- **Startup flow:** Features register via `HB.app.register(name, init)`. `HB.app.start()` initializes features in load order, emits `app:ready` (initial render), then asynchronously restores cached icons from IndexedDB and emits `icons:restored`.
- **State management:** Always read `HB.store.state` fresh (never cache the reference). Mutate through `HB.store.update(mutator, topics)` with topic names from `HB.constants.TOPICS`, and subscribe via `HB.store.on(topic, handler)`.
- **Adding a sidebar tool:** Create `js/tools/<name>.js`, call `HB.tools.register({ id, title, label, icon, group, render(root, ctx), onOpen })`, and add one `<script>` tag to `homepage.html` in the Tools section.

## Code Style & Conventions

- **Offline & zero-dependency constraint:** Never introduce build steps, npm dependencies, CDNs, or ES module (`import`/`export`) syntax. Everything must work directly over `file://`.
- **Module wrapper:** Wrap every JS file in an IIFE:
  ```js
  (function () {
    const HB = (window.HB = window.HB || {});
    // ...
  })();
  ```
- **DOM construction & safety:** Prefer `HB.dom.h(tag, props, ...children)` and `textContent` over `innerHTML` to avoid XSS. Use `HB.dom.dialog(...)` instead of native `alert()`/`confirm()`/`prompt()`, and `HB.dom.toast(...)` for transient feedback.
- **Storage boundaries:** Only `js/core/storage.js` may touch `localStorage` or `indexedDB`. Never rename `STORAGE_KEY` (`offline_speed_dial_v4`) or `ICON_DB_NAME` (`offline_speed_dial_icons`) so existing user data keeps loading.
- **Schema migrations:** When changing persisted state shape in `js/core/store.js`, increment `SCHEMA_VERSION` in `js/core/constants.js`, append a migration to `MIGRATIONS`, and enforce invariants in `sanitize(state)` (which runs on both saved data and imported backups).
- **CSS & theming:** Use CSS custom properties from `css/base.css` (`--bg`, `--bg-card`, `--text`, `--accent`, `--border`, etc.) rather than hardcoded colors so all themes (`midnight`, `paper`, `nord`, `oled`) stay consistent.
- **Formatting:** 2-space indentation, single quotes in JS, semicolons, concise file-header doc comments explaining the module's role.
