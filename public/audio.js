/*
 * Tiny WebAudio helper + screen effects shared by all stations. No audio files.
 * Browsers only allow sound after a click or keypress, so the first interaction
 * on each station "unlocks" it; until then everything here is silently skipped.
 *
 *   Sound.tone(freq, seconds, delay, wave, volume)
 *   Sound.alarm() / Sound.success() / Sound.error()
 *   Sound.context()   the shared AudioContext (null if the browser has none); the music engine plays through it
 *   Sound.swipe() / torpedo() / warn() / thud() / boom()   combat sounds
 *   Sound.far(v, big) / cannon(big) / charge(secs) / blast() / dread() / fanfare() / jump(v) / radio(size, role)   fleet battle
 *   Fx.rumble(v)   shake only, v 0..1: something huge happened nearby
 *   Fx.hit(m)   shake + red flash + alarm (a soft chime instead when m.calm: free play)
 *   Fx.shield()   softer shake + blue flash (a hit the shields absorbed)
 */
(function () {
  var ctx = null;

  function unlock() {
    try {
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
      }
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) {}
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, unlock, { passive: true });
  });
  unlock();   // create the context now: a kiosk browser started with the autoplay flag runs it straight away, otherwise it waits (suspended) for the first click

  // Sound effects make the music duck for a moment so a klaxon or a hit always cuts through.
  function duck(depth, secs) { try { if (window.Music && window.Music.duck) window.Music.duck(depth, secs); } catch (e) {} }

  function tone(freq, dur, delay, wave, vol) {
    try {
      if (!ctx || ctx.state !== 'running') return;
      var t0 = ctx.currentTime + (delay || 0);
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = wave || 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol || 0.1, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    } catch (e) {}
  }

  // a tone whose pitch glides from f0 to f1: swipes, torpedo launches, explosions
  function sweep(f0, f1, dur, wave, vol, delay) {
    try {
      if (!ctx || ctx.state !== 'running') return;
      var t0 = ctx.currentTime + (delay || 0);
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = wave || 'sawtooth';
      o.frequency.setValueAtTime(f0, t0);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol || 0.08, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    } catch (e) {}
  }

  // a burst of filtered noise: distant explosions, the big gun, wreckage
  var noiseBuf = null;
  function rumble(dur, f0, f1, vol, delay, q) {
    try {
      if (!ctx || ctx.state !== 'running') return;
      if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      var t0 = ctx.currentTime + (delay || 0), n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      n.buffer = noiseBuf; n.loop = true; f.type = 'lowpass'; f.Q.value = q || 0.7;
      f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      n.connect(f); f.connect(g); g.connect(ctx.destination);
      n.start(t0, Math.random()); n.stop(t0 + dur + 0.05);
    } catch (e) {}
  }
  var lastFar = 0, lastRadio = 0;

  window.Sound = {
    // ---- fleet battle
    far: function (v, big) {                       // somebody else's explosion: quieter and duller the further away it is
      var n = Date.now(); if (n - lastFar < 90) return; lastFar = n;
      rumble(big ? 1.7 : 1.0, 160 + 700 * v, 50, (big ? 0.2 : 0.13) * v); sweep(70 + 60 * v, 28, big ? 1.4 : 0.8, 'sine', 0.13 * v);
    },
    charge: function (secs) {                      // the main gun winding up
      var s = Math.min(secs || 9, 10);
      sweep(46, 190, s, 'sawtooth', 0.03); sweep(92, 760, s, 'sine', 0.022); sweep(93.5, 772, s, 'sine', 0.018);
    },
    cannon: function (big) {
      duck(0.25, big ? 2 : 1.1);
      rumble(big ? 3 : 1.6, big ? 5200 : 3400, 60, big ? 0.42 : 0.24, 0, 1.2); sweep(420, 30, big ? 1.9 : 1.1, 'sawtooth', big ? 0.2 : 0.11); sweep(110, 24, big ? 2.4 : 1.4, 'sine', 0.24);
    },
    blast: function () {
      duck(0.2, 2.6);
      rumble(3.6, 4200, 40, 0.4); rumble(2.2, 900, 40, 0.3, 0.35); sweep(150, 22, 2.8, 'sine', 0.3); sweep(320, 26, 1.6, 'sawtooth', 0.12);
    },
    dread: function () {                           // something enormous arrives: three low horns that do not agree with each other
      duck(0.2, 4.2);
      [[36.7, 0], [38.9, 0.05], [55, 0.1], [73.4, 0.02]].forEach(function (p) { sweep(p[0] * 1.02, p[0] * 0.94, 3.6, 'sawtooth', 0.1, p[1]); });
      rumble(4, 700, 60, 0.3); [[34.6, 0], [51.9, 0.05]].forEach(function (p) { sweep(p[0], p[0] * 0.9, 3.2, 'sawtooth', 0.09, 2.1 + p[1]); });
    },
    fanfare: function () { [392, 523, 659, 784].forEach(function (f, i) { tone(f, i === 3 ? 0.7 : 0.2, i * 0.13, 'triangle', 0.1); tone(f / 2, i === 3 ? 0.7 : 0.2, i * 0.13, 'sawtooth', 0.025); }); },
    jump: function (v) { v = v || 1; sweep(120, 1500, 0.7, 'sine', 0.09 * v); rumble(0.9, 300, 5000, 0.07 * v, 0.1); sweep(1500, 90, 0.5, 'triangle', 0.06 * v, 0.7); },
    // a captain keys the radio: a click of static and a small "mrrp" pitched to the size of the cat
    radio: function (size, role) {
      var n = Date.now(); if (n - lastRadio < 500) return; lastRadio = n;
      var f = 520 / Math.pow(size || 1, 1.8), growl = role === 'wingman' || role === 'line', loud = role === 'line' ? 1.5 : role === 'skittish' ? 0.5 : 1;
      rumble(0.05, 5200, 3000, 0.035); rumble(0.05, 4200, 2600, 0.02, 0.42);
      if (growl) { sweep(f * 0.5, f * 0.42, 0.34, 'sawtooth', 0.02 * loud, 0.06); sweep(f * 0.98, f * 0.8, 0.3, 'triangle', 0.03 * loud, 0.06); }
      else { sweep(f * 0.8, f * 1.3, 0.16, 'triangle', 0.045 * loud, 0.05); sweep(f * 1.3, f * 1.02, 0.18, 'triangle', 0.04 * loud, 0.2); }
    },
    tone: tone,
    sweep: sweep,
    // a purr: 26 beats a second, louder breathing in than out. The sound of something being fixed
    purr: function (secs, vol) {
      try {
        if (!ctx || ctx.state !== 'running') return;
        secs = secs || 1.5; vol = vol || 0.3;
        var t0 = ctx.currentTime, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), i, n = Math.max(1, Math.round(secs / 0.75)), d = secs / n;
        o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 520; f.Q.value = 1.2; g.gain.setValueAtTime(0.0001, t0);
        for (i = 0; i < n; i++) {                       // breath by breath
          var a = t0 + i * d, v = vol * (i % 2 ? 0.6 : 1);
          o.frequency.setValueAtTime(i % 2 ? 23 : 27, a);
          g.gain.linearRampToValueAtTime(v, a + d * 0.35); g.gain.linearRampToValueAtTime(v * 0.25, a + d * 0.95);
        }
        g.gain.linearRampToValueAtTime(0.0001, t0 + secs + 0.1);
        o.connect(f); f.connect(g); g.connect(ctx.destination); o.start(t0); o.stop(t0 + secs + 0.15);
        for (i = 0; i < n; i++) rumble(d, 900, 300, vol * 0.12, i * d);
      } catch (e) {}
    },
    swipe: function () { sweep(1800, 380, 0.28, 'sawtooth', 0.06); },
    torpedo: function () { sweep(180, 720, 0.45, 'sine', 0.12); tone(90, 0.3, 0, 'sine', 0.1); },
    warn: function () { tone(1040, 0.09, 0, 'square', 0.06); tone(1040, 0.09, 0.16, 'square', 0.06); },
    thud: function () { duck(0.7, 0.3); sweep(140, 45, 0.35, 'sine', 0.2); },
    boom: function () { duck(0.5, 1.1); sweep(260, 40, 0.9, 'sawtooth', 0.12); sweep(90, 30, 1.1, 'sine', 0.18); },
    context: function () { return ctx; },
    alarm: function () {
      duck(0.45, 1.3);
      for (var i = 0; i < 3; i++) {
        tone(880, 0.2, i * 0.45, 'square', 0.07);
        tone(620, 0.2, i * 0.45 + 0.22, 'square', 0.07);
      }
    },
    success: function () {
      tone(660, 0.12, 0, 'sine', 0.1);
      tone(880, 0.12, 0.12, 'sine', 0.1);
      tone(1320, 0.25, 0.24, 'sine', 0.1);
    },
    error: function () { tone(160, 0.3, 0, 'sawtooth', 0.09); }
  };

  window.Fx = {
    rumble: function (v) {
      var shell = document.querySelector('.deck'); if (!shell) return;
      var cls = v > 0.55 ? 'shake' : 'shake-soft';
      shell.classList.remove('shake', 'shake-soft'); void document.body.offsetWidth; shell.classList.add(cls);
      setTimeout(function () { shell.classList.remove(cls); }, cls === 'shake' ? 1000 : 700);
    },
    hit: function (m) {
      if (m && m.calm) { window.Sound.warn(); return; }   // a practice fault in free play: a chime, no shake and no klaxon
      var shell = document.querySelector('.deck');
      document.body.classList.remove('hit');
      if (shell) shell.classList.remove('shake');
      void document.body.offsetWidth;            // restart the animations
      document.body.classList.add('hit');
      if (shell) shell.classList.add('shake');
      setTimeout(function () {
        document.body.classList.remove('hit');
        if (shell) shell.classList.remove('shake');
      }, 1000);
      window.Sound.alarm();
    },
    shield: function () {
      var shell = document.querySelector('.deck');
      document.body.classList.remove('shieldhit');
      if (shell) shell.classList.remove('shake-soft');
      void document.body.offsetWidth;
      document.body.classList.add('shieldhit');
      if (shell) shell.classList.add('shake-soft');
      setTimeout(function () {
        document.body.classList.remove('shieldhit');
        if (shell) shell.classList.remove('shake-soft');
      }, 700);
      window.Sound.thud();
    }
  };
})();
