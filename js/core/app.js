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
    register(name, init) { features.push({ name, init }); },

    async start() {
      if (started) return;
      started = true;
      try { await HB.store.init(); } catch (err) { console.error('[app] store init failed', err); }
      features.forEach(({ name, init }) => {
        try { init(); } catch (err) { console.error(`[app] feature "${name}" failed to init`, err); }
      });
      HB.events.emit('app:ready');
      let updatedIconIds = [];
      try { updatedIconIds = await HB.store.restoreIcons(); } catch (err) { console.error('[app] icon restore failed', err); }
      HB.events.emit('icons:restored', updatedIconIds);
    }
  };
})();
