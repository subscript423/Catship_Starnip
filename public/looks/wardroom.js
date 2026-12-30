/* WARDROOM: an old warship at night. Map colours are ink on paper, so everything is dark on light. */
(function () {
  'use strict';
  Look.define({
    font: '"Saira Condensed", "DejaVu Sans Condensed", "Liberation Sans Narrow", Arial, sans-serif', scale: 1.14, alpha: 1.45,
    colors: {
      bg: '#1b231f', chart: '#e6dbbd', fog: '#b3a582', star: '#4a4230', grid: '#776a4a', dim: '#8c7f63', strong: '#4a3a22',
      us: '#17130c', info: '#1f5673', ally: '#27627f', allyL: '#23485c', flag: '#8a6510', hurt: '#9a6a2c', tender: '#2f6b45', hosp: '#fffaf0', cross: '#b3321f', crossD: '#e6dbbd',
      foe: '#a92a1c', foe2: '#b5563c', hot: '#c22d18', hotL: '#a3200f', hound: '#a92a1c', houndL: '#8a1f12', terrier: '#c4542c', terrierL: '#93370f', mastiff: '#7a2436', mastiffL: '#6d1f2b', drone: '#0f6e63', droneL: '#0b5a51',
      gen: '#0f6e63', genL: '#0b5a51', turret: '#9a4a1a', turretL: '#7d3a10', core: '#c9861a', bighull: '#8f3a33', wreck: '#7a4a2a',
      order: '#8a5a00', pod: '#8a5a00', planet: '#3d7a52', gate: '#0f6e63', neb: '#8a6f3c', neb2: '#4f6f7a', soft: '#7d6a92', barbg: '#cbbd97', blast: '#d2691e', blastL: '#e8963a'
    },
    wool: [['#c2602f', 'Rust'], ['#dba43c', 'Mustard'], ['#ece2c8', 'Cream'], ['#6d9cbb', 'Slate'], ['#8aa35c', 'Moss']],
    dot: '#e8402a',
    dress: function (page) {
      if (page !== 'bridge') return;
      var ro = document.getElementById('navOut'); if (!ro) return;
      var d = document.createElement('div'); d.className = 'dials';
      d.innerHTML = dial('dSpd', 'Speed', 16) + dial('dHul', 'Hull', 100, 0.25) + dial('dShd', 'Hackles', 60, 0.25);
      ro.parentNode.insertBefore(d, ro);
    },
    live: function (page, m) {
      if (page !== 'bridge') return;
      needle('dSpd', m.ship.speed / 16); needle('dHul', m.hull / 100); needle('dShd', m.shield / 60);
    }
  });
  function at(deg, r) { var a = deg * Math.PI / 180; return (50 + Math.cos(a) * r).toFixed(1) + ' ' + (50 + Math.sin(a) * r).toFixed(1); }
  function dial(id, label, max, red) {          // 270 degrees of enamel, with a red sector at the low end when low is bad
    var t = '', i;
    for (i = 0; i <= 20; i++) {
      var a = -225 + i * 13.5, big = i % 5 === 0;
      t += '<path d="M' + at(a, big ? 34 : 37) + ' L' + at(a, 41) + '" stroke="#2a2418" stroke-width="' + (big ? 1.8 : 0.8) + '"/>';
      if (big) { var p = at(a, 26.5).split(' '); t += '<text x="' + p[0] + '" y="' + (Number(p[1]) + 3).toFixed(1) + '">' + Math.round(max * i / 20) + '</text>'; }
    }
    return '<div class="dial" id="' + id + '"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="49" class="bez"/><circle cx="50" cy="50" r="44" class="face"/>' +
      (red ? '<path d="M' + at(-225, 39) + ' A39 39 0 0 1 ' + at(-225 + 270 * red, 39) + '" stroke="#b3321f" stroke-width="5" fill="none"/>' : '') + t +
      '<g class="ndl"><path d="M48.6 58 L50 13 L51.4 58 Z"/><circle cx="50" cy="50" r="4"/></g><text class="lab" x="50" y="78">' + label + '</text></svg></div>';
  }
  function needle(id, k) { var e = document.getElementById(id); if (e) e.querySelector('.ndl').style.transform = 'rotate(' + (-135 + 270 * Math.max(0, Math.min(1, k))).toFixed(1) + 'deg)'; }
})();
