/* search.js — board search input and web-search bang launcher. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { byId } = HB.dom;
  const state = () => HB.store.state;

  function parseBang(raw) {
    const match = String(raw || '').match(/^([a-z]+)\s+(.+)$/i);
    if (!match) return null;
    const bang = HB.constants.SEARCH_BANGS?.[match[1].toLowerCase()];
    return bang ? { ...bang, query: match[2].trim() } : null;
  }

  function launchWebSearch(raw) {
    const bang = parseBang(raw);
    const url = bang ? bang.url + encodeURIComponent(bang.query) : HB.constants.SEARCH_BANGS.ddg.url + encodeURIComponent(raw);
    window.open(url, state().settings.openNewTab ? '_blank' : '_self', 'noopener,noreferrer');
  }

  function getQuery() {
    const input = byId('searchInput');
    return input ? input.value.trim() : '';
  }

  function syncUi() {
    const input = byId('searchInput');
    if (!input) return;
    const clearBtn = byId('btnClearSearch');
    const kbd = byId('searchKbd');
    const raw = input.value;
    const hasText = raw.length > 0;
    if (clearBtn) clearBtn.hidden = !hasText;
    if (kbd) {
      const bang = parseBang(raw.trim());
      if (bang) kbd.textContent = `↵ ${bang.name}`;
      else kbd.textContent = document.activeElement === input ? (hasText ? '↵' : 'Esc') : '/';
    }
  }

  function clear({ blur = true } = {}) {
    const input = byId('searchInput');
    if (!input) return;
    input.value = '';
    if (blur) input.blur();
    syncUi();
    HB.events.emit('search:changed');
  }

  function init() {
    const searchInput = byId('searchInput');
    if (!searchInput) return;
    searchInput.addEventListener('input', () => { syncUi(); HB.events.emit('search:changed'); });
    searchInput.addEventListener('focus', syncUi);
    searchInput.addEventListener('blur', syncUi);
    searchInput.addEventListener('keydown', e => {
      if (e.key === 'Enter' && searchInput.value.trim()) {
        e.preventDefault();
        const raw = searchInput.value.trim();
        if (parseBang(raw) || e.shiftKey) return launchWebSearch(raw);
        const firstCard = byId('gridContainer')?.querySelector('.card');
        if (firstCard) firstCard.click();
        else launchWebSearch(raw);
      }
    });
    byId('btnClearSearch')?.addEventListener('click', () => {
      clear({ blur: false });
      searchInput.focus();
    });
    syncUi();
  }

  HB.search = { getQuery, clear, syncUi, launchWebSearch, parseBang };
  HB.app.register('search', init);
})();
