/* "View in 3-D" on product pictures. A picture with data-3d="NAME" gets a button that opens a large viewer to turn and zoom the product.
   Nothing 3-D loads until someone opens it; then it fetches viewer3d-engine.js and one model from assets/3d/.
   The models are simplified outside shells for looking at, not the design files.
   Copyright (C) 2026 Phillip M. Sullivan. */
(function () {
  var V = '1b1f1016';           // change when any file in assets/3d/ or viewer3d-engine.js changes
  var ACCENTS = [['Orange', '#f0540f'], ['Blue', '#185cd6'], ['Green', '#289e3e'], ['Red', '#c8161c'],
    ['Yellow', '#f5c40a'], ['Pink', '#ec4896'], ['Black', '#18181a'], ['Purple', '#702cbe']];
  // f: model file, t: title, az/el: starting side and height in degrees, d: distance, at: point to look at, colours: show the accent swatches, looks: [button, model file] choices
  var M = {
    'td2': { t: 'Tacheo TD-2', az: 145, el: 33 },
    'accent-colours': { f: 'td2', t: 'Custom accent colours', az: 145, el: 33, colours: 1 },
    'name-coupon': { t: 'Custom name coupon', az: -104, el: 52, d: 1.35, at: [-.02, .24, .12] },
    'bumper': { t: 'TD-2 Bumper', az: 145, el: 33 },
    'impact-case': { t: 'Impact Case', az: -62, el: 36, d: 2.9, looks: [['Open', 'impact-case-open'], ['Closed', 'impact-case']] },
    'hard-case': { t: 'Tacheo Hard Case', az: -62, el: 36, d: 2.9, looks: [['Open', 'hard-case-open'], ['Closed', 'impact-case']] },
    'rod-extender': { t: 'Measuring Rod Extender', az: -62, el: 24 },
    'cavway-insert': { t: 'Nanuk Nano 320 insert for Cavway', az: -62, el: 42 },
    'mini-sighting-compass': { t: 'Mini sighting compass and clinometer', az: 118, el: 45, d: 2.05 },
    'mini-laser-distance-meter': { t: 'Mini laser distance meter', az: 118, el: 45, d: 2.05 },
    'mini-survey-computer': { t: 'Mini survey computer', az: 118, el: 45, d: 2.05 },
    'mini-td2': { t: 'Mini Tacheo TD-2', az: 118, el: 40, d: 2.6 },
    'mini-survey-book': { t: 'Mini survey book', az: -72, el: 52, d: 2.05, looks: [['Inside', 'mini-survey-book'], ['Covers', 'mini-survey-book-outside']] },
    'mini-rappel-rack': { t: 'Mini rappel rack', az: 118, el: 45, d: 2.05 },
    'mini-descender': { t: 'Mini self-locking descender', az: 118, el: 45, d: 2.05 },
    'mini-chest-ascender': { t: 'Mini chest ascender', az: 118, el: 45, d: 2.05 },
    'mini-hand-ascender': { t: 'Mini hand ascender', az: 118, el: 45, d: 2.05 },
    'mini-pulley': { t: 'Mini progress-capture pulley', az: 118, el: 45, d: 2.05 },
    'mini-helmet': { t: 'Mini caving helmet with lamp', az: 118, el: 45, d: 2.05 },
    'mini-carbide-lamp': { t: 'Mini carbide lamp', az: 118, el: 45, d: 2.05 },
    'mini-caving-pack': { t: 'Mini caving pack', az: 118, el: 45, d: 2.05 },
    'mini-right-angle-headlamp': { t: 'Mini right-angle headlamp', az: 118, el: 45, d: 2.05 },
    'mini-twin-beam-headlamp': { t: 'Mini twin-beam headlamp', az: 118, el: 45, d: 2.05 },
    'mini-rappelling-caver': { t: 'Mini rappelling caver', az: 118, el: 45, d: 2.05 }
  };
  var me = document.currentScript, base = new URL('.', me.src).href;
  var pics = [].filter.call(document.querySelectorAll('img[data-3d]'), function (i) { return M[i.getAttribute('data-3d')]; });
  if (!pics.length || !window.DecompressionStream || !window.HTMLDialogElement || !window.WebGL2RenderingContext) return;

  var dlg, stage, msg, sw, looks, viewer, engine, current;
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; }
  function button(cls, txt, label, fn) { var b = el('button', cls, txt); b.type = 'button'; if (label) b.setAttribute('aria-label', label); b.addEventListener('click', fn); return b; }

  function build() {
    dlg = el('dialog', 'v3d'); dlg.setAttribute('aria-labelledby', 'v3d-title');
    var bar = el('div', 'v3d-bar'), h = el('h2', '', ''); h.id = 'v3d-title';
    bar.appendChild(h); bar.appendChild(button('v3d-x', '×', 'Close', function () { dlg.close(); }));
    stage = el('div', 'v3d-stage'); msg = el('p', 'v3d-msg'); msg.setAttribute('role', 'status'); stage.appendChild(msg);
    var foot = el('div', 'v3d-foot'); sw = el('div', 'v3d-sw'); sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', 'Accent colour');
    ACCENTS.forEach(function (a) {
      var b = button('', '', a[0], function () { pick(b, a[1]); }); b.style.setProperty('--c', a[1]); b.title = a[0]; sw.appendChild(b);
    });
    looks = el('div', 'v3d-tools'); looks.setAttribute('role', 'group'); looks.setAttribute('aria-label', 'Choose a view');
    var tools = el('div', 'v3d-tools');
    tools.appendChild(button('', '−', 'Zoom out', function () { if (viewer) viewer.zoom(1.2); }));
    tools.appendChild(button('', '+', 'Zoom in', function () { if (viewer) viewer.zoom(.83); }));
    tools.appendChild(button('', 'Reset', 'Reset the view', function () { if (viewer) viewer.reset(); }));
    foot.appendChild(el('p', 'v3d-hint', 'Drag to turn it. Scroll or pinch to zoom.')); foot.appendChild(sw); foot.appendChild(looks); foot.appendChild(tools);
    dlg.appendChild(bar); dlg.appendChild(stage); dlg.appendChild(foot); document.body.appendChild(dlg);
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', function () { current = null; document.documentElement.classList.remove('v3d-open'); if (viewer) viewer.stop(); });
  }
  function pick(b, hex) {
    press(sw, b);
    if (viewer) viewer.accent(hex);
  }
  function press(group, b) { [].forEach.call(group.children, function (c) { c.setAttribute('aria-pressed', c === b ? 'true' : 'false'); }); }
  function open(name) {
    if (!dlg) build();
    var o = M[name]; current = o;
    dlg.querySelector('h2').textContent = o.t; sw.hidden = !o.colours; looks.hidden = !o.looks; looks.textContent = '';
    (o.looks || []).forEach(function (l) { var b = button('', l[0], '', function () { press(looks, b); show(o, l[1]); }); looks.appendChild(b); });
    dlg.showModal(); document.documentElement.classList.add('v3d-open');
    if (o.looks) press(looks, looks.children[0]);
    show(o, o.looks ? o.looks[0][1] : o.f || name);
  }
  function show(o, file) {
    msg.textContent = 'Loading the 3-D model…';
    engine = engine || import(base + 'viewer3d-engine.js?v=' + V);
    engine.then(function (m) {
      if (current !== o) return false;
      viewer = viewer || m.createViewer(stage, base + '3d/');
      viewer.canvas.setAttribute('role', 'img');
      viewer.canvas.setAttribute('aria-label', '3-D model of the ' + o.t + '. Arrow keys turn it, plus and minus zoom.');
      return viewer.load(file, { az: o.az, el: o.el, d: o.d, target: o.at, v: V });
    }).then(function (done) {
      if (!done || current !== o) return;
      msg.textContent = ''; pick(sw.children[0], ACCENTS[0][1]);
    }).catch(function () {
      engine = viewer ? engine : null;
      if (current === o) msg.textContent = "The 3-D model didn't load. Check your connection, then close this and try again.";
    });
  }
  pics.forEach(function (i) {
    var name = i.getAttribute('data-3d'), w = el('div', 'v3d-pic' + (i.classList.contains('mini') ? ' mini' : ''));
    i.parentNode.insertBefore(w, i); w.appendChild(i);
    w.appendChild(button('v3d-btn', 'View in 3-D', 'View the ' + M[name].t + ' in 3-D', function () { open(i.getAttribute('data-3d')); }));
  });
})();
