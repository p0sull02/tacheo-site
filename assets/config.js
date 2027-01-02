/* Where forms go. Set either or both; with both set, every form goes to both.
   W3F_KEY: access key from web3forms.com (free; the key is safe to publish and does not reveal the email address). Emails the form.
   FORM_URL: Apps Script web app address (ends in /exec). Adds a row to the private order inbox sheet; it can only add rows.
   Copyright (C) 2026 Phillip M. Sullivan. */
/* TD-3 reservations open and close by date, with nothing to do by hand: the Shop shows "open 15 January 2027" before OPEN,
   the "Reserve a TD-3" button and the extras list from OPEN until CLOSE, and "closed" after. Times are Pacific (-08:00).
   To force it, set FORCE to 'before', 'open' or 'after'; leave it '' to go by the dates. */
window.TACHEO_RESERVATIONS = { OPEN: '2027-01-15T00:00:00-08:00', CLOSE: '2027-02-16T00:00:00-08:00', FORCE: '' };
window.TACHEO_RES_STATE = (function (R) { var n = Date.now(); return R.FORCE || (n < Date.parse(R.OPEN) ? 'before' : n < Date.parse(R.CLOSE) ? 'open' : 'after'); })(window.TACHEO_RESERVATIONS);
window.TACHEO_RESERVATIONS_OPEN = window.TACHEO_RES_STATE === 'open';
/* Live countdown in every [data-countdown] element: to OPEN, then to CLOSE, then gone. The page reloads itself as the count
   runs out so the buttons switch with it. Hidden while FORCE is set, since the dates aren't in charge then. */
(function (R, state) {
  var els = document.querySelectorAll('[data-countdown]');
  if (!els.length || R.FORCE || state === 'after') return;
  var until = Date.parse(state === 'before' ? R.OPEN : R.CLOSE), units = ['days', 'hours', 'mins', 'secs'];
  Array.prototype.forEach.call(els, function (el) {
    el.innerHTML = '<span class="lbl">Reservations ' + (state === 'before' ? 'open' : 'close') + ' in</span>' +
      units.map(function (u) { return '<span class="u"><b></b>' + u + '</span>'; }).join('');
    el.hidden = false;
  });
  function tick() {
    var s = Math.ceil((until - Date.now()) / 1000);
    if (s <= 0) { clearInterval(timer); location.reload(); return; }
    var v = [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60];
    Array.prototype.forEach.call(els, function (el) {
      Array.prototype.forEach.call(el.querySelectorAll('b'), function (b, i) { b.textContent = i && v[i] < 10 ? '0' + v[i] : v[i]; });
    });
  }
  var timer = setInterval(tick, 1000);
  tick();
})(window.TACHEO_RESERVATIONS, window.TACHEO_RES_STATE);
/* Units in stock: the most of each that one cart can hold. Update the number here and the "left" label in shop.html. */
window.TACHEO_STOCK = { 'tacheo-td1-u': 3 };
/* Deals, applied by the cart on its own. Minis: every MINI_BUNDLE_QTY minis (any mix) cost MINI_BUNDLE_PRICE together (off: minis are $2.50 each, so 3 for $12 would cost more).
   Set a number to 0 to switch the deal off. Shipping is never free: every order pays the shipping worked out at checkout (TACHEO_SHIP below). */
window.TACHEO_DEALS = { MINI_BUNDLE_QTY: 0, MINI_BUNDLE_PRICE: 0 };
window.TACHEO_W3F_KEY = '90b9ae25-903a-4e1b-9ab0-059ef89b009b';
window.TACHEO_FORM_URL = 'https://script.google.com/macros/s/AKfycbyz0Q374i7xdAfMsC8QtHowcZtl7kdAhC_7E4YxEj8zPLNOM7XxfCENIWczQis6VXnMxA/exec';
/* Shipping estimate, worked out in the browser from the customer's ZIP. No carrier account or key is needed.
   Method: add up the packed weight of the cart, add the packaging, look up the USPS zone from Tumwater WA (ZIP 985)
   and price it at USPS Ground Advantage retail, then add PAD (10 percent) and round up to the dollar.
   Size is not used: USPS only prices by size above one cubic foot, and nothing here is close to that.
   RATES and ZONES come from USPS Notice 123 (effective 4 Oct 2026) and the USPS zone chart for 985 (1 Dec 2026):
   replace them when USPS changes prices. WEIGHTS are estimates in ounces: correct them from a kitchen scale any time. */
