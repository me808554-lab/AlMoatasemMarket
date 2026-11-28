/* الاستخدام: node tools/set-url.js https://example.github.io/almutasim-souq */
const fs = require('fs');
const path = require('path');

const url = (process.argv[2] || '').replace(/\/+$/, '');
if (!/^https:\/\/[^\s"'<>]+$/.test(url)) {
  console.error('اكتب رابطاً يبدأ بـ https://');
  process.exit(1);
}
const root = path.join(__dirname, '..');
const edit = (file, fn) => {
  const p = path.join(root, file);
  fs.writeFileSync(p, fn(fs.readFileSync(p, 'utf8')));
};
edit('index.html', (s) => s
  .replace(/(property="og:url" content=")[^"]*"/, `$1${url}/"`)
  .replace(/(property="og:image" content=")[^"]*"/, `$1${url}/assets/og-image.png"`));
edit('js/config.js', (s) => s.replace(/siteUrl: '[^']*'/, `siteUrl: '${url}/'`));
console.log('تم ضبط الرابط:', url);
