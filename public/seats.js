/*
 * WHO HAS THIS STATION: you, or a cat on its own. See crew-seats.js on the server.
 *
 *   Seats.mount(page, send, where)   where(m) says what on this page the paw should reach for, given a 'paw' message
 *   Seats.init(m) / Seats.state(m)   the server's messages
 *   Seats.handlers                   { paw, crewsay } to merge into the page's message handlers
 *   Seats.cat(st)                    true while a cat is running that station by itself
 *   Seats.arm()                      this page's paw (see paws.js), for the repair puzzles
 *
 * Touch a control and it is yours. H hands it back.
 */
(function () {
  'use strict';
  var DOES = { bridge: 'is flying', engineering: 'is fixing things', tactical: 'has the claws' };
  var KEYS = { bridge: ['a', 'd', 'w', 's', 'x', ' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'], engineering: ['q', 'e', 'r', 'c', 'tab', '1', '2', '3', '4', ' '], tactical: ['q', 'e', 'r', 'c', 'tab'] };
  var page = '', send = null, where = null, last = null, hold = {}, arm = null, btn = null, note = null, stn = null, shown = '', lastPing = 0, mineUntil = 0;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function flying() { return !!last && last.mission.status === 'active' && !last.mission.paused; }
  function cat(st) { return hold[st || page] === 'cat'; }
  function name(st) { return window.CrewUI ? CrewUI.name(st || page) : ''; }

  function take() {
    if (!cat() || !flying()) return;
    send({ t: 'seat', do: 'take' });
    hold[page] = 'player'; mineUntil = performance.now() + 600;       // do not wait for the server to say so: the next key press should count
    if (arm) arm.drop();
    paint();
  }
  function give() { if (hold[page] === 'player' && flying()) send({ t: 'seat', do: 'give' }); }

  function mount(p, s, w) {
    page = p; send = s; where = w;
    stn = document.querySelector('.top .stn');
    var wt = document.querySelector('.watch');
    btn = document.createElement('button'); btn.className = 'btn swap'; btn.style.display = 'none';
    btn.onclick = function () { btn.blur(); if (cat()) take(); else give(); };
    if (wt) wt.appendChild(btn);
    note = document.createElement('div'); note.className = 'stillhere'; document.body.appendChild(note);
    arm = Paws.arm(document.body, function () { return coat(page); });

    // a hand on any control takes the seat
    document.addEventListener('pointerdown', function (e) {
      if (!e.isTrusted || !cat() || !flying() || !e.target.closest) return;
      if (e.target.closest('.main') && e.target.closest('button, input, canvas, #puzzle, .dc-body')) take();
    }, true);
    window.addEventListener('keydown', function (e) {
      if (!e.isTrusted || e.ctrlKey || e.metaKey || e.altKey || !flying()) return;
      var k = e.key.toLowerCase();
      if (k === 'h' && !e.repeat) { if (cat()) take(); else give(); }
      else if (cat() && KEYS[page].indexOf(k) >= 0) take();
    }, true);
    ping(s);
  }
  // tell the server somebody is here: it decides who is manning what, and when the show may start by itself
  function ping(s) {
    ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'input'].forEach(function (ev) {
      window.addEventListener(ev, function (e) {
        var n = Date.now();
        if (e.isTrusted === false || n - lastPing < 2000) return;
        lastPing = n; s({ t: 'active' });
      }, { passive: true, capture: true });
    });
  }

  function coat(st) { var c = CrewUI.cat(st); if (!c) return null; var o = {}; for (var k in c.coat) o[k] = c.coat[k]; o.socks = c.key === 'sock'; return o; }

  function paint() {
    if (!stn || !last) return;
    var act = last.mission.status === 'active', c = cat(), left = last.seats && last.seats.leave && last.seats.leave[page], who = name(), key = [act, c, left, who].join('|');
    if (key === shown) return;
    shown = key;
    if (!stn._name) stn._name = stn.textContent;
    document.body.classList.toggle('cat-on', act && c);
    stn.innerHTML = act && c ? '<b>' + esc(who) + ' ' + DOES[page] + '.</b><span class="tip"> Touch a control to take over</span>' : esc(stn._name);
    btn.style.display = act ? '' : 'none';
    btn.textContent = c ? 'Take over' : 'Hand over';
    btn.title = c ? 'Take this station from ' + who + ' (H)' : 'Let ' + who + ' run this station (H)';
    note.className = 'stillhere' + (left !== undefined && left !== false && act ? ' on' : '');
    if (left !== undefined) note.textContent = 'Still there? ' + who + ' takes over in ' + left;
  }
  function state(m) {
    last = m;
    if (m.seats) for (var k in DOES) if (!(k === page && performance.now() < mineUntil)) hold[k] = m.seats[k];
    if (arm && (!cat() || !flying())) arm.home();
    paint();
  }

  var handlers = {
    paw: function (m) {
      if (!cat() || !where || document.hidden) return;
      var w = where(m);
      if (!w) return;
      if (m.k === 'power') { if (m.end) arm.home(); else arm.hold(w, true); } else arm.slap(w);
    },
    crewsay: function (m) {
      var c = CrewUI.byKey(m.cat);
      if (c) FleetUI.crewLine(c, m);
    }
  };

  window.Seats = { mount: mount, ping: ping, init: function () { shown = ''; }, state: state, handlers: handlers, cat: cat, coat: coat, arm: function () { return arm; }, name: name };
})();