window.TACHEO_SHIP = {
  PAD: 0.10,
  WEIGHTS_OZ: { mini: 0.5, 'custom-name': 0.5, 'td-2-bumper': 2, 'td-2-impact-case': 17, 'tacheo-hard-case': 13, 'rod-extender': 0.5, 'cavway-insert': 2, 'extended-range': 3, 'custom-accent-colours': 0, 'tacheo-td-2': 16, 'tacheo-td-3': 16, 'td-3-cal-jig': 24, 'tacheo-td1-u': 16, other: 4 },
  MAILER_OZ: 1,      // padded mailer, used when the goods weigh MAILER_MAX_OZ or less and there is no TD-2
  MAILER_MAX_OZ: 6,
  BOX_OZ: 5,         // small box and padding, used otherwise
  MIN: 10,           // never less than this per order
  TD2_FLAT: 29,      // US shipping per TD-2 or TD-3, flat; anything else in the same order rides with it
  TD1U_FLOOR: 20,    // never less than this per TD1-U
  RATES: [[8,[8.4,8.55,8.65,8.8,9.35,9.5,9.7,10.2,10.2]],[15.999,[10.05,10.45,10.7,11.1,11.7,12.1,12.7,13.65,13.65]],[32,[11.3,12.0,12.7,13.5,14.85,15.85,17.2,19.8,19.8]],[48,[11.8,12.5,13.15,14.2,15.7,17.2,19.7,23.15,23.15]],[64,[13.05,13.55,14.45,15.65,17.8,19.7,22.3,25.65,25.65]],[80,[13.75,14.35,15.35,16.6,18.85,21.0,23.8,27.45,27.45]],[96,[14.3,14.7,15.65,17.15,19.8,22.45,25.75,29.75,29.75]],[112,[14.8,15.2,16.2,17.9,20.85,23.95,27.65,32.0,32.0]],[128,[15.4,15.65,16.6,18.45,21.8,25.5,29.85,34.55,34.55]],[144,[15.9,16.2,17.05,19.1,22.8,26.95,32.15,37.1,37.1]],[160,[16.75,17.1,18.05,20.2,24.25,28.9,34.7,40.85,40.85]]],
  ZONES: [[5,212,8],[214,268,8],[270,342,8],[344,344,8],[346,347,8],[349,352,8],[354,418,8],[420,427,8],[430,493,8],[494,494,7],[495,497,8],[498,509,7],[510,513,6],[514,516,7],[520,528,7],[530,532,7],[534,535,7],[537,551,7],[553,560,7],[561,567,6],[570,576,6],[577,577,5],[580,585,6],[586,586,5],[587,587,6],[588,588,5],[590,593,5],[594,594,4],[595,595,5],[596,599,4],[600,617,7],[618,619,8],[620,620,7],[622,623,7],[624,624,8],[625,627,7],[628,629,8],[630,631,7],[633,636,7],[637,639,8],[640,641,7],[644,658,7],[660,662,7],[664,668,7],[669,669,6],[670,673,7],[674,680,6],[681,681,7],[683,693,6],[700,701,8],[703,708,8],[710,714,8],[716,717,8],[718,719,7],[720,720,8],[721,721,7],[722,724,8],[725,731,7],[733,738,7],[739,739,6],[740,741,7],[743,755,7],[756,756,8],[757,757,7],[758,759,8],[760,769,7],[770,770,8],[772,781,8],[782,782,7],[783,785,8],[786,788,7],[789,789,8],[790,791,6],[792,798,7],[799,803,6],[804,805,5],[806,812,6],[813,816,5],[820,820,6],[821,831,5],[832,833,4],[834,834,5],[835,838,4],[840,847,5],[850,853,6],[855,857,6],[859,859,6],[860,860,5],[863,864,5],[865,865,6],[870,871,6],[873,885,6],[889,891,5],[893,893,5],[894,895,4],[897,898,4],[900,908,5],[910,918,5],[919,922,6],[923,928,5],[930,941,5],[942,942,4],[943,953,5],[954,961,4],[962,966,5],[967,967,8],[968,968,8],[969,969,9],[970,970,3],[971,972,2],[973,974,3],[975,976,4],[977,978,3],[979,979,4],[980,983,2],[984,985,1],[986,986,2],[988,988,3],[989,989,2],[990,994,3],[995,996,6],[997,997,7],[998,999,5]]
};
/* Orders and messages sent from FROM until UNTIL are answered on DAY. In that time the pages say so ([data-reply]) and so do
   the "sent" messages. From FROM on, lines that promised a ship date show their data-later text instead. Pacific times. */
