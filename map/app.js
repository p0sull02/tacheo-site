/* Topside shared map - Copyright (C) 2026 Phillip M. Sullivan. All rights reserved.
   The page of a map shared from Topside: the ground (heat map, hillshade and contours made here from one set of elevation tiles),
   sinks, parcels and the cave's line plot, over free aerial and topo maps. Everything but this page's own code is locked with the
   password; it is unlocked in the browser and never sent anywhere. */
(function () {
'use strict';
var $ = function (id) { return document.getElementById(id); };
var enc = new TextEncoder(), dec = new TextDecoder();
var M = null, KEY = null, D = null, map = null, pm = null, pmS = null, BAKED = false, demSrc = null, ctSrc = null, noTile = null, MAPID = '';
var FT = 3.280839895;
/* A map kept in its maker's own Google Drive: the link names the Drive file of map.json (#g=...), and the three files are read
   straight from Google with this site's browser key. The files are still locked with the map's password. */
var GID = (/[#&]g=([A-Za-z0-9_-]{10,})/.exec(location.hash) || [])[1] || '', GKEY = window.TS_GKEY || '';
function gurl(id) { return 'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media&key=' + encodeURIComponent(GKEY); }
function fileUrl(which) { if (!GID) return which === 'map' ? 'map.json' : which === 't' ? M.tiles.file : M.data.file; return gurl(which === 'map' ? GID : M.drive[which]); }
function gopt(o) { if (GID) o.referrerPolicy = 'origin'; return o; }   // Google checks which site asks: it gets the site's name, never the link
function why(status) { return GID && (status === 403 || status === 404) ? 'its owner has stopped sharing it, or Google is limiting downloads right now' : 'error ' + status; }
function b64(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
function b64e(a) { var s = ''; a = new Uint8Array(a); for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function el(tag, attrs, kids) { var e = document.createElement(tag); for (var k in attrs || {}) { if (k === 'text') e.textContent = attrs[k]; else if (k === 'on') for (var ev in attrs.on) e.addEventListener(ev, attrs.on[ev]); else if (k === 'cls') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); } (kids || []).forEach(function (c) { e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }); return e; }
function num(v, d) { return Number(v).toLocaleString('en-US', { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 }); }
function len(m) { return D && D.metric ? num(m, m < 100 ? 1 : 0) + ' m' : num(m * FT, 0) + ' ft'; }
function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } return null; }

/* ---------- storage on the device (saved tiles, the unlocked data) ---------- */
var dbp = null;
function db() {
  if (!dbp) dbp = new Promise(function (ok, no) { var r = indexedDB.open('topside-webmap', 1); r.onupgradeneeded = function () { r.result.createObjectStore('kv'); r.result.createObjectStore('tiles'); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; });
  return dbp;
}
function idb(store, mode, fn) { return db().then(function (d) { return new Promise(function (ok, no) { var t = d.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = function () { ok(q && q.result); }; t.onerror = t.onabort = function () { no(t.error); }; }); }).catch(function () { return undefined; }); }
function idbGet(store, k) { return idb(store, 'readonly', function (s) { return s.get(k); }); }
function idbPut(store, k, v) { return idb(store, 'readwrite', function (s) { return s.put(v, k); }); }

/* ---------- the password ---------- */
function deriveKey(pw) {
  return crypto.subtle.importKey('raw', enc.encode(pw.trim()), 'PBKDF2', false, ['deriveKey']).then(function (base) {
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(M.salt), iterations: M.iter, hash: 'SHA-256' }, base, { name: 'AES-CTR', length: 256 }, true, ['decrypt']);
  });
}
/* Unlocks bytes that start at byte "offset" of a file (offset a multiple of 16). */
function unlock(nonce, bytes, offset) {
  var c = new Uint8Array(16); c.set(nonce); var blk = Math.floor(offset / 16), dv = new DataView(c.buffer);
  dv.setUint32(8, Math.floor(blk / 4294967296)); dv.setUint32(12, blk >>> 0);
  return crypto.subtle.decrypt({ name: 'AES-CTR', counter: c, length: 64 }, KEY, bytes);
}
function keyOk(k) { KEY = k; return unlock(b64(M.check.nonce), b64(M.check.value), 0).then(function (p) { return dec.decode(p) === 'topside-web-map'; }).catch(function () { return false; }); }

function start() {
  if (!window.crypto || !crypto.subtle) { $('gerr').textContent = 'This page has to be opened over https to unlock the map.'; return; }
  if (!GID && window.TS_NEEDS_LINK) { $('gerr').textContent = 'Open a map from the link its maker sent you. This page has no map of its own.'; $('gform').style.display = 'none'; return; }
  if (GID && !GKEY) { $('gerr').textContent = 'Maps kept in Google Drive are not switched on for this site yet. Try again later.'; $('gform').style.display = 'none'; return; }
  var getMap = fetch(fileUrl('map'), gopt({ cache: 'no-cache' })).then(function (r) { if (!r.ok) throw new Error(why(r.status)); return r.json(); });
  if (GID) getMap = getMap.then(function (m) { if (!m.drive || !m.drive.t || !m.drive.d) throw new Error('this is not a Topside map'); idbPut('kv', 'g:' + GID + ':map', JSON.stringify(m)); return m; },
    function (e) { return idbGet('kv', 'g:' + GID + ':map').then(function (t) { if (!t) throw e; return JSON.parse(t); }); });   // no signal: the copy kept on this device
  getMap.then(function (m) {
    M = m; BAKED = !!(m.tiles && m.tiles.shade && m.tiles.shade.size > 0); MAPID = m.salt.replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
    var frag = /[#&]k=([^&]+)/.exec(location.hash), saved = ls('ts:' + MAPID + ':key');
    var tryKey = saved ? crypto.subtle.importKey('raw', b64(saved), { name: 'AES-CTR', length: 256 }, true, ['decrypt']).then(function (k) { return keyOk(k); }).catch(function () { return false; }) : Promise.resolve(false);
    tryKey.then(function (ok) {
      if (ok) return open();
      if (frag) return tryPassword(decodeURIComponent(frag[1]), true);
      $('pw').focus();
    });
  }).catch(function (e) { $('gerr').textContent = /stopped sharing/.test(e.message) ? 'This map can\'t be opened: ' + e.message + '. Ask whoever sent the link.' : 'This map could not be loaded (' + e.message + '). Check your connection and reload.'; });
  $('gform').addEventListener('submit', function (ev) { ev.preventDefault(); if (M) tryPassword($('pw').value, $('remember').checked); });
}
function tryPassword(pw, remember) {
  $('gerr').textContent = ''; $('gbtn').disabled = true; $('gbtn').textContent = 'Unlocking...';
  return deriveKey(pw).then(function (k) { return keyOk(k).then(function (ok) {
    $('gbtn').disabled = false; $('gbtn').textContent = 'Open the map';
    if (!ok) { KEY = null; $('gerr').textContent = 'That password does not open this map.'; $('pw').select(); return; }
    if (remember) crypto.subtle.exportKey('raw', k).then(function (raw) { ls('ts:' + MAPID + ':key', b64e(raw)); });
    if (location.hash) history.replaceState(null, '', location.pathname + location.search + (GID ? '#g=' + GID : ''));   // the password does not stay in the address bar
    return open();
  }); });
}
function gunzip(buf) {
  if (!window.DecompressionStream) throw new Error('this browser is too old to open the map');
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}
function open() {
  $('gbtn').textContent = 'Loading the map...'; $('gbtn').disabled = true;
  return fetch(fileUrl('d'), gopt({ cache: 'no-cache' })).then(function (r) { if (!r.ok) throw new Error(why(r.status)); return r.arrayBuffer(); })
    .then(function (b) { return unlock(b64(M.data.nonce), b, 0); }).then(gunzip)
    .then(function (t) { idbPut('kv', MAPID + ':data', t); return t; }, function (e) { return idbGet('kv', MAPID + ':data').then(function (t) { if (!t) throw e; return t; }); })
    .then(function (t) { D = JSON.parse(t); tidyData(); build(); })
    .catch(function (e) { $('gbtn').disabled = false; $('gbtn').textContent = 'Open the map'; $('gerr').textContent = 'The map could not be loaded: ' + e.message; });
}

/* A lead's note comes with where it was written ("Note at LB125: ..."): the marker already says that. */
function tidyData() {
  var named = {};   // a lead or an entrance carries its station's name itself
  D.leads.features.forEach(function (f) { var q = f.properties; q.text = String(q.text || '').replace(/^\s*(note|lead|comment)\s+at\s+[^:]{1,40}:\s*/i, '').replace(/^\s*(lead|dig)\s*:\s*/i, '').trim(); if (q.size == null) q.size = '';
    var tight = function (t) { return t.replace(/\s+/g, '').replace(/\u00d7/g, 'x').toLowerCase(); }, n = tight(String(q.size)).length, at = q.text.length;
    if (n && tight(q.text).slice(-n) === tight(String(q.size))) { while (n > 0) { at--; if (/\S/.test(q.text[at])) n--; } q.text = q.text.slice(0, at).trim(); }   // the size has its own line
    named[q.n] = 1; });
  D.stations.features.forEach(function (f) { var q = f.properties; if ('ent' in q) q.entl = typeof q.ent === 'string' && q.ent ? q.ent : 'Entrance ' + q.n; if (named[q.n] || 'ent' in q) q.hush = 1; });
}
/* ---------- tiles ---------- */
function EncSource(base) { this.base = base || 0; }
EncSource.prototype.getKey = function () { return MAPID + ':' + this.base; };
/* The tiles file is read in 256 KB blocks that are kept, a few at a time, each tried again when the host is busy:
   one read then serves many tiles, which matters on a slow host such as Google Drive. */
var BLK = 262144, blocks = {}, blockOrder = [], running = 0, waiting = [];
function slot() { return new Promise(function (ok) { if (running < 6) { running++; ok(); } else waiting.push(ok); }); }
function freeSlot() { var n = waiting.shift(); if (n) n(); else running--; }
function later(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
function fetchBlock(i, tries) {
  var a = i * BLK, nonce = b64(M.tiles.nonce);
  return fetch(fileUrl('t'), gopt({ headers: { Range: 'bytes=' + a + '-' + (a + BLK - 1) } })).then(function (r) {
    if (r.status !== 206 && r.status !== 200) { var e = new Error('tiles ' + r.status); e.again = r.status === 403 || r.status === 429 || r.status >= 500; throw e; }
    return r.arrayBuffer().then(function (buf) {
      if (r.status === 200) buf = buf.slice(a, a + BLK);   // a host that ignores ranges sent the whole file
      return unlock(nonce, buf, a).then(function (p) { return new Uint8Array(p); });
    });
  }, function (e) { e.again = true; throw e; }).catch(function (e) {
    if (e.again && tries < 5) return later(600 * Math.pow(2, tries) + Math.random() * 400).then(function () { return fetchBlock(i, tries + 1); });
    throw e;
  });
}
function block(i) {
  if (blocks[i]) return blocks[i];
  var p = blocks[i] = slot().then(function () { return fetchBlock(i, 0); }).then(function (v) { freeSlot(); return v; }, function (e) { freeSlot(); delete blocks[i]; throw e; });
  blockOrder.push(i); while (blockOrder.length > 128) delete blocks[blockOrder.shift()];
  return p;
}
EncSource.prototype.getBytes = function (offset, length) {
  offset += this.base;
  var first = Math.floor(offset / BLK), last = Math.floor((offset + length - 1) / BLK), want = [];
  for (var i = first; i <= last; i++) want.push(block(i));
  return Promise.all(want).then(function (parts) {
    var out = new Uint8Array(length), at = 0;
    for (var k = 0; k < parts.length; k++) {
      var from = k === 0 ? offset - first * BLK : 0, n = Math.min(parts[k].length - from, length - at);
      if (n > 0) { out.set(parts[k].subarray(from, from + n), at); at += n; }
    }
    return { data: out.buffer };
  });
};
/* One elevation tile as PNG bytes: saved on the device, else from the host, else the flat "no ground here" tile. */
function demTile(z, x, y) {
  var k = MAPID + '/dem/' + z + '/' + x + '/' + y;
  return idbGet('tiles', k).then(function (hit) {
    if (hit) return hit;
    if (z < D.dem.minzoom || z > D.dem.maxzoom) return noTile;
    return pm.getZxy(z, x, y).then(function (r) { return r && r.data ? r.data : noTile; });
  });
}
/* One tile of the ground shading Topside made (a see-through black PNG), or a clear one where there is none. */
var CLEAR = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), function (c) { return c.charCodeAt(0); }).buffer;
function shadeTile(z, x, y) {
  var k = MAPID + '/s/' + z + '/' + x + '/' + y;
  return idbGet('tiles', k).then(function (hit) {
    if (hit) return hit;
    return pmS.getZxy(z, x, y).then(function (r) { return r && r.data ? r.data : CLEAR; });
  });
}
/* The ground the contours are cut from. The heights run through a cubic B-spline over cells of about 6 ft, so a line bends where
   straight pieces from cell to cell showed close up, and every zoom from there in cuts the same surface, so lines meet at tile edges. */
var LT = 256, ltCache = new Map(), lineZ = 0;
function lineZoom() {
  if (lineZ) return lineZ;
  var lat = (D.bounds[1] + D.bounds[3]) / 2, m = 40075017 * Math.cos(lat * Math.PI / 180) / (D.dem.size || 512), z = D.dem.maxzoom;
  while (z > D.dem.minzoom && m / Math.pow(2, z) < 1.5) z--;
  return lineZ = z;
}
function rawDem(z, x, y) { return demSrc.manager.fetchAndParseTile(z, x, y, new AbortController()); }
function lineTile(z, x, y) {
  var k = z + '/' + x + '/' + y, hit = ltCache.get(k);
  if (hit) { ltCache.delete(k); ltCache.set(k, hit); return hit; }
  var p = z < lineZoom() ? rawDem(z, x, y).then(halfTile) : splineTile(z, x, y);
  ltCache.set(k, p); p.catch(function () { ltCache.delete(k); });
  while (ltCache.size > 90) ltCache.delete(ltCache.keys().next().value);
  return p;
}
function halfTile(t) {
  var n = t.width; if (n <= LT) return t;
  var f = n / LT, o = new Float32Array(LT * LT), no = D.dem.lo - 5;
  for (var r = 0; r < LT; r++) for (var c = 0; c < LT; c++) {
    var s = 0, hole = 0; for (var j = 0; j < f; j++) for (var i = 0; i < f; i++) { var v = t.data[(r * f + j) * n + c * f + i]; if (v < no) hole = 1; s += v; }
    o[r * LT + c] = hole ? t.data[r * f * n + c * f] : s / (f * f);
  }
  return { width: LT, height: LT, data: o };
}
function bspline(t) { var u = 1 - t; return [u * u * u / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (3 * u * u * u - 6 * u * u + 4) / 6, t * t * t / 6]; }
function splineTile(z, x, y) {
  var zb = lineZoom(), k = Math.pow(2, z - zb), px = Math.floor(x / k), py = Math.floor(y / k), n = D.dem.size || 512, w = n / k, step = w / LT, ox = (x - px * k) * w, oy = (y - py * k) * w;
  var c0 = Math.floor(ox + step / 2 - 0.5) - 1, c1 = Math.floor(ox + w - step / 2 - 0.5) + 2, r0 = Math.floor(oy + step / 2 - 0.5) - 1, r1 = Math.floor(oy + w - step / 2 - 0.5) + 2;
  var W = c1 - c0 + 1, H = r1 - r0 + 1, g = new Float32Array(W * H).fill(NaN), no = D.dem.lo - 5, want = [];
  for (var dy = r0 < 0 ? -1 : 0; dy <= (r1 >= n ? 1 : 0); dy++) for (var dx = c0 < 0 ? -1 : 0; dx <= (c1 >= n ? 1 : 0); dx++) (function (dx, dy) {
    want.push(rawDem(zb, px + dx, py + dy).then(function (t) {
      if (t.width !== n) return;   // no ground there
      var a = Math.max(c0, dx * n), b = Math.min(c1, dx * n + n - 1);
      for (var r = Math.max(r0, dy * n), e = Math.min(r1, dy * n + n - 1); r <= e; r++) for (var c = a; c <= b; c++) { var v = t.data[(r - dy * n) * n + c - dx * n]; if (v >= no) g[(r - r0) * W + c - c0] = v; }
    }, function (e) { if (!dx && !dy) throw e; }));
  })(dx, dy);
  return Promise.all(want).then(function () {
    var o = new Float32Array(LT * LT), cx = new Int32Array(LT), cw = [];
    for (var c = 0; c < LT; c++) { var f = ox + (c + 0.5) * step - 0.5, i = Math.floor(f); cx[c] = i - 1 - c0; cw.push(bspline(f - i)); }
    for (var r = 0; r < LT; r++) {
      var fy = oy + (r + 0.5) * step - 0.5, iy = Math.floor(fy), rw = bspline(fy - iy), ry = iy - 1 - r0;
      for (c = 0; c < LT; c++) {
        var s = 0, m = 0, q = cw[c];
        for (var j = 0; j < 4; j++) for (i = 0; i < 4; i++) { var v = g[(ry + j) * W + cx[c] + i]; if (v === v) { var a = rw[j] * q[i]; s += a * v; m += a; } }
        o[r * LT + c] = m < 0.5 ? D.dem.nodata : s / m;
      }
    }
    return { width: LT, height: LT, data: o };
  });
}
function makeNoTile() {
  var c = document.createElement('canvas'); c.width = c.height = 64; var g = c.getContext('2d'), v = Math.round((D.dem.nodata + 10000) * 10);
  g.fillStyle = 'rgb(' + (v >> 16) + ',' + ((v >> 8) & 255) + ',' + (v & 255) + ')'; g.fillRect(0, 0, 64, 64);
  return new Promise(function (ok) { c.toBlob(function (b) { b.arrayBuffer().then(function (a) { noTile = a; ok(); }); }, 'image/png'); });
}
var BASE = {};   // id -> basemap
function baseTile(id, z, x, y, signal) {
  var k = MAPID + '/b/' + id + '/' + z + '/' + x + '/' + y, b = BASE[id];
  return idbGet('tiles', k).then(function (hit) {
    if (hit) return hit;
    return fetch(b.url.replace('{z}', z).replace('{x}', x).replace('{y}', y), { signal: signal, referrerPolicy: 'no-referrer' }).then(function (r) { if (!r.ok) throw new Error('tile ' + r.status); return r.arrayBuffer(); });
  });
}

/* ---------- grid coordinates (UTM, Krueger series) ---------- */
function utm(lat, lon) {
  var g = D.grid || {}, zone = g.zone || Math.floor((lon + 180) / 6) + 1, a = 6378137, f = 1 / 298.257223563, n = f / (2 - f), n2 = n * n, n3 = n2 * n;
  var A = a / (1 + n) * (1 + n2 / 4 + n2 * n2 / 64), al = [0, n / 2 - 2 * n2 / 3 + 5 * n3 / 16, 13 * n2 / 48 - 3 * n3 / 5, 61 * n3 / 240];
  var phi = lat * Math.PI / 180, lam = (lon - (zone * 6 - 183)) * Math.PI / 180, s = Math.sin(phi), q = 2 * Math.sqrt(n) / (1 + n);
  var t = Math.sinh(Math.atanh(s) - q * Math.atanh(q * s)), xi = Math.atan2(t, Math.cos(lam)), eta = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t)), x = eta, y = xi;
  for (var j = 1; j <= 3; j++) { x += al[j] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); y += al[j] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); }
  return { zone: zone, e: 500000 + 0.9996 * A * x, n: (g.south ? 10000000 : 0) + 0.9996 * A * y };
}
function lon2x(lon, z) { return (lon + 180) / 360 * Math.pow(2, z); }
function lat2y(lat, z) { var r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z); }
function groundAt(lat, lon) {
  var z = D.dem.maxzoom, fx = lon2x(lon, z), fy = lat2y(lat, z), x = Math.floor(fx), y = Math.floor(fy);
  return demSrc.getDemTile(z, x, y).then(function (t) { var c = Math.min(t.width - 1, Math.floor((fx - x) * t.width)), r = Math.min(t.height - 1, Math.floor((fy - y) * t.height)), h = t.data[r * t.width + c]; return h < D.dem.lo - 5 ? null : h; }).catch(function () { return null; });
}

