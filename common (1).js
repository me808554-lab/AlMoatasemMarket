/* مشترك بين لوحة الإدارة وموقع التوصيل: الدخول، بطاقة الطلب، تنبيه الصوت. */
(function (DK) {
  'use strict';

  const U = DK.utils;
  const esc = U.escapeHtml;
  let audio = null;
  const productMap = new Map(); // رقم الصنف -> المنتج (لعرض صوره في بطاقات الطلبات)

  /* صورة الصنف: من المنتج الحالي، وإلا أيقونة السلة */
  function itemThumb(item) {
    const p = productMap.get(item.id);
    const src = p ? U.safeImage(p.image) : '';
    const inner = src ? `<img src="${src}" alt="${esc(item.name)}" loading="lazy" decoding="async">` : `<span class="noimg">${DK.icons.basket}</span>`;
    return `<span class="oitem__img${src ? ' is-zoomable' : ''}">${inner}</span>`;
  }

  document.addEventListener('click', (e) => {
    const box = e.target.closest('.oitem__img.is-zoomable');
    if (box) box.classList.toggle('is-zoom');
    else document.querySelectorAll('.oitem__img.is-zoom').forEach((el) => el.classList.remove('is-zoom'));
  });

  function loginView(message = '') {
    return `
      <form class="login" id="login" novalidate>
        <h1>تسجيل الدخول</h1>
        <div class="field"><label for="email">البريد الإلكتروني</label><input id="email" name="email" type="email" dir="ltr" autocomplete="username" required></div>
        <div class="field"><label for="password">كلمة المرور</label><input id="password" name="password" type="password" dir="ltr" autocomplete="current-password" required></div>
        <p class="error" role="alert">${esc(message)}</p>
        <button type="submit" class="btn btn--accent btn--block">دخول</button>
      </form>`;
  }

  DK.staff = {
    /* تُستدعى كلما وصلت قائمة المنتجات، ثم يُعاد رسم الطلبات */
    setProducts(list) { productMap.clear(); (list || []).forEach((p) => productMap.set(p.id, p)); },
    itemThumb,

    /* roles: الأدوار المسموحة. onReady تُستدعى مرة بعد دخول صحيح */
    async start(roles, onReady) {
      const main = document.getElementById('main');
      const out = document.getElementById('signout');
      let store;
      try {
        store = await DK.connectStore({ auth: true });
      } catch (err) {
        main.innerHTML = `<p class="notice">${esc(err.message)}</p>`;
        return;
      }
      document.getElementById('demo-flag').hidden = store.mode !== 'demo';
      DK.staff.watchReceipts(store, main);
      let started = false;
      out.addEventListener('click', async () => { await store.auth.signOut(); location.reload(); });
      main.addEventListener('submit', async (event) => {
        if (event.target.id !== 'login') return;
        event.preventDefault();
        const form = event.target;
        const button = form.querySelector('button');
        button.disabled = true;
        try {
          await store.auth.signIn(form.email.value.trim(), form.password.value);
        } catch (err) {
          console.error(err);
          form.querySelector('.error').textContent = 'تعذّر الدخول. تأكد من البريد وكلمة المرور والإنترنت.';
          button.disabled = false;
        }
      });
      store.auth.onChange((user) => {
        out.hidden = !user || store.mode === 'demo';
        if (!user) {
          if (started) location.reload(); else main.innerHTML = loginView();
          return;
        }
        if (!roles.includes(user.role)) {
          main.innerHTML = '<p class="notice">هذا الحساب لا يملك صلاحية لهذه الصفحة. اضغط «خروج» وادخل بحساب آخر.</p>';
          return;
        }
        if (!started) { started = true; onReady(store, user); }
      });
    },

    /* يملأ صور التحويل داخل بطاقات الطلبات متى ظهرت (تُجلب مرة واحدة وتُحفظ مؤقتاً) */
    watchReceipts(store, root) {
      const cache = new Map();
      const loading = new Set();
      const render = (el, id) => {
        const v = cache.get(id);
        if (v === undefined) { el.dataset.state = 'loading'; el.textContent = 'جارٍ تحميل صورة التحويل…'; return; }
        el.dataset.state = 'done';
        const src = v ? U.safeImage(v) : '';
        el.innerHTML = src
          ? `<img src="${src}" alt="صورة تحويل CliQ"><small>صورة التحويل — اضغط للتكبير</small>`
          : '<p class="muted">تعذّر تحميل صورة التحويل.</p>';
      };
      const fill = () => root.querySelectorAll('[data-receipt-id]').forEach((el) => {
        const id = el.dataset.receiptId;
        if (el.dataset.state === 'done') return;
        if (cache.has(id) || !el.dataset.state) render(el, id);
        if (cache.has(id) || loading.has(id)) return;
        loading.add(id);
        Promise.resolve(store.getReceipt(id))
          .then((v) => cache.set(id, v || null))
          .catch((err) => { console.error(err); cache.set(id, null); })
          .finally(() => { loading.delete(id); fill(); });
      });
      new MutationObserver(fill).observe(root, { childList: true, subtree: true });
      root.addEventListener('click', (e) => {
        const box = e.target.closest('.receiptview');
        if (box && box.querySelector('img')) box.classList.toggle('is-zoom');
      });
      fill();
    },

    orderCard(o, actions) {
      const c = o.customer || {};
      const phone = DK.order.normalizePhone(c.phone);
      const loc = c.location && Number.isFinite(c.location.lat) && Number.isFinite(c.location.lng)
        ? { lat: c.location.lat, lng: c.location.lng } : null;
      const when = o.timing && o.timing.type === 'later' ? `طلب مسبق: ${esc(U.formatDateTime(o.timing.at))}` : 'بأقرب وقت';
      const items = Array.isArray(o.items) ? o.items : [];
      return `
        <article class="order order--${esc(o.status)}">
          <header>
            <strong>طلب ${esc(o.number)}</strong>
            <span class="badge badge--${esc(o.status)}">${DK.order.STATUS[o.status] || ''}</span>
          </header>
          <p class="muted">${esc(U.formatDateTime(o.createdAt))}</p>
          <p class="order__when">${o.fulfillment === 'delivery' ? 'توصيل' : 'استلام من المحل'} · ${when}</p>
          <dl>
            <dt>الزبون</dt><dd>${esc(c.name)}</dd>
            <dt>الهاتف</dt><dd dir="ltr">${esc(c.phone)}</dd>
            ${c.address ? `<dt>العنوان</dt><dd>${esc(c.address)}</dd>` : ''}
            ${c.notes ? `<dt>ملاحظات</dt><dd>${esc(c.notes)}</dd>` : ''}
          </dl>
          <div class="order__contact">
            ${phone ? `<a class="btn btn--ghost" href="tel:${phone}">اتصال</a>
            <a class="btn btn--ghost" href="https://wa.me/${DK.order.intlPhone(phone)}" target="_blank" rel="noopener">واتساب</a>` : ''}
            ${loc ? `<a class="btn btn--accent" href="${DK.order.mapUrl(loc)}" target="_blank" rel="noopener">${DK.icons.pin}<span>موقع الزبون</span></a>` : ''}
          </div>
          ${o.payment === 'cliq' ? (o.hasReceipt ? `<div class="receiptview" data-receipt-id="${esc(o.id)}"></div>` : '<p class="muted">لم تصل صورة التحويل بعد.</p>') : ''}
          <ul class="receipt receipt--items">${items.map((i) => `<li class="oitem">${itemThumb(i)}<span class="oitem__name">${esc(i.name)}${i.unit ? ` <small>(${esc(i.unit)})</small>` : ''} <b>× ${Number(i.qty)}</b>${Array.isArray(i.options) && i.options.length ? `<small class="oitem__opts">الأنواع: ${esc(DK.order.optionsText(i))}</small>` : ''}</span><span>${U.formatMoney(i.price * i.qty)}</span></li>`).join('')}
            ${o.deliveryFee ? `<li><span>التوصيل</span><span>${U.formatMoney(o.deliveryFee)}</span></li>` : (o.freeDelivery ? '<li><span>التوصيل</span><span>مجاني (أول طلب)</span></li>' : '')}</ul>
          <p class="summary__total"><span>${o.payment === 'cliq' ? `الدفع CliQ · ${o.paid ? 'تم تأكيد التحويل' : 'التحويل غير مؤكد'}` : 'الدفع نقداً'}</span><strong>${U.formatMoney(o.total)}</strong></p>
          ${actions ? `<div class="order__actions">${actions}</div>` : ''}
        </article>`;
    },

    /* المتصفح يمنع الصوت قبل أن يضغط المستخدم زراً */
    enableSound() {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      audio = audio || new Ctx();
      audio.resume();
      DK.staff.beep();
      return true;
    },

    beep() {
      if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) { try { navigator.vibrate([200, 100, 200]); } catch (_) { /* غير مسموح */ } }
      if (!audio) return;
      [0, 0.22, 0.44].forEach((t) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.25, audio.currentTime + t);
        gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + t + 0.18);
        osc.connect(gain).connect(audio.destination);
        osc.start(audio.currentTime + t);
        osc.stop(audio.currentTime + t + 0.2);
      });
    },

    /* يعيد دالة تكشف الطلبات الجديدة التي لم تظهر سابقاً */
    newOrderDetector() {
      let seen = null;
      return (orders, match) => {
        const ids = orders.filter(match).map((o) => o.id);
        const fresh = seen ? ids.filter((id) => !seen.has(id)) : [];
        seen = new Set([...(seen || []), ...ids]);
        return fresh.length;
      };
    },
  };
})(window.DK);
