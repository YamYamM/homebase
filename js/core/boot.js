/*
 * boot.js — tiny <head> bootstrap (external file for Manifest V3 CSP compatibility).
 * Runs before stylesheets paint to prevent theme/pattern FOUC, kicks off IndexedDB
 * prefetch in parallel with asset loading, and promotes the non-blocking tools.css
 * stylesheet once loaded.
 */
(function () {
  try {
    const raw = localStorage.getItem('homebase_appearance_v1');
    if (raw) {
      const a = JSON.parse(raw);
      const r = document.documentElement;
      if (a.theme) r.setAttribute('data-theme', a.theme);
      if (a.density) r.setAttribute('data-density', a.density);
      if (a.pattern) r.setAttribute('data-pattern', a.pattern);
    }
  } catch {}

  if ('indexedDB' in window) {
    const stores = ['meta', 'profiles', 'categories', 'shortcuts', 'notes', 'todos', 'pomoHistory', 'alarms'];
    window.__hbPreload = new Promise(resolve => {
      try {
        const req = indexedDB.open('homebase_db', 2);
        let upgraded = false;
        req.onupgradeneeded = () => { upgraded = true; req.transaction.abort(); };
        req.onerror = req.onblocked = () => resolve(null);
        req.onsuccess = () => {
          if (upgraded) { resolve(null); return; }
          const db = req.result;
          try {
            const tx = db.transaction(stores, 'readonly');
            const rows = {};
            stores.forEach(name => {
              const r = tx.objectStore(name).getAll();
              r.onsuccess = () => { rows[name] = r.result || []; };
            });
            tx.oncomplete = () => resolve({ db, rows });
            tx.onerror = tx.onabort = () => resolve(null);
          } catch {
            resolve(null);
          }
        };
      } catch {
        resolve(null);
      }
    });
  }

  function promoteToolsCss() {
    const link = document.getElementById('toolsStylesheet');
    if (!link) return;
    if (link.sheet) {
      link.media = 'all';
    } else {
      link.addEventListener('load', () => { link.media = 'all'; }, { once: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', promoteToolsCss, { once: true });
  } else {
    promoteToolsCss();
  }
})();
