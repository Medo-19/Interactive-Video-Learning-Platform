/* Simple audio feedback, synthesised with the Web Audio API (no sound files needed).
   Sounds: 'checkpoint' (quiz appears), 'correct', 'wrong', 'finish'. */
(function (IVL) {
  'use strict';

  let ctx = null;

  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  /** One short note with a soft attack and decay. */
  function note(freq, start, length, type = 'sine', volume = 0.16) {
    const c = audio();
    if (!c) return;
    const t0 = c.currentTime + start;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
    osc.connect(gain).connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + length + 0.05);
  }

  const Sound = {
    muted: false,

    /** Browsers only allow audio after the user has interacted with the page. */
    unlock() {
      try { audio(); } catch (e) { /* audio not available */ }
    },

    play(name) {
      if (this.muted) return;
      try {
        switch (name) {
          case 'checkpoint': // gentle two-note "ding"
            note(880, 0, 0.22, 'sine', 0.12);
            note(1318.5, 0.1, 0.3, 'sine', 0.09);
            break;
          case 'correct': // rising major arpeggio
            [523.25, 659.25, 783.99].forEach((f, i) => note(f, i * 0.08, 0.32, 'triangle', 0.17));
            break;
          case 'wrong': // low, soft "bonk"
            note(233, 0, 0.16, 'square', 0.05);
            note(174.6, 0.13, 0.3, 'square', 0.05);
            break;
          case 'finish': // small fanfare
            [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => note(f, i * 0.11, 0.42, 'triangle', 0.15));
            note(1046.5, 0.5, 0.6, 'sine', 0.08);
            break;
          default:
        }
      } catch (e) { /* ignore audio errors */ }
    },
  };

  IVL.Sound = Sound;
})(window.IVL);
