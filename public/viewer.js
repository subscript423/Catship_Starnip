/*
 * Main viewer: a passive forward viewscreen. Nobody plays it; it never sends anything except "hello".
 *
 * It listens to the same feed as every other station and turns the 2D simulation into a first-person view out of the bow:
 *   - stars on a sphere (so turning really turns the sky), plus speed streaks that follow the throttle
 *   - planets, stations, wrecks, beacons, nebulae, asteroids and rifts that grow as you approach (only ones the crew has discovered)
 *   - hounds, terriers and mastiffs as low-poly ships in perspective; swipes, torpedoes, shield flashes and explosions
 *   - an automatic aft camera when the only thing to look at is behind us
 *   - scan / dock / search overlays, edge markers for things off to the side, and a status frame
 *
 *   - in the fleet battle: every ship in the line, crossfire, the dreadnought, captains on the comms, and relay cameras that
 *     cut to other ships when something big happens and nothing is about to hit us
 *
 * Keys: M music, S sound effects, H hide the status frame (pure viewscreen), C relay cameras on / off (fleet battle), F fullscreen.
 */
(function () {
  'use strict';

  var PI = Math.PI, D2R = PI / 180, FOV = 78, CAMH = 12, NEAR = 4;
  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function norm360(a) { return ((a % 360) + 360) % 360; }
  function angDiff(a, b) { return ((b - a + 540) % 360) - 180; }
  function bearing(ax, ay, bx, by) { return norm360(Math.atan2(bx - ax, -(by - ay)) / D2R); }
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(str) { var h = 2166136261; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function fmt(s) { s = Math.max(0, Math.round(s)); return ('0' + Math.floor(s / 60)).slice(-2) + ':' + ('0' + (s % 60)).slice(-2); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function setText(el, txt) { if (el._t !== txt) { el._t = txt; el.textContent = txt; } }
  function setCls(el, cls) { if (el._c !== cls) { el._c = cls; el.className = cls; } }

  // ------------------------------------------------------------------ canvas
  var cv = $('scene'), g = cv.getContext('2d');
  var HF = 'px ' + Look.get('font');
  var W = 1280, H = 720, CX = 640, CY = 338, CY0 = 338, F = 760, vignette = null, scan = null, capW = 1280;
  function resize() {
    var w = window.innerWidth || 1280, h = window.innerHeight || 720, sc = Math.min(1, capW / w);   // render at most capW wide (1280 unless a fleet battle finds the machine has room to spare): old machines stay smooth
    W = Math.max(320, Math.round(w * sc)); H = Math.max(180, Math.round(h * sc));
    cv.width = W; cv.height = H;
    CX = W / 2; CY = CY0 = H * 0.47; F = (W / 2) / Math.tan(FOV / 2 * D2R);
    vignette = document.createElement('canvas'); vignette.width = W; vignette.height = H;
    var v = vignette.getContext('2d'), gr = v.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.56);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.62)');
    v.fillStyle = gr; v.fillRect(0, 0, W, H);
    scan = document.createElement('canvas'); scan.width = 4; scan.height = 3;
    var s = scan.getContext('2d'); s.fillStyle = 'rgba(0,0,0,0.13)'; s.fillRect(0, 2, 4, 1);
  }
  window.addEventListener('resize', resize);

  // ------------------------------------------------------------------ low-poly models (indexed vertices, flat shaded)
  function Mdl() { this.v = []; this.f = []; this.glows = []; }
  Mdl.prototype.vert = function (x, y, z) { this.v.push(x, y, z); return this.v.length / 3 - 1; };
  Mdl.prototype.face = function (col, idx, em) { this.f.push({ i: idx, c: col, em: em || 0 }); };
  Mdl.prototype.poly = function (col, pts, em) { var self = this; this.face(col, pts.map(function (p) { return self.vert(p[0], p[1], p[2]); }), em); };
  Mdl.prototype.box = function (cx, cy, cz, hx, hy, hz, col, ry, rz, em) {
    var self = this, base = this.v.length / 3, cyw = Math.cos(ry || 0), syw = Math.sin(ry || 0), czr = Math.cos(rz || 0), szr = Math.sin(rz || 0);
    for (var i = 0; i < 8; i++) {
      var x = (i & 4 ? 1 : -1) * hx, y = (i & 2 ? 1 : -1) * hy, z = (i & 1 ? 1 : -1) * hz, t;
      t = x * czr - y * szr; y = x * szr + y * czr; x = t;               // roll
      t = x * cyw + z * syw; z = -x * syw + z * cyw; x = t;                // yaw
      self.vert(cx + x, cy + y, cz + z);
    }
    [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]].forEach(function (q) { self.face(col, q.map(function (k) { return base + k; }), em); });
  };
  Mdl.prototype.prism = function (pts, y0, y1, col, colTop, em) {   // pts: [x,z] outline; faces: top, bottom, sides
    var self = this, n = pts.length, lo = [], hi = [];
    pts.forEach(function (p) { lo.push(self.vert(p[0], y0, p[1])); hi.push(self.vert(p[0], y1, p[1])); });
    this.face(colTop || col, hi, em); this.face(col, lo, 0);
    for (var i = 0; i < n; i++) { var j = (i + 1) % n; this.face(col, [lo[i], lo[j], hi[j], hi[i]], 0); }
  };
  Mdl.prototype.cone = function (ax, ay, az, bx, by, bz, rad, n, col) {   // apex a, circular base centred b in the x-z plane
    var self = this, apex = this.vert(ax, ay, az), ring = [];
    for (var i = 0; i < n; i++) { var a = i / n * PI * 2; ring.push(self.vert(bx + Math.cos(a) * rad, by, bz + Math.sin(a) * rad)); }
    for (var k = 0; k < n; k++) this.face(col, [apex, ring[k], ring[(k + 1) % n]], 0);
    this.face(col, ring, 0);
  };

  function mkRock(seed) {
    var m = new Mdl(), r = rng(seed), t = (1 + Math.sqrt(5)) / 2, v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    var ids = v.map(function (p) { var l = Math.hypot(p[0], p[1], p[2]), s = 0.55 + r() * 0.5; return m.vert(p[0] / l * s, p[1] / l * s, p[2] / l * s); });
    [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
      .forEach(function (f, i) { var tone = 92 + Math.floor(r() * 30); m.face([tone + 10, tone, tone - 14], f.map(function (k) { return ids[k]; })); });
    return m;
  }
  var ROCKS = [mkRock(11), mkRock(22), mkRock(33), mkRock(44)];
  var SHIP_SCALE = { hound: 21, terrier: 14, mastiff: 26, drone: 13, battleship: 47, cruiser: 34, destroyer: 23, corvette: 15, tender: 30, hospital: 34, gunship: 15 };
  var FM = window.FleetModels(Mdl), MODELS = { hound: FM.hound(), terrier: FM.terrier(), mastiff: FM.mastiff(), drone: FM.toy() },
    STATION = FM.station(), THING = { opener: FM.can(), post: FM.post(), curiosity: FM.wreck(), box: FM.carton(), 'dot-mirror': FM.mirror(), 'dot-post': FM.beacon() }, WRECK = THING.curiosity, BEACON = THING['dot-post'],
    CERB = FM && FM.cerberus(), GATE = FM && FM.gate(), POD = FM && FM.pod(), PGEN = FM && FM.gen(), PTUR = FM && FM.turret(), USM = FM && FM.ally('gunship', [255, 153, 40]), CHUNKS = FM ? [5, 6, 7, 8, 9].map(function (s) { return FM.chunk(s, rng); }) : [];

  // ------------------------------------------------------------------ glow sprites
  var glowCache = {};
  function glow(col) {
    var k = col.join(',');
    if (glowCache[k]) return glowCache[k];
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(' + k + ',0.9)'); gr.addColorStop(0.5, 'rgba(' + k + ',0.25)'); gr.addColorStop(1, 'rgba(' + k + ',0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    return (glowCache[k] = c);
  }
  function drawGlow(sx, sy, r, col, a) {
    if (r < 0.6 || a <= 0) return;
    g.globalAlpha = Math.min(1, a); g.drawImage(glow(col), sx - r, sy - r, r * 2, r * 2); g.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ the view
  var world = { maxSpeed: 16, shieldMax: 60 }, info = null, S = null, pois = {}, status = 'briefing';
  var ship = { x: 0, y: 0, h: 0, speed: 0, ready: false };
  var cam = { dir: 0, aft: false, aftT: 0, fwdT: 0, cutT: 0, bh: 0, back: 0, px: 0, py: 0 };
  var E = {}, TQ = {}, fx = [], beams = [], rings = [], bolts = [];
  var shake = 0, flashRed = 0, flashBlue = 0, flashWhite = 0, streak = 0, winAt = 0, lossAt = 0, lastShip = null, nextBolt = 0, nextRing = 0, linkOk = true;
  var fxOn = true, hudOn = true, bufModel = null, winCalm = false;
  try { fxOn = localStorage.getItem('dogwatch.viewer.fx') !== '0'; hudOn = localStorage.getItem('dogwatch.viewer.hud') !== '0'; } catch (e) {}
  if (!hudOn) document.body.classList.add('nohud');

  function now() { return performance.now() / 1000; }
  function toCam(wx, wy) {   // world -> camera space: z forward, x right (the camera may hang a little behind the ship, see comfortBack)
    var h = cam.dir * D2R, dx = wx - cam.px, dy = wy - cam.py;
    return { z: dx * Math.sin(h) - dy * Math.cos(h), x: dx * Math.cos(h) + dy * Math.sin(h) };
  }

  // stars (a sphere around the ship) and a few faint gas clouds so a turn is obvious
  var stars = [], hazes = [], dust = [];
  (function () {
    var r = rng(2410);
    for (var i = 0; i < 1100; i++) stars.push({ az: r() * 360, el: (r() + r() + r() - 1.5) * 60, m: Math.pow(r(), 3.2), c: r() < 0.18 ? 1 : r() < 0.35 ? 2 : 0 });
    var cols = [[110, 90, 200], [60, 120, 190], [150, 80, 150], [80, 150, 150], [170, 110, 70], [90, 80, 170], [60, 100, 160]];
    for (var h = 0; h < 9; h++) hazes.push({ az: r() * 360, el: (r() - 0.5) * 40, rad: 9 + r() * 16, c: cols[h % cols.length], a: 0.08 + r() * 0.09 });
    for (var d = 0; d < 240; d++) dust.push({ x: 0, y: 0, z: 0 }), resetDust(dust[d], true, r);
  })();
  function resetDust(d, far, r) {
    r = r || Math.random;
    var a = r() * PI * 2, rad = 30 + r() * 520;
    d.z = far ? 140 + r() * 1060 : 900 + r() * 400; d.x = Math.cos(a) * rad; d.y = Math.sin(a) * rad * 0.6;
  }

  // ------------------------------------------------------------------ planets (painted once per world)
  var planetCache = {};
  function planetSprite(p) {
    if (planetCache[p.id]) return planetCache[p.id];
    var seed = hash(p.id), r = rng(seed), S2 = 768, c = document.createElement('canvas'); c.width = c.height = S2;
    var x = c.getContext('2d'), R = S2 * 0.40, cx = S2 / 2, cy = S2 / 2;
    var pal = [{ o: ['#2a6cb8', '#0a2a5e'], l: ['#4f9a4c', '#9a8a52', '#3c7a3c'], atm: '110,170,255' },
               { o: ['#8a5a2a', '#4a2a10'], l: ['#c99a58', '#a8703c', '#d9b070'], atm: '255,190,120' },
               { o: ['#9ec8e0', '#4a7aa0'], l: ['#eef6fb', '#cfe2ee', '#ffffff'], atm: '170,220,255' }][p.id === 'radiator' ? 1 : seed % 3];
    var gl = x.createRadialGradient(cx, cy, R * 0.92, cx, cy, R * 1.26);
    gl.addColorStop(0, 'rgba(' + pal.atm + ',0.6)'); gl.addColorStop(1, 'rgba(' + pal.atm + ',0)');
    x.fillStyle = gl; x.beginPath(); x.arc(cx, cy, R * 1.26, 0, 7); x.fill();
    x.save(); x.beginPath(); x.arc(cx, cy, R, 0, 7); x.clip();
    var og = x.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.1, cx, cy, R); og.addColorStop(0, pal.o[0]); og.addColorStop(1, pal.o[1]);
    x.fillStyle = og; x.fillRect(0, 0, S2, S2);
    for (var i = 0; i < 30; i++) {
      var bx = cx + (r() * 2 - 1) * R * 0.92, by = cy + (r() * 2 - 1) * R * 0.92, br = R * (0.05 + r() * 0.15), n = 11;
      x.fillStyle = pal.l[Math.floor(r() * pal.l.length)]; x.beginPath();
      for (var k = 0; k < n; k++) { var a = k / n * PI * 2, rr = br * (0.6 + r() * 0.7); x[k ? 'lineTo' : 'moveTo'](bx + Math.cos(a) * rr, by + Math.sin(a) * rr * 0.8); }
      x.closePath(); x.fill();
    }
    x.strokeStyle = '#fff'; x.lineCap = 'round';
    for (var q = 0; q < 46; q++) { x.globalAlpha = 0.14 + r() * 0.22; x.lineWidth = R * (0.012 + r() * 0.03); var qx = cx + (r() * 2 - 1) * R, qy = cy + (r() * 2 - 1) * R, ql = R * (0.1 + r() * 0.3); x.beginPath(); x.moveTo(qx, qy); x.quadraticCurveTo(qx + ql * 0.5, qy - ql * 0.18, qx + ql, qy + ql * (r() - 0.5) * 0.3); x.stroke(); }
    x.globalAlpha = 1;
    var tg = x.createRadialGradient(cx - R * 0.5, cy - R * 0.5, R * 0.25, cx - R * 0.12, cy - R * 0.12, R * 1.35);
    tg.addColorStop(0, 'rgba(0,0,0,0)'); tg.addColorStop(0.5, 'rgba(0,0,12,0.28)'); tg.addColorStop(1, 'rgba(0,0,12,0.93)');
    x.fillStyle = tg; x.fillRect(0, 0, S2, S2);
    for (var l = 0; l < 90; l++) {                                                  // city lights on the night side
      var lx = cx + (r() * 2 - 1) * R, ly = cy + (r() * 2 - 1) * R;
      if ((lx - cx) + (ly - cy) < R * 0.55 || Math.hypot(lx - cx, ly - cy) > R * 0.94) continue;
      x.fillStyle = 'rgba(255,220,140,' + (0.5 + r() * 0.5) + ')'; x.fillRect(lx, ly, 2 + r() * 2, 2 + r() * 2);
    }
    x.restore();
    return (planetCache[p.id] = c);
  }

  // ------------------------------------------------------------------ model renderer
  var vx = new Float32Array(2048 * 3), vs = new Float32Array(2048 * 3), faceBuf = [];
  var LIGHT = (function () { var l = [-0.45, 0.65, -0.6], m = Math.hypot(l[0], l[1], l[2]); return [l[0] / m, l[1] / m, l[2] / m]; })();
  // o: { s scale, yaw rad relative to the camera, spin, pitch, roll, y height above the plane, alpha, tint }
  function drawModel(m, X, Z, o) {
    var s = o.s, cs = Math.cos(o.spin || 0), ss = Math.sin(o.spin || 0), cp = Math.cos(o.pitch || 0), sp = Math.sin(o.pitch || 0), cr = Math.cos(o.roll || 0), sr = Math.sin(o.roll || 0), cy = Math.cos(o.yaw || 0), sy = Math.sin(o.yaw || 0);
    var n = m.v.length / 3, y0 = (o.y || 0) - CAMH, i, t;
    function xf(x, y, z, out, k) {
      t = x * cs + z * ss; z = -x * ss + z * cs; x = t;
      t = y * cp - z * sp; z = y * sp + z * cp; y = t;
      t = x * cr - y * sr; y = x * sr + y * cr; x = t;
      t = x * cy + z * sy; z = -x * sy + z * cy; x = t;
      out[k] = X + x * s; out[k + 1] = y0 + y * s; out[k + 2] = Z + z * s;
    }
    for (i = 0; i < n; i++) {
      xf(m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2], vx, i * 3);
      var z3 = vx[i * 3 + 2];
      if (z3 < NEAR) vs[i * 3 + 2] = -1; else { vs[i * 3] = CX + F * vx[i * 3] / z3; vs[i * 3 + 1] = CY - F * vx[i * 3 + 1] / z3; vs[i * 3 + 2] = 1; }
    }
    faceBuf.length = 0;
    for (var fi = 0; fi < m.f.length; fi++) {
      var f = m.f[fi], idx = f.i, ok = true, zs = 0;
      for (i = 0; i < idx.length; i++) { if (vs[idx[i] * 3 + 2] < 0) { ok = false; break; } zs += vx[idx[i] * 3 + 2]; }
      if (ok) faceBuf.push({ d: zs / idx.length, f: f });
      else if (o.clip) { zs = 0; var any = false; for (i = 0; i < idx.length; i++) { var zq = vx[idx[i] * 3 + 2]; if (zq > NEAR) any = true; zs += Math.max(NEAR, zq); } if (any) faceBuf.push({ d: zs / idx.length, f: f, cut: true }); }
    }
    faceBuf.sort(function (a, b) { return b.d - a.d; });
    var alpha = o.alpha == null ? 1 : o.alpha;
    g.globalAlpha = alpha;
    for (var q = 0; q < faceBuf.length; q++) {
      var fc = faceBuf[q].f, id = fc.i, a = id[0] * 3, b = id[1] * 3, c = id[2] * 3;
      var ux = vx[b] - vx[a], uy = vx[b + 1] - vx[a + 1], uz = vx[b + 2] - vx[a + 2], wx = vx[c] - vx[a], wy = vx[c + 1] - vx[a + 1], wz = vx[c + 2] - vx[a + 2];
      var nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      if (nx * vx[a] + ny * (vx[a + 1]) + nz * vx[a + 2] > 0) { nx = -nx; ny = -ny; nz = -nz; }          // two-sided: face the camera
      var lum = 0.34 + 0.66 * Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]), cc = fc.c, em = fc.em * 160;
      var tint = o.tint;
      var rr = Math.min(255, cc[0] * lum + em), gg = Math.min(255, cc[1] * lum + em), bb = Math.min(255, cc[2] * lum + em);
      if (tint) { rr = rr * (1 - tint[3]) + tint[0] * tint[3]; gg = gg * (1 - tint[3]) + tint[1] * tint[3]; bb = bb * (1 - tint[3]) + tint[2] * tint[3]; }
      var col = 'rgb(' + (rr | 0) + ',' + (gg | 0) + ',' + (bb | 0) + ')';
      g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 0.8;
      g.beginPath();
      if (faceBuf[q].cut) {                                   // part of this face is behind the lens: cut it at the near plane
        var first = true;
        for (i = 0; i < id.length; i++) {
          var p0 = id[i] * 3, p1 = id[(i + 1) % id.length] * 3, z0 = vx[p0 + 2], z1 = vx[p1 + 2], px, py;
          if (z0 > NEAR) { px = CX + F * vx[p0] / z0; py = CY - F * vx[p0 + 1] / z0; if (first) { g.moveTo(px, py); first = false; } else g.lineTo(px, py); }
          if ((z0 > NEAR) !== (z1 > NEAR)) { var cu = (NEAR - z0) / (z1 - z0); px = CX + F * (vx[p0] + (vx[p1] - vx[p0]) * cu) / NEAR; py = CY - F * (vx[p0 + 1] + (vx[p1 + 1] - vx[p0 + 1]) * cu) / NEAR; if (first) { g.moveTo(px, py); first = false; } else g.lineTo(px, py); }
        }
      } else for (i = 0; i < id.length; i++) { var k = id[i] * 3; if (i) g.lineTo(vs[k], vs[k + 1]); else g.moveTo(vs[k], vs[k + 1]); }
      g.closePath(); g.fill(); g.stroke();
    }
    g.globalAlpha = 1;
    return { vx: vx, X: X, Z: Z, xf: xf, s: s };
  }
  // glow points (engines, lights) transformed with the same pose; drawn additively on top of the hull
  function modelGlows(m, X, Z, o, t) {
    var s = o.s, cs = Math.cos(o.spin || 0), ss = Math.sin(o.spin || 0), cp = Math.cos(o.pitch || 0), sp = Math.sin(o.pitch || 0), cr = Math.cos(o.roll || 0), sr = Math.sin(o.roll || 0), cy = Math.cos(o.yaw || 0), sy = Math.sin(o.yaw || 0);
    var y0 = (o.y || 0) - CAMH, alpha = o.alpha == null ? 1 : o.alpha;
    function pt(p) {
      var x = p[0], y = p[1], z = p[2], tt;
      tt = x * cs + z * ss; z = -x * ss + z * cs; x = tt;
      tt = y * cp - z * sp; z = y * sp + z * cp; y = tt;
      tt = x * cr - y * sr; y = x * sr + y * cr; x = tt;
      tt = x * cy + z * sy; z = -x * sy + z * cy; x = tt;
      return [X + x * s, y0 + y * s, Z + z * s];
    }
    g.globalCompositeOperation = 'lighter';
    var i, p, q;
    if (m.engines && o.engines !== false) {
      var fwd = [Math.sin(o.yaw || 0), Math.cos(o.yaw || 0)], len = Math.hypot(X, Z) || 1, stern = clamp((fwd[0] * X + fwd[1] * Z) / len, 0.12, 1);   // brightest when we are looking at its tail
      for (i = 0; i < m.engines.length; i++) {
        p = pt(m.engines[i]); if (p[2] < NEAR) continue;
        drawGlow(CX + F * p[0] / p[2], CY - F * p[1] / p[2], Math.min(W * 0.045, m.engines[i][3] * s * 0.3 * F / p[2]), m.engCol, stern * alpha * 0.9);
      }
    }
    var lights = (m.navs || []).concat(m.lights || []), tips = m.tips || [];
    var far = s * F / Math.max(Z, NEAR) < 26 && s < 60;                      // too small on screen for windows
    for (i = 0; i < lights.length; i++) {
      q = lights[i]; if (far && q[4] === 0.1) continue;
      p = pt(q); if (p[2] < NEAR) continue;
      var blink = q[4] === 0.1 ? 0.8 : q[4] != null ? (0.35 + 0.65 * (Math.sin(t * 2.4 + q[4] * 5) > 0.2 ? 1 : 0.15)) : (Math.sin(t * 3.1 + i) > 0.6 ? 1 : 0.35);
      drawGlow(CX + F * p[0] / p[2], CY - F * p[1] / p[2], Math.max(q[4] === 0.1 ? 1.5 : 2.2, (q[5] || (q[4] === 0.1 ? 0.03 : 0.075)) * (s > 0.99 && s < 1.01 && !q[5] ? 30 : 1) * s * F / p[2]), q[3], blink * alpha);
    }
    for (i = 0; i < tips.length; i++) { p = pt(tips[i]); if (p[2] < NEAR) continue; drawGlow(CX + F * p[0] / p[2], CY - F * p[1] / p[2], Math.max(2.5, 0.09 * s * F / p[2]), tips[i][3], 0.85 * alpha); }
    g.globalCompositeOperation = 'source-over';
  }
  function proj3(X, Y, Z) { return { x: CX + F * X / Z, y: CY - F * (Y - CAMH) / Z }; }

  // ------------------------------------------------------------------ incoming messages
  function addFx(o) { o.born = now(); fx.push(o); return o; }
  function poiAdd(p, fresh) { p.born = fresh ? now() : -10; pois[p.id] = p; }
  function sfx(name) { if (fxOn && window.Sound && window.Sound[name]) window.Sound[name](); }
  function entityNear(x, y, r) {
    var best = null, bd = r;
    for (var id in E) { var d = Math.hypot(E[id].x - x, E[id].y - y); if (d < bd) { bd = d; best = E[id]; } }
    return best;
  }

  var handlers = {
    init: function (m) {
      world = m.world || world; info = m.mission; fleetInit(); $('caption').classList.remove('on'); pois = {}; (m.pois || []).forEach(function (p) { poiAdd(p, false); });
      E = {}; TQ = {}; fx = []; beams = []; rings = []; ship.ready = false; planetCache = {};
      if (window.Music) window.Music.init(m.mission);
      document.title = NAMES.game + ': Main viewer'; $('shipName').textContent = NAMES.ship; CrewUI.init(m); tasks = [];
      setText($('mName'), (info.name || '') + (info.tagline ? '  •  ' + info.tagline : ''));
      lastCardKey = '';
    },
    poi: function (m) { poiAdd(m.poi, true); },
    state: function (m) { onState(m); },
    log: function (m) { if (info && info.fleet && (m.entry.level === 'radio' || m.entry.level === 'info')) return; showCaption(m.entry); },
    fb: function (m) { fleetBeams(m.b); },
    fx: function (m) { fleetFx(m); },
    radio: function (m) { fleetRadio(m); },
    crewsay: Seats.handlers.crewsay,
    tasks: function (m) { tasks = m.tasks; },
    beam: function (m) {
      var t = now(), b = { from: m.from, x1: m.x1, y1: m.y1, x2: m.x2, y2: m.y2, born: t, dur: m.from === 'p' ? 0.38 : 0.5, side: Math.random() < 0.5 ? -1 : 1, ix: CX + (Math.random() - 0.5) * W * 0.3, iy: H * (0.5 + Math.random() * 0.3) };
      b.src = m.id || 0;
      if (m.from === 'p') { var e = entityNear(m.x2, m.y2, 40); b.id = e ? e.id : 0; if (e) addFx({ type: 'bubble', id: e.id, life: 0.55, shield: e.shield > 0 }); sfx('swipe'); }
      beams.push(b);
    },
    hit: function (m) {
      if (m && m.calm) { sfx('warn'); return; }   // a practice fault: a chime and nothing else
      shake = Math.max(shake, 1); flashRed = 1; addSparks(34); sfx('alarm');
    },
    cev: function (m) {
      switch (m.ev) {
        case 'contact': if (m.calm) sfx('warn'); else { sfx('alarm'); flashRed = Math.max(flashRed, 0.45); } break;
        case 'enemyLaunch': sfx('warn'); break;
        case 'playerLaunch': sfx('torpedo'); break;
        case 'shieldHit': shake = Math.max(shake, 0.55); flashBlue = 0.8; addFx({ type: 'ripple', life: 0.9, x: 0.3 + Math.random() * 0.4, y: 0.35 + Math.random() * 0.35 }); sfx('thud'); break;
        case 'enemyHit': sfx('thud'); break;
        case 'dodged': case 'intercept': sfx('success'); break;
        case 'kill':
          addFx({ type: 'boom', x: m.x, y: m.y, life: 1.8, big: true, seed: Math.random() * 999 });
          if (ship.ready && Math.hypot(m.x - ship.x, m.y - ship.y) < 320) shake = Math.max(shake, 0.4);
          if (info && info.fleet) scatter(m.x, m.y, 4, 1, 20);
          sfx('boom'); break;
        default: fleetCev(m);
      }
    },
    status: function (ok) { linkOk = ok; if (ok) wantShow = showPage;     // viewer.html?show: every time we find the server, ask for the show
      $('linkLost').classList.toggle('on', !ok); }
  };
  // The one thing this screen can do is start and stop the show (Space or a click, Esc). It never touches the ship.
  var net = Net.connect('viewer', handlers), showPage = /[?&]show\b/.test(location.search), wantShow = showPage;
  Seats.ping(function (m) { net.send(m); });
  function showOn(on) { if (on ? status === 'active' : !(S && S.show && S.show.on)) return; net.send({ t: 'show', on: on }); }
  window.addEventListener('keydown', function (e) { if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return; if (e.key === ' ') { e.preventDefault(); if (status === 'briefing' && !(S && S.show && S.show.on)) showOn(true); } else if (e.key === 'Escape') showOn(false); });

  function addSparks(n) {
    var pts = [], r;
    for (var i = 0; i < n; i++) { r = Math.random(); pts.push({ x: Math.random(), y: Math.random() * 0.5, vx: (Math.random() - 0.5) * 0.4, vy: 0.15 + Math.random() * 0.5, l: 0.4 + Math.random() * 0.5 }); }
    addFx({ type: 'sparks', life: 1.1, pts: pts });
  }

  var prevTorps = {}, lastKills = 0, lastLogAt = 0, capTimer = 0;
  // ------------------------------------------------------------------ a cat fixing something, in a window
  var REPAIR = { align: 'following the red dot', sequence: 'pressing the paw pads', freq: 'matching the purr', wires: 'untangling the yarn', purge: 'clearing the hairball' };
  var tasks = [], fix = { id: 0, off: null, stop: null, mem: {}, t: 0, arm: null };
  function shipTime() { return !S ? 0 : S.mission.paused ? S.time : S.time + Math.min((performance.now() - fix.t) / 1000, 0.25); }
  function fixEnd(ok) {
    if (fix.stop) fix.stop(); if (fix.off) { try { fix.off(); } catch (e) {} } fix.stop = fix.off = null;
    if (ok) $('fixBody').innerHTML = '<div class="fixdone">Fixed</div>';
  }
  function fixit(m) {
    fix.t = performance.now();
    var el = $('fixit'), t = m.seats && m.seats.engineering === 'cat' && m.mission.status === 'active' ? tasks.filter(function (q) { return q.cat; })[0] : null;
    el.style.transform = 'scale(' + Math.min(innerWidth * 0.37 / 700, innerHeight * 0.44 / 372).toFixed(3) + ')';
    if (t && fix.id !== t.id) {
      fixEnd(); fix.id = t.id; clearTimeout(fix.hide);
      $('fixT').textContent = CrewUI.name('engineering') + ' is ' + REPAIR[t.type]; $('fixS').textContent = CombatUI.sys(t.system);
      el.classList.add('on');
      if (!fix.arm) fix.arm = Paws.arm(el, function () { return Seats.coat('engineering'); });
      fix.off = Repairs[t.type](t, $('fixBody'), function () { fixEnd(true); }, fix.mem);
      fix.stop = Paws.play(t, $('fixBody'), fix.arm, shipTime);
    } else if (!t && fix.id) {
      if (fix.off) fixEnd(!tasks.some(function (q) { return q.id === fix.id; }));
      fix.id = 0; fix.hide = setTimeout(function () { el.classList.remove('on'); }, 1300);
    }
  }
  function onState(m) {
    CrewUI.state(m); Seats.state(m);
    if (m.fleet && !(info && info.fleet)) return;          // a tick can slip in before our init does: without it we do not know who anybody is
    S = m;
    var ms = m.mission, st = ms.status, t = now();
    if (window.Music) window.Music.state(m);
    if (m.fleet) fleetState(m, t);
    if (!ship.ready) { ship.x = m.ship.x; ship.y = m.ship.y; ship.h = m.ship.heading; cam.bh = m.ship.heading; cam.dir = m.ship.heading; ship.ready = true; }
    ship.tx = m.ship.x; ship.ty = m.ship.y; ship.th = m.ship.heading; ship.speed = m.ship.speed;
    if (status === 'active' && st === 'won') { winAt = t; fxJumpDone = false; var lastStage = info && info.stages ? info.stages[info.stages.length - 1] : null; winCalm = !!(lastStage && lastStage.kind === 'dock') || !!m.fleet; }
    if (status === 'active' && st === 'lost' && !m.fleet) { lossAt = t; }
    if (st === 'briefing' || (status !== st && st === 'active')) { winAt = 0; lossAt = 0; streak = 0; }
    status = st;

    // combat entities
    var c = m.combat, seen = {};
    if (c) {
      c.enemies.forEach(function (e) {
        var o = E[e.id];
        if (!o) {
          o = E[e.id] = { id: e.id, x: e.x, y: e.y, h: e.heading, born: t };
          if (!e.part) addFx({ type: 'arrive', id: e.id, x: e.x, y: e.y, life: 1.0 });
          if (info && info.fleet && !e.part) o.alt = ((e.id * 37) % 34) - 15;
        }
        o.tx = e.x; o.ty = e.y; o.th = e.heading; o.type = e.type; o.name = e.name; o.hull = e.hull; o.hullMax = e.hullMax; o.shield = e.shield; o.shieldMax = e.shieldMax; o.beam = e.beam; o.part = e.part; o.key = e.key; o.on = e.on;
        seen[e.id] = 1;
      });
      var tseen = {};
      c.torps.forEach(function (q) {
        var o = TQ[q.id];
        if (!o) o = TQ[q.id] = { id: q.id, x: q.x, y: q.y, trail: [] };
        o.tx = q.x; o.ty = q.y; o.o = q.o; o.speed = q.speed; o.heading = q.heading; tseen[q.id] = 1;
      });
      for (var tid in TQ) if (!tseen[tid]) { torpGone(TQ[tid]); delete TQ[tid]; }
    } else { for (var tid2 in TQ) delete TQ[tid2]; }
    for (var id in E) if (!seen[id]) delete E[id];

    updateHud(m);
    if (wantShow) { wantShow = false; if (!(m.show && m.show.on)) showOn(true); }
    fixit(m);
    counts(m);
  }
  function counts(m) {                                     // the line at the bottom of the card, which counts by itself
    var el = document.querySelector('#card .wait'), s = m.show || {}, st = m.mission.status;
    if (!el || st === 'active') return;
    setText(el, s.on ? (s.t === null ? 'The cats are waiting for you' : (st === 'briefing' ? 'The cats cast off in ' : 'Next one in ') + s.t) : s.auto !== null && s.auto !== undefined ? 'Anybody? The cats cast off without you in ' + s.auto
      : st === 'briefing' ? 'Waiting for the captain. Or press Space and let the cats fly' : 'Waiting for the captain');
  }
  function torpGone(q) {   // a torpedo vanished: if it was ours and an enemy is close, that was a hit
    if (q.o === 'p') {
      var e = entityNear(q.x, q.y, 55);
      if (e) addFx({ type: 'boom', x: q.x, y: q.y, life: 1.0, big: false, seed: Math.random() * 999 });
    }
  }

  // ------------------------------------------------------------------ HUD (DOM)
  var captionTimer = 0, lastCardKey = '', toastTimer = 0;
  function showCaption(entry) {
    if (!entry || status === 'briefing') return;
    var el = $('caption');
    el.textContent = entry.msg; el.className = 'caption on ' + (entry.level || 'info');
    clearTimeout(captionTimer); captionTimer = setTimeout(function () { el.classList.remove('on'); }, 7500);
  }
  function toast(txt, keep) {
    var el = $('toast'); el.textContent = txt; el.classList.add('on');
    clearTimeout(toastTimer); if (!keep) toastTimer = setTimeout(function () { el.classList.remove('on'); }, 2200);
  }
  function stageOf(m) { return info && info.stages ? info.stages[Math.min(m.mission.stage || 0, info.stages.length - 1)] : null; }

  function hudCommon(m, sm) {
    var hull = clamp(m.hull, 0, 100), sh = clamp(m.shield / sm * 100, 0, 100);
    $('hullM').firstChild.style.width = hull + '%'; setCls($('hullM'), 'meter hull' + (hull < 40 ? ' low' : ''));
    $('shM').firstChild.style.width = sh + '%';
    setText($('hullV'), Math.round(hull) + '%'); setText($('shV'), Math.round(sh) + '%');
    Array.prototype.forEach.call($('pips').children, function (p) { setCls(p, 'pip ' + (m.systems[p.getAttribute('data-s')] || 'ok')); });
    if (info) setText($('mName'), (m.show && m.show.on ? 'The cats have the ship  \u2022  ' : '') + (info.name || '') + (info.tagline ? '  \u2022  ' + info.tagline : ''));
    setText($('spd'), Math.round(m.ship.speed / (world.maxSpeed || 16) * 100) + '%');
    setText($('hdg'), ('00' + Math.round(m.ship.heading)).slice(-3));

  }
  function updateHud(m) {
    var ms = m.mission, c = m.combat, enemies = c ? c.enemies.length : 0, stage = stageOf(m), sm = world.shieldMax || 60;
    if (m.fleet) return fleetHud(m, hudCommon);
    hudCommon(m, sm);
    var free = !!(info && info.untimed);
    setText($('clock'), free ? (ms.status === 'briefing' ? 'ready' : '+' + fmt(ms.elapsed || 0)) : ms.status === 'briefing' ? fmt(info ? info.seconds : 0) : fmt(ms.timeLeft));
    setCls($('clockBox'), 'clock' + (!free && ms.status === 'active' && ms.timeLeft < 60 ? ' low' : ''));
    // objective line
    var t1 = '', t2 = '', cls = 'obj-s', prog = 0;
    if (ms.status === 'briefing') { t1 = info ? info.name : ''; t2 = m.show && m.show.on ? 'Unsupervised' : 'Waiting for the captain'; }
    else if (ms.status === 'won') { t1 = info && info.calm ? 'School is out' : 'Mission complete'; t2 = ms.end && ms.end.grade ? ms.end.grade : ''; prog = 1; }
    else if (ms.status === 'lost') { t1 = 'Mission failed'; t2 = ms.end && ms.end.reason === 'hull' ? 'The hull has gone' : 'Out of time'; cls += ' bad'; }
    else if (stage) {
      t1 = info.calm ? (stage.roam ? 'Free roam:  ' : 'Lesson ' + stage.lessonNo + '/' + stage.lessonTotal + ', ' + stage.lesson + ':  ') + stage.title : (ms.stage + 1) + '/' + info.stages.length + '  ' + stage.title;
      if (ms.paused) { t2 = 'Mission paused'; cls += ' warn'; }
      else if (stage.kind === 'power') { t2 = ms.activity === 'working' ? 'Holding ' + CombatUI.sysLow(stage.system) + ' at ' + stage.min + '%+  ' + Math.round(ms.progress * 100) + '%' : 'Engineering: ' + CombatUI.sysLow(stage.system) + ' to ' + stage.min + '%'; prog = ms.progress; }
      else if (stage.kind === 'drill') { t2 = 'Engineering is on a practice repair'; }
      else if (stage.kind === 'combat') { t2 = enemies ? enemies + (info.calm ? ' to pop' : ' of the Pack left') + (c.incoming ? ', more coming' : '') : (c && c.incoming ? (info.calm ? 'Winding up another' : 'The Pack is coming') : 'All clear'); cls += enemies ? ' bad' : ' warn'; }
      else if (stage.locate) {
        var sg = ms.signal; t2 = sg == null ? 'Feeling for a signal' : 'Signal ' + Math.round(sg * 100) + '%' + (ms.signalDir != null ? '  •  bearing about ' + Math.round(ms.signalDir) + '°' : '');
        prog = ms.progress;
      }
      else {
        var verb = stage.kind === 'dock' ? 'Docking' : 'Scanning', pn = (stage.poiName || '').replace(/^The /, 'the ');
        if (ms.activity === 'working') { t2 = verb + ' ' + Math.round(ms.progress * 100) + '%'; }
        else if (ms.activity === 'slow_down') { t2 = 'Slow down to ' + (stage.kind === 'dock' ? 'dock' : 'scan'); cls += ' warn'; }
        else if (ms.activity === 'no_power') { t2 = stage.kind === 'dock' ? 'Docking needs zoomies' : 'Whiskers need power'; cls += ' warn'; }
        else if (stage.roam) { t2 = 'Explore as long as you like  •  dock at ' + pn + ' to finish'; }
        else { t2 = 'Fly to ' + pn + (stage.sectorLabel ? '  •  sector ' + stage.sectorLabel : ''); }
        prog = ms.progress;
      }
    }
    setText($('objT'), t1); setText($('objS'), t2); setCls($('objS'), cls);
    $('progF').style.width = Math.round(clamp(prog, 0, 1) * 100) + '%';

    // alert banner and frame
    var ban = $('banner'), ring = $('ring'), dmg = ['engines', 'sensors', 'weapons', 'shields'].filter(function (k) { return m.systems[k] !== 'ok'; });
    var calm = !!(info && info.calm);
    if (ms.status === 'active' && enemies) { ban.textContent = calm ? 'Playtime' : 'Battle stations'; setCls(ban, calm ? 'banner on amber' : 'banner on red'); setCls(ring, calm ? '' : 'red'); }
    else if (ms.status === 'active' && c && !calm) { ban.textContent = 'Ears up'; setCls(ban, 'banner on amber'); setCls(ring, 'amber'); }
    else if (ms.status === 'active' && dmg.length) {
      ban.textContent = (calm ? 'Practice fault: ' : '') + dmg.map(function (k) { return CombatUI.sys(k) + (m.systems[k] === 'offline' ? ' offline' : ' damaged'); }).join(', ');
      setCls(ban, 'banner on amber'); setCls(ring, 'amber');
    } else { setCls(ban, 'banner'); setCls(ring, ''); }
    updateCard(m);
  }

  function updateCard(m) {
    var ms = m.mission, el = $('card'), key = ms.status + '|' + (ms.status === 'active' ? ms.paused + '|' + ms.pausedBy : ms.difficulty + '|' + (info && info.id)) + '|' + (m.stations || []).filter(function (x) { return x !== 'viewer'; }).sort().join(',') + JSON.stringify(m.crew || 0);
    if (!info) return;
    if (ms.status === 'active' && !ms.paused) { el.classList.remove('on'); lastCardKey = ''; return; }
    if (key === lastCardKey) return;
    lastCardKey = key;
    var html = '', cls = 'card on';
    function row(k, v, c) { return '<span class="k">' + k + '</span><span class="' + (c || '') + '">' + v + '</span>'; }
    function roster(on) {
      function one(name, key, optional) { var y = on.indexOf(key) >= 0; return row(name, y ? (esc(CrewUI.name(key)) || 'ready') + (m.seats && m.seats[key] === 'cat' ? ', unsupervised' : '') : optional ? 'optional' : 'nobody yet', y ? 'good' : optional ? '' : 'warn'); }
      return one('Bridge', 'bridge') + one('Engineering', 'engineering') + one('Tactical', 'tactical', true);
    }
    if (info.fleet && ms.status !== 'active') { html = fleetCard(m); cls += ms.status === 'briefing' ? ' wide' : ms.end && (ms.end.result === 'won' || (ms.end.outcome === 'retreat' && ms.end.ships > 4)) ? ' wide won' : ' wide lost'; }
    else if (ms.status === 'briefing') {
      var orders = info.stages.map(function (s, i) { return '<li><span class="n">' + (i + 1) + '</span><span>' + (s.lesson && !s.roam ? '<b>' + esc(s.lesson) + ':</b> ' : '') + esc(s.title) + '</span></li>'; }).join('');
      var diff = info.difficulties[ms.difficulty];
      html = '<h1>' + esc(info.name) + '</h1><p>' + esc(info.briefing) + '</p>' +
        '<div class="cols"><div><h3>Orders</h3><ol>' + orders + '</ol></div><div><h3>On watch</h3><div class="kv">' +
        row('Time limit', info.untimed ? 'none' : fmt(info.seconds), info.untimed ? 'good' : '') + (info.calm ? '' : row('Difficulty', esc(diff ? diff.label : ms.difficulty))) + roster(m.stations || []) + '</div></div></div>' +
        '<div class="wait">Waiting for the captain</div>';
    } else if (ms.status === 'active') {
      html = '<h1>Nap time</h1><p>The ship, the clock and everything on its way to hit us are frozen.</p>';
    } else {
      var e = ms.end || {}, won = e.result === 'won', out = info.outro || {};
      cls += won ? ' won' : ' lost';
      var title = won ? (e.grade || 'Mission complete') : (e.reason === 'hull' ? NAMES.ship + ' is lost' : 'Out of time');
      var text = won ? (out.won || 'Mission accomplished.') : (e.reason === 'hull' ? (out.hull || 'The hull gave out with systems still offline.') : (out.time || 'Out of time. ' + NAMES.hq + ' has called us in.'));
      html = '<div class="kick">' + (won ? (e.calm ? 'Free play' : 'Mission complete') : 'Mission failed') + '</div><h1>' + esc(title) + '</h1><p>' + esc(text) + '</p><div class="cols"><div><div class="kv">' +
        row(e.calm ? 'Time aboard' : 'Time elapsed', fmt(e.elapsed)) + (e.calm ? '' : row('Hull', e.hull + '%', e.hull < 40 ? 'warn' : '') + row('Hits taken', e.hits)) + row(e.calm ? 'Practice repairs completed' : 'Repairs completed', e.repairs) +
        ((e.kills || e.enemyTorps) ? row(e.calm ? 'Toys destroyed' : 'Pack ships destroyed', e.kills, e.kills ? 'good' : 'warn') : '') + '</div></div></div><div class="wait">Waiting for the captain to reset the mission</div>';
    }
    el.innerHTML = html;
    el.className = cls;
    if (ms.status === 'won' || ms.status === 'lost') { el.classList.remove('on'); setTimeout(function () { if (lastCardKey === key) el.classList.add('on'); }, ms.status === 'won' ? 3600 : 3200); }
  }

  // ------------------------------------------------------------------ per-frame update
  var last = now();
  function update(dt, t) {
    if (S && ship.ready) {
      var k = 1 - Math.exp(-dt * 14);
      ship.x += (ship.tx - ship.x) * k; ship.y += (ship.ty - ship.y) * k; ship.h = norm360(ship.h + angDiff(ship.h, ship.th) * k);
      for (var id in E) { var e = E[id], ke = k; e.x += (e.tx - e.x) * ke; e.y += (e.ty - e.y) * ke; e.h = norm360(e.h + angDiff(e.h, e.th) * ke); }
      for (var q in TQ) { var o = TQ[q]; o.x += (o.tx - o.x) * Math.min(1, k * 1.4); o.y += (o.ty - o.y) * Math.min(1, k * 1.4); var lt = o.trail[o.trail.length - 1]; if (!lt || Math.hypot(lt[0] - o.x, lt[1] - o.y) > 1.2) { o.trail.push([o.x, o.y]); if (o.trail.length > 9) o.trail.shift(); } }
    }
    if (S && S.fleet) fleetUpdate(dt, t);
    director(dt, t);
    shake *= Math.exp(-dt * 3.2); flashRed *= Math.exp(-dt * 3.4); flashBlue *= Math.exp(-dt * 4); flashWhite *= Math.exp(-dt * 2.2); if (cam.cutT > 0) cam.cutT -= dt;
    // cinematics: a jump on a win, failing systems on a loss
    if (winAt && winCalm) { streak *= Math.exp(-dt * 2); }        // docked: no jump, the camera just drifts back (see comfortBack)
    else if (winAt) { var wt = t - winAt; streak = clamp(wt / 2.4, 0, 1) * 0.85 + (wt > 2.5 ? 0.15 : 0); if (!fxJumpDone && wt > 2.45) { flashWhite = 1; fxJumpDone = true; } }
    else streak *= Math.exp(-dt * 2);
    // dust follows speed (and the streak)
    var frac = S ? clamp(ship.speed / (world.maxSpeed || 16), 0, 1.2) : 0, vz = frac > 0.02 ? frac * 560 : 0;
    vz += streak * 2600;
    var dyaw = angDiff(update.prevDir == null ? cam.dir : update.prevDir, cam.dir) * D2R; update.prevDir = cam.dir;
    var cd = Math.cos(dyaw), sd = Math.sin(dyaw), nd = streak > 0.05 ? dust.length : 100;
    for (var i = 0; i < nd; i++) {
      var d = dust[i], x = d.x * cd - d.z * sd, z = d.x * sd + d.z * cd;
      d.x = x; d.z = z - vz * dt;
      if (d.z < 15 || Math.abs(d.x / d.z) * F > W * 0.62 || Math.abs(d.y / d.z) * F > H * 0.62) resetDust(d, false);
    }
    dust.vz = vz;
    // weather: ion storm lightning (Stormfront)
    if (info && info.flavor === 'storm' && status === 'active' && t > nextBolt) {
      nextBolt = t + 4 + Math.random() * 8;
      var pts = [], bx = W * (0.15 + Math.random() * 0.7), by = 0;
      for (var s2 = 0; s2 < 9; s2++) { pts.push([bx, by]); bx += (Math.random() - 0.5) * W * 0.07; by += H * (0.05 + Math.random() * 0.06); }
      bolts.push({ pts: pts, born: t }); flashWhite = Math.max(flashWhite, 0.45);
    }
    // sonar rings on the screen while hunting a hidden signal
    if (S && S.mission.signal != null && status === 'active' && !S.combat && t > nextRing) {
      nextRing = t + 3.0 - 2.6 * clamp(S.mission.signal, 0, 1); rings.push({ born: t });
    }
    var tn = now();
    fx = fx.filter(function (f) { return tn - f.born < f.life; });
    beams = beams.filter(function (b) { return tn - b.born < b.dur; });
    rings = rings.filter(function (r) { return tn - r.born < 1.9; });
    bolts = bolts.filter(function (b) { return tn - b.born < 0.22; });
  }
  var fxJumpDone = false;

  function nearestPoi() {
    var best = null, bd = 1e9;
    for (var id in pois) { var p = pois[id], d = Math.hypot(p.x - ship.x, p.y - ship.y); var pri = p.type === 'starbase' ? -400 : 0; if (d + pri < bd && p.type !== 'nebula' && p.type !== 'asteroids') { bd = d + pri; best = p; } }
    return best;
  }
  function director(dt, t) {
    var want = cam.aft, enemies = S && S.combat ? S.combat.enemies : [], fwd = false, aft = false, i, rel;
    if (status === 'active' && S && S.combat && !S.mission.paused) {
      for (i = 0; i < enemies.length; i++) { var e = E[enemies[i].id]; if (!e) continue; rel = Math.abs(angDiff(ship.h, bearing(ship.x, ship.y, e.x, e.y))); if (rel < 52) fwd = true; else if (rel > 128) aft = true; }
      for (var q in TQ) if (TQ[q].o === 'e') { rel = Math.abs(angDiff(ship.h, bearing(ship.x, ship.y, TQ[q].x, TQ[q].y))); if (rel < 52) fwd = true; else if (rel > 128) aft = true; }
      if (cam.aft) { cam.fwdT = fwd ? cam.fwdT + dt : 0; if (cam.fwdT > 0.8 || (!aft && !fwd)) want = false; }
      else { cam.aftT = (!fwd && aft) ? cam.aftT + dt : 0; if (cam.aftT > 1.4) want = true; }
    } else want = false;
    if (want !== cam.aft) { cam.aft = want; cam.cutT = 0.3; cam.aftT = 0; cam.fwdT = 0; }
    var desired;
    if (status === 'briefing') {
      var p = nearestPoi(), tgt = p ? bearing(ship.x, ship.y, p.x, p.y) : ship.h;
      cam.bh = norm360(cam.bh + angDiff(cam.bh, tgt) * (1 - Math.exp(-dt * 1.2)));
      desired = cam.bh + 21 + 4 * Math.sin(t * 0.17);        // the briefing card sits on the right, the nearest landmark on the left
      cam.dir = norm360(cam.dir + angDiff(cam.dir, desired) * (1 - Math.exp(-dt * 2)));
    } else {
      desired = ship.h + (cam.aft ? 180 : 0);
      var rate = cam.cutT > 0.25 ? 99 : 18;
      cam.dir = norm360(cam.dir + angDiff(cam.dir, desired) * (1 - Math.exp(-dt * rate)));
      cam.bh = ship.h;
    }
    if (S && S.fleet && fleetDirector(dt, t)) return;
    CAMH = 12; CY = CY0;
    var back = comfortBack();
    cam.back += (back - cam.back) * (1 - Math.exp(-dt * (back > cam.back ? 3 : 1.6)));
    var hh = cam.dir * D2R; cam.px = ship.x - Math.sin(hh) * cam.back; cam.py = ship.y + Math.cos(hh) * cam.back;
    setText($('camLbl'), status === 'briefing' ? 'Standing by' : cam.aft ? 'Aft view' : 'Forward');
  }
  // How big each landmark looks once drawn, in world units; the camera hangs back so nothing we are approaching ever fills the lens or gets clipped.
  function bodyRadius(p) { return p.r * ({ starbase: 1.35, derelict: 1.5, beacon: 1.7, planet: 1.25, anomaly: 1.3 }[p.type] || 1); }
  function comfortBack() {
    var need = 0, k = status === 'briefing' ? 3.4 : 2.2, h = cam.dir * D2R, sh = Math.sin(h), ch = Math.cos(h);
    for (var id in pois) {
      var p = pois[id]; if (p.type === 'nebula' || p.type === 'asteroids' || (p.type === 'gate' && status === 'active')) continue;
      var R = bodyRadius(p), dx = p.x - ship.x, dy = p.y - ship.y, z = dx * sh - dy * ch, x = dx * ch + dy * sh;
      if (z < -R || Math.abs(x) > Math.abs(z) * 1.4 + R) continue;     // behind us, or well off to one side
      need = Math.max(need, k * R - z);
    }
    if (winAt && winCalm) need = Math.max(need, Math.min(230, (now() - winAt) * 38));
    return clamp(need, 0, 260);
  }

  // ================================================================== the fleet battle
  // A: allied ships by id. big: the dreadnought. rel_: the relay camera in use, or null when we look out of our own bow.
  var A = {}, big = null, rel_ = null, relayOn = true, relayGap = 0, chunks = [], allyModel = {}, fcRow = {}, phAt = 0, ph = '', away = null, orbitA = 0, gunCutAt = 0, doomAt = 0, gateCut = false, FH = FleetUI.handlers('viewer');
  var commsBox = FleetUI.comms($('hud'), 'view'), perf = { dt: 16, cost: 5, good: 0, bad: 0, lock: false };
  // where the parts sit on the model (right, up, forward), so they look bolted on rather than floating
  var PART3 = { genp: [-45, 4, 6], gens: [45, 4, 6], gena: [0, 27, -86], tfp: [-25, 27, 36], tfs: [25, 27, 36], tap: [-25, 27, -56], tas: [25, 27, -56], gun: [0, 4, 116], core: [0, 6, -30] };
  try { relayOn = localStorage.getItem('dogwatch.viewer.relay') !== '0'; } catch (e) {}

  function fleetInit() {
    FleetUI.init(info); A = {}; big = null; rel_ = null; chunks = []; ph = ''; away = null; gateCut = false; relayGap = 0; allyModel = {}; fcRow = {};
    document.body.classList.toggle('fleet-on', !!info.fleet);
    $('fleetCol').innerHTML = ''; $('bigBar').className = 'bigbar';
    if (capW !== 1280 && !info.fleet) { capW = 1280; resize(); }
    if (!info.fleet) return;
    info.fleet.roster.forEach(function (r) {
      var n = parseInt(r.coat.fur.slice(1), 16);
      allyModel[r.id] = FM.ally(r.cls, r.coat.patt === 'tortie' ? [190, 110, 60] : [n >> 16, (n >> 8) & 255, n & 255]);
      var d = document.createElement('div'); d.className = 'fc';
      d.innerHTML = FleetUI.portrait(r.id, 40) + '<div><span></span><i><u></u></i></div>'; d.querySelector('span').textContent = r.name;
      $('fleetCol').appendChild(d); fcRow[r.id] = d;
    });
  }
  function fleetState(m, t) {
    var f = m.fleet, seen = {};
    FleetUI.mute = !fxOn; FleetUI.state(m);
    if (f.home) return farSide(m, t);
    f.al.forEach(function (a) {
      var o = A[a[0]], r = FleetUI.ally(a[0]);
      if (!o) o = A[a[0]] = { id: a[0], x: a[1], y: a[2], h: a[3], bank: 0, alt: ((a[0] * 53) % 30) - 13, r: r, sc: SHIP_SCALE[r.cls] };
      o.tx = a[1]; o.ty = a[2]; o.th = a[3]; o.hull = a[4]; o.shield = a[5]; o.spd = a[6]; o.on = a[7]; o.back = a[8]; o.k = a[4] / r.hull; seen[a[0]] = 1;
    });
    for (var id in A) if (!seen[id]) delete A[id];
    if (f.big) { if (!big) big = { x: f.big.x, y: f.big.y, h: f.big.h, born: t }; big.tx = f.big.x; big.ty = f.big.y; big.th = f.big.h; big.m = f.big; } else big = null;
    if (f.ph !== ph) {
      ph = f.ph; phAt = t;
      if (status === 'active' || m.mission.status === 'active') {
        if (ph === 'muster') want('orbit', {}, 5.5, 4);
        if (ph === 'won') want(f.how === 'fled' ? 'big' : 'death', {}, f.how === 'fled' ? 4 : 13, 9);
      }
    }
    if (ph === 'cerb' && f.big && f.big.gun && !f.big.gun.us && f.big.gun.t < 1.9 && t > gunCutAt) { gunCutAt = t + 48; want('gun', {}, 3.6, 5); }
    if (f.big && f.big.gun && f.big.gun.big && f.big.gun.t < 2.6 && !f.big.gun.us) want('gun', {}, 5, 7);
    if (t > doomAt && status === 'active') {                      // somebody is about to go: be there
      doomAt = t + 0.5;
      for (var k in A) if (A[k].k < 0.17 && A[k].on > 0 && ph !== 'muster') { want('ship', { id: A[k].id }, 5, 3); break; }
      if (ph === 'retreat' && !gateCut) for (var q in A) if (Math.hypot(A[q].x - info.fleet.gate.x, A[q].y - info.fleet.gate.y) < 130) { gateCut = true; want('gate', {}, 5.5, 5); break; }
    }
  }

  // We are through. The ones who got out are here, in a loose huddle, and more keep arriving until the gate falls.
  function farSide(m, t) {
    if (!away) { away = { t: t }; A = {}; big = null; chunks = []; beams = []; fx = []; orbitA = 0; }
    f_out(m.fleet).forEach(function (id) {
      if (A[id]) return;
      var r = FleetUI.ally(id), n = info.fleet.roster.length, a = (id / n) * 6.28 + 0.4, d = 95 + (id % 3) * 46;
      A[id] = { id: id, x: ship.x + Math.cos(a) * d, y: ship.y + Math.sin(a) * d, h: 40 + (id * 31) % 24 - 12, bank: 0, alt: ((id * 53) % 34) - 15, r: r, sc: SHIP_SCALE[r.cls], hull: r.hull, k: 1, spd: 2, on: 0 };
      A[id].tx = A[id].x; A[id].ty = A[id].y; A[id].th = A[id].h;
      if (t - away.t > 1.5) addFx({ type: 'jumpf', x: A[id].x, y: A[id].y, r: r.r, life: 1.1 });
    });
  }
  function f_out(f) { return f.out.filter(function (o) { return o[1]; }).map(function (o) { return o[0]; }); }

  // ---- effects coming in
  function place3(b, p) { var h = b.h * D2R, c = Math.cos(h), s = Math.sin(h); return [b.x + c * p[0] + s * p[2], b.y + s * p[0] - c * p[2], p[1]]; }
  function pos3(id) {
    if (id === 0) return [ship.x, ship.y, rel_ ? 0 : -7];
    if (id < 100) return A[id] ? [A[id].x, A[id].y, A[id].alt] : null;
    var e = E[id]; if (!e) return null;
    return e.part && big && PART3[e.key] ? place3(big, PART3[e.key]) : [e.x, e.y, e.alt || 0];
  }
  function fleetBeams(b) {
    var t = now();
    for (var i = 0; i < b.length;) { var o = { ff: 1, a: b[i], b: b[i + 1], born: t + Math.random() * 0.06, dur: 0.34, j: [(Math.random() - 0.5) * 9, (Math.random() - 0.5) * 7] }; if (o.b === -1) { o.x = b[i + 2]; o.y = b[i + 3]; i += 4; } else i += 2; beams.push(o); }
    if (beams.length > 90) beams.splice(0, beams.length - 90);
  }
  function scatter(x, y, n, s, v) {
    for (var i = 0; i < n; i++) { var a = Math.random() * 6.28, q = v * (0.3 + Math.random()); chunks.push({ x: x, y: y, alt: (Math.random() - 0.5) * 12, vx: Math.cos(a) * q, vy: Math.sin(a) * q, va: (Math.random() - 0.5) * q * 0.5, s: s * (2 + Math.random() * 4), sp: (Math.random() - 0.5) * 2.4, ph: Math.random() * 6, m: Math.floor(Math.random() * CHUNKS.length), born: now(), life: 40 + Math.random() * 60 }); }
    if (chunks.length > 110) chunks.splice(0, chunks.length - 110);
  }
  function later(o, d) { o.born = now() + d; fx.push(o); }
  function fleetFx(m) {
    var d = Math.hypot(m.x - ship.x, m.y - ship.y), alt = 0, i;
    if (fxOn) FH.fx(m);
    switch (m.k) {
      case 'kill': addFx({ type: 'boom', x: m.x, y: m.y, life: 1.7, big: true, seed: Math.random() * 999, cap: 0.24 }); scatter(m.x, m.y, 5, 1, 20); if (d < 260) shake = Math.max(shake, 0.3); break;
      case 'lost':
        for (i = 0; i < 4; i++) later({ type: 'boom', x: m.x + (Math.random() - 0.5) * m.r * 1.6, y: m.y + (Math.random() - 0.5) * m.r * 1.6, life: 0.9, big: false, mul: 1.6, alt: (Math.random() - 0.5) * 12, seed: i * 77 }, i * 0.16);
        later({ type: 'boom', x: m.x, y: m.y, life: 2.6, big: true, seed: Math.random() * 999, mul: 0.9 + m.r / 26, cap: 0.42 }, 0.5); scatter(m.x, m.y, 9 + Math.round(m.r / 3), 1 + m.r / 26, 24);
        if (d < 420) { shake = Math.max(shake, 0.6); flashWhite = Math.max(flashWhite, 0.12); } break;
      case 'part': addFx({ type: 'boom', x: m.x, y: m.y, life: 1.6, big: true, seed: Math.random() * 999, mul: 0.8, cap: 0.26, alt: 14 }); scatter(m.x, m.y, 6, 1.4, 22); break;
      case 'gun': addFx({ type: 'cannon', x: m.x, y: m.y, x2: m.x2, y2: m.y2, w: m.big ? 40 : 15, life: m.big ? 1.9 : 1.05 }); flashWhite = Math.max(flashWhite, m.big ? 0.75 : 0.3); shake = Math.max(shake, m.big ? 1 : 0.55); break;
      case 'burst': addFx({ type: 'boom', x: m.x, y: m.y, life: 1.1, big: false, mul: 2.6, cap: 0.3, alt: (Math.random() - 0.3) * 40, seed: Math.random() * 999 }); shake = Math.max(shake, 0.2); break;
      case 'blast': addFx({ type: 'blast', x: m.x, y: m.y, life: 5.5 }); for (i = 0; i < 7; i++) later({ type: 'boom', x: m.x + (Math.random() - 0.5) * 170, y: m.y + (Math.random() - 0.5) * 170, life: 2.4, big: true, mul: 1.3, cap: 0.36, alt: (Math.random() - 0.5) * 50, seed: i * 31 }, 0.2 + i * 0.22); scatter(m.x, m.y, 46, 3.6, 46); flashWhite = 1; shake = 1; break;
      case 'gatefall': if (big) addFx({ type: 'cannon', x: m.bx, y: m.by, x2: m.x, y2: m.y, w: 30, life: 1.4 }); later({ type: 'blast', x: m.x, y: m.y, life: 4 }, 0.25); scatter(m.x, m.y, 26, 2.2, 34); flashWhite = 0.8; shake = 1; want('gate', { far: 1 }, 5, 8); break;
      case 'jump': addFx({ type: 'jumpf', x: m.x, y: m.y, r: m.r, life: 1.0 }); break;
      case 'jumpout': addFx({ type: 'jumpf', x: m.x, y: m.y, r: m.id === -1 ? 70 : 18, life: 0.9 }); break;
      case 'pod': addFx({ type: 'jumpf', x: m.x, y: m.y, r: 9, life: 0.6, gold: 1 }); break;
      case 'pop': addFx({ type: 'boom', x: m.x, y: m.y, life: 0.45, big: false, mul: 0.45, seed: 1 }); break;
      case 'hit': addFx({ type: 'boom', x: m.x, y: m.y, life: 0.7, big: false, mul: 0.8, alt: (pos3(m.id) || [0, 0, 0])[2], seed: 1 }); break;
    }
  }
  function fleetRadio(m) {
    if (fxOn) FH.radio(m); else { FleetUI.mute = true; FH.radio(m); }
    for (var k in fcRow) fcRow[k].classList.toggle('talk', +k === m.id);
    if (ph === 'muster' && A[m.id]) want('ship', { id: m.id }, 3.9, 4);              // roll call: put each captain's ship on screen while they talk
  }
  function fleetCev(m) {
    if (fxOn) FleetUI.cev(m);
    switch (m.ev) {
      case 'dread': flashWhite = 0.7; flashRed = 1; shake = 1; setTimeout(function () { want('big', {}, 8, 8); }, 60); break;
      case 'exposed': flashWhite = Math.max(flashWhite, 0.3); want('core', {}, 4.5, 6); break;
      case 'crippled': rel_ = null; shake = 1; flashWhite = 0.8; flashRed = 1; addSparks(80); cam.cutT = 0.5; break;
      case 'retreat': flashRed = 1; break;
      case 'jump': rel_ = null; flashWhite = 1; streak = 1; break;
    }
  }

  // ---- every frame
  function fleetUpdate(dt, t) {
    var k = 1 - Math.exp(-dt * 12), id, o;
    for (id in A) { o = A[id]; var dh = angDiff(o.h, o.th); o.x += (o.tx - o.x) * k; o.y += (o.ty - o.y) * k; o.h = norm360(o.h + dh * k); o.bank += (clamp(dh * -0.09, -0.6, 0.6) - o.bank) * Math.min(1, dt * 3); }
    if (big) { big.x += (big.tx - big.x) * k; big.y += (big.ty - big.y) * k; big.h = norm360(big.h + angDiff(big.h, big.th) * k); }
    for (var i = chunks.length - 1; i >= 0; i--) { o = chunks[i]; if (t - o.born > o.life) { chunks.splice(i, 1); continue; } o.x += o.vx * dt; o.y += o.vy * dt; o.alt += o.va * dt; var dr = Math.exp(-dt * 0.35); o.vx *= dr; o.vy *= dr; o.va *= dr; }
  }

  // ---- relay cameras
  function danger() {
    if (!S || !S.fleet) return false;
    var f = S.fleet;
    if (f.crip || (f.big && f.big.gun && f.big.gun.us) || (S.shield < 14 && f.onMe > 0)) return true;
    for (var q in TQ) if (TQ[q].o === 'e' && Math.hypot(TQ[q].x - ship.x, TQ[q].y - ship.y) < 150) return true;
    return false;
  }
  // pri: 3 nice to have, 5 worth a cut, 8 and up cannot be missed (and does not care that somebody is shooting at us)
  function want(kind, o, secs, pri) {
    var t = now();
    if (!relayOn && pri < 9) return;
    if (rel_ && rel_.pri > pri) return;
    if (pri < 5 && ph !== 'muster' && t < relayGap) return;
    if (pri < 8 && danger()) return;
    if (rel_ && rel_.kind === kind && rel_.id === o.id) { rel_.until = Math.max(rel_.until, t + secs); return; }
    rel_ = { kind: kind, t0: t, until: t + secs, pri: pri, side: Math.random() < 0.5 ? -1 : 1, id: o.id, far: o.far };
    relayGap = t + secs + 32; cam.cutT = 0.3;
  }
  function camTo(px, py, h, lx, ly, alt, frac, off) {
    var Z = Math.max(20, Math.hypot(lx - px, ly - py));
    cam.px = px; cam.py = py; cam.dir = norm360(bearing(px, py, lx, ly) + (off || 0)); CAMH = h; CY = H * (frac || 0.5) - F * (h - alt) / Z;
  }
  function centre() { var n = 0, x = 0, y = 0; for (var k in A) { x += A[k].x; y += A[k].y; n++; } return n ? [x / n, y / n] : [ship.x, ship.y]; }
  function fleetDirector(dt, t) {
    var r = rel_, h, c, s;
    if (status === 'briefing' || away || (status === 'won' && !r)) {       // the fleet at rest
      c = away ? [ship.x, ship.y] : centre(); orbitA += dt * 3; h = (200 + 28 * Math.sin(orbitA * 0.05)) * D2R; s = away ? 285 : 330;
      camTo(c[0] + Math.sin(h) * s, c[1] - Math.cos(h) * s, 62, c[0], c[1], 0, 0.5, status === 'briefing' ? 22 : status === 'active' ? 0 : 24);
      setText($('camLbl'), status === 'briefing' ? 'Fleet view' : away ? 'The far side' : 'After the battle'); return true;
    }
    if (!r) return false;
    if (t > r.until || status !== 'active' || (r.pri < 8 && danger() && t - r.t0 > 0.6)) { rel_ = null; cam.cutT = 0.25; cam.dir = ship.h; return false; }
    var u = t - r.t0, sd = r.side, name = 'Relay';
    if (r.kind === 'ship') {
      var a = A[r.id]; if (!a) { if (r.last) { camTo(r.last[0], r.last[1], r.last[2], r.last[3], r.last[4], 0, 0.5); r.until = Math.min(r.until, t + 2.6); if (!r.gone) { r.gone = true; r.until = t + 2.6; } setText($('camLbl'), 'Signal lost'); return true; } rel_ = null; return false; }
      s = a.sc; h = (a.h + sd * (148 - u * 4)) * D2R; var D = s * (ph === 'muster' ? 3.5 : 4.4);
      camTo(a.x + Math.sin(h) * D, a.y - Math.cos(h) * D, a.alt + s * 0.95, a.x, a.y, a.alt, 0.48); r.last = [cam.px, cam.py, CAMH, a.x, a.y]; name = a.r.name;
    } else if (r.kind === 'orbit') {
      c = centre(); h = (235 + u * 9) * D2R; camTo(c[0] + Math.sin(h) * 300, c[1] - Math.cos(h) * 300, 80 - u * 5, c[0], c[1], 0, 0.5); name = 'Fleet view';
    } else if (r.kind === 'gate') {
      var G = info.fleet.gate; h = (42 + sd * 34) * D2R; var gd = r.far ? 330 : 235; camTo(G.x + Math.sin(h) * gd, G.y - Math.cos(h) * gd, 46, G.x, G.y, 10, 0.5); name = 'Harrow Gate';
    } else {
      if (big) r.big = { x: big.x, y: big.y, h: big.h };                      // it may blow up while we are looking at it
      else if (!r.big || r.kind !== 'death') { rel_ = null; return false; }
      var bg_ = big || r.big;
      h = bg_.h * D2R; var fx_ = Math.sin(h), fy_ = -Math.cos(h), rx = Math.cos(h) * sd, ry = Math.sin(h) * sd, q;
      if (r.kind === 'big') { q = 300 - u * 9; r.clear = 0.72; camTo(bg_.x + fx_ * q + rx * 74, bg_.y + fy_ * q + ry * 74, -14 + u * 3, bg_.x + fx_ * 40, bg_.y + fy_ * 40, 10, 0.5); }
      else if (r.kind === 'gun') camTo(bg_.x + fx_ * 250 + rx * 260, bg_.y + fy_ * 250 + ry * 260, 74, bg_.x + fx_ * 150, bg_.y + fy_ * 150, 0, 0.5);
      else if (r.kind === 'core') camTo(bg_.x - fx_ * 300 + rx * 120, bg_.y - fy_ * 300 + ry * 120, 70, bg_.x, bg_.y, 10, 0.48);
      else { h = (bg_.h + 118 + u * 5) * D2R; q = 330 + u * 9; camTo(bg_.x + Math.sin(h) * q, bg_.y - Math.cos(h) * q, 58 + u * 3, bg_.x, bg_.y, 6, 0.48); }
      var nb = null, nd = 1e9; for (var k in A) { var dd = Math.hypot(A[k].x - cam.px, A[k].y - cam.py); if (dd < nd) { nd = dd; nb = A[k]; } }
      name = nb ? nb.r.name : 'Relay';
    }
    setText($('camLbl'), name);
    return true;
  }

  // ---- drawing
  function trail(e, c, sc, m, col, spd) {
    var h = e.h * D2R, L = 8 + (spd == null ? 11 : spd) * 1.9, bx = -Math.sin(h), by = Math.cos(h), a = toCam(e.x + bx * sc * 0.9, e.y + by * sc * 0.9), b = toCam(e.x + bx * (sc * 0.9 + L), e.y + by * (sc * 0.9 + L));
    if (a.z < NEAR || b.z < NEAR || a.z > 900) return;
    var y = F * (CAMH - (e.alt || 0)), x0 = CX + F * a.x / a.z, y0 = CY + y / a.z, x1 = CX + F * b.x / b.z, y1 = CY + y / b.z;
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    var gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, 'rgba(' + col.join(',') + ',0.55)'); gr.addColorStop(1, 'rgba(' + col.join(',') + ',0)');
    g.strokeStyle = gr; g.lineWidth = clamp(sc * 0.12 * F / a.z, 1, 14); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    g.globalCompositeOperation = 'source-over';
  }
  function burning(c, sc, alt, t, id, k) {
    var z = Math.max(c.z, 6), n = k > 0.75 ? 4 : 2; g.globalCompositeOperation = 'lighter';
    for (var i = 0; i < n; i++) {
      var ph_ = id * 1.7 + i * 2.1, ox = Math.sin(ph_ * 3.3) * sc * 0.4, oy = Math.cos(ph_ * 2.2) * sc * 0.16, fl = 0.55 + 0.45 * Math.sin(t * (9 + i * 3) + ph_) * Math.sin(t * 5.3 + ph_ * 2);
      var sx = CX + F * (c.x + ox) / z, sy = CY - F * (alt + oy - CAMH) / z, r = sc * (0.22 + 0.2 * k) * fl * F / z;
      drawGlow(sx, sy, Math.max(2, r), [255, 120, 30], 0.75 * k); drawGlow(sx, sy - r * 0.5, Math.max(1.5, r * 0.55), [255, 220, 130], 0.7 * k);
    }
    g.globalCompositeOperation = 'source-over';
  }
  function drawAlly(a, c, t) {
    var o = { s: a.sc, yaw: angDiff(cam.dir, a.h) * D2R, alpha: 1, y: a.alt, roll: a.bank };
    if (a.sc * F / c.z < 5) { g.fillStyle = 'rgba(190,215,240,0.9)'; g.fillRect(CX + F * c.x / c.z - 1.5, CY - F * (a.alt - CAMH) / c.z - 1.5, 3, 3); return; }
    trail(a, c, a.sc, null, allyModel[a.id].engCol, a.spd);
    drawModel(allyModel[a.id], c.x, c.z, o); modelGlows(allyModel[a.id], c.x, c.z, o, t);
    if (a.k < 0.6) burning(c, a.sc, a.alt, t, a.id, 1 - a.k);
    if (rel_ || (status !== 'active' && !away)) return;
    var z = Math.max(c.z, 6), sx = CX + F * c.x / z, sy = CY - F * (a.alt - CAMH) / z, top = sy - a.sc * 0.75 * F / z - 8, ord = S.fleet.ord && S.fleet.ord.tgt === a.id;
    if (sx < 90 || sx > W - 90 || (c.z > 620 && !ord)) return;
    g.font = Math.round(clamp(W / 100, 10, 15)) + HF; g.textAlign = 'center'; g.fillStyle = ord ? 'rgba(255,210,110,0.95)' : a.on >= 2 ? 'rgba(255,170,140,0.9)' : 'rgba(150,200,245,0.72)';
    g.fillText(a.r.name, sx, top - 5);
    if (a.k < 0.97 || ord) { var bw = clamp(a.sc * 1.5 * F / z, 30, 90); g.fillStyle = 'rgba(16,20,34,0.8)'; g.fillRect(sx - bw / 2, top, bw, 3); g.fillStyle = a.k < 0.35 ? '#ee5a44' : '#99ccff'; g.fillRect(sx - bw / 2, top, bw * clamp(a.k, 0, 1), 3); }
  }
  function drawBig(b, c, t) {
    var m = b.m, dying = m.dead, o = { s: 1, yaw: angDiff(cam.dir, b.h) * D2R, alpha: 1, y: 0, clip: true };
    var age = t - b.born; if (age < 1.2) o.tint = [190, 215, 255, clamp(1 - age / 1.2, 0, 1)]; else if (dying) o.tint = [255, 120, 40, 0.18 + 0.16 * Math.sin(t * 17)];
    drawModel(CERB, c.x, c.z, o);
    if (!dying || Math.sin(t * 23) > 0) modelGlows(CERB, c.x, c.z, o, t);
  }
  function drawPart(key, t) {
    var p = place3(big, PART3[key]), c = toCam(p[0], p[1]), alive = big.m.lost.indexOf(key) < 0, face = { genp: -90, gens: 90, gena: 180, tfp: -50, tfs: 50, tap: -130, tas: 130, gun: 0 }[key];
    if (c.z < NEAR + 1) return;
    var M_ = key.charAt(0) === 'g' && key !== 'gun' ? PGEN : key === 'gun' ? null : PTUR, o = { s: 1, yaw: angDiff(cam.dir, norm360(big.h + face)) * D2R, y: p[2], alpha: 1, clip: true };
    if (!alive) o.tint = [20, 16, 20, 0.75];
    if (M_) { drawModel(M_, c.x, c.z, o); if (alive) { modelGlows(M_, c.x, c.z, o, t); if (M_ === PGEN) { g.globalCompositeOperation = 'lighter'; drawGlow(CX + F * c.x / c.z, CY - F * (p[2] + 4 - CAMH) / c.z, (15 + 3 * Math.sin(t * 5 + face)) * F / c.z, [70, 230, 210], 0.5); g.globalCompositeOperation = 'source-over'; } } }
    if (!alive) burning(c, 17, p[2] + 4, t, face + 200, 0.9);
    // what is it, and is it ours
    if (!rel_ && status === 'active' && alive && S.combat) S.combat.enemies.forEach(function (e) {
      if (e.key !== key) return;
      var ord = S.fleet.ord && S.fleet.ord.tgt === e.id, sel = S.combat.target === e.id; if (!ord && !sel) return;
      bracket(CX + F * c.x / c.z, CY - F * (p[2] + 3 - CAMH) / c.z, clamp(15 * F / c.z, 14, 90), sel ? '#ffcc66' : 'rgba(255,204,102,0.65)', e.name + '  ' + Math.round(Math.hypot(e.x - ship.x, e.y - ship.y)), e.hull / e.hullMax);
    });
  }
  function bracket(sx, sy, b, col, label, frac) {
    var k = b * 0.32; g.strokeStyle = col; g.lineWidth = 2;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q) { g.beginPath(); g.moveTo(sx + q[0] * b, sy + q[1] * (b - k)); g.lineTo(sx + q[0] * b, sy + q[1] * b); g.lineTo(sx + q[0] * (b - k), sy + q[1] * b); g.stroke(); });
    if (label) { g.fillStyle = col; g.font = Math.round(clamp(W / 90, 11, 16)) + HF; g.textAlign = 'center'; g.fillText(label, sx, sy - b - 11); }
    if (frac != null) { g.fillStyle = 'rgba(30,20,24,0.8)'; g.fillRect(sx - b, sy - b - 7, b * 2, 3); g.fillStyle = '#ff9900'; g.fillRect(sx - b, sy - b - 7, b * 2 * clamp(frac, 0, 1), 3); }
  }
  // a strip along the ground plane from a to b, w units wide; used for the line of fire and for the shot itself
  function strip(ax, ay, bx, by, w, alt, fill) {
    var L = [], R = [], n = 14, dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w, ny = dx / l * w;
    for (var i = 0; i <= n; i++) { var u = i / n, x = ax + dx * u, y = ay + dy * u, p = toCam(x + nx, y + ny), q = toCam(x - nx, y - ny); if (p.z < NEAR * 2 || q.z < NEAR * 2) { if (L.length) break; continue; } L.push([CX + F * p.x / p.z, CY - F * (alt - CAMH) / p.z]); R.push([CX + F * q.x / q.z, CY - F * (alt - CAMH) / q.z]); }
    if (L.length < 2) return;
    g.fillStyle = fill; g.beginPath(); L.concat(R.reverse()).forEach(function (p, i) { if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.closePath(); g.fill();
  }
  function tube(ax, ay, bx, by, w, alt, layers) {          // a glowing beam with real thickness: width follows distance
    var pts = [], n = 18, i;
    for (i = 0; i <= n; i++) { var c = toCam(ax + (bx - ax) * i / n, ay + (by - ay) * i / n); if (c.z < NEAR * 2) { if (pts.length) break; continue; } pts.push([CX + F * c.x / c.z, CY - F * (alt - CAMH) / c.z, Math.min(H * 0.5, w * F / c.z)]); }
    if (pts.length < 2) return;
    layers.forEach(function (la) {
      g.fillStyle = la[1]; g.beginPath();
      for (i = 0; i < pts.length; i++) { var p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)], dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy) || 1; p[3] = -dy / l * p[2] * la[0]; p[4] = dx / l * p[2] * la[0]; if (i) g.lineTo(p[0] + p[3], p[1] + p[4]); else g.moveTo(p[0] + p[3], p[1] + p[4]); }
      for (i = pts.length - 1; i >= 0; i--) g.lineTo(pts[i][0] - pts[i][3], pts[i][1] - pts[i][4]);
      g.closePath(); g.fill();
    });
  }
  function fleetBeam(b, life) {
    var p, q, col;
    if (b.ff) { p = pos3(b.a); q = b.b === -1 ? [b.x, b.y, 0] : pos3(b.b); col = b.a < 100 ? [105, 185, 255] : [255, 84, 60]; if (q && b.b !== -1) q = [q[0] + b.j[0], q[1] + b.j[1], q[2]]; }
    else if (b.from === 'p') { p = pos3(0); q = (b.id && pos3(b.id)) || [b.x2, b.y2, 0]; col = [255, 170, 60]; } else { p = pos3(b.src) || [b.x1, b.y1, 0]; q = pos3(0); col = [255, 84, 60]; }
    if (!p || !q || life > 1) return;
    var a = toCam(p[0], p[1]), c = toCam(q[0], q[1]), pa = p[2], qa = q[2], k;
    if (a.z < NEAR && c.z < NEAR) return;
    if (a.z < NEAR) { k = (NEAR - a.z) / (c.z - a.z); a = { z: NEAR, x: a.x + (c.x - a.x) * k }; pa += (qa - pa) * k; }
    var hitSeen = c.z >= NEAR; if (!hitSeen) { k = (NEAR - c.z) / (a.z - c.z); c = { z: NEAR, x: c.x + (a.x - c.x) * k }; qa += (pa - qa) * k; }
    var x0 = CX + F * a.x / a.z, y0 = CY - F * (pa - CAMH) / a.z, x1 = CX + F * c.x / c.z, y1 = CY - F * (qa - CAMH) / c.z, w = clamp(1.5 * F / ((a.z + c.z) / 2), 1, 7) * (0.5 + 0.5 * life);
    if ((x0 < -50 && x1 < -50) || (x0 > W + 50 && x1 > W + 50)) return;
    var cs = col.join(',');
    g.strokeStyle = 'rgba(' + cs + ',' + (0.28 * life).toFixed(2) + ')'; g.lineWidth = w * 3; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    g.strokeStyle = 'rgba(' + cs + ',' + (0.95 * life).toFixed(2) + ')'; g.lineWidth = w; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,' + (0.7 * life).toFixed(2) + ')'; g.lineWidth = Math.max(0.6, w * 0.35); g.stroke();
    if (hitSeen) drawGlow(x1, y1, clamp(9 * F / c.z, 4, 60) * (0.6 + life), col, life * 0.9);
    if (a.z > NEAR) drawGlow(x0, y0, clamp(4 * F / a.z, 2, 24), col, life * 0.7);
  }
  function drawGate(p, c, z, t, fa) {
    var down = S && S.fleet && S.fleet.down, R = p.r * 1.7, yaw = angDiff(cam.dir, 42) * D2R, cs = Math.cos(yaw), sn = Math.sin(yaw), o = { s: R, yaw: yaw, y: 8, alpha: fa, clip: true };
    if (!down) {
      var pts = [], ok = true, k;
      for (k = 0; k < 28; k++) { var a = k / 28 * PI * 2, lx = Math.cos(a) * R * 0.86, ly = Math.sin(a) * R * 0.86, Z = z - lx * sn, X = c.x + lx * cs; if (Z < NEAR) { ok = false; break; } pts.push([CX + F * X / Z, CY - F * (8 + ly - CAMH) / Z]); }
      if (ok) {
        var sx = CX + F * c.x / z, sy = CY - F * (8 - CAMH) / z, rr = R * F / z, gg = g.createRadialGradient(sx, sy, 0, sx, sy, Math.min(rr, 3000)), pu = 0.75 + 0.25 * Math.sin(t * 1.7);
        gg.addColorStop(0, 'rgba(230,255,248,' + (0.8 * pu).toFixed(2) + ')'); gg.addColorStop(0.35, 'rgba(90,235,210,0.5)'); gg.addColorStop(0.8, 'rgba(40,130,190,0.35)'); gg.addColorStop(1, 'rgba(120,255,230,0.6)');
        g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = gg; g.beginPath(); pts.forEach(function (q, i) { if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.closePath(); g.fill(); g.clip();
        g.lineWidth = Math.max(1, rr * 0.035);
        for (k = 0; k < 5; k++) { g.strokeStyle = 'rgba(190,255,240,0.28)'; g.beginPath(); g.ellipse(sx, sy, rr * (0.2 + k * 0.16) * Math.max(0.05, Math.abs(cs)), rr * (0.2 + k * 0.16), 0, t * (0.9 - k * 0.12) + k, t * (0.9 - k * 0.12) + k + 2.4); g.stroke(); }
        g.restore();
      }
    }
    drawModel(GATE, c.x, z, o); if (!down) modelGlows(GATE, c.x, z, o, t);
  }
  function fleetItems(items, tn) {
    var keep = rel_ && rel_.clear && big ? toCam(big.x, big.y).z * rel_.clear - 60 : 0;      // nobody parks in front of the star of the shot
    function add(x, y, fn, lim, bias) { var c = toCam(x, y); if (c.z < keep && !bias) return; if (c.z > NEAR && (!lim || c.z < lim) && Math.abs(c.x) < c.z * 1.5 + 160) items.push({ z: c.z + (bias || 0), fn: function () { fn(c); } }); }
    var id, f = S.fleet;
    for (id in A) (function (a) { add(a.x, a.y, function (c) { drawAlly(a, c, tn); }); })(A[id]);
    if (rel_ || away || status === 'briefing' || status === 'won') add(ship.x, ship.y, function (c) { var o = { s: SHIP_SCALE.gunship, yaw: angDiff(cam.dir, ship.h) * D2R, y: 0 }; trail({ x: ship.x, y: ship.y, h: ship.h, alt: 0 }, c, 15, null, [255, 180, 90], ship.speed); drawModel(USM, c.x, c.z, o); modelGlows(USM, c.x, c.z, o, tn); });
    if (away) return;
    f.pods.forEach(function (p) { add(p[1], p[2], function (c) {
      var o = { s: 5, yaw: tn * 0.4 + p[0], pitch: tn * 0.3, y: ((p[0] * 7) % 13) - 6 }; drawModel(POD, c.x, c.z, o); modelGlows(POD, c.x, c.z, o, tn);
      if (rel_ || c.z > 520) return; var sx = CX + F * c.x / c.z, sy = CY - F * (o.y - CAMH) / c.z; g.fillStyle = 'rgba(255,224,138,0.85)'; g.font = Math.round(clamp(W / 100, 10, 14)) + HF; g.textAlign = 'center'; g.fillText('POD  ' + p[3], sx, sy - 9 * F / c.z - 6);
    }); });
    chunks.forEach(function (k) { add(k.x, k.y, function (c) { var age = tn - k.born; drawModel(CHUNKS[k.m], c.x, c.z, { s: k.s, spin: k.ph + tn * k.sp, pitch: tn * k.sp * 0.7, y: k.alt, alpha: clamp((k.life - age) / 6, 0, 1) }); if (age < 9) { g.globalCompositeOperation = 'lighter'; drawGlow(CX + F * c.x / c.z, CY - F * (k.alt - CAMH) / c.z, k.s * 0.9 * F / c.z, [255, 130, 40], (1 - age / 9) * 0.6); g.globalCompositeOperation = 'source-over'; } }, 760); });
    if (big) {
      var gn = big.m.gun;
      if (gn) {
        var mz = place3(big, [0, 4, 124]), aim = gn.aim * D2R, k = 1 - gn.t / gn.of;
        items.push({ z: 99999, fn: function () { strip(mz[0], mz[1], mz[0] + Math.sin(aim) * 680, mz[1] - Math.cos(aim) * 680, gn.half, -3, 'rgba(255,60,40,' + (gn.lock ? 0.2 + 0.12 * Math.sin(tn * 24) : 0.05 + 0.1 * k).toFixed(2) + ')'); } });
        add(mz[0], mz[1], function (c) { g.globalCompositeOperation = 'lighter'; var r = (gn.big ? 26 + 60 * k : 9 + 34 * k) * (0.92 + 0.08 * Math.sin(tn * 31)) * F / c.z, sx = CX + F * c.x / c.z, sy = CY - F * (4 - CAMH) / c.z; drawGlow(sx, sy, r, [255, 80, 50], 0.5 + 0.5 * k); drawGlow(sx, sy, r * 0.45, [255, 240, 220], k); g.globalCompositeOperation = 'source-over'; }, 0, -30);
      }
      add(big.x, big.y, function (c) { drawBig(big, c, tn); });
      var bc = toCam(big.x, big.y); if (bc.z <= NEAR && Math.hypot(big.x - cam.px, big.y - cam.py) < 200) items.push({ z: 1, fn: function () { drawBig(big, bc, tn); } });
      ['genp', 'gens', 'gena', 'tfp', 'tfs', 'tap', 'tas', 'gun'].forEach(function (key) { var p = place3(big, PART3[key]), c = toCam(p[0], p[1]); if (c.z > NEAR) items.push({ z: c.z - (PART3[key][1] > 20 ? 46 : 4), fn: function () { drawPart(key, tn); } }); });
      if (big.m.core) add(big.x, big.y, function (c) {                 // the open reactor
        var z = Math.max(c.z, 8), pu = 0.7 + 0.3 * Math.sin(tn * 9), sx = CX + F * c.x / z, sy = CY - F * (24 - CAMH) / z; g.globalCompositeOperation = 'lighter'; drawGlow(sx, sy, 74 * pu * F / z, [255, 160, 40], 0.75); drawGlow(sx, sy, 30 * F / z, [255, 245, 210], 0.95); g.globalCompositeOperation = 'source-over';
        if (!rel_ && S.combat) S.combat.enemies.forEach(function (e) { if (e.key === 'core') bracket(sx, sy, clamp(32 * F / z, 22, 150), '#ffcc66', 'REACTOR  ' + Math.round(Math.hypot(e.x - ship.x, e.y - ship.y)), e.hull / e.hullMax); });
      }, 0, -50);
    }
  }
  function drawFleetFx(f, age, u, tn) {
    if (rel_ && (f.type === 'ripple' || f.type === 'sparks')) return true;
    var c, z, sx, sy, r;
    if (f.type === 'cannon') {
      var l = Math.pow(1 - u, 1.4), w = f.w * (0.5 + 0.9 * Math.min(1, u * 6)) * (0.4 + 0.6 * l);
      g.globalCompositeOperation = 'lighter';
      tube(f.x, f.y, f.x2, f.y2, w, 4, [[2.4, 'rgba(255,50,30,' + (0.22 * l).toFixed(2) + ')'], [1.4, 'rgba(255,90,50,' + (0.4 * l).toFixed(2) + ')'], [0.8, 'rgba(255,190,120,' + (0.8 * l).toFixed(2) + ')'], [0.36, 'rgba(255,255,245,' + l.toFixed(2) + ')']]);
      c = toCam(f.x, f.y); if (c.z > NEAR) drawGlow(CX + F * c.x / c.z, CY - F * (4 - CAMH) / c.z, f.w * 6 * F / c.z, [255, 150, 90], l);
      g.globalCompositeOperation = 'source-over'; return true;
    }
    if (f.type === 'jumpf') {
      c = toCam(f.x, f.y); if (c.z < NEAR) return true;
      z = c.z; sx = CX + F * c.x / z; sy = CY - F * (4 - CAMH) / z; r = f.r * (1 + 2.2 * Math.sqrt(u)) * F / z;
      g.globalCompositeOperation = 'lighter'; drawGlow(sx, sy, r * 1.6, f.gold ? [255, 214, 120] : [130, 235, 255], 1 - u); g.fillStyle = 'rgba(210,245,255,' + ((1 - u) * 0.6).toFixed(2) + ')'; g.fillRect(sx - r * 2.6, sy - r * 0.05 * (1 - u), r * 5.2, Math.max(1, r * 0.1 * (1 - u))); g.globalCompositeOperation = 'source-over'; return true;
    }
    if (f.type === 'blast') {
      c = toCam(f.x, f.y); if (c.z < NEAR) return true;
      z = c.z; sx = CX + F * c.x / z; sy = CY - F * (6 - CAMH) / z; g.globalCompositeOperation = 'lighter';
      var a = Math.pow(1 - u, 1.6), R = 260 * (1 - Math.pow(1 - u, 3)) * F / z, gg = g.createRadialGradient(sx, sy, 0, sx, sy, Math.max(1, R));
      gg.addColorStop(0, 'rgba(255,255,245,' + a.toFixed(2) + ')'); gg.addColorStop(0.2, 'rgba(255,225,150,' + (a * 0.95).toFixed(2) + ')'); gg.addColorStop(0.5, 'rgba(255,120,50,' + (a * 0.6).toFixed(2) + ')'); gg.addColorStop(0.8, 'rgba(140,50,90,' + (a * 0.28).toFixed(2) + ')'); gg.addColorStop(1, 'rgba(60,30,90,0)');
      g.fillStyle = gg; g.fillRect(sx - R, sy - R, R * 2, R * 2);
      for (var i = 0; i < 3; i++) { var ru = clamp(u * 1.5 - i * 0.12, 0, 1), rr = (60 + 720 * Math.sqrt(ru)) * F / z; if (ru <= 0) continue; g.strokeStyle = 'rgba(' + (i ? '255,190,130' : '210,235,255') + ',' + ((1 - ru) * 0.75).toFixed(2) + ')'; g.lineWidth = (10 - i * 2.5) * (1 - ru) + 1; g.beginPath(); g.ellipse(sx, sy, rr, rr * clamp(0.12 + (CAMH) / z, 0.08, 0.5), -0.05, 0, 7); g.stroke(); }
      g.globalCompositeOperation = 'source-over'; return true;
    }
    return false;
  }
  function fleetMarkers() {
    var f = S.fleet, o = f.ord, slot = 0, n = 0;
    function off(x, y) { var c = toCam(x, y); return c.z < NEAR || Math.abs(F * c.x / c.z) > W / 2 - 90; }
    function side(x, y) { return angDiff(cam.dir, bearing(ship.x, ship.y, x, y)); }
    function mk(label, x, y, col) { marker(label + '  ' + Math.round(Math.hypot(x - ship.x, y - ship.y)), side(x, y), col, slot++); }
    if (o && o.x !== null) {
      var a = o.tgt > 0 && o.tgt < 100 ? A[o.tgt] : null, e = o.tgt >= 100 ? E[o.tgt] : null, x = a ? a.x : e ? e.x : o.x, y = a ? a.y : e ? e.y : o.y;
      var nm = a ? a.r.name : e ? e.name : o.now === 'pod' ? 'Escape pod' : o.now === 'leave' ? 'Harrow Gate' : 'Marker';
      if (off(x, y)) mk(nm, x, y, 'rgba(255,204,102,0.95)');
      else if (!e) { var c = toCam(x, y); bracket(CX + F * c.x / c.z, CY - F * ((a ? a.alt : 0) - CAMH) / c.z, clamp((a ? a.sc * 1.2 : 16) * F / c.z, 16, 130), 'rgba(255,204,102,0.75)', a || o.now === 'pod' ? '' : nm); }
    }
    if (f.ph === 'retreat' && !(o && o.now === 'leave') && off(info.fleet.gate.x, info.fleet.gate.y)) mk('Harrow Gate', info.fleet.gate.x, info.fleet.gate.y, 'rgba(140,255,220,0.95)');
    if (big && off(big.x, big.y)) mk('Cerberus', big.x, big.y, 'rgba(255,120,90,0.95)');
    for (var id in E) { var q = E[id]; if (!q.on || q.part || n > 2 || !off(q.x, q.y)) continue; n++; mk(q.name || '', q.x, q.y, 'rgba(255,120,120,0.9)'); }
  }

  // ---- status frame
  function fleetHud(m, common) {
    var ms = m.mission, f = m.fleet, hl = FleetUI.headline(m), t = now(), act = ms.status === 'active', k;
    common(m, world.shieldMax || 60);
    var fuse = act && hl.fuse;
    setText($('clockK'), fuse ? hl.fuse : 'Time'); setText($('clock'), fuse ? fmt(hl.secs) : ms.status === 'briefing' ? 'ready' : '+' + fmt(ms.elapsed || 0)); setCls($('clockBox'), 'clock' + (fuse && (f.fk !== 'flee') ? ' low' : ''));
    var t1 = act ? hl.kick + ':  ' + hl.title : ms.status === 'briefing' ? info.name : ms.end ? ms.end.title : '';
    setText($('objT'), t1); setText($('objS'), !act ? (ms.status === 'briefing' ? (m.show && m.show.on ? 'Unsupervised' : 'Waiting for the captain') : '') : ms.paused ? 'Mission paused' : hl.help); setCls($('objS'), 'obj-s' + (hl.warn && act ? ' bad' : ''));
    $('progF').style.width = Math.round((act ? clamp(hl.p, 0, 1) : 0) * 100) + '%';
    // the captains down the left side
    f.al.forEach(function (a) { var h = clamp(a[4] / FleetUI.ally(a[0]).hull, 0, 1), d = fcRow[a[0]]; if (!d) return; var talk = d.classList.contains('talk') && commsBox.classList.contains('on'); d.className = 'fc' + (h < 0.35 ? ' bad' : h < 0.7 ? ' hurt' : '') + (talk ? ' talk' : ''); d.querySelector('u').style.width = h * 100 + '%'; });
    f.out.forEach(function (o) { var d = fcRow[o[0]]; if (d) d.className = 'fc ' + (o[1] ? 'home' : 'lost'); });
    // the dreadnought
    var b = f.big, bb = $('bigBar');
    if (b && act && !b.dead && f.ph !== 'won' && !f.home) {
      setCls(bb, 'bigbar on' + (b.core ? ' core' : '')); bb.querySelector('i').style.width = b.hull + '%';
      var pip = function (keys) { return keys.map(function (q) { return '<s' + (b.lost.indexOf(q) >= 0 ? ' class="x"' : '') + '></s>'; }).join(''); };
      var h_ = b.core ? 'reactor exposed' : 'generators ' + pip(['genp', 'gens', 'gena']) + '  turrets ' + pip(['tfp', 'tfs', 'tap', 'tas']) + '  gun ' + pip(['gun']);
      if (bb._h !== h_) { bb._h = h_; $('bigParts').innerHTML = h_; }
    } else setCls(bb, 'bigbar');
    // banner: only for the things you must not miss
    var ban = $('banner'), txt = '', cls = 'banner on red', since = t - phAt, w = act ? FleetUI.warning(m) : '';
    if (!act || ms.paused || f.home) txt = '';
    else if (w && !f.crip) txt = b.gun.lock ? 'Main gun locked: MOVE' : 'We are in its line of fire';
    else if (f.crip) { txt = 'Crippled'; cls = 'banner on amber'; }
    else if (f.ph === 'brawl' && since < 7) txt = 'Battle stations';
    else if (f.ph === 'cerb' && since < 9) txt = 'All ships: Cerberus';
    else if (f.ph === 'run' && since < 7) { txt = 'Reactor exposed'; cls = 'banner on amber'; }
    else if (f.ph === 'retreat' && since < 10) txt = 'Fall back to the gate';
    else if (f.ph === 'won' && since < 6 && f.how !== 'fled') { txt = 'It is breaking up: get clear'; cls = 'banner on amber'; }
    if (txt) { setText(ban, txt); setCls(ban, cls); } else setCls(ban, 'banner');
    setCls($('ring'), act && !ms.paused && !rel_ && (w || m.hull < 35 || (f.onMe > 1 && m.shield < 25)) ? 'red' : act && f.ph === 'retreat' && !f.home ? 'amber' : '');
    if (!act && ms.status !== 'briefing') commsBox.classList.remove('on');
    updateCard(m);
  }
  function fleetCard(m) {
    var ms = m.mission, e = ms.end;
    if (ms.status === 'briefing') return '<h1>' + esc(info.name) + '</h1><p>' + esc(info.briefing) + '</p>' + FleetUI.briefing() + '<div class="wait">Waiting for the captain</div>';
    return '<div class="kick">' + esc(info.name) + '  •  ' + (e.result === 'won' ? 'the line held' : 'the line broke') + '</div><h1>' + esc(e.title) + '</h1><p>' + esc(e.text) + '</p>' + FleetUI.report(e) + '<div class="wait">' + e.crewHome + ' of ' + e.crewTotal + ' cats home</div>';
  }

  // Strong machines get a sharper picture, weak ones a softer one. Fleet battles only.
  function tuneQuality(dt, cost) {
    perf.dt += (dt - perf.dt) * 0.03; perf.cost += (cost - perf.cost) * 0.03;
    var max = Math.min(1920, window.innerWidth || 1280);
    if (!perf.lock && perf.dt < 18 && perf.cost < 6 && capW < max) { if (++perf.good > 240) { perf.good = 0; capW = Math.min(max, capW + 320); resize(); } } else perf.good = 0;
    if (perf.dt > 27 && capW > 800) { if (++perf.bad > 70) { perf.bad = 0; perf.lock = true; capW -= 240; perf.dt = 20; resize(); } } else perf.bad = 0;
  }

  // ------------------------------------------------------------------ drawing
  function drawBackground(t) {
    var gr = g.createLinearGradient(0, 0, 0, H);
    var storm = info && info.flavor === 'storm';
    gr.addColorStop(0, storm ? '#0a0716' : '#01030a'); gr.addColorStop(0.5, storm ? '#1a0f26' : '#040918'); gr.addColorStop(1, storm ? '#0b0710' : '#01030a');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // gas clouds on the celestial sphere
    for (var i = 0; i < hazes.length; i++) {
      var h = hazes[i], a = angDiff(cam.dir, h.az);
      if (Math.abs(a) > FOV / 2 + h.rad) continue;
      var sx = CX + F * Math.tan(a * D2R), sy = CY - F * Math.tan(h.el * D2R), rr = F * Math.tan(h.rad * D2R), col = h.c;
      var gg = g.createRadialGradient(sx, sy, 0, sx, sy, rr);
      gg.addColorStop(0, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + h.a + ')'); gg.addColorStop(1, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',0)');
      g.fillStyle = gg; g.fillRect(sx - rr, sy - rr, rr * 2, rr * 2);
    }
    // stars
    var buckets = [[], [], []], half = FOV / 2 + 3;
    for (var s = 0; s < stars.length; s++) {
      var st = stars[s], da = angDiff(cam.dir, st.az);
      if (da > half || da < -half) continue;
      var ca = Math.cos(da * D2R), sy2 = CY - F * Math.tan(st.el * D2R) / ca;
      if (sy2 < -4 || sy2 > H + 4) continue;
      buckets[st.c].push(CX + F * Math.tan(da * D2R), sy2, st.m, s);
    }
    var tw = t * 2.2, fogDim = S && S.sensor && S.sensor.nebula ? 0.55 : 1;
    var cols = ['230,236,255', '170,200,255', '255,225,180'];
    for (var b = 0; b < 3; b++) {
      var arr = buckets[b];
      for (var k = 0; k < arr.length; k += 4) {
        var m = arr[k + 2], sz = 0.7 + m * 2.1, al = (0.3 + m * 0.7) * (0.85 + 0.15 * Math.sin(tw + arr[k + 3])) * fogDim;
        g.fillStyle = 'rgba(' + cols[b] + ',' + al.toFixed(2) + ')'; g.fillRect(arr[k] - sz / 2, arr[k + 1] - sz / 2, sz, sz);
        if (m > 0.78) { g.fillRect(arr[k] - sz * 2.2, arr[k + 1] - 0.4, sz * 4.4, 0.8); g.fillRect(arr[k] - 0.4, arr[k + 1] - sz * 2.2, 0.8, sz * 4.4); }
      }
    }
  }

  function drawDust() {
    var vz = dust.vz || 0;
    if (vz < 6) return;
    var n = streak > 0.05 ? dust.length : 100, len = 0.05 + streak * 0.05, a0 = clamp(vz / 520, 0.12, 0.75) + streak * 0.25, maxL = W * (0.04 + streak * 0.3);
    g.lineCap = 'round';
    for (var i = 0; i < n; i++) {
      var d = dust[i], z = d.z, x1 = CX + F * d.x / z, y1 = CY + F * d.y / z, z0 = z + vz * len, x0 = CX + F * d.x / z0, y0 = CY + F * d.y / z0;
      var ddx = x0 - x1, ddy = y0 - y1, dl = Math.hypot(ddx, ddy);
      if (dl > maxL) { x0 = x1 + ddx * maxL / dl; y0 = y1 + ddy * maxL / dl; }       // near particles would otherwise smear across the screen
      var al = a0 * clamp(1.1 - z / 1300, 0.08, 1);
      g.strokeStyle = streak > 0.4 ? 'rgba(190,215,255,' + al.toFixed(2) + ')' : 'rgba(200,220,255,' + (al * 0.8).toFixed(2) + ')';
      g.lineWidth = clamp(240 / z, 0.5, 2);
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    }
  }

  function poiVisibleRadius(p) { return p.r; }
  function drawPois(items, t) {
    if (away) return;
    for (var id in pois) {
      var p = pois[id], c = toCam(p.x, p.y);
      if (p.type === 'nebula') { drawNebula(p, c, t); continue; }
      if (p.type === 'asteroids') { rocksFor(p, items, t); continue; }
      if (c.z < NEAR + 2) continue;
      var rpx = Math.max(p.r, 25) * 1.7 * F / c.z, sx = CX + F * c.x / c.z;
      if (Math.abs(sx - CX) > W / 2 + rpx) continue;
      (function (p, c) { items.push({ z: c.z, fn: function () { drawPoiBody(p, c, t); } }); })(p, c);
    }
  }
  function drawPoiBody(p, c, t) {
    var z = Math.max(c.z, 8), sx = CX + F * c.x / z, sy = CY + F * CAMH / z, fa = clamp((now() - p.born) / 1.8, 0, 1);   // new contacts fade in
    if (p.type === 'planet') {
      var R = p.r * 1.25 * F / z, sp = planetSprite(p), sc = R / (768 * 0.4);
      g.globalAlpha = fa; if (R > 6) g.drawImage(sp, sx - 384 * sc, sy - 384 * sc, 768 * sc, 768 * sc); g.globalAlpha = 1;
    } else if (p.type === 'starbase') {
      var o = { s: p.r * 1.35, yaw: 0, spin: t * 0.12, pitch: 0.5, roll: 0.0, y: 0, alpha: fa };
      drawModel(STATION, c.x, z, o); modelGlows(STATION, c.x, z, o, t);
    } else if (p.type === 'gate') { drawGate(p, c, z, t, fa);
    } else if (p.type === 'derelict') {
      var od = { s: p.r * 1.5, yaw: 0, spin: t * 0.07, pitch: Math.sin(t * 0.11) * 0.5 + 0.3, roll: t * 0.05, y: 0, alpha: fa };
      if (!p._m) p._m = THING[p.id] || WRECK;
      drawModel(p._m, c.x, z, od); modelGlows(p._m, c.x, z, od, t);
    } else if (p.type === 'beacon') {
      var ob = { s: p.r * 1.7, yaw: 0, spin: t * 0.2, pitch: 0.0, roll: 0, y: -p.r * 0.5, alpha: fa };
      var bm = THING[p.id] || BEACON; drawModel(bm, c.x, z, ob); modelGlows(bm, c.x, z, ob, t);
      var pr = (t * 0.8) % 1, sr = p.r * 4 * pr * F / z; g.strokeStyle = 'rgba(255,150,100,' + (0.5 * (1 - pr)).toFixed(2) + ')'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(sx, sy - p.r * 0.3 * F / z, sr, sr * 0.45, 0, 0, 7); g.stroke();
    } else if (p.type === 'anomaly') {
      var R2 = p.r * 1.3 * F / z; if (R2 < 4) return;
      var w2 = R2 * 0.72, h2 = R2 * 0.95, yc = sy - R2 * 0.25, rr = w2 * 0.9, door = function (k) {        // an arched opening, k = how big
        g.beginPath(); g.moveTo(sx - w2 * k, yc + h2 * k); g.lineTo(sx - w2 * k, yc - h2 * k + rr * k); g.arcTo(sx - w2 * k, yc - h2 * k, sx, yc - h2 * k, rr * k); g.arcTo(sx + w2 * k, yc - h2 * k, sx + w2 * k, yc - h2 * k + rr * k, rr * k); g.lineTo(sx + w2 * k, yc + h2 * k); g.closePath();
      };
      g.globalAlpha = fa;
      var halo = g.createRadialGradient(sx, yc, R2 * 0.6, sx, yc, R2 * 1.7); halo.addColorStop(0, 'rgba(120,110,255,0.4)'); halo.addColorStop(1, 'rgba(80,200,255,0)'); g.fillStyle = halo; g.fillRect(sx - R2 * 1.8, yc - R2 * 1.8, R2 * 3.6, R2 * 3.6);
      door(1.13); g.fillStyle = '#5c6278'; g.fill(); door(1); g.save(); g.clip();
      var gg = g.createRadialGradient(sx, yc, R2 * 0.05, sx, yc, R2 * 1.2);
      gg.addColorStop(0, 'rgba(0,0,0,1)'); gg.addColorStop(0.3, 'rgba(16,6,44,1)'); gg.addColorStop(0.65, 'rgba(110,60,220,1)'); gg.addColorStop(1, 'rgba(90,210,255,1)'); g.fillStyle = gg; g.fillRect(sx - R2 * 1.3, yc - R2 * 1.3, R2 * 2.6, R2 * 2.6);
      g.lineWidth = Math.max(1, R2 * 0.03);
      for (var k = 0; k < 4; k++) { g.strokeStyle = 'rgba(' + (k % 2 ? '190,170,255' : '140,230,255') + ',0.6)'; g.beginPath(); g.arc(sx, yc, R2 * (0.25 + k * 0.17), t * (0.7 + k * 0.3) + k, t * (0.7 + k * 0.3) + k + 2.1); g.stroke(); }
      var sw = Math.sin(t * 1.3) * 0.5 + Math.sin(t * 3.1) * 0.12, bot = yc - h2 * 0.94 + h2 * 1.86 * Math.cos(sw), bw_ = w2 * (0.94 + sw * 0.22);                                              // the flap: hinged at the top, swinging both ways
      g.fillStyle = 'rgba(190,205,235,0.34)'; g.strokeStyle = 'rgba(230,240,255,0.7)'; g.beginPath(); g.moveTo(sx - w2 * 0.9, yc - h2 * 0.9); g.lineTo(sx + w2 * 0.9, yc - h2 * 0.9); g.lineTo(sx + bw_, bot); g.lineTo(sx - bw_, bot); g.closePath(); g.fill(); g.stroke();
      g.restore();
      g.globalAlpha = 1;
    }
  }
  function drawNebula(p, c, t) {
    if (!p._b) { var r = rng(hash(p.id)); p._b = []; for (var i = 0; i < 9; i++) { var a = r() * PI * 2, d = Math.sqrt(r()) * p.r * 0.75; p._b.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, r: p.r * (0.35 + r() * 0.35), h: r() }); } }
    var cold = p.id === 'underbed', i2;
    g.globalCompositeOperation = 'lighter';
    for (i2 = 0; i2 < p._b.length; i2++) {
      var b = p._b[i2], bc = toCam(b.x, b.y);
      if (bc.z < 20) continue;
      var rr = b.r * F / bc.z, sx = CX + F * bc.x / bc.z, sy = CY + F * CAMH / bc.z;
      if (Math.abs(sx - CX) > W / 2 + rr || rr < 3) continue;
      var col = cold ? (b.h < 0.5 ? '70,90,170' : '110,70,150') : (b.h < 0.5 ? '170,70,140' : '90,110,200');
      var gg = g.createRadialGradient(sx, sy, 0, sx, sy, Math.min(rr, 2400)); gg.addColorStop(0, 'rgba(' + col + ',0.20)'); gg.addColorStop(1, 'rgba(' + col + ',0)');
      g.fillStyle = gg; g.fillRect(sx - rr, sy - rr, rr * 2, rr * 2);
    }
    g.globalCompositeOperation = 'source-over';
  }
  function rocksFor(p, items, t) {
    if (!p._r) { var r = rng(hash(p.id)); p._r = []; for (var i = 0; i < 90; i++) { var a = r() * PI * 2, d = Math.sqrt(r()) * p.r; p._r.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, s: 3 + r() * 8, m: Math.floor(r() * 4), sp: (r() - 0.5) * 0.6, yy: (r() - 0.5) * 30, ph: r() * 6 }); } }
    var near = Math.hypot(p.x - ship.x, p.y - ship.y) < p.r + 700;
    if (!near) return;
    for (var k = 0; k < p._r.length; k++) {
      var rk = p._r[k], c = toCam(rk.x, rk.y);
      if (c.z < NEAR + 3 || c.z > 900 || Math.abs(c.x) > c.z * 1.2 + 30) continue;
      (function (rk, c) { items.push({ z: c.z, fn: function () { drawModel(ROCKS[rk.m], c.x, c.z, { s: rk.s, yaw: 0, spin: t * rk.sp + rk.ph, pitch: t * rk.sp * 0.7, roll: rk.ph, y: rk.yy }); } }); })(rk, c);
    }
  }

  var ENEMY_COL = { hound: [255, 110, 110], terrier: [255, 130, 190], mastiff: [190, 140, 255], drone: [120, 230, 205] };
  function drawEnemy(e, c, t) {
    if (e.part) return;                                     // drawn with the dreadnought
    var rel = angDiff(cam.dir, e.h), age = t - e.born, a = clamp(age / 0.7, 0, 1), o;
    var sc = SHIP_SCALE[e.type] || 20, m = MODELS[e.type] || MODELS.hound;
    var alt = e.alt || 0;
    o = { s: sc, yaw: rel * D2R, alpha: a, y: alt };
    drawModel(m, c.x, c.z, o); modelGlows(m, c.x, c.z, o, t);
    if (S && S.fleet) { trail(e, c, sc, m, [255, 110, 70]); if (e.hull < e.hullMax * 0.55) burning(c, sc, alt, t, e.id, 1 - e.hull / e.hullMax); if (rel_ || !(e.on || S.combat && S.combat.target === e.id || (S.fleet.ord && S.fleet.ord.tgt === e.id))) return; }
    // label + bars above the ship
    var z = Math.max(c.z, 6), sx = CX + F * c.x / z, sy = CY + F * (CAMH - alt) / z, top = sy - sc * 1.3 * F / z - 10, col = ENEMY_COL[e.type] || ENEMY_COL.hound;
    if (sx < 90 || sx > W - 90) return;       // near the edge the side marker takes over
    var sel = S && S.combat && S.combat.target === e.id, bw = clamp(sc * 2.2 * F / z, 44, 120);
    g.font = Math.round(clamp(W / 90, 11, 16)) + HF; g.textAlign = 'center'; g.fillStyle = 'rgba(' + col.join(',') + ',' + (0.95 * a).toFixed(2) + ')';
    g.fillText((e.name || e.type) + '  ' + Math.round(Math.hypot(e.x - ship.x, e.y - ship.y)), sx, top - 12);
    g.fillStyle = 'rgba(30,20,24,0.75)'; g.fillRect(sx - bw / 2, top - 6, bw, 3); g.fillRect(sx - bw / 2, top - 2, bw, 3);
    g.fillStyle = '#99ccff'; g.fillRect(sx - bw / 2, top - 6, bw * clamp(e.shield / (e.shieldMax || 1), 0, 1), 3);
    g.fillStyle = '#ff9900'; g.fillRect(sx - bw / 2, top - 2, bw * clamp(e.hull / (e.hullMax || 1), 0, 1), 3);
    if (sel) {   // target brackets
      var b = Math.max(26, sc * 1.4 * F / z), k2 = b * 0.28, yy = sy - sc * 0.1 * F / z;
      g.strokeStyle = '#ffcc66'; g.lineWidth = 2;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q) { g.beginPath(); g.moveTo(sx + q[0] * b, yy + q[1] * (b - k2)); g.lineTo(sx + q[0] * b, yy + q[1] * b); g.lineTo(sx + q[0] * (b - k2), yy + q[1] * b); g.stroke(); });
    }
  }
  function drawTorp(q, c, t) {
    var z = c.z, sx = CX + F * c.x / z, sy = CY + F * CAMH / z, enemy = q.o === 'e', slow = q.speed < 20, col = q.o === 'x' ? [255, 130, 90] : q.o === 'a' ? [130, 200, 255] : enemy ? (slow ? [150, 255, 120] : [255, 110, 70]) : [120, 190, 255];
    var r = Math.max(3.5, (slow ? 3.4 : 2.4) * F / z);
    g.globalCompositeOperation = 'lighter';
    var pts = q.trail, i;
    if (pts.length > 1) {
      for (i = 1; i < pts.length; i++) {
        var a = toCam(pts[i - 1][0], pts[i - 1][1]), b = toCam(pts[i][0], pts[i][1]);
        if (a.z < NEAR || b.z < NEAR) continue;
        g.strokeStyle = 'rgba(' + col.join(',') + ',' + (0.55 * i / pts.length).toFixed(2) + ')'; g.lineWidth = Math.max(1, r * 0.5 * i / pts.length);
        g.beginPath(); g.moveTo(CX + F * a.x / a.z, CY + F * CAMH / a.z); g.lineTo(CX + F * b.x / b.z, CY + F * CAMH / b.z); g.stroke();
      }
    }
    drawGlow(sx, sy, r * 3, col, 0.9); drawGlow(sx, sy, r * 1.2, [255, 255, 255], 1);
    g.globalCompositeOperation = 'source-over';
    if (enemy && z < 120) { g.fillStyle = 'rgba(255,120,80,' + (0.6 + 0.4 * Math.sin(t * 14)).toFixed(2) + ')'; g.font = Math.round(clamp(W / 80, 12, 20)) + HF; g.textAlign = 'center'; g.fillText('Torpedo', sx, sy - r * 3 - 8); }
  }

  function drawEffects(t, tn) {
    for (var i = 0; i < fx.length; i++) {
      var f = fx[i], age = tn - f.born, u = age / f.life;
      if (age < 0) continue;
      if (drawFleetFx(f, age, u, tn)) continue;
      if (f.type === 'boom') {
        var c = toCam(f.x, f.y); if (c.z < NEAR) continue;
        var ez = c.z, sx = CX + F * c.x / ez, sy = CY + F * (CAMH - (f.alt || 0)) / ez, R = Math.min(H * (f.cap || (f.big ? 0.3 : 0.12)), (f.mul || 1) * (f.big ? 12 + 78 * (1 - Math.pow(1 - u, 2.2)) : 5 + 24 * u) * F / ez);   // a kill at point-blank range must not white out the screen
        var al = Math.pow(1 - u, 1.25);
        g.globalCompositeOperation = 'lighter';
        var gg = g.createRadialGradient(sx, sy, 0, sx, sy, R);
        gg.addColorStop(0, 'rgba(255,250,230,' + al.toFixed(2) + ')'); gg.addColorStop(0.25, 'rgba(255,210,110,' + (al * 0.9).toFixed(2) + ')'); gg.addColorStop(0.6, 'rgba(255,100,30,' + (al * 0.55).toFixed(2) + ')'); gg.addColorStop(1, 'rgba(120,30,10,0)');
        g.fillStyle = gg; g.beginPath(); g.arc(sx, sy, R, 0, 7); g.fill();
        if (f.big) {
          g.strokeStyle = 'rgba(255,230,190,' + (al * 0.5).toFixed(2) + ')'; g.lineWidth = 2 + 4 * (1 - u); g.beginPath(); g.ellipse(sx, sy, R * 1.5, R * 1.5 * 0.35, 0, 0, 7); g.stroke();
          var r2 = rng(Math.floor(f.seed));
          for (var s = 0; s < 26; s++) {
            var ang = r2() * PI * 2, sp = 10 + r2() * 90, el = (r2() - 0.5) * 2, X = c.x + Math.cos(ang) * sp * age, Y = el * sp * age * 0.7 - CAMH * 0 , Z = ez + Math.sin(ang) * sp * age;
            if (Z < NEAR) continue;
            g.fillStyle = 'rgba(255,' + (160 + (s * 7) % 90) + ',90,' + (al * 0.9).toFixed(2) + ')';
            var px = CX + F * X / Z, py = CY - F * (Y - CAMH) / Z, sz = clamp(1.3 * F / Z, 1.2, 5);
            g.fillRect(px - sz / 2, py - sz / 2, sz, sz);
          }
        }
        g.globalCompositeOperation = 'source-over';
      } else if (f.type === 'arrive') {
        var wc = toCam(E[f.id] ? E[f.id].x : f.x, E[f.id] ? E[f.id].y : f.y); if (wc.z < NEAR) continue;
        var wsx = CX + F * wc.x / wc.z, wsy = CY + F * CAMH / wc.z, wr = (8 + 44 * Math.sqrt(u)) * F / wc.z;
        g.globalCompositeOperation = 'lighter';
        drawGlow(wsx, wsy, wr * (1.2 - u * 0.4), [170, 210, 255], (1 - u) * 0.95);
        g.strokeStyle = 'rgba(190,225,255,' + ((1 - u) * 0.7).toFixed(2) + ')'; g.lineWidth = 2; g.beginPath(); g.ellipse(wsx, wsy, wr * 1.3, wr * 0.5, 0, 0, 7); g.stroke();
        g.globalCompositeOperation = 'source-over';
      } else if (f.type === 'bubble') {
        var e = E[f.id]; if (!e) continue;
        var bc = toCam(e.x, e.y); if (bc.z < NEAR) continue;
        var br = (SHIP_SCALE[e.type] || 20) * 1.25 * F / bc.z, bx = CX + F * bc.x / bc.z, by = CY + F * CAMH / bc.z, ba = (1 - u) * 0.6;
        var bg = g.createRadialGradient(bx, by, br * 0.55, bx, by, br);
        var col = f.shield ? '120,190,255' : '255,170,90';
        bg.addColorStop(0, 'rgba(' + col + ',0)'); bg.addColorStop(0.85, 'rgba(' + col + ',' + (ba * 0.45).toFixed(2) + ')'); bg.addColorStop(1, 'rgba(' + col + ',' + (ba * 0.9).toFixed(2) + ')');
        g.fillStyle = bg; g.beginPath(); g.arc(bx, by, br, 0, 7); g.fill();
      } else if (f.type === 'ripple') {
        var rx = f.x * W, ry = f.y * H, rr = (0.08 + u * 0.5) * H;
        g.strokeStyle = 'rgba(140,200,255,' + ((1 - u) * 0.65).toFixed(2) + ')'; g.lineWidth = 3;
        g.beginPath(); g.arc(rx, ry, rr, 0, 7); g.stroke(); g.lineWidth = 1.5; g.beginPath(); g.arc(rx, ry, rr * 0.72, 0, 7); g.stroke();
        var rg = g.createRadialGradient(rx, ry, 0, rx, ry, rr); rg.addColorStop(0, 'rgba(120,180,255,' + ((1 - u) * 0.25).toFixed(2) + ')'); rg.addColorStop(1, 'rgba(120,180,255,0)');
        g.fillStyle = rg; g.beginPath(); g.arc(rx, ry, rr, 0, 7); g.fill();
      } else if (f.type === 'sparks') {
        g.lineCap = 'round';
        f.pts.forEach(function (p) {
          if (age > p.l) return;
          var x = (p.x + p.vx * age) * W, y = (p.y + p.vy * age + 0.5 * 0.9 * age * age) * H, a2 = 1 - age / p.l;
          g.strokeStyle = 'rgba(255,' + (170 + Math.random() * 60 | 0) + ',90,' + a2.toFixed(2) + ')'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x - p.vx * 14 * W / 100, y - p.vy * 14 * H / 100); g.stroke();
        });
      }
    }
  }

  function drawBeams(t, tn) {
    g.lineCap = 'round'; g.globalCompositeOperation = 'lighter';
    for (var i = 0; i < beams.length; i++) {
      var b = beams[i], u = (tn - b.born) / b.dur, life = 1 - u, sx0, sy0, sx1, sy1;
      if (b.ff || rel_) { fleetBeam(b, life); continue; }                  // ship to ship, or our own shots seen from outside
      if (b.from === 'p') {
        var tgt = b.id && E[b.id] ? E[b.id] : null, c = toCam(tgt ? tgt.x : b.x2, tgt ? tgt.y : b.y2);
        if (c.z < NEAR) continue;
        sx0 = CX + b.side * W * 0.14; sy0 = H + 6; sx1 = CX + F * c.x / c.z; sy1 = CY + F * CAMH / c.z;
        if (tgt && tgt.alt) sy1 -= F * tgt.alt / c.z;
        strokeBeam(sx0, sy0, sx1, sy1, life, [255, 150, 50], [255, 235, 190]);
        drawGlow(sx1, sy1, (20 + 26 * life) * W / 1280, [255, 190, 110], life);
      } else {
        var c2 = toCam(b.x1, b.y1); if (c2.z < NEAR) continue;
        sx0 = CX + F * c2.x / c2.z; sy0 = CY + F * CAMH / c2.z; sx1 = b.ix; sy1 = b.iy;
        strokeBeam(sx0, sy0, sx1, sy1, life, [255, 50, 50], [255, 190, 170]);
        drawGlow(sx1, sy1, (30 + 40 * life) * W / 1280, [255, 100, 90], life * 0.8);
      }
    }
    g.globalCompositeOperation = 'source-over';
  }
  function strokeBeam(x0, y0, x1, y1, life, col, core) {
    var j = (Math.random() - 0.5) * 1.2, w = (3 + 7 * life) * W / 1280;
    g.strokeStyle = 'rgba(' + col.join(',') + ',' + (0.3 * life).toFixed(2) + ')'; g.lineWidth = w * 2.4 + j; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    g.strokeStyle = 'rgba(' + col.join(',') + ',' + (0.8 * life).toFixed(2) + ')'; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    g.strokeStyle = 'rgba(' + core.join(',') + ',' + life.toFixed(2) + ')'; g.lineWidth = Math.max(1, w * 0.35); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  }

  // markers at the screen edge for things we cannot see: enemies, the objective, the signal bearing
  function marker(label, rel, color, slot) {
    var right = rel >= 0, x = right ? W - 18 : S && S.fleet ? H * 0.175 : 18, y = H * 0.30 + slot * H * 0.075;
    g.fillStyle = color; g.font = Math.round(clamp(W / 80, 12, 18)) + HF; g.textAlign = right ? 'right' : 'left';
    g.beginPath(); if (right) { g.moveTo(x + 4, y - 9); g.lineTo(x + 4, y + 9); g.lineTo(x + 16, y); } else { g.moveTo(x - 4, y - 9); g.lineTo(x - 4, y + 9); g.lineTo(x - 16, y); } g.closePath(); g.fill();
    g.fillText(label, right ? x - 6 : x + 6, y + 5);
    g.textAlign = 'center';
  }
  function drawMarkers() {
    var slot = 0, i;
    if (!S || status !== 'active' || rel_ || away) return;
    if (S.fleet) return fleetMarkers();
    function offscreen(wx, wy) { var c = toCam(wx, wy); return c.z < NEAR || Math.abs(F * c.x / c.z) > W / 2 - 90; }
    var side = function (wx, wy) { return angDiff(cam.dir, bearing(ship.x, ship.y, wx, wy)); };
    for (var id in E) {
      var e = E[id];
      if (offscreen(e.x, e.y)) marker((e.name || e.type) + '  ' + Math.round(Math.hypot(e.x - ship.x, e.y - ship.y)), side(e.x, e.y), 'rgba(' + (ENEMY_COL[e.type] || ENEMY_COL.hound).join(',') + ',0.95)', slot++);
    }
    var stage = stageOf(S);
    if (stage && stage.poi && pois[stage.poi] && stage.kind !== 'combat') {
      var p = pois[stage.poi];
      if (offscreen(p.x, p.y)) marker(p.name + '  ' + Math.round(Math.hypot(p.x - ship.x, p.y - ship.y)), side(p.x, p.y), 'rgba(153,204,255,0.95)', slot++);
      else drawObjectiveBrackets(p);
    } else if (stage && stage.locate && S.mission.signalDir != null) {
      marker('Signal about ' + Math.round(S.mission.signalDir) + '°', angDiff(cam.dir, S.mission.signalDir), 'rgba(160,255,200,0.95)', slot++);
    }
  }
  function drawObjectiveBrackets(p) {   // scan / dock overlays on the target
    var c = toCam(p.x, p.y), z = Math.max(c.z, 8), sx = CX + F * c.x / z, sy = CY + F * CAMH / z, R = Math.max(p.r, 25) * 1.3 * F / z, ms = S.mission, tt = now();
    var working = ms.activity === 'working';
    var b = clamp(R * 1.05, 24, Math.min(W, H) * 0.33) * (working && S.mission.progress != null ? 1.12 - 0.12 * ms.progress : 1.12), k = b * 0.22;
    var lo = H * 0.21 + b, hi = H * 0.78 - b; sy = lo < hi ? clamp(sy, lo, hi) : (lo + hi) / 2;                 // keep the whole frame inside the picture
    g.strokeStyle = working ? 'rgba(160,255,210,0.95)' : 'rgba(153,204,255,0.7)'; g.lineWidth = 2;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q) { g.beginPath(); g.moveTo(sx + q[0] * b, sy + q[1] * (b - k)); g.lineTo(sx + q[0] * b, sy + q[1] * b); g.lineTo(sx + q[0] * (b - k), sy + q[1] * b); g.stroke(); });
    var stage = stageOf(S);
    if (working && stage && stage.kind === 'scan') {   // a sweeping scan line across the target
      var ph = (tt * 0.9) % 2, yy = sy - b + (ph < 1 ? ph : 2 - ph) * 2 * b, ww = Math.sqrt(Math.max(0, b * b - Math.pow(yy - sy, 2))) * 0.95;
      g.strokeStyle = 'rgba(140,255,200,0.55)'; g.lineWidth = 2; g.beginPath(); g.moveTo(sx - ww, yy); g.lineTo(sx + ww, yy); g.stroke();
      g.strokeStyle = 'rgba(140,255,200,0.18)'; g.lineWidth = 7; g.stroke();
    }
    g.fillStyle = 'rgba(153,204,255,0.9)'; g.font = Math.round(clamp(W / 70, 12, 20)) + HF; g.textAlign = 'center';
    var lbl = p.name + '  •  ' + Math.round(Math.hypot(p.x - ship.x, p.y - ship.y));
    if (working) { g.fillStyle = 'rgba(160,255,210,0.95)'; lbl += '  •  ' + (stage && stage.kind === 'dock' ? 'docking ' : 'scanning ') + Math.round(ms.progress * 100) + '%'; }
    g.fillText(lbl, sx, sy - b - 10);
  }

  function drawOverlays(t, tn) {
    // sonar rings while hunting a hidden signal
    for (var i = 0; i < rings.length; i++) {
      var u = (tn - rings[i].born) / 1.9;
      g.strokeStyle = 'rgba(150,255,200,' + ((1 - u) * 0.35).toFixed(2) + ')'; g.lineWidth = 2; g.beginPath(); g.ellipse(CX, CY, u * W * 0.5, u * H * 0.34, 0, 0, 7); g.stroke();
    }
    // lightning
    for (var b = 0; b < bolts.length; b++) {
      var bo = bolts[b], a = 1 - (tn - bo.born) / 0.22;
      g.strokeStyle = 'rgba(220,200,255,' + a.toFixed(2) + ')'; g.lineWidth = 2.4; g.beginPath(); bo.pts.forEach(function (p, k) { if (k) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); }); g.stroke();
      g.strokeStyle = 'rgba(160,120,255,' + (a * 0.35).toFixed(2) + ')'; g.lineWidth = 8; g.stroke();
    }
    // ion storm haze
    if (info && info.flavor === 'storm' && status === 'active') {
      var sg = g.createLinearGradient(0, 0, W, H); sg.addColorStop(0, 'rgba(120,60,170,' + (0.10 + 0.04 * Math.sin(t * 0.7)).toFixed(3) + ')'); sg.addColorStop(1, 'rgba(255,150,70,0.06)');
      g.fillStyle = sg; g.fillRect(0, 0, W, H);
    }
    // inside a nebula: fog
    if (S && S.sensor && S.sensor.nebula && !rel_) { g.fillStyle = 'rgba(70,60,130,0.22)'; g.fillRect(0, 0, W, H); }
    // flashes
    if (flashBlue > 0.02) { var fb = g.createRadialGradient(CX, CY, H * 0.25, CX, CY, Math.hypot(W, H) * 0.55); fb.addColorStop(0, 'rgba(90,150,255,0)'); fb.addColorStop(1, 'rgba(90,150,255,' + (flashBlue * 0.55).toFixed(2) + ')'); g.fillStyle = fb; g.fillRect(0, 0, W, H); }
    if (flashRed > 0.02) { var fr = g.createRadialGradient(CX, CY, H * 0.2, CX, CY, Math.hypot(W, H) * 0.55); fr.addColorStop(0, 'rgba(255,40,30,' + (flashRed * 0.12).toFixed(2) + ')'); fr.addColorStop(1, 'rgba(255,40,30,' + (flashRed * 0.7).toFixed(2) + ')'); g.fillStyle = fr; g.fillRect(0, 0, W, H); }
    if (flashWhite > 0.02) { g.fillStyle = 'rgba(235,225,255,' + clamp(flashWhite, 0, 1).toFixed(2) + ')'; g.fillRect(0, 0, W, H); }
    // a failing ship: the picture breaks up and goes dark
    if (lossAt) {
      var lt = t - lossAt, fl = Math.random() < clamp(lt * 0.25, 0.05, 0.6);
      if (fl) { g.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.1).toFixed(2) + ')'; var yy = Math.random() * H; g.fillRect(0, yy, W, 2 + Math.random() * 10); }
      g.fillStyle = 'rgba(160,20,20,' + clamp(lt * 0.06, 0, 0.18).toFixed(2) + ')'; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(0,0,0,' + clamp((lt - 2.2) / 2.2, 0, 0.78).toFixed(2) + ')'; g.fillRect(0, 0, W, H);
    }
    // camera cut: a burst of static
    if (cam.cutT > 0) {
      var cu = cam.cutT / 0.3;
      for (var n = 0; n < 24; n++) { g.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.45 * cu).toFixed(2) + ')'; g.fillRect(0, Math.random() * H, W, 1 + Math.random() * 7); }
    }
    g.drawImage(vignette, 0, 0);
    g.fillStyle = g.createPattern(scan, 'repeat'); g.fillRect(0, 0, W, H);
  }

  function draw(t) {
    var tn = now();
    g.setTransform(1, 0, 0, 1, 0, 0);
    drawBackground(t);
    if (!S || !ship.ready) {
      g.fillStyle = 'rgba(255,204,153,0.7)'; g.font = Math.round(H * 0.035) + HF; g.textAlign = 'center'; g.fillText('Waiting for the ship', CX, CY);
      return;
    }
    // screen shake moves the whole picture
    var sk = shake * Math.min(W, H) * 0.012;
    g.save(); if (sk > 0.2) g.translate((Math.random() - 0.5) * sk * 2, (Math.random() - 0.5) * sk * 2);
    var items = [];
    drawPois(items, t);
    for (var id in E) { var e = E[id], c = toCam(e.x, e.y); if (c.z > NEAR && !away) (function (e, c) { items.push({ z: c.z, fn: function () { drawEnemy(e, c, tn); } }); })(e, c); }
    if (S.fleet) fleetItems(items, tn);
    for (var q in TQ) { var o = TQ[q], tc = toCam(o.x, o.y); if (tc.z > NEAR) (function (o, tc) { items.push({ z: tc.z, fn: function () { drawTorp(o, tc, tn); } }); })(o, tc); }
    items.sort(function (a, b) { return b.z - a.z; });
    if (!rel_) drawDust();
    for (var k = 0; k < items.length; k++) items[k].fn();
    drawBeams(t, tn);
    drawEffects(t, tn);
    drawMarkers();
    g.restore();
    drawOverlays(t, tn);
  }

  var errored = false;
  function frame() {
    var t = now(), dt = Math.min(0.05, t - last); last = t;
    try { update(dt, t); var c0 = performance.now(); draw(t); if (info && info.fleet) tuneQuality(dt * 1000, performance.now() - c0); }
    catch (e) { if (!errored) { errored = true; console.error('viewer frame error', e); } }
    requestAnimationFrame(frame);
  }
  resize();
  requestAnimationFrame(frame);

  // ------------------------------------------------------------------ keys and sound
  if (window.Music) {
    window.Music.attach('viewer', { button: false });
    var first = true;
    window.Music.onChange(function (s) {
      if (s.waiting) toast('Click the screen once to start the sound', true);
      else if (first && s.level > 0) { toast('M music  •  S effects  •  H frame  •  F fullscreen'); }
      else toast('Music: ' + s.name);
      if (!s.waiting) first = false;
    });
  }
  window.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key.toLowerCase();
    if (k === 's') { fxOn = !fxOn; try { localStorage.setItem('dogwatch.viewer.fx', fxOn ? '1' : '0'); } catch (x) {} toast('Sound effects: ' + (fxOn ? 'on' : 'off')); }
    else if (k === 'h') { hudOn = !hudOn; document.body.classList.toggle('nohud', !hudOn); try { localStorage.setItem('dogwatch.viewer.hud', hudOn ? '1' : '0'); } catch (x) {} toast('Status frame: ' + (hudOn ? 'on' : 'hidden')); }
    else if (k === 'c' && info && info.fleet) { relayOn = !relayOn; if (!relayOn) rel_ = null; try { localStorage.setItem('dogwatch.viewer.relay', relayOn ? '1' : '0'); } catch (x) {} toast('Relay cameras: ' + (relayOn ? 'on' : 'off')); }
    else if (k === 'f') { var d = document.documentElement; if (document.fullscreenElement) document.exitFullscreen(); else if (d.requestFullscreen) d.requestFullscreen(); }
  });
})();
