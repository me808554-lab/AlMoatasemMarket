/* مشاركة رابط المتجر: قائمة الهاتف إن وُجدت، وإلا نافذة فيسبوك ونسخ الرابط. */
(function (DK) {
  'use strict';

  function shareUrl(settings) {
    if (settings.siteUrl) return settings.siteUrl;
    return /^https?:$/.test(location.protocol) ? location.href.split('#')[0] : '';
  }

  DK.share = {
    async open(dialog, toast, settings) {
      const url = shareUrl(settings);
      if (!url) {
        toast('رابط المشاركة يعمل بعد نشر الموقع على الإنترنت.');
        return;
      }
      const data = { title: settings.storeName, text: `${settings.storeName} — ${settings.area}`, url };
      if (navigator.share) {
        try {
          await navigator.share(data);
          return;
        } catch (err) {
          if (err.name === 'AbortError') return; // الزبون أغلق القائمة
        }
      }
      dialog.querySelector('[data-facebook]').href =
        `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
      dialog.querySelector('[data-url]').value = url;
      dialog.showModal();
    },
    async copy(input, toast) {
      try {
        await navigator.clipboard.writeText(input.value);
        toast('تم نسخ الرابط');
      } catch (_) {
        input.select();
        toast('حدّد الرابط وانسخه يدوياً');
      }
    },
  };
})(window.DK);
