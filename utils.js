(function (DK) {
  'use strict';

  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  const utils = {
    /* استخدمها لأي نص يأتي من البيانات قبل وضعه داخل HTML */
    escapeHtml(value) {
      return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
    },

    /* فلس -> "1.25 د.أ" */
    formatMoney(fils) {
      const digits = fils % 10 === 0 ? 2 : 3;
      return `${(fils / 1000).toFixed(digits)} د.أ`;
    },

    /* فلس -> "25 قرشاً" للمبالغ الصغيرة، مع مراعاة تمييز العدد */
    formatPiasters(fils) {
      if (fils % 10 !== 0 || fils >= 1000 || fils <= 0) return utils.formatMoney(fils);
      const n = fils / 10;
      if (n === 1) return 'قرش واحد';
      if (n === 2) return 'قرشان';
      if (n >= 3 && n <= 10) return `${n} قروش`;
      return `${n} قرشاً`;
    },

    /* الأرقام العربية والفارسية -> إنجليزية */
    toLatinDigits(text) {
      return String(text ?? '')
        .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660)
        .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x06f0)
        .replace(/٫/g, '.');
    },

    /* "١٫٢٥" دينار -> 1250 فلساً، أو null إن كانت القيمة غير صالحة */
    parseDinars(text) {
      const t = utils.toLatinDigits(text).trim().replace(',', '.');
      if (!/^\d{1,5}(\.\d{1,3})?$/.test(t)) return null;
      return Math.round(Number(t) * 1000);
    },

    /* توحيد الحروف لتسهيل البحث العربي */
    normalizeArabic(text) {
      return utils.toLatinDigits(text)
        .toLowerCase()
        .replace(/[ً-ٰٟـ]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .replace(/ؤ/g, 'و')
        .replace(/ئ/g, 'ي')
        .replace(/\s+/g, ' ')
        .trim();
    },

    /* لا نقبل إلا الصور المضغوطة داخلياً أو روابط https */
    safeImage(src) {
      return /^(data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+|https:\/\/[^\s"'<>]+)$/.test(src || '') ? src : '';
    },

    newId(prefix = '') {
      const bytes = new Uint8Array(10);
      crypto.getRandomValues(bytes);
      return prefix + Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('');
    },

    formatDateTime(ms) {
      return new Intl.DateTimeFormat('ar-JO-u-nu-latn', {
        timeZone: 'Asia/Amman', weekday: 'long', day: 'numeric', month: 'numeric',
        hour: 'numeric', minute: '2-digit',
      }).format(new Date(ms));
    },

    /* تخزين آمن: بعض المتصفحات الخاصة تمنع localStorage */
    local: {
      get(key, fallback) {
        try {
          const v = window.localStorage.getItem(key);
          return v === null ? fallback : JSON.parse(v);
        } catch (_) { return fallback; }
      },
      set(key, value) {
        try { window.localStorage.setItem(key, JSON.stringify(value)); return true; } catch (_) { return false; }
      },
    },
  };

  DK.utils = utils;
})(window.DK);
