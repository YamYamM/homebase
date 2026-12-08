/* backup.js — export / import of all data as a JSON file. */
(function () {
  const HB = window.HB;
  const { byId, toast, download } = HB.dom;

  function exportBackup() {
    HB.toolbar?.closeCustomize();
    const day = new Date().toISOString().slice(0, 10);
    download(`homepage-backup-${day}.json`, JSON.stringify(HB.store.exportData(), null, 2), 'application/json');
  }

  function mergeBoardItems(targetCategories, targetShortcuts, sourceCategories, sourceShortcuts) {
    const knownCategories = new Set(targetCategories.map(c => c.id));
    (sourceCategories || []).forEach(c => {
      if (c && c.id && !knownCategories.has(c.id)) {
        knownCategories.add(c.id);
        targetCategories.push(c);
      }
    });
    const knownUrls = new Set(targetShortcuts.map(sc => sc.url));
    (sourceShortcuts || []).forEach(sc => {
      if (sc && sc.url && !knownUrls.has(sc.url)) {
        knownUrls.add(sc.url);
        targetShortcuts.push({ ...sc, id: HB.dom.uid('sc') });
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
            s.profiles.push({
              ...impProf,
              categories: Array.isArray(impProf.categories) ? impProf.categories : [],
              shortcuts: Array.isArray(impProf.shortcuts) ? impProf.shortcuts.map(sc => ({ ...sc, id: HB.dom.uid('sc') })) : [],
              collapsedSections: impProf.collapsedSections && typeof impProf.collapsedSections === 'object' ? impProf.collapsedSections : {}
            });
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
          if (!rec || typeof rec !== 'object') return;
          const key = keyOf(rec);
          if (!knownHistory.has(key)) {
            knownHistory.add(key);
            s.settings.pomoHistory.push(rec);
            addedHistory = true;
          }
        });
        if (addedHistory) {
          s.settings.pomoHistory.sort((a, b) => (Number(a.completedAt) || 0) - (Number(b.completedAt) || 0));
          s.settings.pomoHistory = s.settings.pomoHistory.slice(-HB.constants.POMO_HISTORY_LIMIT);
        }
      }
    }, HB.constants.TOPICS);
  }

  function replace(imported) {
    HB.store.replace({
      schema: imported.schema,
      categories: imported.categories,
      shortcuts: imported.shortcuts,
      settings: imported.settings,
      collapsedSections: imported.collapsedSections,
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

        const { categories, shortcuts } = HB.store.state;
        const knownUrls = new Set(shortcuts.map(sc => sc.url));
        const catByName = new Map(categories.map(c => [c.name.toLowerCase(), c]));
        const fallbackCat = categories.find(c => c.isDefault) || categories[0];

        let addedCats = 0;
        let addedLinks = 0;
        const newCats = [];
        const newShortcuts = [];

        links.forEach(a => {
          const href = (a.getAttribute('href') || '').trim();
          if (!/^https?:\/\//i.test(href) || knownUrls.has(href)) return;
          knownUrls.add(href);

          // Find nearest folder <h3> above this <dt>
          const dl = a.closest('dl');
          const folderHeading = dl?.previousElementSibling?.tagName === 'H3' ? dl.previousElementSibling.textContent.trim() : '';
          let cat = folderHeading ? catByName.get(folderHeading.toLowerCase()) : null;
          if (folderHeading && !cat) {
            cat = {
              id: HB.dom.uid('cat'),
              name: folderHeading,
              emoji: '📁',
              color: HB.constants.SWATCHES[(categories.length + addedCats) % HB.constants.SWATCHES.length],
              hidden: false,
              isDefault: false
            };
            catByName.set(folderHeading.toLowerCase(), cat);
            newCats.push(cat);
            addedCats++;
          }

          newShortcuts.push({
            id: HB.dom.uid('sc'),
            title: (a.textContent || href).trim().slice(0, 80),
            url: href,
            desc: '',
            categoryId: (cat || fallbackCat).id,
            color: (cat || fallbackCat).color || '#38bdf8',
            emoji: '',
            iconData: '',
            target: 'default'
          });
          addedLinks++;
        });

        if (!addedLinks) return toast('All bookmarks in this file are already present');
        HB.store.update(s => {
          s.categories.push(...newCats);
          s.shortcuts.push(...newShortcuts);
        }, ['categories', 'shortcuts']);
        toast(`Imported ${addedLinks} bookmark(s) in ${addedCats} new folder(s)`);
      } catch (err) {
        toast('Bookmark import failed: ' + err.message);
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  }

  function init() {
    byId('btnExport').onclick = exportBackup;
    byId('btnImport').onclick = () => {
      HB.toolbar?.closeCustomize();
      byId('fileImport').click();
    };
    byId('fileImport').onchange = importBackup;
    byId('btnImportBookmarks').onclick = () => {
      HB.toolbar?.closeCustomize();
      byId('fileImportBookmarks').click();
    };
    byId('fileImportBookmarks').onchange = importBookmarksHtml;
  }

  HB.app.register('backup', init);
})();
