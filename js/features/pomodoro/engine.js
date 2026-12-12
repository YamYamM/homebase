/*
 * pomodoro/engine.js — the Pomodoro timer as a small state machine. No DOM, no storage.
 *
 *   const engine = HB.pomodoro.createEngine({ getConfig, mode, cycleCompleted });
 *   engine.on('tick', fn)            1-second countdown tick only
 *   engine.on('state', fn)           lifecycle/mode/task change (start, pause, reset, phase, sync, restore)
 *   engine.on('change', fn)          any state or tick change
 *   engine.on('focusRecorded', fn)   a focus session finished: receives the session record
 *   engine.on('phase', fn)           a phase finished: receives { completedMode, mode, message, title, kind }
 *
 * getConfig() must return { focus, break, longBreak, longEvery } (minutes / count).
 */
(function () {
  const HB = (window.HB = window.HB || {});
  const MODE = HB.constants.POMO_MODE;

  HB.pomodoro = HB.pomodoro || {};

  HB.pomodoro.createEngine = function createEngine({ getConfig, mode = MODE.FOCUS, cycleCompleted = 0 }) {
    const listeners = {};
    const on = (event, fn) => {
      if (!listeners[event]) listeners[event] = new Set();
      listeners[event].add(fn);
      return () => listeners[event].delete(fn);
    };
    const emit = (event, payload) => {
      const bucket = listeners[event];
      if (!bucket) return;
      [...bucket].forEach(fn => fn(payload));
    };

    let currentMode = Object.values(MODE).includes(mode) ? mode : MODE.FOCUS;
    let cycle = Math.max(0, Number(cycleCompleted) || 0);
    let unsubTick = null;
    let endsAt = null;
    let focusStartedAt = null;
    let sessionSeconds = 0;
    let activeTask = null;

    const durationSeconds = m => {
      const cfg = getConfig();
      return 60 * (m === MODE.LONG_BREAK ? cfg.longBreak : m === MODE.BREAK ? cfg.break : cfg.focus);
    };
    let remaining = durationSeconds(currentMode);

    function stopTimer() {
      if (unsubTick) {
        unsubTick();
        unsubTick = null;
      }
      endsAt = null;
    }

    function emitState() {
      emit('state');
      emit('change');
    }

    function start(task = null) {
      if (unsubTick) return;
      if (currentMode === MODE.FOCUS && !focusStartedAt) {
        focusStartedAt = Date.now();
        sessionSeconds = durationSeconds(MODE.FOCUS);
        activeTask = task;
      }
      endsAt = Date.now() + remaining * 1000;
      unsubTick = HB.worker
        ? HB.worker.onTick(tick)
        : (() => { const id = setInterval(tick, 1000); return () => clearInterval(id); })();
      emitState();
    }

    function pause() {
      if (endsAt !== null) {
        remaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      }
      stopTimer();
      emitState();
    }

    function reset() {
      stopTimer();
      currentMode = MODE.FOCUS;
      focusStartedAt = null;
      sessionSeconds = 0;
      activeTask = null;
      remaining = durationSeconds(MODE.FOCUS);
      emitState();
    }

    /** Call after the user edits durations: an idle timer picks up the new length. */
    function syncDuration() {
      if (!unsubTick && !focusStartedAt) remaining = durationSeconds(currentMode);
      emitState();
    }

    /** Reconcile remaining time immediately (e.g. when a backgrounded tab regains focus). */
    function sync() {
      if (unsubTick) tick();
    }

    /** Restore engine state after a full backup import. */
    function restore({ mode: nextMode = MODE.FOCUS, cycleCompleted: nextCycle = 0 } = {}) {
      stopTimer();
      currentMode = Object.values(MODE).includes(nextMode) ? nextMode : MODE.FOCUS;
      cycle = Math.max(0, Number(nextCycle) || 0);
      focusStartedAt = null;
      sessionSeconds = 0;
      activeTask = null;
      remaining = durationSeconds(currentMode);
      emitState();
    }

    function tick() {
      if (endsAt === null) return;
      const nextRemaining = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      if (nextRemaining > 0) {
        if (nextRemaining !== remaining) {
          remaining = nextRemaining;
          emit('tick');
          emit('change');
        }
        return;
      }

      remaining = 0;
      stopTimer();
      const completedMode = currentMode;
      let message, title, kind;

      if (completedMode === MODE.FOCUS) {
        const seconds = sessionSeconds || durationSeconds(MODE.FOCUS);
        emit('focusRecorded', {
          completedAt: Date.now(),
          startedAt: focusStartedAt || Date.now() - seconds * 1000,
          durationSeconds: seconds,
          taskId: activeTask ? activeTask.id : '',
          taskTitle: activeTask ? activeTask.title : 'Unlinked focus session'
        });
        focusStartedAt = null;
        sessionSeconds = 0;
        activeTask = null;

        cycle += 1;
        currentMode = cycle >= getConfig().longEvery ? MODE.LONG_BREAK : MODE.BREAK;
        message = currentMode === MODE.LONG_BREAK ? 'Focus complete — long break time!' : 'Focus complete — short break time!';
        title = 'Focus complete';
        kind = 'focus';
      } else {
        const wasLong = completedMode === MODE.LONG_BREAK;
        currentMode = MODE.FOCUS;
        if (wasLong) cycle = 0;
        message = wasLong ? 'Long break complete — ready for a new cycle.' : 'Break complete — ready to focus.';
        title = wasLong ? 'Long break complete' : 'Break complete';
        kind = 'break';
      }

      remaining = durationSeconds(currentMode);
      emit('phase', { completedMode, mode: currentMode, message, title, kind });
      emitState();
    }

    return {
      on, start, pause, reset, syncDuration, sync, restore,
      get mode() { return currentMode; },
      get remaining() { return remaining; },
      get running() { return unsubTick !== null; },
      get cycleCompleted() { return cycle; },
      get inFocusSession() { return currentMode === MODE.FOCUS && focusStartedAt !== null; },
      get activeTask() { return activeTask; }
    };
  };
})();
