/* موجّه بسيط يعتمد على الرابط: #/ و #/categories و #/category/<id> و #/search و #/cart ... */
(function (DK) {
  'use strict';

  function parse(hash) {
    if (!hash || hash === '#' || hash === '#/') return { name: 'home', param: null };
    const [name, param] = hash.slice(2).split('/');
    let decoded = null;
    try { decoded = param ? decodeURIComponent(param) : null; } catch (_) { /* رابط تالف */ }
    return { name, param: decoded };
  }

  DK.router = {
    parse,
    start(onRoute) {
      window.addEventListener('hashchange', () => {
        // الروابط التي لا تبدأ بـ #/ (مثل رابط تخطي المحتوى) ليست صفحات
        if (location.hash && !location.hash.startsWith('#/')) return;
        onRoute(parse(location.hash), true);
      });
      onRoute(parse(location.hash.startsWith('#/') ? location.hash : ''), false);
    },
  };
})(window.DK);
