/* toolbar.js — header buttons, appearance preferences, customize popover, and bulk shortcut actions. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { byId, h, clamp, toast } = HB.dom;
  const state = () => HB.store.state;

  /* ---- Appearance: reflect saved preferences into the page and the controls ---- */
  function applyAppearance() {
    const { theme, density, cardStyle, groupByCategory, openNewTab } = state().settings;
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-density', density);
    document.documentElement.setAttribute('data-card-style', cardStyle);
    HB.storage.saveAppearanceCache({ theme, density, cardStyle });

    const selTheme = byId('selTheme');
    const selDensity = byId('selDensity');
    const selCardStyle = byId('selCardStyle');
    const btnGroup = byId('btnToggleGroup');
    const btnTarget = byId('btnToggleTarget');
    if (selTheme) selTheme.value = theme;
    if (selDensity) selDensity.value = density;
    if (selCardStyle) selCardStyle.value = cardStyle;
    if (btnGroup) {
      btnGroup.setAttribute('aria-pressed', String(!!groupByCategory));
      btnGroup.title = groupByCategory ? 'Grouped by category (click to flatten)' : 'Group shortcuts by category';
    }
    if (btnTarget) {
      btnTarget.setAttribute('aria-pressed', String(!!openNewTab));
      btnTarget.title = openNewTab ? 'Opening links in a new tab (click for same tab)' : 'Opening links in the same tab (click for new tab)';
    }
  }

  function bindSelect(id, key) {
    const el = byId(id);
    if (el) el.onchange = e => HB.store.update(s => { s.settings[key] = e.target.value; }, ['appearance']);
  }

  function togglePref(key) {
    HB.store.update(s => { s.settings[key] = !s.settings[key]; }, ['prefs']);
  }

  const toggleGroup = () => {
    if (HB.boardCanvas?.setGroupMode) {
      HB.boardCanvas.setGroupMode(!state().settings.groupByCategory);
    } else {
      togglePref('groupByCategory');
    }
  };
  const toggleTarget = () => togglePref('openNewTab');

  /* ---- Customize popover ---- */
  function positionCustomizePopover() {
    const popover = byId('customizePopover');
    const btn = byId('btnCustomize');
    if (!popover || !btn || !popover.classList.contains('open')) return;
    const btnRect = btn.getBoundingClientRect();
    const popRect = popover.getBoundingClientRect();
    const left = Math.max(12, Math.min(btnRect.right - popRect.width, window.innerWidth - popRect.width - 12));
    const top = Math.max(12, Math.min(btnRect.bottom + 8, window.innerHeight - popRect.height - 12));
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
    else if (document.activeElement === btn) btn.blur();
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
    HB.boardCanvas?.prepareFlip?.();
    HB.store.update(s => {
      s.shortcuts.forEach(sc => { delete sc.position; delete sc.slot; });
      s.shortcuts.sort((a, b) => a.title.localeCompare(b.title));
      HB.widgets?.ensureStickySlots?.(s);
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

  function syncAlarmSettings() {
    const s = state().settings;
    const chkSound = byId('chkAlarmSound');
    const selSound = byId('selAlarmSound');
    const rngVol = byId('rngAlarmVolume');
    const outVol = byId('outAlarmVolume');
    const chkNotif = byId('chkAlarmNotif');
    const lblNotif = byId('lblAlarmNotif');

    const soundEnabled = s.alarmSoundEnabled !== false;
    const vol = Number.isFinite(Number(s.alarmVolume)) ? clamp(Number(s.alarmVolume), 0, 100) : 75;
    const notifPerm = ('Notification' in window) ? Notification.permission : 'unsupported';
    const notifStatus = notifPerm === 'denied'
      ? 'Blocked in browser'
      : notifPerm === 'unsupported'
        ? 'Not supported'
        : (s.alarmNotificationsEnabled ? 'Enabled' : 'Off');

    if (chkSound) chkSound.checked = soundEnabled;
    if (selSound) {
      selSound.value = s.alarmSound || 'digital';
      selSound.disabled = !soundEnabled;
    }
    if (rngVol) {
      rngVol.value = String(vol);
      rngVol.disabled = !soundEnabled;
    }
    if (outVol) outVol.textContent = `${vol}%`;
    if (chkNotif) {
      chkNotif.checked = !!s.alarmNotificationsEnabled && notifPerm === 'granted';
      chkNotif.disabled = notifPerm === 'unsupported';
    }
    if (lblNotif) lblNotif.textContent = `Desktop notifications (${notifStatus})`;
  }

  function bindAlarmSettings() {
    const chkSound = byId('chkAlarmSound');
    const selSound = byId('selAlarmSound');
    const btnTest = byId('btnTestAlarmSound');
    const rngVol = byId('rngAlarmVolume');
    const outVol = byId('outAlarmVolume');
    const chkNotif = byId('chkAlarmNotif');

    if (selSound && HB.constants?.ALARM_SOUNDS) {
      selSound.replaceChildren(...HB.constants.ALARM_SOUNDS.map(opt => h('option', { value: opt.value, text: opt.label })));
    }
    if (chkSound) chkSound.onchange = e => HB.alarms?.updateSettings({ alarmSoundEnabled: e.target.checked });
    if (selSound) selSound.onchange = e => HB.alarms?.updateSettings({ alarmSound: e.target.value });
    if (btnTest) btnTest.onclick = () => HB.alarms?.testSound();
    if (rngVol) {
      rngVol.oninput = e => { if (outVol) outVol.textContent = `${e.target.value}%`; };
      rngVol.onchange = e => HB.alarms?.updateSettings({ alarmVolume: Number(e.target.value) });
    }
    if (chkNotif) {
      chkNotif.onchange = e => {
        if (e.target.checked) HB.alarms?.requestNotificationPermission();
        else HB.alarms?.updateSettings({ alarmNotificationsEnabled: false });
      };
    }

    syncAlarmSettings();
    HB.store.on('alarms', syncAlarmSettings);
    HB.events.on('store:replaced', syncAlarmSettings);
  }

  function init() {
    const btnAdd = byId('btnAddShortcut');
    const btnAddWidget = byId('btnAddWidget');
    const btnAutoPack = byId('btnAutoPack');
    const btnApplyAll = byId('btnApplyAppearanceAll');
    const btnReset = byId('btnResetLayout');
    const btnRefresh = byId('btnRefreshIcons');
    const btnCmd = byId('btnCommandPalette');
    const btnCustomize = byId('btnCustomize');
    const btnGroup = byId('btnToggleGroup');
    const btnTarget = byId('btnToggleTarget');

    if (btnAdd) btnAdd.onclick = () => HB.shortcutModal.open();
    if (btnAddWidget) btnAddWidget.onclick = () => HB.widgetPicker?.open();
    if (btnAutoPack) btnAutoPack.onclick = () => HB.boardCanvas?.autoPack?.();
    if (btnApplyAll) {
      btnApplyAll.onclick = () => {
        HB.store.applyAppearanceToAllBoards();
        toast('Applied appearance to all boards');
      };
    }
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
      if (isCustomizeOpen() && !e.target.closest('#customizeWrap, #customizePopover')) closeCustomize();
    });
    window.addEventListener('resize', positionCustomizePopover);

    bindSelect('selTheme', 'theme');
    bindSelect('selDensity', 'density');
    bindSelect('selCardStyle', 'cardStyle');
    bindAlarmSettings();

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
