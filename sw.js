/*
 * خدمة العمل لـأسواق المعتصم.
 * الشبكة أولاً دائماً، فتصل التحديثات فوراً؛ والنسخة المخزنة تُستعمل فقط عند انقطاع الإنترنت.
 * لا تمس طلبات Firebase ولا أي موقع خارجي.
 * عند تعديل الملفات يكفي رفعها؛ غيّر CACHE إن أردت تفريغ التخزين القديم.
 */
const CACHE = 'almutasim-shell-v2';
const SHELL = ['./', 'index.html', 'css/styles.css', 'manifest.webmanifest', 'assets/icons/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {}))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // صفحتا الإدارة والتوصيل تعملان دائماً من الشبكة
  if (/\/(admin|driver)\.html$/.test(url.pathname)) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : undefined))),
  );
});

/* الضغط على إشعار الطلب يفتح التطبيق أو يعيده للواجهة */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || './driver.html';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const hit = list.find((c) => c.url.includes(target.replace('./', '')));
      if (hit) return hit.focus();
      return self.clients.openWindow(target);
    }),
  );
});