/* ---------- the map ---------- */
var geo = null, LAYERS = [];   // the rows of the Layers panel
var state = { on: {}, op: {}, base: '', added: [] };
function saveState() { ls('ts:' + MAPID + ':state3', JSON.stringify(state)); }
function heatExpr(lo, hi) {
  var e = ['interpolate', ['linear'], ['elevation'], D.dem.nodata, 'rgba(0,0,0,0)', lo - 2, 'rgba(0,0,0,0)'], n = D.heat.length;
  for (var i = 0; i < n; i++) e.push(lo - 1 + (hi - lo + 1) * i / (n - 1), D.heat[i]);
  return e;
}
function build() {
  document.title = D.title + ' - shared map'; $('title').innerHTML = esc(D.title) + '<span class="sub">shared from Topside</span>';
  try { var st = JSON.parse(ls('ts:' + MAPID + ':state3') || 'null'); if (st) state = st; } catch (e) { }
  state.on = state.on || {}; state.op = state.op || {}; state.added = state.added || [];
  D.basemaps.concat(state.added).forEach(function (b) { BASE[b.id] = b; });
  if (state.base === '' && !('base' in (state.seen || {}))) { state.base = ''; }
  makeNoTile().then(function () {
    pm = new pmtiles.PMTiles(new EncSource(0));
    if (BAKED) { pmS = new pmtiles.PMTiles(new EncSource(M.tiles.shade.offset)); maplibregl.addProtocol('tss', function (p) { var m = /(\d+)\/(\d+)\/(\d+)$/.exec(p.url); return shadeTile(+m[1], +m[2], +m[3]).then(function (d) { return { data: d }; }); }); }
    demSrc = new mlcontour.DemSource({ url: 'tsdem://{z}/{x}/{y}', encoding: 'mapbox', maxzoom: D.dem.maxzoom, minzoom: D.dem.minzoom, worker: false, cacheSize: 150, timeoutMs: 120000 });
    demSrc.manager.getTile = function (url) { var m = /(\d+)\/(\d+)\/(\d+)$/.exec(url); return demTile(+m[1], +m[2], +m[3]).then(function (buf) { return { data: new Blob([buf], { type: 'image/png' }) }; }); };
    demSrc.setupMaplibre(maplibregl);
    ctSrc = new mlcontour.DemSource({ id: 'lines', url: 'lines://{z}/{x}/{y}', encoding: 'mapbox', maxzoom: 18, minzoom: D.dem.minzoom, worker: false, cacheSize: 40, timeoutMs: 120000 });
    ctSrc.manager.fetchAndParseTile = lineTile;
    ctSrc.setupMaplibre(maplibregl);
    maplibregl.addProtocol('tsx', function (p, ac) { var m = /^tsx:\/\/([^/]+)\/(\d+)\/(\d+)\/(\d+)/.exec(p.url); return baseTile(m[1], +m[2], +m[3], +m[4], ac.signal).then(function (d) { return { data: d }; }); });
    makeMap();
  });
}
function baseSource(b) {
  var direct = b.url.indexOf('{bbox-epsg-3857}') >= 0;
  return { type: 'raster', tiles: [direct ? b.url : 'tsx://' + b.id + '/{z}/{x}/{y}'], tileSize: direct ? 512 : 256, maxzoom: b.maxzoom || 19, attribution: esc(b.attribution || '') };
}
/* Contours by zoom. Every line belongs to one class and a class comes in at its own map zoom, while a tile always holds one step more
   than its zoom shows. A tile still standing in for its finer neighbour then draws the same lines as that neighbour, so they join up.
   [class, comes in at zoom, goes at zoom, test, index line from zoom] */
