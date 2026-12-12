(function () {
  var html = document.documentElement;
  html.className += ' ek-boot';
  function store(t, n) {
    try {
      localStorage.setItem('elkot_token', t);
      localStorage.setItem('token', t);
      if (n) { localStorage.setItem('elkot_name', n); localStorage.setItem('userName', n); }
    } catch (e) {}
  }
  // رجوع من جوجل/فيسبوك: التوكن ييجي في الهاش
  var hash = location.hash || '';
  var m = hash.match(/[#&?]token=([^&]+)/);
  if (m) {
    var nm = hash.match(/[#&?]name=([^&]+)/);
    store(decodeURIComponent(m[1]), nm ? decodeURIComponent(nm[1]) : '');
    try { history.replaceState(null, '', location.pathname + location.search + '#/catalog'); } catch (e) {}
  }
  var t = null;
  try { t = localStorage.getItem('elkot_token') || localStorage.getItem('token'); } catch (e) {}
  // الموقع العام مفتوح للزوار. الحساب والإدارة فقط خلف تسجيل الدخول.
  window.EK_GATE = false;
  window.EK_AUTHED = !!t;
  setTimeout(function () { html.classList.remove('ek-boot'); }, 3000);
})();
