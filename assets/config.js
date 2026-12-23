/* Where forms go. Set either or both; with both set, every form goes to both.
   W3F_KEY: access key from web3forms.com (free; the key is safe to publish and does not reveal the email address). Emails the form.
   FORM_URL: Apps Script web app address (ends in /exec). Adds a row to the private order inbox sheet; it can only add rows.
   Copyright (C) 2026 Phillip M. Sullivan. */
/* TD-2 reservations switch. false: the Shop shows "Reservations open late February 2027" and no TD-2 can be ordered.
   true: the Shop shows the "Reserve a Tacheo" button and the extras list. Change this one word to open reservations. */
window.TACHEO_RESERVATIONS_OPEN = false;
window.TACHEO_W3F_KEY = '90b9ae25-903a-4e1b-9ab0-059ef89b009b';
window.TACHEO_FORM_URL = 'https://script.google.com/macros/s/AKfycbyz0Q374i7xdAfMsC8QtHowcZtl7kdAhC_7E4YxEj8zPLNOM7XxfCENIWczQis6VXnMxA/exec';
window.tacheoReady = function () { return !!(window.TACHEO_W3F_KEY || (window.TACHEO_FORM_URL || '').indexOf('/exec') > 0); };
window.tacheoSend = function (d) {
  function line(k, v) { return v ? k + ': ' + v + '\n' : ''; }
  function fail(e) { return { ok: false, error: (e && e.message) || 'network' }; }
  var sends = [];
  if (window.TACHEO_W3F_KEY) {
    var kind = d.kind === 'order' ? 'ORDER' : d.kind === 'reservation' ? 'RESERVATION' : 'MESSAGE';
    var m = line('Name', d.name) + line('Email', d.email) + line('Phone', d.phone) + line('Ship to', d.shipTo);
    if (d.items) m += '\nItems:\n' + d.items.map(function (i) { return '  ' + i.qty + ' x ' + i.name + ' @ $' + i.each; }).join('\n') +
      '\nItems total: $' + d.itemsTotal + '\nShipping: $' + d.shipping + (d.shippingToConfirm ? ' (non-mini shipping to confirm)' : '') + '\nEstimate: ' + d.estimate + '\n';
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
