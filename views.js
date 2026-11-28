/* صفحات موقع الزوار. كل دالة تُرجع نص HTML. */
(function (DK) {
  'use strict';

  const U = DK.utils;
  const esc = U.escapeHtml;
  const PAGE = 40;

  function qtyControl(p) {
    const q = DK.cart.qty(p.id);
    if (!p.available) {
      const asked = DK.requests.has(p.id);
      return `<span class="soldout">غير متوفر حالياً</span>
        <button type="button" class="btn btn--ghost btn--block btn--sm" data-action="request" data-id="${esc(p.id)}"${asked ? ' disabled' : ''}>${asked ? 'وصل طلبك ✓' : 'وفّره بأقرب وقت'}</button>`;
    }
    if (isSpices(p)) {
      return `<button type="button" class="btn btn--accent btn--block" data-action="open-spices">${q ? `اختيارك: ${q} في السلة` : 'اختر البهارات من القائمة'}</button>
        ${q ? `<button type="button" class="btn btn--ghost btn--block btn--sm" data-action="spice-clear" data-id="${esc(p.id)}">إفراغ اختياري</button>` : ''}`;
    }
    if (!q) return `<button type="button" class="btn btn--accent btn--block" data-action="add" data-id="${esc(p.id)}">أضف للسلة</button>`;
    return `
      <div class="stepper">
        <button type="button" data-action="inc" data-id="${esc(p.id)}" aria-label="زيادة ${esc(p.name)}">+</button>
        <output aria-live="polite">${q}</output>
        <button type="button" data-action="dec" data-id="${esc(p.id)}" aria-label="إنقاص ${esc(p.name)}">−</button>
      </div>`;
  }

  function productGrid(list, categories, limit = PAGE) {
    return `
      <ul class="products">${list.slice(0, limit).map((p) => `
        <li class="product${p.available ? '' : ' product--off'}${isSpices(p) ? ' product--spices' : ''}">
          <div class="product__img">${DK.ui.productImage(p, categories)}<button type="button" class="fav" data-action="fav" data-id="${esc(p.id)}" aria-pressed="${DK.favs.has(p.id)}" aria-label="المفضلة: ${esc(p.name)}">${DK.icons.heart}</button></div>
          <div class="product__body">
            <h3>${esc(p.name)}</h3>
            <p class="product__unit">${esc(p.unit || '')}</p>
            <p class="price">${U.formatMoney(p.price)}</p>
            <div data-control="${esc(p.id)}">${qtyControl(p)}</div>
            ${isSpices(p) && p.available ? spicesDropdown(p) : ''}
          </div>
        </li>`).join('')}</ul>
      ${list.length > limit ? '<button type="button" class="btn btn--ghost btn--more" data-action="more">اعرض المزيد</button>' : ''}`;
  }

  /* منتج «البهارات» فقط: سهم تحته تنفتح منه قائمة مرتبة بكل أنواع البهارات */
  let spicesOpen = false;
  /* «البهارات» أو «جميع انواع البهارات»: الاسم يحوي كلمة بهارات مع «جميع/انواع» أو يكون الاسم كلمة بهارات وحدها */
  const isSpices = (p) => {
    const n = U.normalizeArabic(p.name);
    return /^(ال)?بهارات$/.test(n) || (n.includes('بهارات') && /جميع|انواع|كل/.test(n));
  };
  function spiceChips(p) {
    const chosen = DK.cart.options(p.id) || {};
    const names = [...DK.seed.spices].sort((x, y) => x.localeCompare(y, 'ar'));
    return names.map((n) => {
      const c = chosen[n] || 0;
      return `<li class="spicechip${c ? ' is-on' : ''}">
        <button type="button" class="spicechip__add" data-action="spice" data-id="${esc(p.id)}" data-name="${esc(n)}" aria-pressed="${c > 0}" aria-label="اختيار ${esc(n)}">${esc(n)}</button>
        ${c ? `<span class="spicechip__ctl"><b>${c}</b><button type="button" data-action="spice-dec" data-id="${esc(p.id)}" data-name="${esc(n)}" aria-label="إنقاص ${esc(n)}">−</button></span>` : ''}
      </li>`;
    }).join('');
  }
  function spicesDropdown(p) {
    const count = Object.values(DK.cart.options(p.id) || {}).reduce((a, b) => a + b, 0);
    return `
      <details class="spicelist" data-spices${spicesOpen ? ' open' : ''}>
        <summary><span>اختر الأنواع <small data-spice-count>${count ? `(${count} مختارة)` : ''}</small></span><span class="spicelist__arrow" aria-hidden="true"></span></summary>
        <p class="muted spicelist__hint">اضغط على النوع لإضافته (كل نوع بسعر ${U.formatMoney(p.price)}). اضغط مرة ثانية لزيادة العدد، و− للإنقاص.</p>
        <ul data-spice-chips>${spiceChips(p)}</ul>
      </details>`;
  }

  function categoryCards(categories) {
    return `<ul class="cats">${categories.map((c) => `
      <li>
        <a class="cat" href="#/category/${encodeURIComponent(c.id)}">
          <span class="cat__icon">${DK.icons[c.icon] || DK.icons.basket}</span>
          <strong>${esc(c.name)}</strong>
          <span class="cat__hint">${esc(c.hint || '')}</span>
        </a>
      </li>`).join('')}</ul>`;
  }

  function emptyState({ icon, title, text, action = '<a class="btn btn--accent" href="#/">ارجع للرئيسية</a>' }) {
    return `
      <section class="empty wrap">
        <span class="empty__icon">${DK.icons[icon] || DK.icons.basket}</span>
        <h1 tabindex="-1">${esc(title)}</h1>
        <p>${esc(text)}</p>
        ${action}
      </section>`;
  }

  function noProducts(state) {
    if (!state.loaded.products) return '<p class="loading">جارٍ تحميل المنتجات…</p>';
    const demo = DK.store && DK.store.mode === 'demo' && !state.products.length
      ? '<button type="button" class="btn btn--ghost" data-action="demo">اعرض منتجات تجريبية</button>' : '';
    return `<div class="blank"><p>لا توجد منتجات هنا بعد.</p>${demo}</div>`;
  }

  const searchBox = (value = '') => `
    <form class="searchbox" role="search" data-search>
      <span class="searchbox__icon">${DK.icons.search}</span>
      <input type="search" name="q" value="${esc(value)}" placeholder="ابحث عن منتج…" aria-label="ابحث عن منتج" autocomplete="off" enterkeyhint="search">
    </form>`;

  DK.views = {
    qtyControl, productGrid, categoryCards, emptyState, searchBox,
    setSpicesOpen: (v) => { spicesOpen = !!v; },
    isSpices, spiceChips,

    home(state, limit = 40) {
      const s = state.settings;
      const featured = state.products.filter((p) => p.available);
      return `
        <section class="hero">
          <div class="wrap hero__copy">
            <h1 tabindex="-1">${esc(s.storeName)}</h1>
            <p class="hero__lead">سكاكر ومنظفات ومواد تموينية لسكان ${esc(s.area)}.</p>
            <p class="sign" data-status role="status"></p>
            ${searchBox()}
            <p class="hero__info">توصيل ${esc(U.formatPiasters(s.deliveryFeeFils))} داخل ${esc(s.area)} · أو استلام من المحل · الدفع نقداً أو CliQ</p>
          </div>
        </section>

        <section class="section wrap" aria-labelledby="cats-title">
          <div class="sechead"><h2 id="cats-title">الأقسام</h2></div>
          ${categoryCards(state.categories)}
        </section>

        <section class="section wrap" aria-labelledby="new-title">
          <div class="sechead"><h2 id="new-title">كل المنتجات</h2></div>
          ${featured.length ? productGrid(featured, state.categories, limit) : noProducts(state)}
        </section>`;
    },

    categories(state) {
      return `
        <section class="section wrap page">
          <h1 tabindex="-1">الأقسام</h1>
          ${searchBox()}
          ${categoryCards(state.categories)}
        </section>`;
    },

    category(state, id, limit) {
      const category = state.categories.find((c) => c.id === id);
      if (!category) return DK.views.notFound();
      const list = state.products.filter((p) => p.categoryId === id);
      return `
        <section class="section wrap page">
          <nav class="chips" aria-label="الأقسام">${state.categories.map((c) => `
            <a href="#/category/${encodeURIComponent(c.id)}"${c.id === id ? ' aria-current="page"' : ''}>${esc(c.name)}</a>`).join('')}
          </nav>
          <h1 tabindex="-1">${esc(category.name)}</h1>
          ${list.length ? `<p class="muted resultcount">${list.length} منتج</p>` : ''}
          ${list.length ? productGrid(list, state.categories, limit) : noProducts(state)}
        </section>`;
    },

    searchResults(state, query, limit) {
      const words = U.normalizeArabic(query).split(' ').filter(Boolean);
      const names = new Map(state.categories.map((c) => [c.id, c.name]));
      const list = words.length ? state.products.filter((p) => {
        const hay = U.normalizeArabic(`${p.name} ${p.unit || ''} ${names.get(p.categoryId) || ''}`);
        return words.every((w) => hay.includes(w));
      }) : state.products;
      if (!state.products.length) return noProducts(state);
      if (!list.length) return `<div class="blank"><p>لا يوجد منتج يطابق «${esc(query)}».</p></div>`;
      const count = words.length ? `<p class="muted resultcount">${list.length} نتيجة</p>` : '';
      return count + productGrid(list, state.categories, limit);
    },

    search(state, query, limit) {
      return `
        <section class="section wrap page">
          <h1 tabindex="-1">البحث</h1>
          ${searchBox(query)}
          <div data-results aria-live="polite">${DK.views.searchResults(state, query, limit)}</div>
        </section>`;
    },

    cart(state) {
      const items = DK.order.lines(DK.cart.all(), state.products);
      if (!state.loaded.products) return '<p class="loading wrap">جارٍ تحميل السلة…</p>';
      if (!items.length) {
        return emptyState({
          icon: 'basket', title: 'سلتك فارغة', text: 'أضف أغراضك من الأقسام.',
          action: '<a class="btn btn--accent" href="#/categories">تصفّح الأقسام</a>',
        });
      }
      const t = DK.order.totals(items, 'pickup', state.settings);
      const missing = Object.keys(DK.cart.all()).length - items.length;
      const min = state.settings.minOrderFils;
      const belowMin = min > 0 && t.subtotal < min;
      return `
        <section class="section wrap page narrow">
          <h1 tabindex="-1">السلة</h1>
          ${missing > 0 ? '<p class="notice">بعض المنتجات في سلتك لم تعد متوفرة ولن تُحسب.</p>' : ''}
          ${belowMin ? `<p class="notice notice--bad">الحد الأدنى للطلب ${esc(U.formatMoney(min))}. ينقصك ${esc(U.formatMoney(min - t.subtotal))}.</p>` : ''}
          <ul class="cartlist">${items.map((i) => {
            const p = state.products.find((x) => x.id === i.id);
            return `
            <li>
              <div class="cartlist__img">${DK.ui.productImage(p, state.categories)}</div>
              <div class="cartlist__text"><strong>${esc(i.name)}</strong><span>${esc(i.unit)}</span>${i.options ? `<span>${esc(DK.order.optionsText(i))}</span>` : ''}<span class="price">${U.formatMoney(i.price * i.qty)}</span></div>
              <div data-control="${esc(i.id)}">${qtyControl(p)}</div>
              ${isSpices(p) ? spicesDropdown(p) : ''}
            </li>`;
          }).join('')}</ul>
          <div class="summary">
            <p class="summary__total"><span>مجموع المنتجات</span><strong>${U.formatMoney(t.subtotal)}</strong></p>
            <p class="muted">أجرة التوصيل ${esc(U.formatPiasters(state.settings.deliveryFeeFils))} تُضاف إن اخترت التوصيل، وأول طلب توصيل لحسابك مجاني.</p>
            <a class="btn btn--accent btn--block" href="#/checkout">أكمل الطلب</a>
            <button type="button" class="btn btn--ghost btn--block" data-action="clear">أفرغ السلة</button>
          </div>
        </section>`;
    },

    favorites(state, limit) {
      if (!state.loaded.products) return '<p class="loading wrap">جارٍ تحميل المفضلة…</p>';
      const list = DK.favs.list(state.products);
      if (!list.length) {
        return emptyState({
          icon: 'heart', title: 'لا مفضلات بعد', text: 'اضغط القلب على أي منتج ليظهر هنا، وتطلبه لاحقاً بسرعة.',
          action: '<a class="btn btn--accent" href="#/categories">تصفّح الأقسام</a>',
        });
      }
      return `
        <section class="section wrap page">
          <h1 tabindex="-1">المفضلة</h1>
          <p class="muted resultcount">${list.length} منتج</p>
          ${productGrid(list, state.categories, limit)}
        </section>`;
    },

    tracker(o) {
      if (o.status === 'cancelled') return '<p class="notice notice--bad">أُلغي هذا الطلب. اتصل بالدكان لأي استفسار.</p>';
      const steps = DK.order.steps(o.fulfillment);
      const at = Math.max(0, steps.findIndex(([key]) => key === o.status));
      return `<ol class="track" aria-label="حالة الطلب">${steps.map(([, label], i) =>
        `<li class="${i < at || o.status === 'done' ? 'is-done' : i === at ? 'is-now' : ''}"${i === at ? ' aria-current="step"' : ''}>${label}</li>`).join('')}</ol>`;
    },

    paymentNote(o) {
      if (o.payment !== 'cliq' || o.status === 'cancelled') return '';
      return o.paid
        ? '<p class="good">تم تأكيد وصول تحويل CliQ.</p>'
        : '<p class="muted">الدفع CliQ: بانتظار تأكيد الدكان لوصول التحويل.</p>';
    },

    orders(state) {
      const list = DK.history.all();
      if (!list.length) {
        return emptyState({
          icon: 'list', title: 'لا طلبات سابقة', text: 'طلباتك من هذا الجهاز تظهر هنا لتتابع حالتها وتعيد طلبها.',
          action: '<a class="btn btn--accent" href="#/categories">ابدأ التسوق</a>',
        });
      }
      return `
        <section class="section wrap page narrow">
          <h1 tabindex="-1">طلباتي</h1>
          <p class="muted resultcount">${list.length} طلب على هذا الجهاز</p>
          ${state.trackFailed ? '<p class="notice">تعذّر تحديث حالة الطلبات الآن. اتصل بالدكان إن تأخر طلبك.</p>' : ''}
          <ul class="myorders">${list.map((o) => `
            <li class="myorder">
              <header><strong>طلب ${esc(o.number)}</strong><span class="badge badge--${esc(o.status)}">${esc(DK.order.STATUS[o.status] || '')}</span></header>
              <p class="muted">${esc(U.formatDateTime(o.createdAt))} · ${esc(U.formatMoney(o.total))}</p>
              ${DK.views.tracker(o)}
              ${DK.views.paymentNote(o)}
              ${DK.receipt.box(o)}
              <details>
                <summary>الأصناف (${o.items.length})</summary>
                <ul class="receipt">${o.items.map((i) => `<li><span>${esc(i.name)} × ${Number(i.qty)}</span><span>${esc(U.formatMoney(i.price * i.qty))}</span></li>`).join('')}</ul>
              </details>
              <div class="actions">
                <button type="button" class="btn btn--accent btn--sm" data-action="reorder" data-id="${esc(o.id)}">أعد الطلب</button>
                ${DK.history.FINAL.includes(o.status) ? `<button type="button" class="btn btn--ghost btn--sm" data-action="forget" data-id="${esc(o.id)}">احذف من السجل</button>` : ''}
              </div>
            </li>`).join('')}</ul>
        </section>`;
    },

    notFound() {
      return emptyState({ icon: 'shop', title: 'الصفحة غير موجودة', text: 'الرابط الذي فتحته غير صحيح.' });
    },
  };
})(window.DK);
