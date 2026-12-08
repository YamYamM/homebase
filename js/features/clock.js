/* clock.js — live clock and date in the page header. */
(function () {
  const HB = (window.HB = window.HB || {});

  function init() {
    const time = HB.dom.byId('clockTime');
    const date = HB.dom.byId('clockDate');
    if (!time || !date) return;

    function tick() {
      if (document.hidden) return;
      const now = new Date();
      time.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
      date.textContent = now.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    }
    tick();
    setInterval(tick, 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  }

  HB.app.register('clock', init);
})();
