/* backup.js — export / import of all data as a JSON file. */
(function () {
  const HB = window.HB;
  const { byId, toast, download } = HB.dom;

  function exportBackup() {
    HB.toolbar?.closeCustomize();
    const day = new Date().toISOString().slice(0, 10);
    download(`homepage-backup-${day}.json`, JSON.stringify(HB.store.exportData(), null, 2), 'application/json');
  }

  /** Merge: add categories/shortcuts that aren't already present (by id / URL). */
  function merge(imported) {
    HB.store.update(s => {
      const knownCategories = new Set(s.categories.map(c => c.id));
      (imported.categories || []).forEach(c => { if (!knownCategories.has(c.id)) s.categories.push(c); });
      const knownUrls = new Set(s.shortcuts.map(sc => sc.url));
      imported.shortcuts.forEach(sc => {
        if (!knownUrls.has(sc.url)) s.shortcuts.push({ ...sc, id: HB.dom.uid('sc') });
      });
    }, HB.constants.TOPICS);
  }

  function replace(imported) {
    const { settings, categories } = HB.store.state;
    HB.store.replace({
      categories: imported.categories || categories,
      shortcuts: imported.shortcuts,
      settings: { ...settings, ...(imported.settings || {}) },
      collapsedSections: imported.collapsedSections,
      schema: imported.schema
    });
  }

  function importBackup(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const imported = JSON.parse(reader.result);
        if (!Array.isArray(imported.shortcuts)) throw new Error('Invalid backup format');
        const mode = await HB.dom.dialog({
          title: 'Import Backup',
          message: `Found ${imported.shortcuts.length} shortcut(s). Replace existing items or merge with your current setup?`,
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
