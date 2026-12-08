---
name: audit-best-practices
description: Audit homebase code against DRY, KISS, SRP, security, lifecycle, and file:// best practices, then optionally fix findings and verify. Use when reviewing code quality, hunting tech debt, or before major refactors. Do not use for simple single-file syntax verification (use verify-app) or scaffolding a new tool (use add-tool).
---

Run a structured best-practices audit across `homebase`, keeping all recommendations compatible with its zero-build, offline, classic-script (`file://`) architecture.

## 1. Scope & Shard the Audit

- **Full-repo audit:** Launch parallel `research` subagents across the four codebase areas so nothing is skimmed:
  1. **Core, HTML & CSS:** `homepage.html`, `js/main.js`, `js/core/*`, `css/*`
  2. **UI Features:** `js/features/*.js`
  3. **Productivity Tools:** `js/tools/registry.js`, `js/tools/notes*`, `js/tools/todos*`, `js/tools/pomodoro*`, `js/features/pomodoro/*`
  4. **Dev & Utility Tools:** `js/tools/{codec,color,converter,cron,diff,generator,hash,json,jwt,regex,timestamp}.js`
- **Targeted audit:** For a single feature or tool, read the relevant files directly without spawning subagents.

## 2. Evaluate Against the Checklist

Check every area for concrete, line-cited issues:

1. **Security & Input Validation**
   - Reject unsafe URL schemes (`javascript:`, `data:`, scheme-relative `//`) via `HB.url.normalizeUrl` / `isSafeUrl`.
   - Build DOM with `HB.dom.h()` and `textContent`; avoid `innerHTML` with interpolated data.
   - Enforce invariants in `js/core/store.js:sanitize()` for both saved state and imported/merged backups (`js/features/backup.js`).

2. **DRY & Shared Primitives**
   - Use `HB.date` (`pad2`, `todayISO`, `parseISODate`, `formatDuration`) instead of local date helpers.
   - Use `HB.ui` (`openPicker`, `createListDrag`, `populateBoardSelect`) instead of duplicating popovers, pointer list-drags, or board `<select>` builders.
   - Use `HB.tools.ui` (`setOutput`, `getOutput`, `copyButton`) and `HB.dom.debounce` in dev/utility tools.
   - Reference `HB.constants` enums (`THEMES`, `PATTERNS`, `DENSITIES`, `TODO_VIEWS`, `NOTE_MODES`, etc.) as the single source of truth.

3. **SRP, Coupling & Modularity**
   - Flag oversized closures/god files mixing unrelated subsystems; split into focused classic-script submodules wired in dependency order in `homepage.html`.
   - Replace synthetic DOM `.click()` orchestration and direct DOM probing across features with `HB.events` or explicit `HB.*` methods.

4. **State & Storage Discipline**
   - Never cache `HB.store.state`; mutate only inside `HB.store.update(mutator, topics)`, resolving targets by `id` inside the mutator.
   - Only `js/core/storage.js` may touch `localStorage` or `indexedDB`.
   - Persist favicons only when fetched/uploaded/imported (`HB.store.saveIcon` / `deleteIcon` / `pruneIcons`), never on every `store.save()`.

5. **Lifecycle, Async & Performance**
   - Return cleanup functions from utility-tab `render()` calls; cancel active drags, timers, and `modal.closeAll()` dialogs cleanly.
   - Guard async operations (e.g., favicon fetch, Web Crypto hashing) with monotonic sequence IDs so stale responses never overwrite newer state.
   - Separate high-frequency ticks (`'tick'`) from structural state events (`'state'`) so unrelated views do not rebuild DOM every second.
   - Debounce expensive keystroke handlers (`cron`, `regex`, `hash`) and ensure `file://` fallbacks exist where browser APIs (`navigator.clipboard`, `crypto.subtle`) can be restricted.

6. **CSS & Accessibility**
   - Use CSS custom properties (`--bg`, `--text`, `--accent`, `--z-*`, `--font-mono`, `--chart-*`) from `css/base.css` rather than hardcoded colors or magic z-index numbers.
   - Consolidate duplicate media queries and eliminate `!important` overrides.
   - Ensure `<label for="...">`, `type="button"`, and `aria-hidden` on modals are consistent in `homepage.html`.

## 3. Report Findings

Group findings by severity (**High** / **Medium** / **Low**). For each finding include:
- Principle violated (DRY, KISS, SRP, Security, Lifecycle, Performance, etc.)
- Exact file path and line numbers
- Specific evidence from the code
- Concrete, pragmatic fix respecting `file://` constraints

## 4. Apply Fixes (When Requested)

Fix in dependency order so shared primitives are ready before callers:
1. Core modules (`constants.js`, `date.js`, `dom.js`, `ui.js`, `url.js`, `events.js`, `storage.js`, `store.js`)
2. Dev & utility tools (`registry.js` + `js/tools/*.js`)
3. Productivity tools & Pomodoro (`engine.js`, `controller.js`, `view.js`, `notes/*`, `todos/*`)
4. Core UI features (`toolbar.js`, `boards.js`, `categories.js`, `search.js`, `shortcutGrid.js`, `shortcutModal.js`, `backup.js`, `commandPalette.js`, `hotkeys.js`, `sidebar.js`)
5. `homepage.html` wiring/accessibility and `css/*` cleanup

## 5. Verify

Run the `verify-app` checks:
- `find js -name '*.js' -print0 | xargs -0 -n 1 node --check`
- `grep -rnE '^\s*(import|export)\b' js/` (expected: no matches)
- Verify every `<script>`/`<link>` in `homepage.html` exists on disk, zero JS/CSS files are unwired, and `js/main.js` is last.
- `grep -rnE '\b(localStorage|indexedDB)\b' js/` (expected: only `js/core/storage.js` + comments).
- Run a quick `node -e` `vm` smoke test on modified pure/core modules (`url.js`, `date.js`, `events.js`, `engine.js`, `*/model.js`).
