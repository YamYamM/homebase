# homebase

An offline-first personal homepage, speed-dial launcher, and developer workspace that runs directly from disk (`file://`) with zero build steps or external dependencies.

![homebase desktop preview](assets/homebase-preview.png)

## Features

### Speed-Dial & Organization
- **Shortcut Grid**: Drag-and-drop cards onto any grid slot (or across categories), nudge slots with `Shift + Arrow` keys, and switch between **Cozy**, **Compact**, and **Spacious** card densities.
- **Pinned Shortcuts**: Pin frequently used links to a dedicated **★ Pinned** strip at the top of the page.
- **Categories & Multi-Board Profiles**: Organize shortcuts into color-coded, emoji-tagged categories, toggle category grouping, and switch between separate boards (e.g., *Personal*, *Work*) from the top bar.
- **Card Context Menu**: Right-click any card (or click `⋯`) to open in a new tab, copy its URL, pin/unpin, duplicate, edit, or delete (with toast **Undo**).
- **Offline Icon Cache**: Automatically fetches and caches favicons in IndexedDB with monogram and custom emoji/image fallbacks.

### Search, Bangs & Command Palette
- **Instant Filter & Launch**: Press `/` to focus the search bar, filter by title/URL/description/category, and press `Enter` to open the top match.
- **Search Bangs**: Prefix queries with `g `, `ddg `, `gh `, `mdn `, or `yt ` (or press `Shift + Enter`) to search the web directly.
- **Command Palette (`Cmd/Ctrl + K`)**: Quickly jump to any shortcut, workspace tool, category, board, or action from the keyboard.

### Themes & Appearance
- **5 Themes**: Midnight, Warm Paper, Nord, OLED Black, Forest
- **4 Background Patterns**: Grid, Dots, Mesh, Solid

### Sidebar Workspace & Pomodoro
- **Pomodoro Timer**: Configurable focus/break/long-break intervals, two-way task linking with Todos, Web Audio alarm sounds, and session history.
- **Productivity Tools**: Multi-note Markdown Workspace (collapsible split-view sidebar, `Write` / `Split` / `Preview` modes, interactive `- [ ]` checklists, copyable code blocks, `[[Wiki Links]]` with backlinks, inline `#tags`, Board linking, 1-click Daily Notes & starter templates, `.md` export, and Undo), Todos (with natural-language quick-add, priorities, due dates, recurrence, subtasks, notes, Smart Views, Calendar view, drag reordering, and Undo).
- **Developer Tools**: JSON Formatter, Text Diff, JWT Inspector, Regex Tester, Color & WCAG Contrast Checker, Cron Parser.
- **Utilities**: Base64 / URL Encoder, Timestamp Converter, UUID / Password Generator, Hash Generator (`SHA-1`/`256`/`384`/`512`), Unit & Timezone Converter.

### Backup & Import
- **JSON Backup**: Export and import full board state (including cached icons) with merge or replace options.
- **Browser Bookmarks Import**: Import standard `bookmarks.html` exports from Chrome, Firefox, or Safari, mapping folders to categories.

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `/` | Focus search bar |
| `Cmd/Ctrl + K` | Open Command Palette |
| `n` | Add new shortcut |
| `t` | Open Todos & focus quick-add |
| `1` – `9` | Open shortcut #1–#9 |
| `Shift + Arrow` | Move focused card on the grid |
| `Esc` | Close active menu, modal, tool panel, or clear search |

## Usage

Open `homepage.html` directly in any modern browser—no server or install required.

### As a browser extension (Chrome & Firefox)

The same package works as a new-tab override in both browsers.

- **Chrome/Edge:** `chrome://extensions` → Developer mode → Load unpacked → select this folder.
- **Firefox:** `about:debugging#/runtime/this-firefox` → Load Temporary Add-on → select `manifest.json`.
- **Store zip:** `./scripts/package.sh` creates `dist/homebase-extension.zip`.

Extension pages forbid `blob:` workers, so extension mode uses packaged workers in `js/workers/`; `file://` keeps the Blob workers. `HB.env` exposes `browser`/`runtime` (also as `data-browser`/`data-runtime` on `<html>`) for per-browser tweaks. In extension mode data also syncs between devices signed into the same Firefox/Chrome account via `storage.sync` (`js/features/sync.js`: gzipped, chunked, last-write-wins; favicons and view-only settings stay local; ~90 KB cap, a toast warns if exceeded). Across different browsers, use Backup export/import. For Chrome, pin the extension ID with a `key` in `manifest.json` so unpacked installs share one ID. Update the `gecko.id` in `manifest.json` to your own before publishing.

```
homebase/
├── homepage.html
├── css/
│   ├── base.css
│   ├── components.css
│   ├── layout.css
│   └── tools.css
└── js/
    ├── main.js
    ├── core/
    ├── features/
    └── tools/
```
