/* Cart (browser-local) and checkout. Orders post to the same Apps Script as the Reserve form, as kind "order".
   Copyright (C) 2026 Phillip M. Sullivan. */
(function () {
  var KEY = 'tacheoCart';
  var MINI_SHIP = 10;
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
  function save(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} badge(); }
  function money(n) { return '$' + n.toLocaleString('en-US'); }
  function count(c) { return c.reduce(function (a, i) { return a + i.qty; }, 0); }
  function esc(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

  function badge() {
    var b = document.getElementById('cartpill');
    if (!b) {
      b = document.createElement('a');
      b.id = 'cartpill'; b.href = 'checkout.html';
      b.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:50;background:#FF671F;color:#141517;font:700 14px/1 system-ui,sans-serif;padding:12px 16px;border-radius:999px;text-decoration:none;box-shadow:0 2px 10px rgba(0,0,0,.5)';
      document.body.appendChild(b);
    }
    var n = count(load());
    b.textContent = 'Cart (' + n + ')';
    b.hidden = n === 0 && !/checkout/.test(location.pathname);
  }

  function add(id, name, price, mini) {
    var c = load(), f = c.filter(function (i) { return i.id === id; })[0];
    if (f) f.qty++; else c.push({ id: id, name: name, price: price, mini: !!mini, qty: 1 });
    save(c);
  }

  function totals(c) {
    var sub = c.reduce(function (a, i) { return a + i.price * i.qty; }, 0);
    var hasMini = c.some(function (i) { return i.mini; });
    var hasOther = c.some(function (i) { return !i.mini; });
    return { sub: sub, ship: hasMini ? MINI_SHIP : 0, shipTbc: hasOther };
  }

  // Shop page: wire the Add to cart buttons.
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('button[data-cart]');
    if (!b) return;
    add(b.dataset.cart, b.dataset.name, Number(b.dataset.price), b.dataset.mini === '1');
    var t = b.textContent; b.textContent = 'Added ✓';
    setTimeout(function () { b.textContent = t; }, 1200);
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
    var t = totals(c);
    document.getElementById('carttotals').innerHTML = 'Items ' + money(t.sub) + '<br>Shipping ' +
      (t.ship ? money(t.ship) : '') + (t.shipTbc ? (t.ship ? ' for the minis; ' : '') + 'confirmed by email for the rest' : '') +
      '<br><b>Total ' + money(t.sub + t.ship) + (t.shipTbc ? ' + shipping for non-mini items' : '') + '</b>';
  }
  if (list) {
    list.addEventListener('click', function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      var c = load(), k;
      if (b.dataset.inc != null) c[+b.dataset.inc].qty++;
      else if (b.dataset.dec != null) { k = +b.dataset.dec; c[k].qty--; if (c[k].qty < 1) c.splice(k, 1); }
      else if (b.dataset.rm != null) c.splice(+b.dataset.rm, 1);
      save(c); render();
    });
    render();
  }
  if (form) {
    var opened = Date.now(), status = document.getElementById('cstatus');
    function say(t, k) { status.textContent = t; status.className = 'rstatus ' + (k || ''); }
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
      var t = totals(c); d.itemsTotal = t.sub; d.shipping = t.ship; d.shippingToConfirm = t.shipTbc; d.estimate = money(t.sub + t.ship);
      if (!d.name) return say('Please add your name.', 'bad');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) return say('Please check your email address.', 'bad');
      if (d.phone.replace(/\D/g, '').length < 10) return say('Please add a phone number.', 'bad');
      if (!d.address.line1 || !d.address.city || !d.address.state || !d.address.zip) return say('Please fill in your full address.', 'bad');
      var url = window.TACHEO_FORM_URL || '';
      if (url.indexOf('/exec') < 0) return say('Checkout isn\'t switched on yet. Please use the Message page.', 'bad');
      var btn = form.querySelector('button[type=submit]'); btn.disabled = true; say('Sending…');
      fetch(url, { method: 'POST', body: JSON.stringify(d) }).then(function (r) { return r.json(); }).then(function (res) {
        if (!res.ok) throw new Error(res.error || 'not sent');
        save([]); render(); form.reset(); form.hidden = true;
        say('Order sent. A confirmation is on its way to your inbox, and I\'ll email payment details.', 'ok');
      }).catch(function (e) { say('That didn\'t go through (' + (e && e.message || 'network') + '). Please try again in a minute.', 'bad'); })
        .then(function () { btn.disabled = false; });
    });
  }
  badge();
})();
