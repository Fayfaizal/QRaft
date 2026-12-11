// Membuat PDF uji berisi teks + gambar beresolusi tinggi. Jalankan: electron scripts/make-test-pdf.js <output.pdf> [halaman]
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const out = path.resolve(process.argv[2] || 'test.pdf');
const pages = Number(process.argv[3] || 3);

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  body{font:14px Georgia,serif;margin:0}
  .page{page-break-after:always;padding:40px}
  img{width:100%;display:block;margin:16px 0}
</style></head><body>
${Array.from({ length: pages }, (_, i) => `<div class="page"><h1>Halaman ${i + 1}: Laporan uji kompresi</h1>
<p>${'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Teks ini harus tetap bisa dipilih dan dicari setelah dikompres. '.repeat(6)}</p>
<img id="img${i}"><p>${'Paragraf kedua untuk memastikan font ikut tertanam. '.repeat(5)}</p></div>`).join('')}
<script>
  for (let i = 0; i < ${pages}; i++) {
    const c = document.createElement('canvas'); c.width = 3000; c.height = 2000;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 3000, 2000);
    grd.addColorStop(0, 'hsl(' + (i * 70) + ',70%,55%)'); grd.addColorStop(1, 'hsl(' + (i * 70 + 140) + ',70%,35%)');
    g.fillStyle = grd; g.fillRect(0, 0, 3000, 2000);
    for (let k = 0; k < 900; k++) {
      g.fillStyle = 'hsla(' + Math.random() * 360 + ',80%,60%,0.35)';
      g.beginPath(); g.arc(Math.random() * 3000, Math.random() * 2000, 10 + Math.random() * 120, 0, 7); g.fill();
    }
    const d = g.getImageData(0, 0, 3000, 2000);
    for (let p = 0; p < d.data.length; p += 4) { const n = (Math.random() - 0.5) * 30; d.data[p] += n; d.data[p + 1] += n; d.data[p + 2] += n; }
    g.putImageData(d, 0, 0);
    document.getElementById('img' + i).src = c.toDataURL('image/png');
  }
</script></body></html>`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 900, height: 1200 });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  await new Promise((r) => setTimeout(r, 1500));
  const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true });
  fs.writeFileSync(out, pdf);
  console.log('PDF:', out, (pdf.length / 1048576).toFixed(1) + ' MB');
  app.quit();
});
