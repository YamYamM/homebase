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
  let dbPromise;
  function openIconDb() {
    if (!('indexedDB' in window)) return Promise.resolve(null);
    if (!dbPromise) {
      dbPromise = new Promise(resolve => {
        const req = indexedDB.open(ICON_DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(ICON_STORE, { keyPath: 'id' });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      });
    }
    return dbPromise;
  }

  const icons = {
    async put(id, data) {
      const db = await openIconDb();
      if (!db) return;
      return new Promise(resolve => {
        const tx = db.transaction(ICON_STORE, 'readwrite');
        tx.objectStore(ICON_STORE).put({ id, data });
        tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
      });
    },

    async get(id) {
      const db = await openIconDb();
      if (!db) return '';
      return new Promise(resolve => {
        const req = db.transaction(ICON_STORE).objectStore(ICON_STORE).get(id);
        req.onsuccess = () => resolve(req.result?.data || '');
        req.onerror = () => resolve('');
      });
    }
  };

  HB.storage = { getJSON, setJSON, icons };
})();
