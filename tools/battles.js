'use strict';
/*
 * Balance runs: the cats (crew-bots.js) play whole missions as fast as the machine can go, with no network and no browser.
 *
 *   node tools/battles.js                            40 Harrow Gates on each difficulty
 *   node tools/battles.js 100 normal                 100 of them on Normal
 *   node tools/battles.js 40 normal the-vacuum       any other mission. "all" runs every one of them
 *   node tools/battles.js 40 normal harrow-gate idle the same with nobody at any station
 *   node tools/battles.js trace normal red-dot       one run, printed as it goes
 */
const path = require('path');
const S = require(path.join(__dirname, '..', 'server.js'));
const { state, fleet, seats } = S;
const out = (...a) => process.stdout.write(a.join(' ') + '\n');
const ALL = ['harrow-gate', 'can-opener', 'the-vacuum', 'warm-spot', 'red-dot', 'kitten-school'];

function run(id, diff, idle, trace) {
  console.log = () => {};
  state.difficulty = diff;
  seats.all(idle ? 'none' : 'cat');
  S.applyMission(S.missionById(id));
  S.newGame();
  state.mission.status = 'active';
  S.bots.reset();
  let n = 0, stage = -1;
  const mm = state.mission;
  while (mm.status === 'active' && n < 18000) {
    S.simTick(); n++;
    if (trace && (mm.stage !== stage || n % 300 === 0)) {
      stage = mm.stage;
      const c = state.combat, F = fleet.F;
      out(String(Math.round(n / 10)).padStart(4) + 's', F ? F.phase : 'stage ' + mm.stage, 'at', Math.round(state.ship.x), Math.round(state.ship.y), 'spd', state.ship.speed.toFixed(1), 'hull', Math.round(state.hull), 'hackles', Math.round(state.shield), 'foes', c.enemies.length, 'power', Object.values(state.power).join('/'), 'broken', state.tasks.length, 'repairs', mm.stats.repairs);
    }
  }
  const e = mm.end || {};
  return { won: e.result === 'won', outcome: e.outcome || e.result || 'timeout', reason: e.reason, t: n / 10, hull: state.hull, kills: mm.stats.kills, repairs: mm.stats.repairs, hits: mm.stats.hits, ships: e.ships, knocks: e.knocks || 0, dodged: mm.stats.torpsDodged, shot: mm.stats.torpsShot, taken: mm.stats.torpsTaken, off: mm.stats.offlineSeconds };
}
module.exports = { run, S };

if (require.main === module) {
  const [a, diff, which, who] = process.argv.slice(2);
  if (a === 'trace') { const r = run(which || 'harrow-gate', diff || 'normal', who === 'idle', true); out(JSON.stringify(r, null, 1)); process.exit(0); }
  const N = Number(a) || 40, avg = (l, f) => (l.length ? l.reduce((n, r) => n + (f(r) || 0), 0) / l.length : 0);
  for (const id of which === 'all' ? ALL : [which || 'harrow-gate']) for (const d of diff ? diff.split(',') : ['easy', 'normal', 'hard']) {
    const rs = Array.from({ length: N }, () => run(id, d, who === 'idle')), pc = (f) => Math.round(100 * rs.filter(f).length / N), one = (f, p) => avg(rs, f).toFixed(p === undefined ? 1 : p);
    out(`${id.padEnd(13)} ${d.padEnd(6)} win ${String(pc((r) => r.won)).padStart(3)}%  hull lost ${pc((r) => r.reason === 'hull')}%  out of time ${pc((r) => r.reason === 'time' || r.outcome === 'timeout')}%  | ${(avg(rs, (r) => r.t) / 60).toFixed(1)} min  hull ${one((r) => r.hull, 0)}  kills ${one((r) => r.kills)}  hits ${one((r) => r.hits)}  repairs ${one((r) => r.repairs)}  offline ${one((r) => r.off, 0)}s  torps dodged ${one((r) => r.dodged)} swatted ${one((r) => r.shot)} taken ${one((r) => r.taken)}` +
      (id === 'harrow-gate' ? `  | ships ${one((r) => r.ships)}/12  knocked out ${one((r) => r.knocks)}x` : ''));
  }
  process.exit(0);
}
