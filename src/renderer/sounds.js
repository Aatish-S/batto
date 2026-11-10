/* Synthesized alert sounds (no audio files needed). */
(function (global) {
  let ctx = null;
  const ac = () => (ctx = ctx || new (window.AudioContext || window.webkitAudioContext)());

  function tone(freq, start, dur, { type = 'sine', vol = 0.5, slideTo = null } = {}) {
    const c = ac();
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, c.currentTime + start);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + start + dur);
    g.gain.setValueAtTime(0.0001, c.currentTime + start);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), c.currentTime + start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
    o.connect(g).connect(c.destination);
    o.start(c.currentTime + start);
    o.stop(c.currentTime + start + dur + 0.05);
  }

  const SOUNDS = {
    chime: (v) => {
      tone(880, 0, 0.5, { vol: v * 0.5 });
      tone(1318.5, 0.14, 0.7, { vol: v * 0.45 });
    },
    beep: (v) => {
      tone(1000, 0, 0.12, { type: 'square', vol: v * 0.18 });
      tone(1000, 0.2, 0.12, { type: 'square', vol: v * 0.18 });
    },
    alert: (v) => {
      [0, 0.22, 0.44].forEach((t, i) => tone(1046 - i * 180, t, 0.18, { type: 'triangle', vol: v * 0.55 }));
    },
    soft: (v) => {
      tone(523.25, 0, 0.9, { vol: v * 0.35 });
      tone(659.25, 0.08, 0.9, { vol: v * 0.25 });
    },
    rise: (v) => {
      tone(440, 0, 0.45, { vol: v * 0.4, slideTo: 990 });
    },
  };

  function play(type, volume = 0.6) {
    try {
      const c = ac();
      if (c.state === 'suspended') c.resume();
      (SOUNDS[type] || SOUNDS.chime)(Math.max(0, Math.min(1, volume)));
    } catch (e) {
      console.warn('sound failed', e);
    }
  }

  global.BattoSounds = { play, names: Object.keys(SOUNDS) };
})(window);
