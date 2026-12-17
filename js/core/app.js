/*
 * app.js — feature lifecycle.
 *
 * Each feature registers an init function when its script loads:
 *     HB.app.register('grid', init);
 * main.js calls HB.app.start() last. Features initialise in load order, then
 * 'app:ready' fires (features do their first render there). Cached icons load from
 * IndexedDB afterwards; 'icons:restored' then fires so the grid can redraw with them.
 * A slow or unavailable IndexedDB therefore never blocks the page.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const features = [];
  let started = false;

  HB.app = {
    register(name, init, opts = {}) { features.push({ name, init, defer: !!opts.defer }); },

    async start() {
      if (started) return;
      started = true;
      try { await HB.store.init(); } catch (err) { console.error('[app] store init failed', err); }

      const immediate = features.filter(f => !f.defer);
      const deferred = features.filter(f => f.defer);

      immediate.forEach(({ name, init }) => {
        try { init(); } catch (err) { console.error(`[app] feature "${name}" failed to init`, err); }
      });
      HB.events.emit('app:ready');

      // Kick off icon restoration right away (typically already resolved from boot.js preload).
      const iconsTask = HB.store.restoreIcons()
        .then(updatedIconIds => HB.events.emit('icons:restored', updatedIconIds))
        .catch(err => console.error('[app] icon restore failed', err));

      // Initialize secondary modal/hotkey features after the first paint of the shortcut grid.
      if (deferred.length) {
        const runDeferred = () => {
          deferred.forEach(({ name, init }) => {
            try { init(); } catch (err) { console.error(`[app] feature "${name}" failed to init`, err); }
          });
        };
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => setTimeout(runDeferred, 0));
        } else {
          setTimeout(runDeferred, 0);
        }
      }

      await iconsTask;
    }
  };
})();
