/*
 * Everything the stations need to show a fleet battle: the other captains, their ships, the dreadnought, orders and radio.
 * Used by the bridge, engineering, tactical and the main viewer. In every other mission it does nothing.
 *
 *   FleetUI.init(missionInfo)  FleetUI.state(m)      feed it the same messages the page gets
 *   FleetUI.handlers(role)                           { fb, fx, radio } to merge into the page's message handlers
 *   FleetUI.cev(m)                                   sounds for fleet events; true if it handled the event
 *   FleetUI.portrait(id, px)                         a captain's portrait as SVG (0 = whoever is on our bridge). Drawn by cats.js
 *   FleetUI.comms(parent)                            the comms box (portrait + line), shown when somebody talks
 *   FleetUI.roster(el)                               the fleet list, kept up to date from state()
 *   FleetUI.under(ctx, V) / FleetUI.over(ctx, V)     draw on a map, before and after the hostiles
 *   FleetUI.headline(m) / FleetUI.warning(m)         text for the order bar and the red banner
 *   FleetUI.briefing() / FleetUI.report(end)         HTML for the briefing and the after-action report
 */
(function () {
  'use strict';
  var info = null, M = null, at = 0, ally = {}, beams = [], flashes = [], boxes = [], lists = [], role = '', last = {};

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function now() { return performance.now(); }
  function snd(name, a, b) { if (window.FleetUI.mute) return; if (window.Sound && Sound[name]) Sound[name](a, b); }

  // ------------------------------------------------------------------ the captains
  function portrait(id, px) { var a = ally[id]; return a ? Cats.draw(a.coat, px, Cats.rest(a.role), a.role === 'flag') : window.CrewUI ? CrewUI.portrait('bridge', px) : ''; }

  // ------------------------------------------------------------------ feed
  function init(mi) {
    info = mi && mi.fleet ? mi.fleet : null; M = null; ally = {}; beams = []; flashes = []; last = {};
    if (info) info.roster.forEach(function (r) { ally[r.id] = r; });
    lists.forEach(function (l) { l.innerHTML = ''; l._rows = null; l.style.display = info ? '' : 'none'; });
    boxes.forEach(function (b) { b.className = b._base; });
  }
  function state(m) {
    M = m; at = now();
    if (!m.fleet || !info) return;
    m.fleet.al.forEach(function (a) { a.x = a[1]; a.y = a[2]; });
    lists.forEach(function (l) { drawRoster(l, m.fleet); });
  }
  function on() { return !!(info && M && M.fleet); }
  function lookup(id) {                                    // where a ship is right now
    if (!M) return null;
    var dt = Math.min((now() - at) / 1000, 0.25), h;
    if (id === 0) { h = M.ship.heading * Math.PI / 180; return { x: M.ship.x + Math.sin(h) * M.ship.speed * dt, y: M.ship.y - Math.cos(h) * M.ship.speed * dt }; }
    if (id < 100) { var a = M.fleet && M.fleet.al.filter(function (q) { return q[0] === id; })[0]; if (!a) return null; h = a[3] * Math.PI / 180; return { x: a[1] + Math.sin(h) * a[6] * dt, y: a[2] - Math.cos(h) * a[6] * dt }; }
    var e = M.combat && M.combat.enemies.filter(function (q) { return q.id === id; })[0];
    return e ? { x: e.x, y: e.y } : null;
  }
  function near(x, y) { return M ? Math.hypot(x - M.ship.x, y - M.ship.y) : 9999; }

  function handlers(r) {
    role = r;
    return {
      fb: function (m) {                                   // [from, to, from, to ...]; "to" -1 means a point: x, y follow
        for (var i = 0, b = m.b; i < b.length;) {
          var o = { a: b[i], b: b[i + 1], until: now() + 260 };
          if (o.b === -1) { o.x = b[i + 2]; o.y = b[i + 3]; i += 4; } else i += 2;
          beams.push(o);
        }
      },
      fx: function (m) {
        var d = near(m.x, m.y), v = clamp(1 - d / 900, 0.12, 1);
        flashes.push({ k: m.k, x: m.x, y: m.y, x2: m.x2, y2: m.y2, r: m.r || 12, big: m.big, t: now(), life: m.k === 'gun' ? 900 : m.k === 'blast' ? 2200 : m.k === 'kill' || m.k === 'lost' ? 900 : 420 });
        switch (m.k) {
          case 'kill': snd('far', v); break;
          case 'lost': snd('far', Math.max(0.6, v), true); break;
          case 'part': snd('far', Math.max(0.5, v)); break;
          case 'gun': snd('cannon', m.big); if (window.Fx && Fx.rumble) Fx.rumble(m.big ? 1 : clamp(1.2 - d / 500, 0.2, 0.9)); break;
          case 'burst': snd('far', 0.5); break;
          case 'blast': case 'gatefall': snd('blast'); if (window.Fx && Fx.rumble) Fx.rumble(1); break;
          case 'jump': snd('jump', v); break;
          case 'pod': if (m.by === 0) snd('success'); break;
        }
      },
      radio: function (m) {
        var a = ally[m.id];
        if (!a) return;
        snd('radio', a.coat.size, a.role);
        boxes.forEach(function (b) { showLine(b, a, m); });
      }
    };
  }
  function cev(m) {
    switch (m.ev) {
      case 'dread': snd('dread'); if (window.Fx && Fx.rumble) Fx.rumble(0.8); return true;
      case 'gunCharge': snd('charge', m.secs); return true;
      case 'exposed': case 'rejoin': snd('fanfare'); return true;
      case 'retreat': snd('alarm'); return true;
      case 'crippled': snd('alarm'); snd('blast'); if (window.Fx && Fx.rumble) Fx.rumble(1); return true;
      case 'order': snd('success'); return true;
      case 'jump': snd('jump', 1); return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ comms box
  function comms(parent, cls) {
    var b = document.createElement('div');
    b._base = 'comms ' + (cls || ''); b.className = b._base;
    b.innerHTML = '<div class="cp"></div><div class="ct"><b></b><span></span></div>';
    parent.appendChild(b); boxes.push(b);
    return b;
  }
  function showLine(b, a, m) {
    if (b._who !== a.id) { b._who = a.id; b.firstChild.innerHTML = portrait(a.id, 96); }
    b._radio = now() + speak(b, a.rank + ' ' + a.cap + ', ' + a.name, m.text, m.pri >= 7) * 1000;
  }
  // one of our own cats, from a station it is running by itself. The fleet's radio goes first
  function crewLine(c, m) {
    var said = false;
    boxes.forEach(function (b) {
      if (b._radio > now()) return;
      if (b._who !== 'c' + c.key) { b._who = 'c' + c.key; b.firstChild.innerHTML = CrewUI.draw(c, 96); }
      speak(b, c.name + ', ' + CrewUI.job[m.st][0].toLowerCase(), m.text, false); said = true;
    });
    if (said) snd('radio', c.coat.size, c.role);
  }
  function speak(b, who, text, hot) {
    b.querySelector('b').textContent = who;
    b.querySelector('span').textContent = text;
    var secs = clamp(2.2 + text.length / 17, 3, 7.5);
    b.className = b._base + ' on talk' + (hot ? ' hot' : '');
    clearTimeout(b._t1); clearTimeout(b._t2);
    b._t1 = setTimeout(function () { b.classList.remove('talk'); }, secs * 620);
    b._t2 = setTimeout(function () { b.className = b._base; }, secs * 1000);
    return secs;
  }

  // ------------------------------------------------------------------ the fleet list
  function roster(el) { lists.push(el); el.style.display = 'none'; return el; }
  function drawRoster(el, f) {
    if (!el._rows) {
      el.innerHTML = '<h2><span>Fleet</span><em></em></h2><div class="fl"></div>';
      el._rows = {};
      info.roster.forEach(function (r) {
        var d = document.createElement('div');
        d.className = 'fr'; d.innerHTML = '<span>' + esc(r.name) + '</span><i><u></u></i>';
        el.lastChild.appendChild(d); el._rows[r.id] = d;
      });
    }
    var h = el.querySelector('em');
    h.textContent = f.ph === 'muster' ? 'forming up' : f.foes + ' hostile' + (f.inb > 0 ? ' +more' : '');
    var seen = {};
    f.al.forEach(function (a) {
      var r = ally[a[0]], d = el._rows[a[0]], k = clamp(a[4] / r.hull, 0, 1); seen[a[0]] = 1;
      d.className = 'fr' + (k < 0.35 ? ' bad' : k < 0.7 ? ' hurt' : '') + (f.ord && f.ord.tgt === a[0] ? ' ord' : '') + (a[7] >= 2 ? ' swarm' : '');
      d.lastChild.firstChild.style.width = k * 100 + '%';
    });
    f.out.forEach(function (o) { var d = el._rows[o[0]]; d.className = 'fr ' + (o[1] ? 'home' : 'lost'); d.lastChild.firstChild.style.width = '0'; });
  }

  // ------------------------------------------------------------------ maps. V: { X, Y, sc, small }
  var HULL = [[0, 119], [8, 112], [11, 82], [19, 82], [23, 104], [33, 109], [42, 98], [42, 70], [35, 52], [40, 30], [50, 12], [50, -20], [41, -50], [46, -84], [33, -109], [13, -100], [0, -112]];
  function bigShape(ctx, b, V) {
    var h = b.h * Math.PI / 180, c = Math.cos(h), s = Math.sin(h);
    function p(q, sg) { return [V.X(b.x + c * q[0] * sg + s * q[1]), V.Y(b.y + s * q[0] * sg - c * q[1])]; }
    ctx.beginPath();
    HULL.forEach(function (q, i) { var r = p(q, 1); if (i) ctx.lineTo(r[0], r[1]); else ctx.moveTo(r[0], r[1]); });
    for (var i = HULL.length - 2; i > 0; i--) { var r = p(HULL[i], -1); ctx.lineTo(r[0], r[1]); }
    ctx.closePath();
  }
  function allyShape(ctx, cls, s) {
    ctx.beginPath();
    if (cls === 'battleship') { ctx.moveTo(0, -s); ctx.lineTo(s * 0.34, -s * 0.5); ctx.lineTo(s * 0.44, s * 0.4); ctx.lineTo(s * 0.26, s); ctx.lineTo(-s * 0.26, s); ctx.lineTo(-s * 0.44, s * 0.4); ctx.lineTo(-s * 0.34, -s * 0.5); }
    else if (cls === 'cruiser') { ctx.moveTo(0, -s); ctx.lineTo(s * 0.3, -s * 0.1); ctx.lineTo(s * 0.62, s * 0.55); ctx.lineTo(s * 0.24, s * 0.9); ctx.lineTo(-s * 0.24, s * 0.9); ctx.lineTo(-s * 0.62, s * 0.55); ctx.lineTo(-s * 0.3, -s * 0.1); }
    else if (cls === 'destroyer') { ctx.moveTo(0, -s); ctx.lineTo(s * 0.55, s * 0.8); ctx.lineTo(0, s * 0.45); ctx.lineTo(-s * 0.55, s * 0.8); }
    else if (cls === 'corvette') { ctx.moveTo(0, -s); ctx.lineTo(s * 0.6, s * 0.7); ctx.lineTo(-s * 0.6, s * 0.7); }
    else if (cls === 'tender') { ctx.rect(-s * 0.5, -s * 0.8, s, s * 1.6); }
    else { ctx.moveTo(0, -s); ctx.lineTo(s * 0.5, -s * 0.4); ctx.lineTo(s * 0.5, s * 0.8); ctx.lineTo(-s * 0.5, s * 0.8); ctx.lineTo(-s * 0.5, -s * 0.4); }
    ctx.closePath();
  }
  function under(ctx, V) {
    if (!on()) return;
    var f = M.fleet, t = now() / 1000, b = f.big, i;
    // line of fire of the main gun
    if (b && b.gun) {
      var g = b.gun, h = b.h * Math.PI / 180, a = g.aim * Math.PI / 180, mx = b.x + Math.sin(h) * 116, my = b.y - Math.cos(h) * 116, k = 1 - g.t / g.of, L = info.big.range;
      var cx = Math.cos(a) * g.half, cy = Math.sin(a) * g.half, ex = mx + Math.sin(a) * L, ey = my - Math.cos(a) * L;
      ctx.beginPath(); ctx.moveTo(V.X(mx + cx), V.Y(my + cy)); ctx.lineTo(V.X(ex + cx), V.Y(ey + cy)); ctx.lineTo(V.X(ex - cx), V.Y(ey - cy)); ctx.lineTo(V.X(mx - cx), V.Y(my - cy)); ctx.closePath();
      var al = (g.lock ? 0.28 + 0.2 * Math.sin(t * 22) : 0.1 + 0.16 * k);
      ctx.fillStyle = C('hot', al); ctx.fill(); ctx.strokeStyle = C('hot', (0.35 + 0.5 * k)); ctx.lineWidth = 1; ctx.stroke();
    }
    if (b) {
      bigShape(ctx, b, V);
      ctx.fillStyle = b.dead ? C('wreck', 0.8) : C('bighull', 0.94); ctx.fill(); ctx.strokeStyle = b.core ? C('core', (0.6 + 0.4 * Math.sin(t * 6))) : C('foe'); ctx.lineWidth = 1.6; ctx.stroke();
      if (!b.core && !b.dead) { ctx.beginPath(); ctx.arc(V.X(b.x), V.Y(b.y), 128 * V.sc, 0, 7); ctx.strokeStyle = C('foe', 0.18); ctx.stroke(); }
    }
    // orders: a marker with a line to it
    var o = f.ord;
    if (o && o.x !== null) {
      var ox = V.X(o.x), oy = V.Y(o.y), me = lookup(0);
      ctx.strokeStyle = C('order', (0.45 + 0.25 * Math.sin(t * 4))); ctx.lineWidth = 1.5; ctx.setLineDash([6, 5]);
      if (o.r) { ctx.beginPath(); ctx.arc(ox, oy, o.r * V.sc, 0, 7); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(V.X(me.x), V.Y(me.y)); ctx.lineTo(ox, oy); ctx.stroke(); ctx.setLineDash([]);
    }
    // pods
    for (i = 0; i < f.pods.length; i++) {
      var p = f.pods[i], px = V.X(p[1]), py = V.Y(p[2]), pl = (t * 1.2 + i * 0.3) % 1;
      ctx.fillStyle = C('pod'); ctx.beginPath(); ctx.arc(px, py, 3, 0, 7); ctx.fill();
      ctx.strokeStyle = C('pod', (1 - pl)); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(px, py, 3 + pl * 11, 0, 7); ctx.stroke();
      if (!V.small && f.ph === 'retreat') { ctx.font = Look.font(10); ctx.textAlign = 'center'; ctx.fillStyle = C('pod', 0.9); ctx.fillText('Pod: ' + p[3], px, py + 17); }
    }
    // friends
    f.al.forEach(function (a) {
      var r = ally[a[0]], q = lookup(a[0]), x = V.X(q.x), y = V.Y(q.y), s = Math.max(V.small ? 5 : 7.5, r.r * 1.1 * V.sc), k = clamp(a[4] / r.hull, 0, 1), tgt = o && o.tgt === a[0];
      if (r.cls === 'tender' && !V.small) { ctx.strokeStyle = C('tender', 0.35); ctx.lineWidth = 1; ctx.setLineDash([2, 5]); ctx.beginPath(); ctx.arc(x, y, info.feed * V.sc, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
      ctx.save(); ctx.translate(x, y); ctx.rotate(a[3] * Math.PI / 180);
      allyShape(ctx, r.cls, s);
      ctx.fillStyle = r.cls === 'tender' ? C('tender') : r.cls === 'hospital' ? C('hosp') : k < 0.35 ? C('hurt') : r.key === 'mew' || r.role === 'flag' ? C('flag') : C('ally');
      ctx.globalAlpha = 0.92; ctx.fill(); ctx.globalAlpha = 1; ctx.strokeStyle = C('chart', 0.8); ctx.lineWidth = 1; ctx.stroke();
      if (r.cls === 'hospital' || r.cls === 'tender') { ctx.fillStyle = r.cls === 'hospital' ? C('cross') : C('crossD'); ctx.fillRect(-s * 0.32, -s * 0.09, s * 0.64, s * 0.18); ctx.fillRect(-s * 0.09, -s * 0.32, s * 0.18, s * 0.64); }
      ctx.restore();
      if (a[5] > 0) { ctx.strokeStyle = C('info', (0.12 + 0.3 * a[5] / r.shield)); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, s * 1.25 + 2, 0, 7); ctx.stroke(); }
      if (k < 0.995) { var bw = Math.max(16, s * 1.7); ctx.fillStyle = C('barbg', 0.8); ctx.fillRect(x - bw / 2, y + s * 1.2 + 3, bw, 3); ctx.fillStyle = k < 0.35 ? C('hot') : C('us'); ctx.fillRect(x - bw / 2, y + s * 1.2 + 3, bw * k, 3); }
      if (!V.small || tgt) { ctx.font = Look.font(V.small ? 9 : 10.5); ctx.textAlign = 'center'; ctx.fillStyle = tgt ? C('order') : a[7] >= 2 ? C('hotL', 0.95) : C('allyL', 0.75); ctx.fillText(r.name, x, y - s * 1.25 - 5); }
    });
  }
  function over(ctx, V) {
    if (!on()) return;
    var t = now();
    beams = beams.filter(function (b) { return b.until > t; });
    ctx.lineCap = 'round';
    beams.forEach(function (b) {
      var p = lookup(b.a), q = b.b === -1 ? b : lookup(b.b);
      if (!p || !q) return;
      ctx.globalAlpha = clamp((b.until - t) / 260, 0, 1) * 0.85; ctx.strokeStyle = b.a < 100 ? C('ally') : C('hot'); ctx.lineWidth = V.small ? 1 : 1.4;
      ctx.beginPath(); ctx.moveTo(V.X(p.x), V.Y(p.y)); ctx.lineTo(V.X(q.x), V.Y(q.y)); ctx.stroke();
    });
    ctx.globalAlpha = 1;
    flashes = flashes.filter(function (f) { return t - f.t < f.life; });
    flashes.forEach(function (f) {
      var u = (t - f.t) / f.life, x = V.X(f.x), y = V.Y(f.y);
      if (f.k === 'gun') {
        ctx.globalAlpha = 1 - u; ctx.strokeStyle = C('blastL'); ctx.lineWidth = (f.big ? 92 : 44) * V.sc * (1 - u * 0.7); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(V.X(f.x2), V.Y(f.y2)); ctx.stroke();
        ctx.strokeStyle = C('hot'); ctx.lineWidth *= 0.5; ctx.stroke(); ctx.globalAlpha = 1; return;
      }
      var R = { kill: 26, lost: 40, part: 30, blast: 230, burst: 24, gatefall: 120, jump: 34, jumpout: 26, pod: 22, pop: 9, hit: 9 }[f.k] || 14, col = f.k === 'jump' || f.k === 'jumpout' ? 'info' : f.k === 'pod' ? 'pod' : 'blast';
      ctx.fillStyle = C(col, 0.6 * (1 - u)); ctx.beginPath(); ctx.arc(x, y, Math.max(2, R * V.sc * (0.3 + u)), 0, 7); ctx.fill();
      ctx.strokeStyle = C(col, 1 - u); ctx.lineWidth = 1.5; ctx.stroke();
    });
  }

  // ------------------------------------------------------------------ words
  function headline(m) {
    var f = m.fleet, o = f.ord, idle = { muster: 'Form up with the fleet', brawl: 'Hold the line', cerb: 'Bring down Cerberus', run: 'Destroy its reactor', won: f.how === 'fled' ? 'They are running' : 'Get clear!', retreat: 'Get everyone home' }[f.ph];
    var kick = f.ph === 'muster' ? 'Muster' : f.ph === 'retreat' ? 'Fighting retreat' : f.crip ? 'Crippled' : o ? 'Orders from the flag' : 'Claws out';
    var fuse = f.fuse === null ? '' : ({ gate: 'Gate falls in', overload: 'It fires in', flee: 'It escapes in' }[f.fk] || '');
    return { kick: kick, title: o ? o.title : idle, help: f.help || '', p: f.jump > 0 ? f.jump : f.pk > 0 ? f.pk : o ? o.p : f.ph === 'cerb' || f.ph === 'run' ? 1 - (f.big ? f.big.hull : 0) / 100 : 0, fuse: fuse, secs: f.fuse, warn: f.crip || f.ph === 'retreat' || f.onMe > 1 };
  }
  function warning(m) {                                    // the one thing that matters more than a torpedo
    var f = m.fleet, g = f && f.big && f.big.gun;
    if (g && g.us && g.t < 9.5) return 'Main gun ' + (g.lock ? 'LOCKED' : 'charging') + ' and we are right in front of it. MOVE! ' + Math.ceil(g.t) + 's';
    if (f && f.crip) return 'Crippled. They have lost interest in us. Limp clear and repair';
    return '';
  }
  function briefing() {
    if (!info) return '';
    return '<div class="crew">' + info.roster.map(function (r) { return '<div class="cm" title="' + esc(r.label) + '">' + portrait(r.id, 56) + '<b>' + esc(r.cap) + '</b><span>' + esc(r.name) + '</span></div>'; }).join('') + '</div>';
  }
  var FATE = { home: 'home', crippled: 'home, barely', towed: 'towed home', lost: 'ship lost, captain safe', missing: 'cut off, still flying' };
  function report(e) {
    return '<div class="rep">' + e.roster.map(function (r) {
      return '<div class="rr ' + r.fate + (r.me ? ' me' : '') + '">' + portrait(r.id, 34) + '<div><p><b>' + esc(r.name) + '</b><em>' + (r.kills ? r.kills + (r.kills === 1 ? ' kill' : ' kills') : r.pods ? r.pods + (r.pods === 1 ? ' pod' : ' pods') : '') + '</em></p><p><span>' + (r.me ? 'Your crew' : esc(r.cap)) + '</span><i>' + (r.me && r.fate === 'missing' ? 'wrong side of the gate' : FATE[r.fate]) + '</i></p></div></div>';
    }).join('') + '</div>';
  }

  window.FleetUI = { crewLine: crewLine, init: init, state: state, on: on, handlers: handlers, cev: cev, portrait: portrait, comms: comms, roster: roster, under: under, over: over, headline: headline, warning: warning, briefing: briefing, report: report, lookup: lookup, ally: function (id) { return ally[id]; }, info: function () { return info; }, HULL: HULL, FATE: FATE };
})();
