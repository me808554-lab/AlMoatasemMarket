/* منطق الطلب (دون واجهة): الحساب، التحقق، رسالة واتساب، الموقع. */
(function (DK) {
  'use strict';

  const U = DK.utils;
  const MAX_QTY = 99;
  const MAX_LINES = 60;

  const STATUS = {
    new: 'جديد',
    accepted: 'مقبول',
    delivering: 'في الطريق',
    done: 'مكتمل',
    cancelled: 'ملغي',
  };

  /* أسطر السلة المتاحة فعلاً حسب المنتجات الحالية */
  function lines(cart, products) {
    const byId = new Map(products.map((p) => [p.id, p]));
    return Object.entries(cart)
      .map(([id, qty]) => ({ product: byId.get(id), qty }))
      .filter((l) => l.product && l.product.available && l.qty > 0)
      .map(({ product: p, qty }) => {
        const line = { id: p.id, name: p.name, unit: p.unit || '', price: p.price, qty: Math.min(qty, MAX_QTY) };
        // أنواع البهارات المختارة (إن وُجدت) تُسجَّل مع الصنف لتصل لصاحب المحل
        const chosen = DK.cart && DK.cart.options ? DK.cart.options(p.id) : null;
        if (chosen) line.options = Object.entries(chosen).map(([name, n]) => ({ name, n }));
        return line;
      });
  }

  const optionsText = (item) => (item.options || []).map((o) => (o.n > 1 ? `${o.name} × ${o.n}` : o.name)).join('، ');

  /* free = أول طلب توصيل لهذا الحساب: أجرة التوصيل مجانية */
  function totals(items, fulfillment, settings, free = false) {
    const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
    const delivers = fulfillment === 'delivery' && items.length > 0;
    const deliveryFee = delivers && !free ? settings.deliveryFeeFils : 0;
    return { subtotal, deliveryFee, total: subtotal + deliveryFee };
  }

  /* يقبل 079.. و +96279.. و 0096279.. ويعيد 079xxxxxxx أو null */
  function normalizePhone(text) {
    let t = U.toLatinDigits(text).replace(/[\s\-()]/g, '');
    t = t.replace(/^(\+|00)?962/, '0');
    if (/^7[789]\d{7}$/.test(t)) t = `0${t}`;
    return /^07[789]\d{7}$/.test(t) ? t : null;
  }

  const intlPhone = (local) => local.replace(/^0/, '962');

  function distanceMeters(a, b) {
    const rad = (d) => (d * Math.PI) / 180;
    const dLat = rad(b.lat - a.lat);
    const dLng = rad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(h));
  }

  /* null = لا يمكن الحكم (المنطقة غير مضبوطة أو لا يوجد موقع) */
  function insideZone(location, zone) {
    if (!location || !zone || !Number.isFinite(zone.lat) || !Number.isFinite(zone.lng)) return null;
    // نسمح بهامش دقة GPS حتى 150 متراً
    return distanceMeters(location, zone) <= zone.radiusM + Math.min(location.accuracy || 0, 150);
  }

  /*
   * وقت الطلب المسبق: "اليوم/غداً" + ساعة، ويجب أن يقع في المستقبل وضمن الدوام.
   * التوقيت في الأردن ثابت +03:00.
   */
  function scheduleTime(day, hhmm, settings, now = new Date()) {
    if (!/^\d{2}:\d{2}$/.test(hhmm || '')) return null;
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: settings.timeZone })
      .format(new Date(now.getTime() + Number(day) * 86400000));
    const when = new Date(`${date}T${hhmm}:00+03:00`);
    if (Number.isNaN(when.getTime()) || when.getTime() < now.getTime() + 10 * 60000) return null;
    return DK.hours.status(when, settings).isOpen ? when.getTime() : null;
  }

  /* يعيد { errors: {field: message}, order } */
  function build(form, cart, products, settings, now = new Date(), opts = {}) {
    const errors = {};
    const items = lines(cart, products);
    const name = String(form.name || '').trim();
    const phone = normalizePhone(form.phone);
    const address = String(form.address || '').trim();
    const notes = String(form.notes || '').trim();
    const fulfillment = form.fulfillment === 'pickup' ? 'pickup' : 'delivery';
    const location = fulfillment === 'delivery' && form.location ? form.location : null;
    const open = DK.hours.status(now, settings).isOpen;

    if (!settings.acceptingOrders) errors.form = 'استقبال الطلبات متوقف مؤقتاً.';
    else if (!items.length) errors.form = 'السلة فارغة.';
    else if (items.length > MAX_LINES) errors.form = `الحد الأقصى ${MAX_LINES} صنفاً في الطلب الواحد.`;
    else if (settings.minOrderFils > 0 && totals(items, 'pickup', settings).subtotal < settings.minOrderFils) {
      errors.form = `الحد الأدنى للطلب ${U.formatMoney(settings.minOrderFils)} (مجموع المنتجات).`;
    }
    if (name.length < 2 || name.length > 60) errors.name = 'اكتب اسمك.';
    if (!phone) errors.phone = 'اكتب رقم هاتف أردني صحيح مثل 0791234567.';
    if (fulfillment === 'delivery') {
      if (address.length > 300) errors.address = 'العنوان طويل جداً.';
      else if (!location && address.length < 5) errors.address = 'حدّد موقعك أو اكتب العنوان بالتفصيل.';
      if (insideZone(location, settings.deliveryZone) === false) errors.location = `موقعك خارج ${settings.area}. التوصيل داخل المنطقة فقط.`;
      if (!form.inCamp) errors.inCamp = `أكّد أن العنوان داخل ${settings.area}.`;
    }
    if (notes.length > 500) errors.notes = 'الملاحظات طويلة جداً.';

    let timing = { type: 'now', at: null };
    if (form.timing === 'later' && settings.preorderEnabled) {
      const at = scheduleTime(form.day, form.time, settings, now);
      if (!at) errors.time = 'اختر وقتاً قادماً ضمن ساعات الدوام.';
      timing = { type: 'later', at };
    } else if (!open) {
      errors.time = 'الدكان مغلق الآن. اختر طلباً مسبقاً.';
    }

    const order = {
      customer: { name, phone, address: fulfillment === 'delivery' ? address : '', notes, location },
      fulfillment,
      timing,
      payment: form.payment === 'cliq' ? 'cliq' : 'cash',
      items,
      ...totals(items, fulfillment, settings, !!opts.freeDelivery),
    };
    // علامة التوصيل المجاني تُسجَّل في الطلب فقط إن طُبّقت فعلاً (للتوصيل وبأجرة غير صفرية أصلاً)
    if (opts.freeDelivery && fulfillment === 'delivery' && settings.deliveryFeeFils > 0 && items.length) order.freeDelivery = true;
    return { errors, order: Object.keys(errors).length ? null : order };
  }

  /* مراحل التتبع للزبون حسب طريقة الاستلام */
  function steps(fulfillment) {
    return fulfillment === 'delivery'
      ? [['new', 'وصل الدكان'], ['accepted', 'قبل الدكان الطلب'], ['delivering', 'في الطريق إليك'], ['done', 'تم التسليم']]
      : [['new', 'وصل الدكان'], ['accepted', 'قيد التجهيز'], ['done', 'تم التسليم']];
  }

  const mapUrl = (loc) => `https://www.google.com/maps?q=${loc.lat},${loc.lng}`;

  function message(order, settings) {
    const c = order.customer;
    const when = order.timing.type === 'later' ? `مسبق: ${U.formatDateTime(order.timing.at)}` : 'بأقرب وقت';
    return [
      `طلب جديد من ${settings.storeName} رقم ${order.number}`,
      `الاسم: ${c.name}`,
      `الهاتف: ${c.phone}`,
      order.fulfillment === 'delivery' ? 'الاستلام: توصيل' : 'الاستلام: من المحل',
      c.address ? `العنوان: ${c.address}` : '',
      c.location ? `الموقع: ${mapUrl(c.location)}` : '',
      `الوقت: ${when}`,
      '',
      ...order.items.map((i) => `• ${i.name}${i.unit ? ` (${i.unit})` : ''} × ${i.qty} = ${U.formatMoney(i.price * i.qty)}${i.options && i.options.length ? `\n   الأنواع: ${optionsText(i)}` : ''}`),
      '',
      `المنتجات: ${U.formatMoney(order.subtotal)}`,
      order.deliveryFee ? `التوصيل: ${U.formatMoney(order.deliveryFee)}` : '',
      order.freeDelivery ? 'التوصيل: مجاني (أول طلب للزبون)' : '',
      `المجموع: ${U.formatMoney(order.total)}`,
      `الدفع: ${order.payment === 'cliq' ? 'CliQ' : 'نقداً'}`,
      c.notes ? `ملاحظات: ${c.notes}` : '',
    ].filter((line, i, all) => line !== '' || all[i - 1] !== '').join('\n');
  }

  function whatsappUrl(number, text) {
    const local = normalizePhone(number);
    const target = local ? intlPhone(local) : U.toLatinDigits(number || '').replace(/\D/g, '');
    return `https://wa.me/${target}?text=${encodeURIComponent(text)}`;
  }

  DK.order = {
    STATUS, MAX_QTY, optionsText, lines, totals, normalizePhone, intlPhone, distanceMeters,
    insideZone, scheduleTime, build, steps, mapUrl, message, whatsappUrl,
  };
})(window.DK);
