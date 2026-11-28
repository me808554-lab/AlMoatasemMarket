/* موقع التوصيل: طلبات التوصيل النشطة بكل معلومات الزبون. */
(function (DK) {
  'use strict';

  const main = document.getElementById('main');

  DK.staff.start(['driver', 'admin'], (store) => {
    DK.alert.init();
    let orders = [];
    let sound = DK.alert.isReady();
    const busy = new Set();

    const button = (o, next, label, cls = 'btn--accent') =>
      `<button type="button" class="btn ${cls} btn--block btn--lg" data-id="${DK.utils.escapeHtml(o.id)}" data-next="${next}"${busy.has(o.id) ? ' disabled' : ''}>${label}</button>`;

    /* الطلب الجديد يصل مباشرة للمندوب وهو من يقبله أو يرفضه */
    function actions(o) {
      if (o.status === 'new') return button(o, 'accepted', 'قبول الطلب') + button(o, 'cancelled', 'رفض الطلب', 'btn--danger');
      if (o.status === 'accepted') return button(o, 'delivering', 'استلمت الطلب وأنا بالطريق');
      if (o.status === 'delivering') return button(o, 'done', 'تم التسليم');
      return '';
    }

    function draw() {
      const rank = { delivering: 0, accepted: 1, new: 2 };
      const list = orders
        .filter((o) => o.fulfillment === 'delivery' && o.status in rank)
        .sort((a, b) => rank[a.status] - rank[b.status]
          || (a.timing.at || a.createdAt) - (b.timing.at || b.createdAt));
      main.innerHTML = `
        <div class="toolbar">
          <h1>طلبات التوصيل <span class="count">${list.length}</span></h1>
          <button type="button" class="btn btn--ghost btn--sm" id="sound">${sound ? 'التنبيه مفعّل' : 'فعّل صوت التنبيه'}</button>
        </div>
        <p class="muted">فعّل «استقبال الطلبات» من الشريط أعلاه وأبقِ التطبيق مفتوحاً حتى يصلك الإنذار.</p>
        <div class="orders">${list.length ? list.map((o) => DK.staff.orderCard(o, actions(o))).join('') : '<div class="blank"><p>لا توجد طلبات توصيل الآن.</p></div>'}</div>`;
      document.title = `${list.length ? `(${list.length}) ` : ''}التوصيل | أسواق المعتصم`;
    }

    main.addEventListener('click', async (event) => {
      if (event.target.closest('#sound')) { sound = DK.staff.enableSound(); draw(); return; }
      const b = event.target.closest('[data-next]');
      if (!b) return;
      if (b.dataset.next === 'done' && !window.confirm('تأكيد تسليم الطلب؟')) return;
      if (b.dataset.next === 'cancelled' && !window.confirm('رفض هذا الطلب؟ سيظهر للزبون أنه ملغي.')) return;
      busy.add(b.dataset.id);
      b.disabled = true;
      try {
        await store.setOrderStatus(b.dataset.id, b.dataset.next);
      } catch (err) {
        console.error(err);
        DK.ui.toast('لم يُحفظ التغيير. تأكد من الإنترنت.');
      }
      busy.delete(b.dataset.id);
      draw();
    });

    // صور الأصناف تُعرض داخل بطاقة الطلب
    store.watchProducts((list) => { DK.staff.setProducts(list); draw(); }, () => { /* الصور اختيارية */ });

    store.watchOrders('driver', (list) => {
      orders = list;
      // إنذار قوي لكل طلب جديد، يستمر حتى يضغط «شفت الطلب»
      DK.alert.sync(list.filter((o) => o.status === 'new'));
      draw();
    }, () => { main.innerHTML = '<p class="notice">تعذّر تحميل الطلبات. تأكد من الإنترنت والصلاحيات ثم حدّث الصفحة.</p>'; });
    draw();
  });
})(window.DK);
