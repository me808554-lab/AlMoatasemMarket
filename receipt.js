/*
 * إرسال صورة تحويل CliQ من الموقع: يضغط الزبون على المربع فيفتح معرض الصور (أو يسحب الصورة)،
 * تُصغَّر الصورة في المتصفح ثم تُرسل وتظهر عند الدكان وموقع التوصيل مع بيانات الطلب.
 */
(function (DK) {
  'use strict';

  const U = DK.utils;
  const esc = U.escapeHtml;
  const MAX_SIDE = 1100;
  const MAX_CHARS = 300000; // أقل من حد القواعد (400 ألف)
  const pend = new Map(); // معرّف الطلب -> { data, busy, error }
  let redraw = () => {};

  const eligible = (o) => o.payment === 'cliq' && !DK.history.FINAL.includes(o.status)
    && !!(DK.store && DK.store.saveReceipt);
  const sent = (o) => !!(DK.history.get(o.id) || {}).receipt;

  DK.receipt = {
    start(fn) { redraw = fn; },

    box(o) {
      if (!eligible(o)) return '';
      if (sent(o)) return '<p class="good">وصلت صورة التحويل للدكان وستظهر عند المندوب مع طلبك.</p>';
      const p = pend.get(o.id) || {};
      const preview = p.data ? U.safeImage(p.data) : '';
      return `
        <div class="receiptbox">
          <h3>أرسل صورة التحويل</h3>
          <p class="muted">بعد ما تحوّل، اضغط على المربع واختر صورة التحويل من المعرض (أو اسحبها إليه)، وتوصل للدكان مع طلبك.</p>
          <label class="dropzone${p.busy ? ' is-busy' : ''}" data-drop="${esc(o.id)}">
            <input type="file" accept="image/*" data-receipt-file="${esc(o.id)}"${p.busy ? ' disabled' : ''}>
            ${preview ? `<img src="${preview}" alt="معاينة صورة التحويل">` : `<span>${p.busy ? 'جارٍ تجهيز الصورة…' : 'اضغط لاختيار صورة التحويل من المعرض'}</span>`}
          </label>
          ${p.error ? `<p class="error" role="alert">${esc(p.error)}</p>` : ''}
          ${preview ? `<button type="button" class="btn btn--accent btn--block" data-action="send-receipt" data-id="${esc(o.id)}"${p.busy ? ' disabled' : ''}>${p.busy ? 'جارٍ الإرسال…' : 'إرسال الصورة للدكان'}</button>
          <p class="muted">لتغيير الصورة اضغط عليها واختر غيرها.</p>` : ''}
        </div>`;
    },

    async pick(id, file) {
      if (!file) return;
      pend.set(id, { busy: true });
      redraw();
      try {
        const data = await DK.ui.compressImage(file, MAX_SIDE, MAX_CHARS);
        pend.set(id, { data });
      } catch (err) {
        pend.set(id, { error: /[؀-ۿ]/.test(err.message) ? err.message : 'تعذّر قراءة الصورة. جرّب صورة أخرى.' });
      }
      redraw();
    },

    async send(id) {
      const p = pend.get(id);
      if (!p || !p.data || p.busy) return;
      if (DK.account.enabled() && !DK.account.user()) { DK.ui.toast('سجّل دخولك من إتمام الطلب ثم أرسل الصورة.'); return; }
      if (navigator.onLine === false) { DK.ui.toast('لا يوجد اتصال بالإنترنت.'); return; }
      pend.set(id, { ...p, busy: true, error: '' });
      redraw();
      try {
        await DK.store.saveReceipt(id, p.data);
        DK.history.update(id, { ...(DK.history.get(id) || {}), receipt: true });
        pend.delete(id);
        DK.ui.toast('وصلت صورة التحويل للدكان');
      } catch (err) {
        console.error(err);
        pend.set(id, { data: p.data, error: 'لم تُرسل الصورة. تأكد من الإنترنت وحاول مرة أخرى.' });
      }
      redraw();
    },
  };
})(window.DK);
