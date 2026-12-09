/*
 * alarms/overlay.js — header next-alarm pill and persistent ringing modal
 * bound to HB.alarms and HB.events('alarms:ringing').
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, byId, clear, modal } = HB.dom;
  const M = HB.alarmsModel;

  function renderPill() {
    const pill = byId('clockAlarmPill');
    if (!pill || !HB.alarms) return;

    const ringing = HB.alarms.getRinging();
    if (ringing.length) {
      pill.hidden = false;
      pill.className = 'clock-alarm-pill is-ringing';
      pill.textContent = `⏰ Ringing: ${ringing[0].label}`;
      pill.title = 'Click to open ringing alarm';
      pill.onclick = () => modal.open('alarmRingingModal');
      return;
    }

    const next = HB.alarms.getNextAlarm();
    if (next) {
      const { alarm, triggerAt } = next;
      const now = Date.now();
      pill.hidden = false;
      pill.className = 'clock-alarm-pill';
      pill.textContent = `⏰ ${M.formatTime(triggerAt)} · ${alarm.label} (${M.formatCountdown(triggerAt, now)})`;
      pill.title = `${M.formatSchedule(alarm, now)} — click to manage alarms`;
      pill.onclick = () => HB.store.setActiveTab('alarms');
      return;
    }

    const missedCount = (HB.store.state.settings.alarms || []).filter(a => Number.isFinite(a.missedAt) && a.missedAt > 0).length;
    if (missedCount > 0) {
      pill.hidden = false;
      pill.className = 'clock-alarm-pill is-missed';
      pill.textContent = `⚠ ${missedCount} missed ${missedCount === 1 ? 'alarm' : 'alarms'}`;
      pill.title = 'Click to view missed alarms';
      pill.onclick = () => HB.store.setActiveTab('alarms');
      return;
    }

    pill.hidden = true;
    pill.className = 'clock-alarm-pill';
    pill.textContent = '';
    pill.title = '';
    pill.onclick = null;
  }

  function renderRingingModal(queue) {
    const list = queue || (HB.alarms ? HB.alarms.getRinging() : []);
    const backdrop = byId('alarmRingingModal');
    if (!backdrop) return;

    if (!list.length) {
      if (backdrop.classList.contains('open')) modal.close('alarmRingingModal');
      return;
    }

    const titleEl = byId('alarmRingingTitle');
    const body = byId('alarmRingingBody');
    const actions = byId('alarmRingingActions');
    if (!body || !actions) return;

    clear(body);
    clear(actions);

    const primary = list[0];
    if (titleEl) titleEl.textContent = primary.label || 'Alarm';
    body.append(
      h('div', { class: 'alarm-ringing-badge', text: '⏰' }),
      h('div', { class: 'alarm-ringing-label', text: primary.label }),
      h('div', { class: 'alarm-ringing-time', text: `${M.formatTime(primary.dueAt)} · ${primary.scheduleText || 'Alarm'}` })
    );

    if (list.length > 1) {
      body.appendChild(h('div', { class: 'alarm-ringing-extra', text: `+ ${list.length - 1} more ${list.length - 1 === 1 ? 'alarm' : 'alarms'} ringing` }));
    }

    actions.append(
      h('div', { class: 'alarm-snooze-group' },
        [5, 10, 15].map(mins => h('button', {
          type: 'button',
          class: 'btn btn-sm',
          text: `Snooze ${mins}m`,
          onclick: () => HB.alarms.snooze(primary.id, mins)
        }))
      ),
      h('div', { class: 'alarm-dismiss-group' },
        list.length > 1 && h('button', {
          type: 'button',
          class: 'btn',
          text: 'Dismiss All',
          onclick: () => HB.alarms.dismissAll()
        }),
        h('button', {
          type: 'button',
          class: 'btn btn-primary',
          text: 'Dismiss',
          onclick: () => HB.alarms.dismiss(primary.id)
        })
      )
    );

    if (!backdrop.classList.contains('open')) {
      modal.open('alarmRingingModal');
    }
  }

  function init() {
    renderPill();
    renderRingingModal();

    HB.store.on('alarms', renderPill);
    HB.events.on('alarms:ringing', queue => {
      renderPill();
      renderRingingModal(queue);
    });

    setInterval(renderPill, 15000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) renderPill();
    });
  }

  HB.app.register('alarmsOverlay', init);
})();
