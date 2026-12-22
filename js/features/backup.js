/* backup.js — export / import of all data as a JSON file. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { byId, toast, download } = HB.dom;

  function exportBackup() {
    HB.toolbar?.closeCustomize();
    const day = HB.date.todayISO();
    download(`homepage-backup-${day}.json`, JSON.stringify(HB.store.exportData(), null, 2), 'application/json');
  }

  function mergeBoardItems(targetCategories, targetShortcuts, sourceCategories, sourceShortcuts) {
    const knownCategories = new Set(targetCategories.map(c => c.id));
    (sourceCategories || []).forEach(c => {
      if (!c || typeof c !== 'object') return;
      const norm = HB.store.normalizeCategory(c);
      if (!knownCategories.has(norm.id)) {
        knownCategories.add(norm.id);
        targetCategories.push(norm);
      }
    });
    const fallbackCatId = (targetCategories[0] && targetCategories[0].id) || 'cat-general';
    const knownUrls = new Set(targetShortcuts.map(sc => sc.url));
    (sourceShortcuts || []).forEach(sc => {
      const norm = HB.store.normalizeShortcut(sc, fallbackCatId);
      if (norm && !knownUrls.has(norm.url)) {
        knownUrls.add(norm.url);
        if (!knownCategories.has(norm.categoryId)) norm.categoryId = fallbackCatId;
        targetShortcuts.push({ ...norm, id: HB.dom.uid('sc') });
      }
    });
  }

  function summarizeBackup(imported) {
    const activeId = imported.settings?.activeProfileId;
    const profiles = Array.isArray(imported.profiles) && imported.profiles.length ? imported.profiles : null;
    let shortcutCount = imported.shortcuts.length;
    if (profiles) {
      shortcutCount = profiles.reduce((sum, p) => {
        const list = p.id === activeId ? imported.shortcuts : (Array.isArray(p.shortcuts) ? p.shortcuts : []);
        return sum + list.length;
      }, 0);
    }
    const boardCount = profiles ? profiles.length : 1;
    const noteCount = Array.isArray(imported.settings?.notes)
      ? imported.settings.notes.length
      : (typeof imported.settings?.notes === 'string' && imported.settings.notes.trim() ? 1 : 0);
    const todoCount = Array.isArray(imported.settings?.todos) ? imported.settings.todos.length : 0;

    const parts = [`${shortcutCount} shortcut(s)`];
    if (boardCount > 1) parts[0] += ` across ${boardCount} board(s)`;
    if (noteCount) parts.push(`${noteCount} note(s)`);
    if (todoCount) parts.push(`${todoCount} task(s)`);
    return `Found ${parts.join(', ')}. Replace everything (including settings) or merge items into your current setup?`;
  }

  /** Merge: add boards/categories/shortcuts/todos/notes/pomo history that aren't already present. */
  function merge(imported) {
    HB.store.update(s => {
      mergeBoardItems(s.categories, s.shortcuts, imported.categories, imported.shortcuts);

      const importedActiveId = imported.settings?.activeProfileId;
      if (Array.isArray(imported.profiles)) {
        imported.profiles.forEach(impProf => {
          if (!impProf || !impProf.id || impProf.id === importedActiveId) return;
          if (impProf.id === s.settings.activeProfileId) {
            mergeBoardItems(s.categories, s.shortcuts, impProf.categories, impProf.shortcuts);
            return;
          }
          const existing = s.profiles.find(p => p.id === impProf.id);
          if (existing) {
            existing.categories = Array.isArray(existing.categories) ? existing.categories : [];
            existing.shortcuts = Array.isArray(existing.shortcuts) ? existing.shortcuts : [];
            mergeBoardItems(existing.categories, existing.shortcuts, impProf.categories, impProf.shortcuts);
          } else {
            const normalized = HB.store.normalizeProfile(impProf);
            normalized.shortcuts = normalized.shortcuts.map(sc => ({ ...sc, id: HB.dom.uid('sc') }));
            s.profiles.push(normalized);
          }
        });
      }

      const knownTodoIds = new Set(s.settings.todos.map(t => t.id));
      (imported.settings?.todos || []).forEach(todo => {
        const normalized = HB.store.normalizeTodo(todo);
        if (!knownTodoIds.has(normalized.id)) {
          knownTodoIds.add(normalized.id);
          s.settings.todos.push(normalized);
        }
      });

      const importedNotes = imported.settings?.notes;
      if (Array.isArray(importedNotes)) {
        const knownNoteIds = new Set(s.settings.notes.map(n => n.id));
        importedNotes.forEach(note => {
          const normalized = HB.store.normalizeNote(note);
          if (!knownNoteIds.has(normalized.id)) {
            knownNoteIds.add(normalized.id);
            s.settings.notes.push(normalized);
          }
        });
      } else if (typeof importedNotes === 'string' && importedNotes.trim()) {
        const exists = s.settings.notes.some(n => n.content === importedNotes);
        if (!exists) {
          s.settings.notes.push(HB.store.normalizeNote({
            title: 'Imported Scratchpad',
            content: importedNotes,
            pinned: true
          }));
        }
      }

      const importedHistory = imported.settings?.pomoHistory;
      if (Array.isArray(importedHistory) && importedHistory.length) {
        const keyOf = rec => rec.id || `${rec.completedAt}:${rec.durationSeconds}`;
        const knownHistory = new Set(s.settings.pomoHistory.map(keyOf));
        let addedHistory = false;
        importedHistory.forEach(rec => {
          if (!rec || typeof rec !== 'object' || !Number.isFinite(Number(rec.completedAt))) return;
          const key = keyOf(rec);
          if (!knownHistory.has(key)) {
            knownHistory.add(key);
            s.settings.pomoHistory.push({
              id: rec.id || HB.dom.uid('pomo'),
              completedAt: Number(rec.completedAt),
              startedAt: Number(rec.startedAt) || Number(rec.completedAt),
              durationSeconds: Math.max(0, Number(rec.durationSeconds) || 0),
              taskId: typeof rec.taskId === 'string' ? rec.taskId : '',
              taskTitle: typeof rec.taskTitle === 'string' ? rec.taskTitle : 'Unlinked focus session'
            });
            addedHistory = true;
          }
        });
        if (addedHistory) {
          s.settings.pomoHistory.sort((a, b) => (Number(a.completedAt) || 0) - (Number(b.completedAt) || 0));
          s.settings.pomoHistory = s.settings.pomoHistory.slice(-HB.constants.POMO_HISTORY_LIMIT);
        }
      }

      const importedAlarms = imported.settings?.alarms;
      if (Array.isArray(importedAlarms)) {
        const knownAlarmIds = new Set(s.settings.alarms.map(a => a.id));
        importedAlarms.forEach(alarm => {
          const normalized = HB.store.normalizeAlarm(alarm);
          if (!knownAlarmIds.has(normalized.id)) {
            knownAlarmIds.add(normalized.id);
            s.settings.alarms.push(normalized);
          }
        });
      }

      HB.store.sanitize(s);
    }, HB.constants.TOPICS);
  }

  function replace(imported) {
    HB.store.replace({
      schema: imported.schema,
      categories: imported.categories,
      shortcuts: imported.shortcuts,
      widgets: imported.widgets,
      settings: imported.settings,
      collapsedSections: imported.collapsedSections,
      layoutSnapshots: imported.layoutSnapshots,
      profiles: imported.profiles
    });
  }

  function importBackup(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const imported = JSON.parse(reader.result);
        if (!imported || typeof imported !== 'object' || !Array.isArray(imported.shortcuts)) {
          throw new Error('Invalid backup format');
        }
        const mode = await HB.dom.dialog({
          title: 'Import Backup',
          message: summarizeBackup(imported),
          buttons: [
            { label: 'Cancel', value: null },
            { label: 'Merge', value: 'merge' },
            { label: 'Replace', value: 'replace', className: 'btn-primary' }
          ]
        });
        if (!mode) return;
        if (mode === 'replace') replace(imported); else merge(imported);
        toast('Backup imported successfully');
      } catch (err) {
        toast('Import failed: ' + err.message);
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  }

  function importBookmarksHtml(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const doc = new DOMParser().parseFromString(reader.result, 'text/html');
        const links = Array.from(doc.querySelectorAll('a[href]'));
        if (!links.length) throw new Error('No bookmarks found in HTML file');

        let addedCats = 0;
        let addedLinks = 0;

        HB.store.update(s => {
          const knownUrls = new Set(s.shortcuts.map(sc => sc.url));
          const catByName = new Map(s.categories.map(c => [c.name.toLowerCase(), c]));
          const fallbackCat = s.categories.find(c => c.isDefault) || s.categories[0];
          const fallbackId = fallbackCat ? fallbackCat.id : 'cat-general';
          const fallbackColor = (fallbackCat && fallbackCat.color) || HB.constants.SWATCHES[0];

          links.forEach(a => {
            const href = HB.url.normalizeUrl(a.getAttribute('href') || '');
            if (!href || !/^https?:\/\//i.test(href) || knownUrls.has(href)) return;
            knownUrls.add(href);

            const dl = a.closest('dl');
            const folderHeading = dl?.previousElementSibling?.tagName === 'H3' ? dl.previousElementSibling.textContent.trim() : '';
            let cat = folderHeading ? catByName.get(folderHeading.toLowerCase()) : null;
            if (folderHeading && !cat) {
              cat = HB.store.normalizeCategory({
                id: HB.dom.uid('cat'),
                name: folderHeading,
                emoji: '📁',
                color: HB.constants.SWATCHES[(s.categories.length) % HB.constants.SWATCHES.length]
              });
              catByName.set(folderHeading.toLowerCase(), cat);
              s.categories.push(cat);
              addedCats++;
            }

            const sc = HB.store.normalizeShortcut({
              id: HB.dom.uid('sc'),
              title: (a.textContent || href).trim().slice(0, 80),
              url: href,
              categoryId: cat ? cat.id : fallbackId,
              color: (cat && cat.color) || fallbackColor
            }, fallbackId);
            if (sc) {
              s.shortcuts.push(sc);
              addedLinks++;
            }
          });
          HB.widgets?.ensureStickySlots?.(s);
        }, ['categories', 'shortcuts']);

        if (!addedLinks) return toast('All bookmarks in this file are already present');
        toast(`Imported ${addedLinks} bookmark(s) in ${addedCats} new folder(s)`);
      } catch (err) {
        toast('Bookmark import failed: ' + err.message);
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  }

  function init() {
    const btnExport = byId('btnExport');
    const btnImport = byId('btnImport');
    const fileImport = byId('fileImport');
    const btnImportBookmarks = byId('btnImportBookmarks');
    const fileImportBookmarks = byId('fileImportBookmarks');
    if (btnExport) btnExport.onclick = exportBackup;
    if (btnImport && fileImport) {
      btnImport.onclick = () => { HB.toolbar?.closeCustomize(); fileImport.click(); };
      fileImport.onchange = importBackup;
    }
    if (btnImportBookmarks && fileImportBookmarks) {
      btnImportBookmarks.onclick = () => { HB.toolbar?.closeCustomize(); fileImportBookmarks.click(); };
      fileImportBookmarks.onchange = importBookmarksHtml;
    }
  }

  HB.backup = { exportBackup };
  HB.app.register('backup', init, { defer: true });
})();
