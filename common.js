/* أدوات واجهة مشتركة بين المواقع الثلاثة. */
(function (DK) {
  'use strict';

  let timer;

  DK.ui = {
    toast(message) {
      const el = document.getElementById('toast');
      el.textContent = message;
      el.classList.add('is-visible');
      clearTimeout(timer);
      timer = setTimeout(() => el.classList.remove('is-visible'), 3500);
    },

    fillIcons(root = document) {
      root.querySelectorAll('[data-icon]').forEach((el) => { el.innerHTML = DK.icons[el.dataset.icon]; });
    },

    productImage(product, categories) {
      const src = DK.utils.safeImage(product.image);
      if (src) return `<img src="${src}" alt="" loading="lazy" decoding="async">`;
      const category = categories.find((c) => c.id === product.categoryId);
      return `<span class="noimg">${DK.icons[category && category.icon] || DK.icons.basket}</span>`;
    },

    /* يصغّر الصورة في المتصفح قبل الحفظ حتى يبقى المتجر سريعاً */
    async compressImage(file, maxSide = 420, maxChars = 45000) {
      if (!/^image\//.test(file.type)) throw new Error('اختر ملف صورة.');
      const url = URL.createObjectURL(file);
      try {
        const img = await new Promise((resolve, reject) => {
          const i = new Image();
          i.onload = () => resolve(i);
          i.onerror = () => reject(new Error('تعذّر قراءة الصورة. جرّب صورة JPG أو PNG.'));
          i.src = url;
        });
        let side = maxSide;
        let quality = 0.82;
        for (let attempt = 0; attempt < 8; attempt += 1) {
          const scale = Math.min(1, side / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const data = canvas.toDataURL('image/jpeg', quality);
          if (data.length <= maxChars) return data;
          side = Math.round(side * 0.85);
          quality = Math.max(0.55, quality - 0.07);
        }
        throw new Error('الصورة كبيرة جداً.');
      } finally {
        URL.revokeObjectURL(url);
      }
    },

    getPosition() {
      return new Promise((resolve, reject) => {
        if (!navigator.geolocation) { reject(new Error('جهازك لا يدعم تحديد الموقع. اكتب العنوان.')); return; }
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => resolve({
            lat: Number(coords.latitude.toFixed(6)),
            lng: Number(coords.longitude.toFixed(6)),
            accuracy: Math.round(coords.accuracy),
          }),
          (err) => reject(new Error(err.code === 1
            ? 'لم تسمح بالوصول للموقع. فعّل الإذن من إعدادات المتصفح أو اكتب العنوان.'
            : 'تعذّر تحديد الموقع. حاول مرة أخرى أو اكتب العنوان.')),
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
        );
      });
    },
  };
})(window.DK);
