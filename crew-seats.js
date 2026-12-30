'use strict';
/*
 * WHO IS SITTING WHERE, and the show.
 *
 * Every seat (bridge, engineering, tactical) is held by a 'player', by a 'cat' that runs it alone (crew-bots.js), or by 'none'.
 *
 *   Before a mission   a station somebody has opened belongs to a player. A cat covers every other seat, except tactical when both the bridge
 *                      and engineering have players: then engineering does the shooting, as it always has. The briefing can change any of it.
 *   During a mission   touch a control and you take the seat from the cat. Press H and the cat takes it back. If you took a seat from a cat
 *                      and then leave it alone for a while, the cat takes it back by itself. If a station drops off the network, a cat
 *                      covers it until it returns.
 *
 * The show is the game playing itself: a cat in every seat, one mission after another. It starts from the briefing screen, from viewer.html?show,
 * or by itself when nobody has touched anything for a few minutes.
 */
const SEATS = ['bridge', 'engineering', 'tactical'];
const SHOW_LIST = ['harrow-gate', 'the-vacuum', 'warm-spot', 'red-dot', 'can-opener'];
const num = (v, d) => (v === undefined || v === '' || !Number.isFinite(Number(v)) ? d : Number(v));
const SEAT_IDLE = num(process.env.SEAT_IDLE, 45);      // seconds before a cat takes back a seat it lent out
const SHOW_IDLE = num(process.env.SHOW_IDLE, 240);     // seconds of nobody touching anything before the show starts by itself. 0 = never
const WARN = 12;

module.exports = function createSeats(api) {
  const { state, STEP } = api;       // STEP: real seconds per tick
  const seats = {};
  for (const st of SEATS) seats[st] = { hold: 'none', here: null, away: null, loan: false, dropped: false, idle: 0 };
  state.seats = seats;
  const show = { on: false, t: null, idle: 0, keep: null };

  const online = () => api.online();
  const bothOn = () => { const on = online(); return on.includes('bridge') && on.includes('engineering'); };

  // before a mission: work out who has which seat
  function settle() {
    const on = online();
    for (const st of SEATS) {
      const s = seats[st];
      s.loan = false; s.dropped = false; s.idle = 0;
      s.hold = show.on ? 'cat'
        : on.includes(st) ? (s.here === 'cat' ? 'cat' : 'player')
        : s.away === 'empty' ? 'none' : s.away === 'cat' ? 'cat'
        : st === 'tactical' && bothOn() ? 'none' : 'cat';
    }
  }
  const running = () => state.mission && state.mission.status === 'active';
  const manned = () => SEATS.filter((st) => seats[st].hold !== 'none');
  const players = () => SEATS.filter((st) => seats[st].hold === 'player');

  function take(st) {                      // a player puts a hand on the controls
    const s = seats[st];
    if (!s || s.hold === 'player') return;
    s.loan = s.hold === 'cat'; s.hold = 'player'; s.idle = 0; s.dropped = false;
    api.changed(st, 'player');
  }
  function give(st, how) {                 // ... and hands them over
    const s = seats[st];
    if (!s || s.hold === 'cat') return;
    s.hold = 'cat'; s.loan = false; s.idle = 0;
    api.changed(st, 'cat', how);
  }
  function toggle(st) {                    // the button next to each seat on the briefing screen
    const s = seats[st];
    if (!s) return;
    if (online().includes(st)) s.here = s.hold === 'cat' ? null : 'cat';
    else s.away = s.hold === 'cat' ? 'empty' : 'cat';
  }

  function joined(st) {
    show.idle = 0;
    const s = seats[st];
    if (!s) return;
    if (!running()) { s.here = null; return; }                      // the briefing works it out afresh
    if (s.hold === 'none' || (s.hold === 'cat' && s.dropped)) { s.loan = false; s.hold = 'player'; s.idle = 0; s.dropped = false; api.changed(st, 'player', 'back'); }
  }
  // Somebody's machine went away mid-mission. True if a cat has it covered; false means the seat was to be left empty.
  function left(st) {
    const s = seats[st];
    if (!s || !running() || s.hold !== 'player') return true;
    if (s.away === 'empty') { s.hold = 'none'; return false; }
    give(st, 'dropped'); s.dropped = true;
    return true;
  }
  function touched(st) {                   // a key, a click or a mouse move at a station
    show.idle = 0;
    if (seats[st]) seats[st].idle = 0;
  }

  // ---- the show
  function startShow(id, wait) {
    if (running() && players().length) return false;               // never throw anybody out of their own game
    if (!show.on) show.keep = { id: state.missionId, diff: state.difficulty };
    show.on = true; show.t = wait || 0.01; show.idle = 0;
    if (wait) state.difficulty = 'normal';
    api.choose(id || state.missionId);
    return true;
  }
  function stopShow(stay) {                // stay: keep the mission the cats were on
    if (!show.on) return;
    show.on = false; show.t = null; show.idle = 0;
    const k = show.keep || { id: state.missionId, diff: state.difficulty };
    show.keep = null; state.difficulty = k.diff;
    api.choose(stay ? state.missionId : k.id);
  }

  function step() {                        // once per tick, whatever the mission is doing
    const mm = state.mission;
    show.idle = mm.status === 'active' && !show.on ? 0 : show.idle + STEP;
    for (const st of SEATS) {
      const s = seats[st];
      if (s.hold !== 'player' || !s.loan) continue;
      if (mm.paused && !show.on) { s.idle = 0; continue; }
      s.idle += STEP;
      if (s.idle > SEAT_IDLE) give(st, 'idle');
    }
    if (show.on) {
      if (mm.status === 'active') { show.t = null; if (mm.paused && show.idle > SEAT_IDLE) api.resume(); return; }
      if (players().length) { show.t = null; return; }              // somebody is sitting in: wait for them
      if (show.t === null) show.t = mm.status === 'briefing' ? 12 : 25;
      show.t -= STEP;
      if (show.t > 0) return;
      show.t = null;
      if (mm.status === 'briefing') api.start();
      else { show.t = 14; api.choose(SHOW_LIST[(SHOW_LIST.indexOf(state.missionId) + 1) % SHOW_LIST.length]); }
    } else if (SHOW_IDLE && mm.status !== 'active' && show.idle > SHOW_IDLE && api.anyone()) startShow(SHOW_LIST[0], 14);
  }

  // what the stations are told
  function message() {
    const o = {};
    for (const st of SEATS) {
      const s = seats[st], left_ = SEAT_IDLE - s.idle;
      o[st] = s.hold;
      if (s.hold === 'player' && s.loan && left_ < WARN) (o.leave || (o.leave = {}))[st] = Math.max(0, Math.ceil(left_));
    }
    return o;
  }
  function showMessage() {
    const auto = SHOW_IDLE && !show.on && state.mission.status !== 'active' ? SHOW_IDLE - show.idle : 99;
    return { on: show.on, t: show.on && show.t !== null ? Math.max(0, Math.ceil(show.t)) : null, auto: auto < 16 ? Math.max(0, Math.ceil(auto)) : null };
  }

  return { SEATS, settle, manned, players, take, give, toggle, joined, left, touched, startShow, stopShow, step, message, showMessage,
    has: (st) => seats[st].hold, get showing() { return show.on; }, all(hold) { for (const st of SEATS) { seats[st].away = hold === 'none' ? 'empty' : hold; seats[st].hold = hold; } } };
};
