/* worker.js — file://-safe inline Blob Web Worker helper and shared 1s background ticker. */
(function () {
  const HB = (window.HB = window.HB || {});

  /**
   * Creates a dedicated Worker from self-contained JS source via a Blob URL.
   * In extension mode (strict CSP blocks blob: workers) opts.file, a packaged script path, is used instead.
   * Returns { worker, revoke(), terminate() } or null if Workers/Blobs are unavailable.
   */
  function create(source, opts) {
    const file = opts && opts.file;
    if (file && HB.env && HB.env.isExtension && typeof Worker !== 'undefined') {
      try {
        const worker = new Worker(file);
        return {
          worker,
          revoke() {},
          terminate() { try { worker.terminate(); } catch {} }
        };
      } catch {
        return null;
      }
    }
    if (
      typeof Worker === 'undefined' ||
      typeof Blob === 'undefined' ||
      typeof URL === 'undefined' ||
      !URL.createObjectURL
    ) {
      return null;
    }
    let url = '';
    try {
      const blob = new Blob([source], { type: 'text/javascript' });
      url = URL.createObjectURL(blob);
      const worker = new Worker(url);
      let revoked = false;
      const revoke = () => {
        if (!revoked && url) {
          revoked = true;
          try { URL.revokeObjectURL(url); } catch {}
        }
      };
      return {
        worker,
        revoke,
        terminate() {
          try { worker.terminate(); } catch {}
          revoke();
        }
      };
    } catch {
      if (url) { try { URL.revokeObjectURL(url); } catch {} }
      return null;
    }
  }

  /* Shared 1-second heartbeat ticker (avoids background-tab setInterval throttling). */
  const TICKER_SRC = 'var t=setInterval(function(){postMessage(Date.now());},1000);onmessage=function(e){if(e.data==="stop"){clearInterval(t);close();}};';
  const tickListeners = new Set();
  let tickerHandle = null;
  let fallbackInterval = null;
  let workerBlocked = false;

  function emitTick() {
    [...tickListeners].forEach(fn => {
      try { fn(); } catch {}
    });
  }

  function startFallback() {
    if (fallbackInterval) return;
    fallbackInterval = setInterval(emitTick, 1000);
  }

  function startTicker() {
    if (tickerHandle || fallbackInterval) return;
    if (!workerBlocked) {
      const handle = create(TICKER_SRC, { file: 'js/workers/ticker.js' });
      if (handle) {
        tickerHandle = handle;
        handle.worker.onmessage = () => {
          handle.revoke();
          emitTick();
        };
        handle.worker.onerror = () => {
          workerBlocked = true;
          if (tickerHandle === handle) tickerHandle = null;
          handle.terminate();
          if (tickListeners.size) startFallback();
        };
        return;
      }
      workerBlocked = true;
    }
    startFallback();
  }

  function stopTicker() {
    if (tickerHandle) {
      tickerHandle.terminate();
      tickerHandle = null;
    }
    if (fallbackInterval) {
      clearInterval(fallbackInterval);
      fallbackInterval = null;
    }
  }

  /** Subscribe to a 1-second background-resilient tick. Returns an unsubscribe function. */
  function onTick(fn) {
    tickListeners.add(fn);
    if (tickListeners.size === 1) startTicker();
    return () => {
      tickListeners.delete(fn);
      if (tickListeners.size === 0) stopTicker();
    };
  }

  HB.worker = { create, onTick };
})();
