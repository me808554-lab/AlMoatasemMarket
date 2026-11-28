/* حساب حالة الدوام حسب توقيت الأردن، مهما كان توقيت جهاز الزبون. */
(function (DK) {
  'use strict';

  const toMinutes = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };

  /* 540 -> "9 صباحاً" ، 1440 -> "12 ليلاً" */
  function label(totalMinutes) {
    const t = totalMinutes % 1440;
    const h = Math.floor(t / 60);
    const m = t % 60;
    const h12 = h % 12 || 12;
    let period;
    if (h === 0) period = 'ليلاً';
    else if (h < 12) period = 'صباحاً';
    else if (h === 12) period = 'ظهراً';
    else period = 'مساءً';
    const clock = m ? `${h12}:${String(m).padStart(2, '0')}` : String(h12);
    return `${clock} ${period}`;
  }

  function minutesInZone(date, timeZone) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(date);
    const get = (type) => Number(parts.find((p) => p.type === type).value);
    return (get('hour') % 24) * 60 + get('minute');
  }

  DK.hours = {
    label,
    /* يدعم أيضاً دواماً يمتد بعد منتصف الليل (مثل 09:00 - 02:00) */
    status(date = new Date(), config = DK.config) {
      const open = toMinutes(config.hours.open);
      const close = toMinutes(config.hours.close);
      const now = minutesInZone(date, config.timeZone);
      const isOpen = close > open ? now >= open && now < close : now >= open || now < close;
      return {
        isOpen,
        title: isOpen ? 'مفتوح الآن' : 'مغلق الآن',
        detail: isOpen ? `حتى ${label(close)}` : `نفتح الساعة ${label(open)}`,
      };
    },
    range(config = DK.config) {
      return `من ${label(toMinutes(config.hours.open))} حتى ${label(toMinutes(config.hours.close))}`;
    },
  };
})(window.DK);
