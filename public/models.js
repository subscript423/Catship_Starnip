/*
 * Every ship and place the main viewer can draw, all of them our own designs. Loaded before viewer.js, which hands us its model class.
 *
 *   var M = FleetModels(Mdl);
 *   M.ally(cls, accent)   battleship | cruiser | destroyer | corvette | tender | hospital | gunship. accent is [r,g,b]
 *   M.cerberus()          the dreadnought, in real units (it is 230 long), plus M.gen / M.turret / M.gun / M.core for its parts
 *   M.gate()  M.pod()  M.chunk(seed)
 *   M.hound()  M.terrier()  M.mastiff()          the Pack        M.toy()   the wind-up mouse in Kitten School
 *   M.station()  M.wreck()  M.carton()  M.post()  M.can()  M.mirror()  M.beacon()
 *
 * Every friendly ship has a pair of swept sensor fins on its bridge. They look a bit like ears. That is on purpose.
 */
(function () {
  'use strict';
  window.FleetModels = function (Mdl) {
    var PI = Math.PI;
    // a hull made of rings: { z, w half width, t top, b bottom, x offset, k how flat the top is }
    Mdl.prototype.loft = function (rings, col, top, bot, cap) {
      var self = this, all = rings.map(function (r) {
        var k = r.k == null ? 0.55 : r.k, x = r.x || 0, y = r.y || 0;
        return [[r.w, r.t * 0.35], [r.w * k, r.t], [-r.w * k, r.t], [-r.w, r.t * 0.35], [-r.w, r.b * 0.35], [-r.w * k, r.b], [r.w * k, r.b], [r.w, r.b * 0.35]].map(function (p) { return self.vert(x + p[0], y + p[1], r.z); });
      });
      for (var i = 0; i < all.length - 1; i++) for (var j = 0; j < 8; j++) {
        var n = (j + 1) % 8, c = j === 1 || j === 0 || j === 2 ? top : j === 5 || j === 4 || j === 6 ? bot : col;
        self.face(rings[i].c && (j === 3 || j === 7 || j === 1) ? rings[i].c : c, [all[i][j], all[i][n], all[i + 1][n], all[i + 1][j]]);
      }
      if (cap !== false) { this.face(bot, all[0].slice()); this.face(col, all[all.length - 1].slice()); }
      return this;
    };
    Mdl.prototype.fin = function (col, a, b, c, th) {        // a thin triangular fin, drawn from both sides
      this.poly(col, [a, b, c]); if (th) this.poly(col, [[a[0] + th, a[1], a[2]], [b[0] + th, b[1], b[2]], [c[0] + th, c[1], c[2]]]);
    };
    function mix(a, b, k) { return [0, 1, 2].map(function (i) { return a[i] + (b[i] - a[i]) * k; }); }
    function ears(m, col, inner, y, z, s, spread) {
      [-1, 1].forEach(function (g) {
        var x = g * spread;
        m.poly(col, [[x - s * 0.34 * g, y, z + s * 0.25], [x + s * 0.42 * g, y, z - s * 0.2], [x + s * 0.2 * g, y + s * 1.05, z - s * 0.2]]);
        m.poly(inner, [[x - s * 0.16 * g, y + s * 0.08, z + s * 0.29], [x + s * 0.26 * g, y + s * 0.08, z - s * 0.02], [x + s * 0.16 * g, y + s * 0.74, z - s * 0.08]]);
      });
    }
    function windows(m, n, x, y, z0, z1, col) { for (var i = 0; i < n; i++) { var z = z0 + (z1 - z0) * i / (n - 1); m.lights.push([x, y, z, col, 0.1], [-x, y, z, col, 0.1]); } }

    var STEEL = [172, 180, 198], PALE = [204, 210, 224], DARK = [92, 100, 120], WARM = [255, 214, 140], EAR = [214, 150, 156], BLUE = [110, 180, 255];

    function ally(cls, ac) {
      var m = new Mdl(), dark = ac[0] + ac[1] + ac[2] < 160, hull = mix(STEEL, ac, dark ? 0.3 : 0.4), top = mix(PALE, ac, dark ? 0.2 : 0.26), bot = mix(DARK, ac, 0.2), acc = mix(ac, [255, 255, 255], 0.08);
      m.lights = []; m.engCol = BLUE; m.steady = true;
      if (cls === 'battleship') {
        m.loft([{ z: -1.0, w: 0.26, t: 0.2, b: -0.18 }, { z: -0.82, w: 0.36, t: 0.25, b: -0.22 }, { z: -0.35, w: 0.38, t: 0.26, b: -0.24, c: acc }, { z: -0.2, w: 0.38, t: 0.25, b: -0.24 }, { z: 0.35, w: 0.31, t: 0.2, b: -0.2 }, { z: 0.78, w: 0.2, t: 0.13, b: -0.14, c: acc }, { z: 0.9, w: 0.15, t: 0.1, b: -0.12 }, { z: 1.12, w: 0.05, t: 0.03, b: -0.06 }], hull, top, bot);
        m.loft([{ z: -0.62, w: 0.16, t: 0.2, b: 0, y: 0.24 }, { z: -0.3, w: 0.17, t: 0.24, b: 0, y: 0.24 }, { z: -0.08, w: 0.1, t: 0.1, b: 0, y: 0.23 }], top, PALE, hull);
        m.box(0, 0.54, -0.42, 0.09, 0.07, 0.11, top); ears(m, acc, EAR, 0.6, -0.42, 0.17, 0.09);
        [-1, 1].forEach(function (g) {
          m.loft([{ z: -0.95, w: 0.09, t: 0.1, b: -0.1, x: g * 0.55 }, { z: -0.55, w: 0.12, t: 0.13, b: -0.13, x: g * 0.55, c: acc }, { z: -0.4, w: 0.12, t: 0.12, b: -0.12, x: g * 0.55 }, { z: 0.2, w: 0.07, t: 0.07, b: -0.07, x: g * 0.52 }], hull, top, bot);
          m.box(g * 0.44, 0, -0.5, 0.1, 0.03, 0.2, bot);
          m.box(g * 0.2, 0.25, 0.28, 0.07, 0.05, 0.08, bot); m.box(g * 0.2, 0.27, 0.42, 0.018, 0.018, 0.12, DARK);
        });
        m.engines = [[0, 0, -1.02, 1.5], [-0.55, 0, -0.98, 1], [0.55, 0, -0.98, 1]];
        windows(m, 7, 0.385, 0.03, -0.72, 0.2, WARM); windows(m, 4, 0.16, 0.33, -0.55, -0.25, WARM);
        m.navs = [[-0.68, 0, -0.5, [255, 70, 70]], [0.68, 0, -0.5, [90, 255, 130]]];
      } else if (cls === 'cruiser') {
        m.loft([{ z: -0.9, w: 0.2, t: 0.16, b: -0.15 }, { z: -0.5, w: 0.29, t: 0.21, b: -0.19 }, { z: 0.05, w: 0.27, t: 0.18, b: -0.18, c: acc }, { z: 0.2, w: 0.25, t: 0.17, b: -0.17 }, { z: 0.75, w: 0.15, t: 0.1, b: -0.12 }, { z: 1.1, w: 0.04, t: 0.03, b: -0.05 }], hull, top, bot);
        m.loft([{ z: -0.4, w: 0.11, t: 0.15, b: 0, y: 0.18 }, { z: -0.12, w: 0.11, t: 0.15, b: 0, y: 0.18 }, { z: 0.08, w: 0.06, t: 0.05, b: 0, y: 0.17 }], top, PALE, hull);
        ears(m, acc, EAR, 0.32, -0.26, 0.17, 0.08);
        [-1, 1].forEach(function (g) {
          m.poly(bot, [[g * 0.24, 0, -0.1], [g * 0.24, 0, -0.62], [g * 0.62, -0.08, -0.82], [g * 0.62, -0.08, -0.42]]);
          m.loft([{ z: -1.05, w: 0.07, t: 0.08, b: -0.08, x: g * 0.66, y: -0.08 }, { z: -0.7, w: 0.1, t: 0.1, b: -0.1, x: g * 0.66, y: -0.08, c: acc }, { z: -0.55, w: 0.1, t: 0.1, b: -0.1, x: g * 0.66, y: -0.08 }, { z: -0.1, w: 0.04, t: 0.04, b: -0.04, x: g * 0.66, y: -0.08 }], hull, top, bot);
        });
        m.engines = [[0, 0, -0.92, 1.2], [-0.66, -0.08, -1.07, 1], [0.66, -0.08, -1.07, 1]];
        windows(m, 5, 0.29, 0.02, -0.45, 0.25, WARM);
        m.navs = [[-0.76, -0.08, -0.6, [255, 70, 70]], [0.76, -0.08, -0.6, [90, 255, 130]]];
      } else if (cls === 'destroyer') {
        m.loft([{ z: -0.85, w: 0.17, t: 0.14, b: -0.12 }, { z: -0.4, w: 0.23, t: 0.17, b: -0.14, c: acc }, { z: -0.25, w: 0.22, t: 0.16, b: -0.14 }, { z: 0.4, w: 0.13, t: 0.09, b: -0.09 }, { z: 1.2, w: 0.02, t: 0.015, b: -0.03 }], hull, top, bot);
        ears(m, acc, EAR, 0.14, -0.35, 0.22, 0.09);
        [-1, 1].forEach(function (g) { m.fin(hull, [g * 0.18, 0, 0.15], [g * 0.2, 0, -0.65], [g * 0.78, -0.12, -0.95]); m.fin(bot, [g * 0.12, -0.06, -0.3], [g * 0.12, -0.06, -0.8], [g * 0.3, -0.42, -0.95]); m.box(g * 0.72, -0.11, -0.8, 0.03, 0.03, 0.26, bot); });
        m.engines = [[-0.1, 0, -0.88, 1], [0.1, 0, -0.88, 1]];
        windows(m, 3, 0.22, 0.03, -0.5, -0.05, WARM);
        m.navs = [[-0.75, -0.11, -0.55, [255, 70, 70]], [0.75, -0.11, -0.55, [90, 255, 130]]];
      } else if (cls === 'corvette') {
        m.loft([{ z: -0.75, w: 0.22, t: 0.18, b: -0.14 }, { z: -0.2, w: 0.3, t: 0.24, b: -0.18, c: acc }, { z: 0.0, w: 0.28, t: 0.21, b: -0.17 }, { z: 0.8, w: 0.07, t: 0.05, b: -0.06 }], hull, top, bot);
        ears(m, acc, EAR, 0.18, -0.25, 0.3, 0.14);
        [-1, 1].forEach(function (g) { m.fin(bot, [g * 0.22, 0, 0], [g * 0.22, 0, -0.65], [g * 0.66, 0.1, -0.85]); });
        m.engines = [[0, 0, -0.78, 1.5]]; m.navs = [[-0.66, 0.1, -0.85, [255, 70, 70]], [0.66, 0.1, -0.85, [90, 255, 130]]];
        windows(m, 2, 0.2, 0.13, 0.12, 0.3, WARM);
      } else if (cls === 'tender') {
        m.loft([{ z: -0.95, w: 0.3, t: 0.28, b: -0.26, k: 0.85 }, { z: -0.6, w: 0.42, t: 0.36, b: -0.3, k: 0.85, c: acc }, { z: -0.42, w: 0.42, t: 0.36, b: -0.3, k: 0.85 }, { z: 0.4, w: 0.42, t: 0.34, b: -0.3, k: 0.85 }, { z: 0.8, w: 0.24, t: 0.2, b: -0.22, k: 0.8 }], hull, top, bot);
        ears(m, acc, EAR, 0.34, -0.5, 0.22, 0.16);
        [-1, 1].forEach(function (g) { m.box(g * 0.62, 0.05, 0.25, 0.2, 0.04, 0.05, DARK); m.box(g * 0.8, 0.05, 0.55, 0.04, 0.05, 0.36, acc); m.box(g * 0.62, 0.05, -0.3, 0.2, 0.04, 0.05, DARK); m.box(g * 0.8, 0.05, -0.32, 0.05, 0.08, 0.2, hull); m.lights.push([g * 0.8, 0.12, 0.9, [140, 255, 170], 1 + g]); });
        m.engines = [[-0.16, 0, -0.98, 1.2], [0.16, 0, -0.98, 1.2]]; windows(m, 6, 0.43, 0.08, -0.35, 0.35, WARM); m.engCol = [130, 230, 190];
      } else if (cls === 'hospital') {
        var W = [226, 226, 222], W2 = [246, 244, 238], G = [150, 154, 160], R = [214, 60, 60];
        m.loft([{ z: -1.0, w: 0.24, t: 0.22, b: -0.2 }, { z: -0.6, w: 0.36, t: 0.32, b: -0.26 }, { z: 0.35, w: 0.36, t: 0.3, b: -0.26 }, { z: 0.75, w: 0.24, t: 0.2, b: -0.2, c: acc }, { z: 0.85, w: 0.2, t: 0.16, b: -0.18 }, { z: 1.05, w: 0.08, t: 0.06, b: -0.1 }], W, W2, G);
        [-1, 1].forEach(function (g) { m.box(g * 0.375, 0.02, -0.1, 0.012, 0.05, 0.2, R); m.box(g * 0.375, 0.02, -0.1, 0.012, 0.16, 0.06, R); });
        m.box(0, 0.325, -0.1, 0.06, 0.012, 0.22, R); m.box(0, 0.325, -0.1, 0.2, 0.012, 0.065, R);
        ears(m, acc, EAR, 0.28, 0.45, 0.2, 0.12);
        m.engines = [[-0.12, 0, -1.02, 1.1], [0.12, 0, -1.02, 1.1]]; windows(m, 7, 0.37, 0.16, -0.5, 0.3, [255, 226, 160]);
        m.lights.push([0, -0.1, 1.08, [255, 236, 170], 0.1, 0.2]);      // the porch light
      } else {                                                                                               // our gunship: short, wide, too many guns
        var O = ac;
        m.loft([{ z: -0.8, w: 0.3, t: 0.18, b: -0.16 }, { z: -0.3, w: 0.42, t: 0.24, b: -0.19 }, { z: 0.1, w: 0.4, t: 0.2, b: -0.18, c: O }, { z: 0.22, w: 0.37, t: 0.19, b: -0.17 }, { z: 0.75, w: 0.14, t: 0.08, b: -0.1 }, { z: 0.95, w: 0.06, t: 0.03, b: -0.06 }], STEEL, PALE, DARK);
        m.box(0, 0.24, -0.3, 0.13, 0.07, 0.18, PALE); ears(m, O, EAR, 0.3, -0.34, 0.17, 0.1);
        [-1, 1].forEach(function (g) { m.loft([{ z: -0.95, w: 0.11, t: 0.11, b: -0.11, x: g * 0.58 }, { z: -0.35, w: 0.14, t: 0.13, b: -0.13, x: g * 0.56, c: O }, { z: -0.22, w: 0.13, t: 0.12, b: -0.12, x: g * 0.56 }, { z: 0.15, w: 0.06, t: 0.05, b: -0.05, x: g * 0.52 }], STEEL, PALE, DARK); m.box(g * 0.5, 0, 0.35, 0.02, 0.02, 0.3, DARK); m.box(g * 0.42, -0.05, 0.4, 0.02, 0.02, 0.3, DARK); });
        m.engines = [[-0.58, 0, -0.97, 1.3], [0.58, 0, -0.97, 1.3], [0, 0, -0.82, 1]]; m.engCol = [255, 180, 90];
        windows(m, 3, 0.14, 0.27, -0.42, -0.18, WARM); m.navs = [[-0.7, 0, -0.4, [255, 70, 70]], [0.7, 0, -0.4, [90, 255, 130]]];
      }
      return m;
    }

    // ---- the dreadnought. Three heads on one body. Real units: nose at z = 118, stern at z = -112.
    function cerberus() {
      var m = new Mdl(), H = [66, 54, 66], T = [92, 72, 84], B = [34, 28, 40], P = [50, 40, 52], R = [168, 36, 40], i;
      m.lights = []; m.steady = true;
      m.loft([{ z: -112, w: 24, t: 16, b: -16 }, { z: -98, w: 36, t: 22, b: -20 }, { z: -74, w: 42, t: 26, b: -24, c: R }, { z: -68, w: 42, t: 26, b: -24 }, { z: -40, w: 40, t: 28, b: -26 }, { z: -12, w: 45, t: 30, b: -27, c: R }, { z: -6, w: 45, t: 30, b: -27 }, { z: 22, w: 42, t: 27, b: -25 }, { z: 46, w: 32, t: 21, b: -21 }, { z: 62, w: 20, t: 14, b: -14 }], H, T, B);
      // spine and ribs
      for (i = 0; i < 7; i++) m.box(0, 29 - Math.abs(i - 3) * 1.4, -78 + i * 17, 5, 5, 5.5, i % 2 ? P : R);
      for (i = 0; i < 6; i++) [-1, 1].forEach(function (g) { m.box(g * 41, -2, -62 + i * 16, 6, 11, 3.4, P); });
      // command tower
      m.loft([{ z: -56, w: 11, t: 20, b: 0, y: 26 }, { z: -34, w: 12, t: 22, b: 0, y: 27 }, { z: -20, w: 6, t: 9, b: 0, y: 28 }], P, T, H);
      // engines
      [[-24, 0], [0, 8], [24, 0], [-12, -12], [12, -12]].forEach(function (e) { m.box(e[0], e[1], -112, 7, 6, 8, B); });
      m.engines = [[-24, 0, -121, 26], [0, 8, -121, 30], [24, 0, -121, 26], [-12, -12, -121, 22], [12, -12, -121, 22]]; m.engCol = [255, 90, 40];
      // the three heads: skull, brow, two jaws, eyes
      [[0, 52, 118, 1.0, 0], [-34, 44, 106, 0.86, -0.1], [34, 44, 106, 0.86, 0.1]].forEach(function (h) {
        var x = h[0], a = h[1], z = h[2], s = h[3];
        m.loft([{ z: a, w: 13 * s, t: 11 * s, b: -11 * s, x: x * 0.82 }, { z: a + 18 * s, w: 10 * s, t: 9 * s, b: -8 * s, x: x * 0.94 }], H, T, B);
        m.loft([{ z: a + 18 * s, w: 12 * s, t: 13 * s, b: -5 * s, x: x }, { z: a + 34 * s, w: 13 * s, t: 13 * s, b: -2 * s, x: x }, { z: z - 14 * s, w: 9 * s, t: 6 * s, b: -1 * s, x: x }, { z: z, w: 5 * s, t: 2 * s, b: -1 * s, x: x }], P, T, H);
        m.loft([{ z: a + 20 * s, w: 9 * s, t: -3 * s, b: -10 * s, x: x }, { z: z - 16 * s, w: 7 * s, t: -8 * s, b: -14 * s, x: x }, { z: z - 3 * s, w: 4 * s, t: -10 * s, b: -13 * s, x: x }], B, P, B);
        [-1, 1].forEach(function (g) {
          m.poly(R, [[x + g * 11 * s, 12 * s, a + 20 * s], [x + g * 4 * s, 13 * s, a + 24 * s], [x + g * 11 * s, 25 * s, a + 14 * s]]);           // swept horns
          m.lights.push([x + g * 9 * s, 7 * s, a + 42 * s, [255, 50, 34], 0.1, 8], [x + g * 9 * s, 7 * s, a + 42 * s, [255, 190, 130], 0.1, 3]);
        });
      });
      for (i = 0; i < 13; i++) [-1, 1].forEach(function (g) { m.lights.push([g * 44, 6 + (i % 3) * 3, -70 + i * 8.6, [255, 190, 120], 0.1]); });
      for (i = 0; i < 9; i++) [-1, 1].forEach(function (g) { m.lights.push([g * 43, -9, -66 + i * 11, [255, 120, 80], 0.1]); });
      return m;
    }
    function gen() { var m = new Mdl(), a = [70, 150, 146], b = [44, 100, 100]; m.lights = []; m.loft([{ z: -7, w: 5, t: 6, b: -6 }, { z: 0, w: 9, t: 10, b: -8 }, { z: 7, w: 5, t: 6, b: -6 }], a, [120, 220, 210], b); m.lights.push([0, 9, 0, [110, 255, 235], 0.1], [0, 0, 8, [110, 255, 235], 0.1]); return m; }
    function turret() { var m = new Mdl(), a = [150, 112, 96], b = [86, 64, 62]; m.box(0, 0, 0, 7, 4, 7, b); m.loft([{ z: -5, w: 5, t: 7, b: 0, y: 3 }, { z: 6, w: 4, t: 5, b: 0, y: 3 }], a, a, b); m.box(-2.4, 6, 13, 1, 1, 9, b); m.box(2.4, 6, 13, 1, 1, 9, b); m.lights = [[0, 11, 0, [255, 120, 70], 0.1]]; return m; }
    function gate() {
      var m = new Mdl(), n = 24, A = [128, 142, 156], B = [92, 104, 120], R = 1, r = 0.84, d = 0.09; m.lights = [];
      for (var i = 0; i < n; i++) {                    // stands upright: the opening faces along z
        var a0 = i / n * PI * 2, a1 = (i + 1) / n * PI * 2, c = i % 2 ? A : B, p = function (a, q, z) { return [Math.cos(a) * q, Math.sin(a) * q, z]; };
        m.poly(c, [p(a0, R, d), p(a1, R, d), p(a1, r, d), p(a0, r, d)]); m.poly(c, [p(a0, R, -d), p(a1, R, -d), p(a1, r, -d), p(a0, r, -d)]);
        m.poly(B, [p(a0, R, d), p(a1, R, d), p(a1, R, -d), p(a0, R, -d)]); m.poly(A, [p(a0, r, d), p(a1, r, d), p(a1, r, -d), p(a0, r, -d)]);
      }
      for (var k = 0; k < 6; k++) { var q = k / 6 * PI * 2; m.box(Math.cos(q) * 1.02, Math.sin(q) * 1.02, 0, 0.1, 0.1, 0.16, [160, 172, 186], 0, q); m.lights.push([Math.cos(q) * 0.9, Math.sin(q) * 0.9, 0.12, [130, 255, 220], 0.1], [Math.cos(q) * 1.12, Math.sin(q) * 1.12, 0, [255, 210, 120], k * 0.4]); }
      return m;
    }
    function pod() { var m = new Mdl(); m.loft([{ z: -0.8, w: 0.4, t: 0.4, b: -0.4 }, { z: 0.2, w: 0.55, t: 0.5, b: -0.5, c: [255, 160, 60] }, { z: 0.4, w: 0.5, t: 0.46, b: -0.46 }, { z: 0.9, w: 0.15, t: 0.14, b: -0.14 }], [206, 206, 200], [236, 234, 226], [130, 130, 134]); m.lights = [[0, 0.62, 0, [255, 224, 120], 0], [0, 0, -0.9, [255, 120, 80], 1.2]]; return m; }
    function chunk(seed, rng) {
      var m = new Mdl(), r = rng(seed), cols = [[96, 102, 116], [70, 74, 86], [120, 96, 88], [58, 52, 58]], n = 3 + Math.floor(r() * 3);
      for (var i = 0; i < n; i++) m.box((r() - 0.5) * 1.1, (r() - 0.5) * 0.9, (r() - 0.5) * 1.1, 0.12 + r() * 0.5, 0.04 + r() * 0.16, 0.1 + r() * 0.5, cols[Math.floor(r() * 4)], r() * 3, r() * 3);
      m.lights = [[0, 0, 0, [255, 130, 50], r() * 5]]; return m;
    }
    // ------------------------------------------------------------------ the Pack: long noses, floppy ears, studded collars, warm engines
    var RED = [186, 44, 38], STUD = [255, 210, 120], EMBER = [255, 110, 50];
    function flop(m, col, x, y, z, len, wide) {              // a pair of ears that hang down
      [-1, 1].forEach(function (g) {
        m.poly(col, [[g * x, y, z + wide], [g * x, y, z - wide], [g * (x + len * 0.42), y - len * 0.3, z - wide * 1.1], [g * (x + len * 0.42), y - len * 0.3, z + wide * 1.1]]);
        m.poly(col, [[g * (x + len * 0.42), y - len * 0.3, z + wide * 1.1], [g * (x + len * 0.42), y - len * 0.3, z - wide * 1.1], [g * (x + len * 0.5), y - len, z - wide * 0.3], [g * (x + len * 0.48), y - len, z + wide * 0.6]]);
      });
    }
    function collar(m, z, w, t, b, n) {
      m.loft([{ z: z - 0.06, w: w, t: t, b: b, k: 0.7 }, { z: z + 0.06, w: w, t: t, b: b, k: 0.7 }], RED, RED, RED);
      for (var i = 0; i < n; i++) { var a = (i + 0.5) / n * PI; m.lights.push([Math.cos(a) * w * 1.03, Math.sin(a) * t * 0.95, z, STUD, 0.1]); }
    }
    function hound() {
      var m = new Mdl(), h = [150, 100, 64], top = [172, 120, 80], bot = [92, 60, 42], dk = [70, 46, 36]; m.lights = [];
      m.loft([{ z: -0.85, w: 0.16, t: 0.14, b: -0.12 }, { z: -0.45, w: 0.27, t: 0.2, b: -0.18 }, { z: 0.12, w: 0.25, t: 0.19, b: -0.2 }, { z: 0.3, w: 0.17, t: 0.15, b: -0.15 }], h, top, bot);
      collar(m, 0.34, 0.19, 0.18, -0.17, 5);
      m.loft([{ z: 0.4, w: 0.16, t: 0.17, b: -0.12, y: 0.04 }, { z: 0.56, w: 0.2, t: 0.2, b: -0.12, y: 0.05 }, { z: 0.72, w: 0.14, t: 0.12, b: -0.12, y: 0.03 }, { z: 1.16, w: 0.075, t: 0.05, b: -0.08, y: 0 }], h, top, bot);
      m.box(0, 0.02, 1.18, 0.05, 0.04, 0.04, [30, 24, 26]); flop(m, dk, 0.17, 0.21, 0.53, 0.44, 0.1);
      [-1, 1].forEach(function (g) {
        m.poly(bot, [[g * 0.24, 0.02, 0.16], [g * 1.02, -0.14, -0.62], [g * 0.98, -0.14, -0.86], [g * 0.24, 0, -0.62]]); m.box(g * 0.3, 0.02, -0.72, 0.09, 0.09, 0.22, dk);
        m.lights.push([g * 0.1, 0.15, 0.71, [255, 190, 90], 0]);
      });
      m.fin(top, [0, 0.12, -0.7], [0, 0.12, -0.9], [0, 0.56, -1.12], 0.03);                             // tail up
      m.engines = [[-0.3, 0.02, -0.97, 1], [0.3, 0.02, -0.97, 1]]; m.engCol = EMBER; m.fireAt = [0, 0, 1.2];
      m.navs = [[-1.02, -0.14, -0.7, [255, 70, 70]], [1.02, -0.14, -0.7, [90, 255, 130]]]; return m;
    }
    function terrier() {
      var m = new Mdl(), h = [214, 200, 176], top = [232, 220, 198], bot = [150, 132, 110], sad = [158, 88, 48], dk = [120, 66, 40]; m.lights = [];
      m.loft([{ z: -0.75, w: 0.15, t: 0.15, b: -0.13 }, { z: -0.4, w: 0.24, t: 0.22, b: -0.18, c: sad }, { z: 0.1, w: 0.22, t: 0.2, b: -0.18 }, { z: 0.26, w: 0.16, t: 0.15, b: -0.14 }], sad, sad, bot);
      collar(m, 0.3, 0.18, 0.18, -0.16, 4);
      m.loft([{ z: 0.36, w: 0.2, t: 0.22, b: -0.14, y: 0.05 }, { z: 0.62, w: 0.21, t: 0.22, b: -0.16, y: 0.05 }, { z: 0.74, w: 0.13, t: 0.1, b: -0.18, y: 0.02 }, { z: 1.02, w: 0.13, t: 0.09, b: -0.2, y: 0 }], h, top, bot);   // the beard is a sensor boom
      m.box(0, 0.05, 1.05, 0.05, 0.045, 0.04, [30, 24, 26]);
      [-1, 1].forEach(function (g) {
        m.poly(dk, [[g * 0.06, 0.27, 0.46], [g * 0.22, 0.24, 0.44], [g * 0.19, 0.46, 0.46]]); m.poly(dk, [[g * 0.09, 0.4, 0.46], [g * 0.21, 0.42, 0.46], [g * 0.17, 0.3, 0.64]]);        // ears, folded over at the tip
        m.poly(bot, [[g * 0.2, 0, 0.05], [g * 0.74, -0.1, -0.5], [g * 0.7, -0.1, -0.74], [g * 0.2, 0, -0.5]]); m.lights.push([g * 0.1, 0.17, 0.74, [255, 190, 90], 0]);
      });
      m.fin(top, [0, 0.14, -0.6], [0, 0.14, -0.76], [0, 0.52, -0.7], 0.04);
      m.engines = [[0, 0.02, -0.84, 1.3]]; m.engCol = [255, 140, 70]; m.navs = [[-0.74, -0.1, -0.6, [255, 70, 70]], [0.74, -0.1, -0.6, [90, 255, 130]]]; return m;
    }
    function mastiff() {
      var m = new Mdl(), h = [118, 102, 88], top = [142, 124, 106], bot = [74, 64, 58], mask = [52, 44, 44]; m.lights = [];
      m.loft([{ z: -1.05, w: 0.4, t: 0.24, b: -0.24 }, { z: -0.7, w: 0.6, t: 0.34, b: -0.3 }, { z: 0.05, w: 0.58, t: 0.32, b: -0.32, c: bot }, { z: 0.3, w: 0.4, t: 0.26, b: -0.26 }], h, top, bot);
      collar(m, 0.36, 0.42, 0.3, -0.28, 7);
      for (var i = 0; i < 7; i++) { var a = (i + 0.5) / 7 * PI; m.box(Math.cos(a) * 0.47, Math.sin(a) * 0.34, 0.36, 0.025, 0.05, 0.025, [210, 206, 196], 0, a - PI / 2); }
      m.loft([{ z: 0.44, w: 0.36, t: 0.3, b: -0.2, y: 0.04 }, { z: 0.72, w: 0.38, t: 0.3, b: -0.22, y: 0.04 }, { z: 0.86, w: 0.27, t: 0.14, b: -0.24, y: 0 }], h, top, bot);
      m.loft([{ z: 0.86, w: 0.27, t: 0.13, b: -0.24 }, { z: 1.14, w: 0.25, t: 0.1, b: -0.24 }], mask, mask, mask); m.box(0, 0.08, 1.16, 0.08, 0.05, 0.05, [22, 18, 20]);
      [-1, 1].forEach(function (g) {
        m.box(g * 0.2, -0.24, 0.98, 0.09, 0.1, 0.14, mask);                                               // jowls: that is where the torpedo tubes are
        m.box(g * 0.72, -0.04, -0.1, 0.14, 0.14, 0.42, bot); m.box(g * 0.72, 0.1, 0.1, 0.03, 0.03, 0.4, [40, 36, 36]); m.lights.push([g * 0.17, 0.22, 0.86, [255, 190, 90], 0]);
      });
      flop(m, mask, 0.34, 0.33, 0.6, 0.3, 0.1);
      m.engines = [[-0.32, 0, -1.12, 1.3], [0, 0.04, -1.12, 1.5], [0.32, 0, -1.12, 1.3]]; m.engCol = [255, 90, 40]; m.fireAt = [0, -0.2, 1.2];
      m.navs = [[-0.86, -0.04, -0.1, [255, 70, 70]], [0.86, -0.04, -0.1, [90, 255, 130]]]; return m;
    }
    // Kitten School's target practice: a wind-up mouse
    function toy() {
      var m = new Mdl(), h = [150, 150, 164], top = [178, 178, 192], bot = [120, 118, 132], pink = [224, 150, 160], i; m.lights = [];
      m.loft([{ z: -0.8, w: 0.2, t: 0.22, b: -0.2 }, { z: -0.35, w: 0.44, t: 0.48, b: -0.28 }, { z: 0.15, w: 0.4, t: 0.42, b: -0.28 }, { z: 0.65, w: 0.18, t: 0.18, b: -0.18 }, { z: 0.95, w: 0.05, t: 0.04, b: -0.06 }], h, top, bot);
      m.box(0, 0, 0.98, 0.06, 0.05, 0.05, pink);
      [-1, 1].forEach(function (g) { var o = [], p = []; for (i = 0; i < 9; i++) { var a = i / 9 * PI * 2; o.push([g * 0.32 + Math.cos(a) * 0.24, 0.5 + Math.sin(a) * 0.24, 0.3]); p.push([g * 0.32 + Math.cos(a) * 0.15, 0.5 + Math.sin(a) * 0.15, 0.33]); } m.poly(h, o); m.poly(pink, p); m.lights.push([g * 0.15, 0.16, 0.72, [255, 240, 200], 0.2]); });
      for (i = 0; i < 7; i++) m.box(Math.sin(i * 0.8) * 0.13, 0.02 + i * 0.035, -0.92 - i * 0.16, 0.025, 0.025, 0.1, pink, Math.cos(i * 0.8) * 0.6);     // tail
      m.box(0, 0.62, -0.3, 0.03, 0.16, 0.03, [210, 180, 90]); m.box(-0.12, 0.84, -0.3, 0.1, 0.08, 0.02, [230, 200, 110]); m.box(0.12, 0.84, -0.3, 0.1, 0.08, 0.02, [230, 200, 110]);   // the key
      return m;
    }

    // ------------------------------------------------------------------ places
  function station() {
    var m = new Mdl(), n = 30, hullA = [150, 158, 176], hullB = [128, 136, 156], t = 0.08, R = 1, r = 0.8;
    for (var i = 0; i < n; i++) {
      var a0 = i / n * PI * 2, a1 = (i + 1) / n * PI * 2, c = (i % 2) ? hullA : hullB;
      var o0 = [Math.cos(a0) * R, Math.sin(a0) * R], o1 = [Math.cos(a1) * R, Math.sin(a1) * R], i0 = [Math.cos(a0) * r, Math.sin(a0) * r], i1 = [Math.cos(a1) * r, Math.sin(a1) * r];
      // the ring lies in the x-z plane (y up)
      m.poly(c, [[o0[0], t, o0[1]], [o1[0], t, o1[1]], [i1[0], t, i1[1]], [i0[0], t, i0[1]]]);
      m.poly(c, [[o0[0], -t, o0[1]], [o1[0], -t, o1[1]], [i1[0], -t, i1[1]], [i0[0], -t, i0[1]]]);
      m.poly(hullB, [[o0[0], t, o0[1]], [o1[0], t, o1[1]], [o1[0], -t, o1[1]], [o0[0], -t, o0[1]]]);
      m.poly(hullA, [[i0[0], t, i0[1]], [i1[0], t, i1[1]], [i1[0], -t, i1[1]], [i0[0], -t, i0[1]]]);
    }
    m.prism((function () { var p = []; for (var k = 0; k < 12; k++) p.push([Math.cos(k / 12 * PI * 2) * 0.2, Math.sin(k / 12 * PI * 2) * 0.2]); return p; })(), -0.55, 0.55, [176, 182, 198], [196, 202, 216]);
    for (var s = 0; s < 3; s++) { var ang = s / 3 * PI * 2 + 0.4; m.box(Math.cos(ang) * 0.5, 0, Math.sin(ang) * 0.5, 0.31, 0.03, 0.035, [120, 128, 148], -ang); }
    ears(m, [196, 202, 216], EAR, 0.53, 0, 0.62, 0.17); m.box(0, -0.7, 0, 0.04, 0.2, 0.04, [196, 202, 216]);
    m.lights = [];
    for (var q = 0; q < 16; q++) { var aq = q / 16 * PI * 2; m.lights.push([Math.cos(aq) * 0.9, 0.09, Math.sin(aq) * 0.9, [255, 214, 130], q * 0.37]); }
    m.lights.push([-0.29, 1.18, -0.12, [255, 214, 140], 0], [0.29, 1.18, -0.12, [255, 214, 140], 0]);
    return m;
  }
    // the Curiosity: one of ours, broken in two, with one ear left on
    function wreck() {
      var m = new Mdl(), h = [150, 158, 176], top = [178, 184, 198], bot = [84, 90, 106], burn = [46, 44, 52], acc = [96, 140, 190], i, r = function (n) { var x = Math.sin(n * 91.7) * 9999; return x - Math.floor(x); }; m.lights = [];
      m.loft([{ z: 0.16, w: 0.26, t: 0.17, b: -0.18, x: 0.12, y: 0.1 }, { z: 0.34, w: 0.25, t: 0.17, b: -0.17, x: 0.12, y: 0.1, c: acc }, { z: 0.82, w: 0.15, t: 0.1, b: -0.12, x: 0.16, y: 0.12 }, { z: 1.14, w: 0.05, t: 0.03, b: -0.05, x: 0.18, y: 0.13 }], h, top, bot, false);
      m.poly(burn, [[-0.12, 0.2, 0.16], [0.12, 0.29, 0.13], [0.38, 0.16, 0.17], [0.32, -0.04, 0.12], [0.08, -0.08, 0.17], [-0.14, 0.02, 0.13]]);
      m.loft([{ z: -1.05, w: 0.2, t: 0.16, b: -0.15, x: -0.1, y: -0.1 }, { z: -0.62, w: 0.29, t: 0.21, b: -0.19, x: -0.1, y: -0.08 }, { z: -0.14, w: 0.28, t: 0.19, b: -0.18, x: -0.08, y: -0.06 }], h, top, bot, false);
      m.poly(burn, [[-0.36, 0.02, -0.14], [-0.1, 0.13, -0.1], [0.18, 0.04, -0.16], [0.14, -0.2, -0.1], [-0.12, -0.26, -0.16], [-0.34, -0.14, -0.1]]); m.poly(burn, [[-0.28, 0, -1.06], [-0.1, 0.08, -1.06], [0.08, 0, -1.06], [0.06, -0.2, -1.06], [-0.26, -0.2, -1.06]]);
      m.loft([{ z: -0.5, w: 0.11, t: 0.15, b: 0, y: 0.1, x: -0.1 }, { z: -0.22, w: 0.11, t: 0.14, b: 0, y: 0.1, x: -0.1 }], top, PALE, h);
      m.poly(acc, [[-0.32, 0.24, -0.34], [-0.1, 0.24, -0.5], [-0.22, 0.52, -0.48]]); m.poly(EAR, [[-0.27, 0.27, -0.33], [-0.15, 0.27, -0.42], [-0.21, 0.44, -0.44]]);      // the ear that held
      m.poly(acc, [[0.52, 0.46, -0.1], [0.72, 0.4, -0.22], [0.66, 0.68, -0.12]]);                                                                                 // and the one that did not
      [[-0.62, -0.06, -0.72, 0.2], [0.74, -0.2, -0.5, 1.1]].forEach(function (p) { m.loft([{ z: p[2] - 0.32, w: 0.09, t: 0.09, b: -0.09, x: p[0], y: p[1] }, { z: p[2] + 0.3, w: 0.07, t: 0.07, b: -0.07, x: p[0] + p[3] * 0.1, y: p[1] }], h, top, bot); });
      for (i = 0; i < 12; i++) m.box((r(i) - 0.5) * 1.8, (r(i + 20) - 0.5) * 0.8, (r(i + 40) - 0.5) * 2, 0.02 + r(i + 60) * 0.05, 0.015 + r(i + 80) * 0.03, 0.03 + r(i + 99) * 0.07, i % 2 ? burn : bot, r(i + 7) * 3, r(i + 9) * 3);
      m.lights = [[0.18, 0.24, 0.7, [255, 170, 90], 0.5], [-0.1, 0.27, -0.3, [255, 90, 70], 1.7]]; return m;
    }
    function carton() {                                     // the Cardboard Box
      var m = new Mdl(), a = [190, 146, 96], b = [166, 124, 78], inn = [112, 80, 50], tape = [222, 200, 158], s = 0.46, d = 0.32; m.lights = [];
      m.poly(a, [[-s, -d, s], [s, -d, s], [s, d, s], [-s, d, s]]); m.poly(b, [[s, -d, s], [s, -d, -s], [s, d, -s], [s, d, s]]); m.poly(a, [[-s, -d, -s], [s, -d, -s], [s, d, -s], [-s, d, -s]]); m.poly(b, [[-s, -d, s], [-s, -d, -s], [-s, d, -s], [-s, d, s]]);
      m.poly(b, [[-s, -d, -s], [s, -d, -s], [s, -d, s], [-s, -d, s]]); m.poly(inn, [[-s * 0.98, 0, -s * 0.98], [s * 0.98, 0, -s * 0.98], [s * 0.98, 0, s * 0.98], [-s * 0.98, 0, s * 0.98]]);
      m.poly(a, [[-s, d, s], [s, d, s], [s * 0.9, d + 0.12, s + 0.4], [-s * 0.9, d + 0.12, s + 0.4]]); m.poly(a, [[-s, d, -s], [s, d, -s], [s * 0.9, d + 0.3, -s - 0.32], [-s * 0.9, d + 0.3, -s - 0.32]]);
      m.poly(b, [[s, d, s], [s, d, -s], [s + 0.3, d + 0.3, -s * 0.9], [s + 0.3, d + 0.3, s * 0.9]]); m.poly(b, [[-s, d, s], [-s, d, -s], [-s - 0.42, d - 0.06, -s * 0.9], [-s - 0.42, d - 0.06, s * 0.9]]);
      m.poly(tape, [[-0.09, d * 0.98, s + 0.012], [0.09, d * 0.98, s + 0.012], [0.09, 0, s + 0.012], [-0.09, 0, s + 0.012]]); m.lights = [[0, 0.3, 0, [255, 220, 150], 0.4]]; return m;
    }
    function post() {                                       // the Scratching Post: rope, a perch and a ball on a string
      var m = new Mdl(), rope = [204, 176, 128], rope2 = [172, 142, 96], rug = [92, 122, 150], i, k, oct = function (r) { var o = []; for (k = 0; k < 10; k++) o.push([Math.cos(k / 10 * PI * 2) * r, Math.sin(k / 10 * PI * 2) * r]); return o; };
      m.prism(oct(0.58), -0.2, -0.08, rug, [116, 148, 178]); for (i = 0; i < 11; i++) m.prism(oct(i % 2 ? 0.165 : 0.185), -0.08 + i * 0.1, 0.02 + i * 0.1, i % 2 ? rope2 : rope);
      m.prism(oct(0.36), 1.02, 1.12, rug, [116, 148, 178]); m.box(0.46, 1.06, 0, 0.14, 0.02, 0.02, rope2); m.box(0.58, 0.86, 0, 0.008, 0.2, 0.008, [230, 230, 230]);
      m.lights = [[0.58, 0.6, 0, [255, 120, 90], 0], [0, 1.2, 0, [140, 220, 255], 1.4]]; return m;
    }
    function can() {                                        // the Can Opener's beacon: a can, half open, broadcasting
      var m = new Mdl(), t = [186, 192, 200], t2 = [150, 156, 166], lab = [178, 62, 48], n = 16, i, ring = function (r) { var o = []; for (i = 0; i < n; i++) o.push([Math.cos(i / n * PI * 2) * r, Math.sin(i / n * PI * 2) * r]); return o; };
      m.prism(ring(0.52), -0.3, -0.2, t); m.prism(ring(0.49), -0.2, 0.42, lab, t2); m.prism(ring(0.495), 0.02, 0.2, [236, 226, 200]); m.prism(ring(0.52), 0.42, 0.52, t, [66, 58, 56]);
      m.poly(t, ring(0.47).map(function (p) { var q = (p[1] + 0.47) * 0.86; return [p[0], 0.54 + q * 0.94, p[1] * 0.3 - 0.46 + q * 0.2]; })); m.box(0, 1.42, -0.34, 0.07, 0.05, 0.02, t2);       // the lid, peeled back
      m.box(0, 0.8, 0.1, 0.014, 0.3, 0.014, t2); m.lights = [[0, 1.14, 0.1, [255, 90, 60], 0], [0.52, 0.47, 0, [255, 230, 160], 1.1], [-0.52, 0.47, 0, [255, 230, 160], 2]]; return m;
    }
    function mirror() {
      var m = new Mdl(), n = 18, i, o = [], p = []; for (i = 0; i < n; i++) { var a = i / n * PI * 2; o.push([Math.cos(a) * 0.95, Math.sin(a) * 0.95]); p.push([Math.cos(a) * 0.84, Math.sin(a) * 0.84]); }
      m.prism(o, -0.05, 0.05, [140, 116, 70], [186, 156, 98]); m.poly([176, 206, 226], p.map(function (q) { return [q[0], 0.06, q[1]]; }), 0.25); m.poly([90, 96, 108], p.map(function (q) { return [q[0], -0.06, q[1]]; }));
      m.box(0, -0.2, 0, 0.12, 0.16, 0.12, [92, 98, 112]); m.lights = [[0.2, 0.1, 0.1, [255, 60, 40], 0.2]]; return m;
    }
  function beacon() {
    var m = new Mdl(), steel = [160, 168, 184], dk = [100, 108, 124], oct = [];
    for (var k = 0; k < 8; k++) oct.push([Math.cos(k / 8 * PI * 2) * 0.07, Math.sin(k / 8 * PI * 2) * 0.07]);
    m.prism(oct, -0.1, 1.1, steel, [196, 204, 220]);
    var base = []; for (var b = 0; b < 8; b++) base.push([Math.cos(b / 8 * PI * 2) * 0.32, Math.sin(b / 8 * PI * 2) * 0.32]);
    m.prism(base, -0.15, -0.02, dk, steel);
    m.cone(0, 1.18, 0, 0, 0.9, 0, 0.5, 12, [186, 194, 210]);
    m.box(0, 1.35, 0, 0.02, 0.25, 0.02, steel); m.box(0.3, 0.55, 0, 0.22, 0.015, 0.015, dk, 0, 0.2); m.box(-0.3, 0.55, 0, 0.22, 0.015, 0.015, dk, 0, -0.2);
    m.lights = [[0, 1.62, 0, [255, 110, 70], 0], [0.5, 0.9, 0, [120, 220, 255], 1.3], [-0.5, 0.9, 0, [120, 220, 255], 2.1]];
    return m;
  }

    return { hound: hound, terrier: terrier, mastiff: mastiff, toy: toy, station: station, beacon: beacon, wreck: wreck, carton: carton, post: post, can: can, mirror: mirror, ally: ally, cerberus: cerberus, gen: gen, turret: turret, gate: gate, pod: pod, chunk: chunk };
  };
})();
