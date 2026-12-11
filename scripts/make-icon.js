// Builds build/icon.png (512x512): a real QR code that reads "Created by Fayfaizal - 2026". Run: npm run icon
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const jsQR = require('jsqr');

const root = path.join(__dirname, '..');
const src = (p) => fs.readFileSync(path.join(root, p), 'utf8');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 512, height: 512, show: false, transparent: true, frame: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<html><body style="margin:0;background:transparent;overflow:hidden"></body></html>'));
  const svg = await win.webContents.executeJavaScript(`
    ${src('src/vendor/qrcode.js')}
    ${src('src/qr-render.js')}
    (() => {
      const mat = QRaft.makeMatrix(QRaft.CREDIT, 'M');
      const s = { margin: 2, shape: 'rounded', moduleScale: 0.9, solidFinders: true, darkColor: '#16161d', lightColor: '#ffffff', logo: null };
      const qr = QRaft.buildSVG(s, mat).svg.replace(/^<svg[^>]*>/, '').replace(/<\\/svg>$/, '');
      return '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">' +
        '<defs><clipPath id="tile"><rect x="16" y="16" width="480" height="480" rx="108"/></clipPath></defs>' +
        '<g clip-path="url(#tile)"><rect x="16" y="16" width="480" height="480" fill="#ffffff"/>' +
        '<g transform="translate(40 40) scale(0.54)">' + qr + '</g></g>' +
        '<rect x="16.5" y="16.5" width="479" height="479" rx="107.5" fill="none" stroke="#000" stroke-opacity="0.12"/></svg>';
    })()
  `);
  await win.webContents.executeJavaScript(`document.body.innerHTML = ${JSON.stringify(svg)}; true`);
  await new Promise((r) => setTimeout(r, 500));
  const img = (await win.capturePage({ x: 0, y: 0, width: 512, height: 512 })).resize({ width: 512, height: 512 });
  const { width, height } = img.getSize();
  const bgra = img.toBitmap();
  const rgba = new Uint8ClampedArray(bgra.length);
  for (let i = 0; i < bgra.length; i += 4) {
    // composite onto white so transparent corners do not confuse the decoder
    const a = bgra[i + 3] / 255;
    rgba[i] = bgra[i + 2] * a + 255 * (1 - a);
    rgba[i + 1] = bgra[i + 1] * a + 255 * (1 - a);
    rgba[i + 2] = bgra[i] * a + 255 * (1 - a);
    rgba[i + 3] = 255;
  }
  const res = jsQR(rgba, width, height);
  console.log('icon decodes to:', res ? JSON.stringify(res.data) : 'NOTHING');
  const out = path.join(root, 'build', 'icon.png');
  fs.writeFileSync(out, img.toPNG());
  console.log('icon:', out, img.getSize());
  app.quit();
});
