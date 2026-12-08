/* toolbar.js — header buttons, appearance preferences, customize popover, and bulk shortcut actions. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { byId, toast } = HB.dom;
  const state = () => HB.store.state;

  /* ---- Appearance: reflect saved preferences into the page and the controls ---- */
  function applyAppearance() {
    const { theme, pattern, density, groupByCategory, openNewTab } = state().settings;
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-density', density);
    document.body.setAttribute('data-pattern', pattern);

    const selTheme = byId('selTheme');
    const selPattern = byId('selPattern');
    const selDensity = byId('selDensity');
    const btnGroup = byId('btnToggleGroup');
    const btnTarget = byId('btnToggleTarget');
    if (selTheme) selTheme.value = theme;
    if (selPattern) selPattern.value = pattern;
    if (selDensity) selDensity.value = density;
    if (btnGroup) btnGroup.textContent = `Group: ${groupByCategory ? 'On' : 'Off'}`;
    if (btnTarget) btnTarget.textContent = `Open: ${openNewTab ? 'New Tab' : 'Same Tab'}`;
  }

  function bindSelect(id, key) {
    const el = byId(id);
    if (el) el.onchange = e => HB.store.update(s => { s.settings[key] = e.target.value; }, ['appearance']);
  }

  function togglePref(key) {
    HB.store.update(s => { s.settings[key] = !s.settings[key]; }, ['prefs']);
  }

  const toggleGroup = () => togglePref('groupByCategory');
  const toggleTarget = () => togglePref('openNewTab');

  /* ---- Customize popover ---- */
  function positionCustomizePopover() {
    const popover = byId('customizePopover');
    const btn = byId('btnCustomize');
    if (!popover || !btn || !popover.classList.contains('open')) return;
    const rect = btn.getBoundingClientRect();
    const popRect = popover.getBoundingClientRect();
    const isCollapsed = byId('appShell')?.classList.contains('sidebar-collapsed');
    const left = isCollapsed
      ? Math.min(rect.right + 10, window.innerWidth - popRect.width - 12)
      : Math.max(12, Math.min(rect.left, window.innerWidth - popRect.width - 12));
    const top = Math.max(12, rect.top - popRect.height - 8);
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  }

  function setCustomizeOpen(open) {
    const popover = byId('customizePopover');
    const btn = byId('btnCustomize');
    if (!popover || !btn) return;
    popover.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
    if (open) positionCustomizePopover();
  }

  const isCustomizeOpen = () => !!byId('customizePopover')?.classList.contains('open');
  const closeCustomize = () => setCustomizeOpen(false);

  /* ---- Actions ---- */
  async function resetLayout() {
    closeCustomize();
    if (!state().shortcuts.length) return toast('No shortcuts to sort');
    const ok = await HB.dom.dialog({
      title: 'Reset Layout',
      message: 'Sort all shortcuts alphabetically (A–Z)? Custom grid positions will be cleared.',
      buttons: [
        { label: 'Cancel', value: false },
        { label: 'Sort A–Z', value: true, className: 'btn-primary' }
      ]
    });
    if (!ok) return;
    HB.store.update(s => {
      s.shortcuts.forEach(sc => { delete sc.position; delete sc.slot; });
      s.shortcuts.sort((a, b) => a.title.localeCompare(b.title));
    }, ['shortcuts']);
    toast('Shortcuts sorted A–Z');
  }

  async function refreshIcons() {
    closeCustomize();
    const profileId = state().settings.activeProfileId;
    const targets = state().shortcuts
      .filter(sc => !sc.iconData && !sc.emoji)
      .map(sc => ({ id: sc.id, url: sc.url }));
    if (!targets.length) return toast('All eligible shortcuts already have cached icons');
    toast(`Fetching icons for ${targets.length} shortcut(s)...`);

    const fetched = new Map();
    for (const item of targets) {
      const dataUrl = await HB.icons.fetchFavicon(item.url, true);
      if (dataUrl) {
        fetched.set(item.id, dataUrl);
        await HB.store.saveIcon(item.id, dataUrl);
      }
    }

    if (fetched.size) {
      HB.store.update(s => {
        const list = s.settings.activeProfileId === profileId
          ? s.shortcuts
          : (s.profiles.find(p => p.id === profileId)?.shortcuts || []);
        list.forEach(sc => {
          if (fetched.has(sc.id)) sc.iconData = fetched.get(sc.id);
        });
      }, ['shortcuts']);
    }
    toast(`Cached ${fetched.size} new website icon(s)`);
  }

  function init() {
    const btnAdd = byId('btnAddShortcut');
    const btnReset = byId('btnResetLayout');
    const btnRefresh = byId('btnRefreshIcons');
    const btnCmd = byId('btnCommandPalette');
    const btnCustomize = byId('btnCustomize');
    const btnGroup = byId('btnToggleGroup');
    const btnTarget = byId('btnToggleTarget');

    if (btnAdd) btnAdd.onclick = () => HB.shortcutModal.open();
    if (btnReset) btnReset.onclick = resetLayout;
    if (btnRefresh) btnRefresh.onclick = refreshIcons;
    if (btnCmd) btnCmd.onclick = () => HB.commandPalette?.open();
    if (btnGroup) btnGroup.onclick = toggleGroup;
    if (btnTarget) btnTarget.onclick = toggleTarget;
    if (btnCustomize) {
      btnCustomize.onclick = e => {
        e.stopPropagation();
        setCustomizeOpen(!isCustomizeOpen());
      };
    }

    document.addEventListener('click', e => {
      if (isCustomizeOpen() && !e.target.closest('#customizeWrap')) closeCustomize();
    });
    window.addEventListener('resize', positionCustomizePopover);

    bindSelect('selTheme', 'theme');
    bindSelect('selPattern', 'pattern');
    bindSelect('selDensity', 'density');

    applyAppearance(); // before icons load, so there is no theme flash
    ['appearance', 'prefs'].forEach(topic => HB.store.on(topic, applyAppearance));
  }

  HB.toolbar = {
    closeCustomize,
    isCustomizeOpen,
    toggleGroup,
    toggleTarget,
    refreshIcons,
    openBoardManager: () => HB.boards?.openManager()
  };
  HB.app.register('toolbar', init);
})();
