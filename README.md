# QRaft

Aplikasi desktop Windows (Electron) untuk:

- **QR Code Maker** — buat QR dari link atau teks, dengan logo, bentuk modul (square / rounded / dot), warna, tingkat toleransi kerusakan (L/M/Q/H), dan ekspor PNG hingga 4000 px.
- **QR Scanner** — pindai QR dari gambar, lengkap dengan pratinjau link.
- **PDF Compressor** — kompres PDF memakai Ghostscript (preset, target ukuran, grayscale, hapus metadata).

Tema terang / gelap mengikuti sistem.

## Menjalankan dari source

Butuh [Node.js](https://nodejs.org/) (LTS).

```powershell
npm install
npm run vendor   # salin qrcode-generator & jsQR ke src/vendor
npm start
```

### Ghostscript (untuk fitur PDF)

Binary Ghostscript tidak disimpan di repo. Unduh Ghostscript 10.08.0 (64-bit) dari
[rilis resmi](https://github.com/ArtifexSoftware/ghostpdl-downloads/releases/tag/gs10080),
lalu salin `gswin64c.exe` dan `gsdll64.dll` ke:

```
gs/bin/gswin64c.exe
gs/bin/gsdll64.dll
```

Tanpa Ghostscript, fitur QR tetap berjalan; hanya kompresi PDF yang tidak tersedia.

## Build .exe portable

```powershell
npm run dist
```

Hasilnya ada di `dist/QRaft-Portable-<versi>.exe`.

## Struktur

| Path | Isi |
|------|-----|
| `main.js` | Proses utama Electron, IPC, pengaturan |
| `preload.js` | Jembatan aman antara main dan renderer |
| `pdf-compress.js` | Kompresi PDF lewat Ghostscript |
| `link-preview.js` | Ambil judul/gambar/ikon untuk pratinjau link |
| `src/` | UI (HTML, CSS, JS) dan pustaka vendor |
| `scripts/` | Skrip bantu: vendor, ikon, PDF uji |
| `build/icon.png` | Ikon aplikasi |

## Lisensi

Kode QRaft dirilis di bawah [MIT](LICENSE).

Ghostscript adalah milik Artifex Software dan dilisensikan di bawah **AGPLv3** (lihat `gs/LICENSE.txt`).
Jika Anda membagikan build yang menyertakan Ghostscript, patuhi ketentuan AGPLv3 atau gunakan lisensi komersial dari Artifex.
