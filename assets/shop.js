// Shop page: a link to a folded block (#notify, #calibration, #modification) opens it.
(function () {
  function open() {
    var el = location.hash && document.getElementById(location.hash.slice(1)); if (!el) return;
    var d = el.tagName === 'DETAILS' ? el : el.querySelector('details'); if (!d || !el.matches('.card, details')) return;
    d.open = true; el.scrollIntoView();
  }
  window.addEventListener('hashchange', open); open();
})();
