/**
 * Lightweight Web Audio API Synthesizer for LexiQuest Game Effects
 * Zero external audio assets required; toggleable mute.
 */
window.SoundFX = (function () {
  let ctx = null;
  let muted = localStorage.getItem("lq_muted") === "1";

  function ensureCtx() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, duration, type = "sine", gainVal = 0.12, delay = 0) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      localStorage.setItem("lq_muted", muted ? "1" : "0");
      return muted;
    },
    click() {
      tone(520, 0.06, "triangle", 0.07);
    },
    correct(combo = 1) {
      const boost = Math.min(combo, 6) * 35;
      tone(523.25 + boost, 0.11, "triangle", 0.12, 0);
      tone(659.25 + boost, 0.14, "triangle", 0.13, 0.07);
      if (combo >= 3) {
        tone(783.99 + boost, 0.18, "sine", 0.13, 0.14);
      }
    },
    wrong() {
      tone(220, 0.14, "sawtooth", 0.07, 0);
      tone(175, 0.2, "sawtooth", 0.06, 0.11);
    },
    victory() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => tone(f, 0.22, "triangle", 0.13, idx * 0.09));
    },
  };
})();
