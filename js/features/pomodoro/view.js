/* pomodoro/view.js — the Pomodoro sidebar widget UI, bound to HB.pomodoro.controller. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, byId, clear, clamp } = HB.dom;
  const { pad2 } = HB.date;
  const settings = () => HB.store.state.settings;

  // Static markup only (no user data is interpolated), so innerHTML is safe here.
  const TEMPLATE = `
    <div class="pomo-heading">
      <div><div class="pomo-eyebrow">FOCUS SESSION</div><h2 id="pomodoroHeading">🍅 Pomodoro</h2></div>
      <button class="pomo-collapsed-toggle" id="pomoCollapsedToggle" type="button" aria-label="Expand sidebar">🍅</button>
      <span class="pomo-clock-badge">Focus / Break</span>
    </div>
    <div class="pomo-body">
      <div class="dev-output" id="pomoDisplay">25:00 · Focus</div>
      <div class="pomo-task-row">
        <label for="pomoTaskSelect">Focus task</label>
        <select id="pomoTaskSelect" aria-label="Task for this focus session"><option value="">No task linked</option></select>
        <div class="pomo-task-hint" id="pomoTaskHint">Link a focus session to one of your Todos.</div>
      </div>
      <div class="pomo-cycle-note" id="pomoCycleNote">Focus cycle: 0 / 4</div>
      <div class="pomo-actions">
        <button type="button" class="btn btn-primary btn-sm" id="pomoStart">Start</button>
        <button type="button" class="btn btn-sm" id="pomoPause">Pause</button>
        <button type="button" class="btn btn-sm" id="pomoReset">Reset</button>
      </div>
      <details class="pomo-config-details" id="pomoSettingsDetails">
        <summary>⚙ Settings</summary>
        <div class="pomo-config-body">
          <div class="pomo-settings">
            <label>Focus (min) <input id="pomoFocus" type="number" min="1" max="180" value="25" aria-label="Focus duration in minutes" /></label>
            <label>Short break <input id="pomoBreak" type="number" min="1" max="60" value="5" aria-label="Short break duration in minutes" /></label>
            <label>Long break <input id="pomoLongBreak" type="number" min="1" max="90" value="15" aria-label="Long break duration in minutes" /></label>
            <label>Long break every <input id="pomoLongEvery" type="number" min="2" max="8" value="4" aria-label="Long break after this many focus sessions" /></label>
          </div>
          <label class="pomo-auto-row"><input id="pomoAutoStart" type="checkbox" /> <span>Automatically start the next session</span></label>
          <div class="pomo-alarm-row">
            <label class="pomo-sound-toggle"><input id="pomoSoundEnabled" type="checkbox" checked /> <span>Sound alarms</span></label>
            <span class="pomo-alarm-caption">Different tones for focus and break</span>
          </div>
          <details class="pomo-sound-details">
            <summary>Alarm sounds &amp; volume</summary>
            <div class="pomo-sound-settings">
              <div class="pomo-sound-choice">
                <label for="pomoFocusSound">When focus ends</label>
                <div class="pomo-sound-select-row">
                  <select id="pomoFocusSound">
                    <option value="triad">Triad chime</option>
                    <option value="digital">Digital pulse</option>
                    <option value="soft-bell">Soft bell</option>
                  </select>
                  <button class="btn btn-sm" id="btnTestFocusSound" type="button">Test</button>
                </div>
              </div>
              <div class="pomo-sound-choice">
                <label for="pomoBreakSound">When break ends</label>
                <div class="pomo-sound-select-row">
                  <select id="pomoBreakSound">
                    <option value="double-bell">Double bell</option>
                    <option value="ascending">Ascending notes</option>
                    <option value="low-chime">Low chime</option>
                  </select>
                  <button class="btn btn-sm" id="btnTestBreakSound" type="button">Test</button>
                </div>
              </div>
              <label class="pomo-volume-row" for="pomoVolume">Volume <input id="pomoVolume" type="range" min="0" max="100" step="5" value="65" /><output id="pomoVolumeValue">65%</output></label>
            </div>
          </details>
        </div>
      </details>
      <div class="status-text pomo-status" id="pomoStatus" aria-live="polite">Ready for a focus session.</div>
    </div>`;

  const els = {};
  let ctrl = null;
  let engine = null;

  function restoreTimerInputs() {
    const cfg = ctrl.getConfig();
    els.focus.value = cfg.focus;
    els.break.value = cfg.break;
    els.longBreak.value = cfg.longBreak;
    els.longEvery.value = cfg.longEvery;
    els.autoStart.checked = !!settings().pomoAutoStart;
  }

  function applySoundControlState() {
    const disabled = !els.soundEnabled.checked;
    [els.focusSound, els.breakSound, els.volume, byId('btnTestFocusSound'), byId('btnTestBreakSound')].forEach(el => {
      if (el) el.disabled = disabled;
    });
  }

  function restoreSoundInputs() {
    const s = settings();
    els.soundEnabled.checked = s.pomoSoundEnabled !== false;
    els.focusSound.value = s.pomoFocusSound || 'triad';
    els.breakSound.value = s.pomoBreakSound || 'double-bell';
    els.volume.value = Number.isFinite(Number(s.pomoVolume)) ? clamp(Number(s.pomoVolume), 0, 100) : 65;
    byId('pomoVolumeValue').textContent = `${els.volume.value}%`;
    applySoundControlState();
  }

  function renderControlState() {
    const locked = engine.inFocusSession;
    els.task.disabled = locked;
    els.taskHint.textContent = locked && engine.activeTask
      ? `Linked to: ${engine.activeTask.title}`
      : settings().todos.length ? 'This task will be attached to the completed focus session.' : 'Add tasks in Todos to link a focus session.';
  }

  function render() {
    els.display.textContent = `${pad2(Math.floor(engine.remaining / 60))}:${pad2(engine.remaining % 60)} · ${engine.mode}`;
    const target = ctrl.getConfig().longEvery;
    els.cycle.textContent = engine.cycleCompleted >= target
      ? `${engine.cycleCompleted} focus sessions complete · long break due`
      : `Focus cycle: ${engine.cycleCompleted} / ${target}`;
    renderControlState();
  }

  function renderTaskOptions() {
    const todos = settings().todos;
    const wanted = settings().pomoSelectedTaskId || els.task.value || '';
    const today = HB.date.todayISO();
    const activeTodos = todos.filter(t => !t.done);
    const completedMatch = todos.find(t => t.done && String(t.id) === String(wanted));

    clear(els.task);
    els.task.appendChild(h('option', { value: '', text: 'No task linked' }));

    const formatLabel = task => {
      const prefix = [
        task.priority === 1 ? '!' : '',
        today && task.myDayDate === today ? '☀ ' : ''
      ].join('');
      return `${prefix}${task.text || 'Untitled task'}`;
    };

    activeTodos.forEach(task => {
      els.task.appendChild(h('option', { value: String(task.id), text: formatLabel(task) }));
    });

    if (completedMatch) {
      els.task.appendChild(h('optgroup', { label: 'Completed' },
        h('option', { value: String(completedMatch.id), text: `✓ ${completedMatch.text || 'Untitled task'}` })
      ));
    }

    const validIds = new Set([...activeTodos, ...(completedMatch ? [completedMatch] : [])].map(t => String(t.id)));
    els.task.value = validIds.has(String(wanted)) ? String(wanted) : '';
    renderControlState();
  }

  function init() {
    const root = byId('pomodoroStandalone');
    if (!root) return;
    ctrl = HB.pomodoro.controller;
    engine = ctrl.ensureEngine();

    root.innerHTML = TEMPLATE;
    Object.assign(els, {
      display: byId('pomoDisplay'), cycle: byId('pomoCycleNote'), status: byId('pomoStatus'),
      task: byId('pomoTaskSelect'), taskHint: byId('pomoTaskHint'),
      focus: byId('pomoFocus'), break: byId('pomoBreak'), longBreak: byId('pomoLongBreak'), longEvery: byId('pomoLongEvery'),
      autoStart: byId('pomoAutoStart'), soundEnabled: byId('pomoSoundEnabled'),
      focusSound: byId('pomoFocusSound'), breakSound: byId('pomoBreakSound'), volume: byId('pomoVolume')
    });

    engine.on('change', render);
    HB.events.on('pomo:status', msg => { els.status.textContent = msg; });
    HB.events.on('pomo:taskSelected', idStr => { renderTaskOptions(); els.task.value = idStr; renderControlState(); });
    HB.events.on('sidebar:collapsed', collapsed => {
      if (collapsed) root.setAttribute('aria-label', 'Pomodoro (expand sidebar)');
      else root.removeAttribute('aria-label');
    });

    byId('pomoStart').onclick = () => ctrl.start();
    byId('pomoPause').onclick = () => ctrl.pause();
    byId('pomoReset').onclick = () => ctrl.reset();

    const saveTimer = () => {
      ctrl.updateTimerSettings({
        focus: els.focus.value,
        breakMin: els.break.value,
        longBreak: els.longBreak.value,
        longEvery: els.longEvery.value,
        autoStart: els.autoStart.checked,
        selectedTaskId: els.task.value
      });
      restoreTimerInputs();
    };
    [els.focus, els.break, els.longBreak, els.longEvery, els.autoStart].forEach(el => el.addEventListener('change', saveTimer));

    els.task.addEventListener('change', () => {
      ctrl.setSelectedTaskId(els.task.value);
      renderControlState();
    });

    const saveSound = () => {
      ctrl.updateSoundSettings({
        enabled: els.soundEnabled.checked,
        focusSound: els.focusSound.value,
        breakSound: els.breakSound.value,
        volume: els.volume.value
      });
      applySoundControlState();
    };
    [els.soundEnabled, els.focusSound, els.breakSound].forEach(el => el.addEventListener('change', saveSound));
    els.volume.addEventListener('input', () => {
      byId('pomoVolumeValue').textContent = `${els.volume.value}%`;
      saveSound();
    });
    byId('btnTestFocusSound').onclick = () => ctrl.playAlarm('focus', true);
    byId('btnTestBreakSound').onclick = () => ctrl.playAlarm('break', true);

    HB.store.on('todos', renderTaskOptions);
    HB.events.on('store:replaced', () => {
      restoreTimerInputs();
      restoreSoundInputs();
      ctrl.restoreFromStore();
      renderTaskOptions();
      els.status.textContent = 'Ready for a focus session.';
      render();
    });

    restoreTimerInputs();
    restoreSoundInputs();
    renderTaskOptions();
    render();
  }

  HB.app.register('pomodoro', init);
})();
