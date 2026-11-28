/* نافذة «ثبّت التطبيق» لصفحتي التوصيل والإدارة (تظهر قبل تسجيل الدخول وبعده). */
(function (DK) {
  'use strict';
  DK.install.listen(() => {});
  DK.install.offer();
  DK.registerWorker();
})(window.DK);
