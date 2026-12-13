/*
 * sync.js — cross-device sync via browser.storage.sync / chrome.storage.sync (extension mode only).
 *
 * The whole exported state (no favicons) is gzipped, base64-encoded and split into <8 KB chunks
 * (the per-item limit), written together with a small meta record. Conflict rule: last write wins.
 * View-only settings (active tab/category/board) stay local. Favicons stay local and are re-fetched.
 */
(function () {
  const HB = (window.HB = window.HB || {});

  const META_KEY = 'hb_sync_meta';
  const CHUNK_PREFIX = 'hb_sync_chunk_';
  const LOCAL_KEY = 'hb_sync_state_v1';
  const BACKUP_KEY = 'offline_speed_dial_presync_backup';
  const CHUNK_SIZE = 7000;      // chars; sync item limit is 8192 bytes incl. key + quotes
  const MAX_TOTAL = 90000;      // quota is 102400 bytes for the whole area
  const PUSH_DELAY_MS = 4000;
  const LOCAL_ONLY_SETTINGS = ['activeTab', 'activeCategory', 'activeProfileId'];

  let local = null;
  let pushTimer = null;
  let busy = Promise.resolve();
  let warnedQuota = false;

  function loadLocal() {
    const saved = HB.storage.getJSON(LOCAL_KEY, null) || {};
    local = {
      device: saved.device || HB.dom.uid('dev'),
      seenTs: saved.seenTs || 0,
      hash: saved.hash || '',
      chunks: saved.chunks || 0
    };
    saveLocal();
  }

  function saveLocal() {
    try { HB.storage.setJSON(LOCAL_KEY, local); } catch {}
  }

  function hashStr(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16) + ':' + str.length;
  }

  /** Hash of the syncable part of a state export (ignores view-only settings). */
  function stateHash(data) {
    const copy = JSON.parse(JSON.stringify(data));
    if (copy.settings) LOCAL_ONLY_SETTINGS.forEach(k => { delete copy.settings[k]; });
    return hashStr(JSON.stringify(copy));
  }

  function bytesToBase64(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  async function pipeBytes(bytes, stream) {
    const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
    return new Uint8Array(await out.arrayBuffer());
  }

  async function encode(text) {
    const gz = await pipeBytes(new TextEncoder().encode(text), new CompressionStream('gzip'));
    return bytesToBase64(gz);
  }

  async function decode(b64) {
    const raw = await pipeBytes(base64ToBytes(b64), new DecompressionStream('gzip'));
    return new TextDecoder().decode(raw);
  }

  async function push() {
    const data = HB.store.exportData();
    const hash = stateHash(data);
    if (hash === local.hash) return;

    const payload = await encode(JSON.stringify(data));
    if (payload.length > MAX_TOTAL) {
      if (!warnedQuota) {
        warnedQuota = true;
        HB.dom.toast('Sync paused: data is too large for browser sync. Use backup export instead.');
      }
      return;
    }

    const chunkCount = Math.ceil(payload.length / CHUNK_SIZE);
    const ts = Math.max(Date.now(), local.seenTs + 1);
    const items = {};
    for (let i = 0; i < chunkCount; i++) {
      items[CHUNK_PREFIX + i] = payload.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
    }
    items[META_KEY] = { v: 1, n: chunkCount, ts, device: local.device, sum: hashStr(payload) };

    await HB.storage.sync.set(items);
    const stale = [];
    for (let i = chunkCount; i < local.chunks; i++) stale.push(CHUNK_PREFIX + i);
    if (stale.length) await HB.storage.sync.remove(stale).catch(() => {});

    local.seenTs = ts;
    local.hash = hash;
    local.chunks = chunkCount;
    saveLocal();
  }

  async function pull() {
    const metaRes = await HB.storage.sync.get(META_KEY);
    const meta = metaRes && metaRes[META_KEY];
    if (!meta || meta.v !== 1 || meta.ts <= local.seenTs) return false;
    if (meta.device === local.device) {
      local.seenTs = meta.ts;
      saveLocal();
      return false;
    }

    const keys = [];
    for (let i = 0; i < meta.n; i++) keys.push(CHUNK_PREFIX + i);
    const got = await HB.storage.sync.get(keys);
    const parts = keys.map(k => got[k]);
    if (parts.some(p => typeof p !== 'string')) return false;
    const payload = parts.join('');
    if (hashStr(payload) !== meta.sum) return false;

    const next = JSON.parse(await decode(payload));
    const current = HB.store.state;

    // First time this device receives remote data: keep a safety copy of what it had.
    if (local.seenTs === 0) {
      try { HB.storage.setJSON(BACKUP_KEY, HB.store.exportData()); } catch {}
    }

    next.settings = next.settings || {};
    next.settings.activeTab = current.settings.activeTab;
    if (next.settings.activeProfileId === current.settings.activeProfileId) {
      next.settings.activeCategory = current.settings.activeCategory;
    }
    HB.store.replace(next);

    local.seenTs = meta.ts;
    local.hash = stateHash(HB.store.exportData());
    local.chunks = meta.n;
    saveLocal();
    HB.dom.toast('Synced from another device');
    return true;
  }

  function run(task) {
    busy = busy.then(task).catch(err => console.error('[sync]', err));
    return busy;
  }

  function schedulePush(immediate) {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => run(push), immediate ? 0 : PUSH_DELAY_MS);
  }

  function init() {
    if (!HB.storage.sync.available || typeof CompressionStream === 'undefined') return;
    loadLocal();

    HB.events.on('app:ready', () => {
      run(async () => {
        await pull();
        schedulePush(false);
      });
    });

    HB.events.on('store:changed', () => schedulePush(false));

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && pushTimer) schedulePush(true);
    });

    HB.storage.sync.onChanged(changes => {
      if (changes[META_KEY]) run(pull);
    });
  }

  HB.sync = { pushNow: () => run(push) };
  HB.app.register('sync', init);
})();
