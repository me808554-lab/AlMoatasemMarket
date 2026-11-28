/* لوحة إدارة البقالة: الطلبات، المنتجات، الأقسام، الإعدادات. */
(function (DK) {
  'use strict';

  const U = DK.utils;
  const esc = U.escapeHtml;
  const main = document.getElementById('main');
  const tabs = document.getElementById('tabs');
  const editor = document.getElementById('editor');
  const ICONS = { candy: 'سكاكر', bottle: 'منظفات', sack: 'تموين', basket: 'سلة', box: 'علبة', shop: 'دكان' };
  const TABS = [['orders', 'الطلبات', 'list'], ['chats', 'المحادثات', 'chat'], ['products', 'المنتجات', 'box'], ['categories', 'الأقسام', 'grid'], ['requests', 'طلبات التوفير', 'basket'], ['settings', 'الإعدادات', 'gear']];

  DK.staff.start(['admin'], async (store) => {
    const state = { orders: [], products: [], categories: [], requests: [], chats: [], settings: DK.mergeSettings() };
    DK.alert.init();
    let tab = 'orders';
    let filter = 'new';
    let search = '';
    let catFilter = '';
    let sound = DK.alert.isReady();
    let seeded = false;
    let dirty = false; // يمنع مسح حقول الإعدادات أثناء الكتابة
    const detectRequest = DK.staff.newOrderDetector();

    /* تنفيذ عملية حفظ مع رسالة واضحة */
    async function run(task, success) {
      try {
        await task();
        if (success) DK.ui.toast(success);
        return true;
      } catch (err) {
        console.error(err);
        DK.ui.toast(/[؀-ۿ]/.test(err.message) ? err.message : 'لم يُحفظ. تأكد من الإنترنت والصلاحيات.');
        return false;
      }
    }

    const options = (list, selected) => list.map(([v, label]) =>
      `<option value="${esc(v)}"${String(v) === String(selected) ? ' selected' : ''}>${esc(label)}</option>`).join('');

    /* ---------- الطلبات ---------- */
    function orderActions(o) {
      const b = (next, label, cls = 'btn--accent') =>
        `<button type="button" class="btn ${cls}" data-act="status" data-id="${esc(o.id)}" data-next="${next}">${label}</button>`;
      const cancel = b('cancelled', 'إلغاء', 'btn--danger');
      const pay = o.payment === 'cliq' && o.status !== 'cancelled'
        ? `<button type="button" class="btn ${o.paid ? 'btn--ghost' : 'btn--accent'}" data-act="paid" data-id="${esc(o.id)}" data-value="${o.paid ? '0' : '1'}">${o.paid ? 'إلغاء تأكيد التحويل' : 'وصل التحويل (CliQ)'}</button>` : '';
      const talk = o.uid ? `<button type="button" class="btn btn--ghost" data-act="chat-order" data-uid="${esc(o.uid)}" data-name="${esc((o.customer || {}).name || '')}" data-phone="${esc((o.customer || {}).phone || '')}">شات مع الزبون</button>` : '';
      if (o.status === 'new') return pay + talk + b('accepted', 'قبول الطلب') + cancel;
      if (o.status === 'accepted') {
        return pay + talk + (o.fulfillment === 'delivery' ? b('delivering', 'خرج للتوصيل') : b('done', 'تم التسليم')) + cancel;
      }
      if (o.status === 'delivering') return pay + talk + b('done', 'تم التسليم') + cancel;
      return pay + talk + `<button type="button" class="btn btn--ghost" data-act="delete-order" data-id="${esc(o.id)}">حذف من السجل</button>`;
    }

    /* تنبيه إن اختلفت أسعار الطلب عن أسعار المحل الحالية */
    function priceWarning(o) {
      if (o.status !== 'new') return '';
      const byId = new Map(state.products.map((p) => [p.id, p]));
      const items = Array.isArray(o.items) ? o.items : [];
      const sum = items.reduce((s, i) => s + i.price * i.qty, 0);
      const fee = o.fulfillment === 'delivery' && !o.freeDelivery ? state.settings.deliveryFeeFils : 0;
      const bad = sum !== o.subtotal || o.deliveryFee !== fee
        || items.some((i) => !byId.has(i.id) || byId.get(i.id).price !== i.price || !(i.qty > 0));
      return bad ? '<p class="notice notice--bad">انتبه: أسعار هذا الطلب لا تطابق الأسعار الحالية. راجعها قبل القبول.</p>' : '';
    }

    function ordersView() {
      const groups = [['new', 'جديدة'], ['active', 'قيد التنفيذ'], ['done', 'مكتملة'], ['cancelled', 'ملغاة']];
      const inGroup = (o, g) => (g === 'active' ? ['accepted', 'delivering'].includes(o.status) : o.status === g);
      const day = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: state.settings.timeZone }).format(ms);
      const today = state.orders.filter((o) => o.status === 'done' && day(o.createdAt) === day(Date.now()));
      const week = state.orders.filter((o) => o.status === 'done' && o.createdAt >= Date.now() - 7 * 86400000);
      const unpaid = state.orders.filter((o) => o.payment === 'cliq' && !o.paid && !['cancelled', 'done'].includes(o.status));
      const list = state.orders.filter((o) => inGroup(o, filter));
      return `
        <div class="toolbar">
          <h1>الطلبات</h1>
          <button type="button" class="btn btn--ghost btn--sm" data-act="sound">${sound ? 'التنبيه مفعّل' : 'فعّل صوت التنبيه'}</button>
        </div>
        <ul class="stats">
          <li><strong>${state.orders.filter((o) => o.status === 'new').length}</strong><span>طلبات جديدة</span></li>
          <li><strong>${today.length}</strong><span>مكتملة من طلبات اليوم</span></li>
          <li><strong>${U.formatMoney(today.reduce((s, o) => s + o.total, 0))}</strong><span>مجموعها</span></li>
          <li><strong>${state.orders.filter((o) => ['accepted', 'delivering'].includes(o.status)).length}</strong><span>قيد التنفيذ</span></li>
          <li><strong>${U.formatMoney(week.reduce((s, o) => s + o.total, 0))}</strong><span>مبيعات آخر 7 أيام (${week.length} طلب)</span></li>
          <li><strong>${unpaid.length}</strong><span>CliQ بانتظار تأكيد التحويل</span></li>
        </ul>
        <div class="chips">${groups.map(([g, label]) => `<button type="button" data-act="filter" data-value="${g}"${g === filter ? ' aria-current="true"' : ''}>${label} (${state.orders.filter((o) => inGroup(o, g)).length})</button>`).join('')}</div>
        <div class="orders">${list.length ? list.map((o) => `<div>${priceWarning(o)}${DK.staff.orderCard(o, orderActions(o))}</div>`).join('') : '<div class="blank"><p>لا توجد طلبات في هذه القائمة.</p></div>'}</div>`;
    }

    /* ---------- المحادثات (شات الزبائن) ---------- */
    let openChat = '';       // uid المحادثة المفتوحة
    let offThread = null;
    let threadMsgs = [];
    let threadLoaded = false;
    let readingChat = false;
    const contacts = new Map(); // uid -> {name, identifier} لزبائن فتحنا لهم شات من بطاقة الطلب قبل أن يكتبوا
    const QUICK_REPLIES = ['أنا على الباب 🚪', 'أنا بالطريق إلك 🛵', 'ممكن توصفلي مكانك أكثر؟', 'طلبك جاهز'];
    const chatTitle = (c) => c.name || c.identifier || 'زبون';
    const chatUnread = () => state.chats.filter((c) => c.adminUnread).length;

    function paintThread() {
      const box = document.getElementById('thread');
      if (!box) return;
      const nearEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 120 || !box.dataset.ready;
      box.dataset.ready = '1';
      const c = state.chats.find((x) => x.id === openChat);
      box.innerHTML = !threadLoaded ? '<p class="chat__empty">جارٍ التحميل…</p>'
        : threadMsgs.length ? `<div class="chat__msgs">${DK.chatUi.bubbles(threadMsgs, 'admin', { otherUnread: !!(c && c.userUnread) })}</div>` : '<p class="chat__empty">لا توجد رسائل.</p>';
      DK.chatUi.restore();
      if (nearEnd) box.scrollTop = box.scrollHeight;
    }

    /* قراءة المحادثة المفتوحة = تصفير علامة «غير مقروء» */
    function markThreadRead() {
      const c = state.chats.find((x) => x.id === openChat);
      if (!c || !c.adminUnread || document.hidden || readingChat) return;
      readingChat = true;
      Promise.resolve(store.chat.markRead(openChat, 'admin')).catch((e) => console.error(e)).finally(() => { readingChat = false; });
    }

    function closeThread() {
      DK.chatUi.stopAudio();
      if (offThread) offThread();
      offThread = null;
      openChat = '';
      threadMsgs = [];
      threadLoaded = false;
    }

    function openThread(uid) {
      closeThread();
      openChat = uid;
      offThread = store.chat.watchMessages(uid, (list) => {
        threadMsgs = list;
        threadLoaded = true;
        paintThread();
        markThreadRead();
      }, () => { threadLoaded = true; DK.ui.toast('تعذّر تحميل الرسائل.'); paintThread(); });
      draw();
      window.scrollTo(0, 0);
    }

    function chatsView() {
      if (!store.chat) return '<div class="toolbar"><h1>المحادثات</h1></div><p class="notice">الشات يعمل مع Firebase فقط (وليس في الوضع التجريبي).</p>';
      if (openChat) return threadView();
      const list = state.chats;
      return `
        <div class="toolbar"><h1>المحادثات <span class="count">${list.length}</span></h1></div>
        <p class="muted">رسائل الزبائن من «شات مع الإدارة». اضغط محادثة لتقرأها وترد.</p>
        ${list.length ? `<div class="convs">${list.map((c) => `
          <button type="button" class="conv${c.adminUnread ? ' is-unread' : ''}" data-act="chat-open" data-id="${esc(c.id)}">
            <span class="conv__top"><strong dir="auto">${esc(chatTitle(c))}</strong><time>${esc(U.formatDateTime(c.lastAt))}</time></span>
            ${c.name ? `<span class="conv__id" dir="auto">${esc(c.identifier)}</span>` : ''}
            <span class="conv__last" dir="auto">${c.lastFrom === 'admin' ? 'أنت: ' : ''}${esc(c.lastMessage)}</span>
          </button>`).join('')}</div>` : '<div class="blank"><p>لا توجد محادثات بعد.</p></div>'}`;
    }

    function threadView() {
      const c = state.chats.find((x) => x.id === openChat) || { id: openChat, name: '', identifier: '', ...contacts.get(openChat) };
      const phone = DK.order.normalizePhone(c.identifier);
      return `
        <div class="toolbar">
          <button type="button" class="btn btn--ghost btn--sm" data-act="chat-back">← المحادثات</button>
          ${DK.call && DK.call.supported() ? `<button type="button" class="btn btn--accent btn--sm callstart" data-call-start data-call-uid="${esc(c.id)}" data-call-name="${esc(chatTitle(c))}">${DK.call.icons.phone}<span>مكالمة صوتية</span></button>` : ''}
          ${state.chats.some((x) => x.id === c.id) ? `<button type="button" class="btn btn--danger btn--sm" data-act="chat-delete" data-id="${esc(c.id)}">حذف المحادثة</button>` : ''}
        </div>
        <h1 dir="auto">${esc(chatTitle(c))}</h1>
        ${c.name ? `<p class="muted" dir="auto">${esc(c.identifier)}</p>` : ''}
        ${phone ? `<div class="order__contact"><a class="btn btn--ghost" href="tel:${phone}">اتصال</a><a class="btn btn--ghost" href="https://wa.me/${DK.order.intlPhone(phone)}" target="_blank" rel="noopener">واتساب</a></div>` : ''}
        <div class="thread" id="thread" role="log" aria-live="polite"></div>
        <div class="chat__foot chat__foot--admin" data-thread-foot>
          <div class="chat__quick">${QUICK_REPLIES.map((q) => `<button type="button" class="chat__chip" data-quick-send="${esc(q)}">${esc(q)}</button>`).join('')}</div>
          ${DK.chatUi.composer({ id: 'reply-form', placeholder: 'اكتب ردك…', label: 'ردك' })}
        </div>`;
    }

    /* شريط الرد (نص أو صوت) يُربط بعد كل رسم للصفحة */
    function bindReply() {
      const form = document.getElementById('reply-form');
      if (!form || !openChat) return;
      const uid = openChat;
      DK.chatUi.source = (mid) => store.chat.getAudio(uid, mid);
      const send = async (message) => {
        const exists = state.chats.some((x) => x.id === uid);
        const ok = await run(() => store.chat.sendAsAdmin(uid, message, { ...contacts.get(uid), exists }));
        if (!ok) throw new Error('send failed');
      };
      form.closest('[data-thread-foot]').querySelector('.chat__quick').addEventListener('click', (e) => {
        const b = e.target.closest('[data-quick-send]');
        if (b) send({ text: b.dataset.quickSend }).catch(() => {});
      });
      DK.chatUi.bindComposer(form, { sendText: (text) => send({ text }), sendVoice: (voice) => send({ voice }) });
    }

    /* تنبيه عند وصول رسالة جديدة من زبون: صوت + رسالة + إشعار نظام إن كانت الصفحة بالخلفية */
    async function chatAlert(c) {
      DK.staff.beep();
      DK.ui.toast(`رسالة جديدة من ${chatTitle(c)}`);
      if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
      const options = { body: c.lastMessage, icon: 'assets/icons/icon-192.png', tag: 'dk-chat', renotify: true, data: { url: './admin.html' } };
      try {
        const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
        if (reg && reg.showNotification) await reg.showNotification('رسالة جديدة', options);
        else new Notification('رسالة جديدة', options);
      } catch (err) { console.warn('chat notice', err); }
    }

    /* ---------- المنتجات ---------- */
    function productRows() {
      const words = U.normalizeArabic(search);
      const list = state.products.filter((p) => (!catFilter || p.categoryId === catFilter)
        && (!words || U.normalizeArabic(p.name).includes(words)));
      if (!list.length) return '<div class="blank"><p>لا توجد منتجات. اضغط «أضف منتجاً».</p></div>';
      return `<ul class="rows">${list.map((p) => `
        <li class="${p.available ? '' : 'row--off'}" data-pid="${esc(p.id)}">
          <div class="rows__img" data-act="pick-image" data-id="${esc(p.id)}" title="اضغط أو أفلت صورة هنا لتغيير صورة المنتج" role="button" tabindex="0" aria-label="تغيير صورة ${esc(p.name)}">${DK.ui.productImage(p, state.categories)}</div>
          <div class="rows__text">
            <strong>${esc(p.name)}</strong>
            <span>${esc((state.categories.find((c) => c.id === p.categoryId) || {}).name || 'بدون قسم')}${p.unit ? ` · ${esc(p.unit)}` : ''}</span>
          </div>
          <form class="quickprice" data-form="price" data-id="${esc(p.id)}">
            <label>السعر (د.أ)<input name="price" inputmode="decimal" dir="ltr" value="${(p.price / 1000).toFixed(p.price % 10 ? 3 : 2)}"></label>
            <button type="submit" class="btn btn--ghost btn--sm">حفظ</button>
          </form>
          <div class="rows__actions">
            <button type="button" class="btn btn--sm ${p.available ? 'btn--ghost' : 'btn--accent'}" data-act="toggle" data-id="${esc(p.id)}">${p.available ? 'متوفر ✓' : 'غير متوفر'}</button>
            <button type="button" class="btn btn--sm btn--ghost" data-act="edit-product" data-id="${esc(p.id)}">تعديل</button>
            <button type="button" class="btn btn--sm btn--danger" data-act="delete-product" data-id="${esc(p.id)}">حذف</button>
          </div>
        </li>`).join('')}</ul>`;
    }

    function productsView() {
      return `
        <div class="toolbar">
          <h1>المنتجات <span class="count">${state.products.length}</span></h1>
          <div class="actions">
            <button type="button" class="btn btn--ghost" data-act="bulk">إضافة دفعة</button>
            <button type="button" class="btn btn--accent" data-act="edit-product">+ أضف منتجاً</button>
          </div>
        </div>
        <ul class="stats">
          <li><strong>${state.products.filter((p) => p.available).length}</strong><span>متوفر للبيع</span></li>
          <li><strong>${state.products.filter((p) => !p.available).length}</strong><span>غير متوفر</span></li>
          <li><strong>${state.products.filter((p) => !p.image).length}</strong><span>بدون صورة</span></li>
        </ul>
        <div class="filters">
          <input type="search" id="psearch" placeholder="ابحث باسم المنتج" aria-label="ابحث باسم المنتج" value="${esc(search)}">
          <select id="pcat" aria-label="القسم">${options([['', 'كل الأقسام'], ...state.categories.map((c) => [c.id, c.name])], catFilter)}</select>
        </div>
        <p class="muted dnd-hint">لتغيير صورة منتج: اسحب الصورة من الكمبيوتر وأفلتها فوق المنتج، أو اضغط على صورته.</p>
        <input type="file" id="rowfile" accept="image/*" hidden>
        <div id="plist">${productRows()}</div>
        ${store.mode === 'demo' && !state.products.length ? '<button type="button" class="btn btn--ghost" data-act="demo">حمّل منتجات تجريبية</button>' : ''}`;
    }

    function openProduct(product) {
      const p = product || { name: '', unit: '', price: null, categoryId: catFilter || (state.categories[0] || {}).id, image: '', available: true };
      let image = p.image || '';
      let compressing = false;
      editor.innerHTML = `
        <form id="pform" novalidate>
          <h2>${product ? 'تعديل منتج' : 'منتج جديد'}</h2>
          <div class="picker">
            <div class="picker__preview" data-preview>${DK.ui.productImage(p, state.categories)}</div>
            <label class="btn btn--ghost btn--sm">اختر صورة<input type="file" accept="image/*" name="file" class="visually-hidden"></label>
            <span class="muted">أو اسحب صورة وأفلتها هنا</span>
            <button type="button" class="linkbtn" data-remove>إزالة الصورة</button>
          </div>
          <div class="field"><label for="p-name">اسم المنتج</label><input id="p-name" name="name" maxlength="80" value="${esc(p.name)}"></div>
          <div class="field"><label for="p-cat">القسم</label><select id="p-cat" name="categoryId">${options(state.categories.map((c) => [c.id, c.name]), p.categoryId)}</select></div>
          <div class="row">
            <div class="field"><label for="p-price">السعر بالدينار</label><input id="p-price" name="price" inputmode="decimal" dir="ltr" placeholder="0.25" value="${p.price === null ? '' : p.price / 1000}"></div>
            <div class="field"><label for="p-unit">الوحدة (اختياري)</label><input id="p-unit" name="unit" maxlength="30" placeholder="حبة، كيلو…" value="${esc(p.unit)}"></div>
          </div>
          <label class="check"><input type="checkbox" name="available"${p.available ? ' checked' : ''}><span>متوفر للبيع</span></label>
          <p class="error" role="alert"></p>
          <div class="actions"><button type="submit" class="btn btn--accent">حفظ</button><button type="button" class="btn btn--ghost" data-close>إلغاء</button></div>
        </form>`;
      const form = editor.querySelector('form');
      const error = form.querySelector('.error');
      const preview = form.querySelector('[data-preview]');
      const redraw = () => { preview.innerHTML = DK.ui.productImage({ image, categoryId: form.categoryId.value }, state.categories); };
      const takeFile = async (file) => {
        if (!file) return;
        compressing = true;
        error.textContent = 'جارٍ تجهيز الصورة…';
        try {
          image = await DK.ui.compressImage(file);
          error.textContent = '';
          redraw();
        } catch (err) {
          error.textContent = err.message;
        }
        compressing = false;
      };
      form.file.addEventListener('change', () => takeFile(form.file.files[0]));
      const picker = form.querySelector('.picker');
      ['dragenter', 'dragover'].forEach((t) => picker.addEventListener(t, (e) => { e.preventDefault(); picker.classList.add('is-drop'); }));
      ['dragleave', 'drop'].forEach((t) => picker.addEventListener(t, () => picker.classList.remove('is-drop')));
      picker.addEventListener('drop', (e) => { e.preventDefault(); takeFile(e.dataTransfer.files[0]); });
      form.querySelector('[data-remove]').addEventListener('click', () => { image = ''; form.file.value = ''; redraw(); });
      form.querySelector('[data-close]').addEventListener('click', () => editor.close());
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (compressing) return;
        const name = form.elements.name.value.trim();
        const price = U.parseDinars(form.price.value);
        if (!name) { error.textContent = 'اكتب اسم المنتج.'; return; }
        if (!price) { error.textContent = 'اكتب سعراً أكبر من صفر، مثل 0.25'; return; }
        if (!form.categoryId.value) { error.textContent = 'أضف قسماً أولاً.'; return; }
        const submit = form.querySelector('[type="submit"]');
        submit.disabled = true;
        const ok = await run(() => store.saveProduct({
          id: p.id || U.newId('p'), name, price, categoryId: form.categoryId.value, unit: form.unit.value.trim(),
          image, available: form.available.checked, createdAt: p.createdAt || Date.now(),
        }), 'تم حفظ المنتج');
        submit.disabled = false;
        if (ok) editor.close();
      });
      editor.showModal();
    }

    /* ---------- إضافة دفعة منتجات من نص ---------- */
    function openBulk() {
      editor.innerHTML = `
        <form id="bform" novalidate>
          <h2>إضافة دفعة منتجات</h2>
          <p class="muted">كل سطر منتج: <b>الاسم، السعر، القسم</b> (القسم اختياري). افصل بفاصلة أو بفاصلة عربية، أو الصق مباشرة من إكسل. مثال: <span dir="ltr">شيبس كبير، 0.5، سكاكر</span></p>
          <div class="field"><label for="b-cat">القسم الافتراضي</label><select id="b-cat" name="cat">${options(state.categories.map((c) => [c.id, c.name]), catFilter || (state.categories[0] || {}).id)}</select></div>
          <div class="field"><label for="b-text">المنتجات</label><textarea id="b-text" name="text" rows="8" placeholder="اسم المنتج، 0.25"></textarea></div>
          <p class="notice" data-result hidden></p>
          <div class="actions"><button type="submit" class="btn btn--accent">أضف المنتجات</button><button type="button" class="btn btn--ghost" data-close>إغلاق</button></div>
        </form>`;
      const form = editor.querySelector('form');
      const result = form.querySelector('[data-result]');
      form.querySelector('[data-close]').addEventListener('click', () => editor.close());
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const lines = form.text.value.split('\n').map((l) => l.trim()).filter(Boolean);
        if (!lines.length) { result.hidden = false; result.textContent = 'اكتب منتجاً واحداً على الأقل.'; return; }
        if (lines.length > 200) { result.hidden = false; result.textContent = 'الحد الأقصى 200 سطر في المرة الواحدة.'; return; }
        const seen = new Set(state.products.map((p) => U.normalizeArabic(p.name)));
        const byName = new Map(state.categories.map((c) => [U.normalizeArabic(c.name), c.id]));
        const bad = [];
        const dup = [];
        const toAdd = [];
        lines.forEach((line, i) => {
          const [name = '', priceText = '', catText = ''] = line.split(/[،,\t]/).map((x) => x.trim());
          const price = U.parseDinars(priceText);
          if (!name || name.length > 80 || !price) { bad.push(i + 1); return; }
          const key = U.normalizeArabic(name);
          if (seen.has(key)) { dup.push(i + 1); return; }
          seen.add(key);
          toAdd.push({
            id: U.newId('p'), name, price, unit: '', image: '', available: true,
            categoryId: byName.get(U.normalizeArabic(catText)) || form.cat.value, createdAt: Date.now() + toAdd.length,
          });
        });
        const submit = form.querySelector('[type="submit"]');
        submit.disabled = true;
        let added = 0;
        try {
          for (const p of toAdd) { await store.saveProduct(p); added += 1; result.hidden = false; result.textContent = `جارٍ الإضافة… ${added} من ${toAdd.length}`; }
        } catch (err) {
          console.error(err);
          bad.push('(توقف الحفظ، تأكد من الإنترنت والصلاحيات)');
        }
        submit.disabled = false;
        result.hidden = false;
        result.innerHTML = `تمت إضافة <b>${added}</b> منتج.`
          + (dup.length ? `<br>مكرر (موجود بنفس الاسم) في الأسطر: ${dup.join('، ')}` : '')
          + (bad.length ? `<br>غير مفهوم في الأسطر: ${esc(bad.join('، '))}` : '');
        if (added && !dup.length && !bad.length) form.text.value = '';
      });
      editor.showModal();
    }

    /* ---------- طلبات التوفير (منتجات غير متوفرة طلبها الزبائن) ---------- */
    function requestGroups() {
      const map = new Map();
      state.requests.forEach((r) => {
        const g = map.get(r.productId) || { productId: r.productId, name: r.name, unit: r.unit, count: 0, last: 0 };
        g.count += 1;
        g.last = Math.max(g.last, r.createdAt);
        map.set(r.productId, g);
      });
      return [...map.values()].sort((a, b) => b.last - a.last);
    }

    function requestsView() {
      const groups = requestGroups();
      return `
        <div class="toolbar"><h1>طلبات التوفير <span class="count">${groups.length}</span></h1></div>
        <p class="muted">منتجات غير متوفرة ضغط الزبائن عليها «وفّره بأقرب وقت». وفّرها ثم اضغط «رجّعه متوفر»، أو احذف الطلب.</p>
        ${groups.length ? `<ul class="rows">${groups.map((g) => {
          const p = state.products.find((x) => x.id === g.productId);
          return `
          <li>
            <div class="rows__text">
              <strong>${esc(g.name)}</strong>
              <span>${g.count} ${g.count === 1 ? 'زبون طلبه' : 'زبائن طلبوه'}${g.unit ? ` · ${esc(g.unit)}` : ''} · آخر طلب ${esc(U.formatDateTime(g.last))}${p ? '' : ' · المنتج محذوف'}</span>
            </div>
            <div class="rows__actions">
              ${p && !p.available ? `<button type="button" class="btn btn--sm btn--accent" data-act="req-available" data-id="${esc(g.productId)}">رجّعه متوفر</button>` : ''}
              <button type="button" class="btn btn--sm btn--ghost" data-act="req-clear" data-id="${esc(g.productId)}">احذف الطلب</button>
            </div>
          </li>`;
        }).join('')}</ul>` : '<div class="blank"><p>لا توجد طلبات توفير حالياً.</p></div>'}`;
    }

    /* ---------- الأقسام ---------- */
    function categoriesView() {
      return `
        <div class="toolbar"><h1>الأقسام</h1><button type="button" class="btn btn--accent" data-act="edit-category">+ أضف قسماً</button></div>
        <ul class="rows">${state.categories.map((c) => `
          <li>
            <div class="rows__img"><span class="noimg">${DK.icons[c.icon] || DK.icons.basket}</span></div>
            <div class="rows__text"><strong>${esc(c.name)}</strong><span>${state.products.filter((p) => p.categoryId === c.id).length} منتج · الترتيب ${Number(c.order)}</span></div>
            <div class="rows__actions">
              <button type="button" class="btn btn--sm btn--ghost" data-act="edit-category" data-id="${esc(c.id)}">تعديل</button>
              <button type="button" class="btn btn--sm btn--danger" data-act="delete-category" data-id="${esc(c.id)}">حذف</button>
            </div>
          </li>`).join('')}</ul>`;
    }

    function openCategory(category) {
      const c = category || { name: '', hint: '', icon: 'basket', order: state.categories.length + 1 };
      editor.innerHTML = `
        <form id="cform" novalidate>
          <h2>${category ? 'تعديل قسم' : 'قسم جديد'}</h2>
          <div class="field"><label for="c-name">اسم القسم</label><input id="c-name" name="name" maxlength="40" value="${esc(c.name)}"></div>
          <div class="field"><label for="c-hint">وصف قصير</label><input id="c-hint" name="hint" maxlength="60" value="${esc(c.hint)}"></div>
          <div class="row">
            <div class="field"><label for="c-icon">الأيقونة</label><select id="c-icon" name="icon">${options(Object.entries(ICONS), c.icon)}</select></div>
            <div class="field"><label for="c-order">الترتيب</label><input id="c-order" name="order" type="number" min="1" value="${Number(c.order)}"></div>
          </div>
          <p class="error" role="alert"></p>
          <div class="actions"><button type="submit" class="btn btn--accent">حفظ</button><button type="button" class="btn btn--ghost" data-close>إلغاء</button></div>
        </form>`;
      const form = editor.querySelector('form');
      form.querySelector('[data-close]').addEventListener('click', () => editor.close());
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const name = form.elements.name.value.trim();
        if (!name) { form.querySelector('.error').textContent = 'اكتب اسم القسم.'; return; }
        const ok = await run(() => store.saveCategory({
          id: c.id || U.newId('c'), name, hint: form.hint.value.trim(), icon: form.icon.value, order: Number(form.order.value) || 1,
        }), 'تم حفظ القسم');
        if (ok) editor.close();
      });
      editor.showModal();
    }

    /* ---------- الإعدادات ---------- */
    function settingsView() {
      const s = state.settings;
      const z = s.deliveryZone;
      const times = Array.from({ length: 49 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
      const text = (name, label, value, extra = '') =>
        `<div class="field"><label for="s-${name}">${label}</label><input id="s-${name}" name="${name}" value="${esc(value ?? '')}" ${extra}></div>`;
      return `
        <h1>الإعدادات</h1>
        <form data-form="settings" novalidate>
          <fieldset><legend>استقبال الطلبات</legend>
            <label class="check"><input type="checkbox" name="acceptingOrders"${s.acceptingOrders ? ' checked' : ''}><span>الدكان يستقبل الطلبات</span></label>
            <label class="check"><input type="checkbox" name="preorderEnabled"${s.preorderEnabled ? ' checked' : ''}><span>السماح بالطلب المسبق</span></label>
            ${text('announcement', 'إعلان يظهر للزوار (اختياري)', s.announcement, 'maxlength="150"')}
          </fieldset>
          <fieldset><legend>الدوام والتوصيل</legend>
            <div class="row">
              <div class="field"><label for="s-open">يفتح</label><select id="s-open" name="open" dir="ltr">${options(times.slice(0, 48).map((t) => [t, t]), s.hours.open)}</select></div>
              <div class="field"><label for="s-close">يغلق</label><select id="s-close" name="close" dir="ltr">${options(times.slice(1).map((t) => [t, t]), s.hours.close)}</select></div>
            </div>
            ${text('fee', 'أجرة التوصيل بالدينار', s.deliveryFeeFils / 1000, 'inputmode="decimal" dir="ltr"')}
            ${text('shopAddress', 'عنوان المحل', s.shopAddress, 'maxlength="150"')}
            ${text('mapUrl', 'رابط موقع المحل على خرائط جوجل (اختياري)', s.mapUrl, 'dir="ltr" placeholder="https://maps.app.goo.gl/..."')}
            ${text('minOrder', 'الحد الأدنى للطلب بالدينار (0 = بدون حد)', (s.minOrderFils || 0) / 1000, 'inputmode="decimal" dir="ltr"')}
          </fieldset>
          <fieldset><legend>واتساب والدفع</legend>
            ${text('whatsappNumber', 'رقم واتساب المحل', s.whatsappNumber, 'type="tel" dir="ltr" placeholder="07XXXXXXXX"')}
            ${text('alias', 'الاسم المستعار CliQ', s.cliq.alias, 'dir="ltr" maxlength="40"')}
            ${text('holderName', 'اسم صاحب الحساب', s.cliq.holderName, 'maxlength="60"')}
          </fieldset>
          <fieldset><legend>حدود التوصيل (اختياري)</legend>
            <p class="muted">قف في مكان المحل واضغط الزر، ثم حدّد نصف القطر. عندها يُرفض أي موقع GPS خارج الدائرة.</p>
            <button type="button" class="btn btn--ghost" data-act="center">استخدم موقعي كمركز</button>
            <div class="row">
              ${text('lat', 'خط العرض', z.lat, 'dir="ltr" inputmode="decimal"')}
              ${text('lng', 'خط الطول', z.lng, 'dir="ltr" inputmode="decimal"')}
            </div>
            ${text('radius', 'نصف القطر بالمتر', z.radiusM, 'dir="ltr" inputmode="numeric"')}
          </fieldset>
          <p class="error" role="alert"></p>
          <button type="submit" class="btn btn--accent btn--block btn--lg">احفظ الإعدادات</button>
        </form>
        <fieldset><legend>نسخة احتياطية</legend>
          <p class="muted">تشمل المنتجات والأقسام والإعدادات، دون الطلبات. استخدمها لنقل المنتجات من الوضع التجريبي.</p>
          <div class="actions">
            <button type="button" class="btn btn--ghost" data-act="export">تنزيل نسخة</button>
            <button type="button" class="btn btn--ghost" data-act="csv-products">تصدير المنتجات (إكسل)</button>
            <button type="button" class="btn btn--ghost" data-act="csv-orders">تصدير الطلبات (إكسل)</button>
            <label class="btn btn--ghost">استيراد نسخة<input type="file" id="import" accept="application/json,.json" class="visually-hidden"></label>
          </div>
        </fieldset>`;
    }

    async function saveSettings(form) {
      const error = form.querySelector('.error');
      const v = (n) => U.toLatinDigits(form.elements[n].value).trim();
      const fee = U.parseDinars(v('fee'));
      const minOrder = U.parseDinars(v('minOrder') || '0');
      const mapUrl = form.mapUrl.value.trim();
      const phone = v('whatsappNumber');
      const lat = v('lat') === '' ? null : Number(v('lat'));
      const lng = v('lng') === '' ? null : Number(v('lng'));
      const radius = Number(v('radius'));
      let message = '';
      if (fee === null) message = 'أجرة التوصيل غير صحيحة.';
      else if (minOrder === null) message = 'الحد الأدنى للطلب غير صحيح.';
      else if (mapUrl && !/^https:\/\/[^\s"'<>]+$/.test(mapUrl)) message = 'رابط الخريطة يجب أن يبدأ بـ https://';
      else if (phone && !DK.order.normalizePhone(phone)) message = 'رقم الواتساب غير صحيح.';
      else if (v('open') === v('close')) message = 'وقت الفتح يساوي وقت الإغلاق.';
      else if ((lat === null) !== (lng === null) || (lat !== null && !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180))) message = 'إحداثيات الموقع غير صحيحة.';
      else if (!(radius >= 50 && radius <= 20000)) message = 'نصف القطر بين 50 و20000 متر.';
      error.textContent = message;
      if (message) return;
      const ok = await run(() => store.saveSettings({
        acceptingOrders: form.acceptingOrders.checked,
        preorderEnabled: form.preorderEnabled.checked,
        announcement: form.announcement.value.trim(),
        hours: { open: v('open'), close: v('close') },
        deliveryFeeFils: fee,
        shopAddress: form.shopAddress.value.trim(),
        mapUrl,
        minOrderFils: minOrder,
        whatsappNumber: phone,
        cliq: { alias: form.alias.value.trim(), holderName: form.holderName.value.trim() },
        deliveryZone: { lat, lng, radiusM: radius },
        brandRev: DK.config.brandRev,
      }), 'تم حفظ الإعدادات');
      if (ok) dirty = false;
    }

    /* CSV يفتحه إكسل بالعربية (BOM). النص الذي يبدأ برمز معادلة يُحيَّد حمايةً من حقن المعادلات */
    function downloadCsv(name, rows) {
      const cell = (v) => {
        let t = String(v ?? '');
        if (typeof v === 'string' && /^[=+\-@\t\r]/.test(t)) t = `'${t}`;
        return `"${t.replace(/"/g, '""')}"`;
      };
      const text = `\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }

    function exportProductsCsv() {
      const cat = (id) => (state.categories.find((c) => c.id === id) || {}).name || '';
      downloadCsv('almutasim-products.csv', [
        ['الاسم', 'السعر (د.أ)', 'القسم', 'الوحدة', 'الحالة'],
        ...state.products.map((p) => [p.name, p.price / 1000, cat(p.categoryId), p.unit || '', p.available ? 'متوفر' : 'غير متوفر']),
      ]);
    }

    function exportOrdersCsv() {
      const fmt = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: state.settings.timeZone, dateStyle: 'short', timeStyle: 'short', hour12: false }).format(ms);
      downloadCsv('almutasim-orders.csv', [
        ['رقم الطلب', 'التاريخ', 'الحالة', 'الاستلام', 'الدفع', 'تأكيد التحويل', 'الاسم', 'الهاتف', 'العنوان', 'الأصناف', 'المنتجات (د.أ)', 'التوصيل (د.أ)', 'المجموع (د.أ)'],
        ...state.orders.map((o) => [
          o.number, fmt(o.createdAt), DK.order.STATUS[o.status] || o.status,
          o.fulfillment === 'delivery' ? 'توصيل' : 'من المحل', o.payment === 'cliq' ? 'CliQ' : 'نقداً',
          o.payment === 'cliq' ? (o.paid ? 'نعم' : 'لا') : '',
          (o.customer || {}).name, (o.customer || {}).phone, (o.customer || {}).address || '',
          (o.items || []).map((i) => `${i.name} × ${i.qty}`).join(' | '),
          o.subtotal / 1000, o.deliveryFee / 1000, o.total / 1000,
        ]),
      ]);
    }

    function exportData() {
      const data = { app: 'almutasim', version: 1, categories: state.categories, products: state.products, settings: state.settings };
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
      a.download = 'almutasim-backup.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }

    async function importData(file) {
      await run(async () => {
        let data;
        try { data = JSON.parse(await file.text()); } catch (_) { throw new Error('الملف ليس نسخة صالحة.'); }
        if (!['almutasim','dukkan-alkhal'].includes(data.app) || !Array.isArray(data.products) || !Array.isArray(data.categories)) throw new Error('الملف ليس نسخة صالحة.');
        if (!window.confirm(`استيراد ${data.products.length} منتجاً؟ المنتجات ذات المعرّف نفسه تُستبدل.`)) return;
        const validId = (x) => typeof x.id === 'string' && /^[\w-]{1,60}$/.test(x.id) && typeof x.name === 'string';
        for (const c of data.categories.filter(validId)) {
          await store.saveCategory({ id: c.id, name: c.name, hint: String(c.hint || ''), icon: String(c.icon || 'basket'), order: Number(c.order) || 1 });
        }
        for (const p of data.products.filter((x) => validId(x) && Number.isInteger(x.price) && x.price > 0)) {
          await store.saveProduct({
            id: p.id, name: p.name, price: p.price, categoryId: String(p.categoryId || ''), unit: String(p.unit || ''),
            image: U.safeImage(p.image), available: p.available !== false, createdAt: Number(p.createdAt) || Date.now(),
          });
        }
        const { cliq, hours, deliveryZone, deliveryFeeFils, whatsappNumber, shopAddress, announcement, acceptingOrders, preorderEnabled, mapUrl, minOrderFils } = DK.mergeSettings(data.settings);
        await store.saveSettings({ cliq, hours, deliveryZone, deliveryFeeFils, whatsappNumber, shopAddress, announcement, acceptingOrders, preorderEnabled, mapUrl, minOrderFils, brandRev: DK.config.brandRev });
        dirty = false;
        DK.ui.toast('تم الاستيراد');
      });
    }

    /* ---------- الرسم والأحداث ---------- */
    const views = { orders: ordersView, chats: chatsView, products: productsView, categories: categoriesView, requests: requestsView, settings: settingsView };

    function drawTabs() {
      const fresh = state.orders.filter((o) => o.status === 'new').length;
      const asked = requestGroups().length;
      const talk = chatUnread();
      tabs.hidden = false;
      tabs.innerHTML = TABS.map(([id, label, icon]) => {
        const n = id === 'orders' ? fresh : id === 'requests' ? asked : id === 'chats' ? talk : 0;
        return `
        <button type="button" data-tab="${id}"${id === tab ? ' aria-current="page"' : ''}>
          <span class="ico">${DK.icons[icon]}</span>${label}${n ? `<b class="count">${n}</b>` : ''}
        </button>`;
      }).join('');
      document.title = `${fresh + talk ? `(${fresh + talk}) ` : ''}إدارة البقالة | أسواق المعتصم`;
    }

    function draw() {
      const y = window.scrollY;
      main.innerHTML = views[tab]();
      drawTabs();
      if (tab === 'chats' && openChat) { paintThread(); bindReply(); }
      window.scrollTo(0, y);
    }

    /* عند وصول بيانات جديدة لا نمسح ما يكتبه المدير */
    function update(affected) {
      drawTabs();
      // محادثة مفتوحة: رسائلها تُرسم لوحدها، وإعادة رسم الصفحة قد تمسح ردّاً لم يُرسل بعد
      if (tab === 'chats' && openChat) return;
      if (!affected.includes(tab) || (tab === 'settings' && dirty)) return;
      const a = document.activeElement;
      if (a && main.contains(a) && a.matches('input:not([type="checkbox"]), textarea, select')) {
        if (a.id === 'psearch') document.getElementById('plist').innerHTML = productRows();
        return;
      }
      draw();
    }

    tabs.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      tab = b.dataset.tab;
      closeThread();
      dirty = false;
      draw();
      window.scrollTo(0, 0);
    });

    main.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const { act, id } = b.dataset;
      const product = state.products.find((p) => p.id === id);
      const category = state.categories.find((c) => c.id === id);
      if (act === 'filter') { filter = b.dataset.value; draw(); }
      if (act === 'chat-open') openThread(id);
      if (act === 'chat-order') {
        // فتح محادثة مع صاحب الطلب (حتى لو لم يراسلنا من قبل)
        const { uid, name, phone } = b.dataset;
        contacts.set(uid, { name, identifier: phone || 'زبون' });
        tab = 'chats';
        dirty = false;
        openThread(uid);
      }
      if (act === 'chat-back') { closeThread(); draw(); }
      if (act === 'chat-delete' && window.confirm('حذف هذه المحادثة وكل رسائلها نهائياً؟')) {
        b.disabled = true;
        const ok = await run(() => store.chat.deleteChat(id), 'حُذفت المحادثة');
        b.disabled = false;
        if (ok) { closeThread(); draw(); }
      }
      if (act === 'sound') { sound = DK.staff.enableSound(); draw(); }
      if (act === 'status') {
        if (b.dataset.next === 'cancelled' && !window.confirm('إلغاء هذا الطلب؟')) return;
        b.disabled = true;
        await run(() => store.setOrderStatus(id, b.dataset.next), `الطلب الآن: ${DK.order.STATUS[b.dataset.next]}`);
        b.disabled = false;
      }
      if (act === 'delete-order' && window.confirm('حذف الطلب نهائياً؟')) await run(() => store.deleteOrder(id), 'حُذف الطلب');
      if (act === 'edit-product') openProduct(product);
      if (act === 'bulk') openBulk();
      if (act === 'paid') {
        b.disabled = true;
        await run(() => store.setOrderPaid(id, b.dataset.value === '1'), b.dataset.value === '1' ? 'تم تأكيد وصول التحويل' : 'أُلغي تأكيد التحويل');
        b.disabled = false;
      }
      if (act === 'req-clear' && window.confirm('حذف طلبات هذا المنتج؟')) await run(() => store.deleteRequests(id), 'حُذف الطلب');
      if (act === 'req-available' && product) {
        await run(async () => {
          await store.saveProduct({ ...product, available: true });
          await store.deleteRequests(id);
        }, `«${product.name}» صار متوفراً`);
      }
      if (act === 'toggle' && product) await run(() => store.saveProduct({ ...product, available: !product.available }));
      if (act === 'delete-product' && product && window.confirm(`حذف «${product.name}»؟`)) await run(() => store.deleteProduct(id), 'حُذف المنتج');
      if (act === 'edit-category') openCategory(category);
      if (act === 'delete-category' && category) {
        if (state.products.some((p) => p.categoryId === id)) DK.ui.toast('انقل منتجات هذا القسم أو احذفها أولاً.');
        else if (state.categories.length === 1) DK.ui.toast('يجب أن يبقى قسم واحد على الأقل.');
        else if (window.confirm(`حذف قسم «${category.name}»؟`)) await run(() => store.deleteCategory(id), 'حُذف القسم');
      }
      if (act === 'demo') await run(async () => { for (const p of DK.seed.demoProducts) await store.saveProduct(p); }, 'أضيفت منتجات تجريبية');
      if (act === 'center') {
        await run(async () => {
          const pos = await DK.ui.getPosition();
          const form = main.querySelector('[data-form="settings"]');
          form.lat.value = pos.lat;
          form.lng.value = pos.lng;
          dirty = true;
        }, 'تم تحديد المركز. اضغط حفظ.');
      }
      if (act === 'export') exportData();
      if (act === 'csv-products') exportProductsCsv();
      if (act === 'csv-orders') exportOrdersCsv();
    });

    main.addEventListener('submit', async (e) => {
      const form = e.target.closest('[data-form]');
      if (!form) return;
      e.preventDefault();
      if (form.dataset.form === 'settings') await saveSettings(form);
      if (form.dataset.form === 'price') {
        const product = state.products.find((p) => p.id === form.dataset.id);
        const price = U.parseDinars(form.price.value);
        if (!price) { DK.ui.toast('سعر غير صحيح.'); return; }
        document.activeElement.blur();
        if (product) await run(() => store.saveProduct({ ...product, price }), 'تم تغيير السعر');
      }
    });

    main.addEventListener('input', (e) => {
      if (e.target.id === 'psearch') { search = e.target.value; document.getElementById('plist').innerHTML = productRows(); }
      if (e.target.closest('[data-form="settings"]')) dirty = true;
    });
    main.addEventListener('change', (e) => {
      if (e.target.id === 'pcat') { catFilter = e.target.value; document.getElementById('plist').innerHTML = productRows(); }
      if (e.target.id === 'import' && e.target.files[0]) { importData(e.target.files[0]); e.target.value = ''; }
    });

    /* ---------- تغيير صورة منتج بالسحب والإفلات (أو بالضغط على الصورة) ---------- */
    async function setProductImage(id, file) {
      const product = state.products.find((x) => x.id === id);
      if (!product || !file) return;
      const row = main.querySelector(`.rows li[data-pid="${CSS.escape(id)}"]`);
      if (row) row.classList.add('is-busy');
      try {
        const image = await DK.ui.compressImage(file);
        await run(() => store.saveProduct({ ...product, image }), `تم تغيير صورة «${product.name}»`);
      } catch (err) {
        DK.ui.toast(/[؀-ۿ]/.test(err.message) ? err.message : 'تعذّر تجهيز الصورة.');
      }
      if (row) row.classList.remove('is-busy');
    }
    const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
    // منع المتصفح من فتح الصورة إن أُفلتت خارج المنتج
    window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    window.addEventListener('drop', (e) => { if (hasFiles(e) && !e.target.closest('.picker, .rows li')) e.preventDefault(); });
    main.addEventListener('dragover', (e) => {
      const row = hasFiles(e) && e.target.closest('.rows li[data-pid]');
      if (!row) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      main.querySelectorAll('.rows li.is-drop').forEach((x) => { if (x !== row) x.classList.remove('is-drop'); });
      row.classList.add('is-drop');
    });
    main.addEventListener('dragleave', (e) => {
      const row = e.target.closest && e.target.closest('.rows li[data-pid]');
      if (row && !row.contains(e.relatedTarget)) row.classList.remove('is-drop');
    });
    main.addEventListener('drop', (e) => {
      const row = hasFiles(e) && e.target.closest('.rows li[data-pid]');
      if (!row) return;
      e.preventDefault();
      row.classList.remove('is-drop');
      const file = e.dataTransfer.files[0];
      if (!file) { DK.ui.toast('اسحب ملف صورة من الجهاز.'); return; }
      setProductImage(row.dataset.pid, file);
    });
    let pickId = '';
    main.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act="pick-image"]');
      if (!b) return;
      pickId = b.dataset.id;
      const input = document.getElementById('rowfile');
      input.value = '';
      input.click();
    });
    main.addEventListener('keydown', (e) => {
      const b = e.target.closest && e.target.closest('[data-act="pick-image"]');
      if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); b.click(); }
    });
    main.addEventListener('change', (e) => {
      if (e.target.id === 'rowfile' && e.target.files[0]) setProductImage(pickId, e.target.files[0]);
    });

    const failed = () => DK.ui.toast('تعذّر تحميل البيانات. تأكد من الإنترنت والصلاحيات.');
    draw();
    store.watchSettings((s) => { state.settings = DK.mergeSettings(s); update(['settings', 'orders']); }, failed);
    store.watchCategories(async (list) => {
      // أول تشغيل على قاعدة فارغة: نحفظ الأقسام الأساسية
      if (!list.length && !seeded) {
        seeded = true;
        await run(async () => { for (const c of DK.seed.categories) await store.saveCategory(c); });
        return;
      }
      state.categories = list;
      update(['categories', 'products']);
    }, failed);
    store.watchProducts((list) => { state.products = list; DK.staff.setProducts(list); update(['products', 'categories', 'orders']); }, failed);
    store.watchOrders('admin', (list) => {
      state.orders = list;
      DK.alert.sync(list.filter((o) => o.status === 'new'));
      update(['orders']);
    }, failed);
    if (store.call) {
      DK.call.init({
        role: 'admin',
        store,
        myName: () => 'أسواق المعتصم',
        nameOf: (uid) => { const c = state.chats.find((x) => x.id === uid); return c ? chatTitle(c) : (contacts.get(uid) || {}).name || ''; },
        log: (uid, text) => store.chat.sendAsAdmin(uid, { text }, { ...contacts.get(uid), exists: state.chats.some((x) => x.id === uid) }),
      });
    }
    if (store.chat) {
      let known = null; // معرّف المحادثة -> وقت آخر رسالة شوهدت (أول تحميل لا يُنبّه)
      let warned = false;
      store.chat.watchChats((list) => {
        const fresh = known ? list.filter((c) => c.lastFrom === 'user' && c.adminUnread && !(known.get(c.id) >= c.lastAt)
          && !(c.id === openChat && !document.hidden)) : [];
        known = new Map(list.map((c) => [c.id, c.lastAt]));
        state.chats = list;
        if (fresh.length) chatAlert(fresh[0]);
        update(['chats']);
        if (openChat) paintThread(); // علامات القراءة تتغير مع حالة المحادثة
        markThreadRead();
      }, () => {
        if (!warned) { warned = true; DK.ui.toast('تعذّر تحميل المحادثات. انشر قواعد Firestore الجديدة (firestore.rules).'); }
      });
    }
    store.watchRequests((list) => {
      state.requests = list;
      if (detectRequest(list, () => true)) { DK.staff.beep(); DK.ui.toast('زبون طلب منتجاً غير متوفر'); }
      update(['requests']);
    }, failed);
  });
})(window.DK);
