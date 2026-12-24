/* Mini survey book: preview of the caving club name on the back cover. The layout matches the print file's
   (same box, letter widths and line breaking), so what shows here is what gets printed. Units are mm.
   Copyright (C) 2026 Phillip M. Sullivan. */
(function () {
  var W = {"A":0.7739,"B":0.7622,"C":0.7339,"D":0.8302,"E":0.6831,"F":0.6831,"G":0.8208,"H":0.8369,"I":0.372,"J":0.372,"K":0.7748,"L":0.6372,"M":0.9952,"N":0.8369,"O":0.8502,"P":0.733,"Q":0.8502,"R":0.77,"S":0.7202,"T":0.6822,"U":0.812,"V":0.7739,"W":1.103,"X":0.7709,"Y":0.7241,"Z":0.7252,"0":0.6958,"1":0.6958,"2":0.6958,"3":0.6958,"4":0.6958,"5":0.6958,"6":0.6958,"7":0.6958,"8":0.6958,"9":0.6958," ":0.3481,"&":0.872,"'":0.3061,"-":0.415,".":0.3798,",":0.3798,"(":0.457,")":0.457,"!":0.4561,"/":0.3653,"#":0.838,"À":0.7739,"Á":0.7739,"Ä":0.7739,"Ç":0.7339,"É":0.6831,"È":0.6831,"Ñ":0.8369,"Ö":0.8502,"Ó":0.8502,"Ü":0.812,"Í":0.372};
  var BOXW = 21, BOXH = 29, CAP = 0.729, LEAD = 1.02, EM_MIN = 2.5, EM_MAX = 5.6;

  function clean(s) { return String(s || '').toUpperCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim(); }
  function adv(s) { return s.split('').reduce(function (a, c) { return a + W[c]; }, 0); }
  function combos(n, k, from) {
    if (!k) return [[]];
    var out = [];
    for (var i = from; i < n; i++) combos(n, k - 1, i + 1).forEach(function (r) { out.push([i].concat(r)); });
    return out;
  }
  // { lines, em, turned } for a name, or { error } when it can't be printed.
  function layout(name) {
    var bad = Array.from(name).filter(function (c) { return W[c] == null; });
    if (bad.length) return { error: 'The book can\'t be printed with "' + bad[0] + '". Please use letters, numbers and simple punctuation.' };
    var words = name.split(' '), best = null, turns = [[false, BOXW, BOXH], [true, BOXH, BOXW]];
    for (var t = 0; t < 2; t++) {
      for (var n = 1; n <= Math.min(words.length, 5); n++) {
        combos(words.length, n - 1, 1).forEach(function (cut) {
          var e = [0].concat(cut, [words.length]), lines = [];
          for (var i = 0; i < e.length - 1; i++) lines.push(words.slice(e[i], e[i + 1]).join(' '));
          var em = Math.min(EM_MAX, turns[t][1] / Math.max.apply(null, lines.map(adv)), turns[t][2] / (CAP + LEAD * (n - 1)));
          if (!best || em > best.em + 1e-6) best = { em: em, lines: lines, turned: turns[t][0] };
        });
      }
      if (best.em >= EM_MIN) return best;
    }
    return { error: 'That has a word too long to print legibly. Try a shorter form or an abbreviation.' };
  }

  var NS = 'http://www.w3.org/2000/svg', SAMPLE = 'YOUR CAVING CLUB HERE';
  function draw(g, l) {
    while (g.firstChild) g.removeChild(g.firstChild);
    var pitch = l.em * LEAD, top = (CAP * l.em + pitch * (l.lines.length - 1)) / 2;
    l.lines.forEach(function (s, i) {
      var t = document.createElementNS(NS, 'text');
      t.textContent = s;
      t.setAttribute('x', -13); t.setAttribute('y', -(top - CAP * l.em - i * pitch));
      t.setAttribute('font-size', l.em); t.setAttribute('textLength', adv(s) * l.em); t.setAttribute('lengthAdjust', 'spacingAndGlyphs');
      g.appendChild(t);
    });
    if (l.turned) g.setAttribute('transform', 'rotate(-90 -13 0)'); else g.removeAttribute('transform');
  }

  var input = document.getElementById('minibook-club'), g = document.getElementById('minibook-text');
  if (input && g) {
    var status = input.closest('.card').querySelector('.rstatus');
    var update = function () {
      var name = clean(input.value), l = layout(name || SAMPLE);
      status.textContent = l.error || ''; status.className = 'rstatus ' + (l.error ? 'bad' : '');
      if (!l.error) draw(g, l); else while (g.firstChild) g.removeChild(g.firstChild);
    };
    input.addEventListener('input', update);
    update();
  }
  // cart.js asks before adding a book: the cleaned name ('' = plain back), or null if it can't be printed.
  window.tacheoClubName = function (raw) {
    var name = clean(raw), l = name ? layout(name) : null;
    return l && l.error ? { error: l.error } : { name: name };
  };
})();