var EL = ['round', ['*', ['get', 'ele'], 100]];
function every(n) { return ['==', ['%', EL, n * 100], 0]; }
function CLASSES() {
  var c = D.metric ? [50, 10, 2, 1, 0.5, 0.25] : [100, 50, 10, 5, 2, 1];
  return [['a', 0, 24, every(c[0]), 0], ['b', 12, 24, ['all', every(c[1]), ['!', every(c[0])]], 15], ['c', 15, 24, ['all', every(c[2]), ['!', every(c[1])]], 18], ['d', 16, 18, ['all', every(c[3]), ['!', every(c[2])]], 99], ['e', 18, 24, ['!', every(c[2])], 99], ['f', 19, 24, ['all', ['!', every(c[3])], ['!', every(c[4])]], 99]];
}
function contourLayers(F) {
  var out = [], ink = '#3b2f25', unit = D.metric ? ' m' : ' ft';
  CLASSES().forEach(function (k) {
    out.push({ id: 'ct-' + k[0], type: 'line', source: k[0] === 'f' ? 'contours3' : k[0] === 'e' ? 'contours2' : 'contours', 'source-layer': 'contours', minzoom: k[1], maxzoom: k[2], filter: k[3],
      paint: { 'line-color': ink, 'line-opacity': k[4] === 0 ? 0.8 : k[0] === 'f' ? 0.32 : ['step', ['zoom'], 0.42, k[4], 0.8], 'line-width': k[4] === 0 ? ['interpolate', ['linear'], ['zoom'], 11, 0.7, 14, 1.2, 18, 1.7] : ['step', ['zoom'], 0.65, k[4], 1.2] } });
  });
  CLASSES().slice(0, 3).forEach(function (k, i) {
    out.push({ id: 'ctt-' + k[0], type: 'symbol', source: 'contours', 'source-layer': 'contours', minzoom: [12.5, 14.5, 18][i], filter: k[3], layout: { 'symbol-placement': 'line', 'text-field': ['concat', ['to-string', ['round', ['get', 'ele']]], unit], 'text-font': F, 'text-size': ['interpolate', ['linear'], ['zoom'], 12.5, 8.5, 16, 11, 19, 13], 'symbol-spacing': 320 }, paint: { 'text-color': ink, 'text-halo-color': 'rgba(255,253,248,.85)', 'text-halo-width': 1.4 } });
  });
  return out;
}
/* The entrance's own marker: a green shield with a cave mouth in it, nothing else on the map looks like it. */
function entranceIcon() {
  var c = document.createElement('canvas'); c.width = c.height = 96; var g = c.getContext('2d');
  g.beginPath(); g.moveTo(48, 92); g.lineTo(34, 74); g.lineTo(18, 74); g.quadraticCurveTo(8, 74, 8, 64); g.lineTo(8, 16); g.quadraticCurveTo(8, 6, 18, 6); g.lineTo(78, 6); g.quadraticCurveTo(88, 6, 88, 16); g.lineTo(88, 64); g.quadraticCurveTo(88, 74, 78, 74); g.lineTo(62, 74); g.closePath();
  g.lineWidth = 11; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#00a344'; g.fill(); g.lineWidth = 3.5; g.strokeStyle = '#06331a'; g.stroke();
  g.beginPath(); g.moveTo(24, 62); g.lineTo(24, 42); g.bezierCurveTo(24, 10, 72, 10, 72, 42); g.lineTo(72, 62); g.closePath(); g.fillStyle = '#fff'; g.fill();
  g.beginPath(); g.moveTo(34, 62); g.lineTo(34, 46); g.bezierCurveTo(34, 25, 62, 25, 62, 46); g.lineTo(62, 62); g.closePath(); g.fillStyle = '#06331a'; g.fill();
  return g.getImageData(0, 0, 96, 96);
}
function caveBounds() { var pts = D.stations.features; if (!pts.length) return null; var b = new maplibregl.LngLatBounds(); pts.forEach(function (f) { b.extend(f.geometry.coordinates); }); return b.toArray(); }
var SMALL = window.matchMedia('(max-width:640px),(max-height:500px)');
function makeMap() {
  var bnd = D.bounds, mult = D.metric ? 1 : FT;
  var style = {
    version: 8, glyphs: new URL('lib/fonts/{fontstack}/{range}.pbf', location.href).href.replace(/%7B/g, '{').replace(/%7D/g, '}'),
    sources: {
      shadeR: BAKED ? { type: 'raster', tiles: ['tss://{z}/{x}/{y}'], bounds: bnd, tileSize: (window.devicePixelRatio || 1) > 1.4 ? 256 : 512, minzoom: M.tiles.shade.minzoom, maxzoom: M.tiles.shade.maxzoom } : undefined,
      dem: { type: 'raster-dem', bounds: bnd, tiles: [demSrc.sharedDemProtocolUrl], tileSize: 512, encoding: 'mapbox', minzoom: D.dem.minzoom, maxzoom: D.dem.maxzoom },
      contours: { type: 'vector', bounds: bnd, maxzoom: 16, tiles: [ctSrc.contourProtocolUrl({ multiplier: mult, overzoom: 0, elevationKey: 'ele', levelKey: 'level', contourLayer: 'contours', thresholds: D.metric ? { 8: [10], 14: [2], 15: [1] } : { 8: [50], 14: [10], 15: [5] } })] },
      contours2: { type: 'vector', bounds: bnd, minzoom: 17, maxzoom: 17, tiles: [ctSrc.contourProtocolUrl({ multiplier: mult, overzoom: 0, elevationKey: 'ele', levelKey: 'level', contourLayer: 'contours', thresholds: { 8: [D.metric ? 0.5 : 2] } })] },
      contours3: { type: 'vector', bounds: bnd, minzoom: 18, maxzoom: 18, tiles: [ctSrc.contourProtocolUrl({ multiplier: mult, overzoom: 0, elevationKey: 'ele', levelKey: 'level', contourLayer: 'contours', thresholds: { 8: [D.metric ? 0.25 : 1] } })] },
      mask: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-179, -84], [179, -84], [179, 84], [-179, 84], [-179, -84]], D.frame.geometry.coordinates] } } },
      sel: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      shots: { type: 'geojson', data: D.shots }, stations: { type: 'geojson', data: D.stations }, leads: { type: 'geojson', data: D.leads },
      sinks: { type: 'geojson', data: D.sinks }, hollows: { type: 'geojson', data: D.hollows },
      frame: { type: 'geojson', data: D.frame }, measure: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }
    },
    layers: [{ id: 'paper', type: 'background', paint: { 'background-color': '#f4f1ea' } }]
  };
  if (D.parcels) { style.sources.parcels = { type: 'geojson', data: D.parcels.data, generateId: true }; }
  Object.keys(BASE).forEach(function (id) { style.sources['b-' + id] = baseSource(BASE[id]); style.layers.push({ id: 'b-' + id, type: 'raster', source: 'b-' + id, layout: { visibility: 'none' } }); });
  var F = ['f'];
  style.layers.push(
    { id: 'heat', type: 'color-relief', source: 'dem', paint: { 'color-relief-color': heatExpr(D.dem.lo, D.dem.hi), 'color-relief-opacity': 0.8 } },
    BAKED ? { id: 'shade', type: 'raster', source: 'shadeR', paint: { 'raster-opacity': 0.8, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }
      : { id: 'shade', type: 'hillshade', source: 'dem', paint: { 'hillshade-method': 'multidirectional', 'hillshade-exaggeration': 0.72, 'hillshade-shadow-color': '#0c0906', 'hillshade-highlight-color': 'rgba(255,255,255,0.3)', 'hillshade-accent-color': '#14110e' } });
  style.layers = style.layers.concat(contourLayers(F));
  style.layers.push(
    { id: 'mask', type: 'fill', source: 'mask', paint: { 'fill-color': '#f4f1ea', 'fill-antialias': false } },
    { id: 'frame-w', type: 'line', source: 'frame', paint: { 'line-color': '#f4f1ea', 'line-width': 9 } },
    { id: 'frame', type: 'line', source: 'frame', paint: { 'line-color': '#1d2328', 'line-width': 1.2 } },
    { id: 'hollows', type: 'fill', source: 'hollows', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#5a9be0', 'fill-opacity': 0.4 } },
    { id: 'hollows-l', type: 'line', source: 'hollows', paint: { 'line-color': '#1e63c4', 'line-width': 1.3, 'line-dasharray': [3, 2] } });
  if (D.parcels) style.layers.push(
    { id: 'parcels', type: 'fill', source: 'parcels', paint: { 'fill-color': '#ffd400', 'fill-opacity': ['case', ['boolean', ['feature-state', 'sel'], false], 0.3, 0.02] } },
    { id: 'parcels-l', type: 'line', source: 'parcels', paint: { 'line-color': '#ffd400', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.5, 16, 2], 'line-opacity': 0.95 } },
    { id: 'parcels-h', type: 'line', source: 'parcels', paint: { 'line-color': '#000', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.2, 16, 0.6], 'line-opacity': 0.55, 'line-offset': 1.2 } },
    { id: 'parcels-s', type: 'line', source: 'parcels', filter: ['==', ['id'], -1], paint: { 'line-color': '#00e5ff', 'line-width': 4 } });
  if (D.parcels && D.parcels.owner) style.layers.push({ id: 'parcels-t', type: 'symbol', source: 'parcels', minzoom: 14.5, layout: { 'text-field': ['to-string', ['get', D.parcels.owner]], 'text-font': F, 'text-size': 11, 'text-max-width': 9 }, paint: { 'text-color': '#2a2200', 'text-halo-color': 'rgba(255,240,150,.9)', 'text-halo-width': 1.5 } });
  style.layers.push(
    { id: 'sinks', type: 'circle', source: 'sinks', filter: ['>=', ['get', 'depth'], ['step', ['zoom'], 3, 13.5, 1.5, 15, 0.6]], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 1.5, 15, ['interpolate', ['linear'], ['get', 'depth'], 0.3, 3, 6, 8]], 'circle-color': ['case', ['has', 'minor'], '#8a8f96', '#0a9a9a'], 'circle-stroke-color': '#06302f', 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 0, 15, 1.2] } },
    { id: 'sinks-t', type: 'symbol', source: 'sinks', minzoom: 15, layout: { 'text-field': ['concat', ['to-string', ['round', ['*', ['get', 'depth'], mult]]], D.metric ? ' m' : ' ft'], 'text-font': F, 'text-size': 11, 'text-offset': [0, 1.1], 'text-anchor': 'top' }, paint: { 'text-color': '#06504f', 'text-halo-color': '#fff', 'text-halo-width': 1.3 } },
    { id: 'shots-c', type: 'line', source: 'shots', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.5, 17, 5] } },
    { id: 'shots', type: 'line', source: 'shots', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#c8102e', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 17, 2.6] } },
    { id: 'stations', type: 'circle', source: 'stations', minzoom: 15, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 15, 1.8, 18, 4], 'circle-color': '#fff', 'circle-stroke-color': '#c8102e', 'circle-stroke-width': 1.3 } },
    { id: 'stations-t', type: 'symbol', source: 'stations', minzoom: 16.5, filter: ['!', ['has', 'hush']], layout: { 'text-field': ['get', 'n'], 'text-font': F, 'text-size': 11, 'text-offset': [0.6, 0], 'text-anchor': 'left' }, paint: { 'text-color': '#1d2328', 'text-halo-color': '#fff', 'text-halo-width': 1.4 } },
    { id: 'leads-h', type: 'circle', source: 'leads', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4, 13, 5.5, 15, 9, 17, 15], 'circle-color': '#ffb000', 'circle-opacity': 0.35 } },
    { id: 'leads', type: 'circle', source: 'leads', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 13, 3.5, 15, 5.5, 17, 9], 'circle-color': '#ff8a00', 'circle-stroke-color': '#1d2328', 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, 0.8, 16, 1.8] } },
    { id: 'leads-t', type: 'symbol', source: 'leads', minzoom: 14.5, layout: { 'text-field': ['step', ['zoom'], ['get', 'kind'], 16, ['concat', ['get', 'kind'], ' ', ['get', 'n']], 17, ['concat', ['get', 'kind'], ' ', ['get', 'n'], ['case', ['!=', ['get', 'size'], ''], ['concat', ', ', ['get', 'size']], ''], ['case', ['!=', ['get', 'text'], ''], ['concat', '\n', ['get', 'text']], '']]], 'text-font': F, 'text-size': ['interpolate', ['linear'], ['zoom'], 14.5, 10, 17, 13], 'text-offset': [0, 1], 'text-anchor': 'top', 'text-max-width': 13 }, paint: { 'text-color': '#5a2c00', 'text-halo-color': '#fff', 'text-halo-width': 1.6 } },
    { id: 'sel', type: 'circle', source: 'sel', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 9, 17, 20], 'circle-color': 'rgba(0,229,255,.18)', 'circle-stroke-color': '#00b8d9', 'circle-stroke-width': 3 } },
    { id: 'entrance', type: 'symbol', source: 'stations', filter: ['has', 'ent'], layout: { 'icon-image': 'ent', 'icon-anchor': 'bottom', 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.3, 13, 0.55, 15, 0.8, 17, 1], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'text-field': ['get', 'entl'], 'text-font': F, 'text-size': ['interpolate', ['linear'], ['zoom'], 10, 8, 13, 11.5, 17, 16], 'text-offset': [0, 0.3], 'text-anchor': 'top', 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#06331a', 'text-halo-color': '#fff', 'text-halo-width': 2 } },
    { id: 'measure-l', type: 'line', source: 'measure', paint: { 'line-color': '#e0701a', 'line-width': 3, 'line-dasharray': [2, 1] } },
    { id: 'measure-p', type: 'circle', source: 'measure', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#e0701a', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });

  if (!BAKED) delete style.sources.shadeR;
  map = new maplibregl.Map({ container: 'map', style: style, bounds: caveBounds() || [[bnd[0], bnd[1]], [bnd[2], bnd[3]]], fitBoundsOptions: { padding: SMALL.matches ? { top: 70, bottom: 60, left: 24, right: 78 } : 70, maxZoom: 17 }, maxZoom: 20, minZoom: Math.max(0, D.dem.minzoom - 3), attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, touchPitch: false });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
  map.addImage('ent', entranceIcon(), { pixelRatio: 2 });
  geo = new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }, trackUserLocation: true, showAccuracyCircle: true, showUserLocation: true, fitBoundsOptions: { maxZoom: 17 } });
  map.addControl(geo, 'bottom-right');
  geo.on('trackuserlocationstart', function () { $('fFind').classList.add('on'); }); geo.on('trackuserlocationend', function () { $('fFind').classList.remove('on'); });
  geo.on('error', function (e) { $('fFind').classList.remove('on'); tell(e && e.code === 1 ? 'This page isn\'t allowed to see your location. Turn it on in your browser\'s settings.' : 'No location fix yet. Try again in the open.'); });
  map.addControl(new maplibregl.ScaleControl({ unit: D.metric ? 'metric' : 'imperial', maxWidth: 140 }), 'bottom-left');
  // cave shots that have a station pair: zoom to the cave, not the whole downloaded ground
  map.on('load', function () {
    $('gate').classList.add('hide'); $('bar').classList.remove('hide');
    $('fab').classList.remove('hide'); state.home = caveBounds();
    defineLayers(); applyAll(); drawLegend(D.dem.lo, D.dem.hi); fillLayers();
  });
  map.on('click', onClick);
  map.on('error', function (e) { if (e && e.error && !/tile|404|Failed to fetch|abort/i.test(e.error.message || '')) console.warn(e.error); });
  window.tsMap = map;
}

