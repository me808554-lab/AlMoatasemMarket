/* السلة: { productId: qty } محفوظة على جهاز الزبون. وللبهارات: خيارات { productId: { نوع: عدد } } والكمية = مجموعها. */
(function (DK) {
  'use strict';

  const KEY = 'dk.cart.v1';
  const OPTS = 'dk.cartopts.v1';
  const MAX_OPTION_TYPES = 30;
  let items = {};
  let opts = {};
  const saved = DK.utils.local.get(KEY, {});
  Object.entries(saved || {}).forEach(([id, q]) => { if (Number.isInteger(q) && q > 0) items[id] = q; });
  const loadOpts = () => {
    const raw = DK.utils.local.get(OPTS, {}) || {};
    opts = {};
    Object.entries(raw).forEach(([id, map]) => {
      const clean = {};
      Object.entries(map || {}).forEach(([name, n]) => { if (Number.isInteger(n) && n > 0) clean[name] = n; });
      if (items[id] && Object.keys(clean).length) opts[id] = clean;
    });
  };
  loadOpts();

  const persist = () => { DK.utils.local.set(KEY, items); DK.utils.local.set(OPTS, opts); };
  const sum = (map) => Object.values(map).reduce((a, b) => a + b, 0);

  DK.cart = {
    all: () => ({ ...items }),
    qty: (id) => items[id] || 0,
    set(id, qty) {
      const q = Math.max(0, Math.min(DK.order.MAX_QTY, qty));
      if (q) items[id] = q; else { delete items[id]; delete opts[id]; }
      persist();
    },
    /* خيارات المنتج (أنواع البهارات المختارة): نسخة { اسم: عدد } أو null */
    options: (id) => (opts[id] ? { ...opts[id] } : null),
    /* يزيد أو ينقص نوعاً واحداً؛ كمية المنتج = مجموع الأنواع المختارة */
    option(id, name, delta) {
      const map = { ...(opts[id] || {}) };
      const next = (map[name] || 0) + delta;
      if (next > 0 && !map[name] && Object.keys(map).length >= MAX_OPTION_TYPES) return;
      if (next > 0) map[name] = Math.min(next, 20); else delete map[name];
      const total = Math.min(sum(map), DK.order.MAX_QTY);
      if (total > 0 && sum(map) === total) { opts[id] = map; items[id] = total; } else if (!total) { delete opts[id]; delete items[id]; }
      persist();
    },
    /* إعادة طلب قديم: يضيف خيارات منقولة مع الصنف */
    addOptions(id, list) {
      (list || []).forEach((o) => { for (let i = 0; i < o.n; i += 1) DK.cart.option(id, o.name, 1); });
    },
    clear() { items = {}; opts = {}; persist(); },
    reload() { items = DK.utils.local.get(KEY, items) || {}; loadOpts(); },
  };
})(window.DK);
