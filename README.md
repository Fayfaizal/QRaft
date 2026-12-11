# QRaft

**Make, check and scan QR codes, and shrink PDFs. Free, and everything stays on your computer.**

QRaft is a free Windows desktop app with three tools in one window:

- **QR code maker** with logo, shapes and colors
- **QR scanner** for screenshots and images
- **PDF compressor** for email attachments and upload forms

![QRaft: QR code maker with the built-in mini browser preview](docs/screenshots/qr-preview.png)

## Why QRaft

### See where a QR code goes before you scan it with your phone

Most QR makers only show you a picture. QRaft also opens the page the code points to in a **built-in mini browser**, sized like a phone screen. Before you print or share a code, you can check that:

- **the code works:** QRaft reads the finished image back. The **Readable** badge turns green only when the code really scans.
- **the link is right:** the page loads in front of you, so a typo or a dead link shows up right away.
- **the page is safe:** the preview runs in a locked-down sandbox. It has no access to your files, nothing it downloads is saved, and its cookies are wiped when you close QRaft. That makes it a safe place to open a link you are not sure about.

The scanner works the same way. Paste a screenshot of a QR code (for example from a poster, an email or a chat). QRaft shows what the code contains, and you can preview the page here before your phone ever opens it.

### Private by design

- **Nothing is uploaded.** QR codes are made, images are scanned and PDFs are compressed on your own computer.
- **No account, no tracking, no ads.**
- The only time QRaft goes online is when you open a page in the mini browser, just like visiting it in a normal browser.

### Free

QRaft is free to use. The code is open source under the MIT license.

## Features

| | |
|---|---|
| **QR code maker** | Link or text content, logo in the middle, square / rounded / dot modules, solid corners, custom colors, damage tolerance 7% to 30%, export PNG (up to 4000 px) or SVG, copy to clipboard |
| **Readability check** | Every code is scanned back automatically, so you know it works before you share it |
| **Mini browser preview** | Opens the link in a sandboxed, phone-sized browser |
| **QR scanner** | Paste a screenshot (Ctrl+V), drop or open an image, keep a list of scans, send a scanned link back to the generator |
| **PDF compressor** | Size goals (under 5 MB / under 20 MB), quality presets, grayscale, remove metadata, batch files. The original file is never overwritten |
| **Light and dark theme** | Follows Windows, or choose one yourself |

![Scanning a QR code from a screenshot](docs/screenshots/scan.png)

![Compressing a 58 MB PDF to 430 KB](docs/screenshots/pdf-compress.png)

## Install

**Requirements:** Windows 10 or 11, 64-bit.

1. Open the [Releases](https://github.com/Fayfaizal/QRraft/releases) page.
2. Download the latest `QRaft-Portable-<version>.exe`.
3. Double-click it. QRaft is portable: there is no installer, and nothing is added to your system. Put the file anywhere you like, for example on your desktop or a USB drive.

> **Windows SmartScreen:** because the app is not code-signed, Windows may show *"Windows protected your PC"* the first time. Click **More info**, then **Run anyway**.

To remove QRaft, delete the `.exe`. Your settings are kept in `%APPDATA%\QRaft`; delete that folder too if you want a clean removal.

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| Ctrl+V | Scan a QR code from a copied screenshot |
| Ctrl+C | Copy the QR code as PNG |
| Ctrl+S | Export PNG |
| Ctrl+Shift+S | Export SVG |
| Ctrl+O | Add PDFs to compress |
| Ctrl+. | Show or hide the side panel |

## Build from source

You need [Node.js](https://nodejs.org/) (LTS) and Windows.

```powershell
git clone https://github.com/Fayfaizal/QRraft.git
cd QRraft
npm install
npm run vendor   # copies qrcode-generator and jsQR into src/vendor
npm start
```

### Ghostscript (for the PDF compressor)

The Ghostscript binaries are not stored in this repository. Download Ghostscript 10.08.0 (64-bit) from the
[official release](https://github.com/ArtifexSoftware/ghostpdl-downloads/releases/tag/gs10080), then copy `gswin64c.exe` and `gsdll64.dll` to:

```
gs/bin/gswin64c.exe
gs/bin/gsdll64.dll
```

Without Ghostscript the QR tools still work; only PDF compression is unavailable.

### Build the portable .exe

```powershell
npm run dist
```

The file is written to `dist/QRaft-Portable-<version>.exe`.

### Project layout

| Path | Contents |
|------|----------|
| `main.js` | Electron main process: window, IPC, settings, mini browser sandbox |
| `preload.js` | Safe bridge between the main process and the page |
| `pdf-compress.js` | PDF compression through Ghostscript |
| `link-preview.js` | Fetches title, image and icon for link previews |
| `src/` | User interface (HTML, CSS, JS) and vendored libraries |
| `scripts/` | Helper scripts: vendor, icon, test PDF |

## License

QRaft is released under the [MIT License](LICENSE).

Ghostscript is made by Artifex Software and licensed under the **AGPLv3** (see `gs/LICENSE.txt`).
If you share a build that includes Ghostscript, follow the AGPLv3 terms or get a commercial license from Artifex.
