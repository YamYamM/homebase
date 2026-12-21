# homebase

An offline-first personal homepage, 12-column widget dashboard, speed-dial launcher, and developer workspace that runs directly from disk (`file://`) or as a Chrome / Firefox New Tab extension—with **zero build steps**, **zero bundlers**, and **zero external dependencies**.

![homebase desktop preview](assets/homebase-preview.png)

## Contents

- [Highlights](#highlights)
- [Features](#features)
  - [12-Column Widget Board & Speed-Dial](#12-column-widget-board--speed-dial)
  - [Built-in Widget Catalog](#built-in-widget-catalog)
  - [Productivity Workspace (Notes, Todos, Focus, Alarms)](#productivity-workspace-notes-todos-focus-alarms)
  - [Search, Bangs & Command Palette](#search-bangs--command-palette)
  - [Offline Developer & Utility Tools](#offline-developer--utility-tools)
  - [Themes & Appearance](#themes--appearance)
  - [Backup, Import & Cross-Device Sync](#backup-import--cross-device-sync)
- [Usage Examples](#usage-examples)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Getting Started](#getting-started)
- [Project Structure & Extending](#project-structure--extending)

---

## Highlights

- **100% Offline & Local-First**: All boards, notes, todos, alarms, and cached favicons live locally in IndexedDB (`homebase_db` & `offline_speed_dial_icons`). Nothing phones home.
- **Homarr-Style 12-Column Canvas**: Drag, resize, and auto-pack shortcuts and live widgets on a responsive 12-column grid with automatic collision resolution.
- **Multi-Board Profiles**: Maintain separate boards (e.g., *Personal*, *Work*, *Homelab*), each with its own shortcuts, widgets, categories, and optional per-board theme & density.
- **Instant Startup**: Classic deferred scripts and on-demand lazy-loading for workspace tools keep initial paint instantaneous—even over `file://`.

---

## Features

### 12-Column Widget Board & Speed-Dial

- **Drag, Resize & Auto-Pack**: Place shortcut cards and widgets anywhere on the 12-column canvas. Resize widgets with snap presets, nudge cards with `Shift + Arrow` keys, or click **Auto-pack** to tighten gaps automatically.
- **Categories & Grouping**: Organize shortcuts into color-coded, emoji-tagged categories and toggle **Group** view at any time.
- **Card Styles & Densities**: Switch between **Detailed** cards and **Compact Icons**, and tune spacing across **Cozy**, **Compact**, and **Spacious** densities.
- **Card Context Menu**: Right-click any shortcut card (or click `⋯`) to open in a new tab, copy URL, pin/unpin, duplicate, edit, or delete (with instant toast **Undo**).
- **Offline Icon Cache**: Automatically fetches and caches favicons in IndexedDB with custom emoji, uploaded image, and monogram fallbacks.

### Built-in Widget Catalog

Click **Add widget** in the top toolbar to drop any of 24+ interactive widgets directly onto your board—including inline versions of every Developer & Utility tool:

| Category | Widgets |
| --- | --- |
| **Shortcuts & Layout** | **Shortcut Tile**, **Shortcut Group** (category container), **Pinned Shortcuts**, **Compact Link List** |
| **Productivity & Focus** | **Pomodoro Timer**, **Todos**, **Quick Notes**, **Alarms & World Clocks**, **Focus Stats**, **Mini Calendar**, **Countdowns**, **Habit Tracker** (7-day streak grid) |
| **Developer & Homelab** | **Command Cheatsheet** (1-click copy snippets), **Quick Calculator** (math, hex/bin, `px ↔ rem`), **Live Timestamp**, **UUID & Secret Gen**, **URL & Query Inspector**, **HTTP & MIME Lookup**, **JSON / YAML / .env Converter**, **Dev Checklists** (PR Review, Prod Deploy, Incident Triage), **Payload Scratchpad** |
| **Monitoring & Ambient** | **Local Service Status** (live HTTP/HTTPS reachability & latency checks for `localhost` / LAN ports), **Iframe Embed** (local dashboards/docs), **Quote & Focus Card** |
| **Inline Tool Widgets** | Pin any Developer or Utility tool (JSON Formatter, Diff Viewer, JWT Inspector, Regex Tester, Color & Contrast, Cron Parser, Base64/URL, Hash Generator, etc.) directly onto the board canvas |

---

### Productivity Workspace (Notes, Todos, Focus, Alarms)

Switch to full-page productivity tabs right from the board bar—all synced live with their corresponding board widgets.

#### Notes (Markdown Workspace)

![Notes Markdown split view](assets/screenshot-notes.png)

- **Write / Split / Preview** modes with a collapsible sidebar, note pinning, color accents, and board linking.
- **Interactive Checklists**: Click `- [ ]` checkboxes directly in Preview/Split mode to toggle them in the Markdown source.
- **Knowledge Graph Basics**: Link notes with `[[Wiki Links]]`, inspect automatic **Backlinks** in the footer, and filter by inline `#tags`.
- **Daily Notes, Templates & Export**: 1-click Daily Note creation, copyable fenced code blocks, `.md` file export, and Undo.

#### Todos (Natural-Language Task Manager)

![Todos workspace with natural-language quick-add](assets/screenshot-todos.png)

- **Natural-Language Quick-Add**: Type priorities, due dates, recurrence, tags, board names, and Pomodoro estimates inline and preview parsed chips before saving.
- **Smart Views & Calendar**: Filter by **Today**, **Active**, **Upcoming**, **Calendar** (monthly grid), or **All**, plus tag pills, board filter, and manual drag reordering.
- **Deep Task Details**: Subtasks, task notes, recurring schedules (`daily`, `weekdays`, `weekly`, `monthly`), and two-way Pomodoro linking (`🍅 Focus Next`).

#### Focus (Pomodoro Timer) & Alarms

- **Pomodoro Timer**: Configurable Focus / Short Break / Long Break durations, cycle dots, daily goal tracking, session history, task linking, and Web Audio completion chimes.
- **Alarms**: Create **one-time**, **recurring** (daily, weekdays, weekends, custom days), or **Cron-scheduled** alarms. Displays the next upcoming alarm in the top clock bar, plays one of 6 built-in Web Audio tones (*Digital pulse*, *Triad chime*, *Soft bell*, *Double bell*, *Ascending notes*, *Low chime*) with volume control, and supports optional desktop notifications.

---

### Search, Bangs & Command Palette

![Command Palette overlay](assets/screenshot-command-palette.png)

- **Instant Filter & Launch**: Press `/` to focus the search bar, filter shortcuts by title, URL, description, or category, and press `Enter` to open the top match.
- **Web Search Bangs**: Prefix any query with `g `, `ddg `, `gh `, `mdn `, or `yt ` (or press `Shift + Enter`) to search the web directly.
- **Command Palette (`Cmd/Ctrl + K`)**: Fuzzy-search and launch any shortcut, workspace tool, category, board, or quick action without leaving the keyboard.

---

### Offline Developer & Utility Tools

![Cron Parser developer tool](assets/screenshot-devtools.png)

All 11 tools run 100% client-side and lazy-load on demand via the Command Palette, sidebar panel, or inline board widgets:

- **Developer Tools**:
  - **JSON Formatter** — pretty-print, minify, validate, and copy JSON
  - **Diff Viewer** — side-by-side / inline text diffing
  - **JWT Inspector** — decode headers, payloads, and expiration timestamps offline
  - **Regex Tester** — live match highlighting in an isolated Web Worker
  - **Color & Contrast** — HEX/RGB/HSL conversion and WCAG AA/AAA contrast checker
  - **Cron Parser** — human-readable field breakdown, presets, and next 5 run timestamps
- **Utilities**:
  - **Base64 / URL Encoder** — UTF-8 safe encode & decode
  - **Timestamp Converter** — Unix epoch (s/ms) ↔ ISO-8601 / local time
  - **UUID / Password Generator** — cryptographically strong UUIDv4 and custom passwords
  - **Hash Generator** — `SHA-1`, `SHA-256`, `SHA-384`, `SHA-512` via Web Crypto API
  - **Unit & Timezone Converter** — quick offline unit and timezone conversions

---

### Themes & Appearance

Choose from **7 built-in themes**—4 **Pastel & Light** (*Pastel Meadow*, *Cotton Sky*, *Warm Paper*, *Cosmic Portal*) and 3 **Dark & Classic** (*Midnight Grid*, *Nord Frost*, *Noir Claws*)—configurable per board or applied globally with one click (**Apply to all boards**).

| Pastel Meadow | Warm Paper |
| :---: | :---: |
| ![Pastel Meadow theme](assets/theme-meadow.png) | ![Warm Paper theme](assets/theme-paper.png) |
| **Nord Frost** | **Noir Claws** |
| ![Nord Frost theme](assets/theme-nord.png) | ![Noir Claws theme](assets/theme-wolverine.png) |

---

### Backup, Import & Cross-Device Sync

- **Full JSON Backup**: Export and import your complete workspace state (boards, widgets, shortcuts, notes, todos, alarms, and cached icons) with **Merge** or **Replace** options.
- **Browser Bookmarks Import**: Import standard `bookmarks.html` exports from Chrome, Firefox, or Safari—folders automatically map to categories.
- **Extension Sync (`storage.sync`)**: When running as a Chrome or Firefox extension, workspace data automatically syncs across devices signed into the same browser profile (`js/features/sync.js`: gzipped, chunked, last-write-wins, ~90 KB cap; favicons and view-only preferences stay local).

---

## Usage Examples

### 1. Natural-Language Todo Quick-Add

Press `t` from anywhere to jump to **Todos** and focus the quick-add bar. Combine any of these tokens in one line:

```text
Prepare Q1 architecture RFC !p1 tomorrow ~2p #planning @Work
Daily standup & triage issues !2 weekdays *today #team @Work
Rotate staging TLS certs !med in 5d monthly #security #infra @Homelab
Review PR #42 next friday ~3pomos #review
```

| Token | Meaning | Examples |
| --- | --- | --- |
| `!1`, `!p1`, `!high`, `!!!` | Priority (`P1` / `P2` / `P3`) | `!p1`, `!med`, `!low`, `!!` |
| `today`, `tomorrow`, `+3d`, `in 2w`, `fri`, `2026-12-31` | Due date | `tmr`, `next mon`, `+4d` |
| `daily`, `weekdays`, `weekly`, `monthly` | Recurrence | `every weekday`, `every month` |
| `~2p`, `~3pomos` | Pomodoro estimate (1–20) | `~1p`, `~4pomo` |
| `#tag` | Tag(s) | `#release`, `#infra` |
| `@Board` / `@"Board Name"` | Assign to a board | `@Work`, `@Homelab` |
| `*today` / `!today` | Add to **My Day** | `*today` |

Click the `×` on any live preview chip before pressing `Enter` to keep that token as literal text.

### 2. Instant Web Search with Bangs

Press `/` to focus the search bar, then type a bang prefix and press `Enter`:

```text
g indexeddb storage limits        → Search Google
ddg css grid subgrid              → Search DuckDuckGo
gh homebase offline homepage      → Search GitHub
mdn SubtleCrypto digest           → Search MDN Web Docs
yt web audio api synthesizer      → Search YouTube
```

### 3. Cron & Recurring Alarms

Open the **Alarms** tab to schedule reminders using standard 5-field cron expressions or quick presets (`+5m`, `+10m`, `+15m`, `+30m`, `+60m`):

```text
0 9 * * 1-5       → Weekdays at 09:00 (Standup)
0 */2 * * 1-5     → Every 2 hours on weekdays (Hydrate & stretch)
*/30 9-17 * * 1-5 → Every 30 minutes during work hours
```

### 4. Local Service Monitoring & Embeds

Add a **Local Service Status** widget and enter shorthand ports or full URLs—`homebase` normalizes them automatically and checks HTTP/HTTPS reachability & latency every 30 seconds:

```text
3000                          → http://localhost:3000
localhost:8080/health         → http://localhost:8080/health
192.168.1.10:3001             → http://192.168.1.10:3001
```

### 5. Linked Markdown Notes

In the **Notes** tab, connect notes with `[[Note Title]]`, organize with `#tags`, and track work with interactive checkboxes:

```markdown
# Release Checklist — v1.4

Linked to [[Architecture Notes]] and [[Homelab Runbook]] #release #docs

- [x] Verify offline `file://` startup
- [ ] Run `./scripts/package.sh` and inspect zip
```

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `/` | Focus search bar (on Board view) |
| `Cmd/Ctrl + K` | Open Command Palette |
| `n` | Add new shortcut |
| `t` | Open Todos tab & focus quick-add input |
| `1` – `9` | Launch shortcut #1 – #9 on the current board |
| `Shift + Arrow` | Nudge focused shortcut card on the grid |
| `Enter` / `Shift + Enter` | Open top search match / run web search from search bar |
| `Esc` | Close active context menu, modal, Customize popover, tool panel, or clear search |

---

## Getting Started

### Option 1: Open directly from disk (no server required)

```bash
git clone https://github.com/<your-username>/homebase.git
cd homebase
open homepage.html   # macOS (or open homepage.html in any modern browser)
```

Or serve locally if you prefer `http://localhost`:

```bash
python3 -m http.server 8000
# Visit http://localhost:8000/homepage.html
```

### Option 2: Install as a Browser Extension (Chrome, Edge & Firefox)

The same repository works out of the box as a Manifest V3 New Tab override:

- **Chrome / Edge / Brave**: Open `chrome://extensions` → enable **Developer mode** → click **Load unpacked** → select the `homebase/` folder.
- **Firefox**: Open `about:debugging#/runtime/this-firefox` → click **Load Temporary Add-on…** → select `manifest.json`.
- **Package for Store Distribution**: Run `./scripts/package.sh` to generate `dist/homebase-extension.zip`.

> **Extension Notes:** Extension pages disallow `blob:` workers, so extension mode automatically uses packaged workers in `js/workers/` while `file://` mode uses inline Blob workers. `HB.env` exposes `browser` and `runtime` (also mirrored as `data-browser` / `data-runtime` on `<html>`). Before publishing your own fork, update `browser_specific_settings.gecko.id` (and optionally `key`) in `manifest.json`.

---

## Project Structure & Extending

```text
homebase/
├── homepage.html             # Single HTML entry point, static modals & ordered script tags
├── manifest.json             # Manifest V3 config for Chrome & Firefox new-tab override
├── assets/                   # Theme wallpapers and README screenshots
├── icons/                    # App & extension icons (SVG + PNG)
├── css/
│   ├── base.css              # Design tokens (:root & [data-theme]), typography & chrome
│   ├── components.css        # Cards, buttons, modals, popovers, context menu & toasts
│   ├── layout.css            # App shell, board tabs, toolbar & responsive grid
│   ├── widgets.css           # 12-column widget canvas, resize handles & widget styles
│   └── tools.css             # Lazy-loaded styles for Notes, Todos, Focus, Alarms & Dev Tools
├── js/
│   ├── main.js               # Entry point (loaded last): calls HB.app.start()
│   ├── core/                 # constants, store, storage (IndexedDB), events, dom, url, cron, env
│   ├── widgets/              # 12-column canvas, registry & 24+ built-in widgets
│   ├── tools/                # Lazy-loaded workspace tools (notes, todos, alarms, pomodoro, dev/util)
│   ├── features/             # Core UI features (boards, categories, search, sync, backup, hotkeys)
│   └── workers/              # Packaged Web Workers for regex testing & timer ticking
└── scripts/
    └── package.sh            # Builds dist/homebase-extension.zip
```

### Extending `homebase`

- **Add a Sidebar / Inline Tool**: Create `js/tools/<name>.js`, call `HB.tools.register({ id, title, label, icon, group, render(root, ctx), onOpen })`, and add an entry to the lazy manifest in `js/tools/registry.js`.
- **Add a Board Widget**: Create a script in `js/widgets/`, call `HB.widgets.register({ type, title, description, defaultSize, minSize, maxSize, render(bodyEl, widget) })`, and include its `<script defer>` tag in `homepage.html`.
- **Verify Syntax & `file://` Compatibility**:
  ```bash
  find js -name '*.js' -print0 | xargs -0 -n 1 node --check
  grep -rnE '^\s*(import|export)\b' js/   # should return no matches
  ```
