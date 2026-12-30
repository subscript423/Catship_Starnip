/*
 * Coach panel for the free-play mission (Kitten School). Every station page has an empty
 *   <div class="panel coach" id="coach"></div>
 * somewhere in its layout; MissionUI creates one of these per station and feeds it the same init/state
 * messages. In any other mission the panel stays hidden and nothing here does anything.
 *
 * It shows the current lesson and the tip written for this station's role. Keys (never while typing):
 *   T   hide or show the panel (remembered per browser)
 *   N   bridge only: skip the current lesson
 */
(function () {
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  function create(role, send) {
    var el = document.getElementById('coach');
    if (!el) return { init: function () {}, state: function () {} };
    var info = null, last = null, hidden = false, key = '';
    try { hidden = localStorage.getItem('dogwatch.coach.hidden') === '1'; } catch (e) {}

    function leads(m) { return role === 'bridge' || (!!m && !!m.open && m.open.indexOf('bridge') < 0); }      // with a cat flying, anybody can skip
    function setHidden(h) {
      hidden = h;
      try { localStorage.setItem('dogwatch.coach.hidden', h ? '1' : '0'); } catch (e) {}
      key = '';
      if (last) render(last);
    }

    function render(m) {
      var ms = m.mission, on = !!(info && info.calm && ms.status === 'active');
      var wrap = el.parentNode;
      if (wrap && wrap.classList && wrap.classList.contains('main')) wrap.classList.toggle('coach-on', on);
      document.body.classList.toggle('coaching', on);
      if (!on) { el.style.display = 'none'; key = ''; return; }
      var idx = Math.min(ms.stage, info.stages.length - 1), s = info.stages[idx];
      var k = idx + '|' + hidden + '|' + (ms.paused ? 1 : 0);
      el.style.display = 'flex';
      if (k === key) return;
      key = k;
      var head = s.roam ? 'Free roam' : 'Lesson ' + s.lessonNo + ' of ' + s.lessonTotal + (s.lesson ? '  •  ' + esc(s.lesson) : '');
      var tip = (s.coach && (s.coach[role] || s.coach.all)) || '';
      var keys = 'T ' + (hidden ? 'show' : 'hide') + (leads(m) && idx < info.stages.length - 1 ? '  •  N skip' : '');
      el.classList.toggle('small', hidden);
      el.innerHTML = '<h2><span>' + head + '</span><em class="coach-k">' + keys + '</em></h2>' + (hidden ? '' : '<div class="coach-t">' + esc(tip) + '</div>');
    }

    window.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      var k = e.key.toLowerCase();
      if (info && info.fleet && k === 'n' && leads(last)) { send({ t: 'skip' }); return; }      // fleet battle: "ready", cuts the muster short
      if (!info || !info.calm || !last || last.mission.status !== 'active') return;
      if (k === 't') setHidden(!hidden);
      else if (k === 'n' && leads(last) && !last.mission.paused) send({ t: 'skip' });
    });

    return {
      init: function (mi) { info = mi; key = ''; if (last) render(last); },
      state: function (m) { last = m; if (info) render(m); },
    };
  }

  window.Coach = { create: create };
})();
