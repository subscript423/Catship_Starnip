/*
 * THE PAW. When a cat is running a station, this is what you see working the controls.
 *
 *   var arm = Paws.arm(container, coat)      an arm that lives in a container (the page, or the viewer's repair window). coat() returns the cat's coat
 *     arm.slap(what, then)                   reach for something, tap it, call then() on contact
 *     arm.hold(what, down)                   go there and stay there, pressed down or not
 *     arm.home()                             let go and go back out of sight
 *   "what" is an element, a point {x, y} in window pixels, or a function that returns either.
 *
 *   var stop = Paws.play(task, root, arm, clock)
 *     works one of the repair puzzles in repairs.js, finishing when the server said it would: task.cat = { s: start, e: end } in ship's time,
 *     clock() is ship's time now. It moves the real dials and presses the real pads, so taking over halfway carries on from there.
 */
(function () {
  'use strict';
  function mix(h, k) { return 'rgb(' + [1, 3, 5].map(function (o) { var v = parseInt(h.slice(o, o + 2), 16); return Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k); }).join(',') + ')'; }

  function arm(box, coat) {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), shown = '', raf = 0, last = 0, goal = null, down = 0, gone = true, queue = [], leave = 0, k = 1;
    var p = { x: 0, y: 0 }, b = { x: 0, y: 0 }, press = 0, parts, sh = 0;
    svg.setAttribute('class', 'arm'); svg.style.display = 'none'; box.appendChild(svg);

    function dress() {
      var c = coat() || { fur: '#555b66', patt: 'solid' }, f = c.fur, key = f + c.patt + c.size + (c.socks ? 1 : 0), dark = mix(f, -0.42), line = mix(f, -0.72), mitt = c.patt === 'tux' || c.socks ? '#f1eee8' : c.patt === 'tortie' ? '#c8702c' : f;
      if (key === shown) return;
      shown = key; k = (c.long ? 1.1 : 1) * (c.size || 1);
      svg.innerHTML = '<g class="sh" fill="none" stroke="#000" stroke-linecap="round" opacity=".28"><path stroke-width="44"/></g>' +
        '<g fill="none" stroke-linecap="round"><path stroke="' + line + '" stroke-width="45"/><path stroke="' + f + '" stroke-width="40"/><path stroke="' + mix(f, 0.16) + '" stroke-width="13" opacity=".55"/>' +
        '<path stroke="' + (c.patt === 'tortie' ? '#c8702c' : dark) + '" stroke-width="40" stroke-linecap="butt" stroke-dasharray="' + (c.patt === 'tortie' ? '34 61' : '6 19') + '" opacity="' + (c.patt === 'tabby' || c.patt === 'tortie' ? 0.85 : 0) + '"/></g>' +
        '<g class="mitt"><path d="M-24 34 C-30 8 -27 -20 0 -24 C27 -20 30 8 24 34 Z" fill="' + mitt + '" stroke="' + line + '" stroke-width="2.6"/><path d="M-25 30 C-14 37 14 37 25 30 L25 40 L-25 40 Z" fill="' + mitt + '"/>' +
        '<g fill="none" stroke="' + (mitt === '#f1eee8' ? '#9b9486' : line) + '" stroke-width="2.4" stroke-linecap="round"><path d="M-12 -20 C-13 -13 -13 -8 -11.5 -3"/><path d="M0 -23 C-1 -15 -1 -10 0 -4"/><path d="M12 -20 C13 -13 13 -8 11.5 -3"/></g></g>';
      parts = { sh: svg.childNodes[0], paths: svg.querySelectorAll('g:nth-of-type(2) > path'), mitt: svg.querySelector('.mitt') };
    }
    function where(w) {                                    // window pixels to the container's own
      if (typeof w === 'function') w = w();
      if (!w) return null;
      if (w.getBoundingClientRect) { var e = w.getBoundingClientRect(); if (!e.width) return null; w = { x: e.left + e.width / 2, y: e.top + e.height * 0.55 }; }
      var r = svg.getBoundingClientRect(), s = r.width / (svg.clientWidth || r.width || 1) || 1;
      return { x: (w.x - r.left) / s, y: (w.y - r.top) / s };
    }
    // It reaches in from whichever is nearer, the bottom or the right. The shoulder slides along the outside of those two edges and never comes in:
    // one number says where it is, less than nothing along the bottom (counted from the corner), more than nothing up the right-hand side.
    function root(t) { var W = svg.clientWidth, H = svg.clientHeight; return H - t.y < (W - t.x) * 1.15 ? Math.min(0, t.x + (W * 0.62 - t.x) * 0.3 - W) : Math.max(0, H - t.y - (H * 0.8 - t.y) * 0.45); }
    function shoulder() { var W = svg.clientWidth, H = svg.clientHeight; if (sh < 0) { b.x = W + sh; b.y = H + 70; } else { b.x = W + 70; b.y = H - sh; } }
    function draw() {
      var dx = p.x - b.x, dy = p.y - b.y, L = Math.hypot(dx, dy) || 1, bend = Math.min(70, L * 0.16), mx = (p.x + b.x) / 2 - dy / L * bend, my = (p.y + b.y) / 2 + dx / L * bend;
      var ex = p.x - mx, ey = p.y - my, eL = Math.hypot(ex, ey) || 1, s = k * (1 - 0.07 * press), d = 'M' + b.x.toFixed(1) + ' ' + b.y.toFixed(1) + ' Q' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' + (p.x - ex / eL * 26 * s).toFixed(1) + ' ' + (p.y - ey / eL * 26 * s).toFixed(1);
      Array.prototype.forEach.call(parts.paths, function (q) { q.setAttribute('d', d); });
      parts.sh.firstChild.setAttribute('d', d + ' L' + p.x.toFixed(1) + ' ' + p.y.toFixed(1));
      parts.sh.setAttribute('transform', 'translate(' + (9 - 6 * press) + ' ' + (13 - 9 * press) + ')');
      parts.mitt.setAttribute('transform', 'translate(' + p.x.toFixed(1) + ' ' + p.y.toFixed(1) + ') rotate(' + (Math.atan2(ex, -ey) * 180 / Math.PI).toFixed(1) + ') scale(' + s.toFixed(3) + ')');
    }
    function frame(t) {
      raf = requestAnimationFrame(frame);
      var dt = Math.min(0.05, (t - last) / 1000 || 0.016), to, q = queue[0]; last = t;
      to = q ? where(q.w) : goal ? where(goal) : null;
      if (q && !to) { queue.shift(); if (q.then) q.then(); return; }        // the thing it was reaching for is gone
      if (!to) {                                                            // nothing to do: pull back out of sight
        if (!leave) leave = t + 420;
        if (t > leave) { p.x += (b.x - p.x) * (1 - Math.exp(-dt * 7)); p.y += (b.y - p.y) * (1 - Math.exp(-dt * 7)); if (Math.hypot(p.x - b.x, p.y - b.y) < 30) { cancelAnimationFrame(raf); raf = 0; gone = true; svg.style.display = 'none'; return; } }
        press += (0 - press) * 0.3; draw(); return;
      }
      leave = 0;
      if (gone) { gone = false; sh = root(to); shoulder(); p.x = b.x; p.y = b.y; }
      sh += (root(to) - sh) * (1 - Math.exp(-dt * 7)); shoulder();
      var hang = q && !q.hit ? -10 : 0;                                     // hover a little above before the tap
      p.x += (to.x - p.x) * (1 - Math.exp(-dt * 13)); p.y += (to.y + hang - p.y) * (1 - Math.exp(-dt * 13));
      if (q) {
        q.age = (q.age || 0) + dt;
        if (!q.hit && (Math.hypot(to.x - p.x, to.y + hang - p.y) < 9 || q.age > 0.6)) { q.hit = t; mark(q.w); if (q.then) q.then(); }
        else if (q.hit && t - q.hit > 130) queue.shift();
        press += ((q.hit ? 1 : 0) - press) * 0.5;
      } else press += (down - press) * 0.4;
      draw();
    }
    function mark(w) { if (typeof w === 'function') w = w(); if (w && w.classList) { w.classList.add('pawed'); setTimeout(function () { w.classList.remove('pawed'); }, 170); } }
    function wake() { dress(); svg.style.display = ''; if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
    return {
      slap: function (w, then) { if (queue.length > 3) queue.splice(1, queue.length - 3); queue.push({ w: w, then: then }); wake(); },
      hold: function (w, d) { goal = w; down = d ? 1 : 0; wake(); },
      home: function () { goal = null; down = 0; },
      drop: function () { goal = null; queue = []; down = 0; }
    };
  }

  // ------------------------------------------------------------ playing the puzzles
  function play(task, root, A, clock) {
    var P = task.params, s = Math.max(clock(), task.cat.s), e = task.cat.e, over = false, timer = 0, step;
    var seed = task.id * 97 + 13;
    function rnd() { seed = (seed * 16807 + 11) % 2147483647; return seed / 2147483647; }
    function ease(u) { u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * (3 - 2 * u); }
    function all(q) { return Array.prototype.slice.call(root.querySelectorAll(q)); }

    // two of them are three dials: turn each one too far, come back, settle. The last one lands with time to hold it still
    function dials() {
      var inp = all('.alignSlider'), from = inp.map(function (i) { return Number(i.value); }), order = [0, 1, 2].sort(function () { return rnd() - 0.5; });
      var T = Math.max(1.5, e - 1.5 - s), look = T > 7 ? 1.1 : 0.1, each = (T - look) / 3, w = [], past = [];
      order.forEach(function (d, i) { w[d] = s + look + i * each; past[d] = (P.targets[d] >= from[d] ? 1 : -1) * (5 + rnd() * 8); });
      function at(d, t) {
        var u = (t - w[d]) / (each * 0.94), a = from[d], g = P.targets[d], o = Math.max(0, Math.min(100, g + past[d]));
        return u <= 0 ? a : u < 0.5 ? a + (o - a) * ease(u / 0.5) : u < 0.6 ? o : u < 0.84 ? o + (g - o) * 1.25 * ease((u - 0.6) / 0.24) : u < 1 ? g - (o - g) * 0.25 * (1 - ease((u - 0.84) / 0.16)) : g;
      }
      return function (t) {
        var busy = -1;
        inp.forEach(function (el, d) {
          var v = Math.round(at(d, t));
          if (Number(el.value) !== v) { el.value = v; el.dispatchEvent(new Event('input')); }
          if (t >= w[d] - 0.35 && t < w[d] + each) busy = d;
        });
        if (busy >= 0) A.hold(function () { return thumb(inp[busy]); }, t >= w[busy]); else if (t > s + look + each * 3) A.hold(function () { return thumb(inp[order[2]]); }, false);
      };
    }

    // watch the toes, then press them back. With time to spare it gets one wrong first
    function sequence() {
      var pads = all('.pad'), st = root.querySelector('#seqStatus'), slip = e - s > 13.8, errAt = 1 + Math.floor(rnd() * 3), next = 0;
      return function (t) {
        var lit = root.querySelector('.pad.lit'), n = all('#dots .on').length;
        if (st.textContent !== 'Your turn') { next = t + 0.45; A.hold(lit || pads[1], false); return; }
        if (t < next || (!slip && t < e - 0.6 - (P.seq.length - n) * 0.62 && n === 0)) return;
        var i = P.seq[n];
        if (slip && n === errAt) { slip = false; i = (i + 1 + Math.floor(rnd() * 3)) % 4; }
        next = t + 0.6;
        A.slap(pads[i], function () { if (!over) pads[i].click(); });
      };
    }

    // one end, one ball, five times. With time to spare it drops a thread
    function wires() {
      var L = {}, R = {}, acts = [], todo, wrong = e - s > 11.5, n = 0;
      all('.wterm').forEach(function (b) { (b.getAttribute('data-side') === 'L' ? L : R)[b.getAttribute('data-wire')] = b; });
      todo = Object.keys(L).filter(function (c) { return !L[c].classList.contains('done'); }).sort(function () { return rnd() - 0.5; });
      todo.forEach(function (c, i) {
        acts.push(L[c]);
        if (wrong && i === 1 && todo.length > 3) { acts.push(R[todo[3]]); acts.push(L[c]); }
        acts.push(R[c]);
      });
      var t0 = s + (e - s > 8 ? 1.2 : 0.1), gap = Math.max(0.22, (e - 0.75 - t0) / acts.length);
      return function (t) {
        if (n >= acts.length) { A.home(); return; }
        if (t < t0 + gap * n) { A.hold(acts[n], false); return; }
        var el = acts[n++];
        A.slap(el, function () { if (!over) el.click(); });
      };
    }

    // play with it for a while, then remember what it is for
    function purge() {
      var vent = root.querySelector('#vent'), hair = root.querySelector('#fill'), on = false;
      function set(v) {
        if (v === on) return;
        on = v; A.hold(vent, v);
        vent.dispatchEvent(new PointerEvent(v ? 'pointerdown' : 'pointerup', { bubbles: true, cancelable: true, pointerId: 1 }));
      }
      A.hold(vent, false);
      return function (t) {
        var p = parseFloat(hair.style.left) || 78, sure = t > e - 8.2;
        if (!on && p > (sure ? 55 : 91)) set(true); else if (on && p < (sure ? 45 : 68)) set(false);
      };
    }

    step = { align: dials, freq: dials, sequence: sequence, wires: wires, purge: purge }[task.type]();
    timer = setInterval(function () { if (!root.isConnected) { stop(); return; } step(clock()); }, 50);
    function stop() { if (over) return; over = true; clearInterval(timer); var v = root.querySelector('#vent'); if (v) v.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 })); A.drop(); }
    return stop;
  }

  function thumb(inp) {                                    // where the knob of a slider is, in window pixels
    var r = inp.getBoundingClientRect(), lo = Number(inp.min) || 0, hi = Number(inp.max) || 100;
    return { x: r.left + 11 + (r.width - 22) * (Number(inp.value) - lo) / (hi - lo), y: r.top + r.height / 2 + 6 };
  }

  window.Paws = { arm: arm, play: play, thumb: thumb };
})();
