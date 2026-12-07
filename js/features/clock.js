/* clock.js — live clock and date in the page header. */
(function () {
  const HB = window.HB;

  function init() {
    const time = HB.dom.byId('clockTime');
    const date = HB.dom.byId('clockDate');

    function tick() {
      const now = new Date();
      time.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
      date.textContent = now.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    }
    tick();
    setInterval(tick, 1000);
  }

  HB.app.register('clock', init);
})();
