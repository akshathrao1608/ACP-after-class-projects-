// Shared synthesised sound effects (Web Audio API; no audio files needed).
// Usage: Sfx.play('pop'). A mute toggle is added to the site header automatically.
window.Sfx = (() => {
  'use strict';
  const KEY = 'arcadeshelf.muted';
  let ac = null, master = null;
  let muted = false;
  try { muted = localStorage.getItem(KEY) === '1'; } catch (e) { /* ignore */ }

  function ctx() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ac = new AC();
      master = ac.createGain();
      master.gain.value = 0.35;
      master.connect(ac.destination);
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }

  // One shaped oscillator note.
  function tone({ type = 'sine', f = 440, f2 = null, dur = 0.12, vol = 0.5, delay = 0, attack = 0.005 }) {
    const a = ctx(); if (!a) return;
    const t = a.currentTime + delay;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  // Short filtered noise burst (gunshots, impacts).
  function noise({ dur = 0.15, vol = 0.5, freq = 1200, q = 0.8, delay = 0, type = 'bandpass' }) {
    const a = ctx(); if (!a) return;
    const t = a.currentTime + delay;
    const len = Math.ceil(a.sampleRate * dur);
    const buf = a.createBuffer(1, len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const src = a.createBufferSource(); src.buffer = buf;
    const filt = a.createBiquadFilter(); filt.type = type; filt.frequency.value = freq; filt.Q.value = q;
    const g = a.createGain(); g.gain.value = vol;
    src.connect(filt); filt.connect(g); g.connect(master);
    src.start(t);
  }

  const SOUNDS = {
    click: () => tone({ type: 'triangle', f: 660, f2: 440, dur: 0.06, vol: 0.3 }),
    pop: () => tone({ type: 'sine', f: 520 + Math.random() * 120, f2: 900, dur: 0.08, vol: 0.35 }),
    buy: () => { tone({ type: 'triangle', f: 660, dur: 0.07, vol: 0.3 }); tone({ type: 'triangle', f: 990, dur: 0.1, vol: 0.3, delay: 0.06 }); },
    coin: () => { tone({ type: 'square', f: 988, dur: 0.06, vol: 0.15 }); tone({ type: 'square', f: 1319, dur: 0.2, vol: 0.15, delay: 0.06 }); },
    move: () => tone({ type: 'triangle', f: 300, dur: 0.03, vol: 0.12 }),
    rotate: () => tone({ type: 'triangle', f: 420, dur: 0.035, vol: 0.12 }),
    lock: () => noise({ dur: 0.06, vol: 0.35, freq: 400, q: 1 }),
    harddrop: () => { noise({ dur: 0.09, vol: 0.5, freq: 250, q: 1 }); tone({ type: 'sine', f: 120, f2: 60, dur: 0.1, vol: 0.4 }); },
    hold: () => tone({ type: 'sine', f: 500, f2: 700, dur: 0.07, vol: 0.2 }),
    clear: () => [523, 659, 784].forEach((f, i) => tone({ type: 'triangle', f, dur: 0.15, vol: 0.25, delay: i * 0.04 })),
    quad: () => [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'square', f, dur: 0.2, vol: 0.14, delay: i * 0.05 })),
    chessMove: () => noise({ dur: 0.05, vol: 0.6, freq: 900, q: 2 }),
    chessCapture: () => { noise({ dur: 0.07, vol: 0.7, freq: 600, q: 2 }); noise({ dur: 0.05, vol: 0.4, freq: 1400, q: 3, delay: 0.03 }); },
    check: () => tone({ type: 'square', f: 880, dur: 0.12, vol: 0.12 }),
    shoot: () => { noise({ dur: 0.12, vol: 0.55, freq: 1800, q: 0.6 }); tone({ type: 'sawtooth', f: 180, f2: 50, dur: 0.1, vol: 0.25 }); },
    reload: () => { noise({ dur: 0.04, vol: 0.3, freq: 3000, q: 4 }); noise({ dur: 0.05, vol: 0.3, freq: 2200, q: 4, delay: 0.35 }); },
    hit: () => tone({ type: 'square', f: 1400, dur: 0.04, vol: 0.12 }),
    kill: () => { tone({ type: 'square', f: 1200, dur: 0.05, vol: 0.15 }); tone({ type: 'square', f: 1600, dur: 0.08, vol: 0.15, delay: 0.05 }); },
    hurt: () => tone({ type: 'sawtooth', f: 220, f2: 110, dur: 0.15, vol: 0.25 }),
    enemyShot: () => noise({ dur: 0.1, vol: 0.25, freq: 900, q: 0.7 }),
    jump: () => tone({ type: 'sine', f: 300, f2: 500, dur: 0.1, vol: 0.12 }),
    bounce: () => tone({ type: 'sine', f: 440, dur: 0.05, vol: 0.2 }),
    brick: () => tone({ type: 'square', f: 660 + Math.random() * 300, dur: 0.06, vol: 0.12 }),
    power: () => [440, 660, 880].forEach((f, i) => tone({ type: 'triangle', f, dur: 0.1, vol: 0.2, delay: i * 0.05 })),
    lose: () => [392, 330, 262, 196].forEach((f, i) => tone({ type: 'triangle', f, dur: 0.22, vol: 0.25, delay: i * 0.14 })),
    win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ type: 'triangle', f, dur: 0.25, vol: 0.25, delay: i * 0.1 })),
    eat: () => tone({ type: 'sine', f: 600, f2: 1000, dur: 0.07, vol: 0.25 }),
    good: () => { tone({ type: 'triangle', f: 784, dur: 0.1, vol: 0.25 }); tone({ type: 'triangle', f: 1175, dur: 0.2, vol: 0.25, delay: 0.08 }); },
    bad: () => tone({ type: 'sawtooth', f: 200, f2: 140, dur: 0.25, vol: 0.18 }),
    tick: () => tone({ type: 'sine', f: 1000, dur: 0.03, vol: 0.12 }),
    key: () => tone({ type: 'triangle', f: 500, dur: 0.025, vol: 0.08 }),
    flip: () => tone({ type: 'sine', f: 700, dur: 0.05, vol: 0.12 }),
    attack: () => { noise({ dur: 0.2, vol: 0.2, freq: 300, q: 0.5 }); tone({ type: 'square', f: 196, dur: 0.12, vol: 0.08 }); },
  };

  function play(name) {
    if (muted || !SOUNDS[name]) return;
    try { SOUNDS[name](); } catch (e) { /* audio is optional */ }
  }

  function setMuted(m) {
    muted = m;
    try { localStorage.setItem(KEY, m ? '1' : '0'); } catch (e) { /* ignore */ }
    const b = document.getElementById('muteBtn');
    if (b) { b.textContent = m ? '🔇 Sound off' : '🔊 Sound on'; b.setAttribute('aria-pressed', String(m)); }
  }

  // Inject the mute toggle into the header nav.
  document.addEventListener('DOMContentLoaded', () => {
    const nav = document.querySelector('.site-nav');
    if (!nav || document.getElementById('muteBtn')) return;
    const b = document.createElement('button');
    b.id = 'muteBtn'; b.className = 'mute-btn'; b.type = 'button';
    b.addEventListener('click', () => { setMuted(!muted); if (!muted) play('click'); });
    nav.prepend(b);
    setMuted(muted);
  });

  return { play, setMuted, get muted() { return muted; } };
})();
