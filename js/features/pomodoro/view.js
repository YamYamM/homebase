/* pomodoro/view.js — the Pomodoro sidebar widget UI, bound to HB.pomodoro.controller. */
(function () {
  const HB = (window.HB = window.HB || {});
  const { h, byId, clear, clamp } = HB.dom;
  const { pad2 } = HB.date;
  const settings = () => HB.store.state.settings;

  // Static markup only (no user data is interpolated), so innerHTML is safe here.
  const TEMPLATE = `
    <div class="pomo-heading">
      <div class="pomo-title-row">
        <svg class="hb-icon" aria-hidden="true"><use href="#hb-icon-timer"></use></svg>
        <h2 id="pomodoroHeading">Focus</h2>
      </div>
      <button class="pomo-collapsed-toggle" id="pomoCollapsedToggle" type="button" title="Expand Pomodoro timer" aria-label="Expand sidebar"><svg class="hb-icon"><use href="#hb-icon-timer"></use></svg></button>
      <span class="pomo-mode-label" id="pomoModeLabel">Focus</span>
    </div>
    <div class="pomo-body">
      <div class="pomo-display-wrap">
        <div id="pomoDisplay">25:00</div>
        <div class="pomo-progress-track" aria-hidden="true"><div class="pomo-progress-fill" id="pomoProgressFill"></div></div>
      </div>
      <div class="pomo-task-row">
        <select id="pomoTaskSelect" aria-label="Task for this focus session"><option value="">No task linked</option></select>
        <div class="pomo-task-hint" id="pomoTaskHint"></div>
      </div>
      <div class="pomo-cycle-row">
        <div class="pomo-cycle-dots" id="pomoCycleDots" aria-hidden="true"></div>
        <div class="pomo-cycle-note" id="pomoCycleNote">0 / 4</div>
      </div>
      <div class="pomo-actions">
        <button type="button" class="btn btn-tonal btn-sm pomo-toggle-btn" id="pomoToggle">Start</button>
        <button type="button" class="btn btn-sm pomo-reset-btn" id="pomoReset" title="Reset timer" aria-label="Reset timer"><svg class="hb-icon"><use href="#hb-icon-reset"></use></svg></button>
      </div>
      <details class="pomo-config-details" id="pomoSettingsDetails">
        <summary><svg class="hb-icon" aria-hidden="true"><use href="#hb-icon-sliders"></use></svg><span>Settings</span></summary>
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
      <div class="status-text pomo-status" id="pomoStatus" aria-live="polite"></div>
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
    [els.focusSound, els.breakSound, els.volume, els.testFocus, els.testBreak].forEach(el => {
      if (el) el.disabled = disabled;
    });
  }

  function restoreSoundInputs() {
    const s = settings();
    els.soundEnabled.checked = s.pomoSoundEnabled !== false;
    els.focusSound.value = s.pomoFocusSound || 'triad';
    els.breakSound.value = s.pomoBreakSound || 'double-bell';
    els.volume.value = Number.isFinite(Number(s.pomoVolume)) ? clamp(Number(s.pomoVolume), 0, 100) : 65;
    if (els.volumeValue) els.volumeValue.textContent = `${els.volume.value}%`;
    applySoundControlState();
  }

  function renderControlState() {
    const locked = engine.inFocusSession;
    els.task.disabled = locked;
    els.taskHint.textContent = locked && engine.activeTask
      ? `Linked to ${engine.activeTask.title}`
      : '';
    els.taskHint.hidden = !els.taskHint.textContent;
  }

  function phaseTotalSeconds() {
    const cfg = ctrl.getConfig();
    const MODE = HB.constants.POMO_MODE;
    if (engine.mode === MODE.LONG_BREAK) return cfg.longBreak * 60;
    if (engine.mode === MODE.BREAK) return cfg.break * 60;
    return cfg.focus * 60;
  }

  function render() {
    const total = Math.max(1, phaseTotalSeconds());
    const elapsed = clamp(total - engine.remaining, 0, total);
    const pct = Math.round((elapsed / total) * 100);
    const isRunning = engine.running;
    const isPaused = !isRunning && engine.remaining < total;

    els.root.classList.toggle('is-running', isRunning);
    els.display.textContent = `${pad2(Math.floor(engine.remaining / 60))}:${pad2(engine.remaining % 60)}`;
    if (els.modeLabel) {
      const showMode = engine.mode !== HB.constants.POMO_MODE.FOCUS || isRunning || isPaused;
      els.modeLabel.textContent = isPaused ? 'Paused' : (isRunning && engine.mode === HB.constants.POMO_MODE.FOCUS ? 'Running' : engine.mode);
      els.modeLabel.hidden = !showMode;
    }
    if (els.progressFill) els.progressFill.style.width = `${pct}%`;
    if (els.toggle) {
      els.toggle.textContent = isRunning ? 'Pause' : (isPaused ? 'Resume' : 'Start');
      els.toggle.classList.toggle('btn-tonal', !isRunning);
      els.toggle.classList.toggle('btn-primary', false);
    }

    const target = ctrl.getConfig().longEvery;
    const done = Math.min(engine.cycleCompleted, target);
    if (els.cycleDots) {
      clear(els.cycleDots);
      for (let i = 0; i < target; i++) {
        const cls = i < done
          ? 'pomo-cycle-dot filled'
          : (i === done && isRunning && engine.mode === HB.constants.POMO_MODE.FOCUS ? 'pomo-cycle-dot is-current' : 'pomo-cycle-dot');
        els.cycleDots.appendChild(h('span', { class: cls }));
      }
    }
    els.cycle.textContent = engine.cycleCompleted >= target
      ? 'Long break due'
      : `${engine.cycleCompleted} / ${target}`;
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

  function mountView(root) {
    if (!root) return () => {};
    ctrl = HB.pomodoro.controller;
    engine = ctrl.ensureEngine();

    root.innerHTML = TEMPLATE;
    Object.assign(els, {
      root,
      display: root.querySelector('#pomoDisplay'),
      modeLabel: root.querySelector('#pomoModeLabel'),
      progressFill: root.querySelector('#pomoProgressFill'),
      cycle: root.querySelector('#pomoCycleNote'),
      cycleDots: root.querySelector('#pomoCycleDots'),
      toggle: root.querySelector('#pomoToggle'),
      status: root.querySelector('#pomoStatus'),
      task: root.querySelector('#pomoTaskSelect'),
      taskHint: root.querySelector('#pomoTaskHint'),
      focus: root.querySelector('#pomoFocus'),
      break: root.querySelector('#pomoBreak'),
      longBreak: root.querySelector('#pomoLongBreak'),
      longEvery: root.querySelector('#pomoLongEvery'),
      autoStart: root.querySelector('#pomoAutoStart'),
      soundEnabled: root.querySelector('#pomoSoundEnabled'),
      focusSound: root.querySelector('#pomoFocusSound'),
      breakSound: root.querySelector('#pomoBreakSound'),
      volume: root.querySelector('#pomoVolume'),
      volumeValue: root.querySelector('#pomoVolumeValue'),
      testFocus: root.querySelector('#btnTestFocusSound'),
      testBreak: root.querySelector('#btnTestBreakSound')
    });

    const unsubEngine = engine.on('change', render);
    const unsubStatus = HB.events.on('pomo:status', msg => { if (els.status) els.status.textContent = msg; });
    const unsubTask = HB.events.on('pomo:taskSelected', idStr => { renderTaskOptions(); els.task.value = idStr; renderControlState(); });

    els.toggle.onclick = () => (engine.running ? ctrl.pause() : ctrl.start());
    const resetBtn = root.querySelector('#pomoReset');
    if (resetBtn) resetBtn.onclick = () => ctrl.reset();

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
      const volOut = root.querySelector('#pomoVolumeValue');
      if (volOut) volOut.textContent = `${els.volume.value}%`;
      saveSound();
    });
    const testFocus = root.querySelector('#btnTestFocusSound');
    const testBreak = root.querySelector('#btnTestBreakSound');
    if (testFocus) testFocus.onclick = () => ctrl.playAlarm('focus', true);
    if (testBreak) testBreak.onclick = () => ctrl.playAlarm('break', true);

    const unsubTodos = HB.store.on('todos', renderTaskOptions);
    const unsubReplaced = HB.events.on('store:replaced', () => {
      restoreTimerInputs();
      restoreSoundInputs();
      ctrl.restoreFromStore();
      renderTaskOptions();
      if (els.status) els.status.textContent = '';
      render();
    });

    restoreTimerInputs();
    restoreSoundInputs();
    renderTaskOptions();
    render();

    return () => {
      if (unsubEngine) unsubEngine();
      if (unsubStatus) unsubStatus();
      if (unsubTask) unsubTask();
      if (unsubTodos) unsubTodos();
      if (unsubReplaced) unsubReplaced();
    };
  }

  function init() {
    const root = byId('pomodoroStandalone');
    if (root) mountView(root);
  }

  HB.pomodoro = HB.pomodoro || {};
  HB.pomodoro.mountView = mountView;
  HB.app.register('pomodoro', init);
})();
