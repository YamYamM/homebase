/*
 * widgets/alarms.js — Upcoming Alarms & Offline World Clocks widget.
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, clear } = HB.dom;

  const DEFAULT_ZONES = [
    { label: 'UTC', tz: 'UTC' },
    { label: 'London', tz: 'Europe/London' },
    { label: 'New York', tz: 'America/New_York' },
    { label: 'Tokyo', tz: 'Asia/Tokyo' }
  ];

  const ZONE_CATALOG = [
    { label: 'UTC', tz: 'UTC' },
    { label: 'New York', tz: 'America/New_York' },
    { label: 'Los Angeles', tz: 'America/Los_Angeles' },
    { label: 'London', tz: 'Europe/London' },
    { label: 'Berlin', tz: 'Europe/Berlin' },
    { label: 'Istanbul', tz: 'Europe/Istanbul' },
    { label: 'Dubai', tz: 'Asia/Dubai' },
    { label: 'Tokyo', tz: 'Asia/Tokyo' },
    { label: 'Sydney', tz: 'Australia/Sydney' }
  ];

  function formatZoneTime(tz, now) {
    try {
      return new Intl.DateTimeFormat(undefined, {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).format(now);
    } catch {
      return '--:--';
    }
  }

  function formatRelative(ts, now) {
    const diffMin = Math.max(0, Math.round((ts - now) / 60000));
    if (diffMin < 60) return `in ${diffMin}m`;
    const hrs = Math.floor(diffMin / 60);
    const mins = diffMin % 60;
    if (hrs < 24) return mins ? `in ${hrs}h ${mins}m` : `in ${hrs}h`;
    const days = Math.floor(hrs / 24);
    return `in ${days}d`;
  }

  HB.widgets.register({
    type: 'alarms',
    title: 'Alarms & World Clocks',
    description: 'Upcoming alarms paired with offline world clock timezones.',
    icon: 'tab-alarms',
    allowMultiple: true,
    defaultSize: { w: 4, h: 2 },
    minSize: { w: 3, h: 2 },
    maxSize: { w: 6, h: 4 },
    presets: [
      { label: '3×2', w: 3, h: 2 },
      { label: '4×2', w: 4, h: 2 },
      { label: '6×3', w: 6, h: 3 }
    ],

    getHeader() {
      const enabled = (HB.store.state.settings.alarms || []).filter(a => a.enabled).length;
      return {
        title: 'Alarms & Clocks',
        meta: enabled ? `(${enabled})` : '',
        headerAction: {
          label: 'Manage',
          title: 'Open Alarms tab',
          onClick: () => HB.store.setActiveTab('alarms')
        }
      };
    },

    render(bodyEl, widget) {
      clear(bodyEl);
      const clocksRow = h('div', { class: 'widget-clocks-row' });
      const alarmsList = h('div', { class: 'widget-alarms-list' });
      bodyEl.append(clocksRow, alarmsList);

      const zones = Array.isArray(widget.config?.zones) && widget.config.zones.length
        ? widget.config.zones
        : DEFAULT_ZONES;

      function renderClocks() {
        clear(clocksRow);
        const now = new Date();
        zones.forEach(z => {
          clocksRow.appendChild(
            h('div', { class: 'widget-clock-chip' },
              h('span', { class: 'widget-clock-label', text: z.label }),
              h('span', { class: 'widget-clock-val', text: formatZoneTime(z.tz, now) })
            )
          );
        });
      }

      function renderAlarms() {
        clear(alarmsList);
        const now = Date.now();
        const M = HB.alarmsModel;
        const all = (HB.store.state.settings.alarms || [])
          .filter(a => a.enabled)
          .map(a => ({ alarm: a, due: M?.effectiveTriggerAt ? M.effectiveTriggerAt(a) : a.nextTriggerAt }))
          .filter(x => x.due && x.due >= now - 60000)
          .sort((a, b) => a.due - b.due);

        if (!all.length) {
          alarmsList.appendChild(h('div', { class: 'widget-empty-compact', text: 'No upcoming alarms.' }));
          return;
        }

        all.slice(0, 4).forEach(({ alarm, due }) => {
          alarmsList.appendChild(
            h('div', { class: 'widget-alarm-row' },
              h('span', { class: 'widget-alarm-label', text: alarm.label || 'Alarm' }),
              h('span', { class: 'widget-alarm-when', text: formatRelative(due, now) }),
              h('button', {
                type: 'button',
                class: 'icon-btn',
                title: 'Disable alarm',
                text: '✕',
                onclick: () => HB.alarms?.toggle?.(alarm.id)
              })
            )
          );
        });
      }

      renderClocks();
      renderAlarms();

      const unsubAlarms = HB.store.on('alarms', renderAlarms);
      const timerId = setInterval(() => {
        renderClocks();
        renderAlarms();
      }, 15000);

      return () => {
        clearInterval(timerId);
        if (unsubAlarms) unsubAlarms();
      };
    },

    renderConfig(container, widget, onSave) {
      const currentTzs = new Set((widget.config?.zones || DEFAULT_ZONES).map(z => z.tz));
      const checks = [];
      const list = h('div', { class: 'widget-zone-picker' });
      ZONE_CATALOG.forEach(item => {
        const input = h('input', { type: 'checkbox', checked: currentTzs.has(item.tz) });
        checks.push({ item, input });
        list.appendChild(
          h('label', { class: 'customize-check' },
            input,
            h('span', { text: `${item.label} (${item.tz})` })
          )
        );
      });
      container.appendChild(
        h('div', { class: 'form-group' },
          h('label', { text: 'World Clock Cities' }),
          list
        )
      );
      return () => {
        const selected = checks.filter(c => c.input.checked).map(c => c.item);
        onSave({ zones: selected.length ? selected : DEFAULT_ZONES });
      };
    }
  });
})();