/* ---------- layers panel ---------- */
function defineLayers() {
  var sh = function (id, d) { return D.show ? D.show.indexOf(id) >= 0 : d; };   // what the person who made the map chose to show
  LAYERS = [
    { id: 'cave', name: 'Cave line plot', ids: ['shots-c', 'shots', 'stations'], sw: '#c8102e', on: true, op: ['shots:line-opacity', 'shots-c:line-opacity'] },
    { id: 'entr', name: 'Entrances', ids: ['entrance'], sw: '#00a344', on: true, skip: !D.stations.features.some(function (f) { return 'ent' in f.properties; }) },
    { id: 'names', name: 'Station names (zoom in)', ids: ['stations-t'], sw: '#1d2328', on: true },
    { id: 'leads', name: 'Leads', ids: ['leads-h', 'leads', 'leads-t'], sw: '#e0701a', on: true, skip: !D.leads.features.length },
    { id: 'sinks', name: 'Sinkholes (' + D.sinks.features.length + ')', ids: ['sinks', 'sinks-t'], sw: '#0a9a9a', on: sh('sinks', false), op: ['sinks:circle-opacity'] },
    { id: 'hollows', name: 'Closed hollows', ids: ['hollows', 'hollows-l'], sw: '#5a9be0', on: sh('sinks', false), op: ['hollows:fill-opacity*0.4', 'hollows-l:line-opacity'] },
    { id: 'parcels', name: 'Property lines', ids: ['parcels', 'parcels-l', 'parcels-h', 'parcels-s', 'parcels-t'], sw: '#ffd400', on: true, skip: !D.parcels, op: ['parcels-l:line-opacity'] },
    { id: 'contours', name: 'Contours', ids: ['ct-a', 'ct-b', 'ct-c', 'ct-d', 'ct-e', 'ct-f', 'ctt-a', 'ctt-b', 'ctt-c'], sw: '#3b2f25', on: sh('contours', true) },
    { id: 'shade', name: 'Hillshade', ids: ['shade'], sw: '#8a8680', on: sh('shade', true), op: [BAKED ? 'shade:raster-opacity' : 'shade:hillshade-exaggeration*0.72'], dflt: BAKED ? 0.8 : 1 },
    { id: 'heat', name: 'Elevation heat map', ids: ['heat'], sw: 'linear-gradient(0deg,#9B4FC0,#7995D4,#A6C561,#F8E07E,#E2836F,#FCFCFC)', on: sh('heat', true), op: ['heat:color-relief-opacity'], dflt: 0.8 }
  ].filter(function (l) { return !l.skip; });
  LAYERS.forEach(function (l) { if (!(l.id in state.on)) state.on[l.id] = l.on; if (!(l.id in state.op)) state.op[l.id] = l.dflt || 1; });
}
/* the Share page in Topside turns layers on and off in its preview */
window.tsShow = function (id, on) { LAYERS.forEach(function (l) { if (l.id === id) { state.on[id] = on; applyLayer(l); fillLayers(); } }); };
function applyLayer(l) {
  l.ids.forEach(function (id) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', state.on[l.id] ? 'visible' : 'none'); });
  (l.op || []).forEach(function (s) { var m = /^([^:]+):([^*]+)(?:\*(.+))?$/.exec(s); if (map.getLayer(m[1])) map.setPaintProperty(m[1], m[2], state.op[l.id] * (m[3] ? +m[3] : 1)); });
  if (l.id === 'heat') $('legend').classList.toggle('hide', !state.on.heat);
}
function applyBase() {
  Object.keys(BASE).forEach(function (id) { if (map.getLayer('b-' + id)) { map.setLayoutProperty('b-' + id, 'visibility', state.base === id ? 'visible' : 'none'); map.setPaintProperty('b-' + id, 'raster-opacity', 1); } });
  map.setLayoutProperty('mask', 'visibility', state.base ? 'none' : 'visible');
}
function applyAll() { LAYERS.forEach(applyLayer); applyBase(); }
function fillLayers() {
  var body = $('layersBody'); body.innerHTML = '';
  body.appendChild(el('div', { cls: 'sec', text: 'On the map' }));
  LAYERS.forEach(function (l) {
    var cb = el('input', { type: 'checkbox' }); cb.checked = !!state.on[l.id];
    cb.addEventListener('change', function () { state.on[l.id] = cb.checked; applyLayer(l); saveState(); });
    var sw = el('i', { cls: 'sw' }); sw.style.background = l.sw;
    var row = el('div', { cls: 'row' }, [el('label', {}, [cb, sw, el('span', { text: l.name })])]);
    if (l.op) { var r = el('input', { type: 'range', min: '0.1', max: '1', step: '0.05', title: 'How solid' }); r.value = state.op[l.id]; r.addEventListener('input', function () { state.op[l.id] = +r.value; applyLayer(l); saveState(); }); row.appendChild(r); }
    body.appendChild(row);
  });
  body.appendChild(el('button', { cls: 'btn wide', text: 'Fit the heat map colours to this view', on: { click: fitHeat } }));
  body.appendChild(el('div', { cls: 'sec', text: 'Map underneath' }));
  var mk = function (id, name, canDel) {
    var rb = el('input', { type: 'radio', name: 'base' }); rb.checked = state.base === id;
    rb.addEventListener('change', function () { state.base = id; applyBase(); saveState(); if (id && state.on.heat && state.op.heat > 0.75) { state.op.heat = 0.55; applyLayer(LAYERS.filter(function (l) { return l.id === 'heat'; })[0]); fillLayers(); } });
    var row = el('div', { cls: 'row' }, [el('label', {}, [rb, el('span', { text: name })])]);
    if (canDel) row.appendChild(el('button', { cls: 'del', title: 'Remove', text: '\u00d7', on: { click: function () { removeBase(id); } } }));
    body.appendChild(row);
  };
  mk('', 'None (plain paper)');
  D.basemaps.forEach(function (b) { mk(b.id, b.name); }); state.added.forEach(function (b) { mk(b.id, b.name, true); });
  body.appendChild(el('button', { cls: 'btn wide', text: '+ Add another free map', on: { click: addMapDialog } }));
  body.appendChild(el('div', { cls: 'sec', text: 'About' }));
  body.appendChild(el('div', { cls: 'note', text: 'Elevation: ' + (D.dem.source || 'lidar') + '. Made ' + D.made + ' with Tacheo Topside.' + (D.parcels ? ' Property lines: ' + D.parcels.source + (D.parcels.fetched ? ', as of ' + D.parcels.fetched : '') + '. They are tax-map lines, not a survey.' : '') }));
  if (state.home) body.appendChild(el('button', { cls: 'btn wide', text: 'Go to the cave', on: { click: function () { goHome(); } } }));
  body.appendChild(el('button', { cls: 'btn wide', text: 'Lock this map on this device', on: { click: function () { ls('ts:' + MAPID + ':key', null); location.reload(); } } }));
}
function drawLegend(lo, hi) {
  var c = $('lgc'), g = c.getContext('2d'), grd = g.createLinearGradient(0, 150, 0, 0), n = D.heat.length;
  D.heat.forEach(function (h, i) { grd.addColorStop(i / (n - 1), h); }); g.fillStyle = grd; g.fillRect(0, 0, 12, 150);
  var t = $('lgt'); t.innerHTML = ''; var u = D.metric ? 1 : FT, a = lo * u, b = hi * u, span = b - a, step = Math.pow(10, Math.floor(Math.log10(span / 4)));
  [5, 2, 1].forEach(function (m) { if (span / (step * m) >= 3) { step *= m; m = 0; } });
  for (var v = Math.ceil(a / step) * step; v <= b; v += step) { var i = el('i', { text: num(v) + (D.metric ? ' m' : ' ft') }); i.style.top = (150 - (v - a) / span * 150) + 'px'; t.appendChild(i); }
  $('legend').classList.toggle('hide', !state.on.heat);
}
function fitHeat() {
  var b = map.getBounds(), z = Math.max(D.dem.minzoom, Math.min(D.dem.maxzoom, Math.floor(map.getZoom()) - 2));
  var x0 = Math.floor(lon2x(b.getWest(), z)), x1 = Math.floor(lon2x(b.getEast(), z)), y0 = Math.floor(lat2y(b.getNorth(), z)), y1 = Math.floor(lat2y(b.getSouth(), z)), jobs = [];
  for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) (function (x, y) {
    jobs.push(demSrc.getDemTile(z, x, y).then(function (t) {
      var lo = 1e9, hi = -1e9, w = t.width, c0 = Math.max(0, Math.floor((lon2x(b.getWest(), z) - x) * w)), c1 = Math.min(w - 1, Math.ceil((lon2x(b.getEast(), z) - x) * w)), r0 = Math.max(0, Math.floor((lat2y(b.getNorth(), z) - y) * w)), r1 = Math.min(w - 1, Math.ceil((lat2y(b.getSouth(), z) - y) * w));
      for (var r = r0; r <= r1; r += 2) for (var c = c0; c <= c1; c += 2) { var h = t.data[r * w + c]; if (h < D.dem.lo - 5) continue; if (h < lo) lo = h; if (h > hi) hi = h; }
      return [lo, hi];
    }).catch(function () { return [1e9, -1e9]; }));
  })(x, y);
  Promise.all(jobs).then(function (rs) {
    var lo = 1e9, hi = -1e9; rs.forEach(function (r) { lo = Math.min(lo, r[0]); hi = Math.max(hi, r[1]); });
    if (hi - lo < 1) { lo = D.dem.lo; hi = D.dem.hi; }
    map.setPaintProperty('heat', 'color-relief-color', heatExpr(lo, hi)); drawLegend(lo, hi);
  });
}

