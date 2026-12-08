/* hotkeys.js — keyboard shortcuts, as a data table. Add a row to add a shortcut. */
(function () {
  const HB = window.HB;
  const { byId, $$ } = HB.dom;

  const isTyping = () => {
    const el = document.activeElement;
    return !!el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable);
  };
  const hasOverlayOpen = () => !!document.querySelector('.modal-backdrop.open') || HB.sidebar.isToolOpen();
  const isBoardView = () => (HB.store.state.settings.activeTab || 'board') === 'board';

  const BINDINGS = [
    {
      keys: e => (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k',
      whileTyping: true,
      allowWithModifier: true,
      preventDefault: true,
      run: () => HB.commandPalette?.open()
    },
    {
      keys: e => e.key === 'Escape',
      whileTyping: true,
      run() {
        const ctxMenu = byId('cardContextMenu');
        if (ctxMenu?.classList.contains('open')) {
          ctxMenu.classList.remove('open');
          ctxMenu.setAttribute('aria-hidden', 'true');
          return;
        }
        if (HB.dom.modal.closeTop()) return;
        if (HB.toolbar?.isCustomizeOpen()) { HB.toolbar.closeCustomize(); return; }
        if (HB.sidebar.isToolOpen()) { HB.sidebar.closeTool(); return; }
        if (document.activeElement === byId('searchInput')) HB.grid.clearSearch();
      }
    },
    { keys: e => e.key === '/' && !hasOverlayOpen() && isBoardView(), preventDefault: true, run: () => byId('searchInput').focus() },
    { keys: e => e.key.toLowerCase() === 'n' && !hasOverlayOpen(), preventDefault: true, run: () => HB.shortcutModal.open() },
    {
      keys: e => e.key.toLowerCase() === 't' && !hasOverlayOpen(),
      preventDefault: true,
      run: () => {
        HB.store.setActiveTab('todos');
        setTimeout(() => byId('todoQuickInput')?.focus(), 0);
      }
    },
    {
      keys: e => /^[1-9]$/.test(e.key) && !hasOverlayOpen() && isBoardView(),
      run(e) {
        const card = $$('#gridContainer .card')[Number(e.key) - 1];
        if (card) card.click();
      }
    }
  ];

  function onKeydown(e) {
    const hasModifier = e.ctrlKey || e.metaKey || e.altKey; // never hijack browser shortcuts like Cmd+N
    const binding = BINDINGS.find(b => b.keys(e) && (b.allowWithModifier || !hasModifier) && (b.whileTyping || !isTyping()));
    if (!binding) return;
    if (binding.preventDefault) e.preventDefault();
    binding.run(e);
  }

  HB.app.register('hotkeys', () => document.addEventListener('keydown', onKeydown));
})();
