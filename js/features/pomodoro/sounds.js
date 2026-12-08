/* pomodoro/sounds.js — synthesized alarm tones (Web Audio). No audio files needed. */
(function () {
  const HB = window.HB;
  HB.pomodoro = HB.pomodoro || {};

  // Each note: [frequency Hz, start offset s, duration s, waveform, relative loudness, add overtone]
  const PATTERNS = {
    triad: [[523.25, 0, .34, 'sine', 1, true], [659.25, .19, .34, 'sine', .95, true], [783.99, .38, .48, 'sine', .95, true]],
    digital: [[740, 0, .13, 'square', .58], [740, .17, .13, 'square', .58], [988, .34, .22, 'square', .58]],
    'soft-bell': [[587.33, 0, .62, 'triangle', .9, true], [783.99, .36, .72, 'sine', .8, true]],
    'double-bell': [[880, 0, .48, 'sine', 1, true], [659.25, .34, .62, 'sine', .9, true]],
    ascending: [[392, 0, .24, 'triangle', .85, true], [523.25, .16, .24, 'triangle', .9, true], [659.25, .32, .42, 'triangle', 1, true]],
    'low-chime': [[440, 0, .72, 'sine', 1, true], [523.25, .42, .78, 'sine', .72, true]]
  };

  let context = null;

  /** Create/resume the AudioContext. Call from a user gesture (e.g. the Start button) to unlock audio. */
  function unlock() {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try {
      if (!context) context = new Ctor();
      if (context.state === 'suspended') context.resume().catch(() => {});
      return context;
    } catch {
      return null;
    }
  }

  function tone(ctx, frequency, startAt, duration, peak, waveform, overtone) {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(frequency, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, peak), startAt + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    oscillator.connect(gain); gain.connect(ctx.destination);
    oscillator.start(startAt); oscillator.stop(startAt + duration + 0.025);

    if (overtone) {
      const partial = ctx.createOscillator();
      const partialGain = ctx.createGain();
      partial.type = 'sine';
      partial.frequency.setValueAtTime(frequency * 2.76, startAt);
      partialGain.gain.setValueAtTime(0.0001, startAt);
      partialGain.gain.exponentialRampToValueAtTime(Math.max(0.001, peak * 0.19), startAt + 0.014);
      partialGain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration * 0.72);
      partial.connect(partialGain); partialGain.connect(ctx.destination);
      partial.start(startAt); partial.stop(startAt + duration * 0.72 + 0.025);
    }
  }

  function schedule(ctx, pattern, volume) {
    const start = ctx.currentTime + 0.035;
    const level = Math.max(0.001, volume / 100) * 0.19;
    pattern.forEach(([freq, offset, duration, wave = 'sine', loudness = 1, overtone = false]) =>
      tone(ctx, freq, start + offset, duration, level * loudness, wave, !!overtone));
  }

  /**
   * Play a named pattern. `fallback` is used when the name is unknown.
   * Resolves with null on success, or a user-facing error message.
   */
  async function play(name, volume, fallback) {
    const ctx = unlock();
    if (!ctx) return 'This browser does not support Web Audio alarms.';
    const pattern = PATTERNS[name] || PATTERNS[fallback] || PATTERNS.triad;
    try {
      if (ctx.state === 'suspended') await ctx.resume();
      schedule(ctx, pattern, volume);
      return null;
    } catch {
      return 'Could not start audio. Press Start once to enable sound.';
    }
  }

  HB.pomodoro.sounds = { unlock, play };
})();
