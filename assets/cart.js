/* Cart (browser-local) and checkout. Orders post to the same Apps Script as the Reserve form, as kind "order".
   Copyright (C) 2026 Phillip M. Sullivan. */
(function () {
  var KEY = 'tacheoCart';
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
  function save(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} badge(); }
  function money(n) { return '$' + n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }   // $10, but $2.50
  function count(c) { return c.reduce(function (a, i) { return a + i.qty; }, 0); }
  function esc(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

  function badge() {
    var b = document.getElementById('cartpill');
    if (!b) {
      b = document.createElement('a');
      b.id = 'cartpill'; b.href = 'checkout.html';
      b.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:50;background:#FF671F;color:#141517;font:700 .875rem/1 system-ui,sans-serif;padding:12px 16px;border-radius:999px;text-decoration:none;box-shadow:0 2px 10px rgba(0,0,0,.5)';
      document.body.appendChild(b);
    }
    var n = count(load());
    b.textContent = 'Cart (' + n + ')';
    b.hidden = n === 0 && !/checkout/.test(location.pathname);
  }

  // No more of an item in the cart than there are in stock (TACHEO_STOCK in config.js).
  function cap(c) { var S = window.TACHEO_STOCK || {}; c.forEach(function (i) { if (S[i.id] != null && i.qty > S[i.id]) i.qty = S[i.id]; }); }

  // A reserved instrument. A TD-3's built-in upgrades are part of its own line, "tacheo-td-3:accent=Blue:range".
  function isUnit(id) { var base = String(id).split(':')[0]; return base === 'tacheo-td-2' || base === 'tacheo-td-3'; }

  function add(id, name, price, mini) {
    var c = load(), f = c.filter(function (i) { return i.id === id; })[0];
    if (f) f.qty++; else c.push({ id: id, name: name, price: price, mini: !!mini, qty: 1 });
    cap(c);
    save(c);
  }

  // Shipping estimate from the ZIP (the tables and weights are in config.js). Returns null when it can't be worked out.
  function shipping(c, zip, country) {
    var S = window.TACHEO_SHIP; if (!S || !c.length) return null;
    if (country && !/^(u\.?s\.?a?\.?|united states( of america)?)$/i.test(country.trim())) return null;
    var m = /^\s*(\d{3})\d{2}(-\d{4})?\s*$/.exec(zip || ''); if (!m) return null;
    var z3 = +m[1], zone = 0, i;
    for (i = 0; i < S.ZONES.length; i++) if (z3 >= S.ZONES[i][0] && z3 <= S.ZONES[i][1]) { zone = S.ZONES[i][2]; break; }
    if (!zone) return null;
    var oz = 0, td2 = 0, td1 = 0;
    c.forEach(function (it) {
      var id = String(it.id).split(':')[0], w = it.mini ? S.WEIGHTS_OZ.mini : S.WEIGHTS_OZ[id];
      if (w == null) w = S.WEIGHTS_OZ.other;
      oz += w * it.qty; if (isUnit(id)) td2 += it.qty; else if (id === 'tacheo-td1-u') td1 += it.qty;
    });
    oz += (!td2 && !td1 && oz <= S.MAILER_MAX_OZ) ? S.MAILER_OZ : S.BOX_OZ;
    if (td2) return { cost: td2 * S.TD2_FLAT + td1 * S.TD1U_FLOOR, oz: oz, zone: zone, flat: true };
    var rate = 0;
    for (i = 0; i < S.RATES.length; i++) if (oz <= S.RATES[i][0]) { rate = S.RATES[i][1][zone - 1]; break; }
    if (!rate) return null;
    return { cost: Math.max(Math.ceil(rate * (1 + S.PAD)), S.MIN || 0, td1 * S.TD1U_FLOOR), oz: oz, zone: zone };
  }

  // Deals (TACHEO_DEALS in config.js): a mini bundle (off: minis are $2.50 each). Shipping is always charged.
  var DEALS = window.TACHEO_DEALS || {};
  function bundle(c) {
    var q = DEALS.MINI_BUNDLE_QTY, p = DEALS.MINI_BUNDLE_PRICE; if (!q || !p) return { sets: 0, off: 0 };
    var minis = 0, cost = 0;
    c.forEach(function (i) { if (i.mini) { minis += i.qty; cost += i.price * i.qty; } });
    var sets = Math.floor(minis / q), each = minis ? cost / minis : 0;
    return { sets: sets, off: Math.max(0, Math.round(sets * (q * each - p))), minis: minis, note: 'Mini bundle, ' + q + ' for ' + money(p) + ' x ' + sets };
  }
  // The custom name coupon's price covers the case too: one case's lid art is free for each coupon in the cart.
  function covered(c) {
    var names = 0, arts = 0;
    c.forEach(function (i) { if (/^custom-name(:|$)/.test(i.id)) names += i.qty; else if (/, lid (lettering|icon) "/.test(i.id)) arts += i.qty; });
    var n = Math.min(names, arts);
    return { off: n * ART_PRICE, note: 'Case lid art included with custom name x ' + n };
  }
  function totals(c, zip, country) {
    var gross = c.reduce(function (a, i) { return a + i.price * i.qty; }, 0);
    var b = bundle(c), v = covered(c), off = b.off + v.off, note = [b.off ? b.note : '', v.off ? v.note : ''].filter(Boolean).join('; '), sub = gross - off;
    var s = shipping(c, zip, country);
    return { gross: gross, off: off, note: note, bundle: b, sub: sub, ship: s ? s.cost : 0, shipTbc: !s, shipInfo: s };
  }

  // Every cart line names its device, so the order email says which unit it is for. Worked out from the id, so
  // carts saved with older names are renamed too. Ids without ":unit=td3" are the TD-2 versions.
  var PARTS = { 'custom-name': 'Custom name coupon', 'td-2-bumper': 'Bumper', 'rod-extender': 'Measuring Rod Extender', 'td-2-impact-case': 'Impact Case' };
    function lineName(id, was) {
    var td3 = /:unit=td3$/.test(id), parts = String(id).replace(/:unit=td3$/, '').split(':'), base = parts.shift(), extra = parts.join(':');
    if (base === 'td-2-impact-case') return PARTS[base] + ', for TD-' + (td3 ? 3 : 2) + ', ' + (extra || 'PC');   // the material; older carts had PC only
    if (base === 'tacheo-hard-case') return 'Tacheo Hard Case (empty, no insert), ' + (extra || 'PC');
    if (PARTS[base]) return PARTS[base] + ', for TD-' + (td3 ? 3 : 2) + (extra ? ': "' + extra + '"' : '');
    return was;
  }
  (function () { var c = load(), ch = false; c.forEach(function (i) { var n = lineName(i.id, i.name); if (n !== i.name) { i.name = n; ch = true; } }); if (ch) save(c); })();

  // A case card shows the look list for PETG only, and the text box only for the buyer's own lid art.
  var ART_PRICE = 10;
  function showCaseFields(card) {
    var mat = card.querySelector('select[id^=case-mat-]'), art = card.querySelector('select[id^=case-art-]'); if (!mat || !art) return;
    var petg = mat.value === 'PETG', look = card.querySelector('select[id^=case-look-]');
    var only = card.querySelector('[data-for=PETG]'); if (only) only.hidden = !petg;
    ['lettering', 'icon'].forEach(function (k) { card.querySelectorAll('[data-for=' + k + ']').forEach(function (el) { el.hidden = art.value.indexOf(k) < 0; }); });
    // The TD-3 card's picture follows its look list; the standard look card shows the TD-2 inside when the Impact Case is picked.
    var unit = card.querySelector('[data-for=unit]'); if (unit) unit.hidden = !(mat.value && mat.options[mat.selectedIndex].dataset.id === 'td-2-impact-case');
    var note = card.querySelector('[data-for=td3]'); if (note) note.hidden = !(mat.value && mat.options[mat.selectedIndex].dataset.td3);
    var pic = card.querySelector('img[data-std]'); if (!pic) return;
    var n = look && look.options[look.selectedIndex].dataset.pic, src = pic.dataset.std;
    if (petg && n && n !== '04') src = 'assets/img/cases/' + n + '.webp';
    if (pic.dataset.unit && mat.value && mat.options[mat.selectedIndex].dataset.id === 'td-2-impact-case') src = pic.dataset.unit;
    if (pic.getAttribute('src') !== src) pic.setAttribute('src', src);
    if (pic.dataset.unit && pic.hasAttribute('data-3d')) pic.setAttribute('data-3d', src === pic.dataset.unit ? 'impact-case' : 'hard-case');
  }
  // "Build your TD-3": the price follows the choices.
  var UPGRADE_PRICE = 35;
  function td3Price() {
    var colour = document.getElementById('td3-accent'), range = document.getElementById('td3-range');
    return 399 + (colour.value ? UPGRADE_PRICE : 0) + (range.checked ? UPGRADE_PRICE : 0);
  }
  function showTd3Price() { var out = document.getElementById('td3-price'); if (out) out.textContent = money(td3Price()); }
  showTd3Price();   // a browser can restore the choices on Back
  document.addEventListener('change', function (ev) {
    if (/^td3-(accent|range)$/.test(ev.target.id)) showTd3Price();
    var card = /^case-(mat|art|look)-/.test(ev.target.id) && ev.target.closest('.card'); if (card) showCaseFields(card);
  });

  // Shop page: wire the Add to cart buttons.
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('button[data-cart]');
    if (!b) return;
    var td3 = false, id = b.dataset.cart, name = b.dataset.name, price = Number(b.dataset.price);
    // "Build your TD-3": the chosen upgrades go into the unit's own line and price, so each unit keeps its own.
    if (b.dataset.build != null) {
      if (!resOpen) return;
      var colour = document.getElementById('td3-accent'), range = document.getElementById('td3-range'), parts = [];
      if (colour.value) { id += ':accent=' + colour.value; parts.push(colour.value + ' accent'); }
      if (range.checked) { id += ':range'; parts.push('Extended Range'); }
      if (parts.length) name += ', ' + parts.join(', ');
      price = td3Price(); colour.value = ''; range.checked = false; showTd3Price();
    }
    // Items that need lettering (the name coupon): the text goes into the cart line, one line per name.
    if (b.dataset.cartText) {
      var inp = document.getElementById(b.dataset.cartText), txt = (inp.value || '').trim().toUpperCase();
      var st = b.closest('.card').querySelector('.rstatus');
      if (!txt) { if (st) { st.textContent = 'Type the name for the coupon first.'; st.className = 'rstatus bad'; } var fold = b.closest('.card').querySelector('details'); if (fold) fold.open = true; inp.focus(); return; }
      if (st) st.textContent = '';
      id += ':' + txt; name += ': "' + txt + '"'; inp.value = '';
    }
    // The mini survey book takes an optional caving club name for its back cover (minibook.js), one line per name.
    if (b.dataset.cartClub) {
      var box = document.getElementById(b.dataset.cartClub), msg = b.closest('.card').querySelector('.rstatus');
      var club = window.tacheoClubName ? window.tacheoClubName(box.value) : { name: box.value.trim().toUpperCase() };
      if (club.error) { msg.textContent = club.error; msg.className = 'rstatus bad'; box.focus(); return; }
      if (club.name) { id += ':' + club.name; name += ', back: "' + club.name + '"'; box.value = ''; box.dispatchEvent(new Event('input')); }
    }
    // An option picked from a list (accent colour, case material), one line per choice. An option can carry its own price.
    if (b.dataset.cartPick) {
      var sel = document.getElementById(b.dataset.cartPick), note = b.closest('.card').querySelector('.rstatus');
      if (!sel.value) { note.textContent = 'Choose ' + (/mat/.test(sel.id) ? 'a material' : 'a colour') + ' first.'; note.className = 'rstatus bad'; var fd = sel.closest('details') || b.closest('.card').querySelector('details'); if (fd) fd.open = true; sel.focus(); return; }
      var opt = sel.options[sel.selectedIndex]; td3 = !!opt.dataset.td3; if (opt.dataset.id) { id = opt.dataset.id; name = opt.dataset.name; }   // a look card: empty or Impact Case
      note.textContent = ''; price = Number(sel.options[sel.selectedIndex].dataset.price || price); id += ':' + sel.value; name += ': ' + sel.value; if (!b.dataset.cartCase) sel.value = '';
    }
    // Hard cases: PETG comes in a choice of looks, and either material can carry the buyer's own lettering or icon.
    if (b.dataset.cartCase) {
      var d = b.dataset.cartCase, look = document.getElementById('case-look-' + d) || { value: b.dataset.look }, art = document.getElementById('case-art-' + d);
      var card = b.closest('.card'), warn2 = card.querySelector('.rstatus'), petg = /:PETG$/.test(id);
      var field = function (k) { return document.getElementById('case-' + k + '-' + d); };
      var clean = function (k) { return field(k).value.replace(/[:"]/g, '').trim(); };
      var words = [clean('text'), clean('text2')].filter(Boolean).join(' / ').toUpperCase(), icon = clean('icon').toUpperCase();
      var ask = /lettering/.test(art.value) && !words ? ['text', 'Type your lettering first.'] : /icon/.test(art.value) && !icon ? ['icon', 'Say what the icon is first.'] : null;
      if (ask) { warn2.textContent = ask[1]; warn2.className = 'rstatus bad'; card.querySelector('details').open = true; field(ask[0]).focus(); return; }
      if (petg) { id += ', ' + look.value; name += ', ' + look.value; }
      if (art.value) {
        var extra = ', lid ' + [/lettering/.test(art.value) ? 'lettering "' + words + '"' : '', /icon/.test(art.value) ? 'icon "' + icon + '"' : ''].filter(Boolean).join(' + ');
        id += extra; name += extra; price += ART_PRICE; field('text').value = field('text2').value = field('icon').value = ''; art.value = '';
      }
      document.getElementById('case-mat-' + d).value = ''; look.value = 'Survey Line White'; showCaseFields(b.closest('.card'));
    }
    var ok = b.closest('.card') && b.closest('.card').querySelector('.rstatus');
    if (ok) ok.textContent = '';
    // A card in the TD-3 section: its own cart line, taken only while reservations are open.
    if (b.dataset.unit === 'TD-3') { if (!resOpen) return; id += ':unit=td3'; }
    else if (td3) id += ':unit=td3';   // a TD-3 Impact Case, orderable now, ships with the TD-3
    name = lineName(id, name);
    add(id, name, price, b.dataset.mini === '1');
    var t = b.textContent; b.textContent = 'Added ✓';
    setTimeout(function () { b.textContent = t; }, 1200);
  });

  // Items taken off the shop for now (out of stock): drop them from carts saved earlier. Empty the list to bring them back.
  var OUT = ['impact-case', 'tacheo-td1-u'];
  (function () { var c = load(), k = c.filter(function (i) { return OUT.indexOf(i.id) < 0; }); if (k.length !== c.length) save(k); })();

  // Minis are $2.50 each: a mini saved in a cart at an older price is repriced.
  var MINI_PRICE = 2.5;
  (function () { var c = load(), ch = false; c.forEach(function (i) { if (i.mini && i.price !== MINI_PRICE) { i.price = MINI_PRICE; ch = true; } }); if (ch) save(c); })();

  // The bumper is $40 (it was $49, and $35 before that): reprice one saved in a cart at an older price.
  (function () { var c = load(), ch = false; c.forEach(function (i) { if (i.id === 'td-2-bumper' && i.price !== 40) { i.price = 40; ch = true; } }); if (ch) save(c); })();

  // The Impact Case is $55 and the empty Hard Case $45 (both were $30): reprice one saved in a cart at an older price.
  (function () { var P = { 'td-2-impact-case': 55, 'tacheo-hard-case': 45 }, c = load(), ch = false; c.forEach(function (i) { if (P[i.id] && i.price !== P[i.id]) { i.price = P[i.id]; ch = true; } }); if (ch) save(c); })();

  // Own lid art went from $25 to $10: reprice a case saved with it. The case's own price comes from its version and material.
  (function () { var c = load(), ch = false; c.forEach(function (i) {
    if (!/, lid (lettering|icon) "/.test(i.id)) return;
    var pc = /^[^:]+:PC,/.test(i.id), p = (/^td-2-impact-case:/.test(i.id) ? (pc ? 55 : 35) : (pc ? 45 : 25)) + ART_PRICE;
    if (i.price !== p) { i.price = p; ch = true; } }); if (ch) save(c); })();

  // The custom name went from $35 to $25 (its id carries the lettering, "custom-name:TEXT"): reprice one saved before that.
  (function () { var c = load(), ch = false; c.forEach(function (i) { if (/^custom-name(:|$)/.test(i.id) && i.price !== 25) { i.price = 25; ch = true; } }); if (ch) save(c); })();

  // Reservations: show each block for its state: before, open or after the dates in config.js ("closed" = before or after).
  var resState = window.TACHEO_RES_STATE || 'before', resOpen = resState === 'open';
  Array.prototype.forEach.call(document.querySelectorAll('[data-res]'), function (el) {
    var w = el.dataset.res; el.hidden = !(w === resState || (w === 'closed' && !resOpen));
  });
  // The TD-2 run is sold out, and a TD-3 can be ordered only while reservations are open: drop any other unit from a saved cart.
  (function () { var c = load(), k = c.filter(function (i) { return !isUnit(i.id) || (resOpen && String(i.id).split(':')[0] === 'tacheo-td-3'); }); if (k.length !== c.length) save(k); })();
  // The TD-3 calibration jig is reserved in the same window as the TD-3.
  (function () { if (resOpen) return; var c = load(), k = c.filter(function (i) { return i.id !== 'td-3-cal-jig'; }); if (k.length !== c.length) save(k); })();
  // TD-3 versions of the accessories are taken only in that window too.
  (function () { if (resOpen) return; var c = load(), k = c.filter(function (i) { return String(i.id).indexOf(':unit=td3') < 0 || /^td-2-impact-case:/.test(i.id); }); if (k.length !== c.length) save(k); })();
  // Upgrades saved as lines of their own (before they became part of the unit's line) are dropped.
  (function () { var c = load(), k = c.filter(function (i) { return !/^(extended-range|custom-accent-colours)(:|$)/.test(i.id); }); if (k.length !== c.length) save(k); })();
  // "Order a TD1-U": the click above has put it in the cart; show the add-ons box. Its big button opens the list.
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('[data-reveal], [data-toggle]'); if (!t) return;
    if (t.dataset.toggle) { var ex = document.getElementById(t.dataset.toggle); ex.hidden = !ex.hidden; t.setAttribute('aria-expanded', String(!ex.hidden)); return; }
    var box = document.getElementById(t.dataset.reveal); if (box) { box.hidden = false; box.scrollIntoView({ block: 'nearest' }); }
  });
  // "Reserve a Tacheo": the click above has put the TD-2 in the cart; now offer the extras.
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('[data-reserve], #extras-toggle');
    if (!t) return;
    var box = document.getElementById('res-added'), ex = document.getElementById('extras');
    if (t.id === 'extras-toggle') { ex.hidden = !ex.hidden; t.setAttribute('aria-expanded', String(!ex.hidden)); return; }
    if (box) { box.hidden = false; box.scrollIntoView({ block: 'center' }); }
  });

  // Checkout page.
  var list = document.getElementById('cartlist');
  var form = document.getElementById('checkout-form');
  function render() {
    if (!list) return;
    var c = load();
    if (!c.length) { list.innerHTML = '<p class="muted">Your cart is empty. <a href="shop.html">Back to the shop</a>.</p>'; if (form) form.hidden = true; document.getElementById('carttotals').textContent = ''; return; }
    if (form) form.hidden = false;
    list.innerHTML = c.map(function (i, idx) {
      return '<div class="cartrow" style="display:flex;gap:12px;align-items:center;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--rule)">' +
        '<span>' + esc(i.name) + '</span><span style="white-space:nowrap">' +
        '<button type="button" data-dec="' + idx + '" aria-label="Fewer">−</button> ' + i.qty + ' <button type="button" data-inc="' + idx + '" aria-label="More">+</button> ' +
        money(i.price * i.qty) + ' <button type="button" data-rm="' + idx + '" aria-label="Remove ' + esc(i.name) + '">✕</button></span></div>';
    }).join('');
    var zipEl = form && form.querySelector('[name=zip]'), ctyEl = form && form.querySelector('[name=country]');
    var zip = zipEl ? zipEl.value.trim() : '', t = totals(c, zip, ctyEl ? ctyEl.value : '');
    var shipLine = t.shipInfo && t.shipInfo.flat ? money(t.ship) + ' <span class="muted">(flat ' + money(window.TACHEO_SHIP.TD2_FLAT) + ' per unit)</span>'
      : t.shipInfo ? money(t.ship) + ' <span class="muted">(USPS Ground Advantage to ' + esc(zip) + ')</span>'
      : (zip ? 'confirmed by email for this address' : '<span class="muted">enter your ZIP code below to see it</span>');
    var q = DEALS.MINI_BUNDLE_QTY, hint = '';
    if (q && t.bundle.minis % q) hint = '<br><span class="muted">Any ' + q + ' minis are ' + money(DEALS.MINI_BUNDLE_PRICE) + ': add ' + (q - t.bundle.minis % q) + ' more for the next bundle.</span>';
    document.getElementById('carttotals').innerHTML = 'Items ' + money(t.gross) +
      (t.off ? '<br>' + esc(t.note) + ' <b>−' + money(t.off) + '</b>' : '') + hint + '<br>Shipping ' + shipLine +
      '<br><b>Total ' + money(t.sub + t.ship) + (t.shipInfo ? '' : ' + shipping') + '</b>';
  }
  if (list) {
    list.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      var c = load(), k;
      if (b.dataset.inc != null) { c[+b.dataset.inc].qty++; cap(c); }
      else if (b.dataset.dec != null) { k = +b.dataset.dec; c[k].qty--; if (c[k].qty < 1) c.splice(k, 1); }
      else if (b.dataset.rm != null) c.splice(+b.dataset.rm, 1);
      save(c); render();
    });
    render();
  }
  if (form) {
    form.addEventListener('input', function (ev) { if (/^(zip|country)$/.test(ev.target.name)) render(); });
    var opened = Date.now(), status = document.getElementById('cstatus');
    function say(t, k) { status.textContent = t; status.className = 'rstatus ' + (k || ''); }
    // A mistake marks its field, puts the reason under it and moves the cursor there.
    function clearBad() { form.querySelectorAll('[aria-invalid]').forEach(function (e) { e.removeAttribute('aria-invalid'); e.removeAttribute('aria-describedby'); }); form.querySelectorAll('.ferr').forEach(function (e) { e.remove(); }); }
    function bad(name, msg) {
      var e = form.querySelector('[name=' + name + ']');
      if (e) { var m = document.createElement('span'); m.className = 'ferr'; m.id = 'err-' + name; m.textContent = msg; e.after(m); e.setAttribute('aria-invalid', 'true'); e.setAttribute('aria-describedby', m.id); e.focus(); e.scrollIntoView({ block: 'center' }); }
      say(msg, 'bad');
    }
    form.addEventListener('input', function (ev) { if (ev.target.hasAttribute('aria-invalid')) { clearBad(); say(''); } });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var g = function (n) { var e = form.querySelector('[name=' + n + ']'); return e ? e.value.trim() : ''; };
      var c = load();
      if (!c.length) { say('Your cart is empty.', 'bad'); return; }
      var d = { kind: 'order', page: location.href, filledInSeconds: Math.round((Date.now() - opened) / 1000), website: g('website'),
        name: g('name'), email: g('email'), phone: g('phone'),
        address: { line1: g('line1'), line2: g('line2'), city: g('city'), state: g('state'), zip: g('zip'), country: g('country') },
        shipTo: [g('line1'), g('line2'), g('city'), g('state'), g('zip'), g('country')].filter(Boolean).join(', '),
        notes: g('notes'), items: c.map(function (i) { return { name: i.name, qty: i.qty, each: i.price }; }) };
      var t = totals(c, g('zip'), g('country'));
      if (t.shipInfo && t.shipInfo.flat) d.shippingNote = 'flat unit shipping, ' + t.shipInfo.oz + ' oz packed, zone ' + t.shipInfo.zone;
      else if (t.shipInfo) d.shippingNote = 'USPS Ground Advantage estimate, zone ' + t.shipInfo.zone + ', ' + t.shipInfo.oz + ' oz packed, incl. 10%';
      if (t.off) { d.itemsBeforeDiscount = t.gross; d.discount = t.off; d.discountNote = t.note; d.items.push({ name: t.note + ' (discount)', qty: 1, each: -t.off }); }
      d.freeShipping = false; d.itemsTotal = t.sub; d.shipping = t.ship; d.shippingToConfirm = t.shipTbc; d.estimate = money(t.sub + t.ship);
      clearBad();
      if (!d.name) return bad('name', 'Please add your name.');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) return bad('email', 'Please check your email address.');
      if (d.phone.replace(/\D/g, '').length < 10) return bad('phone', 'Please add a phone number.');
      var need = { line1: 'Please add your street address.', city: 'Please add your city.', state: 'Please add your state.', zip: 'Please add your ZIP or postal code.' };
      for (var f in need) if (!d.address[f]) return bad(f, need[f]);
      if (!(window.tacheoReady && window.tacheoReady())) return say('Checkout isn\'t switched on yet. Please use the Message page.', 'bad');
      var btn = form.querySelector('button[type=submit]'), label = btn.textContent; btn.disabled = true; btn.textContent = 'Sending…'; say('');
      window.tacheoSend(d).then(function (res) {
        if (!res.ok) throw new Error(res.error || 'not sent');
        btn.textContent = 'Sent ✓'; btn.classList.add('sent');
        return new Promise(function (go) { setTimeout(go, 700); }).then(function () {
          // The status line sits inside the form, which is hidden once the cart is empty, so the confirmation goes in the cart area.
          save([]); render(); form.reset(); form.hidden = true; say('');
          list.innerHTML = '<p class="rstatus ok" id="order-sent" role="status" tabindex="-1"><b>Order sent.</b> I\'ll email ' + esc(d.email) + (window.TACHEO_REPLY_ON || '') + ' to confirm it, with payment details (Zelle preferred).</p>' +
            '<p class="muted"><a href="shop.html">Back to the shop</a></p>';
          var done = document.getElementById('order-sent'); done.focus({ preventScroll: true }); done.scrollIntoView({ block: 'center' });
        });
      }).catch(function (e) { say('That didn\'t go through (' + (e && e.message || 'network') + '). Please try again in a minute.', 'bad'); })
        .then(function () { btn.disabled = false; btn.textContent = label; btn.classList.remove('sent'); });
    });
  }
  badge();
})();
