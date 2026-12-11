// Menyalin pustaka browser ke src/vendor supaya aplikasi tidak butuh node_modules saat dikemas.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = path.join(root, 'src', 'vendor');
fs.mkdirSync(out, { recursive: true });
const files = [
  ['node_modules/qrcode-generator/dist/qrcode.js', 'qrcode.js'],
  ['node_modules/jsqr/dist/jsQR.js', 'jsQR.js'],
];
for (const [from, to] of files) {
  fs.copyFileSync(path.join(root, from), path.join(out, to));
  console.log('vendor:', to);
}
