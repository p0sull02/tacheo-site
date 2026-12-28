/* Tacheo TD-2 calibration walk-through. Copyright (C) 2026 Phillip M. Sullivan. All rights reserved.
   Mounts the animation into every <div data-calibrate></div> and a still pose into every <canvas data-calpose="N"> (N = hold 1-24).
   Steps and order: buildPlan() / holdText() of the TD-2 firmware (1.17.52), Calibrate > Normal > All sensors.
   assets/img/calibrate/screens.webp: that firmware's own screens, 320 x 240 each, 6 to a row, in the order of the SCR_ numbers. */
(function () {
  'use strict';
  var ME = document.currentScript, BASE = ME ? ME.src.replace(/calibrate\.js.*$/, '') : 'assets/';
  var SCR_STAGE = 4, SCR_HOLD = 10, SCR_SAVE = 34, SCR_HINT = 37;
  var C = { paper: '#F4F5F3', ink: '#1C2226', ink2: '#59636B', orange: '#FF671F', red: '#E3261B', blue: '#2F6CAA', blueD: '#234F7C',
    level: '#B9C3CF', tint: '#E6EBF1', tan: '#E1DCD2', tanD: '#CDC6B8', rock: '#C3C9CF', rockT: '#DDE1E5', rockD: '#A3ABB3', skin: '#D9A47C', ok: '#1E7B3A' };
  var D2R = Math.PI / 180;

  /* ---- small 3-D maths: x ahead (laser), y left, z up ---- */
  function qAxis(x, y, z, deg) { var h = deg * D2R / 2, s = Math.sin(h); return [Math.cos(h), x * s, y * s, z * s]; }
  function qMul(a, b) {
    return [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
      a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
  }
  function qRot(q, v) {
    var w = q[0], x = q[1], y = q[2], z = q[3], tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
  }
  function qSlerp(a, b, t) {
    var d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1;
    if (d < 0) { d = -d; s = -1; }
    var k0 = 1 - t, k1 = t;
    if (d < 0.9995) { var o = Math.acos(d), n = Math.sin(o); k0 = Math.sin((1 - t) * o) / n; k1 = Math.sin(t * o) / n; }
    var r = [0, 1, 2, 3].map(function (i) { return a[i] * k0 + s * b[i] * k1; }), l = Math.hypot(r[0], r[1], r[2], r[3]);
    return r.map(function (v) { return v / l; });
  }
  function yaw(d) { return qAxis(0, 0, 1, d); } function pitch(d) { return qAxis(0, 1, 0, -d); } function roll(d) { return qAxis(1, 0, 0, d); }
  function add(a, b, k) { k = k === undefined ? 1 : k; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function mix(a, b, t) { return a.map(function (v, i) { return v + (b[i] - v) * t; }); }
  function ease(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }

  /* a view: orthographic, looking along heading az (deg), from el (deg) above, centred on world point c at canvas x, y */
  function View(ctx, az, el, scale, c, x, y) {
    var a = az * D2R, e = el * D2R, ca = Math.cos(a), sa = Math.sin(a), ce = Math.cos(e), se = Math.sin(e);
    this.ctx = ctx; this.s = scale;
    this.raw = function (p) { var d = -p[0] * sa + p[1] * ca; return [p[0] * ca + p[1] * sa, p[2] * ce + d * se, d * ce - p[2] * se]; };
    var o = this.raw(c);
    this.p = function (q) { var r = this.raw(q); return [x + (r[0] - o[0]) * scale, y - (r[1] - o[1]) * scale]; };
    this.toward = function (n) { return -this.raw(n)[2]; };      // > 0: the face looks at us
  }
  View.prototype.poly = function (pts, fill, stroke, lw) {
    var c = this.ctx, me = this; c.beginPath();
    pts.forEach(function (q, i) { var s = me.p(q); if (i) c.lineTo(s[0], s[1]); else c.moveTo(s[0], s[1]); });
    c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 1; c.lineJoin = 'round'; c.stroke(); }
  };
  View.prototype.line = function (pts, col, w, dash) {           // w: world size, or px when negative
    var c = this.ctx, me = this; c.beginPath();
    pts.forEach(function (q, i) { var s = me.p(q); if (i) c.lineTo(s[0], s[1]); else c.moveTo(s[0], s[1]); });
    c.strokeStyle = col; c.lineWidth = w < 0 ? -w : w * this.s; c.lineCap = c.lineJoin = 'round'; c.setLineDash(dash || []); c.stroke(); c.setLineDash([]);
  };
  function shade(hex, k) {
    var n = parseInt(hex.slice(1), 16), f = function (v) { v = k < 1 ? v * k : v + (255 - v) * (k - 1); return Math.round(Math.max(0, Math.min(255, v))); };
    return 'rgb(' + f(n >> 16) + ',' + f(n >> 8 & 255) + ',' + f(n & 255) + ')';
  }

  /* ---- the unit, in mm, from its case: plan outline, screen pod, SEL and MENU, USB cap, laser window ---- */
  var PLAN = [[52.5, -34], [52.5, 34], [30, 34], [26, 37.5], [-32, 37.5], [-36, 34], [-52.5, 34], [-52.5, -34], [-36, -34], [-32, -37.5], [26, -37.5], [30, -34]];
  var ZC = 17;                                                   // the unit turns about its middle
  function circle(c, r, ax, n) { var o = []; for (var i = 0; i < n; i++) { var a = i / n * 2 * Math.PI, u = Math.cos(a) * r, v = Math.sin(a) * r; o.push(ax === 'z' ? [c[0] + u, c[1] + v, c[2]] : ax === 'y' ? [c[0] + u, c[1], c[2] + v] : [c[0], c[1] + u, c[2] + v]); } return o; }
  function drawUnit(V, pos, q, k, opt) {                          // k: world units per mm
    opt = opt || {}; var c = V.ctx;
    function W(p) { return add(pos, qRot(q, [p[0], p[1], p[2] - ZC]), k); }
    function N(n) { return qRot(q, n); }
    function seen(n) { return V.toward(N(n)) > 0.001; }
    function lit(col, n) { var w = N(n); return shade(col, 0.98 + 0.2 * w[2] - 0.12 * V.toward(w) * 0 - 0.1 * w[0]); }
    var fine = V.s * k > 0.45, edge = fine ? 'rgba(10,14,17,.55)' : null;
    function face(pts, col, n) { V.poly(pts.map(W), lit(col, n), edge, 1); }
    function box(x0, x1, y0, y1, z0, z1, col) {
      [[[1, 0, 0], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]], [[-1, 0, 0], [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]]],
        [[0, 1, 0], [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]], [[0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]],
        [[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]], [[0, 0, -1], [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]]]]
        .forEach(function (f) { if (seen(f[0])) face(f[1], col, f[0]); });
    }
    function drum(base, r, h, ax, col, n) {                       // a short cylinder standing out along +y or +z
      var top = base.slice(); top[ax === 'z' ? 2 : 1] += h; var a = circle(base, r, ax, 20), b = circle(top, r, ax, 20), i, j, m;
      for (i = 0; i < 20; i++) { j = (i + 1) % 20; m = (i + 0.5) / 20 * 2 * Math.PI; var nn = ax === 'z' ? [Math.cos(m), Math.sin(m), 0] : [Math.cos(m), 0, Math.sin(m)]; if (seen(nn)) V.poly([a[i], a[j], b[j], b[i]].map(W), lit(col, nn), lit(col, nn), 0.6); }
      if (seen(n)) face(b, col, n);
    }
    function cap() { drum([3.4, 35, 17], 14.5, 11, 'y', C.orange, [0, 1, 0]); }
    function deck() {                                             // everything on the lid
      if (seen([0, 0, 1])) {
        V.poly([[50, -31, 32.2], [50, 31, 32.2], [10, 31, 32.2], [10, -31, 32.2]].map(W), lit('#23282C', [0, 0, 1]));
        if (fine) V.line([[43, 19, 32.4], [38, 14, 32.4], [36, 8, 32.4], [31, 4, 32.4], [30, -2, 32.4], [25, -6, 32.4]].map(W), C.orange, 1.4 * k);
      }
      function pod() {
        box(-48.6, 13.8, -20.4, 20.4, 32, 39, '#2B3136');
        if (!seen([0, 0, 1])) return;
        V.poly([[8.5, -18.6, 39.1], [8.5, 18, 39.1], [-39, 18, 39.1], [-39, -18.6, 39.1]].map(W), '#0A0E11', C.orange, Math.max(0.8, 0.7 * k * V.s));
        var o = V.p(W([6, -16.3, 39.2])), u = V.p(W([-36.4, -16.3, 39.2])), v = V.p(W([6, 15.7, 39.2]));
        if (opt.screen && fine) {
          c.save(); c.transform((u[0] - o[0]) / 320, (u[1] - o[1]) / 320, (v[0] - o[0]) / 240, (v[1] - o[1]) / 240, o[0], o[1]); opt.screen(c); c.restore();
        } else V.poly([[6, -16.3, 39.2], [6, 15.7, 39.2], [-36.4, 15.7, 39.2], [-36.4, -16.3, 39.2]].map(W), '#F7AA37');
      }
      function btns() {
        drum([23.6, -20, 32], 7.8, 7, 'z', '#1B1F22', [0, 0, 1]);
        drum([40.6, -20, 32], 7.8, 7, 'z', opt.press ? C.orange : '#1B1F22', [0, 0, 1]);
      }
      var bd = V.raw(N([1, 0, 0]))[2]; if (bd > 0) { btns(); pod(); } else { pod(); btns(); }
    }
    if (!seen([0, 1, 0])) cap();
    if (!seen([0, 0, 1])) deck();
    PLAN.forEach(function (a, i) {
      var b = PLAN[(i + 1) % PLAN.length], n = [b[1] - a[1], a[0] - b[0], 0], l = Math.hypot(n[0], n[1]); n = [n[0] / l, n[1] / l, 0];
      if ((a[0] + b[0]) * n[0] + (a[1] + b[1]) * n[1] < 0) n = [-n[0], -n[1], 0];
      if (!seen(n)) return;
      face([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], 32], [a[0], a[1], 32]], '#5A646C', n);
      if (fine) V.line([W([a[0], a[1], 25]), W([b[0], b[1], 25])], C.orange, 1.1 * k);
    });
    if (seen([0, 0, -1])) face(PLAN.map(function (a) { return [a[0], a[1], 0]; }), '#4C555C', [0, 0, -1]);
    if (seen([0, 0, 1])) face(PLAN.map(function (a) { return [a[0], a[1], 32]; }), '#6A747C', [0, 0, 1]);
    if (seen([1, 0, 0])) { V.poly(circle([52.6, 5, 17], 11, 'x', 20).map(W), '#0A0E11', C.orange, Math.max(1, 1.6 * k * V.s)); V.poly(circle([52.7, 5, 17], 4, 'x', 12).map(W), C.red); }
    if (seen([-1, 0, 0])) V.poly(circle([-52.6, 0, 23], 3.4, 'x', 12).map(W), '#C9A24A', edge);
    if (seen([0, 0, 1])) deck();
    if (seen([0, 1, 0])) cap();
    return { laser: W([52.5, 5, 17]), screen: W([-15, 0, 39]), sel: W([40.6, -20, 39]), selSeen: seen([0, 0, 1]), W: W, up: N([0, 0, 1]), fwd: N([1, 0, 0]) };
  }
  // how far the unit's middle stands off a surface with normal n
  function standOff(q, n) {
    var m = 0; PLAN.concat([]).forEach(function (a) { [0, 39].forEach(function (z) { if (z === 39 && (Math.abs(a[1]) > 35)) return; var p = z ? [a[0] > 0 ? 40 : -48, a[1] > 0 ? 20 : -20, 39] : [a[0], a[1], 0]; var w = qRot(q, [p[0], p[1], p[2] - ZC]); m = Math.min(m, w[0] * n[0] + w[1] * n[1] + w[2] * n[2]); }); [32].forEach(function (z) { var w = qRot(q, [a[0], a[1], z - ZC]); m = Math.min(m, w[0] * n[0] + w[1] * n[1] + w[2] * n[2]); }); });
    return -m;
  }

  /* ---- the plan: 6 steps of 4 holds ---- */
  var SLOPE = 30, SQ = pitch(SLOPE), SN = qRot(SQ, [0, 0, 1]);
  var ROLLS = [['Screen up', ''], ['Screen right', ''], ['Screen down', 'Screen hidden? Press 1 by feel.'], ['Screen left', '']];
  var STEPS = [
    { key: 'slope', name: 'Slope', find: 'Find a sloped rock', say: 'About 20 to 40 degrees. No need to measure it.', holds: [
      { big: 'Laser uphill', small: 'Lay it down. Screen up.', q: SQ }, { big: 'Laser right', small: 'Quarter turn. Screen still up.', q: qMul(SQ, yaw(-90)) },
      { big: 'Laser downhill', small: 'Quarter turn. Screen still up.', q: qMul(SQ, yaw(-180)) }, { big: 'Laser left', small: 'Quarter turn. Screen still up.', q: qMul(SQ, yaw(-270)) }] },
    { key: 'flat', name: 'Flat', find: 'Find a flat spot', say: 'Level rock or wood. Not metal.', holds: [
      { big: 'Screen up', small: 'Lay it flat.', q: yaw(0) }, { big: 'Laser up', small: 'Stand it on its back end. Steady it.', q: pitch(90) },
      { big: 'Screen down', small: 'Press 1 first. Then lay it on its face, within 3 seconds.', q: roll(180), first: true }, { big: 'Laser down', small: 'Stand it on its laser end. Steady it.', q: qMul(yaw(180), pitch(-90)) }] },
    { key: 'A', name: 'Mark A', find: 'Pick mark A', say: 'Level with you. 10 ft or more away.', pitch: 0 },
    { key: 'B', name: 'Mark B', find: 'Turn 90°. Pick mark B', say: 'Level with you. 10 ft or more away.', pitch: 0 },
    { key: 'C', name: 'Mark C', find: 'Pick mark C, up high', say: 'Steep: 45 degrees up or more. 10 ft or more away.', pitch: 47 },
    { key: 'D', name: 'Mark D', find: 'Pick mark D, down low', say: 'Steep: 45 degrees down or more. Stand on a bank or steps.', pitch: -47 }
  ];
    STEPS.forEach(function (s) {
    if (s.holds) return;
    s.holds = ROLLS.map(function (r, i) { return { big: r[0], small: i === 2 ? r[1] : (i ? 'Roll a quarter turn. ' : '') + 'Dot on mark ' + s.key + '.', q: qMul(pitch(s.pitch), roll(i * 90)) }; });
  });

  /* beats: one thing at a time */
  var BEATS = [
    { ch: 0, kind: 'metal', dur: 5, title: 'Get away from metal', sub: 'Go outside. Unplug USB. Leave phone, keys and lamp behind.', scr: null },
    { ch: 0, kind: 'menu', dur: 7.5, title: 'Start it on the unit', sub: 'Menu > Calibrate > Normal > All sensors' }
  ];
  STEPS.forEach(function (s, si) {
    BEATS.push({ ch: si + 1, kind: 'find', step: si, dur: 4, title: s.find, sub: s.say, scr: SCR_STAGE + si });
    s.holds.forEach(function (h, hi) { BEATS.push({ ch: si + 1, kind: 'hold', step: si, hold: hi, dur: 4.8, title: h.big, sub: h.small, scr: SCR_HOLD + si * 4 + hi }); });
  });
  BEATS.push({ ch: 7, kind: 'save', dur: 5.5, title: 'Pick Yes to save', sub: 'It starts on No. Press 2 (MENU) for Yes, then 1 (SEL).' });
  BEATS.push({ ch: 7, kind: 'done', dur: 4.5, title: 'Done!', sub: 'Your TD-2 is calibrated.', scr: SCR_SAVE + 2 });
  var CHAPTERS = ['Ready', 'Slope', 'Flat', 'A', 'B', 'C', 'D', 'Save'];
  var T_MOVE = 0.9, T_PRESS = 1.6, T_READ = 4.0;                   // in a hold: move, press 1, 3 - 2 - 1, taken

  var sheet = new Image(), sheetOk = false, waiting = [];
  sheet.onload = function () { sheetOk = true; waiting.forEach(function (f) { f(); }); };
  function blit(c, i) { if (sheetOk) c.drawImage(sheet, (i % 6) * 320, Math.floor(i / 6) * 240, 320, 240, 0, 0, 320, 240); else { c.fillStyle = '#000C10'; c.fillRect(0, 0, 320, 240); } }
  function drawScreen(c, st) {                                   // the unit's page, 320 x 240
    if (st.scr === null || st.scr === undefined) { c.fillStyle = '#000C10'; c.fillRect(0, 0, 320, 240); return; }
    blit(c, st.scr);
    if (st.count >= 0) {                                         // the countdown bar and its hint, as the firmware draws them
      if (sheetOk) c.drawImage(sheet, (SCR_HINT % 6) * 320, Math.floor(SCR_HINT / 6) * 240 + 206, 320, 34, 0, 206, 320, 34);
      c.fillStyle = '#294052'; rr(c, 10, 112, 300, 32, 6); c.fill(); c.fillStyle = '#000C10'; rr(c, 12, 114, 296, 28, 5); c.fill();
      if (st.count > 0.03) { c.fillStyle = '#39DE83'; rr(c, 13, 115, Math.max(8, 294 * st.count), 26, 4); c.fill(); }
    }
  }
  function rr(c, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

  /* ---- where the unit is ---- */
  var K = 0.0019;                                                // in the scene the unit is drawn nearly twice its size, to be seen
  var ROCKC = [0.86, 0, 0.92], TABLE = [0.80, 0, 0.92];
  function heldAt(p) { return p > 20 ? [0.46, -0.02, 1.46] : p < -20 ? [0.50, -0.02, 1.24] : [0.50, -0.02, 1.34]; }
  function place(si, q) {
    var s = STEPS[si];
    if (s.key === 'slope') return add(ROCKC, SN, standOff(q, SN) * K);
    if (s.key === 'flat') return add(TABLE, [0, 0, 1], standOff(q, [0, 0, 1]) * K);
    return heldAt(s.pitch);
  }
  var REST_Q = pitch(-8), REST_P = [0.42, -0.06, 1.12];

  function stateAt(bi, t) {
    var b = BEATS[bi], st = { b: b, t: t, scr: b.scr, count: -1, press: false, beam: false, q: REST_Q, pos: REST_P, hands: 1, si: b.step, taken: false };
    if (b.kind === 'menu') { var m = Math.min(3, Math.floor(t / (b.dur / 4))); st.scr = m; st.press = t / (b.dur / 4) - m > 0.72 && t < b.dur; }
    if (b.kind === 'save') { st.scr = SCR_SAVE + (t > 2.4 ? 1 : 0); st.press = t > 4.4; st.menu = t > 1.8 && t < 2.4; }
    if (b.kind === 'find') {
      var s = STEPS[b.step], aim = b.step > 1; st.beam = aim && t > 1.6;
      if (aim) { var e = ease((t - 0.6) / 1.0); st.q = qSlerp(REST_Q, s.holds[0].q, e); st.pos = mix(REST_P, heldAt(s.pitch), e); }
    }
    if (b.kind === 'hold') {
      var S = STEPS[b.step], h = S.holds[b.hold], from, fp;
      if (b.hold) { from = S.holds[b.hold - 1].q; fp = place(b.step, from); } else if (b.step > 1) { from = h.q; fp = place(b.step, h.q); } else { from = REST_Q; fp = REST_P; }
      // on its face the buttons are out of reach: press first, turn it over in the 3 seconds (it only has to be still when they are up)
      var on = h.first ? 0.9 : T_PRESS, mv = h.first ? (t - 1.0) / 1.1 : t / T_MOVE, k = ease(mv), to = place(b.step, h.q);
      st.q = qSlerp(from, h.q, k); st.pos = mix(fp, to, k);
      if (b.step < 2 && k > 0 && k < 1) st.pos = add(st.pos, b.step ? [0, 0, 1] : SN, Math.sin(k * Math.PI) * 0.13);
      st.beam = b.step > 1;
      st.lift = Math.sin(Math.max(0, Math.min(1, mv)) * Math.PI); st.press = t > (h.first ? 0.25 : T_MOVE + 0.15) && t < on;
      if (t >= on && t < T_READ) st.count = (t - on) / (T_READ - on);
      st.turning = h.first && t >= on && t < 2.1;
      st.taken = t >= T_READ;
      st.hands = b.step > 1 || (b.step === 1 && b.hold % 2) ? 1 : t < T_PRESS + (h.first ? 0.6 : 0) ? 1 : 1 - ease((t - T_PRESS - (h.first ? 0.6 : 0)) / 0.4);
    }
    return st;
  }

  /* ---- the caver ---- */
  function limb(V, a, b, l1, l2, pole, w1, w2, col) {
    var d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0], d[1], d[2]), m = Math.min(L, (l1 + l2) * 0.998), u = d.map(function (v) { return v / L; });
    var x = (l1 * l1 - l2 * l2 + m * m) / (2 * m), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), dp = pole[0] * u[0] + pole[1] * u[1] + pole[2] * u[2];
    var n = add(pole, u, -dp), nl = Math.hypot(n[0], n[1], n[2]) || 1, j = add(add(a, u, x), n, h / nl), e = add(a, u, m);
    V.line([a, j], col, w1); V.line([j, e], col, w2); return e;
  }
  function caver(V, st, hd, drawUnitNow) {                       // hd: heading, deg. Drawn far side first, the unit between the arms.
    var c = V.ctx, H = yaw(hd), up = 0, look = -18;
    if (st.b.kind === 'hold' || st.b.kind === 'find') { var s = STEPS[st.si]; if (s.pitch !== undefined) look = s.pitch * 0.62; else look = -34; }
    if (st.b.kind === 'done') { look = 4; }
    function L(p) { return qRot(H, p); }
    var lean = st.si < 2 && st.b.kind === 'hold' ? 0.12 : 0.03, pel = [0, 0, 0.94], ch = [lean, 0, 1.42];
    var suit = C.blue, suitD = C.blueD, boot = '#2A3035', glove = '#30373D';
    function leg(y, x, col) { var f = limb(V, L([0, y, 0.92]), L([x, y * 1.35, 0.09]), 0.425, 0.425, L([1, 0, 0]), 0.165, 0.125, col); V.line([L([x - 0.03, y * 1.35, 0.05]), L([x + 0.14, y * 1.35, 0.045])], boot, 0.10); V.line([L([x, y * 1.35, 0.06]), L([x, y * 1.35, 0.17])], boot, 0.13); return f; }
    var pos = st.pos, off = st.hands < 1 ? (1 - st.hands) * 0.16 : 0, r = 0.075;
    var hl = [pos[0] - 0.03 - off * 0.8, pos[1] + r + off * 0.4, pos[2] - 0.02 + off], hr = [pos[0] - 0.03 - off * 0.8, pos[1] - r - off * 0.4, pos[2] - 0.01 + off];
    function arm(y, h, col) { var a = [ch[0], y, 1.40], e = limb(V, L(a), L(h), 0.31, 0.30, L([-0.25, y * 1.4, -1]), 0.115, 0.09, col); V.line([e, e], glove, 0.105); }
    function belt() { var a = V.p(L([-0.165, 0, 0.98])), b = V.p(L([0.165, 0, 0.98])); c.strokeStyle = '#20262B'; c.lineWidth = 0.045 * V.s; c.lineCap = 'butt'; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
    leg(0.10, 0.10, suitD); arm(0.2, hl, suitD);
    leg(-0.10, -0.07, suit);
    V.line([L(pel), L([ch[0] * 0.95, 0, 1.34])], suit, 0.33); belt();
    // the head, a flat profile that nods with the aim
    var hc = V.p(L([ch[0] + 0.05, 0, 1.67])), s1 = V.s, nk = V.p(L([ch[0] + 0.01, 0, 1.47]));
    c.strokeStyle = shade(C.skin, 0.86); c.lineWidth = 0.1 * s1; c.beginPath(); c.moveTo(nk[0], nk[1]); c.lineTo(hc[0], hc[1]); c.stroke();
    c.save(); c.translate(hc[0], hc[1]); c.scale(s1, s1); c.rotate(-look * D2R);
    c.fillStyle = C.skin; c.beginPath(); c.arc(0, 0, 0.108, 0, 7); c.fill(); c.beginPath(); c.moveTo(0.1, -0.02); c.lineTo(0.137, 0.025); c.lineTo(0.098, 0.04); c.fill();
    c.fillStyle = C.ink; c.beginPath(); c.arc(0.066, -0.005, 0.0125, 0, 7); c.fill();
    c.strokeStyle = C.ink; c.lineWidth = 0.012; c.lineCap = 'round'; c.beginPath(); if (st.b.kind === 'done') c.arc(0.055, 0.04, 0.03, 0.1, 1.9); else { c.moveTo(0.055, 0.062); c.lineTo(0.088, 0.058); } c.stroke();
    c.strokeStyle = '#20262B'; c.lineWidth = 0.014; c.beginPath(); c.moveTo(-0.02, -0.04); c.lineTo(0.02, 0.105); c.stroke();
    c.fillStyle = C.orange; c.beginPath(); c.arc(0, -0.035, 0.132, Math.PI, 0); c.lineTo(0.165, -0.035); c.lineTo(0.165, -0.018); c.lineTo(-0.137, -0.018); c.closePath(); c.fill();
    c.strokeStyle = shade(C.orange, 0.8); c.lineWidth = 0.014; c.beginPath(); c.moveTo(-0.128, -0.06); c.lineTo(0.128, -0.06); c.stroke(); c.restore();
    drawUnitNow();
    arm(-0.2, hr, shade(C.blue, 1.12));
  }

  /* ---- the places ---- */
  function prism(V, prof, y0, y1, side, top) {                   // a profile in x-z, pulled along y; our side last
    var n = prof.length;
    prof.forEach(function (a, i) { var b = prof[(i + 1) % n], nn = [b[1] - a[1], 0, a[0] - b[0]], l = Math.hypot(nn[0], nn[2]) || 1; nn = [nn[0] / l, 0, nn[2] / l]; if (V.toward(nn) > 0) V.poly([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], nn[2] > 0.2 ? top : shade(side, 0.9), shade(side, 0.86), 1); });
    var y = V.toward([0, -1, 0]) > 0 ? y0 : y1; V.poly(prof.map(function (a) { return [a[0], y, a[1]]; }), side, shade(side, 0.86), 1);
  }
  function ground(V, x0, x1, y0, y1, z, col) { V.poly([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], col || C.tan); }
  function shadow(V, x, y, z, r) { var o = []; for (var i = 0; i < 24; i++) { var a = i / 12 * Math.PI; o.push([x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8, z]); } V.poly(o, 'rgba(28,34,38,.13)'); }
  function text(V, p, s, col, px, dx, dy, al) { var q = V.p(p), c = V.ctx; c.font = '700 ' + px + 'px "Barlow",sans-serif'; c.textAlign = al || 'center'; c.textBaseline = 'middle'; c.lineWidth = px * 0.3; c.lineJoin = 'round'; c.strokeStyle = C.paper; c.strokeText(s, q[0] + (dx || 0), q[1] + (dy || 0)); c.fillStyle = col; c.fillText(s, q[0] + (dx || 0), q[1] + (dy || 0)); }
  function mark(V, m, n, letter, on, F) {                        // a round target facing n, and its letter
    var a = Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [-n[1], n[0], 0], l = Math.hypot(a[0], a[1], a[2]); a = a.map(function (v) { return v / l; });
    var b = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
    function ring(r) { var o = []; for (var i = 0; i < 28; i++) { var t = i / 14 * Math.PI; o.push(add(add(m, a, Math.cos(t) * r), b, Math.sin(t) * r)); } return o; }
    V.poly(ring(0.17), '#fff', C.ink, Math.max(1.5, 0.018 * V.s)); V.poly(ring(0.09), null, C.ink, Math.max(1, 0.01 * V.s));
    if (on) { var p = V.p(m), c = V.ctx; c.fillStyle = 'rgba(227,38,27,.25)'; c.beginPath(); c.arc(p[0], p[1], 0.075 * V.s + 3, 0, 7); c.fill(); c.fillStyle = C.red; c.beginPath(); c.arc(p[0], p[1], Math.max(3, 0.032 * V.s), 0, 7); c.fill(); }
    text(V, m, letter, C.ink, F * 1.35, 0, -0.17 * V.s - F * 1.0);
  }
  function tree(V, x, y, h) { V.line([[x, y, 0], [x, y, h]], '#8E7F6C', 0.34); V.line([[x, y, 0.1], [x, y, h]], '#A39480', 0.2); }

  var FRAME = {                                                  // what each place must show: x0, x1 (along the ground from the caver), z0, z1
    none: [-0.95, 1.55, -0.12, 2.05], slope: [-0.75, 1.75, -0.12, 2.02], flat: [-0.75, 1.75, -0.12, 2.02], A: [-0.6, 4.05, -0.2, 2.15], B: [-0.6, 4.05, -0.2, 2.15], C: [-0.7, 3.5, -0.2, 4.45], D: [-0.7, 3.5, -1.35, 2.05]
  };
  function drawScene(c, w, h, st) {
    var b = st.b, key = st.si === undefined ? 'none' : STEPS[st.si].key, f = FRAME[key], F = Math.max(13, Math.min(20, w * 0.028));
    var s = Math.min(w / (f[1] - f[0]), h / (f[3] - f[2])) * 0.97, hd = 0, az = -20;
    if (key === 'B') { hd = -90; az = -110; if (b.kind === 'find') { var k = ease((st.t - 0.2) / 1.2); hd = -90 * k; az = -20 - 90 * k; } }
    var bg = c.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#DCE5ED'); bg.addColorStop(1, C.paper); c.fillStyle = bg; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(47,108,170,.13)'; c.lineWidth = 1.2;     // contour lines, as on the page headers
    for (var i = 0; i < 6; i++) { c.beginPath(); c.ellipse(w * 0.82, h * 0.1, w * (0.1 + i * 0.075), h * (0.09 + i * 0.085), -0.25, 0, 7); c.stroke(); }
    // the frame's middle, turned with the camera
    var mid = (f[0] + f[1]) / 2, ma = (az + 20) * D2R, V = new View(c, az, 11, s, [mid * Math.cos(ma), mid * Math.sin(ma), (f[2] + f[3]) / 2], w / 2, h / 2);
    var U = null, dir = qRot(yaw(hd), qRot(pitch(st.si > 1 ? STEPS[st.si].pitch : 0), [1, 0, 0])), LEN = key === 'C' || key === 'D' ? 3.0 : 3.1, tgt = null;
    if (st.si > 1) tgt = add(qRot(yaw(hd), heldAt(STEPS[st.si].pitch)), dir, LEN);

    if (key === 'D') { ground(V, -12, 12, -5, 7, -1.0, C.tanD); prism(V, [[-9, -1.0], [0.62, -1.0], [0.5, 0], [-9, 0]], -2.2, 4, C.rock, C.tan); }
    else ground(V, -12, 12, -5, 5.5, 0);
    if (key === 'A' || key === 'B' || key === 'C') {
      var AX = 0.5 + 3.1;
      if (key === 'C') prism(V, [[3.05, 0], [3.7, 0], [3.7, 5.2], [2.52, 5.2], [2.52, 3.1], [2.8, 2.75], [2.95, 1.6]], -0.9, 1.6, C.rock, C.rockT);
      else prism(V, [[AX, 0], [AX + 1.1, 0], [AX + 1.0, 2.0], [AX, 2.25]], -0.9, 1.6, C.rock, C.rockT);
      if (key !== 'C') mark(V, [AX, 0, 1.34], [-1, 0, 0], 'A', key === 'A' && st.beam, F);
      if (key === 'B') {
        tree(V, 0, -3.75, 2.6);
        var o = [], j; for (j = 0; j <= 20; j++) { var an = -90 * j / 20 * D2R; o.push([Math.cos(an) * 0.95, Math.sin(an) * 0.95, 0.01]); }
        if (b.kind === 'find') { V.line(o, C.blue, -3, [2, 7]); text(V, [0.9 * Math.cos(-0.78), 0.9 * Math.sin(-0.78), 0], '90°', C.blue, F, 0, F * 0.9); }
      }
    }
    if (key === 'D') prism(V, [[2.1, -1.0], [3.1, -1.0], [3.0, -0.72], [2.3, -0.78]], -0.5, 0.5, C.rock, C.rockT);
    if (tgt) {
      var nm = key === 'D' ? [-0.12, 0, 0.99] : key === 'B' ? [0, 1, 0] : [-1, 0, 0];
      if (key === 'D') tgt = [2.55, -0.02, -0.75]; if (key === 'C') tgt = [2.51, -0.02, 3.65];
      if (key !== 'A') mark(V, tgt, nm, key, st.beam, F);
      if (key === 'A') tgt = [3.6, 0, 1.34];
    }
    shadow(V, 0.02, 0, 0.005, 0.36);
    if (key === 'slope') {
      var u = qRot(SQ, [1, 0, 0]), lo = add(ROCKC, u, -0.46), hi = add(ROCKC, u, 0.5);
      shadow(V, 0.9, 0, 0.005, 0.6);
      prism(V, [[lo[0] - 0.05, 0], [hi[0] + 0.14, 0], [hi[0] + 0.05, hi[2] - 0.05], [hi[0], hi[2]], [lo[0], lo[2]]], -0.34, 0.42, C.rock, C.rockT);
      var p0 = [lo[0] + 0.05, -0.345, lo[2] + 0.03], arc = []; for (i = 0; i <= 10; i++) { var g = SLOPE * i / 10 * D2R; arc.push([p0[0] + Math.cos(g) * 0.55, -0.345, p0[2] + Math.sin(g) * 0.55]); }
      V.line([p0, add(p0, [0.75, 0, 0])], C.blue, -2, [5, 5]); V.line(arc, C.blue, -2.5); text(V, [p0[0] + 0.42, -0.345, p0[2]], '20–40°', C.blue, F, 0, F * 1.1);
    }
    if (key === 'flat') { shadow(V, 0.85, 0, 0.005, 0.6); prism(V, [[0.42, 0], [1.3, 0], [1.24, 0.92], [0.4, 0.92]], -0.36, 0.42, C.rock, C.rockT); }
    if (b.kind === 'metal') {                                     // what stays behind
      var g0 = V.p([-0.55, 0.1, 0.24]), z = s * 0.9; c.save(); c.translate(g0[0], g0[1]); c.scale(z, z);
      c.fillStyle = '#30373D'; rr(c, -0.2, -0.14, 0.09, 0.17, 0.015); c.fill(); c.fillStyle = C.level; c.fillRect(-0.19, -0.125, 0.07, 0.13);
      c.strokeStyle = '#8A5300'; c.lineWidth = 0.018; c.beginPath(); c.arc(-0.04, -0.02, 0.035, 0, 7); c.stroke(); c.beginPath(); c.moveTo(-0.01, 0); c.lineTo(0.06, 0.03); c.moveTo(-0.02, 0.01); c.lineTo(0.02, 0.055); c.stroke();
      c.strokeStyle = '#30373D'; c.lineWidth = 0.022; c.beginPath(); c.ellipse(0.17, 0, 0.075, 0.04, 0, 0, 7); c.stroke(); c.fillStyle = C.orange; rr(c, 0.2, -0.04, 0.07, 0.06, 0.012); c.fill(); c.restore();
      var bl = V.p([-0.53, 0.1, 0.24]); c.strokeStyle = C.red; c.lineWidth = Math.max(2.5, s * 0.02); c.beginPath(); c.ellipse(bl[0], bl[1] - s * 0.02, s * 0.33, s * 0.2, 0, 0, 7); c.stroke(); c.beginPath(); c.moveTo(bl[0] - s * 0.235, bl[1] - s * 0.16); c.lineTo(bl[0] + s * 0.235, bl[1] + s * 0.12); c.stroke();
    }
    caver(V, st, hd, function () {
      var wq = qMul(yaw(hd), st.q), wp = qRot(yaw(hd), st.pos);
      U = drawUnit(V, wp, wq, K, { press: st.press });
      if (st.beam && tgt) V.line([U.laser, tgt], C.red, -Math.max(2, s * 0.014));
    });
    if (st.si !== undefined && st.beam && tgt) { var d = V.p(tgt); c.fillStyle = C.red; c.beginPath(); c.arc(d[0], d[1], Math.max(3, 0.032 * s), 0, 7); c.fill(); }
  }

  /* the unit close up, seen from behind the caver */
  function drawClose(c, w, h, st, still) {
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
    var key = st.si === undefined ? 'none' : STEPS[st.si].key, k = 0.01, F = Math.max(12, Math.min(17, w * 0.06));
    var table = (key === 'slope' || key === 'flat') && st.b.kind === 'hold', held = st.si > 1, s = Math.min(w, h * 1.12) / (table ? 2.2 : held ? 1.95 : 1.4), cz = table ? 0.26 : 0;
    var V = new View(c, -66, key === 'D' ? 66 : key === 'C' ? 6 : 30, s, [0.12, 0, cz], w * 0.5, h * 0.55), pos = [0, 0, 0];
    if (table) {
      var n = key === 'slope' ? SN : [0, 0, 1], Q = key === 'slope' ? SQ : yaw(0), lift = (st.lift || 0) * 0.35;
      V.poly([[-0.92, -0.86], [0.92, -0.86], [0.92, 0.86], [-0.92, 0.86]].map(function (a) { return qRot(Q, [a[0], a[1], 0]); }), C.rockT, C.rockD, 1.5);
      if (key === 'slope') { text(V, qRot(Q, [0.8, 0.52, 0]), 'UPHILL', C.ink2, F * 0.86); text(V, qRot(Q, [-0.9, 0.05, 0]), 'DOWNHILL', C.ink2, F * 0.86); }
      pos = add([0, 0, 0], n, standOff(st.q, n) * k + lift);
      if (lift < 0.01) V.poly(PLAN.map(function (a) { var p = add(pos, qRot(st.q, [a[0], a[1], -ZC]), k), d = p[0] * n[0] + p[1] * n[1] + p[2] * n[2]; return add(p, n, -d); }), 'rgba(28,34,38,.16)');
    }
    var fwd = qRot(st.q, [1, 0, 0]), up = qRot(st.q, [0, 0, 1]), a0, a1;
    function laser() {
      var o = add(add(pos, fwd, 52.5 * k), qRot(st.q, [0, 5, 0]), k), L = table ? (Math.abs(fwd[2]) > 0.9 ? 0.5 : 0.62) : 1.15;
      if (fwd[2] < -0.9 || !(table || st.beam)) return;
      if (!table) { V.line([o, add(o, fwd, L)], C.red, -Math.max(3, s * 0.03)); return; }
      arrowTo(o, add(o, fwd, L * 0.8), C.red);                    // on the rock there is no beam to follow: an arrow shows the laser end
    }
    function arrowTo(a, b, col) {
      var p = V.p(a), q = V.p(b), dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), z = s * 0.09; if (l < 4) return; dx /= l; dy /= l;
      c.strokeStyle = c.fillStyle = col; c.lineWidth = Math.max(4, s * 0.05); c.lineCap = 'butt'; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0] - dx * z, q[1] - dy * z); c.stroke();
      c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(q[0] - dx * z * 1.7 - dy * z, q[1] - dy * z * 1.7 + dx * z); c.lineTo(q[0] - dx * z * 1.7 + dy * z, q[1] - dy * z * 1.7 - dx * z); c.fill();
    }
    function arrow() {
      a0 = add(add(pos, up, 24 * k), fwd, -0.15); a1 = add(add(pos, up, 72 * k), fwd, -0.15); if (table && up[2] < -0.5) return; arrowTo(a0, a1, C.blue);
      var tip = V.p(a1), o = V.p(a0), dx = tip[0] - o[0], dy = tip[1] - o[1]; if (Math.hypot(dx, dy) < s * 0.2) return;
      if (dx < -s * 0.2) text(V, a1, 'screen', C.blue, F, F * 0.4, -F * 1.1); else text(V, a1, 'screen', C.blue, F, F * 0.8, -F * 0.3, 'left');
    }
    var laserFar = V.raw(fwd)[2] > 0, upFar = V.toward(up) < 0;
    if (laserFar) laser(); if (upFar) arrow();
    var U = drawUnit(V, pos, st.q, k, { press: st.press, screen: function (x) { drawScreen(x, st); } });
    if (!laserFar) laser();
    if (!still && st.press && U.selSeen) { var e = V.p(U.sel); c.strokeStyle = C.orange; c.lineWidth = 3; c.beginPath(); c.arc(e[0], e[1], s * 0.15 + 3 * Math.sin(st.t * 14), 0, 7); c.stroke(); }
  }

  /* ---- the player ---- */
  function el(t, cls, html) { var e = document.createElement(t); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }
  function fit(cv, ratio) {
    var w = cv.clientWidth, h = Math.round(w * ratio), d = Math.min(3, window.devicePixelRatio || 1); if (!w) return null;
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    var c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); return { c: c, w: w, h: h };
  }
  function mount(root) {
    root.classList.add('calib');
    var chips = el('div', 'cb-chips'), title = el('div', 'cb-title'), n = el('p', 'cb-n'), big = el('p', 'cb-big'), sub = el('p', 'cb-sub');
    title.append(n, big, sub);
    var stage = el('div', 'cb-stage'), scene = el('canvas'), cue = el('div', 'cb-cue'); scene.setAttribute('role', 'img'); stage.append(scene, cue);
    var pair = el('div', 'cb-pair'), f1 = el('figure'), f2 = el('figure'), close = el('canvas'), scr = el('canvas', 'cb-scr');
    close.setAttribute('role', 'img'); scr.setAttribute('role', 'img');
    f1.append(close, el('figcaption', '', 'From behind you')); f2.append(scr, el('figcaption', '', 'The unit\'s screen')); pair.append(f1, f2);
    var bar = el('div', 'cb-bar'), back = el('button', 'cb-btn', 'Back'), play = el('button', 'cb-btn cb-play', 'Pause'), next = el('button', 'cb-btn cb-next', 'Next');
    [back, play, next].forEach(function (b) { b.type = 'button'; }); bar.append(back, play, next);
    var dots = el('div', 'cb-dots'); dots.setAttribute('aria-hidden', 'true');
    root.append(chips, title, stage, pair, bar, dots);
    CHAPTERS.forEach(function (nm, i) {
      var b = el('button', 'cb-chip', nm); b.type = 'button'; b.onclick = function () { go(BEATS.findIndex(function (x) { return x.ch === i; }), playing); }; chips.append(b);
    });
    var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var bi = 0, t = 0, playing = !still, vis = false, last = 0, raf = 0, shown = -1;
    function words() {
      var b = BEATS[bi];
      n.textContent = b.kind === 'hold' ? 'Step ' + (b.step + 1) + ' of 6 · Hold ' + (b.hold + 1) + ' of 4' : b.kind === 'find' ? 'Step ' + (b.step + 1) + ' of 6' : b.ch ? 'Last bit' : 'Get ready';
      big.textContent = b.title; sub.textContent = b.sub; title.setAttribute('aria-live', playing ? 'off' : 'polite');
      scene.setAttribute('aria-label', 'Caver with a TD-2. ' + b.title + '. ' + b.sub); close.setAttribute('aria-label', 'The TD-2 close up: ' + b.title); scr.setAttribute('aria-label', 'The TD-2 screen at this step');
      [].forEach.call(chips.children, function (e, i) { e.classList.toggle('on', i === b.ch); e.classList.toggle('past', i < b.ch); if (i === b.ch) { e.setAttribute('aria-current', 'step'); if (chips.scrollWidth > chips.clientWidth) chips.scrollLeft = e.offsetLeft - chips.clientWidth / 2 + e.offsetWidth / 2; } else e.removeAttribute('aria-current'); });
      dots.innerHTML = ''; BEATS.forEach(function (x, i) { if (x.ch === b.ch) dots.append(el('i', i < bi ? 'past' : i === bi ? 'on' : '')); });
      back.disabled = bi === 0; next.textContent = bi === BEATS.length - 1 ? 'Start over' : 'Next'; play.textContent = playing ? 'Pause' : 'Play'; shown = bi;
    }
    function draw() {
      if (shown !== bi) words();
      var b = BEATS[bi], st = stateAt(bi, t), a = fit(scene, scene.clientWidth < 560 ? 0.78 : 0.56), q = fit(close, 0.86), r = fit(scr, 0.75), s = '', cl = '';
      if (a) drawScene(a.c, a.w, a.h, st); if (q) drawClose(q.c, q.w, q.h, st);
      if (r) { r.c.save(); r.c.scale(r.w / 320, r.h / 240); drawScreen(r.c, st); r.c.restore(); }
      if (b.kind === 'hold') { if (st.taken) { s = 'Beep! Got it'; cl = 'ok'; } else if (st.turning) { s = 'Now lay it on its face'; cl = 'press'; } else if (st.count >= 0) { s = 'Keep still… ' + (3 - Math.min(2, Math.floor(st.count * 3))); cl = 'still'; } else if (t >= T_MOVE || st.b.step === 1 && st.b.hold === 2) { s = 'Press 1 (SEL), let go'; cl = 'press'; } else s = 'Get in position'; }
      if (b.kind === 'metal') s = 'It takes about 6 minutes';
      if (b.kind === 'menu') { s = '2 (MENU) down, 1 (SEL) picks'; cl = st.press ? 'press' : ''; }
      if (b.kind === 'find') { s = 'Then press 1 (SEL) to start'; cl = t > b.dur * 0.6 ? 'press' : ''; }
      if (b.kind === 'save') { s = t < 2.4 ? 'Press 2 (MENU) for Yes' : 'Now press 1 (SEL)'; cl = 'press'; }
      if (b.kind === 'done') { s = 'Saved'; cl = 'ok'; }
      if (cue.textContent !== s) cue.textContent = s; cue.className = 'cb-cue ' + cl;
    }
    function go(i, p) { bi = Math.max(0, Math.min(BEATS.length - 1, i)); t = still ? restT() : 0; playing = p; shown = -1; draw(); kick(); }
    function restT() { var b = BEATS[bi]; return b.kind === 'hold' ? (STEPS[b.step].holds[b.hold].first ? 2.6 : T_MOVE + 0.05) : b.dur - 0.05; }
    function frame(now) {
      raf = 0; var dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (!vis) return;
      t += dt;
      if (t >= BEATS[bi].dur) { if (!playing) { t = 0; } else if (bi < BEATS.length - 1) { bi++; t = 0; } else { playing = false; t = BEATS[bi].dur - 0.01; shown = -1; draw(); return; } }
      draw(); kick();
    }
    function kick() { if (raf || !vis || (still && !playing)) return; if (!playing && bi === BEATS.length - 1 && t >= BEATS[bi].dur - 0.02) return; last = performance.now(); raf = requestAnimationFrame(frame); }
    // Next and Back leave play mode: the one pose repeats until the reader is ready for the next
    next.onclick = function () { if (bi === BEATS.length - 1) go(0, !still); else go(bi + 1, false); };
    back.onclick = function () { go(bi - 1, false); };
    play.onclick = function () { if (playing) { playing = false; words(); paused(); } else { if (bi === BEATS.length - 1) { bi = 0; t = 0; } playing = true; words(); draw(); kick(); } };
    function paused() { if (raf) { cancelAnimationFrame(raf); raf = 0; } draw(); }
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { vis = e[e.length - 1].isIntersecting; if (vis && playing) kick(); }, { threshold: 0.15 }).observe(stage); else vis = true;
    if ('ResizeObserver' in window) new ResizeObserver(function () { draw(); }).observe(root); else window.addEventListener('resize', draw);
    waiting.push(draw); if (still) t = restT(); draw(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
    root.calib = { go: go, seek: function (i, x) { bi = i; t = x; playing = false; if (raf) { cancelAnimationFrame(raf); raf = 0; } draw(); }, beats: BEATS };
  }
  function pose(cv) {                                            // a still for the cheat sheet
    var n = +cv.getAttribute('data-calpose') - 1, bi = BEATS.findIndex(function (b) { return b.kind === 'hold' && b.step * 4 + b.hold === n; });
    function d() { var a = fit(cv, 0.86); if (a) drawClose(a.c, a.w, a.h, stateAt(bi, STEPS[BEATS[bi].step].holds[BEATS[bi].hold].first ? 3 : T_MOVE + 0.05), true); }
    waiting.push(d); d(); if ('ResizeObserver' in window) new ResizeObserver(d).observe(cv);
  }
  function start() {
    document.querySelectorAll('[data-calibrate]').forEach(mount); document.querySelectorAll('canvas[data-calpose]').forEach(pose);
    sheet.src = BASE + 'img/calibrate/screens.webp?v=01b29c94';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
