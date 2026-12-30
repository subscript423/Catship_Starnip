/*
 * OUR CREW: the cat on watch at this station, the ship's nameplate, the list of keys, and the cat picker on the briefing screen.
 *
 *   CrewUI.mount(page)       fills the empty .side and .title of a station page
 *   CrewUI.init(m)           from the server's 'init'  (who the cats are)
 *   CrewUI.state(m)          from every 'state'        (who is on watch, and how they are taking it)
 *   CrewUI.picker(m, send)   an element with every cat to choose from; the briefing screen shows it
 *   CrewUI.portrait(st, px)  the cat at a station, as SVG
 *   CrewUI.aboard(on, mood)  everybody at a connected station, for the after-action report
 */
(function () {
  'use strict';
  var N = window.NAMES || { game: '', ship: '' };
  var JOB = { bridge: ['Bridge', 'Pilot'], engineering: ['Engineering', 'Chief engineer'], tactical: ['Tactical', 'Gunner'] };
  var KEYS = {
    bridge: [['A D', 'Turn'], ['W S', 'Speed'], ['X', 'All stop'], ['Z', 'Chart view'], ['H', 'Hand over'], ['P', 'Pause'], ['F', 'Full screen']],
    engineering: [['Q', 'Swipe'], ['E', 'Pounce'], ['R', 'Swat'], ['Tab', 'Next target'], ['H', 'Hand over'], ['P', 'Pause'], ['F', 'Full screen']],
    tactical: [['Q', 'Swipe'], ['E', 'Pounce'], ['R', 'Swat'], ['Tab', 'Next target'], ['C', 'Let go'], ['H', 'Hand over'], ['P', 'Pause'], ['F', 'Full screen']]
  };
  var cats = {}, list = [], crew = {}, page = '', watch = null, shown = '', last = null, seat = '';   // seat: which one the picker is choosing for

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function draw(c, px, mood) { return (Look.get('figure') || Cats.draw)(c.coat, px, mood || Cats.rest(c.role), false, c); }

  function mount(p) {
    page = p;
    document.title = N.game + ': ' + JOB[p][0];
    document.querySelector('.top .title').innerHTML = '<span class="ship">' + esc(N.ship) + '</span><span class="stn">' + JOB[p][0] + '</span>';
    var side = document.querySelector('.side');
    side.innerHTML = '<div class="watch"><div class="fig"></div><b></b><span>' + JOB[p][1] + '</span></div>' +
      '<div class="keys"><h3>Standing orders</h3><dl>' + KEYS[p].map(function (k) { return '<dt>' + k[0] + '</dt><dd>' + k[1] + '</dd>'; }).join('') + '</dl></div>';
    watch = side.firstChild;
    Look.dress(p);
  }

  // How the cat on watch is taking it. Mostly by what is happening to this station's part of the ship.
  function mood(m) {
    var ms = m.mission, c = m.combat, s = m.ship, bad = ['engines', 'sensors', 'weapons', 'shields'].filter(function (k) { return m.systems[k] !== 'ok'; }).length;
    if (ms.paused) return 'asleep';
    if (ms.status === 'won') return 'happy';
    if (ms.status === 'lost') return 'grumpy';
    if (ms.status === 'briefing') return '';
    var inc = c && c.torps.some(function (t) { return t.o === 'e' && Math.hypot(t.x - s.x, t.y - s.y) < 130; });
    if (inc || m.hull < 25 || (m.fleet && m.fleet.big && m.fleet.big.gun && m.fleet.big.gun.us)) return 'scared';
    if (page === 'engineering' && bad) return 'wild';
    if (c && c.enemies.length) return 'angry';
    if (bad) return 'grumpy';
    return '';
  }
  function init(m) {
    list = m.cats || []; cats = {};
    list.forEach(function (c) { cats[c.key] = c; });
    shown = '';
  }
  function state(m) {
    last = m; crew = m.crew || crew;
    var c = cats[crew[page]];
    if (watch && c) {
      var mo = mood(m), k = c.key + '|' + mo;
      if (k !== shown) { shown = k; watch.firstChild.innerHTML = draw(c, 150, mo); watch.children[1].textContent = c.name; }
    }
    Look.live(page, m);
  }
  function portrait(st, px, mood) { var c = cats[crew[st]]; return c ? draw(c, px, mood) : ''; }
  // everybody who was aboard, for the report
  function aboard(on, mood) {
    return '<div class="aboard">' + Object.keys(JOB).filter(function (st) { return on.indexOf(st) >= 0 && cats[crew[st]]; }).map(function (st) { return '<div>' + portrait(st, 130, mood) + '<b>' + esc(cats[crew[st]].name) + '</b><span>' + JOB[st][1] + '</span></div>'; }).join('') + '</div>';
  }

  // the picker: every cat, who has them already, and a click to take one
  // (in a fleet battle it also says which ship each captain has)
  function picking(m) { return seat && seat !== page && m.seats && m.seats[seat] !== 'player' ? seat : page; }
  function picker(m, send, fleet) {
    var st = picking(m), el = document.createElement('div'), mine = (m.crew || {})[st], on = m.stations || [], by = {}, ship = {};
    if (fleet) fleet.roster.forEach(function (r) { ship[r.cap] = r.name; });
    el.className = 'picker';
    Object.keys(m.crew || {}).forEach(function (st) { if (on.indexOf(st) >= 0) by[m.crew[st]] = st; });
    list.forEach(function (c) {
      var b = document.createElement('button'), who = by[c.key];
      b.className = 'pc' + (c.key === mine ? ' on' : who ? ' taken' : ''); b.setAttribute('data-cat', c.key);
      b.innerHTML = draw(c, 52) + '<b>' + esc(c.name) + '</b><span>' + (c.key === mine ? (st === page ? 'you' : 'here') : who ? JOB[who][1].toLowerCase().replace('chief ', '') : ship[c.name] ? esc(ship[c.name]) : '&nbsp;') + '</span>';
      b.title = c.key === mine ? c.name + ' is on watch at ' + JOB[st][0].toLowerCase() : who ? 'Swap: ' + c.name + ' comes here, ' + (cats[mine] ? cats[mine].name : 'your cat') + ' goes there' : 'Put ' + c.name + ' on watch here';
      b.onclick = function () { send({ t: 'crew', cat: c.key, st: st }); };
      el.appendChild(b);
    });
    return el;
  }

  window.CrewUI = { cat: function (st) { return cats[crew[st]] || null; }, byKey: function (k) { return cats[k] || null; }, picking: picking, pickFor: function (st) { seat = st; }, draw: draw, mount: mount, init: init, state: state, picker: picker, portrait: portrait, aboard: aboard, name: function (st) { return cats[crew[st]] ? cats[crew[st]].name : ''; }, job: JOB };
})();
