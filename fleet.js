'use strict';
/*
 * FLEET BATTLES. The crew's ship is one ship in the line, not the hero of it.
 *
 * server.js owns our ship, its weapons and its repairs. This module owns everybody else: the allied fleet, the enemy
 * squadrons, the dreadnought, orders from the flagship, the radio, escape pods, the retreat and the fleet report.
 * Ships, captains and radio lines live in fleet-crew.js.
 *
 * How a battle goes (F.phase):
 *   muster   form up, the captains check in
 *   brawl    waves of hounds, terriers and mastiffs
 *   cerb     the dreadnought arrives: turrets, a main gun and three shield generators, each only reachable from its own side
 *   run      the generators are down, the reactor is exposed, and it is about to do something drastic
 *   won      it breaks up (or it runs for it)
 *   retreat  the line broke: everyone runs for the gate, and pods from every lost ship are still out there
 *
 * Ids: our ship is always 0, allies are 1..n in roster order, enemies and torpedoes count up from 100.
 * Torpedo owners: p ours, e enemy and aimed at us, a allied, x enemy and aimed at somebody else.
 */

const { SHIP: SHIP_NAME } = require('./names');
const { CLASSES, ROSTER, STANDINS, ORDERS } = require('./fleet-crew');

// ---------------------------------------------------------------- the mission
const ANCHOR = { x: 960, y: 1400 };   // middle of the line
const FACING = 40;                    // the way the line faces (degrees)
const GATE = { x: 430, y: 1990 };
const FROM = 330;                     // how far in front of the line enemies jump in

const MISSION = {
  id: 'harrow-gate', flavor: 'fleet', fleet: true, name: 'Battle of Harrow Gate',
  tagline: 'Twelve ships against everything they have', tags: ['Fleet battle', 'Everything'],
  untimed: true, seconds: 0, basePois: false, charted: true, sensorMul: 1.6,
  start: { x: 1138, y: 1487, heading: FACING },
  pois: [
    { id: 'gate', type: 'gate', name: 'Harrow Gate', x: GATE.x, y: GATE.y, r: 46, desc: 'The only jump gate in the sector. The way home.' },
    { id: 'sunpuddle', type: 'planet', name: 'Sunpuddle', x: 1790, y: 400, r: 170, desc: 'A warm gas giant. Very hard to leave.' },
    { id: 'tabby', type: 'nebula', name: 'Tabby Drift', x: 690, y: 1160, r: 200, desc: 'Orange, striped, and hard to see into. Good place to lose a pursuer.' },
    { id: 'litter', type: 'asteroids', name: 'The Litterbox', x: 1350, y: 1700, r: 200, desc: 'A field of rubble. Torpedoes that go in do not come out.' },
  ],
  briefing: 'The gate at Harrow is the only way out of the sector, and forty thousand cats live behind it. The Pack is on its way to take it, all of it at once. Admiral Mew has eleven ships, and today he has you. You are not the flagship and you are not the hero. You are one ship in the line. Fly your station, follow your orders, look after your friends, and hold for as long as you can.',
  outro: {},
  stages: [
    { kind: 'fleet', title: 'Form up with the fleet', where: 'on station', done: '' },
    { kind: 'fleet', title: 'Hold the line', where: 'hostile', done: '' },
    { kind: 'fleet', title: 'Hold against whatever comes next', where: 'unknown', done: '' },
    { kind: 'fleet', title: 'Get home', where: 'Harrow Gate', done: '' },
  ],
};

// ---------------------------------------------------------------- balance
// Set by flying hundreds of battles with nobody on our ship, then with a decent bot crew (see the README).
//   foe     damage enemies do to allied ships         me      damage enemies do to us
//   cap     how many ships may pick on us at once     waves   the first act: [seconds after the first contact, ships]
//   extra   squadrons added to the first act if the fleet is still in good shape
//   esc     ships that arrive with the dreadnought
//   more    while its generators hold, reinforcements keep coming: [seconds between them, a, b]. The enemy tries to keep
//           a + b * (fleet strength - 0.4) ships in play, so a strong fleet meets more of them and a battered one gets room to breathe.
//   big     dreadnought toughness                     gate    seconds the gate holds once the retreat is called
//   breakAt fleet strength (0..1) at which the line breaks
const TUNE = {
  easy: {
    foe: 0.88, me: 0.7, cap: 1, big: 1, gate: 200, breakAt: 0.34,
    waves: [[0, 'hhhhttt'], [65, 'hhtt'], [130, 'hhmtt'], [190, 'hhmt']], extra: 1, esc: 'hhtt', more: [30, 2.2, 10],
  },
  normal: {
    foe: 0.9, me: 0.9, cap: 2, big: 1, gate: 170, breakAt: 0.36,
    waves: [[0, 'hhhhhtttt'], [55, 'hhmmtt'], [112, 'hhhhttt'], [170, 'hhmmtt']], extra: 1, esc: 'hhhtt', more: [26, 3, 12],
  },
  hard: {
    foe: 0.91, me: 1.05, cap: 3, big: 1.02, gate: 150, breakAt: 0.37,
    waves: [[0, 'hhhhhttttt'], [52, 'hhmmttt'], [108, 'hhhhmtt'], [165, 'hhmmttt']], extra: 1, esc: 'hhmtt', more: [26, 3, 12],
  },
};
// How hard everybody but us hits, overall. Lower = longer battles. OURS is the allied fleet, THEIRS is stacked on foe above.
const PACE = { ours: Number(process.env.PACE_OURS) || 0.7, theirs: Number(process.env.PACE_THEIRS) || 0.39 };
// The dreadnought on top of BIG below: how tough its parts are, and how hard the main gun hits.
const DREAD = { tough: Number(process.env.BIGMUL) || 3, gun: Number(process.env.GUNMUL) || 0.75 };
// How much harder a fresh fleet gets hit than a battered one: a + b * strength (see grit() below).
const GRIT = (process.env.GRIT || '0 1.6').split(' ').map(Number);
const LETTER = { h: 'hound', t: 'terrier', m: 'mastiff' };

// What enemy ships do to allied ships (what they do to us is in ENEMY_TYPES in server.js, same as every other mission)
const FOE = {
  hound:      { r: 15, beam: { range: 150, dps: 4.4 }, torp: { every: [13, 18], dmg: 24, salvo: 1, speed: 21 }, pd: 0.12 },
  terrier: { r: 11, beam: { range: 112, dps: 3.5 }, torp: null, pd: 0.1 },
  mastiff:      { r: 20, beam: null, torp: { every: [13, 18], dmg: 25, salvo: 3, speed: 18 }, pd: 0.3 },
};

// The dreadnought. Parts sit at [right, forward] of its middle and can only be hit from the side they face (deg, +-arc).
const BIG = {
  half: 112, radius: 46, speed: 3.4, turn: 4.5,
  parts: [
    { key: 'genp', type: 'gen',    name: 'Port generator',      hull: 190, at: [-34, 6],   face: -90,  arc: 80 },
    { key: 'gens', type: 'gen',    name: 'Starboard generator', hull: 190, at: [34, 6],    face: 90,   arc: 80 },
    { key: 'gena', type: 'gen',    name: 'Aft generator',       hull: 190, at: [0, -96],   face: 180,  arc: 80 },
    { key: 'tfp',  type: 'turret', name: 'Port bow turret',     hull: 105, at: [-26, 62],  face: -50,  arc: 95 },
    { key: 'tfs',  type: 'turret', name: 'Starboard bow turret', hull: 105, at: [26, 62],  face: 50,   arc: 95 },
    { key: 'tap',  type: 'turret', name: 'Port aft turret',     hull: 105, at: [-26, -58], face: -130, arc: 95 },
    { key: 'tas',  type: 'turret', name: 'Starboard aft turret', hull: 105, at: [26, -58], face: 130,  arc: 95 },
    { key: 'gun',  type: 'gun',    name: 'Main gun',            hull: 240, at: [0, 116],   face: 0,    arc: 65 },
  ],
  core: { key: 'core', type: 'core', name: 'Exposed reactor', hull: 500, at: [0, -30], face: 180, arc: 125 },
  turret: { range: 240, dps: 6.2, cone: 72, meDps: 3.4 },
  gun: { every: 15, first: 24, charge: 9, lock: 2.6, range: 680, half: 24, dmg: 165, meDmg: 78 },
  overload: { secs: 85, half: 46, dmg: 620, meDmg: 190 },
  flee: 95,
};

const POD_SHIPS = { battleship: 3, cruiser: 3, destroyer: 2, corvette: 1, tender: 2, hospital: 3 };
const POD_RANGE = 60, POD_SPEED = 4.5, POD_SECS = 2.5;
const JUMP_RANGE = 62, JUMP_SPEED = 2.6, JUMP_SECS = 2.5;
const FEED_RANGE = 115, FEED_SPEED = 5;
const OUR_CREW = 42;
const KIDS = ['koloth', 'jude', 'lulu'];
const COMMAND = ['mew', 'zoey', 'koloth', 'pippin', 'moonpie', 'jade', 'olof', 'lulu', 'z', 'jude', 'toast'];
const HEAVY = ['battleship', 'cruiser'];

