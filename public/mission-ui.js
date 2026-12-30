/*
 * Briefing / pause / victory / defeat screens, shared by every station.
 *
 *   var mui = MissionUI.create('bridge', function (msg) { net.send(msg); });
 *   handlers:  init(m) { mui.init(m); }   state(m) { mui.state(m); }
 *
 * The overlay covers the whole screen whenever the mission is not running. It also adds a
 * Pause/Resume button to the top bar and a P hotkey. Only the bridge gets the launch,
 * difficulty and fly-again controls; anyone can pause and resume.
 */
(function () {
  function fmt(s) {
    s = Math.max(0, Math.round(s));
    return ('0' + Math.floor(s / 60)).slice(-2) + ':' + ('0' + (s % 60)).slice(-2);
  }
  // What a station's clock shows: time left on a timed mission, time spent (no limit) on free play.
  function clockText(ms) {
    return ms.timeLeft === null || ms.timeLeft === undefined ? '+' + fmt(ms.elapsed || 0) : fmt(ms.timeLeft);
  }
  function clockLow(ms, secs) {
    return ms.status === 'active' && typeof ms.timeLeft === 'number' && ms.timeLeft <= secs;
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function tones(list, wave, vol) {
    if (!window.Sound) return;
    list.forEach(function (f, i) { window.Sound.tone(f, 0.28, i * 0.17, wave, vol); });
  }

  function create(role, send) {
    var info = null, prevStatus = null, sig = '', lastState = null;
    // The bridge speaks for everybody. With no bridge open (a cat is flying), any station can pick the mission and cast off.
    function leads(m) { return !(m.show && m.show.on) && (role === 'bridge' || (!!m.open && m.open.indexOf('bridge') < 0)); }
    var SEATS = [['bridge', 'Bridge'], ['engineering', 'Engineering'], ['tactical', 'Tactical']];
    if (window.Music) window.Music.attach(role);      // music button + scheduler; it sits left of Pause in the top bar
    var coach = window.Coach ? window.Coach.create(role, send) : null;   // lesson tips, free play only

    var root = document.createElement('div');
    root.className = 'mo';
    root.innerHTML = '<div class="mo-card"></div>';
    document.body.appendChild(root);
    var card = root.firstChild;

    // Pause / Resume button in the top bar, left of the link indicator
    var pauseBtn = document.createElement('button');
    pauseBtn.className = 'pill-btn';
    pauseBtn.textContent = 'Pause';
    pauseBtn.style.display = 'none';
    var top = document.querySelector('.top');
    if (top) top.insertBefore(pauseBtn, top.querySelector('.pill-status'));
    var stopBtn = document.createElement('button');            // while the cats play by themselves
    stopBtn.className = 'pill-btn'; stopBtn.textContent = 'Stop the show'; stopBtn.style.display = 'none';
    stopBtn.onclick = function () { stopBtn.blur(); send({ t: 'show', on: false }); };
    if (top) top.insertBefore(stopBtn, pauseBtn);

    function togglePause() {
      if (!lastState || lastState.mission.status !== 'active') return;
      send({ t: 'pause', paused: !lastState.mission.paused });
    }
    pauseBtn.onclick = function () { togglePause(); pauseBtn.blur(); };   // blur: Space must not re-press it

    function row(k, v, cls) {
      return '<span class="k">' + k + '</span><span class="v' + (cls ? ' ' + cls : '') + '">' + v + '</span>';
    }
    // Who has each seat. At the briefing you can change it: a cat on its own, or nobody. Click a cat's name to put a different one there.
    function roster(m, edit) {
      var open = m.open || [], seats = m.seats || {}, sel = edit && window.CrewUI ? CrewUI.picking(m) : '';
      return SEATS.map(function (s) {
        var st = s[0], h = seats[st], nm = (window.CrewUI && esc(CrewUI.name(st))) || 'ready', here = open.indexOf(st) >= 0, v, b = '';
        if (h === 'none') v = st === 'tactical' ? 'empty: engineering has the claws' : 'empty';
        else if (h === 'cat') v = (edit ? '<button class="who' + (sel === st ? ' on' : '') + '" data-pick="' + st + '" title="Put a different cat here">' + nm + '</button>' : nm) + ', unsupervised';
        else v = (edit && st === role ? '<button class="who' + (sel === st ? ' on' : '') + '" data-pick="' + st + '">' + nm + '</button>' : nm) + (st === role ? ', you' : ', a player');
        if (edit) b = '<button class="mini" data-seat="' + st + '">' + (h === 'cat' ? (here ? 'Player instead' : 'Leave empty') : here ? 'Let a cat do it' : 'Put a cat on it') + '</button>';
        return row(s[1], '<span>' + v + '</span>' + b, h === 'none' ? (st === 'tactical' ? '' : 'warn') : 'good');
      }).join('');
    }

    function renderBriefing(m) {
      var on = m.stations || [];
      var isBridge = leads(m), sh = m.show || {};
      var orders = info.stages.map(function (s, i) {
        var sec = s.locate ? 'search' : s.roam ? 'free' : s.kind === 'fleet' ? s.where : s.kind === 'combat' ? (info.calm ? 'drill' : 'the Pack') : (s.kind === 'power' || s.kind === 'drill') ? 'engineering' : s.sectorLabel;
        return '<li><span class="n">' + (i + 1) + '</span><span>' + (s.lesson && !s.roam ? '<b>' + esc(s.lesson) + ':</b> ' : '') + esc(s.title) + '</span><span class="sec">' + esc(sec) + '</span></li>';
      }).join('');

      var cur = m.mission.difficulty, diffs = info.difficulties, dc = diffs[cur];
      var segs = Object.keys(diffs).map(function (k) {
        var on_ = k === cur ? ' on' : '';
        return isBridge
          ? '<button class="seg' + on_ + '" data-diff="' + k + '">' + esc(diffs[k].label) + '</button>'
          : '<span class="seg' + on_ + '">' + esc(diffs[k].label) + '</span>';
      }).join('');

      // mission picker: the captain chooses on the bridge, everybody else sees which one was picked
      var chips = (info.missions || []).map(function (mi) {
        var on_ = mi.id === info.id ? ' on' : '';
        var inner = '<b>' + esc(mi.name) + '</b><span>' + esc(mi.tagline) + '</span><i>' + (mi.untimed ? 'no time limit' : mi.minutes + ' min') + '  \u2022  ' + esc((mi.tags || []).join(', ')) + '</i>';
        return isBridge ? '<button class="chip' + on_ + '" data-mission="' + mi.id + '">' + inner + '</button>' : '<div class="chip' + on_ + '">' + inner + '</div>';
      }).join('');
      var hasFight = info.stages.some(function (s) { return s.kind === 'combat'; });
      var action;
      if (sh.on) {
        action = '<span class="mo-hint" data-count="The cats cast off in "></span><button class="btn c2" id="moStop">Stop the show</button>';
      } else if (isBridge) {
        action = '<button class="btn go" id="moGo">Cast off</button><button class="btn c2" id="moShow" title="A cat at every station. Sit back and watch">Let the cats fly</button><span class="mo-hint">Enter casts off</span>' +
          (m.seats && m.seats.engineering === 'none' ? '<span class="mo-hint warn">Nobody will be in engineering. Nothing will break, and nothing will get fixed.</span>' : '') + '<span class="mo-hint warn" data-auto="1"></span>';
      } else {
        action = '<span class="mo-hint">Stand by. The captain starts the mission from the bridge.</span><button class="btn c2" id="moShow">Let the cats fly</button><span class="mo-hint warn" data-auto="1"></span>';
      }
      card.className = 'mo-card';
      card.innerHTML =
                (chips ? '<div class="chips' + ((info.missions || []).length > 5 ? ' tight' : '') + '" style="--cols:' + Math.min(6, (info.missions || []).length || 4) + '">' + chips + '</div>' : '') +
        '<h1 class="mo-title">' + esc(info.name) + '</h1>' +
        '<p class="mo-text"' + (info.fleet ? ' style="max-width:none"' : '') + '>' + esc(info.briefing) + '</p>' +
        '<div class="mo-cols">' +
          '<div><h3>Orders</h3><ol class="mo-list">' + orders + '</ol></div>' +
          '<div><h3>On watch</h3><div class="readouts seats">' + roster(m, !sh.on) +
            row('Time limit', info.untimed ? 'none' : fmt(info.seconds), info.untimed ? 'good' : '') +
          '</div>' +
          (info.calm
            ? '<div class="mo-hint" style="margin-top:12px">Free play: nothing can damage the ship, repairs have no deadline, and there is no score to chase. ' + (isBridge ? 'Press N during a lesson to skip it.' : 'The captain can skip any lesson.') + '</div>'
            : '<h3 style="margin-top:12px">Difficulty' + (isBridge ? '' : ' (captain’s choice)') + '</h3>' +
              '<div class="segs">' + segs + '</div>' +
              '<div class="mo-hint" style="margin-top:6px">' + (info.fleet ? { easy: 'One of them on us at a time. The fleet should hold.', normal: 'An even fight. The fleet can lose it.', hard: 'Bad odds. Getting people home counts as a good day.' }[cur] + ' ' + dc.deadline + 's to repair.' : 'A hit every ' + dc.interval[0] + '-' + dc.interval[1] + 's, ' + dc.deadline + 's to repair.') + (info.fleet ? '' : hasFight ? ' Torpedoes: ' + dc.torpDmg + ' damage, ' + (dc.salvo > 1 ? 'a salvo of ' + dc.salvo : 'one') + ' every ' + dc.torpEvery[0] + '-' + dc.torpEvery[1] + 's.' : '') + '</div>') +
          '</div>' +
        '</div>' +
        '<div class="mo-pick"' + (sh.on ? ' style="display:none"' : '') + '><h3>' + (window.CrewUI && CrewUI.picking(m) !== role ? 'Who has ' + { bridge: 'the bridge', engineering: 'engineering', tactical: 'the claws' }[CrewUI.picking(m)] + '?' : 'Who is on watch here?') + '</h3></div>' +
        '<div class="mo-actions">' + action + '</div>';
      if (window.CrewUI) card.querySelector('.mo-pick').appendChild(CrewUI.picker(m, send, info.fleet));
    }

    function renderPaused(m) {
      var by = m.mission.pausedBy || '', on = m.stations || [];
      var link = by.indexOf('link:') === 0, who = link ? by.slice(5) : by;
      var text = link
        ? 'Lost contact with ' + who + '. Check that machine is awake and on the network, then resume.'
        : cap(who || 'someone') + ' called a pause. The ship, the clock and everything on its way to hit us are frozen until you resume.';
      var waiting = link && on.indexOf(who) < 0;
      card.className = 'mo-card paused';
      card.innerHTML =
        '<h1 class="mo-title">Nap time</h1>' +
        '<p class="mo-text">' + esc(text) + '</p>' +
        '<div class="mo-cols one"><div><h3>On watch</h3><div class="readouts">' + roster(m) + '</div></div></div>' +
        '<div class="mo-actions"><button class="btn" id="moGo">Resume</button><span class="mo-hint">or press P</span>' +
          (waiting ? '<span class="mo-hint warn">Waiting for ' + esc(who) + ' to come back.</span>' : '') +
        '</div>';
    }

    function renderEnd(m) {
      var e = m.mission.end;
      var won = e.result === 'won';
      var title = won ? e.grade : (e.reason === 'hull' ? NAMES.ship + ' is lost' : 'Out of time');
      var out = info.outro || {};
      var text = won
        ? (out.won || 'Mission accomplished.')
        : (e.reason === 'hull'
          ? (out.hull || 'The hull gave out with systems still offline. Faster repairs would have saved her.')
          : (out.time || 'Out of time. ' + NAMES.hq + ' has called us in.'));
      var sh = m.show || {}, action = sh.on
        ? '<button class="btn" id="moGo">Our turn</button><span class="mo-hint" data-count="The cats have the next one in "></span><button class="btn c2" id="moStop">Stop the show</button>'
        : leads(m)
        ? '<button class="btn" id="moGo">Fly again</button><span class="mo-hint">or press Enter</span><span class="mo-hint warn" data-auto="1"></span>'
        : '<span class="mo-hint">Waiting for the captain to reset the mission.</span>';
      card.className = 'mo-card ' + (won ? 'won' : 'lost');
      if (e.fleet) {                                    // a fleet battle: the whole line is on the report, and we are one row of it
        if (e.outcome === 'retreat' && e.ships > 4) card.className = 'mo-card won';
        card.innerHTML =
          '<div class="mo-kicker">' + esc(info.name) + '  \u2022  ' + (won ? 'the line held' : 'the line broke') + '  \u2022  ' + fmt(e.elapsed) + '</div>' +
          '<h1 class="mo-title">' + esc(e.title) + '</h1><p class="mo-text" style="max-width:none">' + esc(e.text) + '</p>' +
          '<div class="mo-cols"><div><h3>The fleet</h3>' + FleetUI.report(e) + '</div><div><h3>The count</h3><div class="readouts">' +
            row('Ships home', e.ships + ' of ' + e.shipsTotal, e.ships > 6 ? 'good' : 'warn') + row('Crew home', e.crewHome + ' of ' + e.crewTotal, e.crewHome / e.crewTotal > 0.7 ? 'good' : 'warn') +
            row('Pods picked up by us', e.podsUs + (e.crewUs ? ' (' + e.crewUs + ' cats)' : ''), e.podsUs ? 'good' : '') + row('Pods picked up by others', e.podsFleet) +
            row('Orders carried out', e.orders + ' of ' + e.ordersGiven) + row('Our kills', e.kills) + row('Torpedoes dodged / swatted', e.dodged + ' / ' + e.shot + ' of ' + e.enemyTorps) +
            row('Repairs completed', e.repairs) + (e.knocks ? row('Knocked out and back up', e.knocks + (e.knocks === 1 ? ' time' : ' times'), 'warn') : '') + row('Difficulty', esc(cap(e.difficulty))) +
          '</div></div></div><div class="mo-actions">' + action + '</div>';
        return;
      }
      card.innerHTML =
        '<div class="mo-kicker">' + (won ? (e.calm ? 'Free play' : 'Mission complete') : 'Mission failed') + '</div>' +
        '<h1 class="mo-title">' + esc(title) + '</h1>' +
        '<p class="mo-text">' + esc(text) + '</p>' +
        '<div class="mo-cols">' +
          '<div><h3>After-action report</h3><div class="readouts">' +
            row('Mission', esc(e.mission || info.name)) +
            (e.calm ? '' : row('Difficulty', esc(cap(e.difficulty || 'normal')))) +
            row('Objectives completed', e.objectives + ' of ' + info.stages.length) +
            row(e.calm ? 'Time aboard' : 'Time elapsed', fmt(e.elapsed)) +
            (e.calm ? '' : row('Hull', e.hull + '%', e.hull < 40 ? 'warn' : '')) +
            (e.calm ? '' : row('Hits taken', e.hits)) +
            row(e.calm ? 'Practice repairs completed' : 'Repairs completed', e.repairs) +
            (e.calm && e.scans ? row('Scans completed', e.scans) : '') +
            ((e.kills || e.enemyTorps) ? row(e.calm ? 'Toys destroyed' : 'Pack ships destroyed', e.kills, e.kills ? 'good' : 'warn') : '') +
            (e.enemyTorps ? row(e.calm ? 'Practice torpedoes dodged / swatted' : 'Torpedoes dodged / swatted', e.dodged + ' / ' + e.shot + ' of ' + e.enemyTorps) : '') +
            (e.calm ? '' : row('Seconds with something offline', e.offlineSeconds + 's', e.offlineSeconds > 0 ? 'warn' : 'good')) +
          '</div></div>' +
          '<div><h3>' + (won ? 'Well done, all of you' : e.reason === 'hull' ? 'Everybody got out' : 'Next time') + '</h3>' + (window.CrewUI ? CrewUI.aboard(m.stations || [], won ? 'happy' : 'grumpy') : '') + '</div>' +
        '</div>' +
        '<div class="mo-actions">' + action + '</div>';
    }

    function render(m) {
      var ms = m.mission;
      if (ms.status === 'briefing') renderBriefing(m);
      else if (ms.status === 'active') renderPaused(m);   // only reached while paused
      else renderEnd(m);

      var go = card.querySelector('#moGo');
      if (go) {
        go.onclick = function () {
          if (ms.status === 'briefing') send({ t: 'start' });
          else if (ms.status === 'active') send({ t: 'pause', paused: false });
          else send({ t: 'restart' });
        };
      }
      var show = card.querySelector('#moShow'), stop = card.querySelector('#moStop');
      if (show) show.onclick = function () { send({ t: 'show', on: true }); };
      if (stop) stop.onclick = function () { send({ t: 'show', on: false }); };
      Array.prototype.forEach.call(card.querySelectorAll('[data-seat]'), function (b) {
        b.onclick = function () { send({ t: 'seat', do: 'toggle', st: b.getAttribute('data-seat') }); };
      });
      Array.prototype.forEach.call(card.querySelectorAll('[data-pick]'), function (b) {
        b.onclick = function () { CrewUI.pickFor(b.getAttribute('data-pick')); sig = ''; api.state(lastState); };
      });
      Array.prototype.forEach.call(card.querySelectorAll('[data-mission]'), function (b) {
        b.onclick = function () { send({ t: 'mission', id: b.getAttribute('data-mission') }); };
      });
      Array.prototype.forEach.call(card.querySelectorAll('[data-diff]'), function (b) {
        b.onclick = function () { send({ t: 'difficulty', value: b.getAttribute('data-diff') }); };
      });
    }

    window.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'p' || e.key === 'P') { togglePause(); return; }
      if (e.key === 'Enter' && lastState && leads(lastState) && root.classList.contains('show') && tag !== 'BUTTON') {
        var go = card.querySelector('#moGo');
        if (go) go.click();
      }
    });

    // the numbers that count down on their own, without redrawing the card
    function counts(m) {
      var sh = m.show || {}, c = card.querySelector('[data-count]'), a = card.querySelector('[data-auto]');
      if (c) c.textContent = sh.t === null || sh.t === undefined ? 'Whenever you are ready.' : c.getAttribute('data-count') + sh.t;
      if (a) a.textContent = sh.auto === null || sh.auto === undefined ? '' : 'Anybody? The cats cast off without you in ' + sh.auto;
    }
    var api = {
      init: function (m) { info = m.mission; sig = ''; if (window.Music) window.Music.init(m.mission); if (coach) coach.init(m.mission); },   // new init (first connect or restart): redraw on the next state
      state: function (m) {
        if (!info) return;
        lastState = m;
        if (coach) coach.state(m);
        var ms = m.mission, status = ms.status;
        if (window.Music) window.Music.state(m);
        var scored = window.Music && window.Music.active();     // the music has its own victory and defeat stingers
        if (!scored && prevStatus === 'active' && status === 'won') tones([523, 659, 784, 1047], 'sine', 0.11);
        else if (!scored && prevStatus === 'active' && status === 'lost') tones([330, 262, 196], 'sawtooth', 0.09);
        prevStatus = status;

        pauseBtn.style.display = status === 'active' ? '' : 'none';
        pauseBtn.textContent = ms.paused ? 'Resume' : 'Pause';
        stopBtn.style.display = status === 'active' && m.show && m.show.on ? '' : 'none';

        if (status === 'active' && !ms.paused) {
          root.classList.remove('show');
          sig = '';
          return;
        }
        var key = status + '|' + (status === 'active' ? ms.pausedBy : '') + '|' + (m.stations || []).join(',') +
                  '|' + (status === 'briefing' ? ms.difficulty + JSON.stringify(m.crew || 0) : '') + '|' + (m.open || []).join(',') + SEATS.map(function (s) { return m.seats ? m.seats[s[0]] : ''; }).join() + !!(m.show && m.show.on);
        root.classList.add('show');
        if (key !== sig) { sig = key; render(m); }
        counts(m);
      }
    };
    return api;
  }

  window.MissionUI = { create: create, fmt: fmt, clockText: clockText, clockLow: clockLow };
})();
