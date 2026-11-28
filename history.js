/* سجل طلبات الزبون على جهازه: لعرض «طلباتي» وتتبع الحالة وإعادة الطلب. */
(function (DK) {
  'use strict';

  const KEY = 'dk.orders.v1';
  const MAX = 20;
  const FINAL = ['done', 'cancelled'];

  let list = DK.utils.local.get(KEY, []);
  if (!Array.isArray(list)) list = [];

  const persist = () => DK.utils.local.set(KEY, list);

  DK.history = {
    FINAL,
    all: () => list.map((o) => ({ ...o })),
    get: (id) => list.find((o) => o.id === id) || null,
    add(order) {
      const entry = {
        id: order.id, number: order.number, createdAt: order.createdAt, status: order.status || 'new',
        paid: !!order.paid, fulfillment: order.fulfillment, payment: order.payment, total: order.total,
        items: order.items.map((i) => ({ id: i.id, name: i.name, unit: i.unit || '', price: i.price, qty: i.qty, ...(i.options ? { options: i.options } : {}) })),
      };
      list = [entry, ...list.filter((o) => o.id !== entry.id)].slice(0, MAX);
      persist();
    },
    /* يعيد true إن تغيّر شيء فعلاً */
    update(id, patch) {
      const o = list.find((x) => x.id === id);
      if (!o) return false;
      const next = {
        status: patch.status || o.status,
        paid: !!patch.paid,
        receipt: 'receipt' in patch ? !!patch.receipt : !!o.receipt,
      };
      if (o.status === next.status && o.paid === next.paid && !!o.receipt === next.receipt) return false;
      Object.assign(o, next);
      persist();
      return true;
    },
    remove(id) { list = list.filter((o) => o.id !== id); persist(); },
    clear() { list = []; persist(); },
    reload() {
      list = DK.utils.local.get(KEY, list);
      if (!Array.isArray(list)) list = [];
    },
    /* إعادة طلب قديم: يضيف أصنافه المتوفرة حالياً إلى السلة، ويعيد عدد ما أُضيف */
    reorder(id, products) {
      const o = list.find((x) => x.id === id);
      if (!o) return { added: 0, skipped: 0 };
      const byId = new Map(products.map((p) => [p.id, p]));
      let added = 0;
      let skipped = 0;
      o.items.forEach((i) => {
        const p = byId.get(i.id);
        if (!p || !p.available) { skipped += 1; return; }
        if (i.options && i.options.length) DK.cart.addOptions(i.id, i.options);
        else DK.cart.set(i.id, DK.cart.qty(i.id) + i.qty);
        added += 1;
      });
      return { added, skipped };
    },
  };
})(window.DK);
