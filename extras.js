/* تفضيلات العرض (خط كبير، تقليل الحركة) وتثبيت التطبيق على الهاتف. */
(function (DK) {
  'use strict';

  const KEY = 'dk.prefs.v1';
  const DEFAULTS = { large: false, noMotion: false };

  const prefs = {
    get: () => ({ ...DEFAULTS, ...(DK.utils.local.get(KEY, {}) || {}) }),
    set(patch) {
      const next = { ...prefs.get(), ...patch };
      DK.utils.local.set(KEY, next);
      prefs.apply(next);
      return next;
    },
    apply(p = prefs.get()) {
      document.documentElement.classList.toggle('text-large', !!p.large);
      document.documentElement.classList.toggle('no-motion', !!p.noMotion);
    },
  };

  /* تثبيت التطبيق: أندرويد/كروم يعطي حدثاً، وآيفون يحتاج خطوات يدوية */
  let deferred = null;
  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;

  const install = {
    available: () => !isStandalone() && (!!deferred || isIos()),
    hint: () => (isIos() && !deferred ? 'في سفاري: اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».' : ''),
    async prompt() {
      if (!deferred) return false;
      deferred.prompt();
      const { outcome } = await deferred.userChoice;
      deferred = null;
      return outcome === 'accepted';
    },
    listen(onChange) {
      window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; onChange(); });
      window.addEventListener('appinstalled', () => { deferred = null; onChange(); });
      onChange();
    },
  };

  /* نافذة تثبيت تظهر للزائر بعد ثوانٍ من دخوله، وإن أغلقها لا تعود قبل 3 أيام */
  const SNOOZE_KEY = 'dk.install.snooze.v1';
  const SNOOZE_MS = 3 * 86400000;
  function offer() {
    const sheet = document.getElementById('install-sheet');
    if (!sheet) return;
    const note = sheet.querySelector('[data-install-note]');
    const yes = sheet.querySelector('[data-install-yes]');
    const key = sheet.dataset.snoozeKey || SNOOZE_KEY; // صفحات التوصيل والإدارة لها مفتاح خاص
    const snoozed = () => Number(DK.utils.local.get(key, 0)) > Date.now();
    const close = (snooze) => {
      sheet.hidden = true;
      if (snooze) DK.utils.local.set(key, Date.now() + SNOOZE_MS);
    };
    const show = () => {
      if (!sheet.hidden || snoozed() || !install.available()) return;
      note.textContent = deferred ? 'يفتح بضغطة من شاشة هاتفك مثل أي تطبيق، وأسرع بكثير.' : install.hint();
      yes.textContent = deferred ? 'ثبّت التطبيق' : 'فهمت';
      sheet.hidden = false;
    };
    yes.addEventListener('click', async () => {
      if (deferred) { const ok = await install.prompt(); close(!ok); return; }
      close(true);
    });
    sheet.querySelector('[data-install-no]').addEventListener('click', () => close(true));
    window.addEventListener('appinstalled', () => close(false));
    window.addEventListener('beforeinstallprompt', () => setTimeout(show, 1500));
    setTimeout(show, 3000);
  }
  install.offer = offer;

  /* خدمة العمل: تُسرّع الفتح وتعرض الواجهة دون إنترنت. البيانات والطلبات دائماً من الشبكة */
  function registerWorker() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch((err) => console.warn('sw', err));
    });
  }

  DK.prefs = prefs;
  DK.install = install;
  DK.registerWorker = registerWorker;
})(window.DK);
