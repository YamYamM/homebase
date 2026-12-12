/*
 * alarms/controller.js — background alarm scheduler, missed-alarm recovery,
 * looping Web Audio chime, tab-title flash, and desktop notifications.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { clamp, toast, uid } = HB.dom;
  const M = HB.alarmsModel;
  const settings = () => HB.store.state.settings;

  const CHIME_INTERVAL_MS = 2800;
  const CHIME_MAX_MS = 20 * 1000;
  const TITLE_FLASH_MS = 1000;

  let unsubTick = null;
  let chimeTimer = null;
  let chimeSafetyTimer = null;
  let titleTimer = null;
  let baseTitle = '';
  let titleFlashOn = false;
  let ringingQueue = []; // [{ id, label, dueAt, triggeredAt }]

  function notifyDesktop(alarm) {
    if (!settings().alarmNotificationsEnabled) return;
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        const n = new Notification(`⏰ ${alarm.label}`, {
          body: M.formatSchedule(alarm),
          tag: `homebase-alarm-${alarm.id}`,
          requireInteraction: true
        });
        n.onclick = () => {
          try { window.focus(); } catch {}
          n.close();
        };
      }
    } catch {}
  }

  function playChimeOnce(forceTest = false) {
    const s = settings();
    const volume = Number.isFinite(Number(s.alarmVolume)) ? clamp(Number(s.alarmVolume), 0, 100) : 75;
    if ((s.alarmSoundEnabled === false && !forceTest) || volume <= 0) {
      if (forceTest && volume <= 0) toast('Alarm volume is set to 0%.');
      return;
    }
    const soundName = s.alarmSound || 'digital';
    HB.pomodoro?.sounds?.play(soundName, volume, 'digital');
  }

  function stopAlertEffects() {
    if (chimeTimer) { clearInterval(chimeTimer); chimeTimer = null; }
    if (chimeSafetyTimer) { clearTimeout(chimeSafetyTimer); chimeSafetyTimer = null; }
    if (titleTimer) { clearInterval(titleTimer); titleTimer = null; }
    if (baseTitle) {
      document.title = baseTitle;
      baseTitle = '';
    }
    titleFlashOn = false;
  }

  function startAlertEffects() {
    if (!baseTitle) baseTitle = document.title;
    if (!titleTimer) {
      titleTimer = setInterval(() => {
        if (!ringingQueue.length) { stopAlertEffects(); return; }
        titleFlashOn = !titleFlashOn;
        const current = ringingQueue[0];
        document.title = titleFlashOn ? `⏰ ${current.label}` : baseTitle;
      }, TITLE_FLASH_MS);
    }
    if (!chimeTimer && settings().alarmSoundEnabled !== false) {
      playChimeOnce();
      chimeTimer = setInterval(() => {
        if (!ringingQueue.length) { stopAlertEffects(); return; }
        playChimeOnce();
      }, CHIME_INTERVAL_MS);
      chimeSafetyTimer = setTimeout(() => {
        if (chimeTimer) { clearInterval(chimeTimer); chimeTimer = null; }
        chimeSafetyTimer = null;
      }, CHIME_MAX_MS);
    }
  }

  function emitRinging() {
    HB.events.emit('alarms:ringing', [...ringingQueue]);
  }

  function checkDueAlarms() {
    const now = Date.now();
    const graceMs = HB.constants.ALARM_GRACE_MS || 120000;
    const alarms = settings().alarms || [];
    if (!alarms.length) return;

    let mutated = false;
    const newlyRinging = [];
    const newlyMissed = [];

    HB.store.update(s => {
      s.settings.alarms.forEach(alarm => {
        if (!alarm.enabled) return;

        // Backfill missing nextTriggerAt for enabled recurring/cron alarms
        if (!alarm.snoozedUntil && !alarm.nextTriggerAt) {
          const computed = M.computeNextTrigger(alarm, now);
          if (computed) {
            alarm.nextTriggerAt = computed;
            mutated = true;
          } else {
            alarm.enabled = false;
            mutated = true;
          }
          return;
        }

        const dueAt = M.effectiveTriggerAt(alarm);
        if (!dueAt || dueAt > now) return;

        const lateness = now - dueAt;
        alarm.snoozedUntil = null;
        alarm.updatedAt = now;
        mutated = true;

        if (alarm.scheduleType === 'once') {
          alarm.enabled = false;
          alarm.nextTriggerAt = null;
        } else {
          const next = M.computeNextTrigger(alarm, now);
          alarm.nextTriggerAt = next;
          if (!next) alarm.enabled = false;
        }

        if (lateness <= graceMs) {
          alarm.lastTriggeredAt = now;
          alarm.missedAt = null;
          if (!ringingQueue.some(r => r.id === alarm.id)) {
            newlyRinging.push({
              id: alarm.id,
              label: alarm.label,
              dueAt,
              triggeredAt: now,
              scheduleText: M.formatSchedule(alarm, now)
            });
          }
          notifyDesktop(alarm);
        } else {
          alarm.missedAt = dueAt;
          newlyMissed.push(alarm);
        }
      });
    }, mutated ? ['alarms'] : []);

    if (newlyRinging.length) {
      ringingQueue.push(...newlyRinging);
      startAlertEffects();
      emitRinging();
    }

    if (newlyMissed.length) {
      const msg = newlyMissed.length === 1
        ? `Missed alarm: "${newlyMissed[0].label}"`
        : `${newlyMissed.length} missed alarms`;
      toast(msg, {
        label: 'View',
        onClick: () => HB.store.setActiveTab('alarms')
      });
    }
  }

  function create(fields) {
    const now = Date.now();
    HB.pomodoro?.sounds?.unlock();
    const draft = HB.store.normalizeAlarm({
      ...fields,
      id: uid('alm'),
      enabled: fields.enabled !== false,
      createdAt: now,
      updatedAt: now
    });
    if (draft.enabled) {
      draft.nextTriggerAt = M.computeNextTrigger(draft, now);
      if (!draft.nextTriggerAt) return null;
    }
    HB.store.update(s => {
      s.settings.alarms = [draft, ...s.settings.alarms];
    }, ['alarms']);
    return draft;
  }

  function createQuick(minutes, label = '') {
    const mins = Math.max(1, Math.min(1440, Math.round(Number(minutes) || 5)));
    const target = new Date(Date.now() + mins * 60000);
    const time = `${HB.date.pad2(target.getHours())}:${HB.date.pad2(target.getMinutes())}`;
    const date = HB.date.localDateKey(target);
    const cleanLabel = String(label || '').trim() || `${mins}m Reminder`;
    HB.pomodoro?.sounds?.unlock();
    const alarm = HB.store.normalizeAlarm({
      id: uid('alm'),
      label: cleanLabel,
      enabled: true,
      scheduleType: 'once',
      time,
      date,
      nextTriggerAt: target.getTime(),
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
    HB.store.update(s => {
      s.settings.alarms = [alarm, ...s.settings.alarms];
    }, ['alarms']);
    return alarm;
  }

  function update(id, patch) {
    const now = Date.now();
    let updated = null;
    HB.store.update(s => {
      const idx = s.settings.alarms.findIndex(a => a.id === id);
      if (idx === -1) return;
      const merged = HB.store.normalizeAlarm({
        ...s.settings.alarms[idx],
        ...patch,
        id,
        missedAt: null,
        snoozedUntil: null,
        updatedAt: now
      });
      merged.nextTriggerAt = merged.enabled ? M.computeNextTrigger(merged, now) : null;
      if (merged.enabled && !merged.nextTriggerAt) merged.enabled = false;
      s.settings.alarms[idx] = merged;
      updated = merged;
    }, ['alarms']);
    return updated;
  }

  function toggle(id, enabled) {
    const now = Date.now();
    HB.pomodoro?.sounds?.unlock();
    HB.store.update(s => {
      const alarm = s.settings.alarms.find(a => a.id === id);
      if (!alarm) return;
      const nextEnabled = typeof enabled === 'boolean' ? enabled : !alarm.enabled;
      alarm.enabled = nextEnabled;
      alarm.snoozedUntil = null;
      alarm.missedAt = null;
      alarm.updatedAt = now;
      if (nextEnabled) {
        // Clear stale past date for one-time alarms when re-enabling
        if (alarm.scheduleType === 'once' && alarm.date) {
          const check = M.computeNextTrigger(alarm, now);
          if (!check) alarm.date = '';
        }
        alarm.nextTriggerAt = M.computeNextTrigger(alarm, now);
        if (!alarm.nextTriggerAt) alarm.enabled = false;
      } else {
        alarm.nextTriggerAt = null;
      }
    }, ['alarms']);
  }

  function remove(id) {
    const snapshot = (settings().alarms || []).find(a => a.id === id);
    if (!snapshot) return null;
    ringingQueue = ringingQueue.filter(r => r.id !== id);
    if (!ringingQueue.length) stopAlertEffects();
    HB.store.update(s => {
      s.settings.alarms = s.settings.alarms.filter(a => a.id !== id);
    }, ['alarms']);
    emitRinging();
    return snapshot;
  }

  function restore(alarm) {
    if (!alarm) return;
    const now = Date.now();
    const restored = HB.store.normalizeAlarm(alarm);
    if (restored.enabled && !M.effectiveTriggerAt(restored)) {
      restored.nextTriggerAt = M.computeNextTrigger(restored, now);
    }
    HB.store.update(s => {
      if (s.settings.alarms.some(a => a.id === restored.id)) return;
      s.settings.alarms = [restored, ...s.settings.alarms];
    }, ['alarms']);
  }

  function clearRinging(id) {
    ringingQueue = ringingQueue.filter(r => r.id !== id);
    if (!ringingQueue.length) stopAlertEffects();
    emitRinging();
  }

  function dismiss(id) {
    clearRinging(id);
    const target = (settings().alarms || []).find(a => a.id === id);
    if (target && target.scheduleType === 'once') {
      HB.store.update(s => {
        s.settings.alarms = s.settings.alarms.filter(a => a.id !== id);
      }, ['alarms']);
    }
  }

  function dismissAll() {
    const dismissedIds = new Set(ringingQueue.map(r => r.id));
    ringingQueue = [];
    stopAlertEffects();
    if (dismissedIds.size) {
      const hasOneTime = (settings().alarms || []).some(a => dismissedIds.has(a.id) && a.scheduleType === 'once');
      if (hasOneTime) {
        HB.store.update(s => {
          s.settings.alarms = s.settings.alarms.filter(a => !(dismissedIds.has(a.id) && a.scheduleType === 'once'));
        }, ['alarms']);
      }
    }
    emitRinging();
  }

  function snooze(id, minutes = 5) {
    const mins = Math.max(1, Math.min(120, Math.round(Number(minutes) || 5)));
    const until = Date.now() + mins * 60000;
    HB.pomodoro?.sounds?.unlock();
    HB.store.update(s => {
      const alarm = s.settings.alarms.find(a => a.id === id);
      if (!alarm) return;
      alarm.enabled = true;
      alarm.snoozedUntil = until;
      alarm.missedAt = null;
      alarm.updatedAt = Date.now();
    }, ['alarms']);
    clearRinging(id);
    toast(`Snoozed for ${mins}m`);
  }

  function clearMissed(id) {
    HB.store.update(s => {
      const alarm = s.settings.alarms.find(a => a.id === id);
      if (!alarm) return;
      if (alarm.scheduleType === 'once') {
        s.settings.alarms = s.settings.alarms.filter(a => a.id !== id);
      } else {
        alarm.missedAt = null;
      }
    }, ['alarms']);
  }

  function clearAllMissed() {
    HB.store.update(s => {
      s.settings.alarms = s.settings.alarms.filter(a => !(a.missedAt && a.scheduleType === 'once'));
      s.settings.alarms.forEach(a => { a.missedAt = null; });
    }, ['alarms']);
  }

  function getNextAlarm(nowMs = Date.now()) {
    let best = null;
    let bestTs = Infinity;
    (settings().alarms || []).forEach(alarm => {
      const ts = M.effectiveTriggerAt(alarm);
      if (ts && ts > nowMs && ts < bestTs) {
        bestTs = ts;
        best = alarm;
      }
    });
    return best ? { alarm: best, triggerAt: bestTs } : null;
  }

  function getRinging() {
    return [...ringingQueue];
  }

  function updateSettings(patch) {
    HB.store.update(s => {
      if ('alarmSoundEnabled' in patch) s.settings.alarmSoundEnabled = !!patch.alarmSoundEnabled;
      if ('alarmSound' in patch) s.settings.alarmSound = String(patch.alarmSound || 'digital');
      if ('alarmVolume' in patch) s.settings.alarmVolume = clamp(Math.round(Number(patch.alarmVolume) || 0), 0, 100);
      if ('alarmNotificationsEnabled' in patch) s.settings.alarmNotificationsEnabled = !!patch.alarmNotificationsEnabled;
    }, ['alarms']);
  }

  async function requestNotificationPermission() {
    if (!('Notification' in window)) {
      toast('Desktop notifications are not supported in this browser.');
      return 'unsupported';
    }
    if (Notification.permission === 'granted') {
      updateSettings({ alarmNotificationsEnabled: true });
      return 'granted';
    }
    if (Notification.permission === 'denied') {
      updateSettings({ alarmNotificationsEnabled: false });
      toast('Notifications are blocked in browser site settings.');
      return 'denied';
    }
    try {
      const perm = await Notification.requestPermission();
      updateSettings({ alarmNotificationsEnabled: perm === 'granted' });
      if (perm !== 'granted') toast('Desktop notification permission was not granted.');
      return perm;
    } catch {
      return 'denied';
    }
  }

  function init() {
    checkDueAlarms();
    if (unsubTick) unsubTick();
    unsubTick = HB.worker
      ? HB.worker.onTick(checkDueAlarms)
      : (() => { const id = setInterval(checkDueAlarms, 1000); return () => clearInterval(id); })();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) checkDueAlarms();
    });
    window.addEventListener('focus', checkDueAlarms);
  }

  HB.alarms = {
    create,
    createQuick,
    update,
    toggle,
    remove,
    restore,
    dismiss,
    dismissAll,
    snooze,
    clearMissed,
    clearAllMissed,
    getNextAlarm,
    getRinging,
    updateSettings,
    testSound: () => playChimeOnce(true),
    requestNotificationPermission,
    checkDueAlarms
  };

  HB.app.register('alarms', init);
})();
