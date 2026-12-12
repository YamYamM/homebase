/*
 * pomodoro/controller.js — DOM-free Pomodoro service owning the engine, persistence,
 * alarms, and public HB.pomodoro API (getState, focusTask, start, pause, reset).
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const { clamp, toast, uid } = HB.dom;
  const MODE = HB.constants.POMO_MODE;
  const settings = () => HB.store.state.settings;

  HB.pomodoro = HB.pomodoro || {};

  const whole = (value, fallback) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Math.floor(Number(value)) : fallback);
  const minutes = (value, fallback, max) => clamp(whole(value, fallback), 1, max);

  function getConfig() {
    const s = settings();
    return {
      focus: minutes(s.pomoFocus, 25, 180),
      break: minutes(s.pomoBreak, 5, 60),
      longBreak: minutes(s.pomoLongBreak, 15, 90),
      longEvery: clamp(whole(s.pomoLongEvery, 4), 2, 8)
    };
  }

  let engine = null;

  function ensureEngine() {
    if (engine) return engine;
    const s = settings();
    engine = HB.pomodoro.createEngine({
      getConfig,
      mode: s.pomoMode,
      cycleCompleted: s.pomoCycleCompleted
    });
    engine.on('state', () => HB.events.emit('pomo:change', getState()));
    engine.on('focusRecorded', recordFocus);
    engine.on('phase', onPhaseComplete);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) engine.sync();
    });
    window.addEventListener('focus', () => engine.sync());
    return engine;
  }

  function persistProgress() {
    const eng = ensureEngine();
    HB.store.update(s => {
      s.settings.pomoMode = eng.mode;
      s.settings.pomoCycleCompleted = eng.cycleCompleted;
    });
  }

  function selectedTask() {
    const id = String(settings().pomoSelectedTaskId || '');
    const task = settings().todos.find(item => String(item.id) === id);
    return task ? { id: String(task.id), title: String(task.text || 'Untitled task') } : null;
  }

  function notify(title, body) {
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body }); } catch {}
  }

  async function playAlarm(kind, forceTest = false) {
    const s = settings();
    const volume = Number.isFinite(Number(s.pomoVolume)) ? clamp(Number(s.pomoVolume), 0, 100) : 65;
    if ((s.pomoSoundEnabled === false && !forceTest) || volume <= 0) {
      if (volume <= 0 && forceTest) toast('Alarm volume is set to 0%.');
      return;
    }
    const isFocus = kind === 'focus';
    const soundName = isFocus ? (s.pomoFocusSound || 'triad') : (s.pomoBreakSound || 'double-bell');
    const error = await HB.pomodoro.sounds.play(soundName, volume, isFocus ? 'triad' : 'double-bell');
    if (error) toast(error);
  }

  function recordFocus(record) {
    HB.store.update(s => {
      s.settings.pomoHistory = [...s.settings.pomoHistory, { id: uid('pomo'), ...record }]
        .slice(-HB.constants.POMO_HISTORY_LIMIT);
    }, ['pomo']);

    if (record.taskId) {
      const linked = settings().todos.find(t => String(t.id) === String(record.taskId) && !t.done);
      if (linked) {
        toast(`Focus complete — "${linked.text}"`, {
          label: '✓ Mark Done',
          onClick: async () => {
            if (!HB.todos) await HB.tools.load('todos');
            HB.events.emit('todo:complete', linked.id);
          }
        });
      }
    }
  }

  function onPhaseComplete({ message, title, kind }) {
    persistProgress();
    playAlarm(kind);
    notify(title, message);
    HB.events.emit('pomo:status', message);
    if (settings().pomoAutoStart) start();
  }

  function getState() {
    if (!engine) return { running: false, mode: MODE.FOCUS, inFocusSession: false, activeTaskId: '' };
    return {
      running: engine.running,
      mode: engine.mode,
      inFocusSession: engine.inFocusSession,
      activeTaskId: engine.activeTask ? String(engine.activeTask.id) : ''
    };
  }

  function start() {
    const eng = ensureEngine();
    if (eng.running) return;
    HB.pomodoro.sounds.unlock();
    eng.start(selectedTask());
    HB.events.emit('pomo:status', `Timer running · ${eng.mode}`);
  }

  function pause() {
    const eng = ensureEngine();
    eng.pause();
    HB.events.emit('pomo:status', 'Paused');
  }

  function reset() {
    const eng = ensureEngine();
    eng.reset();
    persistProgress();
    HB.events.emit('pomo:status', 'Timer reset.');
  }

  function focusTask(taskId, { start: autoStart = true } = {}) {
    const eng = ensureEngine();
    const idStr = String(taskId || '');
    if (eng.inFocusSession && eng.activeTask && String(eng.activeTask.id) !== idStr) {
      toast('Finish or reset the current focus session first.');
      return false;
    }
    const target = settings().todos.find(t => String(t.id) === idStr);
    if (!target) return false;

    if (eng.mode !== MODE.FOCUS && !eng.running) {
      eng.reset();
      persistProgress();
    }

    HB.store.update(s => { s.settings.pomoSelectedTaskId = idStr; });
    HB.events.emit('pomo:taskSelected', idStr);
    if (autoStart && !eng.running) start();
    return true;
  }

  function updateTimerSettings({ focus, breakMin, longBreak, longEvery, autoStart, selectedTaskId }) {
    const eng = ensureEngine();
    HB.store.update(s => {
      s.settings.pomoFocus = minutes(focus, 25, 180);
      s.settings.pomoBreak = minutes(breakMin, 5, 60);
      s.settings.pomoLongBreak = minutes(longBreak, 15, 90);
      s.settings.pomoLongEvery = clamp(whole(longEvery, 4), 2, 8);
      s.settings.pomoAutoStart = !!autoStart;
      if (selectedTaskId !== undefined) s.settings.pomoSelectedTaskId = String(selectedTaskId);
      s.settings.pomoCycleCompleted = eng.cycleCompleted;
    });
    eng.syncDuration();
  }

  function updateSoundSettings({ enabled, focusSound, breakSound, volume }) {
    HB.store.update(s => {
      s.settings.pomoSoundEnabled = !!enabled;
      s.settings.pomoFocusSound = focusSound;
      s.settings.pomoBreakSound = breakSound;
      s.settings.pomoVolume = clamp(Number(volume) || 0, 0, 100);
    });
  }

  function setSelectedTaskId(id) {
    HB.store.update(s => { s.settings.pomoSelectedTaskId = String(id || ''); });
  }

  function restoreFromStore() {
    const eng = ensureEngine();
    const s = settings();
    eng.restore({ mode: s.pomoMode, cycleCompleted: s.pomoCycleCompleted });
  }

  HB.pomodoro.controller = {
    ensureEngine,
    getConfig,
    getState,
    start,
    pause,
    reset,
    focusTask,
    playAlarm,
    updateTimerSettings,
    updateSoundSettings,
    setSelectedTaskId,
    restoreFromStore
  };
  HB.pomodoro.getState = getState;
  HB.pomodoro.focusTask = focusTask;
})();