module.exports = function createFleet(api) {
  const { state, WORLD, clamp, norm, angleDiff, r1, pick, addLog, bearingTo, DIFFS, SYSTEMS, POIS } = api;
  let F = null, quiet = false;                 // quiet: fast-forwarding, nobody hears about it
  const cast = (o) => { if (!quiet) api.broadcast(o); };
  const log = (msg, level) => { if (!quiet) addLog(msg, level); };
  const rnd = (lo, hi) => lo + Math.random() * (hi - lo);
  const tune = () => TUNE[state.difficulty] || TUNE.normal;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const hp = (o) => (o.hull + o.shield) / (o.hullMax + o.shieldMax);
  const enemies = () => state.combat.enemies;
  const inPoi = (type, x, y) => POIS.some((p) => p.type === type && Math.hypot(p.x - x, p.y - y) < p.r);

  // Our ship, dressed up so the rest of this file can treat it like any other.
  const ME = {
    id: 0, me: true, side: 'a', key: 'me', name: SHIP_NAME, r: 13, role: 'me',
    get x() { return state.ship.x; }, get y() { return state.ship.y; }, get heading() { return state.ship.heading; },
    get hull() { return state.hull; }, hullMax: 100, get shield() { return state.shield; }, get shieldMax() { return api.SHIELD_MAX; },
    get spd() { return state.ship.speed; },
  };

  const slotPos = (slot) => {
    const h = FACING * Math.PI / 180, rx = Math.cos(h), ry = Math.sin(h), fx = Math.sin(h), fy = -Math.cos(h);
    return { x: ANCHOR.x + rx * slot[0] + fx * slot[1], y: ANCHOR.y + ry * slot[0] + fy * slot[1] };
  };
  const place = (o, right, fwd) => {   // a point relative to a ship's own heading
    const h = o.heading * Math.PI / 180;
    return { x: o.x + Math.cos(h) * right + Math.sin(h) * fwd, y: o.y + Math.sin(h) * right - Math.cos(h) * fwd };
  };
  const byId = (id) => (id === 0 ? ME : id < 100 ? F.allies[id - 1] : enemies().find((e) => e.id === id)) || null;
  const byKey = (key) => F.allies.find((a) => a.key === key);
  const here = (a) => a && a.alive && !a.home;         // still on the field
  const field = () => F.allies.filter(here);
  const parts = () => enemies().filter((e) => e.part);
  const hunters = () => enemies().filter((e) => !e.part);

  // ---------------------------------------------------------------- set up
  // The captains, except that one of our lieutenants minds the ship of any cat who is flying with us today (state.aboard).
  function lineup() {
    const aboard = state.aboard || [], spare = STANDINS.filter((l) => !aboard.includes(l.key));
    return ROSTER.map((s) => {
      if (!aboard.includes(s.key) || !spare.length) return s;
      const L = spare.shift(), swap = (t) => t.replace(/\{boss\}/g, s.cap).replace(/\{own\}/g, s.ship);
      return Object.assign({}, s, { cap: L.cap, rank: L.rank, coat: L.coat, away: s.cap, say: Object.fromEntries(Object.entries(L.say).map(([k, v]) => [k, v.map(swap)])) });
    });
  }
  function briefing() {
    const away = lineup().filter((s) => s.away), and = (l) => (l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0]);
    return MISSION.briefing + (away.length ? ` ${and(away.map((s) => s.away))} ${away.length > 1 ? 'are' : 'is'} flying with you today, so ${and(away.map((s) => s.cap))} ${away.length > 1 ? 'are minding their ships' : 'is minding ' + away[0].ship}.` : '');
  }
  function reset() {
    F = {
      phase: 'muster', t: 0, pt: 0, big: null, pods: [], beams: [], order: null, orderNo: 0, nextOrder: 5, queue: [], used: {}, lastSay: -9, nextBanter: 40,
      waveNo: 0, extra: tune().extra, moreAt: 0, fuse: null, fuseKind: '', gateFell: false, cmd: 'mew', broke: 0, ended: false, spotted: false, nextPod: 0,
      onMe: 0, given: 0, done: 0, intro: 0,
      me: { crippled: false, knocks: 0, hurt: 0, podT: 0, pod: 0, pods: 0, crew: 0, jumpT: 0, home: false, feedT: 0, fed: false, tow: false, dmg: 0, warnGun: -99 },
      allies: lineup().map((s, i) => {
        const T = CLASSES[s.cls], p = slotPos(s.slot);
        return {
          id: i + 1, side: 'a', key: s.key, name: s.ship, cap: s.cap, rank: s.rank, cls: s.cls, role: s.role, T, say: s.say, slot: s.slot,
          x: p.x, y: p.y, heading: FACING, spd: 0, hull: T.hull, hullMax: T.hull, shield: T.shield, shieldMax: T.shield, r: T.r,
          target: -1, think: Math.random() * 2, orbit: Math.random() < 0.5 ? 1 : -1, flip: rnd(8, 16), bcd: rnd(0, 1), tcd: rnd(4, 9), pend: 0, pcd: 0,
          kills: 0, alive: true, home: false, back: false, job: 0, lastHit: -99, crew: T.crew, aboard: 0, marks: {}, onIt: 0, podT: 0,
        };
      }),
    };
    F.full = strengthPoints();
    state.fleet = F;
    state.combat.nextId = 100;
    return F;
  }
  const strengthPoints = () => F.allies.filter((a) => a.T.beam).reduce((n, a) => n + (here(a) ? a.hull + a.shield * 0.6 : 0), 0);
  const strength = () => strengthPoints() / F.full;
  // A stalemate cannot last for ever: after six minutes of the dreadnought everyone gets reckless and hits harder.
  const haste = () => (F.phase === 'cerb' ? 1 + Math.max(0, F.pt - 360) / 90 : 1);
  // Keeps battles close in both directions: a fresh fleet gets hit harder than a battered one that has dug in.
  const grit = () => clamp(GRIT[0] + GRIT[1] * strength(), 0.55, 1.6);

  // ---------------------------------------------------------------- radio
  // Lines queue up and come out one at a time, most important first, so ten captains never talk over each other.
  function line(list, key) {
    if (!list || !list.length) return '';
    const used = F.used[key] || (F.used[key] = []);
    let left = list.filter((l) => !used.includes(l));
    if (!left.length) { used.length = 0; left = list; }
    const l = pick(left);
    used.push(l);
    return l;
  }
  function say(who, ev, vars, pri, ttl) {
    if (quiet) return;
    const a = typeof who === 'string' ? byKey(who) : who;
    if (!a || !a.say[ev]) return;
    if (!a.alive && !['down', 'safe', 'won'].includes(ev)) return;
    if (a.home && !['home', 'won'].includes(ev)) return;
    F.queue.push({ a, text: fill(line(a.say[ev], a.key + ev), vars), pri: pri || 1, until: F.t + (ttl || 9), last: !a.alive });
  }
  function command(ev, vars, pri, ttl) {
    if (quiet) return;
    const a = byKey(F.cmd);
    if (a) F.queue.push({ a, text: fill(line(ORDERS[ev], 'cmd' + ev), Object.assign({ who: a.cap }, vars)), pri: pri || 3, until: F.t + (ttl || 12) });
  }
  const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (k === 'me' ? SHIP_NAME : v && v[k] !== undefined ? v[k] : m));
  function stepRadio() {
    for (const a of F.allies) if (a.safeAt && F.t > a.safeAt) { a.safeAt = 0; say(a, 'safe', null, 4, 22); }
    F.queue = F.queue.filter((q) => q.until > F.t && (q.a.alive || q.last || q.pri >= 9));
    if (!F.queue.length) {
      if (F.t > F.nextBanter && F.t - F.lastSay > 9 && F.phase !== 'won') {
        F.nextBanter = F.t + rnd(24, 42);
        const a = pick(field());
        if (a) say(a, 'banter');
      }
      return;
    }
    F.queue.sort((a, b) => b.pri - a.pri || a.until - b.until);
    const q = F.queue[0], wait = q.pri >= 5 ? 1.6 : q.pri >= 3 ? 2.8 : 4.6;
    if (F.t - F.lastSay < Math.max(wait, F.lastLen || 0)) return;
    F.queue.shift();
    F.lastSay = F.t;
    F.lastLen = q.pri >= 5 ? 1.6 : clamp(q.text.length / 24, 2, 4.2);      // give a long line time to be read
    log(`${q.a.cap}, ${q.a.name}: ${q.text}`, 'radio');
    cast({ t: 'radio', id: q.a.id, text: q.text, pri: q.pri });
  }

  // ---------------------------------------------------------------- damage
  function hurt(t, dmg, src, kind) {
    if (!t) return;
    if (t.me) return hurtMe(dmg, src);
    if (kind === 'beam' && t.T && t.T.evade && Math.random() < t.T.evade) return;       // small and quick: that one went wide
    if (t.side === 'e') return hurtEnemy(t, dmg, src);
    if (!here(t)) return;
    t.lastHit = F.t;
    const a = Math.min(t.shield, dmg);
    t.shield -= a;
    t.hull -= dmg - a;
    const f = t.hull / t.hullMax;
    if (t.hull <= 0) return loseAlly(t);
    if (f < 0.3 && !t.marks.crit) { t.marks.crit = true; say(t, 'crit', null, 3); log(`${t.name} is badly damaged.`, 'warn'); }
    else if (f < 0.72 && !t.marks.hurt) { t.marks.hurt = true; say(t, 'hurt', null, 2); }
  }

  function loseAlly(a) {
    a.hull = 0; a.alive = false;
    cast({ t: 'fx', k: 'lost', id: a.id, x: r1(a.x), y: r1(a.y), r: a.r });
    F.queue = F.queue.filter((q) => q.a !== a);
    if (!quiet) F.queue.push({ a, text: fill(line(a.say.down, a.key + 'down')), pri: 9, until: F.t + 10, last: true });
    log(`${a.name} is lost.`, 'warn');
    a.safeAt = F.t + rnd(9, 15);                        // and a little later we hear from the pod
    // whoever got to the pods is still out there
    const n = POD_SHIPS[a.cls] || 1, out = Math.round((a.crew + a.aboard) * rnd(0.72, 0.9));
    a.out = out;
    for (let i = 0; i < n; i++) {
      const an = Math.random() * 6.28, d = rnd(14, 46);
      const crew = Math.floor(out / n) + (i < out % n ? 1 : 0);
      F.pods.push({ id: ++F.nextPod, from: a.key, crew, x: clamp(a.x + Math.cos(an) * d, 30, WORLD - 30), y: clamp(a.y + Math.sin(an) * d, 30, WORLD - 30), vx: Math.cos(an) * 1.1, vy: Math.sin(an) * 1.1, life: 12 });
    }
    if (F.order && F.order.tgt === a.id) endOrder('failed');
    if (a.key === F.cmd) {
      const next = COMMAND.map(byKey).find(here);
      if (next) { F.cmd = next.key; command('takeover', { who: next.cap }, 6, 16); }
    } else if (F.phase !== 'retreat') command('lost', { ship: a.name }, 4);
  }

  function hurtMe(dmg, src) {
    const m = F.me;
    if (m.crippled || m.home || state.mission.status !== 'active') return;
    state.lastShieldHit = state.time;
    const a = Math.min(state.shield, dmg), leak = dmg - a;
    state.shield -= a;
    if (leak <= 0) return;
    state.hull = Math.max(0, state.hull - leak * 0.32);
    m.hurt += leak * 0.32;
    if (m.hurt > 8) {                                     // enough beam fire through the hull breaks something
      m.hurt = 0;
      const ok = SYSTEMS.filter((s) => state.systems[s] === 'ok');
      if (ok.length && state.tasks.length < 2) api.triggerDamage(pick(ok), undefined, ['Beam fire cuts into the {sys} bay!', 'Hull breach right next to the {sys}!', 'The {sys} take a direct hit!']);
    }
  }

  // src is a ship, ME, or null
  function hurtEnemy(e, dmg, src) {
    if (e.hull <= 0) return;
    e.lastHit = F.t;
    if (src && src.me) { e.byMe = F.t; F.me.dmg += dmg; }
    const a = Math.min(e.shield, dmg);
    e.shield -= a;
    e.hull -= dmg - a;
    if (e.hull > 0) return;
    e.hull = 0;
    const mine = !!(src && src.me);
    if (mine) state.mission.stats.kills++; else if (src) src.kills++;
    if (e.part) return losePart(e, src);
    if (mine) { cast({ t: 'cev', ev: 'kill', x: r1(e.x), y: r1(e.y) }); log(`${e.name} destroyed. That one was ours.`, 'discovery'); }
    else {
      cast({ t: 'fx', k: 'kill', x: r1(e.x), y: r1(e.y), r: e.r });
      log(`${e.name} destroyed${src ? ' by ' + src.name : ''}.`, 'info');
      if (src && Math.random() < 0.6) say(src, 'kill');
    }
    if (F.order && F.order.tgt === e.id) endOrder(mine ? 'good' : 'other', src);
  }

  function losePart(e, src) {
    const mine = !!(src && src.me);
    if (e.type === 'core') { win('destroyed', src); return; }
    cast({ t: 'fx', k: 'part', x: r1(e.x), y: r1(e.y), id: e.id, key: e.key });
    log(`Cerberus: ${e.name.toLowerCase()} knocked out${mine ? ' by us!' : src ? ' by ' + src.name + '.' : '.'}`, 'discovery');
    F.big.lost.push(e.key);
    if (e.type === 'gun') { F.big.gun.state = 'dead'; log('Its main gun is finished.', 'discovery'); }
    if (F.order && F.order.tgt === e.id) endOrder(mine ? 'good' : 'other', src, e.name.toLowerCase());
    if (e.type === 'gen' && !parts().some((p) => p.type === 'gen' && p.hull > 0) && F.phase !== 'run') expose();
    assignJobs();
  }

  // ---------------------------------------------------------------- moving
  function drive(o, want, spd, dt) {
    const T = o.T, maxT = T.turn * dt;
    o.heading = norm(o.heading + clamp(angleDiff(o.heading, want), -maxT, maxT));
    o.spd += clamp(spd - o.spd, -5 * dt, 4 * dt);
    const h = o.heading * Math.PI / 180;
    o.x = clamp(o.x + Math.sin(h) * o.spd * dt, 25, WORLD - 25);
    o.y = clamp(o.y - Math.cos(h) * o.spd * dt, 25, WORLD - 25);
  }
  function goTo(o, x, y, spd, dt, near) {
    const d = Math.hypot(x - o.x, y - o.y);
    if (d < (near || 14)) { drive(o, o.hold === undefined ? o.heading : o.hold, 0, dt); return true; }
    drive(o, bearingTo(o.x, o.y, x, y), Math.min(spd, Math.max(1.5, d / 5)), dt);
    return false;
  }
  // keep a fighting distance: close in, back off, or circle
  function dance(o, t, band, spd, dt) {
    const d = dist(o, t), brg = bearingTo(o.x, o.y, t.x, t.y);
    o.flip -= dt;
    if (o.flip <= 0) { o.orbit *= -1; o.flip = rnd(9, 20); }
    if (d > band[1]) drive(o, norm(brg + 12 * o.orbit), spd, dt);
    else if (d < band[0]) drive(o, norm(brg + 150 * o.orbit), spd * 0.9, dt);
    else drive(o, norm(brg + 88 * o.orbit), spd * 0.72, dt);
  }
  // nobody flies through anybody. The dreadnought pushes hardest.
  function spread(list, dt) {
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j], min = a.r + b.r + 8, dx = a.x - b.x, dy = a.y - b.y;
        if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
        const d = Math.hypot(dx, dy) || 0.1;
        if (d >= min) continue;
        const k = Math.min(9, (min - d) * 0.6) * dt / d, wa = a.me ? 0 : b.me ? 1 : b.r / (a.r + b.r), wb = b.me ? 0 : a.me ? 1 : a.r / (a.r + b.r);
        if (!a.me) { a.x += dx * k * 2 * wa; a.y += dy * k * 2 * wa; }
        if (!b.me) { b.x -= dx * k * 2 * wb; b.y -= dy * k * 2 * wb; }
      }
      if (F.big && !F.big.dead) shove(a, dt);
    }
  }
  function shove(o, dt) {
    const b = F.big, h = b.heading * Math.PI / 180, fx = Math.sin(h), fy = -Math.cos(h);
    const s = clamp((o.x - b.x) * fx + (o.y - b.y) * fy, -BIG.half, BIG.half), cx = b.x + fx * s, cy = b.y + fy * s;
    const dx = o.x - cx, dy = o.y - cy, d = Math.hypot(dx, dy) || 0.1, min = BIG.radius + o.r;
    if (d >= min) return;
    const k = Math.min(26, 8 + (min - d) * 1.4) * dt / d;
    if (o.me) {
      state.ship.x = clamp(o.x + dx * k, 0, WORLD); state.ship.y = clamp(o.y + dy * k, 0, WORLD);
      if (F.t - (F.me.bump || -99) > 12) { F.me.bump = F.t; log('Too close! Sliding clear of its hull.', 'warn'); }
    } else { o.x += dx * k; o.y += dy * k; }
  }

  // ---------------------------------------------------------------- who shoots whom
  const masked = (e, x, y) => !!e.part && Math.abs(angleDiff(norm(F.big.heading + e.face), bearingTo(e.x, e.y, x, y))) > e.arc;
  function headcount() {
    for (const a of F.allies) a.onIt = 0;
    F.onMe = 0;
    for (const e of enemies()) {
      e.onIt = 0;
      if (e.part && e.type !== 'turret') continue;
      if (e.target === 0) F.onMe++;
      else if (e.target > 0) { const a = byId(e.target); if (a) a.onIt++; }
    }
    for (const a of F.allies) if (here(a) && a.target >= 100) { const e = byId(a.target); if (e) e.onIt++; }
  }

  function allyTarget(o) {
    let best = null, bs = Infinity;
    const free = F.phase === 'cerb' || F.phase === 'run';
    for (const e of enemies()) {
      if (e.hull <= 0) continue;
      let s = dist(o, e) * 0.8 + e.onIt * 26 - (1 - hp(e)) * 55;
      if (e.part) {
        s += e.id === o.job ? -420 : e.type === 'core' ? -130 : 190;
        if (e.id !== o.job && masked(e, o.x, o.y)) continue;
      } else if (free && HEAVY.includes(o.cls)) s += 70;                        // the big ships work on the big ship
      const victim = e.target > 0 ? byId(e.target) : null;
      switch (o.role) {
        case 'wingman': s += dist(ME, e) * 0.7 - (e.target === 0 ? 420 : 0); break;
        case 'guardian': if (victim && victim.side === 'a' && hp(victim) < 0.55) s -= 130; break;
        case 'mother': if (victim && KIDS.includes(victim.key)) s -= 170; break;
        case 'brawler': s -= e.hullMax * 0.12; break;
        case 'goof': s += Math.random() * 260; break;
        case 'aloof': s += e.onIt * 45; break;
        case 'skittish': s += e.target === o.id ? 120 : 0; break;
      }
      if (s < bs) { bs = s; best = e; }
    }
    const was = o.target;
    o.target = best ? best.id : -1;
    if (o.role === 'wingman' && best && best.target === 0 && was !== best.id && F.t > (o.peelAt || 0)) { o.peelAt = F.t + 26; say(o, 'peel', null, 2, 5); }
  }

  function foeTarget(e) {
    let best = null, bs = Infinity;
    const T = tune(), fog = (t) => dist(e, t) > 130 && inPoi('nebula', t.x, t.y);
    for (const a of field()) {
      let s = dist(e, a) + a.onIt * 30 - (1 - hp(a)) * 45;
      if (a.role === 'skittish') s += 170;
      if (a.cls === 'hospital') s += 70;
      if (e.type === 'terrier') s += a.cls === 'corvette' ? -20 : a.cls === 'tender' ? -20 : 0;
      if (e.type === 'mastiff') s += a.cls === 'battleship' ? -90 : a.cls === 'cruiser' ? -60 : 0;
      if (fog(a)) s += 220;
      if (s < bs) { bs = s; best = a; }
    }
    if (!F.me.crippled && !F.me.home && (F.onMe < T.cap || e.target === 0)) {
      let s = dist(e, ME) + F.onMe * 34 + 14 - (F.t - (e.byMe || -99) < 12 ? 130 : 0) - (1 - state.hull / 100) * 25;
      if (fog(ME)) s += 260;
      if (s < bs) { bs = s; best = ME; }
    }
    if (e.target === 0 && (!best || !best.me)) F.onMe = Math.max(0, F.onMe - 1);
    else if (best && best.me && e.target !== 0) F.onMe++;
    e.target = best ? best.id : -1;
  }

  // Beam weapons fire in pulses. If the chosen target cannot be hit right now, take a shot at whoever can.
  function zap(o, beam, dt, mul) {
    if (!beam) return;
    o.bcd -= dt;
    if (o.bcd > 0) return;
    const can = (t) => t && t.hull > 0 && dist(o, t) < beam.range && !(t.part && masked(t, o.x, o.y));
    let t = o.target >= 0 ? byId(o.target) : null;
    if (t && t.side === 'a' && !t.me && !here(t)) t = null;
    if (!can(t)) {
      t = null;
      let bd = Infinity;
      const pool = o.side === 'a' ? enemies() : field();
      for (const p of pool) { const d = dist(o, p); if (d < bd && can(p)) { bd = d; t = p; } }
    }
    const gap = rnd(0.8, 1.4);
    o.bcd = t ? gap : 0.3;
    if (!t) return;
    let dmg = beam.dps * gap * (1 - 0.35 * dist(o, t) / beam.range) * rnd(0.75, 1.25) * (mul || 1);
    if (t.me) {
      const d = api.ENEMY_TYPES[o.type] && api.ENEMY_TYPES[o.type].beam ? api.ENEMY_TYPES[o.type].beam.dps : beam.meDps || 3;
      dmg = d * gap * 1.15 * (DIFFS[state.difficulty].torpDmg / 30) * tune().me;
      cast({ t: 'beam', from: 'e', x1: r1(o.x), y1: r1(o.y), x2: r1(ME.x), y2: r1(ME.y), id: o.id });
    } else F.beams.push(o.id, t.id);
    hurt(t, dmg, o, 'beam');
  }

  function shootTorps(o, spec, dt) {
    if (!spec) return;
    o.tcd -= dt;
    const t = o.target >= 0 ? byId(o.target) : null;
    const ready = t && t.hull > 0 && dist(o, t) < 330 && !(t.part && masked(t, o.x, o.y)) && (t.me || t.side === 'e' || here(t));
    if (o.pend > 0 && ready) { o.pcd -= dt; if (o.pcd <= 0) { o.pend--; o.pcd = 0.9; launch(o, t, spec); } }
    if (o.tcd <= 0 && ready) {
      // aimed at us it follows the ordinary combat rules, so a dodge that works in the other missions works here
      const mine = t.me && api.ENEMY_TYPES[o.type] && api.ENEMY_TYPES[o.type].torp;
      const every = mine ? mine.every.map((v) => v * DIFFS[state.difficulty].fire * 1.25) : spec.every;
      o.tcd = rnd(every[0], every[1]);
      o.pend = (mine ? (mine.salvo === 'diff' ? DIFFS[state.difficulty].salvo : mine.salvo) : spec.salvo) - 1;
      o.pcd = 0.9;
      launch(o, t, spec);
    }
  }
  function launch(o, t, spec) {
    const c = state.combat;
    if (t.me) {
      const T = api.ENEMY_TYPES[o.type].torp;
      c.torps.push({ id: ++c.nextId, o: 'e', x: o.x, y: o.y, heading: bearingTo(o.x, o.y, t.x, t.y), speed: T.speed, turn: T.turn, life: T.life, dmg: DIFFS[state.difficulty].torpDmg * T.dmgMul * tune().me, target: 0 });
      state.mission.stats.torpsFired++;
      cast({ t: 'cev', ev: 'enemyLaunch' });
    } else {
      c.torps.push({ id: ++c.nextId, o: o.side === 'a' ? 'a' : 'x', x: o.x, y: o.y, heading: norm(bearingTo(o.x, o.y, t.x, t.y) + rnd(-35, 35)), speed: spec.speed, turn: 34, life: 20, dmg: spec.dmg * (o.side === 'e' ? tune().foe * PACE.theirs * grit() * haste() : PACE.ours), target: t.id, src: o.id, rolled: false });
    }
  }

  function stepTorps(dt) {
    const c = state.combat, st = state.mission.stats, s = state.ship;
    for (const t of c.torps) {
      let tgt = null;
      if (t.o === 'e') tgt = F.me.crippled || F.me.home ? null : ME;
      else if (t.o === 'x') { tgt = byId(t.target); if (!here(tgt)) tgt = null; }
      else {
        tgt = byId(t.target);
        if (!tgt || tgt.hull <= 0) {                                      // its target is gone: look for another one close by
          tgt = null;
          let bd = 190;
          for (const e of enemies()) { const d = Math.hypot(e.x - t.x, e.y - t.y); if (e.hull > 0 && d < bd && !masked(e, t.x, t.y)) { bd = d; tgt = e; } }
          if (tgt) t.target = tgt.id;
        }
      }
      if (!tgt) { t.life = 0; t.dud = true; continue; }
      const maxT = t.turn * dt;
      t.heading = norm(t.heading + clamp(angleDiff(t.heading, bearingTo(t.x, t.y, tgt.x, tgt.y)), -maxT, maxT));
      const h = t.heading * Math.PI / 180;
      t.x += Math.sin(h) * t.speed * dt; t.y -= Math.cos(h) * t.speed * dt;
      t.life -= dt;
      if (Math.random() < 0.3 * dt && inPoi('asteroids', t.x, t.y)) { t.life = 0; t.rock = true; cast({ t: 'fx', k: 'pop', x: r1(t.x), y: r1(t.y) }); continue; }
      const d = Math.hypot(tgt.x - t.x, tgt.y - t.y);
      if (!tgt.me && t.o !== 'p' && !t.rolled && d < 62) {                 // one chance for its target to shoot it down
        t.rolled = true;
        const pd = tgt.side === 'a' ? tgt.T.pd : tgt.part ? 0.22 : FOE[tgt.type].pd;
        if (Math.random() < pd) { t.life = 0; t.shot = true; F.beams.push(tgt.id, -1, r1(t.x), r1(t.y)); cast({ t: 'fx', k: 'pop', x: r1(t.x), y: r1(t.y) }); continue; }
      }
      if (d <= (tgt.me ? 11 : 9 + (tgt.r || 10) * 0.35)) {
        t.life = -1; t.hit = true;
        if (t.o === 'e') api.hitPlayer(t.dmg);
        else if (t.o === 'p') { hurtEnemy(tgt, t.dmg * (tgt.type === 'core' ? 1.8 : 1), ME); cast({ t: 'cev', ev: 'enemyHit' }); }
        else { hurt(tgt, t.dmg, byId(t.src), 'torp'); cast({ t: 'fx', k: 'hit', x: r1(t.x), y: r1(t.y), id: tgt.id }); }
      }
    }
    c.torps = c.torps.filter((t) => {
      if (t.life > 0) return true;
      if (t.o === 'e' && !t.hit && !t.shot && !t.dud) { st.torpsDodged++; cast({ t: 'cev', ev: 'dodged' }); }
      return false;
    });
  }

  // ---------------------------------------------------------------- allied ships
  function stepAlly(o, dt) {
    const T = o.T;
    o.think -= dt;
    if (o.think <= 0) { o.think = rnd(1.4, 2.8); if (T.beam) allyTarget(o); }
    if (F.t - o.lastHit > 5) o.shield = Math.min(o.shieldMax, o.shield + (o.cls === 'battleship' ? 2.2 : 1.5) * dt);

    const t = o.target >= 100 ? byId(o.target) : null, home = slotPos(o.slot), tender = byKey('lulu');
    const limp = 0.6 + 0.4 * clamp(o.hull / o.hullMax * 1.4, 0, 1), spd = T.speed * limp;
    o.hold = undefined;

    if (F.phase === 'retreat') return retreatAlly(o, t, spd, dt);
    if (F.phase === 'muster') { o.hold = FACING; goTo(o, home.x, home.y, spd, dt); return; }

    if (o.role === 'hospital') return stepOlof(o, home, spd, dt);
    if (o.role === 'tender') {
      // trails the middle of the fleet, well behind it
      const f = field().filter((a) => HEAVY.includes(a.cls));
      const cx = f.length ? f.reduce((n, a) => n + a.x, 0) / f.length : ANCHOR.x, cy = f.length ? f.reduce((n, a) => n + a.y, 0) / f.length : ANCHOR.y;
      const g = bearingTo(cx, cy, GATE.x, GATE.y) * Math.PI / 180;
      o.hold = FACING;
      if (dist(o, ME) < FEED_RANGE + 30 && F.me.feeding) drive(o, o.heading, 0, dt);         // hold still while we are alongside
      else goTo(o, cx + Math.sin(g) * 215, cy - Math.cos(g) * 215, spd, dt, 40);
      return;
    }

    // badly hurt ships fall back to the tender, and come back when they are patched up
    if (!o.back && here(tender) && o.hull / o.hullMax < (o.cls === 'corvette' ? 0.55 : 0.36) && o.key !== 'mew' && F.phase !== 'run') o.back = true;
    if (o.back && (!here(tender) || o.hull / o.hullMax > 0.72)) o.back = false;
    if (o.back) { goTo(o, tender.x, tender.y, spd, dt, 85); fight(o, dt); return; }

    if (!t) { o.hold = FACING; goTo(o, home.x, home.y, spd, dt); fight(o, dt); return; }

    if (o.role === 'wingman' && !F.me.crippled) {
      if (dist(o, ME) > 250) goTo(o, ME.x, ME.y, spd, dt, 90); else dance(o, t, T.band, spd, dt);
    } else if (o.role === 'wingman') {
      goTo(o, ME.x + 40, ME.y + 30, spd, dt, 45);                                             // walk them in
    } else if (t.part) {
      const h = norm(F.big.heading + t.face) * Math.PI / 180, d = (T.band[0] + T.band[1]) / 2;
      const gx = t.x + Math.sin(h) * d, gy = t.y - Math.cos(h) * d;
      if (Math.hypot(gx - o.x, gy - o.y) < 55 && !masked(t, o.x, o.y)) dance(o, t, T.band, spd * 0.6, dt); else goTo(o, gx, gy, spd, dt, 20);
    } else {
      const leash = o.role === 'flag' ? 190 : HEAVY.includes(o.cls) ? 300 : 520;
      if (Math.hypot(o.x - home.x, o.y - home.y) > leash && F.phase === 'brawl') goTo(o, home.x, home.y, spd, dt);
      else dance(o, t, o.role === 'brawler' ? [55, 110] : T.band, spd, dt);
    }
    dodgeGun(o, dt);
    fight(o, dt);
  }
  function fight(o, dt) { zap(o, o.T.beam, dt, PACE.ours * haste() * (o.rally > F.t ? 1.3 : 1)); shootTorps(o, o.T.torp, dt); }

  // small ships see the main gun coming and get out of the way
  function dodgeGun(o, dt) {
    const g = F.big && F.big.gun;
    if (!g || g.state !== 'charge' || HEAVY.includes(o.cls)) return;
    const off = beamOffset(o.x, o.y);
    if (off && Math.abs(off.side) < g.half + 26) { const k = (off.side >= 0 ? 1 : -1) * o.T.speed * 0.7 * dt, h = g.aim * Math.PI / 180; o.x += Math.cos(h) * k; o.y += Math.sin(h) * k; }
  }

  function stepOlof(o, home, spd, dt) {
    const danger = (p) => hunters().filter((e) => dist(e, p) < 190).length + (F.big && dist(F.big, p) < 330 ? 3 : 0);
    let pod = null, bs = Infinity;
    for (const p of F.pods) { const s = dist(o, p) + danger(p) * (F.phase === 'retreat' ? 45 : 170); if (s < bs && (F.phase === 'retreat' || s < 640)) { bs = s; pod = p; } }
    if (pod) { if (goTo(o, pod.x, pod.y, spd, dt, 34) || dist(o, pod) < 40) takePod(o, pod, dt); }
    else { o.hold = FACING; goTo(o, home.x, home.y, spd, dt, 30); }
  }
  function takePod(o, pod, dt) {
    if (o.podId !== pod.id) { o.podId = pod.id; o.podT = 0; }
    o.podT += dt;
    if (o.podT < 2.2) return;
    F.pods = F.pods.filter((p) => p !== pod);
    o.aboard += pod.crew; o.pods = (o.pods || 0) + 1;
    cast({ t: 'fx', k: 'pod', x: r1(pod.x), y: r1(pod.y), by: o.id });
    log(`${o.name} takes a pod aboard: ${pod.crew} from ${byKey(pod.from).name}.`, 'discovery');
    say(o, 'pod', { n: pod.crew }, 2);
  }

  function retreatAlly(o, t, spd, dt) {
    spd *= 1.4;                                                // everything into the engines
    const left = F.fuse === null ? 99 : F.fuse, total = tune().gate, toGate = dist(o, GATE), eta = toGate / Math.max(3, spd);
    let go = true;
    if (o.role === 'hospital') {
      const pods = F.pods.length > 0 && left > eta + 26;
      go = !pods;
      if (pods) return stepOlof(o, GATE, spd * 1.05, dt);
    } else if (o.role === 'wingman') go = F.me.home || left < 14;
    else if (o.role === 'flag') go = left < Math.max(26, eta + 8) || field().length <= 1;
    else if (o.role === 'guardian') go = left < eta + 34;
    else if (o.role === 'brawler') go = left < eta + 48 || left < total * 0.45;
    if (!go && o.role === 'flag') {                                                           // the king holds the door
      const b = bearingTo(GATE.x, GATE.y, ANCHOR.x, ANCHOR.y) * Math.PI / 180;
      o.hold = norm(bearingTo(GATE.x, GATE.y, ANCHOR.x, ANCHOR.y));
      goTo(o, GATE.x + Math.sin(b) * 130, GATE.y - Math.cos(b) * 130, spd * 1.1, dt, 24);
    } else if (!go && o.role === 'wingman') {
      if (F.me.crippled || dist(o, ME) > 170 || !t) goTo(o, ME.x + 34, ME.y + 26, spd * 1.1, dt, F.me.crippled ? 34 : 70); else dance(o, t, o.T.band, spd, dt);
    } else if (!go && t) {                                                                    // rearguard: fight, but keep giving ground
      if (toGate > (left - 20) * spd * 0.8) goTo(o, GATE.x, GATE.y, spd, dt, 20); else dance(o, t, o.T.band, spd, dt);
    } else {
      drive(o, bearingTo(o.x, o.y, GATE.x, GATE.y), spd * 1.1, dt);
      if (toGate < 50) return goHome(o);
    }
    dodgeGun(o, dt);
    if (o.T.beam) fight(o, dt);
  }
  function goHome(o) {
    o.home = true;
    cast({ t: 'fx', k: 'jump', id: o.id, x: r1(o.x), y: r1(o.y), r: o.r });
    log(`${o.name} is through the gate${o.aboard ? ' with ' + o.aboard + ' survivors aboard' : ''}.`, 'discovery');
    say(o, 'home', { n: o.crew + o.aboard }, 3);
    if (F.order && F.order.tgt === o.id) endOrder('good');
  }

  // ---------------------------------------------------------------- enemy ships
  function spawn(type, x, y) {
    const c = state.combat, T = api.ENEMY_TYPES[type], N = FOE[type];
    c.active = true;
    const e = {
      id: ++c.nextId, side: 'e', type, name: T.name, T, N, x: clamp(x, 40, WORLD - 40), y: clamp(y, 40, WORLD - 40), heading: norm(FACING + 180), spd: T.speed * 1.5, r: N.r,
      hull: T.hull, hullMax: T.hull, shield: T.shield, shieldMax: T.shield, target: -1, think: Math.random(), orbit: Math.random() < 0.5 ? 1 : -1, flip: rnd(8, 16),
      bcd: rnd(1, 2), tcd: rnd(5, 11), pend: 0, pcd: 0, onIt: 0, lastHit: -99,
    };
    c.enemies.push(e);
    return e;
  }
  function squadron(letters, side) {
    const h = FACING * Math.PI / 180, n = letters.length, mid = side === undefined ? rnd(-90, 90) : side;
    [...letters].forEach((l, i) => {
      const right = mid + (i - (n - 1) / 2) * 66, fwd = FROM + rnd(0, 60) + (l === 'm' ? 60 : 0);
      spawn(LETTER[l], ANCHOR.x + Math.cos(h) * right + Math.sin(h) * fwd, ANCHOR.y + Math.sin(h) * right - Math.cos(h) * fwd);
    });
  }
  function stepFoe(e, dt) {
    e.think -= dt;
    if (e.think <= 0) { e.think = rnd(1.8, 3.4); foeTarget(e); }
    if (F.t - e.lastHit > 5) e.shield = Math.min(e.shieldMax, e.shield + dt * 0.8);
    let t = e.target >= 0 ? byId(e.target) : null;
    if (t && !t.me && !here(t)) { t = null; e.think = 0; }
    if (t && t.me && (F.me.crippled || F.me.home)) { t = null; e.think = 0; }
    if (!t) { drive(e, bearingTo(e.x, e.y, ANCHOR.x, ANCHOR.y), e.T.speed * 0.6, dt); return; }
    dance(e, t, e.T.band, e.T.speed, dt);
    zap(e, e.N.beam, dt, tune().foe * PACE.theirs * grit() * haste());
    shootTorps(e, e.N.torp, dt);
  }

  // ---------------------------------------------------------------- the dreadnought
  function spawnBig() {
    const h = FACING * Math.PI / 180, far = F.phase === 'retreat' ? 430 : 500, k = tune().big * DREAD.tough;
    const b = F.big = { x: ANCHOR.x + Math.sin(h) * far, y: ANCHOR.y - Math.cos(h) * far, heading: norm(FACING + 180), spd: 14, lost: [], dead: false, flee: false, gun: { state: 'cool', t: BIG.gun.first, aim: 0, half: BIG.gun.half, target: -1 } };
    for (const p of BIG.parts) addPart(p, k);
    F.partHull = parts().reduce((n, p) => n + p.hullMax, 0);
    cast({ t: 'cev', ev: 'dread', x: r1(b.x), y: r1(b.y) });
    log('BATTLE STATIONS. Something enormous is jumping in!', 'warn');
    assignJobs();
  }
  function addPart(p, k) {
    const c = state.combat, pos = place(F.big, p.at[0], p.at[1]);
    c.active = true;
    const e = {
      id: ++c.nextId, side: 'e', part: true, key: p.key, type: p.type, name: p.name, at: p.at, face: p.face, arc: p.arc, x: pos.x, y: pos.y, heading: 0, r: 16,
      hull: Math.round(p.hull * k), hullMax: Math.round(p.hull * k), shield: 0, shieldMax: 0, target: -1, think: Math.random() * 2, bcd: rnd(0, 1.5), onIt: 0, lastHit: -99,
    };
    c.enemies.push(e);
    return e;
  }
  // the fleet splits the work: every heavy ship gets a part, and so do we (see giveOrder)
  function assignJobs() {
    const live = parts().filter((p) => p.hull > 0), core = live.find((p) => p.type === 'core');
    const gens = live.filter((p) => p.type === 'gen'), tur = live.filter((p) => p.type === 'turret'), gun = live.find((p) => p.type === 'gun');
    for (const a of F.allies) {
      a.job = 0;
      if (!here(a) || !a.T.beam) continue;
      if (core) { a.job = HEAVY.includes(a.cls) || a.role === 'brawler' ? core.id : 0; continue; }
      const near = (list) => list.slice().sort((p, q) => dist(a, p) + p.jobs * 160 - dist(a, q) - q.jobs * 160)[0];
      live.forEach((p) => { p.jobs = F.allies.filter((b) => b.job === p.id).length; });
      let j = null;
      if (HEAVY.includes(a.cls)) j = near(gens) || near(tur);
      else if (a.role === 'brawler') j = near(tur) || near(gens) || gun;
      a.job = j ? j.id : 0;
    }
  }

  const beamOffset = (x, y) => {                                 // where a point is relative to the main gun's line of fire: null if it is behind or out of reach
    const b = F.big, m = place(b, 0, 116), h = b.gun.aim * Math.PI / 180, dx = x - m.x, dy = y - m.y, f = dx * Math.sin(h) - dy * Math.cos(h);
    return f < 0 || f > BIG.gun.range ? null : { side: dx * Math.cos(h) + dy * Math.sin(h), f };
  };
  function stepBig(dt) {
    const b = F.big, g = b.gun;
    if (b.dead) { b.spd = Math.max(0, b.spd - dt); return; }
    // steer: for the flagship (or whoever is biggest), for the gate in a retreat, or away
    const lead = COMMAND.map(byKey).find(here) || ME;
    let goal = F.phase === 'retreat' ? GATE : lead, want = bearingTo(b.x, b.y, goal.x, goal.y), spd = dist(b, goal) > 260 ? BIG.speed : 0;
    if (F.phase === 'retreat') spd = clamp((dist(b, GATE) - 300) / Math.max(1, F.fuse), 0, 8);
    if (g.state === 'charge') { const t = byId(g.target); if (t) want = bearingTo(b.x, b.y, t.x, t.y); if (g.t < BIG.gun.lock) want = b.heading; spd *= 0.4; }
    if (b.flee) { want = FACING; spd = F.fuse < 6 ? 22 : 5; }
    const mt = BIG.turn * dt * (b.flee ? 1.6 : 1);
    b.heading = norm(b.heading + clamp(angleDiff(b.heading, want), -mt, mt));
    b.spd += clamp(spd - b.spd, -3 * dt, 3 * dt);
    const h = b.heading * Math.PI / 180;
    b.x = clamp(b.x + Math.sin(h) * b.spd * dt, 60, WORLD - 60); b.y = clamp(b.y - Math.cos(h) * b.spd * dt, 60, WORLD - 60);
    for (const p of parts()) { const q = place(b, p.at[0], p.at[1]); p.x = q.x; p.y = q.y; p.heading = norm(b.heading + p.face); }

    for (const p of parts()) {
      if (p.type !== 'turret' || p.hull <= 0) continue;
      p.think -= dt;
      const sees = (t) => dist(p, t) < BIG.turret.range && Math.abs(angleDiff(norm(b.heading + p.face), bearingTo(p.x, p.y, t.x, t.y))) < BIG.turret.cone;
      let t = p.target >= 0 ? byId(p.target) : null;
      if (t && ((!t.me && !here(t)) || (t.me && F.me.crippled) || !sees(t))) { t = null; p.target = -1; }
      if (p.think <= 0 || !t) {
        p.think = rnd(2, 4);
        const pool = field().filter(sees);
        if (!F.me.crippled && !F.me.home && sees(ME) && (F.onMe < tune().cap + 1 || Math.random() < 0.5)) pool.push(ME);
        t = pool.length ? pick(pool) : null;
        p.target = t ? t.id : -1;
      }
      if (t) zap(p, BIG.turret, dt, tune().foe * PACE.theirs * grit() * haste());
    }
    stepGun(dt);
  }

  function stepGun(dt) {
    const b = F.big, g = b.gun;
    if (g.state === 'dead' || b.flee) return;
    g.t -= dt;
    if (g.state === 'cool' && g.t <= 0) {
      const cand = field().filter((a) => dist(a, b) < 640 && Math.abs(angleDiff(b.heading, bearingTo(b.x, b.y, a.x, a.y))) < 80);
      if (!F.me.crippled && !F.me.home && Math.abs(angleDiff(b.heading, bearingTo(b.x, b.y, ME.x, ME.y))) < 35) cand.push(ME);
      if (!cand.length) { g.t = 2; return; }
      const w = (a) => (a.me ? 0.5 : a.cls === 'battleship' ? 2.2 : a.cls === 'cruiser' ? 2 : 0.6);
      let r = Math.random() * cand.reduce((n, a) => n + w(a), 0), t = cand[0];
      for (const a of cand) { r -= w(a); if (r <= 0) { t = a; break; } }
      g.state = 'charge'; g.t = g.total = BIG.gun.charge; g.target = t.id; g.half = BIG.gun.half; g.big = false;
      cast({ t: 'cev', ev: 'gunCharge', secs: g.t });
      if (F.t - (F.gunSaid || -99) > 38) { F.gunSaid = F.t; say(pick(['mew', 'zoey', 'pippin', 'jade', 'jude', 'z'].map(byKey).filter((a) => here(a) && a.say.gun)) || 'mew', 'gun', null, 5, 6); }
    }
    if (g.state === 'charge') {
      g.aim = b.heading;
      if (g.t <= 0) shootGun();
    }
  }
  function shootGun() {
    const b = F.big, g = b.gun, m = place(b, 0, 116), h = g.aim * Math.PI / 180, O = g.big ? BIG.overload : BIG.gun;
    cast({ t: 'fx', k: 'gun', x: r1(m.x), y: r1(m.y), x2: r1(m.x + Math.sin(h) * BIG.gun.range), y2: r1(m.y - Math.cos(h) * BIG.gun.range), big: g.big });
    for (const a of field()) { const o = beamOffset(a.x, a.y); if (o && Math.abs(o.side) < g.half + a.r * 0.5) hurt(a, O.dmg * tune().foe * grit() * DREAD.gun, F.big, 'gun'); }
    const o = beamOffset(ME.x, ME.y);
    if (o && Math.abs(o.side) < g.half + 6 && !F.me.crippled && !F.me.home) {
      log(g.big ? 'We were standing in it. The whole ship is screaming.' : 'The main gun clips us!', 'warn');
      api.hitPlayer(O.meDmg * tune().me, 'The main gun');
    } else if (o && Math.abs(o.side) < g.half + 60 && !F.me.home) log('The main gun goes past close enough to read by.', 'warn');
    if (g.big) {
      g.state = 'dead';
      const p = parts().find((e) => e.type === 'gun'); if (p) p.hull = 0;
      b.lost.push('gun');
      log('The overload burns out its main gun. It is turning to run!', 'discovery');
      startFlee();
    } else { g.state = 'cool'; g.t = BIG.gun.every + rnd(0, 5); }
  }
  function startFlee() { F.big.flee = true; F.fuse = BIG.flee; F.fuseKind = 'flee'; }

  // all three generators are down
  function expose() {
    F.phase = 'run'; F.pt = 0;
    state.mission.stage = 2;
    addPart(BIG.core, tune().big * DREAD.tough);
    const g = F.big.gun;
    for (const a of F.allies) a.back = false;
    log('Its hackles are down! The reactor is wide open.', 'discovery');
    cast({ t: 'cev', ev: 'exposed' });
    say('mew', 'exposed', null, 7, 8); say('jade', 'exposed', null, 5, 10); say('zoey', 'exposed', null, 4, 9); say('pippin', 'exposed', null, 3, 12);
    if (g.state !== 'dead') {
      g.state = 'charge'; g.big = true; g.half = BIG.overload.half; g.t = g.total = BIG.overload.secs;
      const t = COMMAND.map(byKey).find(here); g.target = t ? t.id : 0;
      F.fuse = g.t; F.fuseKind = 'overload';
      log('It is pouring everything it has left into the main gun.', 'warn');
    } else startFlee();
    F.order = null; F.nextOrder = F.t + 1.5;
    assignJobs();
  }

  // ---------------------------------------------------------------- the end of the battle
  function win(how, src) {
    F.phase = 'won'; F.pt = 0; F.how = how; F.fuse = null; F.order = null;
    state.mission.stage = 3;
    const b = F.big;
    b.dead = how === 'destroyed'; b.gone = how === 'fled';
    state.combat.torps = [];
    for (const e of hunters()) cast({ t: 'fx', k: 'jumpout', x: r1(e.x), y: r1(e.y), id: e.id });
    state.combat.enemies = [];
    F.queue = [];
    if (b.dead) {
      cast({ t: 'fx', k: 'bigkill', x: r1(b.x), y: r1(b.y) });
      log(`Its reactor is going critical!${src ? ' ' + (src.me ? 'We' : src.name) + ' landed the last hit.' : ''}`, 'discovery');
    } else { cast({ t: 'fx', k: 'jumpout', x: r1(b.x), y: r1(b.y), id: -1 }); log('Cerberus jumps away, burning. The rest are running after it.', 'discovery'); }
    if (F.cmd) say(F.cmd, 'won', null, 6, 20);
    for (const k of ['moonpie', 'jade', 'jude', 'z', 'koloth']) if (k !== F.cmd) say(k, 'won', null, 4, 24);
  }

  function breakLine() {
    F.phase = 'retreat'; F.pt = 0; F.fuse = tune().gate; F.fuseKind = 'gate';
    state.mission.stage = 3;
    F.order = null; F.nextOrder = F.t + 3;
    log('The line is broken. ALL SHIPS: fall back to Harrow Gate.', 'warn');
    cast({ t: 'cev', ev: 'retreat' });
    F.queue = F.queue.filter((q) => q.pri >= 6);
    say(F.cmd, 'retreat', null, 8, 14);
    for (const k of ['olof', 'moonpie', 'z', 'toast', 'koloth', 'zoey', 'jade', 'pippin', 'jude', 'lulu']) if (k !== F.cmd) say(k, 'retreat', null, k === 'olof' ? 7 : k === 'moonpie' ? 6 : 2, 26);
    if (!F.big) { spawnBig(); say('jude', 'cerb', null, 5, 16); }
    const g = F.big.gun;
    if (g.big) { g.big = false; g.half = BIG.gun.half; g.state = 'cool'; g.t = 12; }
    F.big.flee = false;
    for (const a of F.allies) { a.back = false; a.job = 0; }
    if (F.me.crippled) F.me.tow = here(byKey('moonpie'));
  }

  function stepPhase(dt) {
    const T = tune(), m = F.me;
    if (F.phase === 'muster') {
      const order = ['mew', 'moonpie', 'koloth', 'jude', 'zoey', 'pippin', 'z', 'jade', 'lulu', 'olof', 'toast'];
      if (F.intro < order.length && F.t > 1.5 + F.intro * 4.1) say(order[F.intro++], 'intro', null, F.intro === 1 ? 6 : 4, 60);
      if (F.t > 44 && !F.spotted) { F.spotted = true; F.queue = F.queue.filter((q) => q.pri >= 6); say('toast', 'contact', null, 8); }
      if (F.t > 50) {
        F.phase = 'brawl'; F.pt = 0; F.order = null; F.nextOrder = F.t + 12;
        state.mission.stage = 1;
        cast({ t: 'cev', ev: 'contact' });
        log('BATTLE STATIONS. The Pack is jumping in ahead of the line!', 'warn');
        F.queue = [];
        say('mew', 'contact', null, 7); say('moonpie', 'contact', null, 5, 14); say('jade', 'contact', null, 4, 16); say('z', 'contact', null, 3, 18); say('jude', 'contact', null, 3, 22);
      }
      return;
    }
    if (F.phase === 'brawl') {
      while (F.waveNo < T.waves.length && F.pt >= T.waves[F.waveNo][0]) {
        squadron(T.waves[F.waveNo][1], F.waveNo === 0 ? 0 : F.screenSide);
        if (F.waveNo > 0) { cast({ t: 'cev', ev: 'contact' }); log(`Another squadron is jumping in. ${T.waves[F.waveNo][1].length} ships.`, 'warn'); say(pick(['mew', 'toast']), 'wave', null, 4); }
        F.waveNo++;
      }
      const last = T.waves[T.waves.length - 1][0];
      if (F.waveNo >= T.waves.length && F.extra > 0 && strength() > 0.62 && hunters().length <= 3 && F.pt > last + 30 && !F.cerbAt) {
        F.extra--;
        cast({ t: 'cev', ev: 'contact' }); log('Yet another squadron. They are not done with us.', 'warn'); squadron('hhmmtt'); say(pick(['mew', 'toast']), 'wave', null, 4);
      }
      if (F.waveNo >= T.waves.length && (hunters().length <= 2 || F.pt > last + 105)) {
        if (!F.cerbAt) { F.cerbAt = F.t + 9; F.queue = F.queue.filter((q) => q.pri >= 6); say('toast', 'cerb', null, 8, 10); log('Long range whiskers: a single contact, inbound. Very large.', 'warn'); }
      }
      if (F.cerbAt && F.t > F.cerbAt) {
        F.phase = 'cerb'; F.pt = 0; F.order = null; F.nextOrder = F.t + 11; F.moreAt = T.more[0] + 6;
        state.mission.stage = 2;
        spawnBig(); squadron(T.esc, rnd(-160, 160));
        F.queue = [];
        const r = ['mew', 'jude', 'z', 'jade', 'zoey', 'moonpie', 'koloth', 'olof'];
        r.forEach((k, i) => say(k, 'cerb', null, 8 - i, 10 + i * 4));
      }
    }
    if (F.phase === 'cerb' && F.pt > F.moreAt) {
      F.moreAt = F.pt + T.more[0];
      const n = Math.min(5, Math.round(T.more[1] + T.more[2] * (strength() - 0.4)) - hunters().length);
      if (n >= 2) { squadron('hthmt'.slice(0, n)); log(`${n} more of the Pack jumping in behind it.`, 'warn'); }
    }
    if (F.phase === 'run') {
      F.fuse -= dt;
      if (F.fuseKind === 'flee' && F.fuse <= 0) return win('fled');
    }
    if (F.phase === 'brawl' || F.phase === 'cerb' || F.phase === 'run') {
      const core = parts().find((p) => p.type === 'core'), close = core && core.hull / core.hullMax < 0.3;
      const low = strength() < (close ? 0.12 : T.breakAt);
      F.broke = low ? F.broke + dt : 0;
      if (F.broke > 1.5) breakLine();
    }
    if (F.phase === 'retreat') {
      if (!F.gateFell) F.fuse -= dt;
      if (F.fuse < 34 && !F.warned) { F.warned = true; command('leave', null, 7); }
      if (F.fuse <= 0 && !F.gateFell) {
        F.gateFell = true; F.fuse = 0; F.fellAt = F.pt;
        cast({ t: 'fx', k: 'gatefall', x: GATE.x, y: GATE.y, bx: r1(F.big.x), by: r1(F.big.y) });
        log('Harrow Gate is hit. The light goes out.', 'warn');
      }
      if (F.gateFell && F.pt > F.fellAt + 5) finish(m.home ? 'retreat' : 'stranded');
      else if (m.home && !quiet) { if (F.pt > m.homeAt + 3.2) settle(); }
    }
    if (F.phase === 'won') {
      if (F.big.dead && !quiet && F.pt < 6.4 && Math.random() < dt * 3.4) { const q = place(F.big, rnd(-34, 34), rnd(-100, 110)); cast({ t: 'fx', k: 'burst', x: r1(q.x), y: r1(q.y) }); }
      if (F.big.dead && !F.blown && F.pt > 6.5) { F.blown = true; F.big.gone = true; cast({ t: 'fx', k: 'blast', x: r1(F.big.x), y: r1(F.big.y) }); }
      if (F.pt > (F.how === 'fled' ? 10 : 15)) finish('victory');
    }
  }

  // We are through the gate. Play out the rest of the retreat without us, all at once, so the report is honest.
  function settle() {
    quiet = true;
    for (let i = 0; i < 4000 && !F.gateFell && !F.verdict && field().length; i++) step(0.1);
    quiet = false;
    finish(F.verdict === 'victory' ? 'victory' : 'retreat');
  }

  // ---------------------------------------------------------------- our own ship
  function knock() {                                 // hull at zero: out of the fight, not out of the battle
    const m = F.me;
    if (m.crippled || m.home) { state.hull = Math.max(state.hull, 4); return; }
    m.crippled = true; m.knocks++; m.hurt = 0;
    state.hull = 6; state.shield = 0;
    state.combat.torps = state.combat.torps.filter((t) => t.o !== 'e');
    for (const e of enemies()) if (e.target === 0) { e.target = -1; e.think = 0; }
    F.onMe = 0;
    for (const s of ['engines', 'weapons']) {
      if (state.systems[s] === 'ok') api.triggerDamage(s, 150, ['The {sys} are shot to pieces.']);
      else { state.systems[s] = 'damaged'; const t = state.tasks.find((q) => q.system === s); if (t) { t.status = 'active'; t.deadlineAt = r1(state.time + 150); } }
    }
    api.sendTasks();
    F.order = null; F.nextOrder = F.t + 1;
    cast({ t: 'cev', ev: 'crippled' });
    log(`${SHIP_NAME} is crippled and dropping out of the line. They have stopped shooting at us. Limp clear and patch her up.`, 'warn');
    if (F.phase === 'retreat' && here(byKey('moonpie'))) { m.tow = true; say('moonpie', 'tow', null, 7); } else say('moonpie', 'cripple', null, 7);
  }

  function stepMe(dt) {
    const m = F.me, s = state.ship, lulu = byKey('lulu');
    if (m.home) { s.speed = 0; return; }
    // alongside the tender: hull, shields, torpedoes
    const near = here(lulu) && dist(ME, lulu) < FEED_RANGE, slow = s.speed <= FEED_SPEED;
    m.feeding = near && slow;
    if (near && !m.feeding && (state.hull < 80 || state.combat.stock < 6) && F.t > (m.askAt || 0)) { m.askAt = F.t + 40; say(lulu, 'feed', null, 3); }
    const need = state.hull < 99.5 || state.combat.stock < api.PLAYER_TORPS;
    if (m.feeding && F.phase !== 'muster') {
      state.hull = Math.min(100, state.hull + (m.crippled ? 2.6 : 1.7) * dt);
      if (!m.crippled) state.shield = Math.min(api.SHIELD_MAX, state.shield + 3 * dt);
      if (state.combat.stock < api.PLAYER_TORPS) { m.feedT += dt; if (m.feedT > 2.6) { m.feedT = 0; state.combat.stock++; } }
      if (need && state.hull >= 99.5 && state.combat.stock >= api.PLAYER_TORPS) say(lulu, 'fed', null, 3);
    }
    if (m.crippled) {
      if (!m.feeding) state.hull = Math.min(100, state.hull + 0.8 * dt);
      state.hull = Math.max(4, state.hull);
      state.shield = 0;
      if (state.hull >= 55 && state.systems.engines === 'ok' && state.systems.weapons === 'ok') {
        m.crippled = false; m.tow = false;
        state.shield = api.SHIELD_MAX * 0.7; state.combat.stock = Math.max(state.combat.stock, 5);
        cast({ t: 'cev', ev: 'rejoin' });
        log(`${SHIP_NAME} is back in the fight.`, 'discovery');
        command('back', null, 5);
        F.order = null; F.nextOrder = F.t + 5;
      } else if (m.tow) {
        const mp = byKey('moonpie');
        if (!here(mp)) m.tow = false;
        else if (dist(mp, ME) < 90 && dist(ME, GATE) > 20) { const h = bearingTo(s.x, s.y, GATE.x, GATE.y) * Math.PI / 180; s.x += Math.sin(h) * 8 * dt; s.y -= Math.cos(h) * 8 * dt; m.towed = true; }
      }
    }
    // escape pods
    let pod = null, bd = POD_RANGE;
    for (const p of F.pods) { const d = dist(ME, p); if (d < bd) { bd = d; pod = p; } }
    if (pod && s.speed <= POD_SPEED) {
      if (m.pod !== pod.id) { m.pod = pod.id; m.podT = 0; }
      m.podT += dt;
      if (m.podT >= POD_SECS) {
        F.pods = F.pods.filter((p) => p !== pod);
        m.podT = 0; m.pods++; m.crew += pod.crew;
        cast({ t: 'fx', k: 'pod', x: r1(pod.x), y: r1(pod.y), by: 0 });
        log(`Pod aboard: ${pod.crew} from ${byKey(pod.from).name}. That is ${m.crew} we are carrying.`, 'discovery');
      }
    } else if (!pod || s.speed > POD_SPEED + 1) m.podT = 0;
    m.podNear = !!pod;
    // the way out: stop in the gate
    if (F.phase === 'retreat' && !F.gateFell && dist(ME, GATE) < JUMP_RANGE && (s.speed <= JUMP_SPEED || m.towed)) {
      m.jumpT += dt;
      if (m.jumpT >= JUMP_SECS) {
        m.home = true; m.homeAt = F.pt;
        cast({ t: 'cev', ev: 'jump' });
        log(`${SHIP_NAME} is through the gate${m.crew ? ' with ' + m.crew + ' survivors aboard' : ''}.`, 'discovery');
        state.combat.torps = state.combat.torps.filter((t) => t.o !== 'e');
        for (const e of enemies()) if (e.target === 0) { e.target = -1; e.think = 0; }
      }
    } else m.jumpT = Math.max(0, m.jumpT - dt * 2);
  }

  // ---------------------------------------------------------------- orders for our ship
  function setOrder(o, ev, vars) {
    F.order = Object.assign({ no: ++F.orderNo, at: F.t, prog: 0, tgt: -1 }, o);
    if (o.count !== false) F.given++;
    if (ev) command(ev, vars);
  }
  function endOrder(how, src, part) {
    const o = F.order;
    if (!o) return;
    F.order = null;
    F.nextOrder = F.t + (how === 'failed' ? 7 : 5);
    if (how === 'good') {
      F.done++;
      cast({ t: 'cev', ev: 'order' });
      log(`Orders carried out: ${o.title.toLowerCase()}.`, 'discovery');
      if (o.kind === 'cover') {                              // the ship we covered gets its feet back under it
        const a = byId(o.tgt);
        if (here(a)) { a.shield = Math.min(a.shieldMax, a.shield + a.shieldMax * 0.5); a.rally = F.t + 45; a.marks.hurt = false; say(a, 'saved', { n: a.crew + a.aboard }, 5); return; }
      }
      if (o.kind === 'part' || o.kind === 'intercept') for (const a of field()) if (dist(a, ME) < 260) a.rally = F.t + 25;
      if (Math.random() < 0.6) command('good', null, 3);
    } else if (how === 'other' && o.kind === 'part' && src) { command('partGone', { part, who: src.cap || src.name }, 3); }
  }
  function giveOrder() {
    const m = F.me, tender = byKey('lulu');
    if (F.phase === 'muster') { const w = byKey('moonpie'); return setOrder({ kind: 'muster', title: 'Form up on Midnight', tgt: w.id, r: 110, count: false }, 'muster'); }
    if (m.crippled) {
      const g = F.phase === 'retreat' || !here(tender);
      return setOrder({ kind: 'limp', title: F.phase === 'retreat' ? 'Get to the gate' : g ? 'Break off and patch up' : 'Limp to Second Helping', tgt: g ? -1 : tender.id, x: g && F.phase === 'retreat' ? GATE.x : undefined, y: GATE.y, r: FEED_RANGE, count: false });
    }
    if (F.phase === 'run') { const c = parts().find((p) => p.type === 'core'); return c && setOrder({ kind: 'core', title: 'Destroy its reactor', tgt: c.id, count: false }, 'core'); }
    if ((state.hull < 38 || state.combat.stock <= 0) && here(tender) && F.t > (m.sentAt || 0)) {
      m.sentAt = F.t + 90;
      return setOrder({ kind: 'resupply', title: 'Fall back to Second Helping', tgt: tender.id, r: FEED_RANGE, dur: 75, count: false }, 'resupply');
    }
    // a friend in trouble comes first
    const hurtOnes = field().filter((a) => a.onIt >= 2 && hp(a) < 0.62 && a.key !== 'moonpie' && a.id !== F.lastCover).sort((a, b) => hp(a) - hp(b));
    if (hurtOnes.length && Math.random() < 0.8) { const a = hurtOnes[0]; F.lastCover = a.id; return setOrder({ kind: 'cover', title: 'Cover ' + a.name, tgt: a.id, r: 235, dur: 80 }, 'cover', { ship: a.name }); }
    F.lastCover = 0;
    if (F.phase === 'brawl') {
      const T = tune(), next = T.waves[F.waveNo];
      if (next && next[0] - F.pt < 20 && next[0] - F.pt > 7) {
        F.screenSide = pick([-190, 190]);
        const p = slotPos([F.screenSide, 175]);
        return setOrder({ kind: 'screen', title: 'Hold the marker on the ' + (F.screenSide < 0 ? 'left' : 'right') + ' flank', x: p.x, y: p.y, r: 130, dur: 60 }, 'screen');
      }
    }
    if (F.phase === 'cerb') {
      const live = parts().filter((p) => p.hull > 0 && p.type !== 'core');
      const load = (p) => F.allies.filter((a) => here(a) && a.job === p.id).length, w = { turret: 0, gen: 60, gun: 250 };
      const p = live.slice().sort((a, b) => dist(ME, a) + load(a) * 90 + w[a.type] - dist(ME, b) - load(b) * 90 - w[b.type])[0];
      if (p) return setOrder({ kind: 'part', title: 'Knock out the ' + p.name.toLowerCase(), tgt: p.id, dur: 110 }, 'part', { part: p.name.toLowerCase() });
    }
    const list = hunters().sort((a, b) => (dist(ME, a) - (a.type === 'mastiff' ? 160 : a.type === 'hound' ? 60 : 0)) - (dist(ME, b) - (b.type === 'mastiff' ? 160 : b.type === 'hound' ? 60 : 0)));
    if (list.length) return setOrder({ kind: 'intercept', title: 'Destroy the marked ' + list[0].type, tgt: list[0].id, dur: 75 }, Math.random() < 0.7 ? 'intercept' : null, { foe: list[0].type });
    F.nextOrder = F.t + 3;
  }
  function stepOrders(dt) {
    if (F.phase === 'won' || F.me.home) { F.order = null; return; }
    if (F.phase === 'retreat' && !F.me.crippled) return retreatOrder(dt);
    const o = F.order;
    if (!o) { if (F.t >= F.nextOrder) giveOrder(); return; }
    const t = o.tgt >= 0 ? byId(o.tgt) : null, age = F.t - o.at;
    if (t) { o.x = t.x; o.y = t.y; }
    switch (o.kind) {
      case 'muster': o.prog = t && dist(ME, t) < o.r ? 1 : 0; break;
      case 'limp': o.prog = clamp(state.hull / 55, 0, 1); break;
      case 'cover':
        if (!here(t)) return endOrder('failed');
        if (dist(ME, t) < o.r) { o.prog += dt / 34; if (t.onIt === 0) o.prog += dt / 12; }
        if (o.prog >= 1) return endOrder('good');
        break;
      case 'screen':
        if (Math.hypot(ME.x - o.x, ME.y - o.y) < o.r) o.prog += dt / 24;
        if (o.prog >= 1) return endOrder('good');
        break;
      case 'resupply':
        o.prog = clamp((state.hull / 90 + state.combat.stock / 8) / 2, 0, 1);
        if (!here(t)) return endOrder('failed');
        if (state.hull > 90 && state.combat.stock >= 8) return endOrder('neutral');
        break;
      default:                                              // intercept, part, core: how much of it is gone
        if (!t || t.hull <= 0) { F.order = null; F.nextOrder = F.t + 4; return; }
        o.prog = clamp(1 - (t.hull + t.shield) / (t.hullMax + t.shieldMax), 0, 1);
    }
    if (o.dur && age > o.dur) { F.order = null; F.nextOrder = F.t + 4; }
  }
  // In a retreat nobody has time for formal orders: the marker sits on the nearest thing worth doing, and the crew decides.
  function retreatOrder() {
    const pods = F.pods.slice().sort((a, b) => dist(ME, a) - dist(ME, b)), slow = field().filter((a) => !['wingman', 'flag'].includes(a.role)).sort((a, b) => dist(b, GATE) - dist(a, GATE))[0];
    const keep = F.order && F.order.kind === 'out' ? F.order : { no: ++F.orderNo, at: F.t, kind: 'out', count: false };
    const eta = dist(ME, GATE) / 11;
    keep.prog = F.me.pod && F.me.podT ? F.me.podT / POD_SECS : F.me.jumpT / JUMP_SECS;
    if (F.fuse < eta + 9 || (!pods.length && !slow)) { keep.title = 'Get out: stop in the gate'; keep.x = GATE.x; keep.y = GATE.y; keep.r = JUMP_RANGE; keep.tgt = -1; keep.now = 'leave'; }
    else if (pods.length && (dist(ME, pods[0]) + dist(pods[0], GATE)) / 11 + 8 < F.fuse) { keep.title = 'Pick up escape pods'; keep.x = pods[0].x; keep.y = pods[0].y; keep.r = POD_RANGE; keep.tgt = -1; keep.now = 'pod'; }
    else if (slow) { keep.title = 'Cover ' + slow.name + ' to the gate'; keep.x = slow.x; keep.y = slow.y; keep.r = 200; keep.tgt = slow.id; keep.now = 'cover'; }
    else { keep.title = 'Get out: stop in the gate'; keep.x = GATE.x; keep.y = GATE.y; keep.r = JUMP_RANGE; keep.tgt = -1; keep.now = 'leave'; }
    F.order = keep;
  }
  // the line under the order: what to do about it right now
  function orderHelp() {
    const o = F.order, m = F.me, s = state.ship;
    if (F.phase === 'won') return F.how === 'fled' ? 'They are running. Hold fire.' : 'Get clear of it!';
    if (m.home) return 'Safe on the other side';
    if (m.podNear && s.speed > POD_SPEED) return 'Pod alongside: slow to 4 or less';
    if (m.podT > 0) return 'Bringing a pod aboard';
    if (F.phase === 'retreat') {
      const out = field().length, bits = [F.pods.length ? F.pods.length + (F.pods.length > 1 ? ' pods' : ' pod') + ' adrift' : 'no pods left', out ? out + (out > 1 ? ' ships' : ' ship') + ' out' : 'everyone else home'];
      if (m.jumpT > 0) return 'Jumping. Move off to stay';
      if (m.crippled) return m.towed ? 'Midnight has us in tow' : 'Crippled. Stop in the gate to get out';
      return bits.join('  •  ') + (m.crew ? '  •  ' + m.crew + ' aboard' : '');
    }
    if (!o) return F.phase === 'muster' ? 'Stand by' : 'Claws out. Stand by for orders';
    const t = o.tgt >= 0 ? byId(o.tgt) : null, d = o.x !== undefined ? Math.round(Math.hypot(o.x - s.x, o.y - s.y)) : 0;
    switch (o.kind) {
      case 'muster': return o.prog ? 'On station. Press N on the bridge when you are ready' : 'Close to within ' + o.r + ' of Midnight (' + d + ')';
      case 'limp': return m.feeding ? 'Alongside. Repairs: hull ' + Math.round(state.hull) + '%, clear the zoomies and claws faults' : state.hull >= 55 ? 'Engineering: fix zoomies and claws to rejoin' : o.tgt > 0 ? 'Get within ' + FEED_RANGE + ' and slow to ' + FEED_SPEED + ' (' + d + ')' : 'Engineering: fix zoomies and claws';
      case 'cover': return d < o.r ? t.onIt + ' on her. Shoot them off and stay close' : 'Get within ' + o.r + ' of her (' + d + ')';
      case 'screen': return d < o.r ? 'On the marker. Hold here' : 'Get to the marker (' + d + ')';
      case 'resupply': return m.feeding ? 'Alongside: hull ' + Math.round(state.hull) + '%, torpedoes ' + state.combat.stock : d < o.r ? 'Slow to ' + FEED_SPEED + ' or less' : 'Get within ' + o.r + ' and slow down (' + d + ')';
      case 'part': case 'core': return masked(t, s.x, s.y) ? 'Hull in the way: swing round to its ' + sideName(t) : 'Range ' + d + '  •  ' + Math.round(t.hull / t.hullMax * 100) + '% left';
      default: return t ? 'Range ' + d + '  •  hull ' + Math.round(t.hull / t.hullMax * 100) + '%' : '';
    }
  }
  const sideName = (p) => (Math.abs(p.face) < 40 ? 'bow' : Math.abs(p.face) > 140 ? 'stern' : p.face < 0 ? 'port side' : 'starboard side');

  // ---------------------------------------------------------------- one step
  function step(dt) {
    if (!F || F.ended) return;
    F.t += dt; F.pt += dt;
    stepPhase(dt);
    if (F.ended) return;
    if (!quiet) { stepOrders(dt); stepRadio(); }
    headcount();
    for (const a of F.allies) if (here(a)) stepAlly(a, dt);
    for (const e of hunters()) if (e.hull > 0) stepFoe(e, dt);
    if (F.big && !F.big.gone) stepBig(dt);
    stepTorps(dt);
    if (!quiet) stepMe(dt);
    // the tender patches up whoever is close
    const lulu = byKey('lulu');
    if (here(lulu)) for (const a of field()) if (a !== lulu && dist(a, lulu) < 125 && F.t - a.lastHit > 3) a.hull = Math.min(a.hullMax, a.hull + 2.4 * dt);
    for (const a of F.allies) if (a.marks.crit && a.hull / a.hullMax > 0.55) a.marks = {};
    for (const p of F.pods) if (p.life > 0) { p.life -= dt; p.x = clamp(p.x + p.vx * dt, 20, WORLD - 20); p.y = clamp(p.y + p.vy * dt, 20, WORLD - 20); }
    spread(field().concat(hunters(), F.me.home ? [] : [ME]), dt);
    state.combat.enemies = state.combat.enemies.filter((e) => e.hull > 0);
    const c = state.combat;
    if (c.targetId && !c.enemies.some((e) => e.id === c.targetId)) c.targetId = 0;
    c.active = F.phase !== 'muster' && F.phase !== 'won' && !F.me.home;
  }
  function flush() {                               // once per tick: every beam fired between ships since the last one
    if (F && F.beams.length) { cast({ t: 'fb', b: F.beams }); F.beams = []; }
  }

  // ---------------------------------------------------------------- the report
  function finish(outcome) {
    if (F.ended) return;
    if (quiet) { F.verdict = outcome; return; }                 // decided after we left: settle() reports it
    F.ended = true;
    const m = F.me, won = outcome === 'victory', carried = {};
    // who got home
    const rows = F.allies.map((a) => {
      const safe = won ? a.alive : a.home;
      return { id: a.id, name: a.name, cap: a.cap, rank: a.rank, cls: a.T.label, fate: safe ? (a.hull / a.hullMax < 0.35 ? 'crippled' : 'home') : a.alive ? 'missing' : 'lost', hull: Math.round(a.hull / a.hullMax * 100), kills: a.kills, crew: a.crew, saved: safe ? a.crew : 0, pods: a.pods || 0 };
    });
    let rescued = 0;
    for (const a of F.allies) if (a.aboard && (won ? a.alive : a.home)) rescued += a.aboard;
    const usHome = won || m.home;
    if (usHome) rescued += m.crew;
    if (won) rescued += F.pods.reduce((n, p) => n + p.crew, 0);        // nobody is shooting any more: search and rescue gets the rest
    const total = F.allies.reduce((n, a) => n + a.crew, 0) + OUR_CREW;
    const alive = rows.reduce((n, r) => n + r.saved, 0) + (usHome ? OUR_CREW : 0) + rescued;
    rows.push({ id: 0, me: true, name: SHIP_NAME, cap: 'Us', rank: '', cls: 'Gunship', fate: usHome ? (m.towed && !won ? 'towed' : state.hull < 35 ? 'crippled' : 'home') : 'missing', hull: Math.round(state.hull), kills: state.mission.stats.kills, crew: OUR_CREW, saved: usHome ? OUR_CREW : 0, pods: m.pods });
    const order = ['Battleship', 'Cruiser', 'Destroyer', 'Gunship', 'Corvette', 'Repair tender', 'Hospital ship'];
    rows.sort((a, b) => order.indexOf(a.cls) - order.indexOf(b.cls));
    const ships = rows.filter((r) => r.saved > 0).length, lost = rows.length - ships;
    const n = (k, w) => k + ' ' + w + (k === 1 ? '' : 's');
    let title, text;
    if (won && F.how === 'destroyed') {
      title = lost === 0 ? 'Every ship home' : lost <= 3 ? 'The gate stands' : 'The gate stands, barely';
      text = `Cerberus is a cloud of wreckage and Harrow Gate is still lit. ${n(ships, 'ship')} and ${alive} crew are going home.` + (lost ? ` ${lost === 1 ? 'One is' : lost + ' are'} not.` : ' All of them. Nobody in the fleet has stopped shouting yet.');
    }
    if (won && m.home) {
      title = 'They did it without us';
      text = `We were already through the gate when the news came: the rearguard turned around and finished Cerberus. ${n(ships, 'ship')} and ${alive} crew are going home, and we are never going to hear the end of it.`;
    } else if (won && F.how !== 'destroyed') {
      title = 'It ran';
      text = `Cerberus got away, on fire, without its generators or its pride. The gate is still lit. ${n(ships, 'ship')} and ${alive} crew are going home.`;
    } else if (!won && outcome === 'retreat') {
      title = 'Battle lost. Fleet saved.';
      if (ships <= 4) title = 'Battle lost';
      text = `The line broke and the gate is gone, but ${n(ships, 'ship')} and ${alive} crew made it through before it went dark.` + (m.crew ? ` ${m.crew} of them were in your cargo bay, because you stopped to pick them up.` : F.done > 2 ? ' Some of them because you stood between them and the guns.' : '');
    } else if (!won) {
      title = 'The last ship out';
      text = `The gate went dark with you on the wrong side of it. ${n(ships, 'ship')} and ${alive} crew got home because you were still out there drawing fire. ` + (byKey('moonpie').alive ? 'Midnight never left. ' + byKey('moonpie').cap + ' says you will figure something out.' : 'Somewhere on the far side, eleven captains are arguing about who gets to go back for you.');
    }
    api.end(won ? 'won' : 'lost', outcome, {
      fleet: true, outcome, how: F.how || '', title, text, roster: rows, ships, shipsTotal: rows.length, crewHome: alive, crewTotal: total, podsUs: m.pods, crewUs: m.crew, podsFleet: rows.reduce((q, r) => q + (r.me ? 0 : r.pods), 0),
      orders: F.done, ordersGiven: F.given, knocks: m.knocks, damage: Math.round(m.dmg), grade: won ? title : null,
    });
    F.result = { outcome, how: F.how, ships, alive, t: F.t };
  }

  // ---------------------------------------------------------------- what the stations see
  const info = () => ({
    me: SHIP_NAME, gate: GATE, feed: FEED_RANGE, big: { half: BIG.half, radius: BIG.radius, range: BIG.gun.range },
    roster: lineup().map((s, i) => { const T = CLASSES[s.cls]; return { id: i + 1, name: s.ship, cap: s.cap, rank: s.rank, cls: s.cls, label: T.label, hull: T.hull, shield: T.shield, r: T.r, coat: s.coat, role: s.role }; }),
  });
  function message() {
    if (!F) return null;
    const b = F.big, g = b && b.gun, o = F.order, m = F.me;
    return {
      ph: F.phase,
      al: field().map((a) => [a.id, r1(a.x), r1(a.y), Math.round(a.heading), Math.ceil(a.hull), Math.round(a.shield), r1(a.spd), a.onIt, a.back ? 1 : 0, a.kills]),
      out: F.allies.filter((a) => !here(a)).map((a) => [a.id, a.home ? 1 : 0]),
      big: b && !b.gone ? { x: r1(b.x), y: r1(b.y), h: r1(b.heading), s: r1(b.spd), lost: b.lost, dead: b.dead, hull: bigHull(), core: F.phase === 'run', gun: g.state === 'charge' ? { t: r1(Math.max(0, g.t)), of: g.total, aim: r1(g.aim), half: g.half, big: !!g.big, lock: g.t < BIG.gun.lock, us: inLine() } : g.state === 'dead' ? 0 : null } : null,
      pods: F.pods.map((p) => [p.id, r1(p.x), r1(p.y), p.crew]),
      ord: o ? { no: o.no, k: o.kind, now: o.now || '', title: o.title, x: o.x === undefined ? null : r1(o.x), y: o.x === undefined ? null : r1(o.y), r: o.r || 0, tgt: o.tgt, p: Math.round(clamp(o.prog || 0, 0, 1) * 100) / 100 } : null,
      help: orderHelp(), str: Math.round(clamp(strength(), 0, 1) * 100), foes: hunters().length, inb: F.phase === 'brawl' ? tune().waves.length - F.waveNo : 0,
      fuse: F.fuse === null ? null : Math.max(0, Math.ceil(F.fuse)), fk: F.fuseKind,
      crip: m.crippled, feed: !!m.feeding && F.phase !== 'muster', onMe: F.onMe, crew: m.crew, pk: r1(m.podT / POD_SECS), jump: r1(m.jumpT / JUMP_SECS), home: m.home, down: F.gateFell, how: F.how || '',
    };
  }
  const bigHull = () => {
    const live = parts(), core = live.find((p) => p.type === 'core');
    return core ? Math.round(core.hull / core.hullMax * 100) : Math.round(live.reduce((n, p) => n + p.hull, 0) / (F.partHull || 1) * 100);
  };
  const inLine = () => { const g = F.big.gun, q = beamOffset(ME.x, ME.y); return !!q && Math.abs(q.side) < g.half + 14; };
  // extra fields on each enemy in the combat message: who it is after, how urgent it is to us, and which side it can be hit from
  const extra = (e) => {
    const x = { pr: prio(e), on: e.target === 0 };
    if (e.part) { x.part = 1; x.key = e.key; x.fc = Math.round(norm(F.big.heading + e.face)); x.fa = e.arc; x.side = sideName(e); }
    return x;
  };
  const prio = (e) => (F.order && F.order.tgt === e.id ? 0 : e.type === 'core' ? 1 : e.target === 0 ? 1 : e.part ? 3 : 2);

  function skip() {                                // the captain signals ready: cut the muster short
    if (!F || F.phase !== 'muster' || F.t > 40) return false;
    F.queue = F.queue.filter((q) => q.pri >= 6); F.intro = 99; F.t = 41;
    log('Signalled ready. The admiral nods.', 'info');
    return true;
  }
  function debug(m) {
    if (m.cmd === 'phase') {
      if (F.phase === 'muster') { F.t = 60; F.spotted = true; F.intro = 99; }
      if (m.value === 'cerb') { F.waveNo = 99; F.cerbAt = F.t - 1; F.phase = 'brawl'; state.combat.enemies = state.combat.enemies.filter((e) => e.part); }
      if (m.value === 'run' && F.big) { for (const p of parts()) if (p.type === 'gen') { p.hull = 0.01; hurtEnemy(p, 1, byKey('mew')); } }
      if (m.value === 'win' && F.big) { const c = parts().find((p) => p.type === 'core'); if (c) hurtEnemy(c, 1e6, ME); }
      if (m.value === 'retreat') breakLine();
    } else if (m.cmd === 'kill') { const a = byKey(m.key); if (here(a)) loseAlly(a); }
    else if (m.cmd === 'fuse') F.fuse = m.value;
    else if (m.cmd === 'knock') state.hull = 0;
    else if (m.cmd === 'gun' && F.big) { F.big.gun.state = 'cool'; F.big.gun.t = 0; }
  }

  return { MISSION, briefing, reset, step, flush, message, info, extra, prio, masked, hurtEnemy: (e, d) => hurtEnemy(e, d, ME), knock, skip, debug, gate: () => GATE, get F() { return F; }, clear() { F = null; state.fleet = null; } };
};
module.exports.MISSION = MISSION;
