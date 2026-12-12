// EL KOT — auth state (API connector moved to elkot-core.js)
function checkAuthState() {
  const urlParams = new URLSearchParams(window.location.search);
  const urlToken = urlParams.get('token');
  const urlName = urlParams.get('name');
  if (urlToken) {
    localStorage.setItem('elkot_token', urlToken);
    if (urlName) localStorage.setItem('elkot_name', urlName);
    window.history.replaceState({}, document.title, window.location.pathname);
  }
  const token = localStorage.getItem('elkot_token');
  const name = localStorage.getItem('elkot_name');
  const navUserName = document.getElementById('navUserName');
  if (navUserName) navUserName.textContent = token ? (name ? 'أهلاً، ' + name : 'حسابي') : 'تسجيل الدخول';
}
document.addEventListener('DOMContentLoaded', checkAuthState);

// دخول اجتماعي — يشتغل فقط لو مفاتيح OAuth مضبوطة على السيرفر، وإلا نوضح السبب
function ekShowAlert(msg) {
  var box = document.getElementById('alertBox');
  if (!box) { alert(msg); return; }
  box.textContent = msg;
  box.classList.add('show');
  box.style.display = 'block';
  box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
// تسجيل الخروج: بيبطّل التوكن على السيرفر الأول، وبعدها يمسحه من المتصفح
async function ekLogout(allDevices) {
  var t = null;
  try { t = localStorage.getItem('elkot_token') || localStorage.getItem('token'); } catch (e) {}
  try {
    if (t) {
      await fetch(allDevices ? '/api/auth/logout-all' : '/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + t }
      });
    }
  } catch (e) { /* الشبكة قطعت: نكمل بالتنظيف المحلي */ }
  try {
    localStorage.removeItem('elkot_token');
    localStorage.removeItem('token');
    localStorage.removeItem('elkot_name');
    localStorage.removeItem('userName');
  } catch (e) {}
  window.EK_AUTHED = false;
  if (typeof window.EK_CLOSE_GATE === 'function') window.EK_CLOSE_GATE();
  try { location.hash = '#/login'; } catch (e) {}
  setTimeout(function () { location.reload(); }, 80);
}
window.ekLogout = ekLogout;

async function ekSocialLogin(provider) {
  var names = { google: 'Google', facebook: 'Facebook' };
  try {
    var res = await fetch('/api/auth/status');
    var st = await res.json();
    if (st && st[provider]) { window.location.href = '/api/auth/' + provider; return; }
  } catch (e) { /* السيرفر مش متاح */ }
  ekShowAlert('الدخول بحساب ' + (names[provider] || provider) +
    ' غير مفعّل على الموقع حالياً (محتاج مفاتيح OAuth من صاحب الموقع). استخدم البريد الإلكتروني وكلمة المرور.');
}

/* ============================================================
   INNER AUTH VIEW (#/login) — wired to the same API as login.html
   ============================================================ */
