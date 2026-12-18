/*
 * widgets/pomodoro.js — singular, fixed-size, non-resizable Pomodoro Timer widget
 * containing the full focus timer, task selector, cycle dots, and collapsible settings.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, clear } = HB.dom;

  HB.widgets.register({
    type: 'pomodoro',
    title: 'Pomodoro Timer',
    description: 'Full focus timer with task linking, cycle dots, and sound settings (fixed size).',
    icon: 'timer',
    allowMultiple: false,
    resizable: false,
    defaultSize: { w: 3, h: 3 },
    minSize: { w: 3, h: 3 },
    maxSize: { w: 3, h: 3 },
    presets: [],

    getHeader() {
      return {
        title: 'Pomodoro',
        headerAction: {
          label: 'Stats',
          title: 'Open Pomodoro tab',
          onClick: () => HB.store.setActiveTab('pomodoro')
        }
      };
    },

    render(bodyEl) {
      clear(bodyEl);
      if (!HB.pomodoro?.mountView) {
        bodyEl.appendChild(h('div', { class: 'widget-empty', text: 'Pomodoro view unavailable.' }));
        return;
      }
      const host = h('div', { class: 'pomodoro-card sidebar-pomodoro widget-pomo-full' });
      bodyEl.appendChild(host);
      return HB.pomodoro.mountView(host);
    }
  });
})();
