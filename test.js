/* اختبارات المنطق دون أي مكتبات: node tests/test.js */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const nodeCrypto = require('crypto');

global.window = global;
if (!global.crypto) global.crypto = nodeCrypto.webcrypto;
const memory = {};
global.localStorage = { getItem: (k) => (k in memory ? memory[k] : null), setItem: (k, v) => { memory[k] = String(v); } };
global.addEventListener = () => {};

const root = path.join(__dirname, '..');
['js/config.js', 'js/data/categories.js', 'js/data/demo-products.js', 'js/core/utils.js', 'js/core/hours.js',
  'js/core/order.js', 'js/ui/chat-ui.js', 'js/shop/account.js', 'js/core/store-local.js', 'js/core/data-store.js', 'js/core/router.js']
  .forEach((f) => require(path.join(root, f)));
const { DK } = global;
const U = DK.utils;
const O = DK.order;
const settings = DK.mergeSettings();
const date = (time) => new Date(`2026-01-15T${time}:00+03:00`);
const at = (time) => DK.hours.status(date(time)).isOpen;

(async () => {
  // الدوام
  assert.strictEqual(at('08:59'), false);
  assert.strictEqual(at('09:00'), true);
  assert.strictEqual(at('23:59'), true);
  assert.strictEqual(at('00:00'), false);
  assert.strictEqual(DK.hours.range(), 'من 9 صباحاً حتى 12 ليلاً');
  const overnight = { ...DK.config, hours: { open: '09:00', close: '02:00' } };
  assert.strictEqual(DK.hours.status(date('01:00'), overnight).isOpen, true);

  // المبالغ والنصوص
  assert.strictEqual(U.formatPiasters(250), '25 قرشاً');
  assert.strictEqual(U.formatMoney(1255), '1.255 د.أ');
  assert.strictEqual(U.parseDinars('٠٫٢٥'), 250);
  assert.strictEqual(U.parseDinars('1,5'), 1500);
  assert.strictEqual(U.parseDinars('-1'), null);
  assert.strictEqual(U.parseDinars('abc'), null);
  assert.strictEqual(U.normalizeArabic('أَرُزّ مصرية'), 'ارز مصريه');
  assert.strictEqual(U.safeImage('javascript:alert(1)'), '');
  assert.strictEqual(U.safeImage('data:image/jpeg;base64,AAAA'), 'data:image/jpeg;base64,AAAA');
  assert.strictEqual(U.escapeHtml('<b a="1">'), '&lt;b a=&quot;1&quot;&gt;');

  // الهاتف
  ['0791234567', '+962 79 123 4567', '00962791234567', '٠٧٩١٢٣٤٥٦٧'].forEach((p) => assert.strictEqual(O.normalizePhone(p), '0791234567'));
  assert.strictEqual(O.normalizePhone('12345'), null);

  // الطلب
  const products = DK.seed.demoProducts;
  const form = { name: 'أحمد', phone: '0791234567', address: 'قرب المسجد', fulfillment: 'delivery', inCamp: true, timing: 'now', payment: 'cash' };
  const cart = { 'demo-1': 2, missing: 1 };
  const ok = O.build(form, cart, products, settings, date('12:00'));
  assert.deepStrictEqual(ok.errors, {});
  assert.strictEqual(ok.order.subtotal, 1000);
  assert.strictEqual(ok.order.total, 1250);
  assert.strictEqual(O.build({ ...form, fulfillment: 'pickup' }, cart, products, settings, date('12:00')).order.total, 1000);
  assert.ok(O.build(form, cart, products, settings, date('03:00')).errors.time);
  assert.ok(O.build(form, {}, products, settings, date('12:00')).errors.form);
  assert.ok(O.build({ ...form, inCamp: false }, cart, products, settings, date('12:00')).errors.inCamp);
  assert.ok(O.build({ ...form, address: '' }, cart, products, settings, date('12:00')).errors.address);
  const later = O.build({ ...form, timing: 'later', day: '0', time: '10:00' }, cart, products, settings, date('03:00'));
  assert.strictEqual(later.order.timing.at, date('10:00').getTime());
  assert.ok(O.build({ ...form, timing: 'later', day: '0', time: '10:00' }, cart, products, settings, date('12:00')).errors.time);
  const zoned = DK.mergeSettings({ brandRev: DK.config.brandRev, deliveryZone: { lat: 31.7, lng: 35.8, radiusM: 500 } });
  assert.ok(O.build({ ...form, location: { lat: 31.75, lng: 35.8, accuracy: 20 } }, cart, products, zoned, date('12:00')).errors.location);
  assert.ok(O.build({ ...form, location: { lat: 31.701, lng: 35.8, accuracy: 20 } }, cart, products, zoned, date('12:00')).order);
  const text = O.message({ ...ok.order, number: '123456' }, settings);
  assert.ok(text.includes('123456') && text.includes('1.25 د.أ'));
  assert.ok(O.whatsappUrl('0791234567', 'x').startsWith('https://wa.me/962791234567?'));

  // التوصيل المجاني لأول طلب
  const freeOrder = O.build(form, cart, products, settings, date('12:00'), { freeDelivery: true });
  assert.strictEqual(freeOrder.order.deliveryFee, 0);
  assert.strictEqual(freeOrder.order.total, 1000);
  assert.strictEqual(freeOrder.order.freeDelivery, true);
  const freePickup = O.build({ ...form, fulfillment: 'pickup' }, cart, products, settings, date('12:00'), { freeDelivery: true });
  assert.strictEqual(freePickup.order.freeDelivery, undefined);
  assert.strictEqual(ok.order.freeDelivery, undefined);
  assert.ok(O.message({ ...freeOrder.order, number: '123456' }, settings).includes('مجاني'));

  // الحد الأدنى للطلب
  const minSettings = DK.mergeSettings({ minOrderFils: 2000 });
  assert.ok(O.build(form, cart, products, minSettings, date('12:00')).errors.form);
  assert.ok(O.build(form, { 'demo-1': 10 }, products, minSettings, date('12:00')).order);
  assert.strictEqual(O.build(form, cart, products, settings, date('12:00')).errors.form, undefined);
  assert.strictEqual(O.steps('delivery').length, 4);
  assert.strictEqual(O.steps('pickup').length, 3);

  // المخزن التجريبي
  const store = await DK.connectStore();
  assert.strictEqual(store.mode, 'demo');
  await store.saveProduct(products[0]);
  let list;
  store.watchProducts((p) => { list = p; })();
  assert.strictEqual(list.length, 1);
  const saved = await store.createOrder({ ...ok.order, number: '123456' });
  await store.setOrderStatus(saved.id, 'accepted');
  store.watchOrders('driver', (o) => { list = o; })();
  assert.strictEqual(list[0].status, 'accepted');
  await store.setOrderStatus(saved.id, 'done');
  store.watchOrders('driver', (o) => { list = o; })();
  assert.strictEqual(list.length, 0);

  // المخزن: الطلب المجاني يُستهلك مرة واحدة
  assert.strictEqual(await store.freeDeliveryAvailable(), true);
  await store.createOrder({ ...freeOrder.order, number: '654321' });
  assert.strictEqual(await store.freeDeliveryAvailable(), false);

  // سجل الطلبات وإعادة الطلب والمفضلة والمتابعة
  ['js/shop/cart.js', 'js/shop/history.js', 'js/shop/favorites.js'].forEach((f) => require(path.join(root, f)));
  DK.history.add({ ...saved, items: ok.order.items });
  assert.strictEqual(DK.history.all().length, 1);
  assert.strictEqual(DK.history.update(saved.id, { status: 'accepted', paid: true }), true);
  assert.strictEqual(DK.history.update(saved.id, { status: 'accepted', paid: true }), false);
  const re = DK.history.reorder(saved.id, products);
  assert.ok(re.added >= 1);
  assert.ok(DK.cart.qty('demo-1') >= 2);
  assert.strictEqual(DK.favs.toggle('demo-1'), true);
  assert.strictEqual(DK.favs.count(products), 1);
  assert.strictEqual(DK.favs.toggle('demo-1'), false);
  let seen;
  const off = store.watchOrder(saved.id, (o) => { seen = o; });
  assert.strictEqual(seen.id, saved.id);
  await store.setOrderPaid(saved.id, true);
  assert.strictEqual(seen.paid, true);
  off();

  // طلب «وفّره بأقرب وقت»
  let reqs = [];
  const offReq = store.watchRequests((l) => { reqs = l; });
  await store.requestProduct({ productId: 'demo-9', name: 'منتج ناقص', unit: 'علبة' });
  await store.requestProduct({ productId: 'demo-9', name: 'منتج ناقص', unit: 'علبة' });
  await store.requestProduct({ productId: 'demo-8', name: 'آخر', unit: '' });
  assert.strictEqual(reqs.length, 3);
  await store.deleteRequests('demo-9');
  assert.deepStrictEqual(reqs.map((r) => r.productId), ['demo-8']);
  offReq();

  // الموجّه
  assert.deepStrictEqual(DK.router.parse('#/category/sweets'), { name: 'category', param: 'sweets' });
  assert.strictEqual(DK.router.parse('#/category/%').param, null);

  // الملفات المشار إليها موجودة
  ['index.html', 'admin.html', 'driver.html'].forEach((page) => {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    [...html.matchAll(/(?:src|href)="((?:js|css|assets)\/[^"]+|manifest\.webmanifest)"/g)]
      .forEach((m) => assert.ok(fs.existsSync(path.join(root, m[1])), `ملف مفقود: ${m[1]}`));
  });
  // حساب الزبون: رقم أو بريد -> بريد لـ Firebase
  const P = DK.account.parse;
  assert.deepStrictEqual(P('0791234567'), { email: '0791234567@phone.dukkan-alkhal.com', kind: 'phone', id: '0791234567' });
  assert.strictEqual(P('+962 79 123 4567').email, '0791234567@phone.dukkan-alkhal.com');
  assert.strictEqual(P('٠٧٩١٢٣٤٥٦٧').id, '0791234567');
  assert.strictEqual(P(' Ali@Mail.com ').email, 'ali@mail.com');
  assert.ok(P('12345').error);
  assert.ok(P('abc@x').error);
  assert.ok(P('').error);
  // الشات: تنظيف النص ورسم الفقاعات
  const C = DK.chatUi;
  assert.strictEqual(C.clean('  مرحبا  \r\n\r\n\r\n\r\nكيفك؟  '), 'مرحبا\n\nكيفك؟');
  assert.strictEqual(C.clean('   '), '');
  assert.strictEqual(C.clean('x'.repeat(C.MAX + 50)).length, C.MAX);
  const bubbles = C.bubbles([{ from: 'user', text: '<b>hi</b>', createdAt: Date.now() }, { from: 'admin', text: 'أهلاً', createdAt: Date.now() }], 'user');
  assert.ok(bubbles.includes('msg--mine') && bubbles.includes('msg--theirs'));
  assert.ok(bubbles.includes('&lt;b&gt;hi&lt;/b&gt;') && !bubbles.includes('<b>hi</b>'));
  const locHtml = C.bubbles([{ id: 'l1', from: 'user', loc: { lat: 31.7155, lng: 35.7936 }, createdAt: Date.now() }], 'user');
  assert.ok(locHtml.includes('msg--loc') && locHtml.includes('maps?q=31.715500,35.793600'));
  assert.ok(!C.bubbles([{ id: 'l2', from: 'user', loc: { lat: 'x', lng: 1 }, createdAt: Date.now() }], 'user').includes('maps?q'));
  assert.strictEqual((bubbles.match(/chat__day/g) || []).length, 1);
  // الرسائل الصوتية وعلامات القراءة
  const now = Date.now();
  const mixed = C.bubbles([
    { id: 'a1', from: 'user', text: 'سلام', createdAt: now - 5000 },
    { id: 'a2', from: 'user', voice: true, dur: 75, wave: '0123456789', createdAt: now - 4000 },
    { id: 'a3', from: 'admin', voice: true, dur: 12, wave: 'bad<>', createdAt: now - 3000 },
    { id: 'a4', from: 'user', text: 'شكراً', createdAt: now - 1000 },
  ], 'user', { otherUnread: true });
  assert.strictEqual((mixed.match(/msg--voice/g) || []).length, 2);
  assert.ok(mixed.includes('data-mid="a2"') && mixed.includes('data-dur="65"')); // الحد الأقصى للمدة
  assert.ok(!mixed.includes('bad<>')); // شكل موجة غير صالح لا يدخل الصفحة
  assert.strictEqual((mixed.match(/class="voice__wave"[^>]*>(<i [^>]*><\/i>)+/g) || []).length, 2);
  assert.strictEqual((mixed.match(/tick is-read/g) || []).length, 2); // رسالتا الزبون قبل رد الإدارة مقروءتان
  assert.strictEqual((mixed.match(/class="tick"/g) || []).length, 1);  // الأخيرة لم تُقرأ بعد
  assert.strictEqual((mixed.match(/msg--tail/g) || []).length, 3);     // بداية كل مجموعة رسائل
  assert.ok(!C.bubbles([{ id: 'x', from: 'user', text: 'a', createdAt: now }], 'user', { otherUnread: false }).includes('class="tick"'));
  assert.strictEqual(C.fmtDur(65), '1:05');
  assert.ok(C.composer({ id: 'f' }).includes('data-mic') && C.composer().includes('data-rec-cancel'));
  assert.strictEqual(store.chat, undefined); // الوضع التجريبي: بلا شات
  console.log('نجحت جميع الاختبارات');
})().catch((e) => { console.error(e); process.exit(1); });

// بيانات المحل القديمة المحفوظة (نسخة أقدم) لا تتغلب على config.js، والمحفوظة بالنسخة الحالية تتغلب
{
  const old = DK.mergeSettings({ mapUrl: 'https://old.example/x', shopAddress: 'قديم', whatsappNumber: '0790000000', announcement: 'x' });
  assert.strictEqual(old.mapUrl, DK.config.mapUrl);
  assert.strictEqual(old.shopAddress, DK.config.shopAddress);
  assert.strictEqual(old.whatsappNumber, '');
  assert.strictEqual(old.announcement, 'x');
  const fresh = DK.mergeSettings({ brandRev: DK.config.brandRev, mapUrl: 'https://new.example/y' });
  assert.strictEqual(fresh.mapUrl, 'https://new.example/y');
}