(function ekAuthWiring() {
  var view = document.getElementById('ek-view-login');
  if (!view) return;

  function alertBox() { return document.getElementById('alertBox'); }
  function setAlert(msg, kind) {
    var box = alertBox();
    if (!box) return;
    box.className = 'alert ' + (kind || 'alert-error') + ' show';
    box.textContent = msg;
    box.style.display = 'block';
  }
  function clearAlert() {
    var box = alertBox();
    if (!box) return;
    box.className = 'alert';
    box.textContent = '';
    box.style.display = 'none';
  }
  function show(name) {
    var found = false;
    view.querySelectorAll('.auth-view').forEach(function (s) {
      var on = s.id === 'view-' + name;
      s.classList.toggle('active', on);
      if (on) found = true;
    });
    if (found) clearAlert();
  }
  window.ekAuthShow = show;

  function fieldErr(id, bad, msg) {
    var el = document.getElementById(id);
    if (!el) return;
    if (msg) el.textContent = msg;
    el.classList.toggle('show', !!bad);
  }
  function emailOk(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); }
  function phoneOk(v) { return String(v || '').replace(/\D/g, '').length >= 8; }
  function identOk(v) { return emailOk(v) || phoneOk(v); }
  function passOk(v) { return v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v); }
  function saveSession(data) {
    var token = (data && data.token) || '';
    var name = (data && data.user && data.user.name) || '';
    try {
      localStorage.setItem('elkot_token', token);
      localStorage.setItem('token', token);
      if (name) { localStorage.setItem('elkot_name', name); localStorage.setItem('userName', name); }
    } catch (e) {}
    if (typeof checkAuthState === 'function') checkAuthState();
  }
  async function post(path, body) {
    var res = await fetch('/api' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    var data = {};
    try { data = await res.json(); } catch (e) {}
    if (!res.ok || !data.success) {
      var err = new Error(data.message || 'تعذر إكمال الطلب، جرّب تاني.');
      err.code = data.code;
      err.email = data.email;
      err.data = data;
      throw err;
    }
    return data;
  }

  view.addEventListener('click', function (e) {
    var go = e.target.closest ? e.target.closest('[data-go]') : null;
    if (go) { e.preventDefault(); show(go.getAttribute('data-go')); return; }
    var tp = e.target.closest ? e.target.closest('.toggle-pass') : null;
    if (tp) {
      var input = document.getElementById(tp.getAttribute('data-toggle'));
      if (input) {
        var wasPass = input.type === 'password';
        input.type = wasPass ? 'text' : 'password';
        tp.setAttribute('aria-label', wasPass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور');
      }
    }
  });

  var sp = document.getElementById('su_pass');
  if (sp) sp.addEventListener('input', function () {
    var v = sp.value, s = 0;
    if (v.length >= 8) s++;
    if (/[A-Za-z]/.test(v) && /\d/.test(v)) s++;
    if (v.length >= 12) s++;
    if (/[^A-Za-z0-9]/.test(v)) s++;
    var bar = document.getElementById('su_strength');
    if (bar) bar.className = 'strength' + (s ? ' s' + s : '');
  });

  var fLogin = document.getElementById('formLogin');
  if (fLogin) fLogin.addEventListener('submit', async function (e) {
    e.preventDefault();
    clearAlert();
    var email = ((document.getElementById('li_email') || {}).value || '').trim();
    var pass = (document.getElementById('li_pass') || {}).value || '';
    var ok = true;
    fieldErr('li_email_err', !identOk(email)); ok = ok && identOk(email);
    fieldErr('li_pass_err', !pass); ok = ok && !!pass;
    if (!ok) return;
    var btn = document.getElementById('btnLogin');
    if (btn) btn.disabled = true;
    try {
      var data = await post('/login', { email: email, password: pass });
      saveSession(data);
      setAlert('تم تسجيل الدخول بنجاح، جاري تحويلك...', 'alert-ok');
      setTimeout(function () {
        if (typeof window.EK_OPEN_GATE === 'function') window.EK_OPEN_GATE();
        location.hash = '#/catalog';
        location.reload();
      }, 900);
    } catch (err) {
      if (err.code === 'email_not_verified') {
        showVerify(err.email || email, 'حسابك موجود لكنه لم يُفعَّل بعد. اطلب رمزاً جديداً لو انتهت صلاحية الرمز القديم.');
        setAlert(err.message, 'alert-info');
        return;
      }
      setAlert(err.message, 'alert-error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  var fSignup = document.getElementById('formSignup');
  if (fSignup) fSignup.addEventListener('submit', async function (e) {
    e.preventDefault();
    var sbtn = document.getElementById('btnSignup');
    if (sbtn && sbtn.getAttribute('data-gate-ready') === '1') {
      if (typeof window.EK_OPEN_GATE === 'function') window.EK_OPEN_GATE();
      location.hash = '#/catalog';
      return;
    }
    clearAlert();
    var name = ((document.getElementById('su_name') || {}).value || '').trim();
    var email = ((document.getElementById('su_email') || {}).value || '').trim();
    var phone = ((document.getElementById('su_phone') || {}).value || '').trim();
    var p1 = (document.getElementById('su_pass') || {}).value || '';
    var p2 = (document.getElementById('su_pass2') || {}).value || '';
    var ok = true;
    fieldErr('su_name_err', name.length < 2); ok = ok && name.length >= 2;
    var emailBad = email && !emailOk(email);
    var phoneBad = phone && !phoneOk(phone);
    var missingBoth = !email && !phone;
    fieldErr('su_email_err', emailBad || missingBoth); ok = ok && !emailBad && !missingBoth;
    fieldErr('su_phone_err', phoneBad); ok = ok && !phoneBad;
    fieldErr('su_pass_err', !passOk(p1)); ok = ok && passOk(p1);
    fieldErr('su_pass2_err', p1 !== p2); ok = ok && p1 === p2;
    if (!ok) return;
    var btn = document.getElementById('btnSignup');
    if (btn) btn.disabled = true;
    try {
      var data = await post('/register', { name: name, email: email, password: p1, phone: phone });
      if (data.verification_required) {
        if (data.code_sent) {
          showVerify(data.email, 'الرمز صالح 15 دقيقة. لو ما وصلك، اضغط إعادة إرسال الرمز.');
          setAlert('أرسلنا رمزاً مكوّناً من 6 أرقام إلى ' + data.email, 'alert-ok');
        } else {
          showVerify(data.email, 'تعذّر إرسال الرمز إلى هذا البريد الآن. جرّب إعادة الإرسال، ولو استمرت المشكلة تواصل معنا.');
          setAlert('أنشأنا الحساب، لكن إرسال الرمز إلى ' + data.email + ' لم ينجح الآن.', 'alert-error');
        }
        return;
      }
      saveSession(data);
      if (data.phone_unverified) {
        setAlert('تم إنشاء حسابك. رقم الهاتف غير مُتحقَّق منه — لا نرسل رسائل SMS، ويمكنك إضافة بريد لاحقاً.', 'alert-ok');
        var sb = document.getElementById('btnSignup');
        if (sb) { sb.textContent = 'الدخول إلى الموقع'; sb.setAttribute('data-gate-ready', '1'); }
        return;
      }
      setAlert('تم إنشاء حسابك بنجاح، جاري تحويلك...', 'alert-ok');
      setTimeout(function () {
        if (typeof window.EK_OPEN_GATE === 'function') window.EK_OPEN_GATE();
        location.hash = '#/catalog';
        location.reload();
      }, 900);
    } catch (err) {
      setAlert(err.message, 'alert-error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  var pendingEmail = '';
  function showVerify(email, note) {
    pendingEmail = email || '';
    var el = document.getElementById('verifyEmail');
    if (el) el.textContent = pendingEmail;
    var n = document.getElementById('verifyNote');
    if (n && note) n.textContent = note;
    show('verify');
    var c = document.getElementById('vf_code');
    if (c) { c.value = ''; setTimeout(function () { c.focus(); }, 90); }
  }
  window.ekShowVerify = showVerify;

  var fVerify = document.getElementById('formVerify');
  if (fVerify) fVerify.addEventListener('submit', async function (e) {
    e.preventDefault();
    clearAlert();
    var code = (((document.getElementById('vf_code') || {}).value) || '').replace(/\D/g, '');
    fieldErr('vf_code_err', code.length !== 6);
    if (code.length !== 6) return;
    var btn = document.getElementById('btnVerify');
    if (btn) btn.disabled = true;
    try {
      var data = await post('/verify/email', { email: pendingEmail, code: code });
      saveSession(data);
      setAlert('تم تفعيل حسابك، جاري تحويلك...', 'alert-ok');
      setTimeout(function () {
        if (typeof window.EK_OPEN_GATE === 'function') window.EK_OPEN_GATE();
        location.hash = '#/catalog';
        location.reload();
      }, 900);
    } catch (err) {
      setAlert(err.message, 'alert-error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  var btnResend = document.getElementById('btnResend');
  if (btnResend) btnResend.addEventListener('click', async function () {
    if (!pendingEmail) return;
    btnResend.disabled = true;
    clearAlert();
    try {
      await post('/verify/resend', { email: pendingEmail });
      setAlert('أرسلنا رمزاً جديداً إلى ' + pendingEmail, 'alert-ok');
    } catch (err) {
      setAlert(err.message, 'alert-error');
    } finally {
      setTimeout(function () { btnResend.disabled = false; }, 4000);
    }
  });

  var fForgot = document.getElementById('formForgot');
  if (fForgot) fForgot.addEventListener('submit', function (e) {
    e.preventDefault();
    var email = ((document.getElementById('fg_email') || {}).value || '').trim();
    fieldErr('fg_email_err', !emailOk(email));
    if (!emailOk(email)) return;
    setAlert('استعادة كلمة المرور غير مفعّلة على الموقع بعد. للتواصل مع الإدارة: 01202022003 (اتصال أو واتساب).', 'alert-info');
  });

  // مفوّض على مستوى الصفحة: يشتغل مهما اتعاد رسم الأزرار أو اتأخر تحميلها
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('#btnLogout, #btnLogoutAll') : null;
    if (!t) return;
    e.preventDefault();
    ekLogout(t.id === 'btnLogoutAll');
  });

  var fReset = document.getElementById('formReset');
  if (fReset) fReset.addEventListener('submit', function (e) {
    e.preventDefault();
    setAlert('تعيين كلمة مرور جديدة يحتاج رابط استعادة من الإدارة، وهو غير مفعّل بعد. للتواصل: 01202022003.', 'alert-info');
  });
})();
