/*
 * ربط قاعدة البيانات (Firebase) — مشروع uncles-shop.
 * لو أعدت القيمة إلى null يعود التطبيق إلى «الوضع التجريبي».
 * هذه القيم تظهر في المتصفح بطبيعتها؛ الحماية من قواعد firestore.rules.
 */
window.DK = window.DK || {};
DK.firebaseConfig = {
  apiKey: 'AIzaSyCTrzN28oDIJnGnrA-H9fdIVUIFxHTBLYU',
  authDomain: 'uncles-shop.firebaseapp.com',
  projectId: 'uncles-shop',
  storageBucket: 'uncles-shop.firebasestorage.app',
  messagingSenderId: '318800521284',
  appId: '1:318800521284:web:8eadd2ee11c8412adf3411',
};