/* ---------- adding other free maps ---------- */
var MORE = [
  { name: 'Shaded relief (USGS)', url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSShadedReliefOnly/MapServer/tile/{z}/{y}/{x}', attribution: 'USGS The National Map', maxzoom: 16 },
  { name: 'Streams and water (USGS)', url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSHydroCached/MapServer/tile/{z}/{y}/{x}', attribution: 'USGS The National Map', maxzoom: 16 },
  { name: 'Lidar hillshade, whole US (USGS 3DEP)', url: 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512,512&format=jpgpng&renderingRule=%7B%22rasterFunction%22%3A%22Hillshade%20Multidirectional%22%7D&f=image', attribution: 'USGS 3DEP', maxzoom: 19 },
  { name: 'Street map (OpenStreetMap)', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: '\u00a9 OpenStreetMap contributors', maxzoom: 19, noSave: true },
  { name: 'Topo map with trails (OpenTopoMap)', url: 'https://a.tile.opentopomap.org/{z}/{x}/{y}.png', attribution: '\u00a9 OpenStreetMap contributors, SRTM; style \u00a9 OpenTopoMap (CC-BY-SA)', maxzoom: 17, noSave: true }
];
function normalUrl(u) {
  u = u.trim();
  if (/\{z\}/.test(u) || /\{bbox-epsg-3857\}/.test(u)) return u;
  if (/\/MapServer\/?$/i.test(u)) return u.replace(/\/?$/, '') + '/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512,512&format=png32&transparent=true&f=image';
  if (/\/ImageServer\/?$/i.test(u)) return u.replace(/\/?$/, '') + '/exportImage?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512,512&format=jpgpng&f=image';
  if (/service=wms|\/wms/i.test(u) && !/bbox=/i.test(u)) return u + (u.indexOf('?') < 0 ? '?' : '&') + 'service=WMS&request=GetMap&version=1.1.1&srs=EPSG:3857&width=512&height=512&format=image/png&transparent=true&styles=&bbox={bbox-epsg-3857}';
  return null;
}
function dialog(html) { $('dlgBox').innerHTML = html; $('dlg').classList.remove('hide'); return $('dlgBox'); }
function closeDialog() { $('dlg').classList.add('hide'); $('dlgBox').innerHTML = ''; }
function addMapDialog() {
  var box = dialog('<h2>Add a free map</h2><p>Pick one, or paste the address of any tile, WMS or ArcGIS map service. It is remembered on this device only.</p><select id="amPick"><option value="">Choose a map...</option></select><input type="text" id="amName" placeholder="Name (for your own address)"><input type="url" id="amUrl" placeholder="https://.../{z}/{x}/{y}.png  or  .../MapServer"><div id="amErr" style="color:var(--bad);min-height:20px;margin-top:6px"></div><div class="acts"><button class="btn go" id="amOk">Add it</button><button class="btn" id="amNo">Cancel</button></div><p class="note">A WMS address needs its layers in it (&amp;layers=...). Some servers do not let other pages show their maps; if a map stays blank, that is why.</p>');
  MORE.forEach(function (m, i) { $('amPick').appendChild(el('option', { value: String(i), text: m.name })); });
  $('amNo').onclick = closeDialog;
  $('amOk').onclick = function () {
    var i = $('amPick').value, b;
    if (i !== '') b = { name: MORE[+i].name, url: MORE[+i].url, attribution: MORE[+i].attribution, maxzoom: MORE[+i].maxzoom, noSave: MORE[+i].noSave };
    else { var u = normalUrl($('amUrl').value); if (!u || !/^https:\/\//i.test(u)) { $('amErr').textContent = 'That is not an address this page can use. It needs to start with https:// and be a tile address with {z}/{x}/{y}, a WMS, or an ArcGIS MapServer or ImageServer.'; return; } b = { name: $('amName').value.trim() || 'My map', url: u, attribution: '', maxzoom: 19 }; }
    b.id = 'u' + Date.now().toString(36); state.added.push(b); BASE[b.id] = b;
    map.addSource('b-' + b.id, baseSource(b)); map.addLayer({ id: 'b-' + b.id, type: 'raster', source: 'b-' + b.id, layout: { visibility: 'none' } }, 'heat');
    state.base = b.id; applyBase(); saveState(); closeDialog(); fillLayers();
  };
}
function removeBase(id) {
  state.added = state.added.filter(function (b) { return b.id !== id; }); delete BASE[id];
  if (map.getLayer('b-' + id)) map.removeLayer('b-' + id); if (map.getSource('b-' + id)) map.removeSource('b-' + id);
  if (state.base === id) state.base = ''; applyBase(); saveState(); fillLayers();
}

/* ---------- tapping the map ---------- */
var TOUCH = window.matchMedia('(pointer:coarse)').matches;
/* The ring round what was tapped, moved up out from under the sheet on a phone. */
function mark(c) {
  map.getSource('sel').setData({ type: 'FeatureCollection', features: c ? [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } }] : [] });
  if (c && SMALL.matches && map.project(c).y > map.getContainer().clientHeight * 0.45) map.easeTo({ center: c, offset: [0, -map.getContainer().clientHeight * 0.22], duration: 350 });
}
function goHome() { closeSheets(); if (state.home) map.fitBounds(state.home, { padding: SMALL.matches ? 40 : 70, maxZoom: 17 }); }
function closeSheets() { ['layers', 'info'].forEach(function (id) { $(id).classList.add('hide'); $(id).classList.remove('tall'); $(id).style.transform = ''; }); sheetState(); }
function sheetState() { document.body.classList.toggle('sheet', !$('layers').classList.contains('hide') || !$('info').classList.contains('hide')); }
var tellT = 0;
function tell(t) { var c = $('chip'); c.textContent = t; c.classList.remove('hide'); clearTimeout(tellT); tellT = setTimeout(function () { if (!measuring) c.classList.add('hide'); }, 6000); }
var selParcel = null, measuring = false, mpts = [];
function showInfo(title, node) { $('infoTitle').textContent = title; var b = $('infoBody'); b.innerHTML = ''; b.appendChild(node); $('layers').classList.add('hide'); $('info').classList.remove('hide', 'tall'); $('info').style.transform = ''; b.scrollTop = 0; sheetState(); }
function kv(rows) { var t = el('table', { cls: 'kv' }); rows.forEach(function (r) { if (r[1] !== null && r[1] !== undefined && String(r[1]).trim() !== '') t.appendChild(el('tr', {}, [el('td', { text: r[0] }), el('td', { text: String(r[1]) })])); }); return t; }
function copyBtn(label, text) { return el('button', { cls: 'btn', text: label, on: { click: function (ev) { var b = ev.target; (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { b.textContent = 'Copied'; }, function () { prompt('Copy:', text); }); } } }); }
function whereRows(lat, lon) {
  var u = utm(lat, lon);
  return [['Latitude, longitude', lat.toFixed(6) + ', ' + lon.toFixed(6)], ['UTM zone ' + u.zone + (D.grid && D.grid.datum ? ' (' + D.grid.datum + ')' : ''), num(u.e) + ' E, ' + num(u.n) + ' N']];
}
function whereActs(lat, lon) {
  return el('div', { cls: 'acts' }, [copyBtn('Copy coordinates', lat.toFixed(6) + ', ' + lon.toFixed(6)), el('a', { cls: 'btn', href: 'https://www.google.com/maps/dir/?api=1&destination=' + lat.toFixed(6) + ',' + lon.toFixed(6), target: '_blank', rel: 'noopener noreferrer', text: 'Directions' })]);
}
function onClick(e) {
  if (measuring) { mpts.push([e.lngLat.lng, e.lngLat.lat]); drawMeasure(); return; }
  var pad = TOUCH ? 22 : 8, box = [[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]], lat = e.lngLat.lat, lon = e.lngLat.lng;
  var has = function (id) { return map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== 'none'; };
  var BONUS = { entrance: 14, leads: 12, sinks: 4, stations: 0 }, f = null, best = 1e9;   // a thumb is wide: the nearest marker, with entrances and leads ahead of plain stations
  map.queryRenderedFeatures(box, { layers: ['leads', 'entrance', 'stations', 'sinks'].filter(has) }).forEach(function (q) { var p = map.project(q.geometry.coordinates), d = Math.hypot(p.x - e.point.x, p.y - (q.layer.id === 'entrance' ? 14 : 0) - e.point.y) - BONUS[q.layer.id]; if (d < best) { best = d; f = q; } });
  mark(f ? f.geometry.coordinates : null);
  if (selParcel !== null) { map.setFeatureState({ source: 'parcels', id: selParcel }, { sel: false }); map.setFilter('parcels-s', ['==', ['id'], -1]); selParcel = null; }
  var wrap = el('div');
  if (f && f.layer.id === 'sinks') {
    var p = f.properties, c = f.geometry.coordinates;
    wrap.appendChild(el('div', { cls: 'big', text: len(p.depth) + ' deep, ' + len(p.across) + ' across' }));
    wrap.appendChild(kv([['Kind', p.kind], ['Rank for this cave', '#' + p.rank + ' of ' + D.sinks.features.length], ['Why', p.why], ['Lowest point', len(p.bottom) + ' above sea level'], ['Area', D.metric ? num(p.area) + ' m\u00b2' : num(p.area * 10.7639) + ' sq ft']].concat(whereRows(c[1], c[0]))));
    wrap.appendChild(whereActs(c[1], c[0])); wrap.appendChild(el('p', { cls: 'note', text: 'Found by the computer from the lidar: a closed low spot in the ground. Road fills and ponds can look the same, so check it on the aerial photo and on foot.' }));
    return showInfo('Sinkhole', wrap);
  }
  if (f && (f.layer.id === 'stations' || f.layer.id === 'entrance' || f.layer.id === 'leads')) {
    var q = f.properties, cc = f.geometry.coordinates, lead = f.layer.id === 'leads';
    wrap.appendChild(el('div', { cls: 'big', text: lead ? (q.text || q.kind) : 'ent' in q ? q.entl : 'Station ' + q.n }));
    var rows = lead ? [['Kind', q.kind], ['Size', q.size], ['Station', q.n]] : [['Station', 'ent' in q ? q.n : ''], ['Elevation', len(q.z)]];
    groundAt(cc[1], cc[0]).then(function (g) {
      if (!lead && g !== null) rows.push(['Ground above', len(g)], ['Rock overhead', len(g - q.z)]);
      wrap.appendChild(kv(rows.concat(whereRows(cc[1], cc[0])))); wrap.appendChild(whereActs(cc[1], cc[0]));
    });
    return showInfo(lead ? 'Lead' : 'ent' in q ? 'Entrance' : 'Cave survey', wrap);
  }
  var pf = D.parcels && has('parcels') ? map.queryRenderedFeatures(e.point, { layers: ['parcels'] })[0] : null;
  if (pf) {
    selParcel = pf.id; map.setFeatureState({ source: 'parcels', id: selParcel }, { sel: true }); map.setFilter('parcels-s', ['==', ['id'], selParcel]);
    var P = D.parcels, a = pf.properties, g = function (k) { return k && a[k] != null ? String(a[k]).trim() : ''; }, owner = g(P.owner), mail = g(P.mail);
    wrap.appendChild(el('div', { cls: 'big', text: owner || 'Parcel ' + (g(P.id) || '') }));
    wrap.appendChild(kv([['Owner', owner], ['Mailing address', mail], ['Property address', g(P.site)], ['Acres', g(P.acres) ? num(+g(P.acres), 2) : ''], ['Parcel number', g(P.id)]]));
    var acts = el('div', { cls: 'acts' });
    if (owner) acts.appendChild(copyBtn('Copy owner and address', owner + (mail ? '\n' + mail : '')));
    if (P.record && g(P.id)) acts.appendChild(el('a', { cls: 'btn', href: P.record.replace('{id}', encodeURIComponent(g(P.id))), target: '_blank', rel: 'noopener noreferrer', text: 'County record' }));
    if (!owner && g(P.id)) acts.appendChild(el('a', { cls: 'btn', href: 'https://www.google.com/search?q=' + encodeURIComponent((a._place ? a._place + ' ' : '') + 'county property tax records parcel ' + g(P.id) + ' owner'), target: '_blank', rel: 'noopener noreferrer', text: 'Find the owner (county tax records)' }));
    if (owner) acts.appendChild(el('a', { cls: 'btn', href: 'https://www.google.com/search?q=' + encodeURIComponent(owner + ' ' + mail + ' phone'), target: '_blank', rel: 'noopener noreferrer', text: 'Look up a phone number' }));
    wrap.appendChild(acts);
    var det = el('details', {}, [el('summary', { text: 'Everything in the county record' })]), rest = []; Object.keys(a).forEach(function (k) { if (!/^(_|shape|objectid|globalid|fid)/i.test(k)) rest.push([k, a[k]]); }); det.appendChild(kv(rest)); wrap.appendChild(det);
    wrap.appendChild(el('p', { cls: 'note', text: 'From ' + P.source + (P.fetched ? ', as of ' + P.fetched : '') + '. Tax-map lines can be off by tens of feet; they are not a survey. ' + (owner ? 'Public tax records give a name and a mailing address, not a phone number.' : 'This public layer has the lines and parcel numbers only: the county\'s own tax-record site has the owner\'s name and mailing address.') + (P.terms ? ' ' + P.terms : '') }));
    return showInfo('Property', wrap);
  }
  groundAt(lat, lon).then(function (g) {
    wrap.appendChild(kv((g === null ? [] : [['Ground elevation', len(g)]]).concat(whereRows(lat, lon)))); wrap.appendChild(whereActs(lat, lon));
    showInfo('This spot', wrap);
  });
}
function geoDist(a, b) { var R = 6371008.8, r = Math.PI / 180, dl = (b[1] - a[1]) * r, dn = (b[0] - a[0]) * r, h = Math.sin(dl / 2) * Math.sin(dl / 2) + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dn / 2) * Math.sin(dn / 2); return 2 * R * Math.asin(Math.sqrt(h)); }
function drawMeasure() {
  var fs = mpts.map(function (p) { return { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } }; }), tot = 0;
  if (mpts.length > 1) { fs.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: mpts } }); for (var i = 1; i < mpts.length; i++) tot += geoDist(mpts[i - 1], mpts[i]); }
  map.getSource('measure').setData({ type: 'FeatureCollection', features: fs });
  var c = $('chip'); c.classList.toggle('hide', !measuring);
  c.innerHTML = (mpts.length < 2 ? 'Tap the map to measure' : esc(len(tot)) + (D.metric ? '' : ' (' + esc(num(tot / 1609.344, 2)) + ' mi)')) + '<button id="mUndo">Undo</button><button id="mDone">Done</button>';
  $('mUndo').onclick = function () { mpts.pop(); drawMeasure(); }; $('mDone').onclick = function () { measuring = false; mpts = []; $('bMeasure').classList.remove('on'); drawMeasure(); };
}

