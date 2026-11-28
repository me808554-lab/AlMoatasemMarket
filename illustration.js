/* واجهة الدكان: رسم محل بمظلة ولافتة وسكوتر توصيل، بألوان التصميم. */
(function (DK) {
  'use strict';

  const stripes = [0, 1, 2, 3, 4, 5].map((i) => {
    const x = 30 + i * 50;
    return `<path d="M${x} 108h50v32a25 25 0 0 1-50 0Z" fill="${i % 2 ? '#ffd2b8' : '#ff5a00'}"/>`;
  }).join('');

  const star = (x, y, r, c) => `<path d="M${x} ${y - r}l${r * 0.3} ${r * 0.7} ${r * 0.7} ${r * 0.3}-${r * 0.7} ${r * 0.3}-${r * 0.3} ${r * 0.7}-${r * 0.3}-${r * 0.7}-${r * 0.7}-${r * 0.3} ${r * 0.7}-${r * 0.3}Z" fill="${c}"/>`;

  DK.illustration = `
    <svg viewBox="0 0 360 400" role="img" aria-label="واجهة دكان مفتوح وبجانبه سكوتر توصيل">
      <defs>
        <radialGradient id="ill-glow" cx="50%" cy="45%" r="55%"><stop offset="0" stop-color="#ff5a00" stop-opacity=".22"/><stop offset="1" stop-color="#ff5a00" stop-opacity="0"/></radialGradient>
        <linearGradient id="ill-win" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd9c4"/><stop offset="1" stop-color="#ffe3d3"/></linearGradient>
      </defs>
      <rect x="4" y="4" width="352" height="392" rx="28" fill="#fff1ea" stroke="#ff5a00" stroke-width="2"/>
      <circle cx="180" cy="190" r="170" fill="url(#ill-glow)"/>
      ${star(52, 52, 12, '#ff5a00')}${star(312, 70, 9, '#00e5ff')}${star(326, 150, 6, '#ff3d81')}${star(34, 150, 7, '#00e5ff')}

      <rect x="110" y="56" width="140" height="38" rx="11" fill="#ffffff" stroke="#ff5a00" stroke-width="2"/>
      <text x="180" y="82" text-anchor="middle" font-family="Alexandria, Tajawal, sans-serif" font-weight="800" font-size="20" fill="#ff5a00">أسواق المعتصم</text>

      <rect x="40" y="136" width="280" height="196" rx="14" fill="#ffe3d3" stroke="#f0c9b4" stroke-width="2"/>
      ${stripes}
      <rect x="30" y="102" width="300" height="8" rx="4" fill="#ff5a00"/>

      <rect x="62" y="196" width="124" height="104" rx="12" fill="url(#ill-win)" stroke="#f0c9b4" stroke-width="2"/>
      <g transform="translate(96 214)" fill="none" stroke="#ff5a00" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M2 24h52l-6 32a4 4 0 0 1-4 3H12a4 4 0 0 1-4-3Z"/><path d="m16 24 8-14M40 24 32 10"/>
      </g>
      <circle cx="82" cy="216" r="4" fill="#ff3d81"/><circle cx="168" cy="282" r="5" fill="#00e5ff"/><circle cx="164" cy="214" r="3" fill="#ff5a00"/>

      <rect x="212" y="196" width="84" height="136" rx="12" fill="#ffffff" stroke="#ff5a00" stroke-width="2"/>
      <rect x="222" y="208" width="64" height="22" rx="11" fill="#ff5a00"/>
      <text x="254" y="224" text-anchor="middle" font-family="Tajawal, sans-serif" font-weight="800" font-size="14" fill="#ffffff">مفتوح</text>
      <circle cx="226" cy="274" r="5" fill="#ff5a00"/>

      <rect x="18" y="332" width="324" height="8" rx="4" fill="#ff5a00"/>

      <g transform="translate(150 344)">
        <circle cx="16" cy="30" r="12" fill="#ffffff" stroke="#2b2b2b" stroke-width="4"/>
        <circle cx="96" cy="30" r="12" fill="#ffffff" stroke="#2b2b2b" stroke-width="4"/>
        <path d="M16 30h26l12-24h20l8 24" fill="none" stroke="#00e5ff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
        <rect x="-4" y="4" width="34" height="22" rx="5" fill="#ff3d81"/>
        <path d="M70 6h16" stroke="#2b2b2b" stroke-width="5" stroke-linecap="round"/>
      </g>
    </svg>`;
})(window.DK);
