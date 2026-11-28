/* المفضلة: قائمة معرّفات محفوظة على جهاز الزبون (بدون حساب). */
(function (DK) {
  'use strict';

  const KEY = 'dk.favs.v1';
  let ids = new Set((DK.utils.local.get(KEY, []) || []).filter((x) => typeof x === 'string'));

  const persist = () => DK.utils.local.set(KEY, [...ids]);

  DK.favs = {
    has: (id) => ids.has(id),
    /* يعيد true إن أصبح المنتج في المفضلة */
    toggle(id) {
      if (ids.has(id)) ids.delete(id); else ids.add(id);
      persist();
      return ids.has(id);
    },
    /* العدد الفعلي: لا نحسب منتجات حُذفت من المتجر */
    count: (products) => products.filter((p) => ids.has(p.id)).length,
    list: (products) => products.filter((p) => ids.has(p.id)),
    reload() {
      ids = new Set((DK.utils.local.get(KEY, []) || []).filter((x) => typeof x === 'string'));
    },
  };
})(window.DK);
