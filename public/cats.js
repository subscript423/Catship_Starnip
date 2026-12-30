/*
 * THE CATS. Draws every portrait in the game as SVG: the captains on the radio, whoever is on watch at each station, the picker.
 *
 *   Cats.draw(coat, px, mood, admiral)    coat is { fur, patt, long, eyes, size }, see fleet-crew.js
 *   Cats.rest(role)                       the face a cat makes when nothing is going on
 *
 * Moods: calm bored kind happy wild angry grumpy scared asleep
 */
(function () {
  'use strict';
  function shade(hex, k) {            // k > 0 lighter, k < 0 darker
    var n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(function (v) { return Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)); });
    return 'rgb(' + c.join(',') + ')';
  }
  var uid = 0;
  function cat(coat, px, mood, admiral) {
    var id = 'c' + (++uid), f = coat.fur, dark = shade(f, -0.38), lite = shade(f, 0.2), rim = shade(f, 0.34), s = coat.size || 1, body = '', head, i;
    var white = '#f1eee8', ear = '#c98a92', lid = { asleep: 1, bored: 0.42, angry: 0.3, calm: 0.2, wild: 0, happy: 0.12, scared: 0, grumpy: 0.36, kind: 0.26 }[mood || 'calm'];
    var slant = { asleep: 2, angry: 9, grumpy: 7, bored: 0, scared: -7, happy: -4, wild: -2, kind: -5, calm: 0 }[mood || 'calm'], pupil = { asleep: 1, wild: 5.4, scared: 6.6, happy: 4.6, bored: 2.2, angry: 1.7, grumpy: 1.9, kind: 3.8, calm: 3 }[mood || 'calm'];
    var hx = 'M18 52 C17 33 32 23 50 23 C68 23 83 33 82 52 C81 69 67 79 50 79 C33 79 19 69 18 52 Z';
    // ears, with tufts for the fluffy ones
    var ears = '<path d="M22 41 L17 9 Q19 6 23 9 L45 27 Z" fill="' + f + '" stroke="' + rim + '" stroke-width="0.8"/><path d="M78 41 L83 9 Q81 6 77 9 L55 27 Z" fill="' + f + '" stroke="' + rim + '" stroke-width="0.8"/>' +
      '<path d="M25 35 L21.5 15 L37 28 Z" fill="' + ear + '" opacity=".8"/><path d="M75 35 L78.5 15 L63 28 Z" fill="' + ear + '" opacity=".8"/>';
    if (coat.long) ears += '<path d="M24 34 L25 19 L28 31 L31 22 L33 31 Z M76 34 L75 19 L72 31 L69 22 L67 31 Z" fill="' + lite + '" opacity=".85"/>';
    // cheeks
    var ruff = coat.long ? '<path d="M19 45 L6 53 L14 56 L4 65 L15 66 L8 77 L20 74 L18 86 L30 79 L34 90 L43 81 L50 92 L57 81 L66 90 L70 79 L82 86 L80 74 L92 77 L85 66 L96 65 L86 56 L94 53 L81 45 Z" fill="' + (coat.patt === 'tux' ? shade(f, 0.12) : lite) + '"/>' : '';
    // coat
    var m = '';
    if (coat.patt === 'tabby') {
      m += '<g stroke="' + dark + '" stroke-width="3.1" stroke-linecap="round" fill="none"><path d="M39 27 L41.5 38"/><path d="M50 24 L50 37"/><path d="M61 27 L58.5 38"/><path d="M45 25.5 L46 34"/><path d="M55 25.5 L54 34"/><path d="M19 50 L31 53"/><path d="M20 59 L32 59.5"/><path d="M81 50 L69 53"/><path d="M80 59 L68 59.5"/></g><ellipse cx="50" cy="67" rx="15" ry="10.5" fill="' + shade(f, 0.45) + '" opacity=".75"/>';
    } else if (coat.patt === 'tux') {
      m += '<path d="M50 41 C47 52 32 55 32 67 C32 77 42 82 50 82 C58 82 68 77 68 67 C68 55 53 52 50 41 Z" fill="' + white + '"/>';
    } else if (coat.patt === 'tortie') {
      m += '<path d="M50 20 L50 58 C40 60 34 54 28 58 L10 60 L10 20 Z" fill="#c8702c"/><path d="M58 62 C68 56 76 62 86 58 L86 84 L60 84 Z" fill="#c8702c"/><path d="M36 30 C42 26 48 34 44 40 C40 45 32 38 36 30 Z M66 33 C72 32 74 42 68 44 C62 44 62 35 66 33 Z M24 64 C31 62 34 70 28 74 Z" fill="' + shade(f, -0.2) + '"/><path d="M62 28 C66 26 70 30 67 33 Z M30 47 L36 50 L29 52 Z" fill="#e6b27a"/><path d="M43 66 C46 60 54 60 57 66 L55 80 L45 80 Z" fill="#e9dccb" opacity=".85"/>';
    } else m += '<ellipse cx="50" cy="34" rx="22" ry="9" fill="' + lite + '" opacity=".22"/><ellipse cx="50" cy="67" rx="14" ry="10" fill="' + lite + '" opacity=".3"/>';
    // eyes
    function eye(cx, sg) {
      var e = '<g transform="translate(' + cx + ' 50) rotate(' + slant * sg + ')"><ellipse rx="8.4" ry="7.4" fill="#0b0b10"/><ellipse rx="7.2" ry="6.3" fill="' + coat.eyes + '"/><ellipse rx="7.2" ry="6.3" fill="url(#' + id + 'e)"/><ellipse rx="' + pupil + '" ry="5.8" fill="#07070a"/><circle cx="-2" cy="-2.4" r="1.5" fill="#fff"/><circle cx="2.2" cy="2" r=".7" fill="#fff" opacity=".7"/>';
      if (lid) {                                            // a half-closed lid: the top slice of the eye socket
        var ly = -8.4 + lid * 16.8, lx = 9.5 * Math.sqrt(Math.max(0, 1 - ly * ly / 70.6));
        e += '<path d="M' + (-lx).toFixed(2) + ' ' + ly.toFixed(2) + ' A9.5 8.4 0 ' + (ly > 0 ? 1 : 0) + ' 1 ' + lx.toFixed(2) + ' ' + ly.toFixed(2) + ' Q0 ' + (ly + 1.6).toFixed(2) + ' ' + (-lx).toFixed(2) + ' ' + ly.toFixed(2) + ' Z" fill="' + (coat.patt === 'tortie' && sg < 0 ? '#c8702c' : shade(f, 0.05)) + '" stroke="' + dark + '" stroke-width=".7"/>';
      }
      return e + '<g class="cat-blink"><ellipse rx="9.4" ry="8.4" fill="' + (coat.patt === 'tortie' && sg < 0 ? '#c8702c' : f) + '"/><path d="M-7 1 Q0 5 7 1" stroke="' + dark + '" stroke-width="1.4" fill="none"/></g></g>';
    }
    var mouthC = coat.patt === 'tux' || coat.patt === 'tortie' ? '#4a3434' : shade(f, -0.6);
    var face = eye(34.5, 1) + eye(65.5, -1) +
      '<path d="M45.8 60.5 Q50 58.6 54.2 60.5 L50 65.4 Z" fill="' + (coat.patt === 'solid' ? '#3a2a30' : '#d08a90') + '"/>' +
      '<g class="cat-mouth" stroke="' + mouthC + '" stroke-width="1.5" fill="none" stroke-linecap="round"><path class="m-shut" d="M50 65.4 V68.4 M50 68.4 Q45.5 72.4 41.5 69.6 M50 68.4 Q54.5 72.4 58.5 69.6"/><path class="m-open" d="M50 65.4 V67.4 M43.5 68.4 Q50 66.4 56.5 68.4 Q55 76.4 50 76.6 Q45 76.4 43.5 68.4 Z" fill="#6d2530"/></g>' +
      '<g stroke="#fff" stroke-width=".7" opacity=".55"><path d="M37 65 L12 60"/><path d="M37 67.5 L11 68"/><path d="M38 70 L14 76"/><path d="M63 65 L88 60"/><path d="M63 67.5 L89 68"/><path d="M62 70 L86 76"/></g>';
    head = ruff + ears + '<path d="' + hx + '" fill="url(#' + id + 'h)" stroke="' + rim + '" stroke-width="0.9"/><g clip-path="url(#' + id + 'k)">' + m + '</g>' + face;
    // shoulders and collar
    body = '<path d="M8 104 C10 84 28 78 50 78 C72 78 90 84 92 104 Z" fill="#23252f"/><path d="M30 80 L50 97 L70 80 L64 77 H36 Z" fill="' + (admiral ? '#c79a3a' : '#4f79b8') + '"/><path d="M37 78.5 L50 90 L63 78.5 Z" fill="' + (coat.patt === 'tux' ? white : f) + '"/>';
    for (i = 0; i < (admiral ? 4 : 3); i++) body += '<circle cx="' + (69 + i * 4.6) + '" cy="' + (88 + i * 1.5) + '" r="1.5" fill="#ffd27a"/>';
    return '<svg class="cat" viewBox="0 0 100 100" width="' + px + '" height="' + px + '" aria-hidden="true"><defs><radialGradient id="' + id + 'b" cx=".5" cy=".3" r=".9"><stop offset="0" stop-color="' + (admiral ? '#5b4a22' : '#28425e') + '"/><stop offset="1" stop-color="#0a0f1a"/></radialGradient><radialGradient id="' + id + 'h" cx=".42" cy=".28" r=".85"><stop offset="0" stop-color="' + lite + '"/><stop offset=".55" stop-color="' + f + '"/><stop offset="1" stop-color="' + dark + '"/></radialGradient><radialGradient id="' + id + 'e" cx=".5" cy=".85" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></radialGradient><clipPath id="' + id + 'k"><path d="' + hx + '"/></clipPath></defs>' +
      '<rect width="100" height="100" fill="url(#' + id + 'b)"/>' + body + '<g transform="translate(50 ' + (56 + (1 - s) * 22).toFixed(1) + ') scale(' + (s * 0.98).toFixed(3) + ') translate(-50 -54)">' + head + '</g></svg>';
  }
  var REST = { flag: 'bored', guardian: 'kind', mother: 'calm', aloof: 'bored', wingman: 'angry', brawler: 'wild', goof: 'happy', skittish: 'scared', line: 'grumpy', tender: 'happy', hospital: 'kind', nervous: 'scared', proud: 'bored', sleepy: 'bored' };
  window.Cats = { draw: cat, rest: function (role) { return REST[role] || 'calm'; } };
})();
