/*
 * boot.js — tiny <head> bootstrap (external file for Manifest V3 CSP compatibility).
 * Runs before stylesheets paint to prevent theme/pattern FOUC, kicks off IndexedDB
 * prefetch in parallel with asset loading, and promotes the non-blocking tools.css
 * stylesheet once loaded.
 */
(function () {
  let cachedAppearance = null;
  try {
    const raw = localStorage.getItem('homebase_appearance_v1');
    if (raw) {
      cachedAppearance = JSON.parse(raw);
      const r = document.documentElement;
      if (cachedAppearance.theme) r.setAttribute('data-theme', cachedAppearance.theme);
      if (cachedAppearance.density) r.setAttribute('data-density', cachedAppearance.density);
      if (cachedAppearance.pattern) r.setAttribute('data-pattern', cachedAppearance.pattern);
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

    // Preload cached favicons in parallel so restoreIcons() resolves immediately after app:ready.
    window.__hbIconsPreload = new Promise(resolve => {
      try {
        const req = indexedDB.open('offline_speed_dial_icons', 1);
        let upgraded = false;
        req.onupgradeneeded = () => { upgraded = true; req.transaction.abort(); };
        req.onerror = req.onblocked = () => resolve(null);
        req.onsuccess = () => {
          if (upgraded) { resolve(null); return; }
          const db = req.result;
          try {
            const tx = db.transaction('icons', 'readonly');
            const map = new Map();
            const r = tx.objectStore('icons').getAll();
            r.onsuccess = () => {
              (r.result || []).forEach(row => {
                if (row && row.id && row.data) map.set(row.id, row.data);
              });
            };
            tx.oncomplete = () => resolve({ db, map });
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

  function paintEarlyShell() {
    // Restore collapsed sidebar immediately so it never flashes expanded -> collapsed.
    if (cachedAppearance && cachedAppearance.sidebarCollapsed) {
      const shell = document.getElementById('appShell');
      if (shell) shell.classList.add('sidebar-collapsed');
    }

    // Paint live clock & date on first DOM ready, before IndexedDB resolves.
    const timeEl = document.getElementById('clockTime');
    const dateEl = document.getElementById('clockDate');
    if (timeEl && dateEl && !timeEl.querySelector('.clock-hm')) {
      const now = new Date();
      const pad2 = n => String(n).padStart(2, '0');
      const hm = document.createElement('span');
      hm.className = 'clock-hm';
      hm.textContent = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
      const sec = document.createElement('span');
      sec.className = 'clock-seconds';
      sec.textContent = `:${pad2(now.getSeconds())}`;
      timeEl.replaceChildren(hm, sec);
      dateEl.textContent = now.toLocaleDateString(undefined, {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
      });
    }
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

  function onDomReady() {
    paintEarlyShell();
    promoteToolsCss();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onDomReady, { once: true });
  } else {
    onDomReady();
  }
})();
