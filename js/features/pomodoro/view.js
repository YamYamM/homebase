/* pomodoro/view.js — the Pomodoro sidebar widget: renders its UI and connects engine, sounds and store. */
(function () {
  const HB = window.HB;
  const { h, byId, $$, clear, clamp, toast } = HB.dom;
  const MODE = HB.constants.POMO_MODE;
  const settings = () => HB.store.state.settings;

  // Static markup only (no user data is interpolated), so innerHTML is safe here.
  const TEMPLATE = `
    <div class="pomo-heading">
      <div><div class="pomo-eyebrow">FOCUS SESSION</div><h2 id="pomodoroHeading">🍅 Pomodoro</h2></div>
      <button class="pomo-collapsed-toggle" id="pomoCollapsedToggle" type="button" aria-label="Expand sidebar">🍅</button>
      <span class="pomo-clock-badge">Focus / Break</span>
    </div>
    <div class="pomo-body">
      <div class="dev-output" id="pomoDisplay" style="font-size:2rem;text-align:center;font-weight:700">25:00 · Focus</div>
      <div class="pomo-task-row">
        <label for="pomoTaskSelect">Focus task</label>
        <select id="pomoTaskSelect" aria-label="Task for this focus session"><option value="">No task linked</option></select>
        <div class="pomo-task-hint" id="pomoTaskHint">Link a focus session to one of your Todos.</div>
      </div>
      <div class="pomo-cycle-note" id="pomoCycleNote">Focus cycle: 0 / 4</div>
      <div class="pomo-actions">
        <button class="btn btn-primary btn-sm" id="pomoStart">Start</button>
        <button class="btn btn-sm" id="pomoPause">Pause</button>
        <button class="btn btn-sm" id="pomoReset">Reset</button>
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
      <details class="pomo-stats-details" id="pomoStatsDetails">
        <summary>Focus statistics &amp; history</summary>
        <div class="pomo-stats-grid">
          <div class="pomo-stat"><span>Today</span><strong id="pomoTodayTime">0m</strong><small id="pomoTodayCount">0 sessions</small></div>
          <div class="pomo-stat"><span>Last 7 days</span><strong id="pomoWeekTime">0m</strong><small id="pomoWeekCount">0 sessions</small></div>
        </div>
        <div class="pomo-task-stats" id="pomoTaskStats"></div>
        <div class="pomo-history-heading">Recent completed focus sessions</div>
        <ul class="pomo-history-list" id="pomoHistoryList"><li>No completed sessions yet.</li></ul>
      </details>
    </div>`;

  /* ---------------- Settings ↔ config ---------------- */

  const whole = (value, fallback) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Math.floor(Number(value)) : fallback);
  const minutes = (value, fallback, max) => clamp(whole(value, fallback), 1, max);

  function config() {
    const s = settings();
    return {
      focus: minutes(s.pomoFocus, 25, 180),
      break: minutes(s.pomoBreak, 5, 60),
      longBreak: minutes(s.pomoLongBreak, 15, 90),
      longEvery: clamp(whole(s.pomoLongEvery, 4), 2, 8)
    };
  }

  let engine;
  const els = {};

  function persistTimerSettings() {
    HB.store.update(s => {
      s.settings.pomoFocus = minutes(els.focus.value, 25, 180);
      s.settings.pomoBreak = minutes(els.break.value, 5, 60);
      s.settings.pomoLongBreak = minutes(els.longBreak.value, 15, 90);
      s.settings.pomoLongEvery = clamp(whole(els.longEvery.value, 4), 2, 8);
      s.settings.pomoAutoStart = els.autoStart.checked;
      s.settings.pomoSelectedTaskId = els.task.value;
      s.settings.pomoCycleCompleted = engine.cycleCompleted;
    });
    restoreTimerInputs();
    engine.syncDuration();
  }

  function restoreTimerInputs() {
    const cfg = config();
    els.focus.value = cfg.focus;
    els.break.value = cfg.break;
    els.longBreak.value = cfg.longBreak;
    els.longEvery.value = cfg.longEvery;
    els.autoStart.checked = !!settings().pomoAutoStart;
  }

  function persistProgress() {
    HB.store.update(s => {
      s.settings.pomoMode = engine.mode;
      s.settings.pomoCycleCompleted = engine.cycleCompleted;
    });
  }

  /* ---------------- Rendering ---------------- */

  const pad = n => String(n).padStart(2, '0');

  function formatDuration(seconds) {
    const totalMinutes = Math.floor(seconds / 60);
    const hours = Math.floor(totalMinutes / 60);
    return hours ? `${hours}h ${totalMinutes % 60}m` : `${totalMinutes}m`;
  }

  function render() {
    els.display.textContent = `${pad(Math.floor(engine.remaining / 60))}:${pad(engine.remaining % 60)} · ${engine.mode}`;
    const target = config().longEvery;
    els.cycle.textContent = engine.cycleCompleted >= target
      ? `${engine.cycleCompleted} focus sessions complete · long break due`
      : `Focus cycle: ${engine.cycleCompleted} / ${target}`;
    renderControlState();
  }

  function renderControlState() {
    const locked = engine.inFocusSession;
    els.task.disabled = locked;
    els.taskHint.textContent = locked && engine.activeTask
      ? `Linked to: ${engine.activeTask.title}`
      : settings().todos.length ? 'This task will be attached to the completed focus session.' : 'Add tasks in Todos to link a focus session.';
  }

  function renderTaskOptions() {
    const todos = settings().todos;
    const wanted = els.task.value || settings().pomoSelectedTaskId || '';
    const today = HB.todosModel?.todayISO ? HB.todosModel.todayISO() : '';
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
      const grp = h('optgroup', { label: 'Completed' },
        h('option', { value: String(completedMatch.id), text: `✓ ${completedMatch.text || 'Untitled task'}` })
      );
      els.task.appendChild(grp);
    }

    const validIds = new Set([...activeTodos, ...(completedMatch ? [completedMatch] : [])].map(t => String(t.id)));
    els.task.value = validIds.has(String(wanted)) ? String(wanted) : '';
    if (settings().pomoSelectedTaskId !== els.task.value) HB.store.update(s => { s.settings.pomoSelectedTaskId = els.task.value; });
    renderControlState();
  }

  function renderStats() {
    const history = settings().pomoHistory;
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const weekStart = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const today = history.filter(item => Number(item.completedAt) >= todayStart);
    const week = history.filter(item => Number(item.completedAt) >= weekStart);
    const total = list => list.reduce((sum, item) => sum + (Number(item.durationSeconds) || 0), 0);
    const sessions = list => `${list.length} completed ${list.length === 1 ? 'session' : 'sessions'}`;

    byId('pomoTodayTime').textContent = formatDuration(total(today));
    byId('pomoTodayCount').textContent = sessions(today);
    byId('pomoWeekTime').textContent = formatDuration(total(week));
    byId('pomoWeekCount').textContent = sessions(week);

    const byTask = new Map();
    week.forEach(item => {
      const title = item.taskTitle || 'Unlinked focus session';
      byTask.set(title, (byTask.get(title) || 0) + (Number(item.durationSeconds) || 0));
    });
    const ranked = [...byTask.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    const taskStats = clear(byId('pomoTaskStats'));
    if (ranked.length) {
      taskStats.appendChild(h('div', { style: 'font-weight:700;margin-bottom:3px;', text: 'Focus by task · last 7 days' }));
      ranked.forEach(([title, seconds]) => taskStats.appendChild(h('div', { text: `${title} — ${formatDuration(seconds)}` })));
    } else {
      taskStats.textContent = 'Task breakdown will appear after your first completed focus session.';
    }

    const list = clear(byId('pomoHistoryList'));
    const recent = history.slice(-8).reverse();
    if (!recent.length) list.appendChild(h('li', { text: 'No completed sessions yet.' }));
    recent.forEach(item => {
      const when = new Date(Number(item.completedAt) || Date.now())
        .toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      list.appendChild(h('li', { text: `${when} · ${formatDuration(Number(item.durationSeconds) || 0)} · ${item.taskTitle || 'Unlinked focus session'}` }));
    });
  }

  /* ---------------- Sound settings & alarms ---------------- */

  function applySoundControlState() {
    const disabled = !els.soundEnabled.checked;
    [els.focusSound, els.breakSound, els.volume, byId('btnTestFocusSound'), byId('btnTestBreakSound')].forEach(el => { el.disabled = disabled; });
  }

  function persistSoundSettings() {
    HB.store.update(s => {
      s.settings.pomoSoundEnabled = els.soundEnabled.checked;
      s.settings.pomoFocusSound = els.focusSound.value;
      s.settings.pomoBreakSound = els.breakSound.value;
      s.settings.pomoVolume = Number(els.volume.value);
    });
    applySoundControlState();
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

  async function playAlarm(kind, forceTest = false) {
    const volume = Number(els.volume.value);
    if ((!els.soundEnabled.checked && !forceTest) || volume <= 0) {
      if (volume <= 0 && forceTest) toast('Alarm volume is set to 0%.');
      return;
    }
    const isFocus = kind === 'focus';
    const error = await HB.pomodoro.sounds.play((isFocus ? els.focusSound : els.breakSound).value, volume, isFocus ? 'triad' : 'double-bell');
    if (error) toast(error);
  }

  function notify(title, body) {
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body }); } catch {}
  }

  /* ---------------- Actions ---------------- */

  function selectedTask() {
    const task = settings().todos.find(item => String(item.id) === els.task.value);
    return task ? { id: String(task.id), title: String(task.text || 'Untitled task') } : null;
  }

  function startTimer() {
    if (engine.running) return;
    HB.pomodoro.sounds.unlock(); // browsers only allow audio after a user gesture
    engine.start(selectedTask());
    els.status.textContent = `Timer running · ${engine.mode}`;
  }

  function recordFocus(record) {
    HB.store.update(s => {
      s.settings.pomoHistory = [...s.settings.pomoHistory, { id: HB.dom.uid('pomo'), ...record }].slice(-HB.constants.POMO_HISTORY_LIMIT);
    });
    renderStats();
    HB.events.emit('pomo:change', getState());

    if (record.taskId) {
      const linked = settings().todos.find(t => String(t.id) === String(record.taskId) && !t.done);
      if (linked && HB.todosModel?.applyToggleDone) {
        toast(`Focus complete — "${linked.text}"`, {
          label: '✓ Mark Done',
          onClick: () => {
            const result = HB.todosModel.applyToggleDone(linked, true, HB.todosModel.todayISO());
            HB.store.update(s => {
              const idx = s.settings.todos.findIndex(t => t.id === linked.id);
              if (idx !== -1) s.settings.todos[idx] = result.nextTodo;
            }, ['todos']);
          }
        });
      }
    }
  }

  function getState() {
    return engine
      ? {
          running: engine.running,
          mode: engine.mode,
          inFocusSession: engine.inFocusSession,
          activeTaskId: engine.activeTask ? String(engine.activeTask.id) : ''
        }
      : { running: false, mode: MODE.FOCUS, inFocusSession: false, activeTaskId: '' };
  }

  function focusTask(taskId, { start = true } = {}) {
    if (!engine) return false;
    const idStr = String(taskId || '');
    if (engine.inFocusSession && engine.activeTask && String(engine.activeTask.id) !== idStr) {
      toast('Finish or reset the current focus session first.');
      return false;
    }
    const target = settings().todos.find(t => String(t.id) === idStr);
    if (!target) return false;

    if (engine.mode !== MODE.FOCUS && !engine.running) {
      engine.reset();
      persistProgress();
    }

    renderTaskOptions();
    els.task.value = idStr;
    HB.store.update(s => { s.settings.pomoSelectedTaskId = idStr; });
    renderControlState();
    if (start && !engine.running) startTimer();
    return true;
  }

  function onPhaseComplete({ message, title, kind }) {
    persistProgress();
    playAlarm(kind);
    notify(title, message);
    els.status.textContent = message;
    if (els.autoStart.checked) startTimer();
  }

  function init() {
    const root = byId('pomodoroStandalone');
    root.innerHTML = TEMPLATE;
    Object.assign(els, {
      display: byId('pomoDisplay'), cycle: byId('pomoCycleNote'), status: byId('pomoStatus'),
      task: byId('pomoTaskSelect'), taskHint: byId('pomoTaskHint'),
      focus: byId('pomoFocus'), break: byId('pomoBreak'), longBreak: byId('pomoLongBreak'), longEvery: byId('pomoLongEvery'),
      autoStart: byId('pomoAutoStart'), soundEnabled: byId('pomoSoundEnabled'),
      focusSound: byId('pomoFocusSound'), breakSound: byId('pomoBreakSound'), volume: byId('pomoVolume')
    });

    engine = HB.pomodoro.createEngine({ getConfig: config, mode: settings().pomoMode, cycleCompleted: settings().pomoCycleCompleted });
    engine.on('change', () => { render(); HB.events.emit('pomo:change', getState()); });
    engine.on('focusRecorded', recordFocus);
    engine.on('phase', onPhaseComplete);

    byId('pomoStart').onclick = startTimer;
    byId('pomoPause').onclick = () => { engine.pause(); els.status.textContent = 'Paused'; };
    byId('pomoReset').onclick = () => {
      engine.reset();
      persistProgress();
      els.status.textContent = 'Timer reset. Ready for a focus session.';
    };
    [els.focus, els.break, els.longBreak, els.longEvery, els.autoStart].forEach(el => el.addEventListener('change', persistTimerSettings));
    els.task.addEventListener('change', () => {
      HB.store.update(s => { s.settings.pomoSelectedTaskId = els.task.value; });
      renderControlState();
    });
    [els.soundEnabled, els.focusSound, els.breakSound].forEach(el => el.addEventListener('change', persistSoundSettings));
    els.volume.addEventListener('input', () => {
      byId('pomoVolumeValue').textContent = `${els.volume.value}%`;
      persistSoundSettings();
    });
    byId('btnTestFocusSound').onclick = () => playAlarm('focus', true);
    byId('btnTestBreakSound').onclick = () => playAlarm('break', true);

    // Mini-Todos feed the task picker.
    HB.store.on('todos', () => { renderTaskOptions(); renderStats(); });
    HB.events.on('store:replaced', () => {
      restoreTimerInputs();
      restoreSoundInputs();
      engine.restore({ mode: settings().pomoMode, cycleCompleted: settings().pomoCycleCompleted });
      renderTaskOptions();
      renderStats();
      els.status.textContent = 'Ready for a focus session.';
      render();
    });

    restoreTimerInputs();
    restoreSoundInputs();
    renderTaskOptions();
    renderStats();
    render();
  }

  HB.pomodoro.getState = getState;
  HB.pomodoro.focusTask = focusTask;
  HB.app.register('pomodoro', init);
})();
