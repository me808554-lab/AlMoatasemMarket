/* صفحة إتمام الطلب وصفحة التأكيد. */
(function (DK) {
  'use strict';

  const U = DK.utils;
  const esc = U.escapeHtml;
  const PROFILE = 'dk.customer.v1';
  const LAST = 'dk.lastOrder.v1';

  let draft = null;
  let sending = false;

  /* التوصيل المجاني لأول طلب: يُسأل المخزن مرة لكل مستخدم ويُحفظ الجواب هنا */
  const free = { key: null, value: false, done: false, promise: null };
  const freeKey = () => (DK.account.user() ? DK.account.user().uid || DK.account.label() : 'guest');
  function loadFree(onDone) {
    const key = freeKey();
    if (free.key === key && free.promise) return free.promise;
    free.key = key;
    free.value = false;
    free.done = false;
    free.promise = Promise.resolve(DK.store.freeDeliveryAvailable ? DK.store.freeDeliveryAvailable() : false)
      .catch(() => false)
      .then((v) => { if (free.key === key) { free.value = !!v; free.done = true; if (onDone) onDone(); } return free.value; });
    return free.promise;
  }

  function getDraft(settings) {
    if (!draft) {
      draft = {
        name: '', phone: '', address: '', notes: '', fulfillment: 'delivery', payment: 'cash',
        timing: DK.hours.status(new Date(), settings).isOpen ? 'now' : 'later',
        day: '0', time: '', inCamp: false, location: null,
        ...U.local.get(PROFILE, {}),
      };
    }
    return draft;
  }

  const radio = (name, value, current, title, hint = '') => `
    <label class="choice">
      <input type="radio" name="${name}" value="${value}"${current === value ? ' checked' : ''}>
      <span><strong>${title}</strong>${hint ? `<small>${hint}</small>` : ''}</span>
    </label>`;

  const field = (name, label, input) => `
    <div class="field">
      <label for="f-${name}">${label}</label>
      ${input}
      <p class="error" data-error="${name}"></p>
    </div>`;

  function locationText(d, settings) {
    if (!d.location) return '';
    const zone = DK.order.insideZone(d.location, settings.deliveryZone);
    const state = zone === false
      ? `<span class="bad">موقعك خارج ${esc(settings.area)}.</span>`
      : `<span class="good">تم تحديد موقعك (دقة ${d.location.accuracy} متر تقريباً).</span>`;
    return `${state} <a href="${DK.order.mapUrl(d.location)}" target="_blank" rel="noopener">اعرضه على الخريطة</a>
      <button type="button" class="linkbtn" data-action="unlocate">إزالة</button>`;
  }

  function summaryHtml(state) {
    const d = getDraft(state.settings);
    const items = DK.order.lines(DK.cart.all(), state.products);
    const useFree = free.value && state.settings.deliveryFeeFils > 0;
    const t = DK.order.totals(items, d.fulfillment, state.settings, useFree);
    const freeShown = useFree && d.fulfillment === 'delivery';
    return `
      <h2>ملخص الطلب</h2>
      <ul class="receipt">${items.map((i) => `<li><span>${esc(i.name)} × ${i.qty}</span><span>${U.formatMoney(i.price * i.qty)}</span></li>`).join('')}
        <li><span>التوصيل</span><span>${t.deliveryFee ? U.formatMoney(t.deliveryFee) : (freeShown ? 'مجاني (أول طلب)' : 'بدون')}</span></li>
      </ul>
      <p class="summary__total"><span>المجموع</span><strong>${U.formatMoney(t.total)}</strong></p>`;
  }

  /* إظهار الحقول حسب الاختيارات دون إعادة رسم النموذج */
  function sync(form, state) {
    const d = getDraft(state.settings);
    const show = (sel, on) => form.querySelectorAll(sel).forEach((el) => { el.hidden = !on; });
    show('[data-if="delivery"]', d.fulfillment === 'delivery');
    show('[data-if="later"]', d.timing === 'later');
    show('[data-if="cliq"]', d.payment === 'cliq');
    form.querySelector('[data-summary]').innerHTML = summaryHtml(state);
    if (d.payment === 'cliq') {
      const t = DK.order.totals(DK.order.lines(DK.cart.all(), state.products), d.fulfillment, state.settings, free.value);
      form.querySelector('[data-cliq]').innerHTML = cliqBox({ payment: 'cliq', total: t.total }, state.settings);
    }
    form.querySelector('[data-location]').innerHTML = locationText(d, state.settings);
    const promo = form.querySelector('[data-free]');
    if (promo) promo.hidden = !(free.value && state.settings.deliveryFeeFils > 0);
  }

  function showErrors(form, errors) {
    form.querySelectorAll('[data-error]').forEach((el) => {
      const msg = errors[el.dataset.error] || '';
      el.textContent = msg;
      const input = form.querySelector(`#f-${el.dataset.error}`);
      if (input) input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    });
    const first = [...form.querySelectorAll('[data-error]')].find((el) => el.textContent);
    if (first) first.closest('.field, fieldset, .submit').scrollIntoView({ block: 'center' });
  }

  /* بيانات تحويل CliQ: كل شيء قابل للنسخ بضغطة، مع خطوات قصيرة */
  function cliqBox(order, s) {
    if (order.payment !== 'cliq') return '';
    if (!s.cliq.alias) return '<p class="notice">سيرسل لك الدكان بيانات تحويل CliQ على هاتفك.</p>';
    const amount = (order.total / 1000).toFixed(order.total % 10 ? 3 : 2);
    const copy = (text, label) => `<button type="button" class="btn btn--ghost btn--sm" data-action="copy-text" data-text="${esc(text)}">${label}</button>`;
    return `
      <div class="notice cliqbox">
        <p><b>حوّل عبر CliQ بثلاث خطوات:</b></p>
        <ol class="cliqsteps">
          <li>افتح تطبيق بنكك، واختر <b>CliQ</b> ثم <b>تحويل إلى اسم مستعار</b>.</li>
          <li>اكتب الاسم المستعار <b class="cliqalias" dir="ltr">${esc(s.cliq.alias)}</b> والمبلغ <b>${esc(amount)} دينار</b>.</li>
          <li>تأكد أن الاسم الظاهر <b dir="ltr">${esc(s.cliq.holderName)}</b>${s.cliq.bank ? ` (${esc(s.cliq.bank)})` : ''} ثم أكّد.</li>
        </ol>
        <div class="actions actions--center">
          ${copy(s.cliq.alias, 'انسخ الاسم المستعار')}
          ${copy(amount, 'انسخ المبلغ')}
        </div>
        <p class="muted">بعد التحويل وإرسال الطلب، ارفع صورة التحويل من صفحة تأكيد الطلب أو من «طلباتي».</p>
      </div>`;
  }

  DK.checkout = {
    /* هل نعرض إعلان «أول طلب مجاني»؟ للزبون الجديد فقط. null = لم يُعرف بعد */
    promoVisible(settings) {
      if (!settings || !(settings.deliveryFeeFils > 0)) return false;
      if (!DK.store) return null;
      if (DK.account.enabled()) {
        if (!DK.account.ready()) return null;
        if (!DK.account.user()) return DK.history.all().length === 0; // زائر غير مسجّل: من طلب سابقاً على هذا الجهاز لا يظهر له
      }
      loadFree(() => { if (DK.checkout.onFreeChange) DK.checkout.onFreeChange(); });
      return free.done ? free.value : null;
    },

    render(state) {
      if (!state.loaded.products) return '<p class="loading wrap">جارٍ التحميل…</p>';
      const s = state.settings;
      if (!DK.order.lines(DK.cart.all(), state.products).length) return DK.views.cart(state);
      if (!s.acceptingOrders) {
        return DK.views.emptyState({ icon: 'clock', title: 'الطلبات متوقفة مؤقتاً', text: 'سلتك محفوظة. حاول لاحقاً.' });
      }
      // الدخول مطلوب هنا فقط: عند إتمام الطلب، وليس عند فتح الموقع
      if (DK.account.enabled()) {
        if (!DK.account.ready()) return '<p class="loading wrap">جارٍ التحميل…</p>';
        if (!DK.account.user()) return DK.account.view();
      }
      loadFree(() => { const f = document.getElementById('checkout'); if (f) sync(f, state); });
      const d = getDraft(s);
      if (!d.phone && DK.account.phone()) d.phone = DK.account.phone();
      const open = DK.hours.status(new Date(), s).isOpen;
      if (!open) d.timing = 'later';
      if (!s.preorderEnabled) d.timing = 'now';
      return `
        <section class="section wrap page narrow">
          <h1 tabindex="-1">إتمام الطلب</h1>
          <form id="checkout" novalidate>
            <fieldset>
              <legend>كيف تستلم طلبك؟</legend>
              <p class="notice" data-free hidden>أول طلب توصيل لحسابك <b>التوصيل فيه مجاني</b>.</p>
              <div class="choices">
                ${radio('fulfillment', 'delivery', d.fulfillment, 'توصيل', `${esc(U.formatPiasters(s.deliveryFeeFils))} داخل ${esc(s.area)}`)}
                ${radio('fulfillment', 'pickup', d.fulfillment, 'من المحل', 'بدون أجرة')}
              </div>
            </fieldset>

            <fieldset>
              <legend>بياناتك</legend>
              ${field('name', 'الاسم', `<input id="f-name" name="name" value="${esc(d.name)}" autocomplete="name" maxlength="60">`)}
              ${field('phone', 'رقم الهاتف', `<input id="f-phone" name="phone" value="${esc(d.phone)}" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" placeholder="07XXXXXXXX" maxlength="20">`)}
            </fieldset>

            <fieldset data-if="delivery">
              <legend>موقع التوصيل</legend>
              <button type="button" class="btn btn--ghost btn--block" data-action="locate">${DK.icons.pin}<span>حدّد موقعي الآن (GPS)</span></button>
              <p class="locstate" data-location role="status"></p>
              <p class="error" data-error="location"></p>
              ${field('address', 'العنوان (الشارع، قرب ماذا، لون الباب)', `<textarea id="f-address" name="address" rows="2" maxlength="300">${esc(d.address)}</textarea>`)}
              <label class="check"><input type="checkbox" name="inCamp"${d.inCamp ? ' checked' : ''}><span>أؤكد أن العنوان داخل ${esc(s.area)}</span></label>
              <p class="error" data-error="inCamp"></p>
            </fieldset>

            <fieldset>
              <legend>متى؟</legend>
              ${open ? '' : `<p class="notice">الدكان مغلق الآن، ${esc(DK.hours.status(new Date(), s).detail)}. يمكنك الطلب مسبقاً.</p>`}
              <div class="choices">
                ${open ? radio('timing', 'now', d.timing, 'بأقرب وقت') : ''}
                ${s.preorderEnabled ? radio('timing', 'later', d.timing, 'طلب مسبق', 'اليوم أو غداً') : ''}
              </div>
              <div class="row" data-if="later">
                ${field('day', 'اليوم', `<select id="f-day" name="day"><option value="0"${d.day === '0' ? ' selected' : ''}>اليوم</option><option value="1"${d.day === '1' ? ' selected' : ''}>غداً</option></select>`)}
                ${field('time', 'الساعة', `<input id="f-time" name="time" type="time" value="${esc(d.time)}">`)}
              </div>
              ${s.preorderEnabled ? '' : '<p class="error" data-error="time"></p>'}
            </fieldset>

            <fieldset>
              <legend>الدفع</legend>
              <div class="choices">
                ${radio('payment', 'cash', d.payment, 'نقداً', 'عند الاستلام')}
                ${radio('payment', 'cliq', d.payment, 'CliQ', 'تحويل فوري')}
              </div>
              <div data-if="cliq" data-cliq></div>
            </fieldset>

            ${field('notes', 'ملاحظات (اختياري)', `<textarea id="f-notes" name="notes" rows="2" maxlength="500">${esc(d.notes)}</textarea>`)}

            <div class="summary" data-summary></div>
            <div class="submit">
              <p class="error" data-error="form" role="alert"></p>
              <button type="submit" class="btn btn--accent btn--block btn--lg"${sending ? ' disabled' : ''}>أرسل الطلب</button>
            </div>
          </form>
        </section>`;
    },

    mount(state) {
      const form = document.getElementById('checkout');
      if (form) sync(form, state);
    },

    refresh: sync,

    input(event, state) {
      const el = event.target;
      const form = el.form;
      if (!el.name) return;
      const d = getDraft(state.settings);
      d[el.name] = el.type === 'checkbox' ? el.checked : el.value;
      // نخفي رسالة الخطأ بمجرد أن يصحّح الزبون الحقل
      const error = form.querySelector(`[data-error="${el.name}"]`);
      if (error) { error.textContent = ''; el.removeAttribute('aria-invalid'); }
      if (el.type === 'radio' || el.type === 'checkbox') sync(form, state);
    },

    async locate(button, state) {
      const label = button.querySelector('span');
      button.disabled = true;
      label.textContent = 'جارٍ تحديد الموقع…';
      try {
        getDraft(state.settings).location = await DK.ui.getPosition();
      } catch (err) {
        DK.ui.toast(err.message);
      }
      button.disabled = false;
      label.textContent = 'حدّد موقعي الآن (GPS)';
      const form = document.getElementById('checkout');
      if (form) sync(form, state);
    },

    unlocate(state) {
      getDraft(state.settings).location = null;
      sync(document.getElementById('checkout'), state);
    },

    async submit(form, state) {
      if (sending) return;
      if (DK.account.enabled() && !DK.account.user()) { DK.ui.toast('سجّل دخولك أولاً لإتمام الطلب.'); return; }
      // نتأكد من حالة التوصيل المجاني قبل الحساب (قد لا ينتهي الفحص إن ضغط بسرعة)
      await loadFree();
      const { errors, order } = DK.order.build(getDraft(state.settings), DK.cart.all(), state.products, state.settings, new Date(), { freeDelivery: free.value });
      // إن أغلق الدكان أثناء تعبئة النموذج يكون حقل الوقت مخفياً فنعرض الرسالة أسفل الصفحة
      if (errors.time && getDraft(state.settings).timing !== 'later') errors.form = errors.form || errors.time;
      showErrors(form, errors);
      if (!order) return;
      if (navigator.onLine === false && DK.store.mode === 'firebase') {
        showErrors(form, { form: 'لا يوجد اتصال بالإنترنت.' });
        return;
      }
      const button = form.querySelector('[type="submit"]');
      sending = true;
      button.disabled = true;
      button.textContent = 'جارٍ الإرسال…';
      const slow = setTimeout(() => showErrors(form, { form: 'الإنترنت بطيء. لا تغلق الصفحة.' }), 12000);
      try {
        // رقم قصير يسهل قوله على الهاتف
        order.number = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
        const saved = await DK.store.createOrder(order);
        const { name, phone, address } = order.customer;
        U.local.set(PROFILE, { name, phone, address });
        DK.checkout.last = saved;
        U.local.set(LAST, saved);
        DK.history.add(saved);
        if (saved.freeDelivery) { free.value = false; free.done = true; free.promise = Promise.resolve(false); }
        draft = null;
        DK.cart.clear();
        sending = false;
        location.hash = '#/done';
      } catch (err) {
        console.error(err);
        sending = false;
        button.disabled = false;
        button.textContent = 'أرسل الطلب';
        showErrors(form, { form: 'لم يُرسل الطلب. تأكد من الإنترنت وحاول مرة أخرى.' });
      } finally {
        clearTimeout(slow);
      }
    },

    done(state) {
      const base = DK.checkout.last || U.local.get(LAST, null);
      if (!base) return DK.views.notFound();
      const known = DK.history.get(base.id);
      const order = known ? { ...base, status: known.status, paid: known.paid } : base;
      const s = state.settings;
      const demo = DK.store.mode === 'demo';
      const url = DK.order.whatsappUrl(s.whatsappNumber, DK.order.message(order, s));
      return `
        <section class="section wrap page narrow done">
          <span class="empty__icon">${DK.icons.check}</span>
          <h1 tabindex="-1">${demo ? 'طلبك جاهز' : 'وصل طلبك للدكان'}</h1>
          <p>رقم الطلب <b class="price">${esc(order.number)}</b></p>
          ${demo ? '<p class="notice">وضع تجريبي: الطلب محفوظ على هذا الجهاز فقط. أرسله عبر واتساب ليصل للدكان.</p>' : '<p>سيراجع الدكان طلبك، وقد يتصل بك على هاتفك.</p>'}
          ${demo ? '' : DK.views.tracker(order)}
          ${cliqBox(order, s)}
          ${DK.receipt.box(order)}
          <a class="btn btn--accent btn--block btn--lg" href="${esc(url)}" target="_blank" rel="noopener">أرسل التفاصيل عبر واتساب</a>
          <div class="summary">
            <ul class="receipt">${order.items.map((i) => `<li><span>${esc(i.name)} × ${i.qty}${i.options && i.options.length ? `<small class="muted"> (${esc(DK.order.optionsText(i))})</small>` : ''}</span><span>${U.formatMoney(i.price * i.qty)}</span></li>`).join('')}
              ${order.deliveryFee ? `<li><span>التوصيل</span><span>${U.formatMoney(order.deliveryFee)}</span></li>` : (order.freeDelivery ? '<li><span>التوصيل</span><span>مجاني (أول طلب)</span></li>' : '')}</ul>
            <p class="summary__total"><span>المجموع</span><strong>${U.formatMoney(order.total)}</strong></p>
          </div>
          <div class="actions actions--center">
            <a class="btn btn--ghost" href="#/orders">طلباتي</a>
            <a class="btn btn--ghost" href="#/">ارجع للرئيسية</a>
          </div>
        </section>`;
    },
  };
})(window.DK);
