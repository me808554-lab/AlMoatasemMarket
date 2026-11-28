/*
 * تنبيه الطلبات الجديدة (للتوصيل والإدارة): صفارة عالية متكررة، اهتزاز، شاشة حمراء كاملة،
 * إشعار نظام، إبقاء الشاشة مضيئة. يستمر حتى يضغط المستخدم «شفت الطلب»، ويُذكّر كل دقيقة
 * ما دام هناك طلب جديد لم يُعالَج.
 * حد معروف: المتصفح لا يسمح بالصوت والاهتزاز المستمر والتطبيق مغلق تماماً دون خادم (FCM)،
 * لذلك يجب أن يبقى التطبيق مفتوحاً (يكفي في الخلفية على أندرويد مع «تفعيل الاستقبال»).
 */
(function (DK) {
  'use strict';

  const U = DK.utils;
  const esc = U.escapeHtml;
  const REMIND_MS = 60000;

  let ctx = null;
  let silent = null;
  let wakeLock = null;
  let ready = false; // المستخدم فعّل الاستقبال (محفوظ على الجهاز)
  let live = false; // الصوت يعمل فعلاً الآن (يحتاج لمسة بعد إعادة تحميل الصفحة)
  let ringing = false;
  let sirenTimer = null;
  let titleTimer = null;
  let baseTitle = '';
  let lastRing = 0;
  let overlay = null;
  let bar = null;
  const announced = new Set();
  let pending = [];

  /* ملف صوتي صامت يُعاد تشغيله ليبقي التبويب نشطاً في الخلفية */
  function silentAudio() {
    if (silent) return silent;
    const rate = 8000;
    const n = rate;
    const buf = new ArrayBuffer(44 + n);
    const v = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i += 1) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
    w(36, 'data'); v.setUint32(40, n, true);
    new Uint8Array(buf, 44).fill(128);
    let bin = '';
    new Uint8Array(buf).forEach((b) => { bin += String.fromCharCode(b); });
    silent = new Audio(`data:audio/wav;base64,${btoa(bin)}`);
    silent.loop = true;
    silent.volume = 0.01;
    return silent;
  }

  /* حالة التفعيل تُحفظ على الجهاز، فلا تضيع حين يوقف أندرويد الصفحة أو يعيد تحميلها */
  const FLAG = `dk-alert-on:${location.pathname.split('/').pop() || 'page'}`;
  function loadFlag() {
    try { return window.localStorage.getItem(FLAG) === '1'; } catch (_) { return false; }
  }
  function saveFlag(on) {
    try { if (on) window.localStorage.setItem(FLAG, '1'); else window.localStorage.removeItem(FLAG); } catch (_) { /* تخزين ممنوع */ }
  }

  ready = loadFlag(); // يُقرأ فوراً حتى قبل تسجيل الدخول

  function unlockAudio() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    if (!ctx) {
      ctx = new Ctx();
      // أندرويد قد يوقف الصوت عند الخروج من التطبيق، فنعيده حين يمكن
      ctx.addEventListener('statechange', () => { if (ctx.state !== 'running' && ready) live = false; });
    }
    if (ctx.state !== 'running') { try { ctx.resume(); } catch (_) { /* يحتاج لمسة */ } }
    return true;
  }

  async function holdScreen() {
    try {
      if (!('wakeLock' in navigator) || document.hidden) return;
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch (_) { /* غير مدعوم أو مرفوض */ }
  }

  /* يعيد تشغيل الصوت الصامت وقفل الشاشة. ينجح فوراً أو بأول لمسة إن منعه المتصفح */
  async function restore() {
    if (!ready) return;
    unlockAudio();
    let ok = false;
    try {
      const a = silentAudio();
      if (a.paused) await a.play();
      ok = true;
    } catch (_) { ok = false; }
    if (ok && ctx && ctx.state !== 'running') {
      try { await ctx.resume(); } catch (_) { /* لا شيء */ }
    }
    live = ok && !!ctx && ctx.state === 'running';
    holdScreen();
    drawBar();
    document.dispatchEvent(new Event('dk-alert-ready'));
  }

  /* صفارة إنذار: نغمتان متناوبتان بصوت أعلى ما يمكن */
  function sirenBurst() {
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.value = 1;
    out.connect(ctx.destination);
    for (let i = 0; i < 6; i += 1) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = i % 2 ? 740 : 1180;
      const t = t0 + i * 0.2;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.9, t + 0.02);
      gain.gain.setValueAtTime(0.9, t + 0.17);
      gain.gain.linearRampToValueAtTime(0.0001, t + 0.2);
      osc.connect(gain).connect(out);
      osc.start(t);
      osc.stop(t + 0.21);
    }
    if (navigator.vibrate) { try { navigator.vibrate([400, 100, 400, 100, 400]); } catch (_) { /* يحتاج لمسة سابقة */ } }
  }

  function startSiren() {
    unlockAudio();
    sirenBurst();
    clearInterval(sirenTimer);
    sirenTimer = setInterval(sirenBurst, 1300);
  }

  function stopSiren() {
    clearInterval(sirenTimer);
    sirenTimer = null;
    if (navigator.vibrate) { try { navigator.vibrate(0); } catch (_) { /* لا شيء */ } }
  }

  function flashTitle(on, text) {
    clearInterval(titleTimer);
    titleTimer = null;
    if (!on) { if (baseTitle) document.title = baseTitle; return; }
    baseTitle = baseTitle || document.title;
    let flip = false;
    titleTimer = setInterval(() => { flip = !flip; document.title = flip ? `🔔 ${text}` : baseTitle; }, 700);
  }

  async function systemNotice(title, body) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const options = {
      body,
      icon: 'assets/icons/icon-192.png',
      badge: 'assets/icons/icon-192.png',
      tag: 'dk-new-order',
      renotify: true,
      requireInteraction: true,
      vibrate: [600, 200, 600, 200, 900],
      data: { url: `./${location.pathname.split('/').pop() || 'driver.html'}` },
    };
    try {
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
      if (reg && reg.showNotification) await reg.showNotification(title, options);
      else new Notification(title, options);
    } catch (err) { console.warn('notice', err); }
  }

  function describe(list) {
    const o = list[0];
    const c = (o && o.customer) || {};
    const more = list.length > 1 ? ` (و${list.length - 1} طلبات أخرى)` : '';
    return `طلب ${o.number} · ${c.name || ''} · ${U.formatMoney(o.total)}${more}`;
  }

  function drawOverlay(list) {
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'alarm';
      overlay.setAttribute('role', 'alertdialog');
      overlay.setAttribute('aria-live', 'assertive');
      overlay.addEventListener('click', (e) => { if (e.target.closest('[data-alarm-stop]')) DK.alert.silence(); });
      document.body.appendChild(overlay);
    }
    overlay.innerHTML = `
      <div class="alarm__box">
        <div class="alarm__bell" aria-hidden="true">🔔</div>
        <h2>طلب جديد!</h2>
        <p class="alarm__text">${esc(describe(list))}</p>
        <div class="alarm__thumbs">${(list[0].items || []).slice(0, 8).map((i) => DK.staff.itemThumb(i)).join('')}</div>
        <button type="button" class="alarm__btn" data-alarm-stop>شفت الطلب</button>
      </div>`;
    overlay.hidden = false;
  }

  function ring(list) {
    ringing = true;
    lastRing = Date.now();
    drawOverlay(list);
    startSiren();
    flashTitle(true, 'طلب جديد!');
    systemNotice('طلب جديد في أسواق المعتصم', describe(list));
  }

  function drawBar() {
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'alertbar';
      const header = document.querySelector('.header');
      (header || document.body).after(bar);
      bar.addEventListener('click', async (e) => {
        if (e.target.closest('[data-alert-on]')) await DK.alert.enable();
        if (e.target.closest('[data-alert-install]')) { await DK.install.prompt(); drawBar(); }
      });
    }
    const perm = 'Notification' in window ? Notification.permission : 'unsupported';
    const noInstall = !DK.install.available();
    const iosHint = DK.install.hint();
    bar.classList.toggle('is-on', ready);
    bar.innerHTML = ready
      ? `<span>${live ? '✅ جاهز لاستقبال الطلبات' : '🔔 اضغط في أي مكان بالشاشة لتشغيل الصوت'}${perm === 'denied' ? ' (إشعارات النظام محظورة من إعدادات المتصفح)' : ''}</span>
         ${noInstall ? '' : '<button type="button" data-alert-install>ثبّت التطبيق</button>'}`
      : `<span>🔕 التنبيه غير مفعّل. لن يصلك صوت عند وصول طلب</span>
         <button type="button" data-alert-on>فعّل استقبال الطلبات</button>
         ${noInstall ? '' : '<button type="button" data-alert-install>ثبّت التطبيق</button>'}
         ${iosHint ? `<small>${esc(iosHint)}</small>` : ''}`;
  }

  DK.alert = {
    init: () => init(),

    /* هل فعّل المستخدم الاستقبال سابقاً (محفوظ على الجهاز)؟ */
    isReady: () => ready,

    /* يُستدعى بضغطة من المستخدم: يفتح الصوت والإشعارات ويبقي الشاشة مضيئة */
    async enable() {
      unlockAudio();
      try { const a = silentAudio(); await a.play(); } catch (_) { /* قد يُرفض */ }
      if ('Notification' in window && Notification.permission === 'default') {
        try { await Notification.requestPermission(); } catch (_) { /* لا شيء */ }
      }
      await holdScreen();
      ready = true;
      live = !!ctx && ctx.state === 'running';
      saveFlag(true);
      drawBar();
      sirenBurst(); // تجربة سريعة ليعرف أن الصوت يعمل
      return true;
    },

    silence() {
      ringing = false;
      stopSiren();
      flashTitle(false);
      if (overlay) overlay.hidden = true;
    },

    /* list: الطلبات الجديدة (status = new) الحالية دائماً، في كل تحديث */
    sync(list) {
      init();
      pending = list;
      const fresh = list.filter((o) => !announced.has(o.id));
      list.forEach((o) => announced.add(o.id));
      if (!list.length) { DK.alert.silence(); return; }
      if (fresh.length) ring(list);
      else if (ringing) drawOverlay(list);
    },
  };

  let started = false;
  function init() {
    if (started) return;
    started = true;
    baseTitle = document.title;
    DK.registerWorker();
    DK.install.listen(drawBar);
    // كان مفعّلاً قبل الخروج؟ نرجعه تلقائياً
    ready = loadFlag();
    drawBar();
    if (ready) restore();
    // أي لمسة تفتح الصوت، وتعيد تشغيله إن كان متوقفاً بعد العودة للتطبيق
    ['pointerdown', 'touchstart', 'keydown', 'click'].forEach((type) => {
      document.addEventListener(type, () => {
        unlockAudio();
        if (ready && !live) restore();
      }, { passive: true });
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && ready) restore();
      if (!document.hidden && pending.length && !ringing) ring(pending);
    });
    window.addEventListener('pageshow', () => { if (ready) restore(); });
    window.addEventListener('focus', () => { if (ready && !live) restore(); });
    // تذكير كل دقيقة ما دام هناك طلب جديد لم يُعالَج
    setInterval(() => { if (pending.length && !ringing && Date.now() - lastRing >= REMIND_MS) ring(pending); }, 10000);
  }

  /* الأزرار القديمة «فعّل صوت التنبيه» تستعمل النظام الجديد */
  DK.staff.enableSound = () => { DK.alert.enable().then(() => { document.dispatchEvent(new Event('dk-alert-ready')); }); return true; };
})(window.DK);
