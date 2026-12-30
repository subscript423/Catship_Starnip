'use strict';
/*
 * CATS AT THE CONTROLS. When a seat is held by a cat (crew-seats.js), this file plays it: a pilot, an engineer and a gunner.
 *
 * They only use what a player at that station could see and do. The pilot turns the same dial, the engineer has one pair of paws and one job at
 * a time, and all of them need a moment to notice things. When hunting the red dot they get the same warmer and colder as you do.
 *
 *   tick(dt)      once per simulated tick
 *   wake(st)      a cat has just sat down at st
 *   release(st)   a player has just taken st over
 *   say(st, key, vars, pri)   one line from crew-talk.js, if that seat is a cat's and it is quiet enough to hear it
 */
const { JOB, SELF } = require('./crew-talk');

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
// how quick a cat is to notice things. Nervous cats jump sooner, sleepy cats finish the dream first
const QUICK = { nervous: 0.85, skittish: 0.85, wingman: 0.9, sleepy: 1.25, tender: 1.1, goof: 1.15 };
// seconds a repair takes once the cat is at it
const WORK = { align: [12, 18], sequence: [10, 17], freq: [12, 18], wires: [10, 16], purge: [11, 17] };

module.exports = function createBots(api) {
  const { state, clamp, norm, angleDiff, SYSTEMS } = api;
  const brg = api.bearingTo, W = api.WORLD;
  const cat = (st) => state.seats[st].hold === 'cat';
  const quick = (st) => QUICK[api.roleOf(state.crew[st])] || 1;
  let P, E, G, V;

  const newPilot = () => ({ t: rnd(0.4, 1), side: Math.random() < 0.5 ? 1 : -1, flip: 0, move: null, seen: {}, dest: '', near: false, order: 0, hunt: null, tour: null, run: 0, gun: 0 });
  const newEngineer = () => ({ job: null, seen: {}, drag: null, t: rnd(0.5, 1.5), mode: '' });
  const newGunner = () => ({ t: rnd(0.4, 1), seen: {}, had: false, ids: {}, blind: 0, far: 0, kills: state.mission ? state.mission.stats.kills : 0, dry: false });
  function reset() { P = newPilot(); E = newEngineer(); G = newGunner(); V = { last: -99, by: {}, said: [], idle: 14 }; }
  function wake(st) { if (st === 'bridge') P = newPilot(); else if (st === 'engineering') { E = newEngineer(); E.t = 0.3; } else G = newGunner(); }
  function release(st) { if (st === 'engineering' && dropJob()) api.sendTasks(); }

  // ---------------------------------------------------------------- talking
  function say(st, key, vars, pri) {
    if (!cat(st) || !V) return false;
    pri = pri || 2;
    const now = state.time, F = state.fleet, id = state.crew[st], k = st + key;
    if (now - V.last < (pri >= 4 ? 1.5 : pri === 3 ? 3.2 : pri === 2 ? 5.5 : 10)) return false;
    if (now - (V.by[k] === undefined ? -99 : V.by[k]) < (pri >= 4 ? 7 : 14)) return false;
    if (F && pri < 4 && F.t - F.lastSay < Math.max(2.5, (F.lastLen || 0) + 1)) return false;      // the admiral has the floor
    const own = SELF[id] && SELF[id][key], job = JOB[st][key];
    // in its own words about half the time, and never anything anybody said lately
    const fresh = (l) => (l || []).filter((x) => !V.said.includes(x)), a = fresh(own), b = fresh(job);
    const list = a.length && (!b.length || Math.random() < 0.55) ? a : b.length ? b : own || job;
    if (!list) return false;
    const l = pick(list);
    V.said.push(l); if (V.said.length > 14) V.said.shift();
    const text = l.replace(/\{(\w+)\}/g, (m, w) => (vars && vars[w] !== undefined ? vars[w] : m)).replace(/(^|[.?!] )([a-z])/g, (m, x, c) => x + c.toUpperCase());
    V.last = now; V.by[k] = now;
    api.broadcast({ t: 'crewsay', st, cat: id, text, pri });
    return true;
  }
  function chatter(dt) {                 // nothing going on: somebody fills the silence, sooner or later
    V.idle -= dt;
    if (V.idle > 0) return;
    const busy = state.combat.active || state.tasks.length || state.fleet;
    V.idle = busy ? 8 : rnd(20, 38);
    if (busy) return;
    const who = Object.keys(state.crew).filter(cat);
    if (who.length) say(pick(who), 'idle', null, 1);
  }

  // ---------------------------------------------------------------- the pilot
  const S = () => state.ship;
  const far = (o) => Math.hypot(o.x - S().x, o.y - S().y);
  function steer(h, thr, now) {
    const helm = state.helm, was = helm.targetHeading, err = Math.abs(angleDiff(was, h));
    if (err > (now ? 3 : 5)) {
      helm.targetHeading = Math.round(norm(h + rnd(-1.4, 1.4))) % 360;
      api.paw('bridge', { k: 'course', d: Math.round(angleDiff(was, helm.targetHeading)), h: helm.targetHeading });
    }
    thr = Math.round(clamp(thr, 0, 1) * 20) / 20;
    if (Math.abs(thr - helm.throttle) >= 0.1 || (thr !== helm.throttle && (thr === 0 || thr === 1))) {
      helm.throttle = thr;
      api.paw('bridge', { k: 'speed', v: thr });
    }
  }
  // The straight line would go through the Kibble Belt: aim for its edge instead
  function around(x, y) {
    const s = S();
    for (const p of api.POIS) {
      if (p.type !== 'asteroids') continue;
      const R = p.r + 45, d = far(p);
      if (d < R || Math.hypot(p.x - x, p.y - y) < R) continue;
      const L = Math.hypot(x - s.x, y - s.y) || 1, u = clamp(((p.x - s.x) * (x - s.x) + (p.y - s.y) * (y - s.y)) / (L * L), 0, 1);
      if (Math.hypot(s.x + (x - s.x) * u - p.x, s.y + (y - s.y) * u - p.y) >= R) continue;
      const c = brg(s.x, s.y, p.x, p.y), a = angleDiff(c, brg(s.x, s.y, x, y)) >= 0 ? 1 : -1, h = norm(c + a * (Math.asin(clamp(R / d, 0, 1)) * 180 / Math.PI + 3)) * Math.PI / 180;
      if (P.rocks !== P.dest) { P.rocks = P.dest; say('bridge', 'around', null, 2); }
      return [s.x + Math.sin(h) * 200, s.y - Math.cos(h) * 200];
    }
    return [x, y];
  }
  function go(x, y, near, stop) {
    const s = S(), d = Math.hypot(x - s.x, y - s.y);
    if (d <= near) return { h: state.helm.targetHeading, t: stop || 0, there: true };
    const [tx, ty] = state.fleet ? [x, y] : around(x, y), h = brg(s.x, s.y, tx, ty);
    let t = d < near + 28 ? 0.4 : d < near + 65 ? 0.7 : 1;
    if (Math.abs(angleDiff(s.heading, h)) > 100) t = Math.min(t, 0.5);
    return { h, t };
  }
  const inside = (h, r) => { const a = h * Math.PI / 180, x = S().x + Math.sin(a) * r, y = S().y - Math.cos(a) * r; return x > 70 && y > 70 && x < W - 70 && y < W - 70; };

  // Circle at a distance we can claw them from and they cannot bite us, closing in to line up a torpedo now and then
  function fight(e, aim) {
    const s = S(), c = state.combat, d = far(aim || e), b = brg(s.x, s.y, (aim || e).x, (aim || e).y), T = api.ENEMY_TYPES[e.type], beam = T && T.beam ? T.beam.range : 0;
    const lo = Math.max(beam - 15, 95), hi = lo + 50;                          // just inside its bite: ours is worse
    if (state.time > P.flip) { P.side = -P.side; P.flip = state.time + rnd(18, 36); }
    let k = d > hi + 50 ? 14 : d > hi ? 34 : d >= lo ? 74 : 97;                // never so far round that the claws cannot reach
    if (c.stock > 0 && c.tubeCd < 1.5 && d > lo && d < 240) { k = Math.min(k, 36); if (state.time > P.run) { P.run = state.time + 40; say('bridge', 'line', null, 1); } }
    let h = norm(b + k * P.side);
    if (!inside(h, 110)) { const q = norm(b - k * P.side); if (inside(q, 110)) { P.side = -P.side; P.flip = state.time + rnd(16, 32); h = q; } else h = brg(s.x, s.y, W / 2, W / 2); }
    return { h, t: d > hi || d < lo ? 1 : 0.85 };
  }
  const nearest = (list) => list.slice().sort((a, b) => far(a) - far(b))[0];

  // Hunting something that is not on the chart. All we get is a needle: fly a stretch, see whether it moved, turn if it did not like it.
  function hunt() {
    const s = S(), sig = api.signal(), dir = api.signalDir(sig);
    let H = P.hunt;
    if (!H || H.stage !== state.mission.stage) { H = P.hunt = { stage: state.mission.stage, x: s.x, y: s.y, sig, h: state.mission.stage ? 50 : 18, side: 1, last: 1 }; say('bridge', 'hunt', null, 3); }
    if (dir !== null) { if (!H.close) { H.close = true; say('bridge', 'close', null, 3); } return { h: dir, t: 0.85 }; }
    const moved = Math.hypot(s.x - H.x, s.y - H.y);
    if (moved > 85) {
      const eff = Math.min(1, state.power.sensors * api.EFFICIENCY[state.systems.sensors] / 100), r = clamp((sig - H.sig) * (1000 + 1000 * eff) / moved, -1, 1);
      if (r < H.last - 0.15) H.side = -H.side;                                 // the last turn made it worse
      if (sig > 0.02 && r < 0.86) H.h = norm(H.h + H.side * Math.min(130, Math.acos(r) * 180 / Math.PI * 0.92));
      say('bridge', r > 0.35 ? 'warmer' : 'colder', null, 2);
      H.last = r; H.x = s.x; H.y = s.y; H.sig = sig;
    }
    if (!inside(H.h, 160)) { H.h = brg(s.x, s.y, W / 2 + rnd(-300, 300), W / 2 + rnd(-300, 300)); H.x = s.x; H.y = s.y; H.sig = sig; }
    return { h: H.h, t: 1 };
  }

  function visit(p, near, key) {           // fly to a place everybody knows the address of
    const known = state.discovered.has(p.id), sec = api.sectorOf(p), x = known ? p.x : sec.col * 200 + 100, y = known ? p.y : sec.row * 200 + 100, g = go(x, y, known ? near : 10);
    if (P.dest !== p.id + state.mission.stage) { P.dest = p.id + state.mission.stage; P.near = false; if (!g.there) say('bridge', key || 'course', { place: p.name.replace(/^(The|Wreck) /, (m) => (m === 'The ' ? 'the ' : 'the wreck ')) }, 3); }
    if (!P.near && far(p) < near + 80) { P.near = true; say('bridge', 'slow', null, 2); }
    return g;
  }

  function fleetPlan() {
    const F = api.fleet.F, s = S(), o = F.order, c = state.combat, msg = api.fleet.message();
    if (o && o.no !== P.order) { P.order = o.no; P.t = rnd(0.6, 1.4) * quick('bridge'); if (['cover', 'screen', 'intercept', 'part', 'resupply'].includes(o.kind)) say('bridge', o.kind === 'resupply' ? 'limp' : 'order', null, 3); }
    if (F.me.home) return null;
    if (msg.ph === 'retreat') {
      if (!o) return null;
      if (o.now === 'pod' && o.x !== undefined) { if (far(o) < 90) say('bridge', 'pod', null, 3); return go(o.x, o.y, 38); }
      return o.now === 'leave' || F.me.crippled ? go(o.x !== undefined ? o.x : api.fleet.gate().x, o.x !== undefined ? o.y : api.fleet.gate().y, 38) : go(o.x, o.y, 90, 0.4);
    }
    if (F.me.crippled) {
      say('bridge', 'limp', null, 3);
      if (o && o.x !== undefined) return go(o.x, o.y, 78);
      const e = nearest(c.enemies.filter((q) => q.hull > 0)), g = api.fleet.gate();
      if (!e || far(e) > 260) return go(g.x, g.y, 160);
      const a = brg(e.x, e.y, s.x, s.y); return { h: norm(a + clamp(angleDiff(a, brg(s.x, s.y, g.x, g.y)), -60, 60)), t: 1 };      // away from them, and roughly home
    }
    if (o && o.kind === 'resupply' && o.x !== undefined) return go(o.x, o.y, 78);
    if (o && ['screen', 'muster', 'cover'].includes(o.kind) && o.x !== undefined && far(o) > (o.r || 100) * 0.6) return go(o.x, o.y, 50, 0.5);
    let t = o && o.tgt >= 100 ? c.enemies.find((e) => e.id === o.tgt) : null;
    if (!t) t = nearest(c.enemies.filter((e) => e.type !== 'gun' && e.hull > 0));
    if (!t) return { h: state.helm.targetHeading, t: 0.2 };
    if (t.part) {                                                              // a piece of the dreadnought: come at it from the side it can be hit from
      const a = norm(F.big.heading + t.face) * Math.PI / 180, x = t.x + Math.sin(a) * 140, y = t.y - Math.cos(a) * 140, d = Math.hypot(x - s.x, y - s.y);
      if (d > 60) return go(x, y, 10, 0.4);
    }
    return fight(t);
  }

  function plan() {
    const mm = state.mission, st = api.STAGES[mm.stage], c = state.combat;
    if (state.fleet) return fleetPlan();
    const foes = c.active ? c.enemies.filter((e) => e.hull > 0) : [];
    if (foes.length) return fight(foes.find((e) => e.id === c.targetId) || nearest(foes));
    if (st.kind === 'combat') return { h: state.helm.targetHeading, t: 0.6 };
    if (st.hidden) {
      const p = api.poiById(st.poi);
      if (!state.discovered.has(st.poi)) return hunt();
      if (P.found !== st.poi) { P.found = st.poi; P.dest = p.id + mm.stage; say('bridge', 'found', null, 4); }
      return go(p.x, p.y, (st.range || 110) - 35);
    }
    if (st.roam && !(api.showing() && mm.elapsed > 420)) {                     // free roam: see the sights. Only the show ever ends it
      if (!P.tour || state.time > P.tour.until) {
        const all = api.POIS.filter((p) => !['asteroids', 'starbase'].includes(p.type) && (!P.tour || p.id !== P.tour.id));
        P.tour = { id: pick(all).id, until: Infinity };
      }
      const p = api.poiById(P.tour.id), g = visit(p, p.r + 60, 'roam');
      if (g.there && P.tour.until === Infinity) P.tour.until = state.time + rnd(12, 22);
      return g;
    }
    if (st.poi) { const r = st.range || (st.kind === 'dock' ? api.DOCK_RANGE : api.SCAN_RANGE), g = visit(api.poiById(st.poi), st.kind === 'dock' ? r * 0.55 : r - 35); if (g.there && st.kind === 'dock' && P.docked !== mm.stage) { P.docked = mm.stage; say('bridge', 'dock', null, 2); } return g; }
    return { h: state.helm.targetHeading, t: 0 };
  }

  function pilot(dt) {
    const s = S(), c = state.combat, q = quick('bridge');
    if (c.active || state.fleet) {
      // torpedoes: notice them, then get out of the way
      let tp = null, td = 118;
      for (const t of c.torps) {
        if (t.o !== 'e') continue;
        const d = far(t);
        if (d < 230 && P.seen[t.id] === undefined) P.seen[t.id] = Math.random() < (state.shield > 34 ? 0.6 : 0.1) ? Infinity : state.time + rnd(0.35, 1.1) * q;      // with the hackles up it is often worth holding on
        if (P.seen[t.id] <= state.time && d < td && Math.abs(angleDiff(t.heading, brg(t.x, t.y, s.x, s.y))) < 80) { td = d; tp = t; }
      }
      if (tp && (!P.move || P.move.id !== tp.id || state.time > P.move.until)) {
        // They turn too well to sidestep and do not last long: show it our tail and outrun it. Too close for that, and it is hard over and hope.
        const fresh = !P.move || P.move.id !== tp.id, off = angleDiff(tp.heading, s.heading) >= 0 ? 1 : -1, h = norm(tp.heading + off * (td > 45 ? 14 : 88));
        if (fresh) say('bridge', 'dodge', null, 2);
        P.move = { id: tp.id, h, until: state.time + 0.7 };
        steer(h, 1, true);
        return;
      }
      const big = state.fleet && api.fleet.message().big, g = big && big.gun;
      if (g && g.us) {                                                         // we are standing in front of the main gun
        if (!P.gun) P.gun = state.time + rnd(0.5, 1.6) * q;
        if (state.time > P.gun && (!P.move || P.move.id !== 'gun' || state.time > P.move.until)) {
          const side = norm(brg(big.x, big.y, s.x, s.y) - g.aim) < 180 ? 90 : -90;
          say('bridge', 'gun', null, 4);
          P.move = { id: 'gun', h: norm(g.aim + side), until: state.time + 1.2 };
          steer(P.move.h, 1, true);
          return;
        }
      } else P.gun = 0;
    }
    if (P.move) { if (state.time < P.move.until) return; P.move = null; }
    P.t -= dt;
    if (P.t > 0) return;
    P.t = rnd(0.4, 0.85) * q;
    const g = plan();
    if (g) steer(g.h, g.t);
  }

  // ---------------------------------------------------------------- the engineer
  function dropJob() {                    // whoever is there next starts from where the puzzle is now
    let any = false;
    for (const t of state.tasks) if (t.cat) { delete t.cat; any = true; }
    if (E) E.job = null;
    return any;
  }
  function wantPower() {
    const mm = state.mission, st = api.STAGES[mm.stage], c = state.combat, F = state.fleet;
    if (F) return F.me.crippled ? ['crip', { engines: 100, sensors: 30, weapons: 40, shields: 80 }] : F.phase === 'muster' ? ['muster', { engines: 100, sensors: 30, weapons: 60, shields: 60 }] : ['fight', { engines: 85, sensors: 10, weapons: 90, shields: 65 }];
    if (c.active || st.kind === 'combat') return ['fight', { engines: 85, sensors: 10, weapons: 90, shields: 65 }];
    if (st.kind === 'power') return ['lesson', Object.assign({ engines: 50, sensors: 50, weapons: 30, shields: 30 }, { [st.system]: 100 })];
    if (st.kind === 'scan') {
      const p = api.poiById(st.poi), near = p && state.discovered.has(p.id) && far(p) < (st.range || api.SCAN_RANGE) + 60;
      if (near) return ['scan', { engines: 50, sensors: 100, weapons: 45, shields: 55 }];
      if (st.hidden) return ['hunt', { engines: 100, sensors: 90, weapons: 20, shields: 40 }];
    }
    return ['travel', { engines: 100, sensors: 60, weapons: 35, shields: 55 }];
  }
  function sliders(dt) {
    const [mode, want] = wantPower(), pw = state.power;
    if (mode !== E.mode) {
      E.t = Math.max(E.t, rnd(0.6, 2) * quick('engineering')); E.mode = mode;
      E.tell = { scan: 'scan', hunt: 'scan', fight: 'fight', travel: 'travel', crip: 'crip' }[mode];
    }
    if (E.drag) {                         // one paw, one slider, a few points at a time
      const k = E.drag, to = want[k], d = to - pw[k];
      E.acc = (E.acc || 0) + dt * 45;
      if (E.acc < 5) return;
      const n = Math.min(Math.abs(d), Math.floor(E.acc / 5) * 5); E.acc = 0;
      api.setPower(k, pw[k] + Math.sign(d) * n);
      if (Math.abs(want[k] - pw[k]) < 1) { E.drag = null; E.t = rnd(0.25, 0.7); api.paw('engineering', { k: 'power', s: k, end: 1 }); }
      return;
    }
    if (E.t > 0) return;
    // things to turn down first, so turning something up does not rob the wrong system
    const free = SYSTEMS.filter((k) => !(state.touched[k] > state.time - 40)), off = free.map((k) => [k, want[k] - pw[k]]).filter((q) => Math.abs(q[1]) >= 8);
    if (!off.length) { E.t = 1; return; }
    off.sort((a, b) => a[1] - b[1]);
    E.drag = (off[0][1] < 0 ? off[0] : off[off.length - 1])[0]; E.acc = 0;
    api.paw('engineering', { k: 'power', s: E.drag });
    if (E.tell && say('engineering', E.tell, null, 2)) E.tell = '';
  }
  function engineer(dt) {
    E.t -= dt;
    const T = state.tasks;
    for (const t of T) if (E.seen[t.id] === undefined) {                      // the alarm goes. It takes a moment to get out of the chair
      E.seen[t.id] = state.time + rnd(1.6, 4.2) * quick('engineering');
      say('engineering', 'hit', { sys: api.sysLow(t.system) }, 3);
    }
    if (E.job) {
      const t = T.find((q) => q.id === E.job.id);
      if (!t) { E.job = null; return; }
      if (t.status === 'critical' && !E.job.late) { E.job.late = true; say('engineering', 'late', { sys: api.sysLow(t.system) }, 3); }
      if (state.time < E.job.end) return;
      E.job = null; E.t = rnd(0.6, 1.4);
      api.finishTask(t.id);
      say('engineering', 'fixed', { sys: api.sysLow(t.system) }, 3);
      return;
    }
    const next = T.filter((t) => E.seen[t.id] <= state.time).sort((a, b) => a.deadlineAt - b.deadlineAt)[0];
    if (next && !E.drag) {
      const [lo, hi] = WORK[next.type] || [12, 18], len = rnd(lo, hi) * (quick('engineering') * 0.5 + 0.5);
      E.job = { id: next.id, end: state.time + len };
      next.cat = { s: Math.round(state.time * 10) / 10, e: Math.round(E.job.end * 10) / 10 };
      api.sendTasks();
      if (Math.random() < 0.6) E.gag = state.time + 3.4; E.gagKey = next.type; E.gagSys = api.sysLow(next.system);
      return;
    }
    sliders(dt);
  }

  // ---------------------------------------------------------------- the gunner
  const NOBODY = { readyState: 0 };
  const foeName = (e) => (e.name || e.type || '').toLowerCase();
  function gunner(dt, st) {
    const c = state.combat, foes = c.active ? c.enemies.filter((e) => e.hull > 0) : [], q = quick(st), mine = st === 'tactical';
    const kills = state.mission.stats.kills;
    if (kills > G.kills) { if (mine) say(st, 'kill', null, 2); }
    G.kills = kills;
    if (!foes.length) { if (G.had && !c.queue.length && !state.fleet) { G.had = false; if (mine) say(st, 'clear', null, 3); } return; }
    for (const e of foes) if (!G.ids[e.id]) { G.ids[e.id] = 1; if (mine && !state.fleet) say(st, G.had ? 'more' : 'contact', { foe: foeName(e) }, 3); G.had = true; }
    if (c.stock <= 0 && !G.dry) { G.dry = true; if (mine) say(st, 'dry', null, 3); } else if (c.stock > 0) G.dry = false;

    // swat what is coming at us
    if (state.systems.weapons !== 'offline') for (const t of c.torps) {
      if (t.o !== 'e' || far(t) > api.PD_RANGE - 4) continue;
      if (G.seen[t.id] === undefined) G.seen[t.id] = Math.random() < 0.2 ? Infinity : state.time + rnd(0.35, 1.2) * q;
      if (G.seen[t.id] > state.time || c.swipeCd > 0 || c.charge < api.PD_COST) continue;
      G.seen[t.id] = state.time + 0.9;
      const n = state.mission.stats.torpsShot;
      api.fire('defense', NOBODY); api.paw(st, { k: 'fire', w: 'defense' });
      if (mine && state.mission.stats.torpsShot > n && Math.random() < 0.4) say(st, 'swat', null, 2);
      return;
    }
    G.t -= dt;
    if (G.t > 0) return;
    G.t = rnd(0.45, 0.95) * q;

    const o = state.fleet && api.fleet.F.order, can = foes.filter((e) => !api.shotProblem('swipe', e)).sort((a, b) => far(a) - far(b));
    const t = (o && can.find((e) => e.id === o.tgt)) || can.find((e) => e.id === c.targetId) || can[0];
    if (t && c.targetId !== t.id) { api.selectTarget({ id: t.id }); api.paw(st, { k: 'target', id: t.id }); return; }
    if (!t) {                             // nothing in reach: tell whoever is flying
      const e = foes.slice().sort((a, b) => far(a) - far(b))[0], d = far(e), human = state.seats.bridge.hold === 'player';
      if (c.targetId) api.selectTarget({ id: 0 });
      if (d < api.SWIPE_RANGE) { G.blind += G.t; G.far = 0; if (G.blind > 2 && mine && (human || Math.random() < 0.25)) say(st, 'blind', { way: api.relBearing(e) > 0 ? 'right' : 'left' }, human ? 4 : 1); }
      else { G.far += G.t; G.blind = 0; if (G.far > 5 && mine && human && !state.fleet) say(st, 'far', null, 3); }
    } else { G.blind = G.far = 0; }
    if (state.systems.weapons === 'offline') return;
    // a torpedo if the tube is loaded and it has a fair chance of getting there
    const tt = c.stock > 0 && c.tubeCd <= 0 && (t || foes[0]);
    if (tt && !api.shotProblem('torpedo', tt) && far(tt) < (tt.type === 'terrier' ? 170 : 235) && Math.random() < 0.8) {
      const n = c.stock;
      api.fire('torpedo', NOBODY); api.paw(st, { k: 'fire', w: 'torpedo' });
      if (mine && c.stock < n && Math.random() < 0.35) say(st, 'torp', null, 1);
      return;
    }
    // claws. Keep one swipe back while something is on its way in
    const inbound = c.torps.some((x) => x.o === 'e' && far(x) < 260);
    if (t && c.swipeCd <= 0 && c.charge >= api.SWIPE_COST + (inbound ? api.PD_COST : 0) && Math.random() < 0.92) { api.fire('swipe', NOBODY); api.paw(st, { k: 'fire', w: 'swipe' }); }
  }

  function tick(dt) {
    if (!P) reset();
    if (cat('bridge')) pilot(dt);
    if (cat('engineering')) {
      engineer(dt);
      if (E.gag && state.time > E.gag) { E.gag = 0; if (E.job) say('engineering', E.gagKey, { sys: E.gagSys }, 2); }
    }
    // with nobody at tactical, engineering has the claws too, between repairs
    if (cat('tactical')) gunner(dt, 'tactical');
    else if (state.seats.tactical.hold === 'none' && cat('engineering') && !E.job) gunner(dt, 'engineering');
    if (cat('tactical') && state.mission.stage !== undefined && state.combat.active && cat('bridge') && !G.told) { G.told = true; say('bridge', 'fight', null, 2); }
    if (!state.combat.active) G.told = false;
    chatter(dt);
  }

  return { tick, reset, wake, release, say, dropJob };
};
