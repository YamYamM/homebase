/* clock.js — live clock and date in the page header. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { byId, h } = HB.dom;
  const { pad2 } = HB.date;

  function init() {
    const time = byId('clockTime');
    const date = byId('clockDate');
    if (!time || !date) return;

    const hmSpan = h('span', { class: 'clock-hm' });
    const secSpan = h('span', { class: 'clock-seconds' });
    time.replaceChildren(hmSpan, secSpan);

    function tick() {
      if (document.hidden) return;
      const now = new Date();
      hmSpan.textContent = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
      secSpan.textContent = `:${pad2(now.getSeconds())}`;
      date.textContent = now.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    }
    tick();
    setInterval(tick, 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  }

  HB.app.register('clock', init);
})();
