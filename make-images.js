/* يعيد توليد الأيقونات وصورة المشاركة (يتطلب playwright). node tools/make-images.js */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const asset = (p) => path.join(root, 'assets', p);

(async () => {
  global.window = global;
  global.DK = {};
  require(path.join(root, 'js/ui/illustration.js'));
  const logo = fs.readFileSync(asset('icons/favicon.svg'), 'utf8');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const shot = async (html, w, h, file, transparent) => {
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<body style="margin:0">${html}</body>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: asset(file), omitBackground: !!transparent });
  };
  const icon = (size, scale = 1, bg = 'transparent') =>
    `<div style="width:${size}px;height:${size}px;display:grid;place-items:center;background:${bg}"><div style="width:${size * scale}px;height:${size * scale}px">${logo}</div></div>`;
  await shot(icon(192), 192, 192, 'icons/icon-192.png', true);
  await shot(icon(512), 512, 512, 'icons/icon-512.png', true);
  await shot(icon(180, 1, '#ffffff'), 180, 180, 'icons/apple-touch-icon.png');
  await shot(icon(512, 0.8, '#ffffff'), 512, 512, 'icons/icon-maskable-512.png');
  await shot(`
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Alexandria:wght@800&display=swap">
    <div dir="rtl" style="width:1200px;height:630px;background:linear-gradient(135deg,#ff7a2e,#ff5a00 70%);color:#fff;font-family:Alexandria,'DejaVu Sans',sans-serif;position:relative;overflow:hidden">
      <div style="position:absolute;inset:24px;border:3px solid #ffffff;border-radius:34px;box-shadow:0 0 30px #ffffff66"></div>
      <div style="position:absolute;right:90px;top:120px;width:640px">
        <div style="font-size:100px;font-weight:800;line-height:1.5">أسواق المعتصم</div>
        <div style="font-size:38px;line-height:1.8;color:#fff1ea">سكاكر ومنظفات ومواد تموينية</div>
        <div style="display:inline-block;margin-top:28px;background:#ffffff;color:#ff5a00;border-radius:16px;padding:12px 30px;font-size:34px;font-weight:800">اطلب من حنينا - شارع السلطة</div>
      </div>
      <div style="position:absolute;left:80px;top:75px;width:432px;height:480px">${global.DK.illustration}</div>
    </div>`, 1200, 630, 'og-image.png');
  await browser.close();
  console.log('تم توليد الصور');
})();
