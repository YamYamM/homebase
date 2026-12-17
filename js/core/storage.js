/* storage.js — the only place that touches localStorage, IndexedDB, and the extension sync area. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { APP_DB_NAME, APP_DB_VERSION, APP_STORES, ICON_DB_NAME, ICON_STORE, APPEARANCE_CACHE_KEY } = HB.constants;

  /* localStorage (JSON) — used for lightweight prefs/backoff and IDB fallback */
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

  /** Lightweight mirror of appearance & shell prefs for zero-FOUC boot in homepage.html <head>. */
  function saveAppearanceCache(partial) {
    try {
      const prev = getJSON(APPEARANCE_CACHE_KEY, {}) || {};
      setJSON(APPEARANCE_CACHE_KEY, { ...prev, ...partial });
    } catch {}
  }

  function getAppearanceCache() {
    return getJSON(APPEARANCE_CACHE_KEY, {}) || {};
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

    async getMany(ids) {
      const result = new Map();
      if (!ids || !ids.length) return result;
      if (window.__hbIconsPreload) {
        const preload = window.__hbIconsPreload;
        delete window.__hbIconsPreload;
        try {
          const pre = await preload;
          if (pre && pre.db && pre.map) {
            pre.db.onclose = () => { dbPromise = null; };
            pre.db.onversionchange = () => { pre.db.close(); dbPromise = null; };
            dbPromise = Promise.resolve(pre.db);
            ids.forEach(id => {
              if (id && pre.map.has(id)) result.set(id, pre.map.get(id));
            });
            return result;
          }
        } catch {}
      }
      const db = await openIconDb();
      if (!db) return result;
      return new Promise(resolve => {
        try {
          const tx = db.transaction(ICON_STORE, 'readonly');
          const store = tx.objectStore(ICON_STORE);
          ids.forEach(id => {
            if (!id) return;
            const req = store.get(id);
            req.onsuccess = () => {
              if (req.result?.data) result.set(id, req.result.data);
            };
          });
          tx.oncomplete = () => resolve(result);
          tx.onerror = tx.onabort = () => resolve(result);
        } catch {
          dbPromise = null;
          resolve(result);
        }
      });
    },

    async putMany(entries) {
      if (!entries || !entries.length) return;
      const db = await openIconDb();
      if (!db) return;
      return new Promise(resolve => {
        try {
          const tx = db.transaction(ICON_STORE, 'readwrite');
          const store = tx.objectStore(ICON_STORE);
          entries.forEach(({ id, data }) => { if (id && data) store.put({ id, data }); });
          tx.oncomplete = tx.onerror = tx.onabort = () => resolve();
        } catch {
          dbPromise = null;
          resolve();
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

  /* IndexedDB application database — normalized object stores with indexes */
  let appDbPromise = null;
  function openAppDb() {
    if (!('indexedDB' in window)) return Promise.resolve(null);
    if (!appDbPromise) {
      appDbPromise = new Promise(resolve => {
        try {
          const req = indexedDB.open(APP_DB_NAME, APP_DB_VERSION);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains('meta')) {
              db.createObjectStore('meta', { keyPath: 'key' });
            }
            if (!db.objectStoreNames.contains('profiles')) {
              db.createObjectStore('profiles', { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains('categories')) {
              const cats = db.createObjectStore('categories', { keyPath: ['profileId', 'id'] });
              cats.createIndex('byProfile', 'profileId', { unique: false });
            }
            if (!db.objectStoreNames.contains('shortcuts')) {
              const sc = db.createObjectStore('shortcuts', { keyPath: ['profileId', 'id'] });
              sc.createIndex('byProfile', 'profileId', { unique: false });
              sc.createIndex('byCategory', ['profileId', 'categoryId'], { unique: false });
            }
            if (!db.objectStoreNames.contains('notes')) {
              const notes = db.createObjectStore('notes', { keyPath: 'id' });
              notes.createIndex('byBoard', 'boardId', { unique: false });
              notes.createIndex('byUpdated', 'updatedAt', { unique: false });
            }
            if (!db.objectStoreNames.contains('todos')) {
              const todos = db.createObjectStore('todos', { keyPath: 'id' });
              todos.createIndex('byBoard', 'boardId', { unique: false });
            }
            if (!db.objectStoreNames.contains('pomoHistory')) {
              db.createObjectStore('pomoHistory', { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains('alarms')) {
              db.createObjectStore('alarms', { keyPath: 'id' });
            }
          };
          req.onsuccess = () => {
            const db = req.result;
            db.onclose = () => { appDbPromise = null; };
            db.onversionchange = () => { db.close(); appDbPromise = null; };
            resolve(db);
          };
          req.onerror = () => { appDbPromise = null; resolve(null); };
          req.onblocked = () => { appDbPromise = null; resolve(null); };
        } catch {
          appDbPromise = null;
          resolve(null);
        }
      });
    }
    return appDbPromise;
  }

  const db = {
    async readAll() {
      if (window.__hbPreload) {
        const preload = window.__hbPreload;
        delete window.__hbPreload;
        try {
          const pre = await preload;
          if (pre && pre.db && pre.rows) {
            pre.db.onclose = () => { appDbPromise = null; };
            pre.db.onversionchange = () => { pre.db.close(); appDbPromise = null; };
            appDbPromise = Promise.resolve(pre.db);
            return pre.rows;
          }
        } catch {}
      }
      const conn = await openAppDb();
      if (!conn) return null;
      return new Promise(resolve => {
        try {
          const tx = conn.transaction(APP_STORES, 'readonly');
          const result = {};
          APP_STORES.forEach(name => {
            const req = tx.objectStore(name).getAll();
            req.onsuccess = () => { result[name] = req.result || []; };
          });
          tx.oncomplete = () => resolve(result);
          tx.onerror = tx.onabort = () => resolve(null);
        } catch {
          appDbPromise = null;
          resolve(null);
        }
      });
    },

    async applyChanges(opsByStore) {
      const storeNames = Object.keys(opsByStore).filter(name => {
        const ops = opsByStore[name];
        return ops && ((ops.puts && ops.puts.length) || (ops.deletes && ops.deletes.length));
      });
      if (!storeNames.length) return true;
      const conn = await openAppDb();
      if (!conn) return false;
      return new Promise(resolve => {
        try {
          const tx = conn.transaction(storeNames, 'readwrite');
          storeNames.forEach(name => {
            const os = tx.objectStore(name);
            const { puts = [], deletes = [] } = opsByStore[name];
            deletes.forEach(key => os.delete(key));
            puts.forEach(record => os.put(record));
          });
          tx.oncomplete = () => resolve(true);
          tx.onerror = tx.onabort = () => resolve(false);
        } catch {
          appDbPromise = null;
          resolve(false);
        }
      });
    },

    async replaceAll(recordsByStore) {
      const conn = await openAppDb();
      if (!conn) return false;
      return new Promise(resolve => {
        try {
          const tx = conn.transaction(APP_STORES, 'readwrite');
          APP_STORES.forEach(name => {
            const os = tx.objectStore(name);
            os.clear();
            (recordsByStore[name] || []).forEach(record => os.put(record));
          });
          tx.oncomplete = () => resolve(true);
          tx.onerror = tx.onabort = () => resolve(false);
        } catch {
          appDbPromise = null;
          resolve(false);
        }
      });
    }
  };

  /* Extension sync area (browser.storage.sync / chrome.storage.sync) — roams via the browser account. */
  const extApi = (typeof globalThis.browser !== 'undefined' && globalThis.browser.storage)
    ? globalThis.browser
    : (typeof globalThis.chrome !== 'undefined' && globalThis.chrome.storage ? globalThis.chrome : null);
  const syncArea = HB.env && HB.env.isExtension && extApi && extApi.storage.sync ? extApi.storage.sync : null;

  const sync = {
    available: !!syncArea,
    get: keys => Promise.resolve(syncArea.get(keys)),
    set: items => Promise.resolve(syncArea.set(items)),
    remove: keys => Promise.resolve(syncArea.remove(keys)),
    /** handler(changes) fires for sync-area changes only. */
    onChanged(handler) {
      if (!syncArea) return;
      extApi.storage.onChanged.addListener((changes, area) => { if (area === 'sync') handler(changes); });
    }
  };

  HB.storage = { getJSON, setJSON, saveAppearanceCache, getAppearanceCache, db, icons, sync };
})();
