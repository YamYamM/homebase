---
name: verify-app
description: Verify homebase JavaScript syntax, file:// compatibility, and homepage.html asset wiring. Use when finishing code changes, before committing, or when debugging load/runtime errors. Do not use when only editing documentation or markdown files.
---

Run static integrity checks on `homebase` to verify that all scripts and stylesheets remain valid and `file://`-compatible.

## 1. Check JavaScript Syntax

Run Node's syntax checker across every JS file:

```sh
find js -name '*.js' -print0 | xargs -0 -n 1 node --check
```

Fix any syntax errors before proceeding.

## 2. Check for `file://`-Breaking ES Module Syntax

Classic `<script>` tags are required so `homepage.html` works directly from disk. Confirm no `import` or `export` statements were introduced:

```sh
grep -rnE '^\s*(import|export)\b' js/
```

Expected output: no matches.

## 3. Verify `homepage.html` Asset Wiring & Load Order

Check that every `<script src="...">` and `<link rel="stylesheet" href="...">` in `homepage.html` exists on disk, and that every file under `js/` and `css/` is referenced in `homepage.html`:

```sh
python3 -c "
import os, re
html = open('homepage.html').read()
scripts = re.findall(r'<script src=\"([^\"]+)\">', html)
styles = re.findall(r'<link rel=\"stylesheet\" href=\"([^\"]+)\"', html)
missing = [p for p in scripts + styles if not os.path.exists(p)]
disk_js = sorted(os.path.join(r, f) for r, _, fs in os.walk('js') for f in fs if f.endswith('.js'))
disk_css = sorted(os.path.join(r, f) for r, _, fs in os.walk('css') for f in fs if f.endswith('.css'))
unwired = sorted(set(disk_js) - set(scripts)) + sorted(set(disk_css) - set(styles))
print('Missing:', missing or 'none')
print('Unwired:', unwired or 'none')
assert scripts[-1] == 'js/main.js', 'js/main.js must be loaded last'
"
```

Verify load order in `homepage.html` remains: `js/core/*` -> `js/tools/*` -> `js/features/*` -> `js/main.js`.

## 4. Check Storage Boundaries

Confirm only `js/core/storage.js` accesses `localStorage` or `indexedDB`:

```sh
grep -rnE '\b(localStorage|indexedDB)\b' js/
```

Every match should be in `js/core/storage.js` (or comments).

## 5. Report Results

Summarize pass/fail for each check. If UI or interactive behavior changed, remind the user to open `homepage.html` in a browser and check the DevTools console for runtime errors.
