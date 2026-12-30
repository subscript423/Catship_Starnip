/*
 * THE LOOK. Loaded first on every page. A look is two files:
 *
 *   looks/<id>.css   fonts, colours and shapes for everything that is HTML
 *   looks/<id>.js    Look.define({...}): colours for the maps and plots (they are canvases, so CSS cannot reach them), the wool
 *                    in the yarn puzzle, and any extra pieces only that look has, like Wardroom's dials
 *
 * To add one: write the two files and add a line to LOOKS below. With more than one in the list the start page shows a picker.
 * The choice is remembered per machine, so every station can have its own. ?look=<id> in the address overrides it.
 *
 *   C('foe')  C('foe', 0.4)   a map colour from the current look, with optional alpha
 *   Look.font(11)             the canvas font at that size
 */
(function () {
  'use strict';
  var LOOKS = [
    { id: 'wardroom', name: 'Wardroom', blurb: 'An old warship: brass, dials and an ink-on-paper chart' }
  ];
  var KEY = 'dogwatch.look', want = (location.search.match(/[?&]look=([\w-]+)/) || [])[1], id;
  try { want = want || localStorage.getItem(KEY); } catch (e) {}
  id = LOOKS.some(function (l) { return l.id === want; }) ? want : LOOKS[0].id;

  var def = { colors: {}, font: 'sans-serif', scale: 1, alpha: 1, wool: [] }, rgb = {}, memo = {};
  function hex(h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }).join(','); }
  function C(name, a) {
    var k = a === undefined ? name : name + '|' + (a = Math.round(Math.max(0, Math.min(1, a * def.alpha)) * 100) / 100);
    if (memo[k]) return memo[k];
    var c = rgb[name] || (rgb[name] = hex(def.colors[name] || '#ff00ff'));
    return (memo[k] = 'rgba(' + c + ',' + (a === undefined ? 1 : a) + ')');
  }
  window.C = C;
  window.Look = {
    list: LOOKS, id: id,
    define: function (d) { for (var k in d) def[k] = d[k]; rgb = {}; memo = {}; },
    get: function (k) { return def[k]; },
    font: function (px, weight) { return (weight ? weight + ' ' : '') + (px * def.scale).toFixed(1) + 'px ' + def.font; },
    set: function (next) { try { localStorage.setItem(KEY, next); } catch (e) {} location.reload(); },
    // extra pieces a look adds to a page once it has been built
    dress: function (page) { if (def.dress) def.dress(page); },
    live: function (page, m) { if (def.live) def.live(page, m); }
  };
  document.documentElement.setAttribute('data-look', id);
  document.documentElement.setAttribute('data-page', (location.pathname.match(/(\w+)\.html/) || [])[1] || 'index');
  // written straight into the page so the first paint already has the right look
  document.write('<link rel="stylesheet" href="looks/' + id + '.css"><script src="looks/' + id + '.js"><\/script>');
})();
