/* رسومات SVG مرسومة خصيصاً للمتجر. */
(function (DK) {
  'use strict';

  const line = (body) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;

  DK.icons = {
    search: line('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.500 4.500"/>'),
    pin: line('<path d="M12 21s-7-6.200-7-11.500a7 7 0 0 1 14 0C19 14.800 12 21 12 21Z"/><circle cx="12" cy="9.500" r="2.500"/>'),
    check: line('<path d="m5 12.500 4.500 4.500L19 7.500"/>'),
    list: line('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>'),
    box: line('<path d="m4 8 8-4 8 4v8l-8 4-8-4Z"/><path d="m4 8 8 4 8-4M12 12v8"/>'),
    gear: line('<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M18.400 5.600l-2.100 2.100M7.700 16.300l-2.100 2.100"/>'),
    home: line('<path d="M4 11 12 4l8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>'),
    grid: line('<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>'),
    basket: line('<path d="M3 9h18l-2 10a1.5 1.5 0 0 1-1.5 1.2h-11A1.5 1.5 0 0 1 5 19Z"/><path d="m8 9 3-5M16 9l-3-5"/><path d="M9 13v3M15 13v3"/>'),
    scooter: line('<circle cx="6" cy="17" r="2.5"/><circle cx="18" cy="17" r="2.5"/><path d="M8.5 17h7l-2-8H11"/><path d="M15 6h3l1 8.500"/><path d="M3 10h6v4H4Z"/>'),
    shop: line('<path d="M4 10v10h16V10"/><path d="M3 10 5 4h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0Z"/><path d="M10 20v-5h4v5"/>'),
    clock: line('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.500 2"/>'),
    cash: line('<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6.500 12h.01M17.500 12h.01"/>'),
    phone: line('<rect x="7" y="3" width="10" height="18" rx="2.500"/><path d="M11 18h2"/>'),
    share: line('<circle cx="18" cy="5.500" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.500" r="2.5"/><path d="m8.200 10.800 7.600-4.100M8.200 13.200l7.600 4.100"/>'),
    chat: line('<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"/><path d="M8 10h8M8 13h5"/>'),
    dots: line('<circle cx="12" cy="5" r="1.600"/><circle cx="12" cy="12" r="1.600"/><circle cx="12" cy="19" r="1.600"/>'),
    heart: line('<path d="M12 20s-7-4.400-7-10a4 4 0 0 1 7-2.600A4 4 0 0 1 19 10c0 5.600-7 10-7 10Z"/>'),
    candy: line('<circle cx="12" cy="12" r="5"/><path d="M8.500 8.500 4 6 3 11l4.300.8M15.500 15.500 20 18l1-5-4.300-.8"/><path d="M10 14c3 0 4-1 4-4"/>'),
    bottle: line('<path d="M9 8h6l2 4v8a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-8Z"/><path d="M10 8V5h4v3M14 5h4M10 3h4v2h-4Z"/><path d="M7 15h10"/>'),
    sack: line('<path d="M8 7C5 11 4 14 4.500 17.500 5 20 7 21 12 21s7-1 7.500-3.500C20 14 19 11 16 7Z"/><path d="M8 7 7 3l3 1 2-1 2 1 3-1-1 4Z"/><path d="M12 11v6M12 13l-2-1.500M12 15l2-1.500"/>'),
  };
})(window.DK);
