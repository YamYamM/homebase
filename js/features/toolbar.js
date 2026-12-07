/* toolbar.js — header buttons and appearance (theme, pattern, density) preferences. */
(function () {
  const HB = window.HB;
  const { byId, toast } = HB.dom;
  const state = () => HB.store.state;

  /* ---- Appearance: reflect saved preferences into the page and the controls ---- */
  function applyAppearance() {
    const { theme, pattern, density, groupByCategory, openNewTab } = state().settings;
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-density', density);
    document.body.setAttribute('data-pattern', pattern);

    byId('selTheme').value = theme;
    byId('selPattern').value = pattern;
    byId('selDensity').value = density;
    byId('btnToggleGroup').textContent = `Group: ${groupByCategory ? 'On' : 'Off'}`;
    byId('btnToggleTarget').textContent = `Open: ${openNewTab ? 'New Tab' : 'Same Tab'}`;
  }

  function bindSelect(id, key) {
    byId(id).onchange = e => HB.store.update(s => { s.settings[key] = e.target.value; }, ['appearance']);
  }

  function bindToggle(id, key) {
    byId(id).onclick = () => HB.store.update(s => { s.settings[key] = !s.settings[key]; }, ['prefs']);
  }

  /* ---- Customize popover ---- */
  function setCustomizeOpen(open) {
    const popover = byId('customizePopover');
    const btn = byId('btnCustomize');
    if (!popover || !btn) return;
    popover.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
  }

  const isCustomizeOpen = () => byId('customizePopover')?.classList.contains('open');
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
    const targets = state().shortcuts.filter(sc => !sc.iconData && !sc.emoji);
    if (!targets.length) return toast('All eligible shortcuts already have cached icons');
    toast(`Fetching icons for ${targets.length} shortcut(s)...`);
    let updated = 0;
    for (const sc of targets) {
      const dataUrl = await HB.icons.fetchFavicon(sc.url, true);
      if (dataUrl) { sc.iconData = dataUrl; updated++; }
    }
    HB.store.update(() => {}, ['shortcuts']);
    toast(`Cached ${updated} new website icon(s)`);
  }

  function renderProfiles() {
    const sel = byId('selProfile');
    if (!sel) return;
    const { profiles = [], settings } = state();
    HB.dom.clear(sel);
    profiles.forEach(p => sel.appendChild(HB.dom.h('option', { value: p.id, text: p.name })));
    sel.value = settings.activeProfileId || (profiles[0] && profiles[0].id) || '';
  }

  async function createProfile() {
    closeCustomize();
    const name = await HB.dom.dialog({
      title: 'New Board',
      message: 'Enter a name for the new shortcut board (e.g. Work, Homelab):',
      input: { placeholder: 'Work' },
      buttons: [
        { label: 'Cancel', value: false },
        { label: 'Create Board', value: true, className: 'btn-primary' }
      ]
    });
    if (!name) return;
    const id = HB.store.addProfile(name);
    HB.store.switchProfile(id);
    toast(`Switched to "${name}"`);
  }

  async function deleteProfile() {
    closeCustomize();
    const { profiles = [], settings } = state();
    if (profiles.length <= 1) return toast('At least one board is required');
    const current = profiles.find(p => p.id === settings.activeProfileId);
    const ok = await HB.dom.dialog({
      title: `Delete "${current?.name || 'Board'}"?`,
      message: 'This will permanently delete this board and its shortcuts.',
      buttons: [
        { label: 'Cancel', value: false },
        { label: 'Delete Board', value: true, className: 'btn-danger' }
      ]
    });
    if (!ok) return;
    HB.store.deleteProfile(current.id);
    toast('Board deleted');
  }

  function init() {
    byId('btnAddShortcut').onclick = () => HB.shortcutModal.open();
    byId('btnResetLayout').onclick = resetLayout;
    byId('btnRefreshIcons').onclick = refreshIcons;
    byId('btnNewProfile').onclick = createProfile;
    byId('btnDeleteProfile').onclick = deleteProfile;
    byId('selProfile').onchange = e => HB.store.switchProfile(e.target.value);
    byId('btnCommandPalette').onclick = () => HB.commandPalette?.open();
    byId('btnCustomize').onclick = e => {
      e.stopPropagation();
      setCustomizeOpen(!isCustomizeOpen());
    };
    document.addEventListener('click', e => {
      if (isCustomizeOpen() && !e.target.closest('#customizeWrap')) closeCustomize();
    });

    bindToggle('btnToggleGroup', 'groupByCategory');
    bindToggle('btnToggleTarget', 'openNewTab');
    bindSelect('selTheme', 'theme');
    bindSelect('selPattern', 'pattern');
    bindSelect('selDensity', 'density');

    applyAppearance(); // before icons load, so there is no theme flash
    renderProfiles();
    ['appearance', 'prefs'].forEach(topic => HB.store.on(topic, applyAppearance));
    HB.store.on('profiles', renderProfiles);
  }

  HB.toolbar = { closeCustomize, isCustomizeOpen };
  HB.app.register('toolbar', init);
})();
