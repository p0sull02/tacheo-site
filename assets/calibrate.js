/* Tacheo TD-2 calibration walk-through. Copyright (C) 2026 Phillip M. Sullivan. All rights reserved.
   Mounts the animation into every <div data-calibrate></div> and a still pose into every <canvas data-calpose="N"> (N = Normal hold 1-24, or p1-p48 for Precision).
   Steps and order: buildPlan() / holdText() of the TD-2 firmware (1.17.93), Calibrate > Normal and > Precision > All sensors.
   assets/img/calibrate/screens.webp, screens-precision.webp: that firmware's own screens, 320 x 240 each, 6 to a row, in the order of the SCR_ numbers. */
(function () {
  'use strict';
  var ME = document.currentScript, BASE = ME ? ME.src.replace(/calibrate\.js.*$/, '') : 'assets/';
  var SCR_STAGE = 4, SCR_HOLD = 10, SCR_SAVE = 34, SCR_HINT = 37, SCR_TEMP = 38;   // Precision's sheet has its TEMPERATURE page at 60; FIRST TIME? follows it
  var C = { paper: '#F4F5F3', ink: '#1C2226', ink2: '#59636B', orange: '#FF671F', red: '#E3261B', blue: '#2F6CAA', blueD: '#234F7C',
    level: '#B9C3CF', tint: '#E6EBF1', tan: '#E1DCD2', tanD: '#CDC6B8', rock: '#C3C9CF', rockT: '#DDE1E5', rockD: '#A3ABB3', skin: '#D9A47C', ok: '#1E7B3A' };
  var D2R = Math.PI / 180, VIDEO = BASE + 'video/calibrate-td2.mp4?v=dc2386fe', VIDEO_P = BASE + 'video/calibrate-td2-precision.mp4?v=125206a8';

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
    this.ctx = ctx; this.s = scale; this.az = az; this.el = el;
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
      var top = base.slice(); top[ax === 'z' ? 2 : 1] += h; var a = circle(base, r, ax, 20), b = circle(top, ax === 'z' ? r * 0.68 : r, ax, 20), i, j, m;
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
  /* The same unit from the case CAD: the shell the site's 3-D viewer shows (assets/3d/td2.t3d), drawn with WebGL on one hidden
     canvas and copied into the pictures. drawUnit() above is what a browser that can't do that gets. */
  var GLX = null, SEL = [40.4, -20.1], MENU = [23, -20.1], R3 = 72;
  var TINT = { base: [0.30, 0.325, 0.345], lid: [0.44, 0.47, 0.495], black: [0.135, 0.145, 0.155], accent: [1, 0.40, 0.12], brass: [0.80, 0.62, 0.27] };
  // the file's box, longest side 1, to the frame used here in mm: x ahead, y left, z up from the bottom
  function mm(x, y, z) { return [y * 107 - 1, 4.76 - x * 107, z * 107 + 19.25]; }
  function readModel(buf) {
    var b = new Uint8Array(buf), hl = b[0] | b[1] << 8 | b[2] << 16, head = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + hl))), o = 4 + hl;
    var parts = head.parts.map(function (pt) {
      var nv = pt[1], ni = pt[2], a = [0, 1, 2].map(function () { var f = new Float32Array(nv), v = 0; for (var i = 0; i < nv; i++) { var z = b[o + i] | b[o + nv + i] << 8; v += z & 1 ? -((z + 1) >> 1) : z >> 1; f[i] = v / 4095 - 0.5; } o += 2 * nv; return f; });
      var vert = new Float32Array(nv * 6), i, q, nn = new Int8Array(buf.slice(o, o + 3 * nv)); o += 3 * nv;
      for (i = 0; i < nv; i++) { q = mm(a[0][i], a[1][i], a[2][i]); vert.set([q[0], q[1], q[2], nn[nv + i] / 127, -nn[i] / 127, nn[2 * nv + i] / 127], i * 6); }
      var idx = new Uint32Array(ni), hi = -1; for (i = 0; i < ni; i++) { var c = b[o + i] | b[o + ni + i] << 8 | b[o + 2 * ni + i] << 16, v = hi + 1 - c; idx[i] = v; if (v > hi) hi = v; } o += 3 * ni;
      return { tint: TINT[pt[0]] || TINT.lid, black: pt[0] === 'black', lid: pt[0] === 'lid', vert: vert, idx: idx };
    });
    // that shell has no underside: close it
    var und = []; PLAN.forEach(function (p) { und.push(p[0] * 0.985, p[1] * 0.985, 0.4, 0, 0, -1); });
    parts.push({ tint: TINT.base, vert: new Float32Array(und), idx: new Uint32Array([].concat.apply([], PLAN.slice(2).map(function (_, i) { return [0, i + 1, i + 2]; }))) });
    parts.push({ tint: [0.02, 0.05, 0.06], vert: new Float32Array([-46, -18.5, 35.8, 0, 0, 1, 6.6, -18.5, 35.8, 0, 0, 1, 6.6, 18.5, 35.8, 0, 0, 1, -46, 18.5, 35.8, 0, 0, 1]), idx: new Uint32Array([0, 1, 2, 0, 2, 3]) });   // the dark edge round the glass
    var e = head.screen;
    return { parts: parts, glass: [mm(e[0], e[1], e[2]), mm(e[3], e[4], e[5])] };
  }
  function glStart(model) {
    var cv = document.createElement('canvas'), gl = cv.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true }); if (!gl) return null;
    function sh(t, src) { var o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }
    function prog(v, f) { var p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.bindAttribLocation(p, 0, 'p'); gl.bindAttribLocation(p, 1, 'n'); gl.linkProgram(p); var u = {}; ['q', 'cam', 'eye', 'tint', 'sel', 'menu', 'press', 'lid'].forEach(function (k) { u[k] = gl.getUniformLocation(p, k); }); return { p: p, u: u }; }
    var PUT = 'uniform mat3 q,cam;vec4 put(vec3 a){vec3 v=cam*(q*(a-vec3(0.,0.,17.)));return vec4(v.x/' + R3 + '.,v.y/' + R3 + '.,v.z/200.,1.);}';
    var solid = prog('attribute vec3 p,n;uniform vec3 tint;uniform vec2 sel,menu;uniform vec2 press;varying vec3 col,nw,at;' + PUT +
      'void main(){vec3 a=p,t=tint;if((press.x>.5&&distance(a.xy,sel)<8.3||press.y>.5&&distance(a.xy,menu)<8.3)&&a.z>32.){t=vec3(1.,.4,.12);a.z-=1.6;}gl_Position=put(a);nw=q*n;col=t;at=p;}',
      'precision highp float;varying vec3 col,nw,at;uniform vec3 eye;uniform float lid;void main(){vec3 col1=col;' +
      'if(lid>.5&&(at.z>32.6&&at.x>-49.&&at.x<8.6&&abs(at.y)<22.||at.z>31.2&&at.x>8.&&at.x<49.5&&at.y>-31.5&&at.y<28.5))col1=vec3(.17,.18,.19);vec3 n=normalize(nw);float e=dot(n,eye);if(e<0.)n=-n;' +
      'float l=.62+.34*max(0.,dot(n,normalize(vec3(-.45,-.5,.75))))+.16*n.z;float g=pow(max(0.,dot(n,normalize(eye+normalize(vec3(-.45,-.5,.75))))),26.)*.16;' +
      'gl_FragColor=vec4(col1*l*mix(.6,1.,smoothstep(0.,.28,abs(e)))+g,1.);}');
    var flat = prog('attribute vec3 p;attribute vec2 n;varying vec2 t;' + PUT + 'void main(){gl_Position=put(p);t=n;}', 'precision mediump float;varying vec2 t;uniform sampler2D s;void main(){gl_FragColor=vec4(texture2D(s,t).rgb,1.);}');
    function mesh(vert, n2, idx) {
      var va = gl.createVertexArray(), st = (3 + n2) * 4; gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, vert, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, n2, gl.FLOAT, false, st, 12);
      return { va: va, n: idx.length };
    }
    var parts = model.parts.map(function (p) { var m = mesh(p.vert, 3, p.idx); m.tint = p.tint; m.black = p.black; m.lid = p.lid; return m; });
    // the glass: its text runs from the laser end to the back, its top is on the button side
    var a = model.glass[0], b = model.glass[1], x0 = Math.max(a[0], b[0]), x1 = Math.min(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]), z = a[2];
    var glass = mesh(new Float32Array([x0, y0, z, 0, 0, x1, y0, z, 1, 0, x0, y1, z, 0, 1, x1, y1, z, 1, 1]), 2, new Uint32Array([0, 1, 2, 2, 1, 3]));
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.enable(gl.DEPTH_TEST);
    var page = document.createElement('canvas'); page.width = 640; page.height = 480; var pc = page.getContext('2d'); pc.scale(2, 2);
    return { lost: function () { return gl.isContextLost(); }, draw: function (px, q, az, el, opt) {
      px = Math.max(16, Math.min(1600, Math.round(px))); if (cv.width !== px) cv.width = cv.height = px;
      gl.viewport(0, 0, px, px); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      var Q = qRot(q, [1, 0, 0]).concat(qRot(q, [0, 1, 0]), qRot(q, [0, 0, 1])), A = az * D2R, E = el * D2R, ca = Math.cos(A), sa = Math.sin(A), ce = Math.cos(E), se = Math.sin(E);
      var CAM = [ca, -sa * se, -sa * ce, sa, ca * se, ca * ce, 0, ce, -se];
      function use(g) { gl.useProgram(g.p); gl.uniformMatrix3fv(g.u.q, false, Q); gl.uniformMatrix3fv(g.u.cam, false, CAM); }
      use(solid); gl.uniform3f(solid.u.eye, sa * ce, -ca * ce, se); gl.uniform2fv(solid.u.sel, SEL); gl.uniform2fv(solid.u.menu, MENU);
      parts.forEach(function (m) { gl.uniform3fv(solid.u.tint, m.tint); gl.uniform1f(solid.u.lid, m.lid ? 1 : 0); gl.uniform2f(solid.u.press, m.black && opt.press ? 1 : 0, m.black && opt.menu ? 1 : 0); gl.bindVertexArray(m.va); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); });
      if (opt.screen) opt.screen(pc); else { pc.fillStyle = '#000C10'; pc.fillRect(0, 0, 320, 240); }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page); gl.generateMipmap(gl.TEXTURE_2D);
      use(flat); gl.bindVertexArray(glass.va); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_INT, 0);
      return cv;
    } };
  }
  var KEPT = {}, BRASS = '#D9A62E';
  function unit(V, pos, q, k, opt) {                              // draws it either way; gives back where its parts are
    opt = opt || {};
    if (!GLX || GLX.lost()) return drawUnit(V, pos, q, k, opt);
    var c = V.ctx, m = c.getTransform ? c.getTransform().a : 1, half = R3 * k * V.s, o = V.p(pos);
var px = half * 2 * m * (half * m > 400 ? 1 : 1.5), slot = opt.slot && !opt.still && (KEPT[opt.slot] = KEPT[opt.slot] || { cv: document.createElement('canvas') });
    var key = [Math.round(px), V.az.toFixed(2), V.el, q.map(function (v) { return v.toFixed(4); }), !!opt.press, !!opt.menu, opt.sig, sheetOk, sheetPOk].join();
    if (!slot || slot.key !== key) {
      var got = GLX.draw(px, q, V.az, V.el, opt);
      if (slot) { slot.key = key; slot.cv.width = got.width; slot.cv.height = got.height; slot.cv.getContext('2d').drawImage(got, 0, 0); }
    }
    c.drawImage(slot ? slot.cv : got, o[0] - half, o[1] - half, half * 2, half * 2);
    function W(p) { return add(pos, qRot(q, [p[0], p[1], p[2] - ZC]), k); }
    return { laser: W([52.5, -7, 17]), sel: W([SEL[0], SEL[1], 38.5]), menu: W([MENU[0], MENU[1], 38.5]), selSeen: V.toward(qRot(q, [0, 0, 1])) > 0.05, W: W };
  }
  // how far the unit's middle stands off a surface with normal n
  function standOff(q, n) {
    var m = 0; PLAN.concat([]).forEach(function (a) { [0, 39].forEach(function (z) { if (z === 39 && (Math.abs(a[1]) > 35)) return; var p = z ? [a[0] > 0 ? 40 : -48, a[1] > 0 ? 20 : -20, 39] : [a[0], a[1], 0]; var w = qRot(q, [p[0], p[1], p[2] - ZC]); m = Math.min(m, w[0] * n[0] + w[1] * n[1] + w[2] * n[2]); }); [32].forEach(function (z) { var w = qRot(q, [a[0], a[1], z - ZC]); m = Math.min(m, w[0] * n[0] + w[1] * n[1] + w[2] * n[2]); }); });
    return -m;
  }

  /* ---- the plan: 6 steps of 4 holds ---- */
  var ROLLS = ['Screen up', 'Screen right', 'Screen down', 'Screen left'];
  var ROLLS8 = ['Screen up', 'Screen up and right', 'Screen right', 'Screen down and right', 'Screen down', 'Screen down and left', 'Screen left', 'Screen up and left'];
  var FEEL = 'Press 1 by feel. Brass screw stays on the station.';
  function slopeHolds(turn) {                                    // turn: the set's heading on the slope, deg clockwise from uphill
    var names = turn ? ['Up and right', 'Down and right', 'Down and left', 'Up and left'] : ['Laser uphill', 'Laser right', 'Laser downhill', 'Laser left'];
    return names.map(function (n, i) {
      return { big: n, small: turn ? (i ? 'Quarter turn. Screen still up.' : 'Laser halfway between uphill and right. Screen up.') : i ? 'Quarter turn. Screen still up.' : 'Lay it down. Screen up.', q: qMul(SQ, yaw(-turn - i * 90)) };
    });
  }
  function flatHolds(turn) {
    var T = yaw(-turn), tail = turn ? ', turned 45°' : '';
    return [['Screen up', turn ? 'Lay it flat, 45° round from the first time.' : 'Lay it flat.', yaw(0)], ['Laser up', 'Stand it on its back end. Steady it.', pitch(90)],
      ['Screen down', 'Press 1 first. Then lay it on its face, within 3 seconds.', roll(180)], ['Laser down', 'Stand it on its laser end. Steady it.', qMul(yaw(180), pitch(-90))]]
      .map(function (h, i) { return { big: h[0] + tail, small: h[1], q: qMul(T, h[2]), first: i === 2 }; });
  }
  function plan(prec) {
    var scr = prec ? 12 : SCR_HOLD, steps = [], beats;
    function marks(ch) {
      [['A', 'Pick mark A', 'Brass screw on the station. Aim at something level, 10 ft or more away.', 0], ['B', 'Turn 90°. Pick mark B', 'Same station. Level again, 10 ft or more away.', 0],
        ['C', 'Pick mark C, up high', 'Same station. 45 degrees up or steeper, 10 ft or more away.', 47], ['D', 'Pick mark D, down low', 'Same station. 45 degrees down or steeper, 10 ft or more away.', -47]]
        .forEach(function (m, i) {
          var names = prec ? ROLLS8 : ROLLS, deg = 360 / names.length;
          steps.push({ key: m[0], name: 'Mark ' + m[0], mark: true, ch: ch + i, find: m[1], say: m[2], pitch: m[3], holds: names.map(function (n, j) {
            return { big: n, q: qMul(pitch(m[3]), roll(j * deg)), small: !j ? 'Brass screw on the station. Dot on ' + m[0] + '.' : j * deg === 180 ? FEEL : (prec ? 'Roll 45 degrees' : 'Roll a quarter turn') + '. Brass screw stays on the station, dot on ' + m[0] + '.' };
          }) });
        });
    }
    steps.push({ key: 'slope', name: 'Slope', ch: 1, find: 'Find a sloped rock', say: 'About 20 to 40 degrees. No need to measure it.', holds: slopeHolds(0) });
    steps.push({ key: 'flat', name: 'Flat', ch: prec ? 1 : 2, find: 'Find a flat spot', say: 'Level rock or wood. Not metal.', holds: flatHolds(0) });
    if (prec) {
      steps.push({ key: 'slope', name: 'Slope', ch: 2, find: 'Same slope, turned 45°', say: 'Start with the laser 45 degrees round from the first time.', holds: slopeHolds(45) });
      steps.push({ key: 'flat', name: 'Flat', ch: 2, find: 'Flat again, turned 45°', say: 'The same four positions, turned 45 degrees from the first time.', holds: flatHolds(45) });
    }
    marks(3);
    var last = steps[steps.length - 1].ch + 1;
    beats = [
      { ch: 0, kind: 'metal', dur: 5, title: 'Get away from metal', sub: 'Go outside. Unplug USB. Put phone, keys and lamp down a few steps away.', scr: null },
      { ch: 0, kind: 'station', dur: 6, title: 'Pick a station', sub: 'A solid rock or tree. Marks A to D are all shot from it. Never hold the unit in the air.', scr: null },
      { ch: 0, kind: 'ext', dur: 6, title: 'Got the rod extender?', sub: 'Screw it on first. Run Calibrate > Factory > Laser distance. Do every mark from its tip.', scr: null },
      { ch: 0, kind: 'menu', dur: 12, title: 'Start it on the unit', sub: 'Menu > Calibrate > ' + (prec ? 'Precision' : 'Normal') + ' > All sensors. At “First time?”, 2 skips the unit’s guide.' }
    ];
    steps.forEach(function (s, si) {
      beats.push({ ch: s.ch, kind: 'find', step: si, dur: 4, title: s.find, sub: s.say, scr: (prec ? 4 : SCR_STAGE) + si });
      s.holds.forEach(function (h, hi) { h.n = scr - (prec ? 11 : SCR_HOLD - 1); beats.push({ ch: s.ch, kind: 'hold', step: si, hold: hi, dur: 4.8, title: h.big, sub: h.small, scr: scr++ }); });
    });
    beats.push({ ch: last, kind: 'save', dur: 7, title: 'Save it', sub: 'Yes is already lit: press 1 (SEL). Asked to replace? Press 1 again. Let it finish.' });
    beats.push({ ch: last, kind: 'done', dur: 4.5, title: 'Done!', sub: 'Your TD-2 is calibrated. Now check it: shoot one leg forward, then back.', scr: prec ? 62 : SCR_SAVE + 2 });
    return { prec: prec, steps: steps, beats: beats, chapters: prec ? ['Ready', 'Set 1', 'Set 2', 'A', 'B', 'C', 'D', 'Save'] : ['Ready', 'Slope', 'Flat', 'A', 'B', 'C', 'D', 'Save'] };
  }
  var SLOPE = 30, SQ = pitch(SLOPE), SN = qRot(SQ, [0, 0, 1]);
  var NORMAL = plan(false), PRECISION = plan(true);
  var T_MOVE = 0.9, T_PRESS = 1.6, T_READ = 4.0;                   // in a hold: move, press 1, 3 - 2 - 1, taken

  var sheet = new Image(), sheetP = new Image(), sheetOk = false, sheetPOk = false, waiting = [];
  sheet.onload = function () { sheetOk = true; waiting.forEach(function (f) { f(); }); };
  sheetP.onload = function () { sheetPOk = true; waiting.forEach(function (f) { f(); }); };
  function blit(c, i, p) { if (p ? sheetPOk : sheetOk) c.drawImage(p ? sheetP : sheet, (i % 6) * 320, Math.floor(i / 6) * 240, 320, 240, 0, 0, 320, 240); else { c.fillStyle = '#000C10'; c.fillRect(0, 0, 320, 240); } }
  function drawScreen(c, st) {                                   // the unit's page, 320 x 240
    if (st.scr === null || st.scr === undefined) { c.fillStyle = '#000C10'; c.fillRect(0, 0, 320, 240); return; }
    blit(c, st.scr, st.prec);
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
  var TIP = [-54.5, 0, 25.25 - ZC], STN = [0.30, 0, 1.30], SIDE = [-0.24, 0.34];   // the rear pointer on the unit; the station's point; the caver stands beside it
  var XTIP = [-88, 0, 25.25 - ZC];                              // the point of the Measuring Rod Extender, 40 mm behind the case
  function onStation(q, x) { return add(STN, qRot(q, x ? XTIP : TIP), -K); }
  function extender(V, tip, fwd, k) {                            // the orange screw-on point, from its tip to the back of the case
    [[2, 17, 5.5], [15, 25, 8.8], [24, 35, 11.8], [34, 40, 8.8]].forEach(function (g) { V.line([add(tip, fwd, g[0] * k), add(tip, fwd, g[1] * k)], g[2] > 11 ? '#E0560F' : C.orange, g[2] * k); });
  }
  function place(s, q) {
    if (s.key === 'slope') return add(ROCKC, SN, standOff(q, SN) * K);
    if (s.key === 'flat') return add(TABLE, [0, 0, 1], standOff(q, [0, 0, 1]) * K);
    return onStation(q);
  }
  var REST_Q = pitch(-8), REST_P = [0.42, -0.06, 1.12];

  function stateAt(P, bi, t) {
    var b = P.beats[bi], S = P.steps[b.step], st = { S: S, plan: P, b: b, t: t, scr: b.scr, count: -1, press: false, beam: false, q: REST_Q, pos: REST_P, hands: 1, si: b.step, taken: false };
    if (b.kind === 'station' || b.kind === 'ext') { st.ext = b.kind === 'ext'; st.q = yaw(0); st.pos = onStation(st.q, st.ext); }
    st.prec = P.prec && b.kind !== 'save';                        // the save question is the same one
    if (b.kind === 'menu') {                                     // menu, Calibrate, All sensors, the temperature warning, the intro, First time?
      var temp = P.prec ? 60 : SCR_TEMP, pages = [0, 1, 2, temp, 3, temp + 1], m = Math.min(5, Math.floor(t / (b.dur / 6))), down = t / (b.dur / 6) - m > 0.72 && t < b.dur;
      st.scr = pages[m]; st.page = m; st.press = down && m < 5; st.menu = down && m === 5;
    }
    if (b.kind === 'save') { st.scr = SCR_SAVE; st.press = t > 3.5; }
    if (b.kind === 'find') {
      var aim = S.mark; st.beam = aim && t > 1.6;
      if (aim) { var e = ease((t - 0.6) / 1.0); st.q = qSlerp(yaw(0), S.holds[0].q, e); st.pos = onStation(st.q); }
    }
    if (b.kind === 'hold') {
      var h = S.holds[b.hold], from, fp;
      if (b.hold) { from = h.first ? S.holds[0].q : S.holds[b.hold - 1].q; fp = place(S, from); if (h.first) fp = add(fp, [0, 0, 1], 0.12); } else if (S.mark) { from = h.q; fp = place(S, h.q); } else { from = REST_Q; fp = REST_P; }
      // on its face the buttons are out of reach: press first, turn it over in the 3 seconds (it only has to be still when they are up)
      var on = h.first ? 0.9 : T_PRESS, mv = h.first ? (t - 1.0) / 1.1 : t / T_MOVE, k = ease(mv), to = place(S, h.q);
      st.q = qSlerp(from, h.q, k); st.pos = S.mark ? onStation(st.q) : mix(fp, to, k);
      if (!S.mark && k > 0 && k < 1) st.pos = add(st.pos, S.key === 'flat' ? [0, 0, 1] : SN, Math.sin(k * Math.PI) * 0.13);
      st.beam = !!S.mark;
      st.lift = Math.sin(Math.max(0, Math.min(1, mv)) * Math.PI); st.press = t > (h.first ? 0.25 : T_MOVE + 0.15) && t < on;
      if (t >= on && t < T_READ) st.count = (t - on) / (T_READ - on);
      st.turning = h.first && t >= on && t < 2.1;
      st.taken = t >= T_READ;
      st.hands = S.mark || (S.key === 'flat' && b.hold % 2) ? 1 : t < T_PRESS + (h.first ? 0.6 : 0) ? 1 : 1 - ease((t - T_PRESS - (h.first ? 0.6 : 0)) / 0.4);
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
    if (st.b.kind === 'hold' || st.b.kind === 'find') { var s = st.S; if (s.pitch !== undefined) look = s.pitch * 0.62; else look = -34; }
    if (st.b.kind === 'done') { look = 4; }
    var stn = (st.S && st.S.mark) || st.b.kind === 'station' || st.ext, by = stn ? SIDE : [0, 0];
    function L(p) { return qRot(H, [p[0] + by[0], p[1] + by[1], p[2]]); }
    function D(p) { return qRot(H, p); }
    var lean = stn ? 0.17 : st.S && !st.S.mark && st.b.kind === 'hold' ? 0.12 : 0.03, pel = [0, 0, 0.94], ch = [lean, 0, 1.42];
    var suit = C.blue, suitD = C.blueD, boot = '#2A3035', glove = '#30373D';
    function leg(y, x, col) { var f = limb(V, L([0, y, 0.92]), L([x, y * 1.35, 0.09]), 0.425, 0.425, D([1, 0, 0]), 0.165, 0.125, col); V.line([L([x - 0.03, y * 1.35, 0.05]), L([x + 0.14, y * 1.35, 0.045])], boot, 0.10); V.line([L([x, y * 1.35, 0.06]), L([x, y * 1.35, 0.17])], boot, 0.13); return f; }
    var pos = add(st.pos, [-by[0], -by[1], 0]), off = st.hands < 1 ? (1 - st.hands) * 0.16 : 0, r = 0.075;
    var hl = [pos[0] - 0.03 - off * 0.8, pos[1] + r + off * 0.4, pos[2] - 0.02 + off], hr = [pos[0] - 0.03 - off * 0.8, pos[1] - r - off * 0.4, pos[2] - 0.01 + off];
    if (stn) { hl = add(add(pos, [0.05, 0.05, 0.035]), [0, 0, 0]); hr = add(pos, [0.02, 0.03, -0.055]); }   // both hands press it back onto the rock
    function arm(y, h, col) { var a = [ch[0], y, 1.40], e = limb(V, L(a), L(h), 0.31, 0.30, D([-0.25, y * 1.4, -1]), 0.115, 0.09, col); V.line([e, e], glove, 0.105); }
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
    if (stn) arm(-0.2, hr, shade(C.blue, 1.12));                  // the arms reach round behind the rock, so its point and the pointer stay in view
    drawUnitNow();
    if (stn) { V.line([L(add(hr, [0, -0.09, 0])), L(add(hr, [0.03, -0.09, 0.004]))], glove, 0.055); } else arm(-0.2, hr, shade(C.blue, 1.12));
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
    var top = V.p(m)[1] - 0.17 * V.s - F * 1.8 < 0; text(V, m, letter, C.ink, F * 1.35, top ? 0.17 * V.s + F * 0.7 : 0, top ? 0 : -0.17 * V.s - F * 1.0);
  }
  function tree(V, x, y, h) { V.line([[x, y, 0], [x, y, h]], '#8E7F6C', 0.34); V.line([[x, y, 0.1], [x, y, h]], '#A39480', 0.2); }

  var FRAME = {                                                  // what each place must show: x0, x1 (along the ground from the caver), z0, z1
    none: [-0.95, 1.55, -0.12, 2.05], slope: [-0.75, 1.75, -0.12, 2.02], flat: [-0.75, 1.75, -0.12, 2.02], A: [-0.6, 4.05, -0.2, 2.15], B: [-0.6, 4.05, -0.2, 2.15], C: [-0.7, 3.5, -0.2, 4.45], D: [-0.7, 3.5, -1.35, 2.05]
  };
  function drawScene(c, w, h, st) {
    var b = st.b, key = st.S ? st.S.key : 'none', aimed = !!(st.S && st.S.mark), f = FRAME[key], F = Math.max(13, Math.min(30, w * 0.028, h * 0.05));
    var s = Math.min(w / (f[1] - f[0]), h / (f[3] - f[2])) * 0.97, hd = 0, az = -8;
    if (key === 'B') { hd = -90; az = -98; if (b.kind === 'find') { var k = ease((st.t - 0.2) / 1.2); hd = -90 * k; az = -8 - 90 * k; } }
    var bg = c.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#DCE5ED'); bg.addColorStop(1, C.paper); c.fillStyle = bg; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(47,108,170,.13)'; c.lineWidth = 1.2;     // contour lines, as on the page headers
    for (var i = 0; i < 6; i++) { c.beginPath(); c.ellipse(w * 0.82, h * 0.1, w * (0.1 + i * 0.075), h * (0.09 + i * 0.085), -0.25, 0, 7); c.stroke(); }
    // the frame's middle, turned with the camera
    var mid = (f[0] + f[1]) / 2, ma = (az + 8) * D2R, V = new View(c, az, 11, s, [mid * Math.cos(ma), mid * Math.sin(ma), (f[2] + f[3]) / 2], w / 2, h / 2);
    var U = null, dir = qRot(yaw(hd), qRot(pitch(aimed ? st.S.pitch : 0), [1, 0, 0])), tgt = null, stn = aimed || b.kind === 'station' || st.ext, VL = new View(c, az - hd, 11, s, [mid, 0, (f[2] + f[3]) / 2], w / 2, h / 2);
    if (aimed) tgt = add(qRot(yaw(hd), onStation(st.S.holds[0].q)), dir, 3.3);

    if (key === 'D') { ground(V, -14, 14, -16, 7, -1.0, C.tanD); prism(V, [[-9, -1.0], [0.82, -1.0], [0.70, 0], [-9, 0]], -2.2, 4, C.rock, C.tan); }
    else ground(V, -14, 14, -16, 5.5, 0);
    if (key === 'A' || key === 'B' || key === 'C') {
      var AX = 0.5 + 3.1;
      if (key === 'C') prism(V, [[3.05, 0], [3.7, 0], [3.7, 5.2], [2.52, 5.2], [2.52, 3.1], [2.8, 2.75], [2.95, 1.6]], -0.9, 1.6, C.rock, C.rockT);
      else prism(V, [[AX, 0], [AX + 1.1, 0], [AX + 1.0, 2.0], [AX, 2.25]], -0.9, 1.6, C.rock, C.rockT);
      if (key !== 'C') mark(V, [AX, 0, 1.284], [-1, 0, 0], key === 'A' || hd < -45 ? 'A' : '', key === 'A' && st.beam, F);
      if (key === 'B') {
        tree(V, 0, -3.75, 2.6);
        var o = [], j; for (j = 0; j <= 20; j++) { var an = -90 * j / 20 * D2R; o.push([Math.cos(an) * 0.95, Math.sin(an) * 0.95, 0.01]); }
        if (b.kind === 'find') { V.line(o, C.blue, -3, [2, 7]); text(V, [1.05 * Math.cos(-0.78), 1.05 * Math.sin(-0.78), 0], '90°', C.blue, F, F * 1.2, 0); }
      }
    }
    if (key === 'D') prism(V, [[1.8, -1.0], [2.85, -1.0], [2.7, -0.72], [1.95, -0.78]], -0.5, 0.5, C.rock, C.rockT);
    if (tgt) {
      var nm = key === 'D' ? [-0.12, 0, 0.99] : key === 'B' ? [0, 1, 0] : [-1, 0, 0];
      if (key === 'D') tgt = [2.23, -0.02, -0.75]; if (key === 'C') tgt = [2.51, -0.02, 3.65];
      if (key !== 'A' && !(key === 'B' && hd > -45)) mark(V, tgt, nm, key, st.beam, F);
      if (key === 'A') tgt = [3.6, 0, 1.284];
    }
    if (stn) shadow(VL, SIDE[0], SIDE[1], 0.005, 0.36); else shadow(V, 0.02, 0, 0.005, 0.36);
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
      if (stn) {                                                   // the station: a rock with a point for the pointer
        shadow(VL, 0.06, 0, 0.005, 0.34);
        prism(VL, [[-0.16, 0], [0.27, 0], [0.15, 0.6], [0.11, 1.10], [STN[0], STN[2]], [0.13, 1.45], [0.02, 1.47], [-0.07, 1.36], [-0.12, 0.7]], -0.15, 0.15, C.rock, C.rockT);
        text(VL, [0.05, -0.15, 0.72], 'station', C.ink, F, 0, 0);
      }
      U = unit(V, wp, wq, K, { slot: 'scene', press: st.press, menu: st.menu, sig: st.scr, screen: function (x) { drawScreen(x, st); } });
      if (stn) {
        if (st.ext) extender(V, STN, [1, 0, 0], K);
        var bp = qRot(yaw(hd), STN), bq = V.p(bp), br = Math.max(3, 0.024 * s); c.fillStyle = st.ext ? C.orange : BRASS; c.strokeStyle = C.ink; c.lineWidth = 1; c.beginPath(); c.arc(bq[0], bq[1], br, 0, 7); c.fill(); c.stroke();
        c.strokeStyle = C.orange; c.lineWidth = Math.max(2, 0.013 * s); c.beginPath(); c.arc(bq[0], bq[1], br * (2.1 + 0.3 * Math.sin(st.t * 5)), 0, 7); c.stroke();
        if (w > 330 && (b.kind === 'station' || st.ext || key === 'A' && !b.hold)) text(V, bp, st.ext ? 'extender tip on the station' : 'brass screw on the station', '#8A5300', F, F * 0.6, 0.16 * s + F * 1.1, 'left');
      }
      if (st.beam && tgt) V.line([U.laser, tgt], C.red, -Math.max(2, s * 0.014));
    });
    if (st.S && st.beam && tgt) { var d = V.p(tgt); c.fillStyle = C.red; c.beginPath(); c.arc(d[0], d[1], Math.max(3, 0.032 * s), 0, 7); c.fill(); }
  }

  /* the unit close up, square from the caver's right side: level looks level, and a steep aim shows its real angle */
  function drawClose(c, w, h, st, still) {
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
    var key = st.S ? st.S.key : 'none', k = 0.01, F = Math.max(12, Math.min(28, Math.min(w, h * 1.16) * 0.055)), hold = st.b.kind === 'hold';
    var brass = null, table = st.S && !st.S.mark && hold, held = (st.S && st.S.mark) || st.b.kind === 'station' || st.ext, up0 = key === 'C', dn = key === 'D', sl = key === 'slope';
    var s = Math.min(w, h * 1.16) / (table ? 2.3 : held ? 2.7 : 1.55), mid = table ? [0, 0, sl ? 0.1 : 0.5] : held ? [up0 || dn ? 0.34 : 0.45, 0, up0 ? 0.36 : dn ? -0.26 : -0.12] : [0, 0, 0];
    var V = new View(c, table ? (sl ? -10 : -5) : held ? 0 : -14, held ? 20 : table ? 26 : 48, s, mid, w * 0.5, h * 0.5), pos = [0, 0, 0];
    var fwd = qRot(st.q, [1, 0, 0]), up = qRot(st.q, [0, 0, 1]);
    if (table) {
      var n = sl ? SN : [0, 0, 1], Q = sl ? SQ : yaw(0), lift = (st.lift || 0) * 0.35, e = 0.88, y = -0.62;
      function on(x, yy) { return qRot(Q, [x, yy, 0]); }
      V.poly([on(-e, y), on(e, y), on(e, 0.62), on(-e, 0.62)], C.rockT, C.rockD, 1.5);
      var lo = on(-e, y), hi = on(e, y), z0 = lo[2] - (sl ? 0.04 : 0.16);
      V.poly([lo, hi, [hi[0], hi[1], z0], [lo[0], lo[1], z0]], C.rock, C.rockD, 1.5);
      if (sl) {
        var g = []; for (var i = 0; i <= 10; i++) { var a = SLOPE * i / 10 * D2R; g.push([lo[0] + Math.cos(a) * 0.62, lo[1], z0 + 0.04 + Math.sin(a) * 0.62]); }
        V.line(g, C.blue, -2.5); text(V, [lo[0] + 0.95, lo[1], z0 + 0.15], '20–40°', C.blue, F);
      }
      pos = add([0, 0, 0], n, standOff(st.q, n) * k + lift);
      if (lift < 0.01) V.poly(PLAN.map(function (a) { var p = add(pos, qRot(st.q, [a[0], a[1], -ZC]), k), d = p[0] * n[0] + p[1] * n[1] + p[2] * n[2]; return add(p, n, -d); }), 'rgba(28,34,38,.16)');
    }
    function arrowTo(a, b, col) {
      var p = V.p(a), q = V.p(b), dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy), z = s * 0.08; if (l < z * 1.5) return false; dx /= l; dy /= l;
      c.strokeStyle = c.fillStyle = col; c.lineWidth = Math.max(3, s * 0.045); c.lineCap = 'butt'; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0] - dx * z, q[1] - dy * z); c.stroke();
      c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(q[0] - dx * z * 1.7 - dy * z, q[1] - dy * z * 1.7 + dx * z); c.lineTo(q[0] - dx * z * 1.7 + dy * z, q[1] - dy * z * 1.7 - dx * z); c.fill(); return true;
    }
    function label(t, x, y, col, at) { if (at !== undefined) x = at; c.font = '700 ' + F + 'px "Barlow",sans-serif'; var tw = c.measureText(t).width / 2 + 3; text({ ctx: c, p: function () { return [Math.max(tw, Math.min(w - tw, x)), Math.max(F * 0.7, y)]; } }, null, t, col || C.red, F); }
    var from = add(add(pos, fwd, 52.5 * k), qRot(st.q, [0, -7, 0]), k), far = key === 'A' || key === 'B' ? 1.0 : 0.86;
    function laser() {
      if (table) {
        var dn1 = fwd[2] < -0.9, aft = fwd[1] > 0.7, f0 = dn1 ? [0.52, -0.2, 0.55] : from, t = dn1 ? [0.52, -0.2, 0.08] : add(from, fwd, fwd[2] > 0.9 ? 0.3 : aft ? 0.72 : 0.42);
        if (arrowTo(f0, t, C.red)) { var P0 = V.p(f0), P1 = V.p(t), steep = Math.abs(P1[1] - P0[1]) > Math.abs(P1[0] - P0[0]); label('laser', P1[0] + (aft ? F * 2.7 : fwd[1] < -0.7 ? -F * 2 : steep ? F * 1.9 : 0), P1[1] + (aft ? -F * 0.5 : steep ? 0 : P1[1] > P0[1] + 2 ? F : -F)); }
      }
      if (held && st.beam) {
        var m = add(from, fwd, far), p = V.p(m); V.line([from, m], C.red, -Math.max(2.5, s * 0.025));
        c.fillStyle = '#fff'; c.strokeStyle = C.ink; c.lineWidth = Math.max(1.5, s * 0.018); c.beginPath(); c.arc(p[0], p[1], s * 0.14, 0, 7); c.fill(); c.stroke();
        c.fillStyle = C.red; c.beginPath(); c.arc(p[0], p[1], Math.max(3, s * 0.035), 0, 7); c.fill(); text(V, m, key, C.ink, F * 1.3, up0 || dn ? -s * 0.14 - F * 0.9 : 0, up0 || dn ? 0 : -s * 0.14 - F);
      }
    }
    if (held && st.beam && (up0 || dn)) {                          // how steep: a level line through the unit, and the angle down or up from it
      V.line([[-0.1, 0, 0], [1.55, 0, 0]], C.ink2, -2, [6, 5]); text(V, [1.5, 0, 0], 'level', C.ink2, F, 0, up0 ? F * 0.9 : -F * 0.9, 'right');
      var arc = [], pt = Math.asin(fwd[2]); for (var j = 0; j <= 12; j++) arc.push([Math.cos(pt * j / 12) * 0.86, 0, Math.sin(pt * j / 12) * 0.86]);
      V.line(arc, C.blue, -3); text(V, [Math.cos(pt / 2) * 0.93, 0, Math.sin(pt / 2) * 0.93], '45°+', C.blue, F * 1.1, 0, 0, 'left');
    }
    if (held) {                         // the point of the station under the rear pointer
      var tp = [-fwd[0] * 0.545, 0, -fwd[2] * 0.545]; pos = add(tp, qRot(st.q, st.ext ? XTIP : TIP), -k);
      prism(V, [[tp[0] - 3, tp[2] - 0.34], [tp[0] - 0.30, tp[2] - 0.30], [tp[0], tp[2]], [tp[0] - 0.30, tp[2] + 0.30], [tp[0] - 3, tp[2] + 0.36]], -0.2, 0.2, C.rock, C.rockT);
      brass = function () {
        var g = V.p(tp), a = V.p(add(tp, fwd, 0.075)), z = still ? 0.05 : 0.10 + 0.02 * Math.sin(st.t * 5);
        if (st.ext) extender(V, tp, fwd, k); else {
        c.strokeStyle = C.ink; c.lineCap = 'round'; c.lineWidth = s * 0.075; c.beginPath(); c.moveTo(g[0], g[1]); c.lineTo(a[0], a[1]); c.stroke(); c.strokeStyle = BRASS; c.lineWidth = s * 0.05; c.stroke(); }
        c.strokeStyle = C.orange; c.lineWidth = Math.max(2, s * 0.022); c.beginPath(); c.arc(g[0], g[1], s * z, 0, 7); c.stroke();
        if (!still && w > 150) label(st.ext ? 'rod extender' : 'brass screw', 0, dn ? V.p([0, -0.2, tp[2] - 0.40])[1] : V.p([0, 0.2, tp[2] + 0.36])[1] - F * 0.9, '#8A5300', 0);
      };
      if (!still && w > 190) { var sy = dn ? V.p([0, 0.2, tp[2] + 0.36])[1] - F * 0.9 : V.p([0, -0.2, tp[2] - 0.34])[1] + F * 0.9; label('station', 0, sy, C.ink2, V.p([tp[0] - 0.3, 0, 0])[0]); }
    }
    var behind = V.raw(fwd)[2] > 0.05; if (behind || held) laser();
    var U = unit(V, pos, st.q, k, { slot: 'close', sig: st.scr + ':' + Math.round(st.count * 90), press: st.press, menu: st.menu, screen: function (x) { drawScreen(x, st); } });
    if (!behind && !held) laser(); if (brass) brass();
    if (held && hold) {                                            // the roll, seen along the laser from behind the unit
      var R = s * 0.36, cx = up0 || dn ? R + 5 : w - R - 5, cy = up0 ? R + 5 + (still ? 0 : F) : h - R - 5, B = new View(c, -90, 0, R / 0.62, [0, 0, 0], cx, cy), rq = qMul(pitch(-Math.asin(Math.max(-1, Math.min(1, fwd[2]))) / D2R), st.q), ru = qRot(rq, [0, 0, 1]);
      c.fillStyle = C.tint; c.strokeStyle = C.level; c.lineWidth = 1.5; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill(); c.stroke();
      unit(B, add([0, 0, 0], ru, -0.09), rq, 0.0078, { slot: 'behind' });
      var S0 = s, a0 = add([0, 0, 0], ru, 0.1), a1 = add([0, 0, 0], ru, 0.56); s = S0 * 1.25; var o = V; V = B; arrowTo(a0, a1, C.blue); V = o; s = S0;
      if (!still && R > 27) { c.font = '600 ' + Math.max(11, F * 0.8) + 'px "Barlow",sans-serif'; c.fillStyle = C.ink2; c.textAlign = 'center'; c.fillText('from behind', Math.max(cx, c.measureText('from behind').width / 2 + 2), cy - R - F * 0.55); }
    }
    if (!still && (st.press || st.menu) && U.selSeen) { var e1 = V.p(st.menu && U.menu ? U.menu : U.sel); c.strokeStyle = C.orange; c.lineWidth = 3; c.beginPath(); c.arc(e1[0], e1[1], s * 0.13 + 3 * Math.sin(st.t * 14), 0, 7); c.stroke(); }
  }

  /* ---- the player ---- */
  function el(t, cls, html) { var e = document.createElement(t); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }
  function fit(cv, ratio) {                                      // ratio: height for a still's width; without it the canvas fills its cell
    var w = cv.clientWidth, h = ratio ? Math.round(w * ratio) : cv.clientHeight, d = Math.min(3, window.devicePixelRatio || 1); if (!w || !h) return null;
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    var c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); return { c: c, w: w, h: h };
  }
  function cueOf(st, t) {                                        // what to do right now: the words and their colour
    var b = st.b;
    if (b.kind === 'hold') {
      if (st.taken) return ['Beep! Got it', 'ok'];
      if (st.turning) return ['Now lay it on its face', 'press'];
      if (st.count >= 0) return ['Keep still… ' + (3 - Math.min(2, Math.floor(st.count * 3))), 'still'];
      return t >= T_MOVE || st.S.holds[b.hold].first ? ['Press 1 (SEL), let go', 'press'] : ['Get in position', ''];
    }
    if (b.kind === 'metal') return [st.plan.prec ? 'It takes about 12 minutes' : 'It takes about 6 minutes', ''];
    if (b.kind === 'station') return ['Brass screw on the station', ''];
    if (b.kind === 'ext') return ['No extender? Tap Next', ''];
    if (b.kind === 'menu') return [['2 (MENU) down, 1 (SEL) picks', '2 (MENU) down, 1 (SEL) picks', '2 (MENU) down, 1 (SEL) picks', 'Press 1 (SEL): OK', 'Press 1 (SEL) to start', 'Press 2 (MENU): no thanks'][st.page], st.press || st.menu ? 'press' : ''];
    if (b.kind === 'find') return ['Then press 1 (SEL) to start', t > b.dur * 0.6 ? 'press' : ''];
    if (b.kind === 'save') return ['Yes is lit: press 1 (SEL)', 'press'];
    return ['Saved', 'ok'];
  }
  function count(b, P) { return b.kind === 'hold' ? 'Step ' + (b.step + 1) + ' · Hold ' + (b.hold + 1) + ' of ' + P.steps[b.step].holds.length : b.kind === 'find' ? 'Step ' + (b.step + 1) + ' of ' + P.steps.length : b.ch ? 'Last bit' : 'Get ready'; }
  var ICON = { full: 'M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5', close: 'M4 4l12 12M16 4L4 16', save: 'M10 3v10M5.5 9L10 13.5 14.5 9M3 17h14' };
  function icon(k) { return '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="' + ICON[k] + '"/></svg>'; }
  function cell(cv) { var d = el('div', 'cb-cell'); d.append(cv); return d; }
  function mount(root) {
    root.classList.add('calib');
    var chips = el('div', 'cb-chips'), title = el('div', 'cb-title'), top = el('div', 'cb-top'), tools = el('div', 'cb-tools'), n = el('p', 'cb-n'), big = el('p', 'cb-big'), sub = el('p', 'cb-sub');
    var full = el('button', 'cb-tool'), save = el('a', 'cb-tool', icon('save') + '<span>Download</span>'); full.type = 'button';
     save.title = 'A video of every step. It plays with no signal.'; save.setAttribute('aria-label', 'Download the video, to watch with no signal');
    tools.append(save, full); top.append(n, tools); title.append(top, big, sub);
    var stage = el('div', 'cb-stage'), scene = el('canvas'), cue = el('div', 'cb-cue'); scene.setAttribute('role', 'img'); stage.append(cell(scene), cue);
    var pair = el('div', 'cb-pair'), f1 = el('figure'), f2 = el('figure'), close = el('canvas'), scr = el('canvas', 'cb-scr');
    close.setAttribute('role', 'img'); scr.setAttribute('role', 'img');
    f1.append(cell(close), el('figcaption', '', 'From your right side')); f2.append(cell(scr), el('figcaption', '', 'The unit\'s screen')); pair.append(f1, f2);
    var bar = el('div', 'cb-bar'), back = el('button', 'cb-btn', 'Back'), play = el('button', 'cb-btn cb-play', 'Pause'), next = el('button', 'cb-btn cb-next', 'Next');
    [back, play, next].forEach(function (b) { b.type = 'button'; }); bar.append(back, play, next);
    var dots = el('div', 'cb-dots'); dots.setAttribute('aria-hidden', 'true');
    bar.append(dots); root.append(chips, title, stage, pair, bar);
    var P = NORMAL;
    function fill() {                                            // the chapter chips and the video, for the plan in use
      chips.textContent = '';
      P.chapters.forEach(function (nm, i) {
        var b = el('button', 'cb-chip', nm); b.type = 'button'; b.onclick = function () { go(P.beats.findIndex(function (x) { return x.ch === i; }), playing); }; chips.append(b);
      });
      save.href = P.prec ? VIDEO_P : VIDEO; save.setAttribute('download', P.prec ? 'Calibrate your TD-2, Precision.mp4' : 'Calibrate your TD-2.mp4');
    }
    fill();
    var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var bi = 0, t = 0, playing = !still, vis = false, last = 0, raf = 0, shown = -1;
    function words() {
      var b = P.beats[bi];
      n.textContent = count(b, P);
      big.textContent = b.title; sub.textContent = b.sub; title.setAttribute('aria-live', playing ? 'off' : 'polite');
      scene.setAttribute('aria-label', 'Caver with a TD-2. ' + b.title + '. ' + b.sub); close.setAttribute('aria-label', 'The TD-2 close up: ' + b.title); scr.setAttribute('aria-label', 'The TD-2 screen at this step');
      [].forEach.call(chips.children, function (e, i) { e.classList.toggle('on', i === b.ch); e.classList.toggle('past', i < b.ch); if (i === b.ch) { e.setAttribute('aria-current', 'step'); if (chips.scrollWidth > chips.clientWidth) chips.scrollLeft = e.offsetLeft - chips.clientWidth / 2 + e.offsetWidth / 2; } else e.removeAttribute('aria-current'); });
      dots.innerHTML = ''; P.beats.forEach(function (x, i) { if (x.ch === b.ch) dots.append(el('i', i < bi ? 'past' : i === bi ? 'on' : '')); });
      back.disabled = bi === 0; next.textContent = bi === P.beats.length - 1 ? 'Start over' : 'Next'; play.textContent = playing ? 'Pause' : 'Play'; shown = bi;
    }
    function draw() {
      if (shown !== bi) words();
      var st = stateAt(P, bi, t), a = fit(scene), q = fit(close), r = fit(scr), w = cueOf(st, t), s = w[0], cl = w[1];
      if (a) drawScene(a.c, a.w, a.h, st); if (q) drawClose(q.c, q.w, q.h, st);
      if (r) { r.c.save(); r.c.scale(r.w / 320, r.h / 240); drawScreen(r.c, st); r.c.restore(); }
      if (cue.textContent !== s) cue.textContent = s; cue.className = 'cb-cue ' + cl;
    }
    /* the room there is decides the arrangement: side by side when wide, one column when tall; the type grows and shrinks with it */
    function lay() {
      var w = root.clientWidth, h = root.clientHeight; if (!w || !h) return;
      var wide = w > 600 && w / h > 1.05, u = wide ? Math.min(w / 1050, h / 640) : Math.min(w / 390, h / 660);
      root.classList.toggle('wide', wide); root.classList.toggle('slim', w < 300); root.classList.toggle('low', h < 480);
      root.style.setProperty('--u', (16 * Math.max(wide ? 0.75 : 0.86, Math.min(1.9, u))).toFixed(2) + 'px');
      pair.classList.toggle('stack', pair.clientHeight > pair.clientWidth * 0.85);
      var c = scr.parentNode, k = Math.min(c.clientWidth / 4, c.clientHeight / 3); scr.style.width = Math.floor(k * 4) + 'px'; scr.style.height = Math.floor(k * 3) + 'px';
      draw();
    }
    /* full screen: the browser's own where it has one, else (iPhone) the player covers the page. The phone is kept awake meanwhile. */
    var DOC = document, wake = null, covering = false;
    function isFull() { return covering || (DOC.fullscreenElement || DOC.webkitFullscreenElement) === root; }
    function stay() { if (navigator.wakeLock && isFull() && DOC.visibilityState === 'visible') navigator.wakeLock.request('screen').then(function (k) { if (isFull()) wake = k; else k.release(); }).catch(function () {}); }
    function cover(on) { covering = on; root.classList.toggle('cb-cover', on); DOC.documentElement.classList.toggle('cb-lock', on); changed(); }
    function changed() {
      var on = isFull(); root.classList.toggle('cb-full', on); full.innerHTML = icon(on ? 'close' : 'full') + '<span>' + (on ? 'Close' : 'Full screen') + '</span>'; full.setAttribute('aria-label', on ? 'Close full screen' : 'Full screen');
      if (on) stay(); else if (wake) { wake.release(); wake = null; } lay();
    }
    full.onclick = function () {
      if (covering) return cover(false);
      if (isFull()) return (DOC.exitFullscreen || DOC.webkitExitFullscreen).call(DOC);
      var f = root.requestFullscreen || root.webkitRequestFullscreen; if (!f) return cover(true);
      try { var p = f.call(root); if (p && p.catch) p.catch(function () { cover(true); }); } catch (e) { cover(true); }
    };
    DOC.addEventListener('fullscreenchange', changed); DOC.addEventListener('webkitfullscreenchange', changed); DOC.addEventListener('visibilitychange', stay);
    DOC.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && covering) cover(false);
      if (!isFull() || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight') next.click(); else if (e.key === 'ArrowLeft') back.click();
    });
    function snug() {                                            // using it brings the whole player into the window
      if (isFull()) return; var b = root.getBoundingClientRect(); if (b.top < 56 || b.bottom > window.innerHeight) root.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
    }
    bar.addEventListener('click', snug); chips.addEventListener('click', snug);
    function go(i, p) { bi = Math.max(0, Math.min(P.beats.length - 1, i)); playing = p; t = still ? restT() : p ? 0 : startT(); shown = -1; draw(); kick(); }
    function startT() { var b = P.beats[bi]; return b.kind !== 'hold' ? 0 : P.steps[b.step].holds[b.hold].first ? 2.2 : T_MOVE + 0.01; }
    function restT() { var b = P.beats[bi]; return b.kind === 'hold' ? (P.steps[b.step].holds[b.hold].first ? 2.6 : T_MOVE + 0.05) : b.dur - 0.05; }
    function frame(now) {
      raf = 0; now = performance.now(); var dt = Math.min(0.5, (now - last) / 1000); last = now;   // from one frame to the next, the drawing included
      if (!vis) return;
      t += dt;
      if (t >= P.beats[bi].dur) { if (!playing) { t = startT(); } else if (bi < P.beats.length - 1) { bi++; t = 0; } else { playing = false; t = P.beats[bi].dur - 0.01; shown = -1; draw(); return; } }
      draw(); kick(true);
    }
    function kick(on) { if (raf || !vis || (still && !playing)) return; if (!playing && bi === P.beats.length - 1 && t >= P.beats[bi].dur - 0.02) return; if (!on) last = performance.now(); raf = requestAnimationFrame(frame); }
    // Next and Back leave play mode: the one pose repeats until the reader is ready for the next
    next.onclick = function () { if (bi === P.beats.length - 1) go(0, !still); else go(bi + 1, false); };
    back.onclick = function () { go(bi - 1, false); };
    play.onclick = function () { if (playing) { playing = false; words(); paused(); } else { if (bi === P.beats.length - 1) { bi = 0; t = 0; } playing = true; words(); draw(); kick(); } };
    function paused() { if (raf) { cancelAnimationFrame(raf); raf = 0; } draw(); }
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { vis = e[e.length - 1].isIntersecting; if (vis && playing) kick(); }, { threshold: 0.15 }).observe(stage); else vis = true;
    if ('ResizeObserver' in window) new ResizeObserver(lay).observe(root); else window.addEventListener('resize', lay);
    waiting.push(draw); if (still) t = restT(); changed(); draw(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
    function mode(prec) {
      if (P.prec === !!prec) return; P = prec ? PRECISION : NORMAL; if (P.prec && !sheetP.src) sheetP.src = BASE + 'img/calibrate/screens-precision.webp?v=d6f6a71a';
      if (raf) { cancelAnimationFrame(raf); raf = 0; } fill(); go(0, !still);
    }
    root.calib = { mode: mode, now: function () { return stateAt(P, bi, t); }, unit: unit, View: View, screen: drawScreen, scene: drawScene, close: drawClose, state: function (i, x) { return stateAt(P, i, x); }, cue: cueOf, count: function (b) { return count(b, P); }, get chapters() { return P.chapters; }, go: go, seek: function (i, x) { bi = i; t = x; playing = false; if (raf) { cancelAnimationFrame(raf); raf = 0; } draw(); }, get beats() { return P.beats; } };
  }
  function pose(cv) {                                            // a still for the cheat sheet
    var id = cv.getAttribute('data-calpose'), P = id.charAt(0) === 'p' ? PRECISION : NORMAL, n = +id.replace('p', '');
    var bi = P.beats.findIndex(function (b) { return b.kind === 'hold' && P.steps[b.step].holds[b.hold].n === n; });
    function d() { var a = fit(cv, 0.86); if (a) drawClose(a.c, a.w, a.h, stateAt(P, bi, P.steps[P.beats[bi].step].holds[P.beats[bi].hold].first ? 3 : T_MOVE + 0.05), true); }
    waiting.push(d); d(); if ('ResizeObserver' in window) new ResizeObserver(d).observe(cv);
  }
  /* Normal / Precision: the switch at the top of the page, and #precision in the address */
  function modes() {
    var all = [].slice.call(document.querySelectorAll('[data-calmode]')); if (!all.length) return;
    function set(prec) {
      all.forEach(function (b) { b.setAttribute('aria-pressed', (b.getAttribute('data-calmode') === 'precision') === prec); });
      document.querySelectorAll('[data-calibrate]').forEach(function (r) { if (r.calib) r.calib.mode(prec); });
    }
    all.forEach(function (b) { b.addEventListener('click', function () { var prec = b.getAttribute('data-calmode') === 'precision'; history.replaceState(null, '', prec ? '#precision' : location.pathname + location.search); set(prec); }); });
    window.addEventListener('hashchange', function () { if (location.hash === '#precision') { set(true); window.scrollTo(0, 0); } });
    set(location.hash === '#precision');
  }
  function start() {
    document.querySelectorAll('[data-calibrate]').forEach(mount); modes(); document.querySelectorAll('canvas[data-calpose]').forEach(pose);
    if (window.DecompressionStream) fetch(BASE + '3d/td2.t3d?v=72938227').then(function (x) { if (!x.ok) throw 0; return new Response(x.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); })
      .then(function (b) { GLX = glStart(readModel(b)); waiting.forEach(function (f) { f(); }); }).catch(function () {});
    sheet.src = BASE + 'img/calibrate/screens.webp?v=af838183';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