/* ---------- saving for use with no signal ---------- */
function tilesFor(b, z0, z1) {
  var out = [];
  for (var z = z0; z <= z1; z++) { var x0 = Math.floor(lon2x(b[0], z)), x1 = Math.floor(lon2x(b[2], z)), y0 = Math.floor(lat2y(b[3], z)), y1 = Math.floor(lat2y(b[1], z)); for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) out.push([z, x, y]); }
  return out;
}
var SHADEMB = 0.06, DEMMB = 0.07;
function saveDialog() {
  var vb = map.getBounds(), view = [Math.max(vb.getWest(), D.bounds[0]), Math.max(vb.getSouth(), D.bounds[1]), Math.min(vb.getEast(), D.bounds[2]), Math.min(vb.getNorth(), D.bounds[3])];
  var base = BASE[state.base], canBase = base && !base.noSave && base.url.indexOf('{bbox-epsg-3857}') < 0;
  var plan = function (b) { var t = tilesFor(b, D.dem.minzoom, D.dem.maxzoom).map(function (t) { return { k: 'dem', t: t }; }); if (BAKED) tilesFor(b, M.tiles.shade.minzoom, M.tiles.shade.maxzoom).forEach(function (q) { t.push({ k: 's', t: q }); }); if (canBase) tilesFor(b, Math.max(8, D.dem.minzoom), Math.min(base.maxzoom || 16, 17)).forEach(function (q) { t.push({ k: 'b', t: q }); }); return t; };
  var pv = view[0] < view[2] && view[1] < view[3] ? plan(view) : [], pa = plan(D.bounds);
  if (BAKED) { SHADEMB = M.tiles.shade.size / 1048576 / tilesFor(D.bounds, M.tiles.shade.minzoom, M.tiles.shade.maxzoom).length; DEMMB = M.tiles.dem / 1048576 / tilesFor(D.bounds, D.dem.minzoom, D.dem.maxzoom).length; }
  var est = function (p) { var mb = 0; p.forEach(function (j) { mb += j.k === 'dem' ? DEMMB : j.k === 's' ? SHADEMB : 0.025; }); return p.length + ' map pieces, about ' + (mb < 10 ? mb.toFixed(1) : Math.round(mb)) + ' MB'; };
  var box = dialog('<h2>Save for no signal</h2><p>Saves the ground, sinks, parcels and line plot to this device' + (canBase ? ', and the "' + esc(base.name) + '" map underneath' : base ? ' (the map underneath can\'t be saved; pick a USGS one first if you want it)' : '') + '. Open this same link later with no service and it works. GPS needs no signal.</p><div class="acts"><button class="btn go" id="svView">Save what is on screen</button><button class="btn" id="svAll">Save the whole map</button></div><p class="note">On screen: ' + est(pv) + '.<br>Whole map: ' + est(pa) + '.</p><progress id="svBar" class="hide" max="1" value="0"></progress><div id="svMsg" class="note"></div><div class="acts"><button class="btn" id="svNo">Close</button></div>');
  $('svNo').onclick = closeDialog;
  var run = function (p) {
    $('svView').disabled = $('svAll').disabled = true; $('svBar').classList.remove('hide'); var done = 0, bad = 0, i = 0;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    var next = function () {
      if (i >= p.length) return Promise.resolve(); var j = p[i++], z = j.t[0], x = j.t[1], y = j.t[2];
      var job = j.k === 'dem' ? idbGet('tiles', MAPID + '/dem/' + z + '/' + x + '/' + y).then(function (hit) { return hit || pm.getZxy(z, x, y).then(function (r) { return r && r.data ? idbPut('tiles', MAPID + '/dem/' + z + '/' + x + '/' + y, r.data) : null; }); })
        : j.k === 's' ? idbGet('tiles', MAPID + '/s/' + z + '/' + x + '/' + y).then(function (hit) { return hit || pmS.getZxy(z, x, y).then(function (r) { return r && r.data ? idbPut('tiles', MAPID + '/s/' + z + '/' + x + '/' + y, r.data) : null; }); })
        : baseTile(state.base, z, x, y).then(function (d) { return idbPut('tiles', MAPID + '/b/' + state.base + '/' + z + '/' + x + '/' + y, d); });
      return job.catch(function () { bad++; }).then(function () { done++; $('svBar').value = done / p.length; $('svMsg').textContent = done + ' of ' + p.length; return next(); });
    };
    Promise.all([next(), next(), next(), next()]).then(function () {
      idbPut('kv', MAPID + ':offline', new Date().toISOString());
      $('svMsg').textContent = bad ? 'Saved, but ' + bad + ' pieces could not be fetched. Try again with a better connection.' : 'Saved. This link now opens with no signal on this device.';
      if (!GID && navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage('precache');
    });
  };
  $('svView').onclick = function () { run(pv); }; $('svAll').onclick = function () { run(pa); };
}

/* ---------- wiring ---------- */
function dropParcel() { if (selParcel !== null) { map.setFeatureState({ source: 'parcels', id: selParcel }, { sel: false }); map.setFilter('parcels-s', ['==', ['id'], -1]); selParcel = null; } }
document.addEventListener('click', function (e) { var c = e.target.getAttribute && e.target.getAttribute('data-close'); if (c) { closeSheets(); mark(null); dropParcel(); } });
function showLayers() { var open = $('layers').classList.contains('hide'); closeSheets(); if (open) $('layers').classList.remove('hide'); sheetState(); }
function startMeasure() { closeSheets(); measuring = !measuring; mpts = []; $('bMeasure').classList.toggle('on', measuring); drawMeasure(); }
$('bLayers').onclick = $('fLayers').onclick = showLayers;
$('bMeasure').onclick = startMeasure;
$('fFind').onclick = function () { closeSheets(); if (geo) geo.trigger(); };
$('fMore').onclick = function () {
  var w = el('div'), row = function (t, sub, fn) { w.appendChild(el('button', { cls: 'item', on: { click: fn } }, [el('b', { text: t }), el('span', { text: sub })])); };
  if (state.home) row('Go to the cave', 'Shows the whole line plot', goHome);
  row('Measure a distance', 'Tap points on the map', startMeasure);
  row('Save for no signal', 'Keeps the map on this phone', function () { closeSheets(); saveDialog(); });
  row('Add another free map', 'Aerial, topo or your own address', function () { closeSheets(); addMapDialog(); });
  showInfo('More', w);
};
/* On a phone a panel is a sheet: pull its top edge up for more, down to put it away. */
['layers', 'info'].forEach(function (id) {
  var p = $(id), h = p.querySelector('.ph'), y0 = null, dy = 0;
  h.addEventListener('touchstart', function (e) { y0 = e.touches[0].clientY; dy = 0; }, { passive: true });
  h.addEventListener('touchmove', function (e) { if (y0 === null) return; dy = e.touches[0].clientY - y0; if (dy > 0) p.style.transform = 'translateY(' + dy + 'px)'; e.preventDefault(); }, { passive: false });
  h.addEventListener('touchend', function () { if (y0 === null) return; y0 = null; p.style.transform = ''; if (dy > 70) { if (p.classList.contains('tall')) p.classList.remove('tall'); else { closeSheets(); mark(null); dropParcel(); } } else if (dy < -30) p.classList.add('tall'); });
});
$('bSave').onclick = saveDialog;
if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1') { try { navigator.serviceWorker.register('sw.js'); } catch (e) { } }
start();
})();
