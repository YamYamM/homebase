/*
 * widgets/pinned.js — dedicated widget box displaying all pinned (starred) shortcuts.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, clear } = HB.dom;

  HB.widgets.register({
    type: 'pinned',
    title: 'Pinned Shortcuts',
    description: 'Compact strip or box showing your starred shortcuts.',
    icon: 'home',
    allowMultiple: false,
    defaultSize: { w: 6, h: 2 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 12, h: 4 },
    presets: [
      { label: '4×2', w: 4, h: 2 },
      { label: '6×2', w: 6, h: 2 },
      { label: '12×2', w: 12, h: 2 }
    ],

    getHeader() {
      const count = (HB.store.state.shortcuts || []).filter(sc => sc.pinned).length;
      return { title: '★ Pinned', meta: count ? `(${count})` : '' };
    },

    render(bodyEl, _widget, ctx) {
      clear(bodyEl);
      const pinned = (ctx.visibleShortcuts || []).filter(sc => sc.pinned);
      if (!pinned.length) {
        bodyEl.appendChild(h('div', {
          class: 'widget-empty',
          text: 'Right-click any shortcut and choose "Pin to Top" to feature it here.'
        }));
        return;
      }
      const grid = h('div', { class: 'cards-grid cards-grid-pinned widget-cards-grid' },
        pinned.map(sc => ctx.buildCard(sc, { pinnedCopy: true, inWidget: true }))
      );
      bodyEl.appendChild(grid);
    }
  });
})();
