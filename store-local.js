/*
 * مصدر البيانات التجريبي: localStorage على نفس الجهاز والمتصفح.
 * يتزامن بين التبويبات، لكنه لا يصل بين هاتف الزبون وهاتف صاحب المحل.
 */
(function (DK) {
  'use strict';

  const KEY = 'dk.demo.v1';
  const U = DK.utils;
  const listeners = new Set();
  let memory = null;

  function read() {
    const fallback = memory || { categories: DK.seed.categories, products: [], orders: [], settings: {}, counter: 0 };
    return JSON.parse(JSON.stringify(U.local.get(KEY, fallback)));
  }

  function write(db) {
    if (!U.local.set(KEY, db)) {
      throw new Error('تعذّر الحفظ: مساحة المتصفح ممتلئة أو التخزين ممنوع. صغّر عدد الصور أو اربط Firebase.');
    }
    memory = db;
    emit();
  }

  function emit() {
    const db = read();
    listeners.forEach((l) => l(db));
  }

  function watch(pick, cb) {
    let last;
    const listener = (db) => {
      const value = pick(db);
      const json = JSON.stringify(value);
      if (json !== last) { last = json; cb(value); }
    };
    listeners.add(listener);
    listener(read());
    return () => listeners.delete(listener);
  }

  async function mutate(fn) {
    const db = read();
    const result = fn(db);
    write(db);
    return result;
  }

  function upsert(list, item) {
    const i = list.findIndex((x) => x.id === item.id);
    if (i === -1) list.push(item); else list[i] = item;
  }

  DK.createLocalStore = () => {
    window.addEventListener('storage', (e) => { if (e.key === KEY) emit(); });
    return {
      mode: 'demo',
      watchCategories: (cb) => watch((db) => [...db.categories].sort((a, b) => a.order - b.order), cb),
      watchProducts: (cb) => watch((db) => [...db.products].sort((a, b) => b.createdAt - a.createdAt), cb),
      watchSettings: (cb) => watch((db) => db.settings, cb),
      watchOrders: (role, cb) => watch((db) => db.orders
        .filter((o) => role !== 'driver' || (o.fulfillment === 'delivery' && ['new', 'accepted', 'delivering'].includes(o.status)))
        .sort((a, b) => b.createdAt - a.createdAt), cb),

      watchOrder: (id, cb) => watch((db) => db.orders.find((o) => o.id === id) || null, cb),

      saveCategory: (c) => mutate((db) => upsert(db.categories, c)),
      deleteCategory: (id) => mutate((db) => { db.categories = db.categories.filter((c) => c.id !== id); }),
      saveProduct: (p) => mutate((db) => upsert(db.products, p)),
      deleteProduct: (id) => mutate((db) => { db.products = db.products.filter((p) => p.id !== id); }),
      saveSettings: (s) => mutate((db) => { db.settings = s; }),

      /* الوضع التجريبي: لا حسابات، فتُحسب «أول طلب» لكل جهاز */
      freeDeliveryAvailable: async () => !read().freeUsed,

      createOrder: (order) => mutate((db) => {
        db.counter = (db.counter || 0) + 1;
        if (order.freeDelivery) db.freeUsed = true;
        const saved = { ...order, id: U.newId('o'), createdAt: Date.now(), status: 'new' };
        db.orders.push(saved);
        db.orders = db.orders.slice(-100);
        return saved;
      }),
      setOrderStatus: (id, status) => mutate((db) => {
        const o = db.orders.find((x) => x.id === id);
        if (o) { o.status = status; o.updatedAt = Date.now(); }
      }),
      setOrderPaid: (id, paid) => mutate((db) => {
        const o = db.orders.find((x) => x.id === id);
        if (o) { o.paid = !!paid; o.updatedAt = Date.now(); }
      }),
      deleteOrder: (id) => mutate((db) => { db.orders = db.orders.filter((o) => o.id !== id); }),
      saveReceipt: (id, image) => mutate((db) => {
        db.receipts = db.receipts || {};
        db.receipts[id] = image;
        const o = db.orders.find((x) => x.id === id);
        if (o) o.hasReceipt = true;
      }),
      getReceipt: async (id) => (read().receipts || {})[id] || null,

      /* طلب «ضيفها»: زبون يطلب منتجاً غير متوفر فيصل للإدارة */
      requestProduct: (r) => mutate((db) => {
        db.requests = db.requests || [];
        db.requests.push({ id: U.newId('r'), productId: r.productId, name: r.name, unit: r.unit || '', createdAt: Date.now() });
        db.requests = db.requests.slice(-300);
      }),
      watchRequests: (cb) => watch((db) => [...(db.requests || [])].sort((a, b) => b.createdAt - a.createdAt), cb),
      deleteRequests: (productId) => mutate((db) => { db.requests = (db.requests || []).filter((r) => r.productId !== productId); }),

      auth: {
        onChange(cb) { cb({ email: 'تجربة', role: 'admin' }); },
        signIn: async () => {},
        signOut: async () => {},
      },
    };
  };
})(window.DK);
