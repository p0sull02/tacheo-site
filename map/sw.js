/* Topside shared map: keeps the page's own files on the device so the link opens with no signal. Map data is kept by the page itself. */
var V = 'ts-webmap-5';
var SHELL = ['index.html', 'app.js', 'config.js', 'manifest.webmanifest', 'lib/maplibre-gl.js', 'lib/maplibre-gl.css', 'lib/pmtiles.js', 'lib/contour.js', 'lib/fonts/f/0-255.pbf'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(V).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== V && k.indexOf('ts-webmap-') === 0; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('message', function (e) { if (e.data === 'precache') caches.open(V).then(function (c) { c.add('map.json'); }); });
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || e.request.headers.has('range')) return;
  var p = u.pathname; if (/\.bin$/.test(p)) return;
  if (/map\.json$/.test(p) || /\/$/.test(p) || /index\.html$/.test(p) || /app\.js$/.test(p) || /config\.js$/.test(p))   // newest first, the saved copy when there is no signal
    e.respondWith(fetch(e.request).then(function (r) { if (r.ok) { var cp = r.clone(); caches.open(V).then(function (c) { c.put(e.request, cp); }); } return r; }).catch(function () { return caches.match(e.request, { ignoreSearch: true }); }));
  else e.respondWith(caches.match(e.request).then(function (r) { return r || fetch(e.request).then(function (n) { if (n.ok && /\/lib\//.test(p)) { var cp = n.clone(); caches.open(V).then(function (c) { c.put(e.request, cp); }); } return n; }); }));
});
