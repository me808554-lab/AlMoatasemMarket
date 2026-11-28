/*
 * نقطة الدخول الوحيدة للبيانات. تختار Firebase إن وُجدت إعداداته،
 * وإلا فالوضع التجريبي. الواجهات لا تتعامل مع المصدر مباشرة.
 */
(function (DK) {
  'use strict';

  DK.connectStore = async (options) => {
    DK.store = DK.firebaseConfig
      ? await DK.createFirebaseStore(DK.firebaseConfig, options)
      : DK.createLocalStore();
    return DK.store;
  };

  /* دمج الإعدادات المحفوظة من اللوحة فوق الافتراضية */
  const SHOP_KEYS = ['shopAddress', 'mapUrl', 'whatsappNumber', 'cliq', 'deliveryZone', 'storeName', 'area'];
  DK.mergeSettings = (savedRaw = {}) => {
    /* إعدادات محفوظة بنسخة بيانات أقدم (محل سابق): نتجاهل بيانات المحل منها ونستعمل ملف config.js */
    const stale = savedRaw.brandRev !== DK.config.brandRev;
    const saved = stale ? Object.fromEntries(Object.entries(savedRaw).filter(([k]) => !SHOP_KEYS.includes(k))) : savedRaw;
    return {
    ...DK.config,
    ...saved,
    hours: { ...DK.config.hours, ...saved.hours },
    cliq: { ...DK.config.cliq, ...Object.fromEntries(Object.entries(saved.cliq || {}).filter(([, v]) => v)) },
    deliveryZone: { ...DK.config.deliveryZone, ...saved.deliveryZone },
    };
  };
})(window.DK);
