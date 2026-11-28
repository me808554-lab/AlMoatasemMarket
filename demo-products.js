/* منتجات للتجربة فقط (أسعارها ليست أسعار المحل). تُحمَّل بزر في الوضع التجريبي. */
window.DK = window.DK || {};
DK.seed = DK.seed || {};

DK.seed.demoProducts = [
  ['demo-1', 'sweets', 'سكاكر مشكلة', 'ربع كيلو', 500],
  ['demo-2', 'sweets', 'شوكولاتة', 'حبة', 250],
  ['demo-3', 'sweets', 'علكة', 'علبة', 150],
  ['demo-4', 'cleaning', 'سائل جلي', 'لتر', 900],
  ['demo-5', 'cleaning', 'مسحوق غسيل', 'كيس 1 كغم', 1500],
  ['demo-6', 'cleaning', 'إسفنجة جلي', 'حبة', 200],
  ['demo-7', 'grocery', 'أرز', 'كيلو', 1200],
  ['demo-8', 'grocery', 'سكر', 'كيلو', 750],
  ['demo-9', 'grocery', 'زيت نباتي', 'لتر', 1750],
].map(([id, categoryId, name, unit, price], i) => ({
  id, categoryId, name, unit, price, image: '', available: true, createdAt: i + 1,
}));
