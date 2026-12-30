/*
 * THE FIVE REPAIR PUZZLES. engineering.html picks one from the task the server sends and mounts it:
 *
 *   var unmount = Repairs[task.type](task, rootElement, done, store)
 *
 *   align     follow the red dot      steer the dot onto the paw print with three dials, and hold it there
 *   sequence  press the paw pads      watch the pads light up, repeat the pattern
 *   freq      match the purr          tune your wave until it lies on top of the cat's, and hold it
 *   wires     untangle the yarn       join five loose ends to the five right balls
 *   purge     clear the hairball      keep it between the lines while it tries to come up
 *
 * task.params come from the server (see newTask in server.js), which never needs to know how a puzzle looks.
 * store keeps progress by task id, so switching between two repairs or reconnecting does not lose anything.
 */
(function () {
  'use strict';
  var MATCH = 1200;                                        // ms to hold a match before it counts

  function mix(h, k) { return 'rgb(' + [1, 3, 5].map(function (o) { var v = parseInt(h.slice(o, o + 2), 16); return Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k); }).join(',') + ')'; }
  function memo(store, task, make) { return store[task.id] || (store[task.id] = make()); }
  function fit(cv, cx) {                                   // match the canvas to its box; false while it has no size yet
    var d = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return null;
    if (cv.width !== Math.round(W * d) || cv.height !== Math.round(H * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
    cx.setTransform(d, 0, 0, d, 0, 0);
    return { W: W, H: H };
  }
  function dials(root, st, names) {                        // three labelled sliders bound to st.v
    var rows = root.querySelector('#rows');
    names.forEach(function (name, i) {
      var row = document.createElement('div'), lab = document.createElement('span'), inp = document.createElement('input'), val = document.createElement('span');
      row.className = 'dialrow'; lab.textContent = name; val.className = 'val'; val.textContent = st.v[i];
      inp.type = 'range'; inp.min = 0; inp.max = 100; inp.step = 1; inp.value = st.v[i]; inp.className = 'alignSlider'; inp.setAttribute('data-dial', i);
      inp.addEventListener('input', function () { st.v[i] = Number(inp.value); val.textContent = inp.value; });
      row.appendChild(lab); row.appendChild(inp); row.appendChild(val); rows.appendChild(row);
    });
  }
  function matched(P, st) { return st.v.every(function (v, i) { return Math.abs(v - P.targets[i]) <= P.tolerance; }); }
  function paw(cx, x, y, r, col) {                         // a paw print, pads only
    cx.fillStyle = col; cx.beginPath(); cx.ellipse(x, y + r * 0.34, r * 0.52, r * 0.42, 0, 0, 7); cx.fill();
    [[-0.62, -0.12, -0.5], [-0.24, -0.56, -0.16], [0.24, -0.56, 0.16], [0.62, -0.12, 0.5]].forEach(function (t) { cx.beginPath(); cx.ellipse(x + t[0] * r, y + t[1] * r, r * 0.19, r * 0.27, t[2], 0, 7); cx.fill(); });
  }

  // ------------------------------------------------------------ follow the red dot
  // Each dial pushes the dot along its own direction. All three right puts it on the paw print; the further off they are, the more it blurs and jitters.
  function align(task, root, done, store) {
    var P = task.params, st = memo(store, task, function () { return { v: P.start.slice() }; }), lock = 0, trail = [], t0 = Date.now();
    root.innerHTML =
      '<p class="note">Turn the dials to bring the red dot onto the paw print, then hold it still. The dot gets sharper as you get closer.</p>' +
      '<div class="split"><canvas id="dotCv"></canvas><div class="ctl"><div id="rows"></div>' +
      '<div class="field-label"><span>How close</span><span class="v" id="resV">0%</span></div><div class="bar c3"><i id="resBar"></i></div>' +
      '<div class="lockmsg" id="lockMsg">&nbsp;</div></div></div>';
    dials(root, st, ['First dial', 'Second dial', 'Third dial']);
    var cv = root.querySelector('#dotCv'), cx = cv.getContext('2d'), rv = root.querySelector('#resV'), rb = root.querySelector('#resBar'), lm = root.querySelector('#lockMsg');
    var DIR = [-90, 30, 150].map(function (a) { return [Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)]; }), red = Look.get('dot') || '#ff3b2f';
    function off() { return st.v.map(function (v, i) { return v - P.targets[i]; }); }
    function draw() {
      var b = fit(cv, cx); if (!b) return;
      var e = off(), tot = (Math.abs(e[0]) + Math.abs(e[1]) + Math.abs(e[2])) / 3, s = Math.min(b.W, b.H * 1.6) / 2 / 95, t = (Date.now() - t0) / 1000, X = b.W / 2, Y = b.H / 2;
      var j = Math.min(5, tot * 0.12), x = X + (e[0] * DIR[0][0] + e[1] * DIR[1][0] + e[2] * DIR[2][0]) * s + Math.sin(t * 9.1) * j, y = Y + (e[0] * DIR[0][1] + e[1] * DIR[1][1] + e[2] * DIR[2][1]) * s * 0.62 + Math.cos(t * 7.3) * j;
      x = Math.max(12, Math.min(b.W - 12, x)); y = Math.max(12, Math.min(b.H - 12, y));
      cx.fillStyle = C('chart'); cx.fillRect(0, 0, b.W, b.H);
      cx.strokeStyle = C('grid', 0.22); cx.lineWidth = 1;                                 // floorboards
      for (var i = 1; i < 6; i++) { cx.beginPath(); cx.moveTo(0, b.H * i / 6); cx.lineTo(b.W, b.H * i / 6); cx.stroke(); }
      for (i = 0; i < 6; i++) for (var q = 0; q < 4; q++) { var bx = b.W * ((q + (i * 0.37) % 1) / 4); cx.beginPath(); cx.moveTo(bx, b.H * i / 6); cx.lineTo(bx, b.H * (i + 1) / 6); cx.stroke(); }
      paw(cx, X, Y, Math.min(b.H * 0.26, 34), C('us', lock ? 0.6 : 0.26));
      trail.push([x, y]); if (trail.length > 9) trail.shift();
      cx.strokeStyle = red; cx.lineCap = 'round';
      for (i = 1; i < trail.length; i++) { cx.globalAlpha = i / trail.length * 0.35; cx.lineWidth = 5 * i / trail.length; cx.beginPath(); cx.moveTo(trail[i - 1][0], trail[i - 1][1]); cx.lineTo(trail[i][0], trail[i][1]); cx.stroke(); }
      var r = 5 + tot * 0.32, g = cx.createRadialGradient(x, y, 0, x, y, r * 2.6);
      g.addColorStop(0, '#fff'); g.addColorStop(0.16, red); g.addColorStop(0.42, red); g.addColorStop(1, 'rgba(255,60,40,0)');
      cx.globalAlpha = Math.max(0.35, 1 - tot / 60); cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, r * 2.6, 0, 7); cx.fill(); cx.globalAlpha = 1;
    }
    var timer = setInterval(function () {
      var e = off(), res = Math.max(0, Math.round(100 - (Math.abs(e[0]) + Math.abs(e[1]) + Math.abs(e[2])) / 3 * 2.2));
      draw(); rv.textContent = res + '%'; rb.style.width = res + '%';
      if (matched(P, st)) { lock += 50; lm.textContent = 'Got it. Hold still...'; if (lock >= MATCH) { clearInterval(timer); done(); } }
      else { lock = 0; lm.innerHTML = '&nbsp;'; }
    }, 50);
    draw();
    return function () { clearInterval(timer); };
  }

  // ------------------------------------------------------------ press the paw pads
  function sequence(task, root, done) {
    var seq = task.params.seq, FREQ = [392, 494, 587, 740], pads = [], dots = [], timers = [], idx = 0, playing = false;
    root.innerHTML =
      '<p class="note">Watch which toes light up, then press them in the same order. A mistake shows you again. Keys 1 to 4 work too.</p>' +
      '<div class="pawwrap"><div class="paw" id="pads"></div><div class="pawside"><div class="dots" id="dots"></div><div id="seqStatus">&nbsp;</div></div></div>';
    var padsEl = root.querySelector('#pads'), dotsEl = root.querySelector('#dots'), stEl = root.querySelector('#seqStatus');
    FREQ.forEach(function (n, i) {
      var b = document.createElement('button'); b.className = 'pad p' + i; b.textContent = i + 1; b.setAttribute('data-i', i);
      b.addEventListener('click', function () { press(i); }); padsEl.appendChild(b); pads.push(b);
    });
    var big = document.createElement('button'); big.className = 'padmain'; big.id = 'replay'; big.textContent = 'Show me again'; padsEl.appendChild(big);
    seq.forEach(function () { var d = document.createElement('span'); dotsEl.appendChild(d); dots.push(d); });
    function status(t) { stEl.textContent = t; }
    function setDots(n) { dots.forEach(function (d, i) { d.className = i < n ? 'on' : ''; }); }
    function light(i, ms) { pads[i].classList.add('lit'); Sound.tone(FREQ[i], ms / 1000, 0, 'sine', 0.12); timers.push(setTimeout(function () { pads[i].classList.remove('lit'); }, ms)); }
    function play() {
      timers.forEach(clearTimeout); timers = []; pads.forEach(function (p) { p.classList.remove('lit'); });
      playing = true; idx = 0; setDots(0); status('Watch...');
      seq.forEach(function (s, k) { timers.push(setTimeout(function () { light(s, 420); }, 600 + k * 700)); });
      timers.push(setTimeout(function () { playing = false; status('Your turn'); }, 600 + seq.length * 700));
    }
    function press(i) {
      if (playing) return;
      light(i, 200);
      if (i === seq[idx]) { idx++; setDots(idx); if (idx === seq.length) { playing = true; done(); } }
      else { playing = true; idx = 0; setDots(0); status('Wrong toe. Watch again'); Sound.error(); timers.push(setTimeout(play, 900)); }
    }
    function key(e) { var i = '1234'.indexOf(e.key); if (i >= 0 && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) press(i); }
    window.addEventListener('keydown', key);
    big.addEventListener('click', function () { if (!playing) play(); });
    timers.push(setTimeout(play, 400));
    return function () { timers.forEach(clearTimeout); window.removeEventListener('keydown', key); };
  }

  // ------------------------------------------------------------ match the purr
  // The cat across from you cheers up as your purr gets closer to theirs.
  function freq(task, root, done, store) {
    var P = task.params, st = memo(store, task, function () { return { v: P.start.slice() }; }), lock = 0, face = '';
    var them = window.CrewUI && CrewUI.cat('bridge');
    root.innerHTML =
      '<p class="note">' + (them ? them.name + ' is upset. ' : '') + 'Match the purr: same number of humps, same height, lined up. Then hold it.</p>' +
      '<div class="split purr"><div class="them" id="them"></div><div class="wavebox"><div class="legend"><span><i class="lt"></i>Theirs</span><span><i class="ly"></i>Yours</span></div><canvas id="waveCv"></canvas></div><div class="ctl"><div id="rows"></div><div class="lockmsg" id="lockMsg">&nbsp;</div></div></div>';
    dials(root, st, ['Rumble', 'Loudness', 'Timing']);
    var cv = root.querySelector('#waveCv'), cx = cv.getContext('2d'), lm = root.querySelector('#lockMsg'), thEl = root.querySelector('#them');
    function wave(v, W, H, col, lw) {
      var cycles = 1 + v[0] / 100 * 5, amp = (0.12 + 0.78 * v[1] / 100) * H / 2, ph = v[2] / 100 * Math.PI * 2;
      cx.strokeStyle = col; cx.lineWidth = lw; cx.lineJoin = 'round'; cx.beginPath();
      for (var x = 0; x <= W; x += 2) { var y = H / 2 - amp * Math.sin(x / W * cycles * Math.PI * 2 + ph); if (x) cx.lineTo(x, y); else cx.moveTo(x, y); }
      cx.stroke();
    }
    function draw() {
      var b = fit(cv, cx); if (!b) return;
      cx.fillStyle = C('chart'); cx.fillRect(0, 0, b.W, b.H);
      cx.strokeStyle = C('grid', 0.3); cx.lineWidth = 1; cx.beginPath(); cx.moveTo(0, b.H / 2); cx.lineTo(b.W, b.H / 2); cx.stroke();
      wave(P.targets, b.W, b.H, C('info', 0.45), 9); wave(st.v, b.W, b.H, C('hot'), 2.5);
      var err = st.v.reduce(function (n, v, i) { return n + Math.abs(v - P.targets[i]); }, 0) / 3, f = matched(P, st) ? 'happy' : err < 10 ? 'kind' : err < 22 ? 'bored' : 'grumpy';
      if (them && f !== face) { face = f; thEl.innerHTML = Cats.draw(them.coat, 120, f); }
    }
    var timer = setInterval(function () {
      draw();
      if (matched(P, st)) { if (!lock) Sound.purr(1.2, 0.2); lock += 100; lm.textContent = 'That is the one. Hold it...'; if (lock >= MATCH) { clearInterval(timer); done(); } }
      else { lock = 0; lm.innerHTML = '&nbsp;'; }
    }, 100);
    draw();
    return function () { clearInterval(timer); };
  }

  // ------------------------------------------------------------ untangle the yarn
  // Pick a loose end on the left, then the ball it belongs to on the right. Colour, symbol and name all agree, so nobody has to rely on colour.
  function wires(task, root, done, store) {
    var P = task.params, n = P.n, WOOL = Look.get('wool'), SYM = ['\u25cf', '\u25b2', '\u25a0', '\u25c6', '\u2605'];
    var st = memo(store, task, function () { return { joined: {} }; });      // left index -> right index
    root.innerHTML =
      '<p class="note">Click a loose end on the left, then the ball it belongs to on the right. Pick the wrong ball and you drop the thread.</p>' +
      '<div class="wires"><div class="wcol" id="wl"></div><div id="wsvgBox"><svg id="wireSvg" preserveAspectRatio="none"></svg></div><div class="wcol right" id="wr"></div></div>' +
      '<div class="lockmsg" id="lockMsg">&nbsp;</div>';
    var wl = root.querySelector('#wl'), wr = root.querySelector('#wr'), svg = root.querySelector('#wireSvg'), box = root.querySelector('#wsvgBox'), lm = root.querySelector('#lockMsg');
    var L = [], R = [], sel = -1, finished = false, timers = [];
    function rnd(a) { var x = Math.sin(a * 127.1 + task.id * 31.7) * 43758.5; return x - Math.floor(x); }

    // a length of yarn: outline, colour, the twist in the ply, and a highlight
    function strand(d, c, w, dim) {
      function p(col, sw, more) { return '<path d="' + d + '" stroke="' + col + '" stroke-width="' + sw.toFixed(1) + '"' + (more || '') + '/>'; }
      return '<g opacity="' + (dim ? 0.28 : 1) + '" fill="none" stroke-linecap="round" stroke-linejoin="round">' + p(mix(c, -0.62), w + 3) + p(c, w) +
        p(mix(c, -0.3), w * 0.92, ' stroke-dasharray="1.5 4.5" stroke-linecap="butt"') + p(mix(c, 0.4), w * 0.24, ' stroke-dasharray="3 3" stroke-linecap="butt"') + '</g>';
    }
    function smooth(p) {                                   // a curve through a list of points
      var d = 'M' + p[0][0].toFixed(1) + ' ' + p[0][1].toFixed(1), k = 5, i;
      for (i = 0; i < p.length - 1; i++) {
        var a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c;
        d += ' C' + [b[0] + (c[0] - a[0]) / k, b[1] + (c[1] - a[1]) / k, c[0] - (e[0] - b[0]) / k, c[1] - (e[1] - b[1]) / k, c[0], c[1]].map(function (v) { return v.toFixed(1); }).join(' ');
      }
      return d;
    }
    function ball(c) {
      var h = WOOL[c][0], u = 'yb' + task.id + '_' + c, a = '', i;
      for (i = -3; i <= 3; i++) a += '<path d="M-24 ' + (i * 7 - 6) + ' Q0 ' + (i * 7 + 10) + ' 24 ' + (i * 7 - 6) + '"/>';
      return '<svg class="yball" viewBox="-24 -24 48 48"><defs><radialGradient id="' + u + '" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="' + mix(h, 0.3) + '"/><stop offset=".55" stop-color="' + h + '"/><stop offset="1" stop-color="' + mix(h, -0.5) + '"/></radialGradient><clipPath id="' + u + 'c"><circle r="21"/></clipPath></defs>' +
        '<circle r="21" fill="url(#' + u + ')" stroke="' + mix(h, -0.62) + '" stroke-width="1.5"/><g clip-path="url(#' + u + 'c)" fill="none" stroke="' + mix(h, -0.42) + '" stroke-width="1.7" stroke-linecap="round" opacity=".85">' + a +
        '<path stroke="' + h + '" stroke-width="9" d="M-14 -24 Q10 -6 2 24"/><path d="M-17 -24 Q5 -6 -4 24"/><path d="M-12 -24 Q11 -6 2.5 24"/><path d="M-8 -24 Q16 -6 8 24"/></g></svg>';
    }
    function term(i, right) {
      var b = document.createElement('button'), c = right ? P.order[i] : i;
      b.className = 'wterm'; b.style.color = WOOL[c][0]; b.setAttribute('data-wire', c); b.setAttribute('data-side', right ? 'R' : 'L');
      b.innerHTML = '<span class="sym">' + SYM[c] + '</span><span class="wn">' + WOOL[c][1] + '</span>' + (right ? ball(c) : '');
      return b;
    }
    for (var i = 0; i < n; i++) (function (i) {
      var l = term(i, false), r = term(i, true);
      l.addEventListener('click', function () { if (finished || st.joined[i] !== undefined) return; sel = sel === i ? -1 : i; refresh(); });
      r.addEventListener('click', function () {
        if (finished || sel < 0) return;
        for (var k in st.joined) if (st.joined[k] === i) return;             // that ball already has its end
        if (P.order[i] === sel) {
          st.joined[sel] = i; sel = -1; Sound.tone(660, 0.1, 0, 'sine', 0.1); refresh();
          if (Object.keys(st.joined).length === n) { finished = true; lm.textContent = 'All untangled'; timers.push(setTimeout(done, 450)); }
        } else {
          Sound.error(); r.classList.remove('bad'); void r.offsetWidth; r.classList.add('bad');
          lm.textContent = 'Wrong ball. You dropped the thread'; timers.push(setTimeout(function () { lm.innerHTML = '&nbsp;'; }, 1200));
          sel = -1; refresh();
        }
      });
      wl.appendChild(l); wr.appendChild(r); L.push(l); R.push(r);
    })(i);

    // Loose strands wander into the knot in the middle. A strand that has found its ball runs clean.
    function refresh() {
      var used = {}, H = box.clientHeight, W = box.clientWidth, top = '', html = '', bt = box.getBoundingClientRect().top, w = Math.max(5, Math.min(9, H / 22)), k;
      if (!H || !W) return;
      for (k in st.joined) used[st.joined[k]] = 1;
      L.forEach(function (b, i) { b.classList.toggle('sel', sel === i); b.classList.toggle('done', st.joined[i] !== undefined); });
      R.forEach(function (b, i) { b.classList.toggle('done', !!used[i]); });
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      function mid(b) { return b.getBoundingClientRect().top - bt + b.offsetHeight / 2; }
      L.forEach(function (li, j) {
        var y1 = mid(li), c = WOOL[j][0], y2, p, a, q, k;
        if (st.joined[j] !== undefined) { y2 = mid(R[st.joined[j]]); html += strand('M0 ' + y1 + ' C ' + W * 0.42 + ' ' + (y1 + 10) + ' ' + W * 0.58 + ' ' + (y2 + 10) + ' ' + (W + 14) + ' ' + y2, c, w); return; }
        p = [[0, y1], [W * 0.13, y1 + (rnd(j) - 0.5) * 10]];
        for (k = 0; k < 9; k++) { a = rnd(j + 9) * 6.28 + k * (2.1 + rnd(j * 7 + k) * 0.9); q = 0.45 + 0.55 * rnd(j * 13 + k); p.push([W * 0.5 + Math.cos(a) * W * 0.2 * q, H * 0.5 + Math.sin(a) * (H * 0.46 - w) * q]); }
        p.push([W * (0.7 + rnd(j + 40) * 0.08), H * (0.12 + 0.76 * rnd(j + 50))]);
        var one = strand(smooth(p), c, w, sel >= 0 && sel !== j);
        if (sel === j) top = one; else html += one;
      });
      R.forEach(function (ri, i) {                           // the end hanging off each ball that is still waiting
        if (used[i]) return;
        var y = mid(ri), s = rnd(i + 70) - 0.5;
        html += strand(smooth([[W + 14, y], [W * 0.95, y + 5], [W * 0.905, y + s * 16], [W * 0.88, y - s * 10]]), WOOL[P.order[i]][0], w, sel >= 0);
      });
      svg.innerHTML = html + top;
    }
    timers.push(setTimeout(refresh, 30));
    window.addEventListener('resize', refresh);
    return function () { timers.forEach(clearTimeout); window.removeEventListener('resize', refresh); };
  }

  // ------------------------------------------------------------ clear the hairball
  // It keeps coming up. Hold HACK to push it back down and keep it between the lines for a few seconds in a row.
  function purge(task, root, done, store) {
    var P = task.params, st = memo(store, task, function () { return { p: 78, t: 0, held: 0, over: 0 }; }), fur = '', i, note = 0;
    function wob(k) { var x = Math.sin(k * 78.233) * 43758.5; return x - Math.floor(x); }
    for (i = 0; i < 90; i++) {                             // short scruffy hairs, all over the place
      var a = wob(i) * 6.28, r = Math.sqrt(wob(i + 200)) * 21, len = 5 + wob(i + 400) * 9, d = a + (wob(i + 600) - 0.5) * 2.6, x = Math.cos(a) * r, y = Math.sin(a) * r * 0.82;
      fur += 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + ' q' + (Math.cos(d + 0.7) * len * 0.6).toFixed(1) + ' ' + (Math.sin(d + 0.7) * len * 0.6).toFixed(1) + ' ' + (Math.cos(d) * len).toFixed(1) + ' ' + (Math.sin(d) * len * 0.85).toFixed(1);
    }
    root.innerHTML =
      '<p class="note">It keeps coming up. Hold HACK (or the space bar) to push it back down. Keep it between the lines for ' + P.hold + ' seconds in a row. If it gets out, you start again.</p>' +
      '<div class="purge"><div class="pipe" id="gauge"><div class="band" id="band"></div><div class="hair" id="fill"><svg viewBox="-30 -30 60 60"><ellipse rx="21" ry="17" fill="#5e4d3c"/><path d="' + fur + '" fill="none" stroke="#2f261e" stroke-width="2.6" stroke-linecap="round"/><path d="' + fur + '" fill="none" stroke="#7d6850" stroke-width="1.7" stroke-linecap="round" transform="rotate(75)"/><path d="' + fur + '" fill="none" stroke="#bfa888" stroke-width=".8" stroke-linecap="round" transform="rotate(200) scale(.94)"/></svg></div></div>' +
      '<button class="ventbtn" id="vent">HACK<small>hold</small></button></div>' +
      '<div class="field-label"><span>Settling</span><span class="v" id="holdV">0.0s</span></div><div class="bar c3"><i id="holdBar"></i></div>' +
      '<div class="lockmsg" id="lockMsg">&nbsp;</div>';
    var band = root.querySelector('#band'), hair = root.querySelector('#fill'), vent = root.querySelector('#vent'), lm = root.querySelector('#lockMsg'), hv = root.querySelector('#holdV'), hb = root.querySelector('#holdBar'), venting = false, DT = 0.05;
    band.style.left = P.band[0] + '%'; band.style.width = (P.band[1] - P.band[0]) + '%';
    function setVent(v) { if (v && !venting) Sound.tone(110, 0.16, 0, 'sawtooth', 0.07); venting = v; vent.classList.toggle('on', v); }
    vent.addEventListener('pointerdown', function (e) { e.preventDefault(); try { vent.setPointerCapture(e.pointerId); } catch (x) {} setVent(true); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { vent.addEventListener(n, function () { setVent(false); }); });
    function kd(e) { if (e.code === 'Space' && e.target.tagName !== 'INPUT') { e.preventDefault(); if (!e.repeat) setVent(true); } }
    function ku(e) { if (e.code === 'Space') setVent(false); }
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    function stop() { clearInterval(timer); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); }
    var timer = setInterval(function () {
      st.t += DT;
      var rise = P.rise * (1 + 0.45 * Math.sin(st.t * 1.9 + P.seed) * Math.sin(st.t * 0.7 + P.seed * 0.37));
      st.p = Math.max(0, Math.min(100, st.p + (rise - (venting ? P.vent : 0)) * DT));
      var good = st.p >= P.band[0] && st.p <= P.band[1];
      if (st.p >= 100) { st.held = 0; st.p = 88; st.over++; note = 1.6; lm.textContent = 'It got out. Starting again'; Sound.error(); }
      else st.held = good ? st.held + DT : 0;
      if (note > 0 && (note -= DT) <= 0) lm.innerHTML = '&nbsp;';
      hair.style.left = st.p + '%'; hair.firstChild.style.transform = 'rotate(' + (st.p * 7).toFixed(0) + 'deg)'; hair.classList.toggle('hot', st.p > P.band[1]); band.classList.toggle('good', good);
      hv.textContent = st.held.toFixed(1) + 's'; hb.style.width = Math.min(100, st.held / P.hold * 100) + '%';
      if (st.held >= P.hold) { stop(); done(); }
    }, DT * 1000);
    return stop;
  }

  window.Repairs = { align: align, sequence: sequence, freq: freq, wires: wires, purge: purge };
})();
