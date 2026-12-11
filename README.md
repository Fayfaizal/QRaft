# QRaft

**Make, check and scan QR codes, and shrink PDFs. Free, and everything stays on your computer.**

QRaft is a free desktop app for **Windows, macOS and Linux** with three tools in one window:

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
| **QR scanner** | Paste a screenshot (Ctrl+V / ⌘V), drop or open an image, keep a list of scans, send a scanned link back to the generator |
| **PDF compressor** | Size goals (under 5 MB / under 20 MB), quality presets, grayscale, remove metadata, batch files. The original file is never overwritten |
| **Light and dark theme** | Follows your system, or choose one yourself |

![Scanning a QR code from a screenshot](docs/screenshots/scan.png)

![Compressing a 58 MB PDF to 430 KB](docs/screenshots/pdf-compress.png)

## Install

Download the file for your system from the [Releases](https://github.com/Fayfaizal/QRraft/releases) page.

| System | File |
|---|---|
| Windows 10 / 11 (64-bit) | `QRaft-Portable-<version>.exe` |
| macOS, Apple silicon (M1 and newer) | `QRaft-<version>-mac-arm64.dmg` |
| macOS, Intel | `QRaft-<version>-mac-x64.dmg` |
| Linux (64-bit), any distro | `QRaft-<version>-linux-x86_64.AppImage` |
| Debian / Ubuntu (64-bit) | `QRaft-<version>-linux-amd64.deb` |

### Windows

1. Download `QRaft-Portable-<version>.exe`.
2. Double-click it. QRaft is portable: there is no installer, and nothing is added to your system. Keep the file anywhere you like, for example on your desktop or a USB drive.

> **"Windows protected your PC":** QRaft is not code-signed, so SmartScreen may warn you the first time. Click **More info**, then **Run anyway**.

Ghostscript, used by the PDF compressor, is already included.

### macOS

1. Download the `.dmg` for your Mac (Apple menu > **About This Mac** shows whether you have an Apple chip or Intel).
2. Open it and drag **QRaft** into **Applications**.
3. Open QRaft. Because the app is not notarized by Apple, macOS blocks it the first time:
   - Go to **System Settings > Privacy & Security**, scroll down and click **Open Anyway** next to the message about QRaft.
   - If macOS says the app *"is damaged and can't be opened"*, run this once in Terminal, then open it again:
     ```bash
     xattr -cr /Applications/QRaft.app
     ```
4. For the PDF compressor, install Ghostscript with [Homebrew](https://brew.sh):
   ```bash
   brew install ghostscript
   ```

### Linux

**AppImage** (works on most distributions):

```bash
chmod +x QRaft-*-linux-x86_64.AppImage
./QRaft-*-linux-x86_64.AppImage
```

On Ubuntu 22.04 and newer, AppImages need FUSE 2: `sudo apt install libfuse2` (on Ubuntu 24.04: `libfuse2t64`).

**Debian / Ubuntu package:**

```bash
sudo apt install ./QRaft-*-linux-amd64.deb
```

For the PDF compressor, install Ghostscript if it is not there yet (`sudo apt install ghostscript`, `sudo dnf install ghostscript`, `sudo pacman -S ghostscript`). The `.deb` package installs it for you.

### Without Ghostscript

The QR maker and scanner always work. If Ghostscript cannot be found, the PDF tab shows **Ghostscript not found**; install it as above and restart QRaft.

### Uninstall

Delete the app (the `.exe`, `QRaft.app` or the AppImage; for the `.deb`, run `sudo apt remove qraft`). Settings are stored here, delete the folder too for a clean removal:

| System | Settings folder |
|---|---|
| Windows | `%APPDATA%\QRaft` |
| macOS | `~/Library/Application Support/QRaft` |
| Linux | `~/.config/QRaft` |

## Keyboard shortcuts

On macOS use **⌘** instead of **Ctrl**.

| Shortcut | Action |
|---|---|
| Ctrl+V | Scan a QR code from a copied screenshot |
| Ctrl+C | Copy the QR code as PNG |
| Ctrl+S | Export PNG |
| Ctrl+Shift+S | Export SVG |
| Ctrl+O | Add PDFs to compress |
| Ctrl+. | Show or hide the side panel |

## Build from source

You need [Node.js](https://nodejs.org/) (LTS) and Git.

```bash
git clone https://github.com/Fayfaizal/QRraft.git
cd QRraft
npm install
npm run vendor   # copies qrcode-generator and jsQR into src/vendor
npm start
```

### Ghostscript (for the PDF compressor)

- **macOS / Linux:** install it with your package manager as shown under [Install](#install). QRaft finds it automatically.
- **Windows:** the Ghostscript binaries are not stored in this repository. Download Ghostscript 10.08.0 (64-bit) from the [official release](https://github.com/ArtifexSoftware/ghostpdl-downloads/releases/tag/gs10080), then copy `gswin64c.exe` and `gsdll64.dll` to `gs/bin/`.

### Build the app

| Command | Output in `dist/` | Build on |
|---|---|---|
| `npm run dist:win` | `QRaft-Portable-<version>.exe` | Windows |
| `npm run dist:mac` | `QRaft-<version>-mac-arm64.dmg`, `...-x64.dmg` | macOS |
| `npm run dist:linux` | `.AppImage` and `.deb` | Linux |

### Releasing a new version

Builds for all three systems are made by GitHub Actions ([`.github/workflows/release.yml`](.github/workflows/release.yml)):

1. Raise `"version"` in `package.json` and commit.
2. Push a tag with the same number:
   ```bash
   git tag v1.4.0
   git push origin v1.4.0
   ```
3. GitHub builds Windows, macOS and Linux and creates a **draft release** with all files attached. Check it on the Releases page, then click **Publish**.

You can also start the workflow by hand from the **Actions** tab to test a build without making a release.

### Project layout

| Path | Contents |
|------|----------|
| `main.js` | Electron main process: window, IPC, settings, mini browser sandbox |
| `preload.js` | Safe bridge between the main process and the page |
| `pdf-compress.js` | PDF compression through Ghostscript |
| `link-preview.js` | Fetches title, image and icon for link previews |
| `src/` | User interface (HTML, CSS, JS) and vendored libraries |
| `scripts/` | Helper scripts: vendor, icon, test PDF |
| `.github/workflows/` | Builds for Windows, macOS and Linux |

## License

QRaft is released under the [MIT License](LICENSE).

Ghostscript is made by Artifex Software and licensed under the **AGPLv3** (see `gs/LICENSE.txt`).
Only the Windows build includes Ghostscript; on macOS and Linux QRaft uses the copy you install yourself.
If you share a build that includes Ghostscript, follow the AGPLv3 terms or get a commercial license from Artifex.
