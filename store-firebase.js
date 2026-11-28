/*
 * مصدر البيانات الحقيقي: Firestore + Authentication (الخطة المجانية Spark).
 * الصور تُحفظ مضغوطة داخل مستند المنتج، فلا نحتاج Cloud Storage المدفوع.
 */
(function (DK) {
  'use strict';

  const VERSION = '13.4.0';
  const BASE = `https://www.gstatic.com/firebasejs/${VERSION}/`;

  const loadScript = (src) => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('تعذّر الاتصال بقاعدة البيانات. تأكد من الإنترنت.'));
    document.head.appendChild(s);
  });

  /* options: { auth: بحاجة لتسجيل الدخول, cache: حفظ المنتجات على الجهاز } */
  DK.createFirebaseStore = async (config, options = {}) => {
    await loadScript(`${BASE}firebase-app-compat.js`);
    await Promise.all([
      loadScript(`${BASE}firebase-firestore-compat.js`),
      options.auth ? loadScript(`${BASE}firebase-auth-compat.js`) : null,
    ]);
    const fb = window.firebase;
    fb.initializeApp(config);
    const db = fb.firestore();
    if (options.cache) {
      // يقلل استهلاك الحصة المجانية ويسرّع الفتح؛ فشله لا يوقف المتجر
      try { await db.enablePersistence({ synchronizeTabs: true }); } catch (_) { /* غير مدعوم */ }
    }

    const toMs = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v || Date.now());
    const docs = (snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }));
    const watch = (query, map, cb, onError) => query.onSnapshot(
      (snap) => cb(map(snap)),
      (err) => { console.error(err); if (onError) onError(err); },
    );
    const col = (name) => db.collection(name);
    const save = (name, item) => {
      const { id, ...data } = item;
      return col(name).doc(id).set(data);
    };

    return {
      mode: 'firebase',
      watchCategories: (cb, onError) => watch(col('categories'),
        (s) => docs(s).sort((a, b) => a.order - b.order), cb, onError),
      watchProducts: (cb, onError) => watch(col('products'),
        (s) => docs(s).sort((a, b) => b.createdAt - a.createdAt), cb, onError),
      watchSettings: (cb, onError) => watch(col('settings').doc('store'),
        (d) => d.data() || {}, cb, onError),
      watchOrders: (role, cb, onError) => {
        const query = role === 'driver'
          ? col('orders').where('fulfillment', '==', 'delivery').where('status', 'in', ['new', 'accepted', 'delivering'])
          : col('orders').orderBy('createdAt', 'desc').limit(150);
        return watch(query, (s) => s.docs
          .map((d) => {
            const data = d.data({ serverTimestamps: 'estimate' });
            return { ...data, id: d.id, createdAt: toMs(data.createdAt) };
          })
          .sort((a, b) => b.createdAt - a.createdAt), cb, onError);
      },

      /* متابعة طلب واحد برقمه (للزبون). القواعد تسمح بقراءة طلب بمعرّفه فقط */
      watchOrder: (id, cb, onError) => col('orders').doc(id).onSnapshot(
        (d) => {
          if (!d.exists) { cb(null); return; }
          const data = d.data({ serverTimestamps: 'estimate' });
          cb({ ...data, id: d.id, createdAt: toMs(data.createdAt) });
        },
        (err) => { console.error(err); if (onError) onError(err); },
      ),

      saveCategory: (c) => save('categories', c),
      deleteCategory: (id) => col('categories').doc(id).delete(),
      saveProduct: (p) => save('products', p),
      deleteProduct: (id) => col('products').doc(id).delete(),
      saveSettings: (s) => col('settings').doc('store').set(s),

      /* التوصيل المجاني لأول طلب لكل حساب: وجود المستند firstOrders/{uid} يعني أنه استُخدم */
      async freeDeliveryAvailable() {
        const user = options.auth ? fb.auth().currentUser : null;
        if (!user) return false;
        try {
          const d = await col('firstOrders').doc(user.uid).get();
          return !d.exists;
        } catch (err) {
          console.error(err);
          return false; // عند الشك ندفع الأجرة العادية بدل أن يفشل الطلب
        }
      },

      async createOrder(order) {
        const ref = col('orders').doc();
        const user = options.auth ? fb.auth().currentUser : null;
        const stamp = fb.firestore.FieldValue.serverTimestamp();
        const data = { ...order, status: 'new', createdAt: stamp };
        if (user) data.uid = user.uid;
        if (order.freeDelivery && user) {
          // دفعة واحدة: الطلب وعلامة «استُخدم التوصيل المجاني»، فإما أن ينجحا معاً أو يفشلا معاً
          const batch = db.batch();
          batch.set(ref, data);
          batch.set(col('firstOrders').doc(user.uid), { orderId: ref.id, createdAt: stamp });
          await batch.commit();
        } else {
          await ref.set(data);
        }
        return { ...order, id: ref.id, status: 'new', createdAt: Date.now() };
      },
      setOrderStatus: (id, status) => col('orders').doc(id)
        .update({ status, updatedAt: fb.firestore.FieldValue.serverTimestamp() }),
      setOrderPaid: (id, paid) => col('orders').doc(id)
        .update({ paid: !!paid, updatedAt: fb.firestore.FieldValue.serverTimestamp() }),
      deleteOrder: (id) => col('orders').doc(id).delete(),

      /* صورة تحويل CliQ: تُحفظ مضغوطة في مستند منفصل (حتى لا تثقل قائمة الطلبات)، وعلى الطلب علامة hasReceipt */
      async saveReceipt(orderId, image) {
        await col('receipts').doc(orderId).set({ image, createdAt: fb.firestore.FieldValue.serverTimestamp() });
        await col('orders').doc(orderId).update({ hasReceipt: true });
      },
      async getReceipt(orderId) {
        const d = await col('receipts').doc(orderId).get();
        return d.exists ? d.data().image : null;
      },

      /* طلب «ضيفها»: لا يحتاج تسجيل دخول؛ القواعد تقبل الإنشاء فقط، والمدير وحده يقرأ ويحذف */
      requestProduct: (r) => col('productRequests').add({
        productId: String(r.productId).slice(0, 60),
        name: String(r.name).slice(0, 80),
        unit: String(r.unit || '').slice(0, 40),
        createdAt: fb.firestore.FieldValue.serverTimestamp(),
      }),
      watchRequests: (cb, onError) => watch(col('productRequests').orderBy('createdAt', 'desc').limit(300),
        (s) => s.docs.map((d) => {
          const data = d.data({ serverTimestamps: 'estimate' });
          return { ...data, id: d.id, createdAt: toMs(data.createdAt) };
        }), cb, onError),
      async deleteRequests(productId) {
        const snap = await col('productRequests').where('productId', '==', productId).get();
        const batch = db.batch();
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      },

      /*
       * الشات: chats/{uid} (ملخص المحادثة وعلامات «غير مقروء») و chats/{uid}/messages (الرسائل)
       * و chats/{uid}/audio/{messageId} (ملف الصوت للرسائل الصوتية، يُجلب عند التشغيل فقط).
       * الزبون يكتب رسائله من حسابه، والمدير يرد ويقرأ الكل. يتوفر فقط عند طلب options.auth.
       */
      chat: options.auth ? (() => {
        const chatDoc = (uid) => col('chats').doc(uid);
        const stamp = () => fb.firestore.FieldValue.serverTimestamp();
        const preview = (t) => String(t).replace(/\s+/g, ' ').trim().slice(0, 200);
        const summary = (d) => {
          const x = d.data({ serverTimestamps: 'estimate' });
          return { ...x, id: d.id, lastAt: toMs(x.lastAt), createdAt: toMs(x.createdAt) };
        };
        const sentAudio = new Map(); // أصوات أرسلتها من هذا الجهاز: تُشغَّل فوراً دون جلبها من الخادم
        const voiceLabel = (dur) => `🎤 رسالة صوتية (${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')})`;
        const fail = (onError) => (err) => { console.error(err); if (onError) onError(err); };
        return {
          watchMine: (uid, cb, onError) => chatDoc(uid).onSnapshot((d) => cb(d.exists ? summary(d) : null), fail(onError)),
          watchMessages: (uid, cb, onError) => chatDoc(uid).collection('messages')
            .orderBy('createdAt', 'desc').limit(200)
            .onSnapshot((s) => cb(s.docs.map((d) => {
              const x = d.data({ serverTimestamps: 'estimate' });
              return { id: d.id, from: x.from, text: x.text, voice: !!x.voice, dur: x.dur, wave: x.wave, loc: x.loc || null, createdAt: toMs(x.createdAt) };
            }).reverse()), fail(onError)),
          watchChats: (cb, onError) => watch(col('chats').orderBy('lastAt', 'desc').limit(100), (s) => s.docs.map(summary), cb, onError),

          /* ملف الصوت لرسالة صوتية (data URI) أو '' إن لم يوجد */
          async getAudio(uid, mid) {
            if (sentAudio.has(mid)) return sentAudio.get(mid);
            const d = await chatDoc(uid).collection('audio').doc(mid).get();
            return d.exists ? String(d.data().data || '') : '';
          },

          /*
           * message: { text } أو { voice: { data, dur, wave } }.
           * known: هل مستند المحادثة موجود؟ (undefined = نسأل الخادم)
           */
          async sendAsUser(uid, { text, voice, loc, name, identifier, exists }) {
            const ref = chatDoc(uid);
            const known = exists === undefined ? (await ref.get()).exists : exists;
            const at = stamp();
            const batch = db.batch();
            const msg = ref.collection('messages').doc();
            const last = voice ? voiceLabel(voice.dur) : loc ? '📍 موقعي' : preview(text);
            if (voice) {
              sentAudio.set(msg.id, voice.data);
              batch.set(ref.collection('audio').doc(msg.id), { data: voice.data, createdAt: at });
              batch.set(msg, { from: 'user', voice: true, dur: voice.dur, wave: voice.wave, createdAt: at });
            } else if (loc) batch.set(msg, { from: 'user', loc: { lat: loc.lat, lng: loc.lng }, createdAt: at });
            else batch.set(msg, { from: 'user', text, createdAt: at });
            if (known) batch.update(ref, { lastMessage: last, lastAt: at, lastFrom: 'user', adminUnread: true });
            else {
              batch.set(ref, {
                name: String(name || '').slice(0, 60), identifier: String(identifier || '').slice(0, 120),
                lastMessage: last, lastAt: at, lastFrom: 'user', adminUnread: true, userUnread: false, createdAt: at,
              });
            }
            await batch.commit();
          },
          /* contact: { name, identifier, exists } لبدء محادثة مع زبون لم يكتب بعد (من بطاقة الطلب) */
          async sendAsAdmin(uid, message, contact) {
            const { text, voice } = typeof message === 'string' ? { text: message } : message;
            const ref = chatDoc(uid);
            const at = stamp();
            const batch = db.batch();
            const msg = ref.collection('messages').doc();
            if (voice) {
              sentAudio.set(msg.id, voice.data);
              batch.set(ref.collection('audio').doc(msg.id), { data: voice.data, createdAt: at });
              batch.set(msg, { from: 'admin', voice: true, dur: voice.dur, wave: voice.wave, createdAt: at });
            } else batch.set(msg, { from: 'admin', text, createdAt: at });
            const last = voice ? voiceLabel(voice.dur) : preview(text);
            if (contact && contact.exists === false) {
              batch.set(ref, {
                name: String(contact.name || '').slice(0, 60), identifier: String(contact.identifier || 'زبون').slice(0, 120),
                lastMessage: last, lastAt: at, lastFrom: 'admin', adminUnread: false, userUnread: true, createdAt: at,
              });
            } else batch.update(ref, { lastMessage: last, lastAt: at, lastFrom: 'admin', userUnread: true, adminUnread: false });
            await batch.commit();
          },
          markRead: (uid, who) => chatDoc(uid).update(who === 'admin' ? { adminUnread: false } : { userUnread: false }),
          async deleteChat(uid) {
            for (const sub of ['messages', 'audio']) {
              for (;;) {
                const snap = await chatDoc(uid).collection(sub).limit(100).get();
                if (snap.empty) break;
                const batch = db.batch();
                snap.docs.forEach((d) => batch.delete(d.ref));
                await batch.commit();
              }
            }
            await chatDoc(uid).delete();
          },
        };
      })() : null,

      /*
       * المكالمات الصوتية (WebRTC): calls/{uid} مستند واحد لكل زبون (حالة المكالمة + عرض/جواب الاتصال)،
       * و calls/{uid}/ice/{id} مرشّحات الاتصال. الصوت نفسه يمشي مباشرة بين الجهازين ولا يمر بـ Firebase.
       */
      call: options.auth ? (() => {
        const ref = (uid) => col('calls').doc(uid);
        const stamp = () => fb.firestore.FieldValue.serverTimestamp();
        const map = (d) => { const x = d.data({ serverTimestamps: 'estimate' }); return { ...x, id: d.id, updatedAt: toMs(x.updatedAt) }; };
        const fail = (onError) => (err) => { console.error(err); if (onError) onError(err); };
        return {
          /* الزبون: يتابع مستنده فقط. المدير: يتابع آخر المكالمات. كلاهما يعطي قائمة المستندات التي تغيّرت */
          watchOne: (uid, cb, onError) => ref(uid).onSnapshot((d) => { if (d.exists) cb([map(d)]); }, fail(onError)),
          watchAll: (cb, onError) => col('calls').orderBy('updatedAt', 'desc').limit(20)
            .onSnapshot((s) => cb(s.docChanges().filter((c) => c.type !== 'removed').map((c) => map(c.doc))), fail(onError)),
          start: (uid, { callId, from, name, offer }) => ref(uid).set({ callId, from, name: String(name || '').slice(0, 80), state: 'ringing', offer, updatedAt: stamp() }),
          /* يردّ على المكالمة إن كانت ما زالت ترنّ (أول من يردّ يفوز). يعيد true/false */
          accept: (uid, callId, answer) => db.runTransaction(async (tx) => {
            const d = await tx.get(ref(uid));
            if (!d.exists || d.data().callId !== callId || d.data().state !== 'ringing') return false;
            tx.update(ref(uid), { state: 'active', answer, updatedAt: stamp() });
            return true;
          }),
          end: (uid, callId, reason, by) => db.runTransaction(async (tx) => {
            const d = await tx.get(ref(uid));
            if (!d.exists || d.data().callId !== callId || d.data().state === 'ended') return false;
            tx.update(ref(uid), { state: 'ended', reason, endedBy: by, updatedAt: stamp() });
            return true;
          }),
          addIce: (uid, { callId, from, c }) => ref(uid).collection('ice').add({ callId, from, c, createdAt: stamp() }),
          watchIce: (uid, callId, cb) => ref(uid).collection('ice').where('callId', '==', callId)
            .onSnapshot((s) => s.docChanges().forEach((ch) => { if (ch.type === 'added') cb(ch.doc.data()); }), fail()),
          async clearIce(uid, callId) {
            const snap = await ref(uid).collection('ice').where('callId', '==', callId).limit(100).get();
            if (snap.empty) return;
            const batch = db.batch();
            snap.docs.forEach((d) => batch.delete(d.ref));
            await batch.commit();
          },
        };
      })() : null,

      /* حساب الزبون (هاتف أو بريد + كلمة سر). يتوفر فقط عند طلب options.auth */
      customer: options.auth ? {
        onChange: (cb) => fb.auth().onAuthStateChanged((u) => cb(u ? { uid: u.uid, email: u.email } : null)),
        signUp: (email, password) => fb.auth().createUserWithEmailAndPassword(email, password),
        signIn: (email, password) => fb.auth().signInWithEmailAndPassword(email, password),
        signOut: () => fb.auth().signOut(),
        saveProfile: (uid, data) => col('customers').doc(uid)
          .set({ ...data, createdAt: fb.firestore.FieldValue.serverTimestamp() }),
      } : null,

      auth: {
        onChange(cb) {
          fb.auth().onAuthStateChanged(async (user) => {
            if (!user) return cb(null);
            try {
              const staff = await col('staff').doc(user.uid).get();
              return cb({ email: user.email, uid: user.uid, role: staff.exists ? staff.data().role : null });
            } catch (err) {
              console.error(err);
              return cb({ email: user.email, uid: user.uid, role: null });
            }
          });
        },
        signIn: (email, password) => fb.auth().signInWithEmailAndPassword(email, password),
        signOut: () => fb.auth().signOut(),
      },
    };
  };
})(window.DK);
