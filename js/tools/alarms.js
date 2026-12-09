/* Alarms workspace tab — quick timers, one-time, recurring, and cron alarms with global sound settings. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, clear, toast, clamp } = HB.dom;
  const M = HB.alarmsModel;

  HB.tools.register({
    id: 'alarms',
    title: 'Alarms',
    label: 'Alarms',
    icon: '⏰',
    group: 'productivity',

    render(root, ctx) {
      const { store } = ctx;
      const settingsOf = () => store.state.settings;
      const alarmsOf = () => settingsOf().alarms || [];

      const draft = {
        editingId: '',
        label: '',
        scheduleType: 'once',
        time: '18:00',
        date: '',
        repeat: 'weekdays',
        days: [1, 2, 3, 4, 5],
        cron: '0 9 * * 1-5'
      };

      const wrap = h('div', { class: 'alarms-page' });
      root.appendChild(wrap);

      function resetDraft() {
        draft.editingId = '';
        draft.label = '';
        draft.scheduleType = 'once';
        draft.time = '18:00';
        draft.date = '';
        draft.repeat = 'weekdays';
        draft.days = [1, 2, 3, 4, 5];
        draft.cron = '0 9 * * 1-5';
      }

      function loadIntoDraft(alarm) {
        draft.editingId = alarm.id;
        draft.label = alarm.label;
        draft.scheduleType = alarm.scheduleType;
        draft.time = alarm.time || '09:00';
        draft.date = alarm.date || '';
        draft.repeat = alarm.repeat || 'daily';
        draft.days = Array.isArray(alarm.days) && alarm.days.length ? [...alarm.days] : [1, 2, 3, 4, 5];
        draft.cron = alarm.cron || '0 9 * * 1-5';
        render();
        wrap.querySelector('.alarms-label-input')?.focus();
      }

      function handleSave(e) {
        if (e) e.preventDefault();
        const label = draft.label.trim() || 'Alarm';
        if (draft.scheduleType === 'cron') {
          const check = HB.cron.validate(draft.cron);
          if (!check.ok) {
            toast(`Invalid cron: ${check.error}`);
            return;
          }
        }
        const payload = {
          label,
          scheduleType: draft.scheduleType,
          time: draft.time,
          date: draft.scheduleType === 'once' ? draft.date : '',
          repeat: draft.repeat,
          days: draft.repeat === 'custom' ? [...draft.days] : [],
          cron: draft.scheduleType === 'cron' ? draft.cron.trim() : '',
          enabled: true
        };

        if (draft.editingId) {
          const updated = HB.alarms.update(draft.editingId, payload);
          if (!updated || !updated.enabled) {
            toast('Selected time is in the past — choose a future time.');
            return;
          }
          toast(`Updated "${updated.label}"`);
        } else {
          const created = HB.alarms.create(payload);
          if (!created) {
            toast('Selected time is in the past — choose a future time.');
            return;
          }
          toast(`Alarm set for ${M.formatSchedule(created)}`);
        }
        resetDraft();
        render();
      }

      function renderMissedBanner() {
        const missed = alarmsOf().filter(a => Number.isFinite(a.missedAt) && a.missedAt > 0);
        if (!missed.length) return null;

        return h('section', { class: 'alarms-missed-banner', role: 'status' },
          h('div', { class: 'alarms-missed-head' },
            h('strong', { text: `⚠ ${missed.length} missed ${missed.length === 1 ? 'alarm' : 'alarms'}` }),
            h('button', {
              type: 'button',
              class: 'btn btn-sm',
              text: 'Clear all',
              onclick: () => HB.alarms.clearAllMissed()
            })
          ),
          h('div', { class: 'alarms-missed-list' },
            missed.map(alarm => h('div', { class: 'alarms-missed-item' },
              h('span', { text: `${alarm.label} (${new Date(alarm.missedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })})` }),
              h('button', {
                type: 'button',
                class: 'icon-btn',
                title: 'Dismiss missed notice',
                'aria-label': `Dismiss missed notice for ${alarm.label}`,
                text: '✕',
                onclick: () => HB.alarms.clearMissed(alarm.id)
              })
            ))
          )
        );
      }

      function renderQuickStrip() {
        const quickLabelInput = h('input', {
          type: 'text',
          class: 'form-control alarms-quick-input',
          placeholder: 'Optional label (e.g. Standup, Coffee break)...'
        });
        return h('section', { class: 'alarms-card alarms-quick-card' },
          h('div', { class: 'alarms-section-title' },
            h('span', { text: 'Quick Reminder' }),
            h('span', { class: 'alarms-hint', text: 'One-click countdown from now' })
          ),
          h('div', { class: 'alarms-quick-row' },
            quickLabelInput,
            h('div', { class: 'alarms-quick-presets' },
              M.QUICK_PRESETS.map(mins => h('button', {
                type: 'button',
                class: 'btn btn-sm',
                text: mins >= 60 ? `+${mins / 60}h` : `+${mins}m`,
                onclick: () => {
                  const created = HB.alarms.createQuick(mins, quickLabelInput.value);
                  quickLabelInput.value = '';
                  if (created) toast(`Reminder set for ${created.time}`);
                }
              }))
            )
          )
        );
      }

      function renderCronPreview(previewEl) {
        const check = HB.cron.validate(draft.cron);
        if (!check.ok) {
          previewEl.textContent = `Cron error: ${check.error}`;
          previewEl.classList.add('is-error');
          return;
        }
        previewEl.classList.remove('is-error');
        const { results } = HB.cron.nextRuns(draft.cron, 3);
        if (!results.length) {
          previewEl.textContent = 'No matching runs within the next year.';
          return;
        }
        previewEl.textContent = `Next: ${results.map(d => d.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })).join('  ·  ')}`;
      }

      function renderComposer() {
        const labelInput = h('input', {
          type: 'text',
          class: 'form-control alarms-label-input',
          placeholder: 'Reminder label (e.g. Daily standup, Leave the office)',
          value: draft.label,
          oninput: e => { draft.label = e.target.value; }
        });

        const modeTabs = h('div', { class: 'alarms-mode-tabs', role: 'tablist' },
          [
            ['once', 'One-time'],
            ['recurring', 'Recurring'],
            ['cron', 'Cron']
          ].map(([key, text]) => h('button', {
            type: 'button',
            role: 'tab',
            'aria-selected': String(draft.scheduleType === key),
            class: `alarms-mode-tab${draft.scheduleType === key ? ' active' : ''}`,
            text,
            onclick: () => { draft.scheduleType = key; render(); }
          }))
        );

        let scheduleFields = null;
        if (draft.scheduleType === 'once') {
          scheduleFields = h('div', { class: 'alarms-fields-row' },
            h('label', { class: 'alarms-field' },
              h('span', { text: 'Time' }),
              h('input', {
                type: 'time',
                class: 'form-control',
                value: draft.time,
                required: true,
                onchange: e => { draft.time = e.target.value || '09:00'; }
              })
            ),
            h('label', { class: 'alarms-field' },
              h('span', { text: 'Date (optional — defaults to next occurrence)' }),
              h('input', {
                type: 'date',
                class: 'form-control',
                value: draft.date,
                onchange: e => { draft.date = e.target.value; }
              })
            )
          );
        } else if (draft.scheduleType === 'recurring') {
          const repeatSelect = h('select', {
            class: 'form-control',
            value: draft.repeat,
            onchange: e => {
              draft.repeat = e.target.value;
              if (draft.repeat === 'custom' && !draft.days.length) draft.days = [1, 2, 3, 4, 5];
              render();
            }
          },
            h('option', { value: 'daily', text: 'Every day' }),
            h('option', { value: 'weekdays', text: 'Weekdays (Mon–Fri)' }),
            h('option', { value: 'weekends', text: 'Weekends (Sat–Sun)' }),
            h('option', { value: 'custom', text: 'Custom days' })
          );
          repeatSelect.value = draft.repeat;

          const dayPills = draft.repeat === 'custom'
            ? h('div', { class: 'alarms-day-pills' },
                [1, 2, 3, 4, 5, 6, 0].map(dayIdx => {
                  const active = draft.days.includes(dayIdx);
                  return h('button', {
                    type: 'button',
                    class: `alarms-day-pill${active ? ' active' : ''}`,
                    'aria-pressed': String(active),
                    text: M.DAY_SHORT[dayIdx],
                    onclick: () => {
                      if (draft.days.includes(dayIdx)) {
                        if (draft.days.length > 1) draft.days = draft.days.filter(d => d !== dayIdx);
                      } else {
                        draft.days = [...draft.days, dayIdx].sort((a, b) => a - b);
                      }
                      render();
                    }
                  });
                })
              )
            : null;

          scheduleFields = h('div', { class: 'alarms-fields-stack' },
            h('div', { class: 'alarms-fields-row' },
              h('label', { class: 'alarms-field' },
                h('span', { text: 'Time' }),
                h('input', {
                  type: 'time',
                  class: 'form-control',
                  value: draft.time,
                  required: true,
                  onchange: e => { draft.time = e.target.value || '09:00'; }
                })
              ),
              h('label', { class: 'alarms-field' },
                h('span', { text: 'Repeat' }),
                repeatSelect
              )
            ),
            dayPills
          );
        } else {
          const cronPreview = h('div', { class: 'alarms-cron-preview' });
          const cronInput = h('input', {
            type: 'text',
            class: 'form-control alarms-cron-input',
            placeholder: 'min hour dom month dow (e.g. 0 9 * * 1-5)',
            value: draft.cron,
            oninput: e => {
              draft.cron = e.target.value;
              renderCronPreview(cronPreview);
            }
          });
          renderCronPreview(cronPreview);

          scheduleFields = h('div', { class: 'alarms-fields-stack' },
            h('label', { class: 'alarms-field' },
              h('span', { text: 'Cron expression (5 fields: minute hour day month weekday)' }),
              cronInput
            ),
            h('div', { class: 'alarms-cron-presets' },
              M.CRON_PRESETS.map(p => h('button', {
                type: 'button',
                class: 'btn btn-sm',
                text: p.label,
                onclick: () => {
                  draft.cron = p.expr;
                  cronInput.value = p.expr;
                  renderCronPreview(cronPreview);
                }
              }))
            ),
            cronPreview
          );
        }

        return h('form', { class: 'alarms-card alarms-composer', onsubmit: handleSave },
          h('div', { class: 'alarms-composer-head' },
            h('span', { class: 'alarms-section-title', text: draft.editingId ? 'Edit Alarm' : 'New Alarm' }),
            modeTabs
          ),
          h('div', { class: 'alarms-composer-body' },
            labelInput,
            scheduleFields
          ),
          h('div', { class: 'alarms-composer-actions' },
            draft.editingId && h('button', {
              type: 'button',
              class: 'btn btn-sm',
              text: 'Cancel Edit',
              onclick: () => { resetDraft(); render(); }
            }),
            h('button', {
              type: 'submit',
              class: 'btn btn-primary btn-sm',
              text: draft.editingId ? 'Save Changes' : '+ Add Alarm'
            })
          )
        );
      }

      function renderAlarmList() {
        const sorted = M.sortAlarms(alarmsOf());
        if (!sorted.length) {
          return h('section', { class: 'alarms-empty' },
            h('div', { class: 'alarms-empty-icon', text: '⏰' }),
            h('h3', { text: 'No alarms yet' }),
            h('p', { text: 'Use Quick Reminder above or add a one-time, recurring, or cron alarm.' })
          );
        }

        const now = Date.now();
        return h('section', { class: 'alarms-list' },
          sorted.map(alarm => {
            const nextTs = M.effectiveTriggerAt(alarm);
            const isSnoozed = !!(alarm.enabled && alarm.snoozedUntil && alarm.snoozedUntil > now);
            const countdown = nextTs ? M.formatCountdown(nextTs, now) : '';
            const primaryTime = alarm.scheduleType === 'cron'
              ? (nextTs ? M.formatTime(nextTs) : 'Cron')
              : alarm.time;

            return h('article', {
              class: `alarm-row${alarm.enabled ? '' : ' is-disabled'}${alarm.missedAt ? ' is-missed' : ''}`,
              dataset: { alarmId: alarm.id }
            },
              h('label', { class: 'alarm-switch', title: alarm.enabled ? 'Disable alarm' : 'Enable alarm' },
                h('input', {
                  type: 'checkbox',
                  checked: !!alarm.enabled,
                  'aria-label': `Toggle ${alarm.label}`,
                  onchange: e => HB.alarms.toggle(alarm.id, e.target.checked)
                }),
                h('span', { class: 'alarm-switch-track' })
              ),
              h('div', { class: 'alarm-time-col' },
                h('div', { class: 'alarm-time', text: primaryTime }),
                countdown && h('div', { class: 'alarm-countdown', dataset: { targetTs: String(nextTs) }, text: isSnoozed ? `Snoozed · ${countdown}` : countdown })
              ),
              h('div', { class: 'alarm-info-col' },
                h('div', { class: 'alarm-label', text: alarm.label }),
                h('div', { class: 'alarm-meta' },
                  h('span', { text: M.formatSchedule(alarm, now) }),
                  alarm.missedAt && h('span', { class: 'alarm-badge is-danger', text: 'Missed' }),
                  isSnoozed && h('span', { class: 'alarm-badge is-accent', text: 'Snoozed' })
                )
              ),
              h('div', { class: 'alarm-actions-col' },
                h('button', {
                  type: 'button',
                  class: 'btn btn-sm',
                  text: 'Edit',
                  onclick: () => loadIntoDraft(alarm)
                }),
                h('button', {
                  type: 'button',
                  class: 'icon-btn',
                  title: 'Delete alarm',
                  'aria-label': `Delete ${alarm.label}`,
                  text: '✕',
                  onclick: () => {
                    const snapshot = HB.alarms.remove(alarm.id);
                    if (snapshot) {
                      toast(`Deleted "${snapshot.label}"`, {
                        label: 'Undo',
                        onClick: () => HB.alarms.restore(snapshot)
                      });
                    }
                  }
                })
              )
            );
          })
        );
      }

      function refreshCountdowns() {
        const now = Date.now();
        wrap.querySelectorAll('.alarm-countdown[data-target-ts]').forEach(el => {
          const ts = Number(el.dataset.targetTs);
          if (!Number.isFinite(ts)) return;
          const prefix = el.textContent.startsWith('Snoozed') ? 'Snoozed · ' : '';
          el.textContent = `${prefix}${M.formatCountdown(ts, now)}`;
        });
      }

      function render() {
        clear(wrap);
        wrap.append(...[
          renderMissedBanner(),
          renderQuickStrip(),
          renderComposer(),
          renderAlarmList()
        ].filter(Boolean));
      }

      render();
      const unsub = store.on('alarms', render);
      const ticker = setInterval(refreshCountdowns, 15000);

      return () => {
        unsub();
        clearInterval(ticker);
      };
    }
  });
})();
