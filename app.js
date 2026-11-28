/* تشغيل موقع الزوار: يربط الموجّه بالبيانات والصفحات. */
(function (DK) {
  'use strict';

  const main = document.getElementById('main');
  const dialog = document.getElementById('share-dialog');
  const drawer = document.getElementById('drawer');
  const overlay = document.getElementById('drawer-overlay');
  const state = {
    categories: DK.seed.categories,
    products: [],
    settings: DK.mergeSettings(),
    loaded: { products: false },
    error: '',
    trackFailed: false,
  };
  let route = { name: 'home', param: null };
  let query = '';
  let limit = 40;
  let pending = false;
  let contactHtml = '';
  const tracks = new Map(); // معرّف الطلب -> دالة إيقاف المتابعة

  function updateStatus() {
    const s = DK.hours.status(new Date(), state.settings);
    const paused = !state.settings.acceptingOrders;
    document.querySelectorAll('[data-status]').forEach((el) => {
      const title = paused ? 'الطلبات متوقفة' : s.title;
      const detail = paused ? 'مؤقتاً' : s.detail;
      const text = `${title}|${detail}`;
      if (el.dataset.text === text) return; // لا نعيد الإعلان لقارئ الشاشة دون تغيير
      el.dataset.text = text;
      el.dataset.open = String(s.isOpen && !paused);
      el.innerHTML = `<strong>${title}</strong><span>${detail}</span>`;
    });
  }

  const PROMO_KEY = 'dk.promoClosed';
  const promoClosed = () => { try { return sessionStorage.getItem(PROMO_KEY) === '1'; } catch (_) { return false; } };

  function updateChrome() {
    const items = DK.order.lines(DK.cart.all(), state.products);
    const count = items.reduce((n, i) => n + i.qty, 0);
    document.querySelectorAll('[data-count]').forEach((el) => { el.textContent = count || ''; });
    const bar = document.getElementById('cartbar');
    bar.hidden = !count || ['cart', 'checkout', 'done'].includes(route.name);
    bar.querySelector('[data-bar-total]').textContent =
      DK.utils.formatMoney(DK.order.totals(items, 'pickup', state.settings).subtotal);
    document.querySelector('[data-hours]').textContent = DK.hours.range(state.settings);
    const note = document.getElementById('announce');
    const text = state.error; // الإعلان مخفي بقرار صاحب المتجر
    note.hidden = !text;
    note.textContent = text;
    document.getElementById('demo-flag').hidden = !(DK.store && DK.store.mode === 'demo');
    // إعلان «أول طلب مجاني»: للزبون الجديد فقط، ويختفي بعد أول طلب أو بالإغلاق
    const promo = document.getElementById('promo');
    const promoOn = DK.checkout.promoVisible(state.settings) === true
      && !promoClosed() && !['checkout', 'done'].includes(route.name);
    if (promo.hidden === promoOn) promo.hidden = !promoOn;
    const chatDot = DK.chat.unread();
    document.querySelectorAll('[data-chat-dot]').forEach((el) => { el.hidden = !chatDot; });
    const accountBox = document.querySelector('[data-account]');
    accountBox.hidden = !DK.account.user();
    accountBox.querySelector('[data-account-label]').textContent = DK.account.label();

    const favs = DK.favs.count(state.products);
    document.querySelectorAll('[data-fav-count]').forEach((el) => { el.textContent = favs || ''; });
    const active = DK.history.all().filter((o) => !DK.history.FINAL.includes(o.status)).length;
    document.querySelectorAll('[data-orders-count]').forEach((el) => { el.textContent = active || ''; });

    // أزرار التواصل تظهر فقط للبيانات التي أدخلها صاحب المحل
    const s = state.settings;
    const phone = DK.order.normalizePhone(s.whatsappNumber);
    const esc = DK.utils.escapeHtml;
    const map = /^https:\/\/[^\s"'<>]+$/.test(s.mapUrl || '') ? s.mapUrl : '';
    const html = [
      phone ? `<a class="btn btn--ghost" href="tel:${phone}">اتصل بالدكان</a>` : '',
      phone ? `<a class="btn btn--ghost" href="https://wa.me/${DK.order.intlPhone(phone)}" target="_blank" rel="noopener">واتساب</a>` : '',
      map ? `<a class="btn btn--ghost" href="${esc(map)}" target="_blank" rel="noopener">موقع الدكان</a>` : '',
    ].join('');
    const info = [
      s.shopAddress ? `<li><b>الموقع:</b> ${esc(s.shopAddress)}</li>` : '',
      `<li><b>الدوام:</b> ${esc(DK.hours.range(s))}</li>`,
      `<li><b>التوصيل:</b> ${esc(DK.utils.formatPiasters(s.deliveryFeeFils))} داخل ${esc(s.area)} (أول طلب لكل حساب مجاني)</li>`,
      s.minOrderFils > 0 ? `<li><b>الحد الأدنى للطلب:</b> ${esc(DK.utils.formatMoney(s.minOrderFils))}</li>` : '',
    ].join('');
    const infoEl = document.querySelector('[data-shopinfo]');
    if (infoEl.innerHTML !== info) infoEl.innerHTML = info;
    if (html !== contactHtml) {
      contactHtml = html;
      document.querySelectorAll('[data-contact]').forEach((el) => { el.innerHTML = html; });
    }
  }

  /* تغيّرت حالة الدخول: نحدّث القائمة، وإن كان الزبون في صفحة إتمام الطلب نعيد رسمها */
  function onAccount() {
    DK.chat.sync(route.name);
    DK.call.sync(DK.account.user() ? DK.account.user().uid : '');
    updateChrome();
    if (route.name === 'checkout') { draw(); window.scrollTo(0, 0); }
    else if (route.name === 'chat') draw();
  }

  /* رد جديد من الإدارة: نقطة على أزرار الشات، وتنبيه إن كان الزبون في صفحة أخرى */
  DK.chat.onChange = () => { updateChrome(); if (route.name === 'chat') DK.chat.update(); };
  DK.chat.onIncoming = (chat, first) => DK.chat.alert(chat, first);

  function updateInstall() {
    document.getElementById('install-btn').hidden = !DK.install.available();
  }

  /* متابعة حالة الطلبات غير المنتهية، فقط أثناء وجود الزبون في صفحة طلباتي أو التأكيد */
  function syncTracking() {
    if (!DK.store) return;
    const wanted = ['orders', 'done'].includes(route.name)
      ? DK.history.all().filter((o) => !DK.history.FINAL.includes(o.status)).map((o) => o.id) : [];
    tracks.forEach((off, id) => { if (!wanted.includes(id)) { off(); tracks.delete(id); } });
    wanted.forEach((id) => {
      if (tracks.has(id)) return;
      tracks.set(id, DK.store.watchOrder(id, (o) => {
        if (state.trackFailed) { state.trackFailed = false; refresh(); }
        if (o && DK.history.update(id, { status: o.status, paid: o.paid, receipt: !!o.hasReceipt })) refresh();
      }, () => {
        if (!state.trackFailed) { state.trackFailed = true; refresh(); }
      }));
    });
  }

  function view() {
    const V = DK.views;
    switch (route.name) {
      case 'home': return V.home(state, limit);
      case 'categories': return V.categories(state);
      case 'category': return V.category(state, route.param, limit);
      case 'search': return V.search(state, query, limit);
      case 'favorites': return V.favorites(state, limit);
      case 'orders': return V.orders(state);
      case 'cart': return V.cart(state);
      case 'checkout': return DK.checkout.render(state);
      case 'done': return DK.checkout.done(state);
      case 'chat': return DK.chat.render();
      default: return V.notFound();
    }
  }

  /* الشات على الهاتف: يتبع الشاشة المرئية عند فتح الكيبورد (فلا يقفز ولا ينزلق الرأس)،
     ويمنع تكبير الصفحة أثناء الكتابة داخل الشات فقط؛ بقية الموقع يبقى التكبير فيه متاحاً. */
  const vv = window.visualViewport;
  const viewportMeta = document.querySelector('meta[name="viewport"]');
  const viewportBase = viewportMeta ? viewportMeta.content : '';
  let lastVvHeight = 0;
  function fitChat() {
    const on = document.body.classList.contains('is-chat');
    if (viewportMeta) viewportMeta.content = on ? `${viewportBase}, maximum-scale=1` : viewportBase;
    if (!on || !vv) { document.body.style.height = ''; lastVvHeight = 0; return; }
    document.body.style.height = `${Math.round(vv.height)}px`;
    if (window.scrollY || vv.offsetTop) window.scrollTo(0, 0);
    if (lastVvHeight && Math.abs(vv.height - lastVvHeight) > 80) DK.chat.scrollEnd();
    lastVvHeight = vv.height;
  }
  if (vv) { vv.addEventListener('resize', fitChat); vv.addEventListener('scroll', fitChat); }

  function draw() {
    main.innerHTML = view();
    document.body.classList.toggle('is-chat', route.name === 'chat');
    fitChat();
    if (route.name === 'checkout') DK.checkout.mount(state);
    if (route.name === 'chat') DK.chat.mount();
    updateStatus();
    updateChrome();
  }

  /* تحديث البيانات دون إزعاج الزبون أثناء الكتابة */
  function refresh() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      // الشات: نحدّث الرسائل فقط حتى لا يضيع ما يكتبه الزبون
      if (route.name === 'chat') { DK.chat.update(); updateStatus(); updateChrome(); return; }
      const active = document.activeElement;
      const typing = active && main.contains(active) && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName);
      const form = document.getElementById('checkout');
      if (route.name === 'checkout' && form) DK.checkout.refresh(form, state);
      else if (typing && main.querySelector('[data-results]')) {
        main.querySelector('[data-results]').innerHTML = DK.views.searchResults(state, query, limit);
      } else if (!typing) {
        const y = window.scrollY;
        draw();
        window.scrollTo(0, y);
        return;
      }
      updateStatus();
      updateChrome();
    });
  }

  function onRoute(next, moveFocus) {
    const fromHome = route.name === 'home' && next.name === 'search';
    route = next;
    DK.chat.sync(route.name);
    limit = 40;
    if (route.name !== 'search') query = '';
    draw();
    syncTracking();
    const section = route.name === 'category' ? 'categories' : route.name;
    document.querySelectorAll('[data-nav]').forEach((a) => {
      if (a.dataset.nav === section) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    const heading = main.querySelector('h1');
    document.title = route.name === 'home' || !heading
      ? `${state.settings.storeName} | ${state.settings.area}`
      : `${heading.textContent} | ${state.settings.storeName}`;
    if (moveFocus) {
      if (route.name === 'chat') DK.chat.scrollEnd(); else window.scrollTo(0, 0);
      const input = main.querySelector('[data-search] input');
      if (fromHome && input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      } else if (heading) heading.focus({ preventScroll: true });
    }
  }

  /* تحديث أزرار الكمية فقط، حتى لا تُعاد الصفحة كلها */
  function afterCartChange(id, button) {
    if (route.name === 'cart') {
      const y = window.scrollY;
      draw();
      window.scrollTo(0, y);
    } else {
      const product = state.products.find((p) => p.id === id);
      main.querySelectorAll('[data-control]').forEach((el) => {
        if (el.dataset.control === id) el.innerHTML = DK.views.qtyControl(product);
      });
      updateChrome();
    }
    const holder = [...main.querySelectorAll('[data-control]')].find((el) => el.dataset.control === id);
    if (holder && button) {
      const same = holder.querySelector(`[data-action="${button}"]`) || holder.querySelector('button');
      if (same) same.focus({ preventScroll: true });
    }
  }

  /* بعد تغيير اختيار البهارات: نحدّث الأنواع وزر المنتج وعدّاد السلة دون إغلاق القائمة */
  function afterSpiceChange(id) {
    const p = state.products.find((x) => x.id === id);
    if (!p) return;
    if (route.name === 'cart') {
      if (!DK.cart.qty(id)) { draw(); return; }
      const y = window.scrollY; draw(); window.scrollTo(0, y); return;
    }
    main.querySelectorAll('[data-control]').forEach((el) => { if (el.dataset.control === id) el.innerHTML = DK.views.qtyControl(p); });
    main.querySelectorAll('[data-spice-chips]').forEach((el) => { el.innerHTML = DK.views.spiceChips(p); });
    const n = Object.values(DK.cart.options(id) || {}).reduce((a, b) => a + b, 0);
    main.querySelectorAll('[data-spice-count]').forEach((el) => { el.textContent = n ? `(${n} مختارة)` : ''; });
    updateChrome();
  }

  function closeMenu() {
    overlay.hidden = true;
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    document.querySelector('[data-action="menu"]').setAttribute('aria-expanded', 'false');
    document.body.classList.remove('lock');
  }

  const actions = {
    add: (b) => {
      DK.cart.set(b.dataset.id, 1);
      afterCartChange(b.dataset.id, 'inc');
      const p = state.products.find((x) => x.id === b.dataset.id);
      if (p) DK.ui.toast(`أُضيف «${p.name}» إلى السلة`);
    },
    /* «وفّره بأقرب وقت»: زبون يطلب منتجاً غير متوفر فيصل للإدارة */
    request: async (b) => {
      const id = b.dataset.id;
      const p = state.products.find((x) => x.id === id);
      if (!p || p.available || b.disabled) return;
      if (DK.requests.has(id)) { DK.ui.toast('وصل طلبك للدكان من قبل.'); return; }
      b.disabled = true;
      try {
        await Promise.race([
          DK.store.requestProduct({ productId: p.id, name: p.name, unit: p.unit || '' }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 10000)),
        ]);
        DK.requests.mark(id);
        main.querySelectorAll('[data-control]').forEach((el) => {
          if (el.dataset.control === id) el.innerHTML = DK.views.qtyControl(p);
        });
        DK.ui.toast(`وصل طلبك للدكان: «${p.name}»`);
      } catch (err) {
        console.error(err);
        b.disabled = false;
        DK.ui.toast('تعذّر إرسال الطلب. تأكد من الإنترنت وحاول مرة أخرى.');
      }
    },
    /* البهارات: اضغط نوعاً ليُختار (وكل ضغطة تزيد عدده) */
    spice: (b) => { DK.cart.option(b.dataset.id, b.dataset.name, 1); afterSpiceChange(b.dataset.id); },
    'spice-dec': (b) => { DK.cart.option(b.dataset.id, b.dataset.name, -1); afterSpiceChange(b.dataset.id); },
    'spice-clear': (b) => { DK.cart.set(b.dataset.id, 0); if (route.name === 'cart') draw(); else afterSpiceChange(b.dataset.id); },
    'open-spices': (b) => {
      const box = b.closest('.product, li') && b.closest('.product, li').querySelector('[data-spices]');
      if (box) { box.open = true; box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    },
    fav: (b) => {
      const on = DK.favs.toggle(b.dataset.id);
      main.querySelectorAll('[data-action="fav"]').forEach((el) => {
        if (el.dataset.id === b.dataset.id) el.setAttribute('aria-pressed', String(on));
      });
      DK.ui.toast(on ? 'أُضيف إلى المفضلة' : 'أُزيل من المفضلة');
      if (route.name === 'favorites' && !on) { const y = window.scrollY; draw(); window.scrollTo(0, y); } else updateChrome();
    },
    reorder: (b) => {
      const r = DK.history.reorder(b.dataset.id, state.products);
      if (!r.added) { DK.ui.toast('أصناف هذا الطلب غير متوفرة الآن.'); return; }
      DK.ui.toast(r.skipped ? `أُضيف ${r.added} صنفاً، و${r.skipped} غير متوفر حالياً` : 'أُضيفت أصناف الطلب إلى السلة');
      location.hash = '#/cart';
    },
    forget: (b) => { DK.history.remove(b.dataset.id); draw(); },
    'copy-text': async (b) => {
      try { await navigator.clipboard.writeText(b.dataset.text); DK.ui.toast('تم النسخ'); } catch (_) { DK.ui.toast(`انسخه يدوياً: ${b.dataset.text}`); }
    },
    'close-promo': () => {
      try { sessionStorage.setItem(PROMO_KEY, '1'); } catch (_) { /* لا يهم */ }
      document.getElementById('promo').hidden = true;
    },
    install: async () => {
      if (await DK.install.prompt()) return;
      const hint = DK.install.hint();
      const el = document.getElementById('install-hint');
      el.textContent = hint;
      el.hidden = !hint;
      updateInstall();
    },
    menu: () => {
      const p = DK.prefs.get();
      drawer.querySelectorAll('[data-pref]').forEach((el) => { el.checked = !!p[el.dataset.pref]; });
      overlay.hidden = false;
      drawer.classList.add('is-open');
      drawer.setAttribute('aria-hidden', 'false');
      document.querySelector('[data-action="menu"]').setAttribute('aria-expanded', 'true');
      document.body.classList.add('lock');
      drawer.querySelector('.drawer__close').focus();
    },
    'close-menu': () => closeMenu(),
    inc: (b) => { DK.cart.set(b.dataset.id, DK.cart.qty(b.dataset.id) + 1); afterCartChange(b.dataset.id, 'inc'); },
    dec: (b) => { DK.cart.set(b.dataset.id, DK.cart.qty(b.dataset.id) - 1); afterCartChange(b.dataset.id, 'dec'); },
    clear: () => { if (window.confirm('إفراغ السلة؟')) { DK.cart.clear(); draw(); } },
    more: () => { limit += 40; const y = window.scrollY; draw(); window.scrollTo(0, y); },
    share: () => DK.share.open(dialog, DK.ui.toast, state.settings),
    copy: () => DK.share.copy(dialog.querySelector('[data-url]'), DK.ui.toast),
    close: () => dialog.close(),
    'send-receipt': (b) => DK.receipt.send(b.dataset.id),
    'auth-mode': (b) => { DK.account.setMode(b.dataset.mode); if (['checkout', 'chat'].includes(route.name)) draw(); },
    'toggle-pass': (b) => { const f = b.form; if (f && f.password) f.password.type = b.checked ? 'text' : 'password'; },
    signout: async () => { closeMenu(); await DK.account.signOut(); DK.ui.toast('تم تسجيل الخروج'); },
    locate: (b) => DK.checkout.locate(b, state),
    unlocate: () => DK.checkout.unlocate(state),
    demo: async () => {
      for (const p of DK.seed.demoProducts) await DK.store.saveProduct(p);
    },
  };

  document.addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (target && actions[target.dataset.action]) actions[target.dataset.action](target);
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawer.classList.contains('is-open')) closeMenu(); });
  drawer.addEventListener('click', (e) => { if (e.target.closest('a[href^="#/"]')) closeMenu(); });
  drawer.addEventListener('change', (event) => {
    const el = event.target.closest('[data-pref]');
    if (el) DK.prefs.set({ [el.dataset.pref]: el.checked });
  });

  // «toggle» لا يفقّع للأعلى، فنلتقطه ونحفظ حالة فتح قائمة البهارات حتى لا تنغلق عند التحديث
  main.addEventListener('toggle', (event) => {
    if (event.target.matches && event.target.matches('[data-spices]')) DK.views.setSpicesOpen(event.target.open);
  }, true);

  main.addEventListener('input', (event) => {
    if (event.target.closest('#checkout')) { DK.checkout.input(event, state); return; }
    if (event.target.closest('#account-form')) { DK.account.input(event); return; }
    if (event.target.closest('[data-search]')) {
      query = event.target.value;
      if (route.name !== 'search') {
        if (query.trim()) location.hash = '#/search';
        return;
      }
      main.querySelector('[data-results]').innerHTML = DK.views.searchResults(state, query, limit);
    }
  });
  /* صورة التحويل: اختيار من المعرض أو سحب وإفلات */
  main.addEventListener('change', (event) => {
    const input = event.target.closest('[data-receipt-file]');
    if (input) { DK.receipt.pick(input.dataset.receiptFile, input.files[0]); input.value = ''; }
  });
  main.addEventListener('dragover', (event) => { if (event.target.closest('[data-drop]')) event.preventDefault(); });
  main.addEventListener('drop', (event) => {
    const zone = event.target.closest('[data-drop]');
    if (!zone) return;
    event.preventDefault();
    DK.receipt.pick(zone.dataset.drop, event.dataTransfer.files[0]);
  });
  main.addEventListener('change', (event) => {
    if (event.target.closest('#checkout')) DK.checkout.input(event, state);
  });
  main.addEventListener('submit', (event) => {
    event.preventDefault();
    if (event.target.id === 'checkout') DK.checkout.submit(event.target, state);
    else if (event.target.id === 'account-form') DK.account.submit(event.target);
    else if (event.target.matches('[data-search]')) {
      query = event.target.q.value;
      if (route.name !== 'search') location.hash = '#/search'; else event.target.q.blur();
    }
  });

  function failed(err) {
    console.error(err);
    state.error = 'تعذّر تحميل البيانات. تأكد من الإنترنت وحدّث الصفحة.';
    state.loaded.products = true;
    refresh();
  }

  async function start() {
    DK.ui.fillIcons();
    DK.checkout.onFreeChange = updateChrome;
    DK.router.start(onRoute);
    DK.receipt.start(() => {
      if (!['done', 'orders'].includes(route.name)) return;
      const y = window.scrollY;
      draw();
      window.scrollTo(0, y);
    });
    try {
      const store = await DK.connectStore({ cache: true, auth: true });
      if (store.call) {
        DK.call.init({
          role: 'user',
          store,
          myName: () => String(DK.utils.local.get('dk.customer.v1', {}).name || '').slice(0, 60),
          nameOf: () => 'أسواق المعتصم',
          log: (uid, text) => store.chat.sendAsUser(uid, { text, name: String(DK.utils.local.get('dk.customer.v1', {}).name || '').slice(0, 60), identifier: DK.account.label() }),
        });
      }
      if (store.customer) DK.account.start(store, onAccount);
      store.watchSettings((s) => { state.settings = DK.mergeSettings(s); refresh(); }, failed);
      store.watchCategories((c) => { if (c.length) state.categories = c; refresh(); }, failed);
      store.watchProducts((p) => { state.products = p; state.loaded.products = true; refresh(); }, failed);
    } catch (err) {
      failed(err);
    }
    syncTracking();
    DK.install.listen(updateInstall);
    DK.install.offer();
    DK.registerWorker();
    window.addEventListener('storage', (e) => {
      if (e.key === 'dk.cart.v1') { DK.cart.reload(); refresh(); }
      if (e.key === 'dk.favs.v1') { DK.favs.reload(); refresh(); }
      if (e.key === 'dk.orders.v1') { DK.history.reload(); refresh(); }
    });
    setInterval(updateStatus, 30000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) updateStatus(); });
  }

  start();
})(window.DK);
