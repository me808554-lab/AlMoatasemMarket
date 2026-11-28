/*
 * حساب الزبون: دخول بسيط برقم هاتف أو بريد + كلمة سر، يظهر فقط عند «أكمل الطلب».
 * لا يوجد رمز تحقق. الحساب يُحفظ في Firebase Authentication ويبقى مفتوحاً على الجهاز
 * حتى يضغط الزبون «تسجيل الخروج».
 * الرقم يُحوَّل داخلياً إلى بريد وهمي (07XXXXXXXX@phone.dukkan-alkhal.com) لأن Firebase
 * يدعم الدخول بالبريد وكلمة السر فقط دون رسائل SMS. لا تُرسل أي رسالة لهذا البريد.
 */
(function (DK) {
  'use strict';

  const U = DK.utils;
  const esc = U.escapeHtml;
  const PHONE_DOMAIN = 'phone.dukkan-alkhal.com';
  const MIN_PASSWORD = 6; // حد Firebase الأدنى

  const acc = { store: null, ready: false, user: null, redraw: () => {} };
  const ui = { mode: 'signup', busy: false, error: '', identifier: '' };
  const LABELS = {
    title: 'إتمام الطلب',
    note: (signup) => `سلتك محفوظة. ${signup ? 'أنشئ حساباً مرة واحدة' : 'ادخل إلى حسابك'} لتكمل الطلب، وبعدها يبقى حسابك مفتوحاً على هذا الجهاز.`,
    up: 'أنشئ الحساب وأكمل الطلب',
    in: 'ادخل وأكمل الطلب',
    back: ['#/cart', 'رجوع للسلة'],
  };
  ui.labels = LABELS;

  /* رقم أو بريد -> بريد يقبله Firebase */
  function parseIdentifier(text) {
    const t = String(text || '').trim();
    if (!t) return { error: 'اكتب رقم هاتفك أو بريدك الإلكتروني.' };
    if (t.includes('@')) {
      const email = t.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'البريد الإلكتروني غير صحيح.' };
      return { email, kind: 'email', id: email };
    }
    const phone = DK.order.normalizePhone(t);
    if (!phone) return { error: 'رقم الهاتف غير صحيح. مثال: 0791234567' };
    return { email: `${phone}@${PHONE_DOMAIN}`, kind: 'phone', id: phone };
  }

  function message(err) {
    switch (err && err.code) {
      case 'auth/email-already-in-use': return 'هذا الرقم أو البريد مسجّل من قبل. اختر «لدي حساب» وادخل.';
      case 'auth/weak-password': return `كلمة المرور قصيرة، اكتب ${MIN_PASSWORD} أحرف أو أرقام على الأقل.`;
      case 'auth/invalid-email': return 'البريد الإلكتروني غير صحيح.';
      case 'auth/invalid-credential':
      case 'auth/user-not-found':
      case 'auth/wrong-password': return 'الرقم أو البريد أو كلمة المرور غير صحيحة.';
      case 'auth/too-many-requests': return 'محاولات كثيرة. انتظر دقائق ثم حاول مرة أخرى.';
      case 'auth/network-request-failed': return 'لا يوجد اتصال بالإنترنت.';
      case 'auth/operation-not-allowed': return 'تسجيل الدخول بالبريد وكلمة المرور غير مفعّل في Firebase.';
      default: return 'تعذّر إكمال العملية. حاول مرة أخرى.';
    }
  }

  const setError = (form, text) => {
    ui.error = text;
    const el = form && form.querySelector('[data-error="form"]');
    if (el) el.textContent = text;
  };

  DK.account = {
    parse: parseIdentifier,
    enabled: () => !!(DK.store && DK.store.customer),
    ready: () => acc.ready,
    user: () => acc.user,

    /* رقم الهاتف إن سجّل بالرقم، وإلا فارغ */
    phone() {
      const e = acc.user && acc.user.email;
      return e && e.endsWith(`@${PHONE_DOMAIN}`) ? e.split('@')[0] : '';
    },

    label() {
      if (!acc.user) return '';
      return DK.account.phone() || acc.user.email || '';
    },

    start(store, redraw) {
      acc.store = store;
      acc.redraw = redraw;
      store.customer.onChange((user) => {
        acc.user = user;
        acc.ready = true;
        ui.busy = false;
        ui.error = '';
        acc.redraw();
      });
    },

    setMode(mode) {
      ui.mode = mode === 'signin' ? 'signin' : 'signup';
      ui.error = '';
    },

    input(event) {
      if (event.target.name === 'identifier') ui.identifier = event.target.value;
      const el = event.target.form && event.target.form.querySelector('[data-error="form"]');
      if (el) el.textContent = '';
      ui.error = '';
    },

    async submit(form) {
      if (ui.busy) return;
      const parsed = parseIdentifier(form.identifier.value);
      const password = form.password.value;
      ui.identifier = form.identifier.value.trim();
      if (parsed.error) { setError(form, parsed.error); return; }
      if (password.length < MIN_PASSWORD) { setError(form, `كلمة المرور ${MIN_PASSWORD} أحرف أو أرقام على الأقل.`); return; }
      if (navigator.onLine === false) { setError(form, 'لا يوجد اتصال بالإنترنت.'); return; }

      const signup = ui.mode === 'signup';
      const button = form.querySelector('[type="submit"]');
      ui.busy = true;
      setError(form, '');
      button.disabled = true;
      button.textContent = 'جارٍ الدخول…';
      try {
        const store = acc.store.customer;
        if (signup) {
          const cred = await store.signUp(parsed.email, password);
          // سجل الزبون في Firestore للمتابعة؛ فشله لا يمنع الطلب
          try { await store.saveProfile(cred.user.uid, { identifier: parsed.id, kind: parsed.kind }); } catch (e) { console.warn(e); }
        } else {
          await store.signIn(parsed.email, password);
        }
        // بعدها يستدعي onChange إعادة رسم الصفحة
      } catch (err) {
        console.error(err);
        ui.busy = false;
        if (err && err.code === 'auth/email-already-in-use') { ui.mode = 'signin'; ui.error = message(err); acc.redraw(); return; }
        button.disabled = false;
        button.textContent = signup ? ui.labels.up : ui.labels.in;
        setError(form, message(err));
      }
    },

    async signOut() {
      if (acc.store && acc.store.customer) await acc.store.customer.signOut();
    },

    /* صفحة إتمام الطلب قبل الدخول */
    view(opts) {
      ui.labels = { ...LABELS, ...(opts || {}) };
      const L = ui.labels;
      const signup = ui.mode === 'signup';
      const tab = (mode, title) => `<button type="button" role="tab" data-action="auth-mode" data-mode="${mode}" aria-selected="${ui.mode === mode}">${title}</button>`;
      return `
        <section class="section wrap page narrow">
          <h1 tabindex="-1">${esc(L.title)}</h1>
          <p class="notice">${esc(L.note(signup))}</p>
          <div class="authtabs" role="tablist" aria-label="نوع الدخول">
            ${tab('signup', 'حساب جديد')}${tab('signin', 'لدي حساب')}
          </div>
          <form id="account-form" class="authform" novalidate>
            <div class="field">
              <label for="a-identifier">رقم الهاتف أو البريد الإلكتروني</label>
              <input id="a-identifier" name="identifier" value="${esc(ui.identifier)}" dir="ltr" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="07XXXXXXXX" maxlength="80">
            </div>
            <div class="field">
              <label for="a-password">كلمة المرور</label>
              <input id="a-password" name="password" type="password" dir="ltr" autocomplete="${signup ? 'new-password' : 'current-password'}" maxlength="64">
              <label class="check"><input type="checkbox" data-action="toggle-pass"><span>إظهار كلمة المرور</span></label>
              ${signup ? `<p class="muted">${MIN_PASSWORD} أحرف أو أرقام على الأقل. تذكّرها لأنها لا تُسترجع تلقائياً.</p>` : ''}
            </div>
            <p class="error" data-error="form" role="alert">${esc(ui.error)}</p>
            <button type="submit" class="btn btn--accent btn--block btn--lg">${esc(signup ? L.up : L.in)}</button>
          </form>
          <p class="actions actions--center"><a class="btn btn--ghost" href="${esc(L.back[0])}">${esc(L.back[1])}</a></p>
        </section>`;
    },
  };
})(window.DK);
