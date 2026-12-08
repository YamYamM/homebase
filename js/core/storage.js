/* storage.js — the only place that touches localStorage and IndexedDB. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { ICON_DB_NAME, ICON_STORE } = HB.constants;

  /* localStorage (JSON) */
  function getJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  /** Throws when the quota is exceeded; callers decide how to report it. */
  function setJSON(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  /* IndexedDB icon cache — native API, no library or install required. */
  let dbPromise = null;
  function openIconDb() {
    if (!('indexedDB' in window)) return Promise.resolve(null);
    if (!dbPromise) {
      dbPromise = new Promise(resolve => {
        try {
          const req = indexedDB.open(ICON_DB_NAME, 1);
          req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains(ICON_STORE)) {
              req.result.createObjectStore(ICON_STORE, { keyPath: 'id' });
            }
          };
          req.onsuccess = () => {
            const db = req.result;
            db.onclose = () => { dbPromise = null; };
            db.onversionchange = () => { db.close(); dbPromise = null; };
            resolve(db);
          };
          req.onerror = () => { dbPromise = null; resolve(null); };
          req.onblocked = () => { dbPromise = null; resolve(null); };
        } catch {
          dbPromise = null;
          resolve(null);
        }
      });
    }
    return dbPromise;
  }

  const icons = {
    async put(id, data) {
      if (!id || !data) return;
      const db = await openIconDb();
      if (!db) return;
      return new Promise(resolve => {
        try {
          const tx = db.transaction(ICON_STORE, 'readwrite');
          tx.objectStore(ICON_STORE).put({ id, data });
          tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
        } catch {
          dbPromise = null;
          resolve();
        }
      });
    },

    async get(id) {
      if (!id) return '';
      const db = await openIconDb();
      if (!db) return '';
      return new Promise(resolve => {
        try {
          const req = db.transaction(ICON_STORE).objectStore(ICON_STORE).get(id);
          req.onsuccess = () => resolve(req.result?.data || '');
          req.onerror = () => resolve('');
        } catch {
          dbPromise = null;
          resolve('');
        }
      });
    },

    async delete(id) {
      if (!id) return;
      const db = await openIconDb();
      if (!db) return;
      return new Promise(resolve => {
        try {
          const tx = db.transaction(ICON_STORE, 'readwrite');
          tx.objectStore(ICON_STORE).delete(id);
          tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
        } catch {
          dbPromise = null;
          resolve();
        }
      });
    },

    async prune(keepIds) {
      const db = await openIconDb();
      if (!db) return;
      const keep = keepIds instanceof Set ? keepIds : new Set(keepIds || []);
      return new Promise(resolve => {
        try {
          const tx = db.transaction(ICON_STORE, 'readwrite');
          const store = tx.objectStore(ICON_STORE);
          const req = store.getAllKeys();
          req.onsuccess = () => {
            (req.result || []).forEach(key => { if (!keep.has(key)) store.delete(key); });
          };
          tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
        } catch {
          dbPromise = null;
          resolve();
        }
      });
    }
  };

  HB.storage = { getJSON, setJSON, icons };
})();