window.TACHEO_REPLY = { FROM: '2027-01-11T00:00:00-08:00', UNTIL: '2027-02-17T00:00:00-08:00', DAY: 'February 16' };
(function (R) {
  var now = Date.now(), from = Date.parse(R.FROM);
  window.TACHEO_REPLY_ON = now >= from && now < Date.parse(R.UNTIL) ? ' on ' + R.DAY : '';
  if (now >= from) Array.prototype.forEach.call(document.querySelectorAll('[data-later]'), function (el) { el.textContent = el.dataset.later; });
  if (window.TACHEO_REPLY_ON) Array.prototype.forEach.call(document.querySelectorAll('[data-reply]'), function (el) { el.hidden = false; });
})(window.TACHEO_REPLY);
window.tacheoReady = function () { return !!(window.TACHEO_W3F_KEY || (window.TACHEO_FORM_URL || '').indexOf('/exec') > 0); };
window.tacheoSend = function (d) {
  function usd(n) { return '$' + (n % 1 ? n.toFixed(2) : n); }   // $10, but $2.50
  function line(k, v) { return v ? k + ': ' + v + '\n' : ''; }
  function fail(e) { return { ok: false, error: (e && e.message) || 'network' }; }
  var sends = [];
  if (window.TACHEO_W3F_KEY) {
    var kind = d.kind === 'order' ? 'ORDER' : d.kind === 'reservation' ? 'RESERVATION' : /^STOCK ALERT:/.test(d.notes || '') ? 'STOCK ALERT' : 'MESSAGE';
    var m = line('Name', d.name) + line('Email', d.email) + line('Phone', d.phone) + line('Ship to', d.shipTo);
    if (d.items) m += '\nItems:\n' + d.items.filter(function (i) { return i.each >= 0; }).map(function (i) { return '  ' + i.qty + ' x ' + i.name + ' @ ' + usd(i.each); }).join('\n') +
      (d.discount ? '\nItems before discount: ' + usd(d.itemsBeforeDiscount) + '\n' + d.discountNote + ': -' + usd(d.discount) : '') +
      '\nItems total: ' + usd(d.itemsTotal) + '\nShipping: ' + usd(d.shipping) + (d.shippingToConfirm ? ' (shipping to confirm)' : '') + (d.shippingNote ? ' (' + d.shippingNote + ')' : '') + '\nEstimate: ' + d.estimate + '\n';
    if (d.kind === 'reservation') m += line('Units', d.qty) + line('Add-ons', (d.addons || []).join(', ')) + line('Custom name', d.customName) + line('Estimate', d.estimate) + line('Wants text', d.wantsText ? 'yes' : 'no');
    m += (d.notes ? '\nNotes:\n' + d.notes + '\n' : '') + '\nPage: ' + d.page;
    sends.push(fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ access_key: window.TACHEO_W3F_KEY, subject: 'Tacheo website ' + kind + ': ' + (d.name || ''), from_name: 'Tacheo website', replyto: d.email, name: d.name, email: d.email, message: m, botcheck: d.website || '' }) })
      .then(function (r) { return r.json(); }).then(function (r) { return { ok: !!r.success, error: r.message }; }).catch(fail));
  }
  if ((window.TACHEO_FORM_URL || '').indexOf('/exec') > 0) {
    // No Content-Type header on purpose: a plain-text POST needs no CORS preflight, which Apps Script can't answer.
    sends.push(fetch(window.TACHEO_FORM_URL, { method: 'POST', body: JSON.stringify(d) })
      .then(function (r) { return r.json(); }).then(function (r) { return { ok: !!(r && r.ok), error: r && r.error }; }).catch(fail));
  }
  // Sent if either route took it, so one service being down never loses an order.
  return Promise.all(sends).then(function (rs) {
    for (var i = 0; i < rs.length; i++) if (rs[i].ok) return { ok: true };
    return rs[0] || { ok: false, error: 'not set up' };
  });
};
