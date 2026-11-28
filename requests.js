/* طلبات «ضيفها»: نتذكر على جهاز الزبون ما طلبه حتى لا يكرره (يُسمح بإعادته بعد 3 أيام). */
(function (DK) {
  'use strict';

  const KEY = 'dk.reqs.v1';
  const TTL = 3 * 86400000;

  let map = DK.utils.local.get(KEY, {});
  if (!map || typeof map !== 'object' || Array.isArray(map)) map = {};

  DK.requests = {
    has: (id) => Date.now() - (Number(map[id]) || 0) < TTL,
    mark(id) {
      map[id] = Date.now();
      DK.utils.local.set(KEY, map);
    },
  };
})(window.DK);
