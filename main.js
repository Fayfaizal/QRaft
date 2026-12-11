const { app, BrowserWindow, ipcMain, dialog, clipboard, nativeImage, nativeTheme, shell, session } = require('electron');
const path = require('path');
const fs = require('fs');
const pdf = require('./pdf-compress');
const link = require('./link-preview');

pdf.setGhostscriptDir(app.isPackaged ? path.join(process.resourcesPath, 'gs') : path.join(__dirname, 'gs'));

const argVal = (name) => {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? path.resolve(a.slice(name.length + 3)) : null;
};
const selftestOut = argVal('selftest');
const selftestPdf = argVal('selftest-pdf');
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

let win;
nativeTheme.themeSource = 'system';
const PREVIEW_PARTITION = 'qraft-preview'; // no "persist:" prefix: cookies and storage vanish when the app closes

function lockDownPreview() {
  const ses = session.fromPartition(PREVIEW_PARTITION);
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  ses.on('will-download', (e) => e.preventDefault());
}

const webUrl = (u) => { try { return link.isWeb(new URL(u)); } catch { return false; } };

app.on('web-contents-created', (_e, contents) => {
  if (contents.getType() !== 'webview') return;
  // pop-ups open in the same little view instead of new windows
  contents.setWindowOpenHandler(({ url }) => {
    if (webUrl(url)) contents.loadURL(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (e, url) => { if (!webUrl(url)) e.preventDefault(); });
  contents.on('will-redirect', (e, url) => { if (!webUrl(url)) e.preventDefault(); });
});

// Native window buttons: traffic lights on macOS, the system caption buttons elsewhere.
// The overlay matches the toolbar background so the buttons sit flush on it.
const isMac = process.platform === 'darwin';
const overlayColors = () => (nativeTheme.shouldUseDarkColors
  ? { color: '#101012', symbolColor: '#f5f5f7' }
  : { color: '#ffffff', symbolColor: '#1d1d1f' });
const titleBar = () => (isMac
  ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 } }
  : { titleBarStyle: 'hidden', titleBarOverlay: { ...overlayColors(), height: 52 } });
// See-through sidebar: Mica on Windows 11, vibrancy on macOS. Linux has neither, so the page paints it solid.
const backdrop = () => {
  if (process.platform === 'win32') return { backgroundMaterial: 'mica', backgroundColor: '#00000000' };
  if (isMac) return { vibrancy: 'sidebar', visualEffectState: 'followWindow', backgroundColor: '#00000000' };
  return { backgroundColor: overlayColors().color };
};

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 1060,
    minHeight: 640,
    show: false,
    title: 'QRaft',
    ...titleBar(),
    ...backdrop(),
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: !selftestOut, // a background test window would otherwise skip frames
      webviewTag: true,                    // the preview panel's mini browser
    },
  });

  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  // The mini browser shows untrusted pages: no Node, no preload, own throwaway session, web links only.
  win.webContents.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload;
    prefs.nodeIntegration = false;
    prefs.nodeIntegrationInSubFrames = false;
    prefs.contextIsolation = true;
    prefs.sandbox = true;
    prefs.webSecurity = true;
    prefs.allowRunningInsecureContent = false;
    let ok = params.partition === PREVIEW_PARTITION;
    if (ok && params.src !== 'about:blank') {
      try { ok = link.isWeb(new URL(params.src)); } catch { ok = false; }
    }
    if (!ok) e.preventDefault();
  });

  if (!isMac) {
    const recolor = () => { if (!win.isDestroyed()) win.setTitleBarOverlay(overlayColors()); };
    nativeTheme.on('updated', recolor);
    win.once('closed', () => nativeTheme.off('updated', recolor));
  }

  if (selftestOut) {
    win.webContents.once('did-finish-load', async () => {
      try {
        await delay(600);
        const res = await win.webContents.executeJavaScript('window.__selfTest()');
        console.log('SELFTEST ' + JSON.stringify(res));
        await delay(500);
        const img = await win.capturePage();
        fs.writeFileSync(selftestOut, img.toPNG());
        console.log('SCREENSHOT ' + selftestOut);
        console.log('SELFTEST-SCAN ' + JSON.stringify(await win.webContents.executeJavaScript('window.__selfTestScanShot()')));
        await delay(600);
        const out1 = selftestOut.replace(/\.png$/i, '') + '-scan.png';
        fs.writeFileSync(out1, (await win.capturePage()).toPNG());
        console.log('SCREENSHOT ' + out1);
        if (selftestPdf) {
          const r2 = await win.webContents.executeJavaScript(`window.__selfTestPDF(${JSON.stringify(selftestPdf)})`);
          console.log('SELFTEST-PDF ' + JSON.stringify(r2));
          await delay(400);
          const out2 = selftestOut.replace(/\.png$/i, '') + '-pdf.png';
          fs.writeFileSync(out2, (await win.capturePage()).toPNG());
          console.log('SCREENSHOT ' + out2);
        }
      } catch (err) {
        console.log('SELFTEST ERROR ' + (err && err.stack ? err.stack : err));
      }
      app.quit();
    });
  }
}

// ---------- IPC ----------
ipcMain.handle('app:version', () => app.getVersion());

ipcMain.handle('settings:load', () => {
  if (selftestOut) return null; // the self-test never reads or touches the user's settings
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
  } catch {
    return null;
  }
});

ipcMain.handle('settings:save', async (_e, obj) => {
  if (selftestOut) return false;
  await fs.promises.writeFile(settingsFile(), JSON.stringify(obj));
  return true;
});

ipcMain.handle('file:save', async (_e, { defaultName, kind, data }) => {
  const filters = kind === 'svg' ? [{ name: 'SVG image', extensions: ['svg'] }] : [{ name: 'PNG image', extensions: ['png'] }];
  const r = await dialog.showSaveDialog(win, {
    title: kind === 'svg' ? 'Save as SVG' : 'Save as PNG',
    defaultPath: path.join(app.getPath('pictures'), defaultName),
    filters,
  });
  if (r.canceled || !r.filePath) return null;
  await fs.promises.writeFile(r.filePath, kind === 'svg' ? data : Buffer.from(data));
  return r.filePath;
});

ipcMain.handle('file:reveal', (_e, p) => {
  if (typeof p === 'string' && fs.existsSync(p)) shell.showItemInFolder(p);
});

ipcMain.handle('clipboard:png', (_e, data) => {
  clipboard.writeImage(nativeImage.createFromBuffer(Buffer.from(data)));
  return true;
});

ipcMain.handle('clipboard:text', (_e, text) => {
  clipboard.writeText(String(text));
  return true;
});

ipcMain.handle('clipboard:readImage', () => {
  const img = clipboard.readImage();
  return img.isEmpty() ? null : img.toPNG();
});

ipcMain.on('theme:set', (_e, t) => {
  nativeTheme.themeSource = ['light', 'dark'].includes(t) ? t : 'system';
});

ipcMain.handle('link:preview', (_e, url) => link.preview(url));

// QR content is untrusted: only ever hand plain web links to the browser
ipcMain.handle('link:open', async (_e, raw) => {
  let u;
  try { u = new URL(String(raw)); } catch { return false; }
  if (!link.isWeb(u)) return false;
  await shell.openExternal(u.href);
  return true;
});

// ---------- PDF ----------
const statPDF = (p) => {
  try {
    const st = fs.statSync(p);
    if (!st.isFile() || path.extname(p).toLowerCase() !== '.pdf') return null;
    return { path: p, name: path.basename(p), size: st.size };
  } catch {
    return null;
  }
};
const jobs = new Map();

ipcMain.handle('pdf:available', () => pdf.gsAvailable());

ipcMain.handle('pdf:pick', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Choose PDFs',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'PDF document', extensions: ['pdf'] }],
  });
  return r.canceled ? [] : r.filePaths.map(statPDF).filter(Boolean);
});

ipcMain.handle('pdf:stat', (_e, paths) => (Array.isArray(paths) ? paths : []).map(statPDF).filter(Boolean));

ipcMain.handle('pdf:pickDir', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose output folder', properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('pdf:compress', async (e, { id, file, opts }) => {
  const ac = new AbortController();
  jobs.set(id, ac);
  const send = (msg) => { if (!e.sender.isDestroyed()) e.sender.send('pdf:progress', { id, ...msg }); };
  try {
    const outDir = opts.outDir && fs.existsSync(opts.outDir) ? opts.outDir : null;
    const r = await pdf.compress(file, { ...opts, outDir }, {
      signal: ac.signal,
      onTotal: (total) => send({ total }),
      onPage: (page) => send({ page }),
      onAttempt: (attempt) => send({ attempt, page: 0 }),
    });
    return { ok: true, ...r };
  } catch (err) {
    return { ok: false, cancelled: ac.signal.aborted, error: err.message };
  } finally {
    jobs.delete(id);
  }
});

ipcMain.on('pdf:cancel', (_e, id) => {
  const ac = jobs.get(id);
  if (ac) ac.abort();
});

app.whenReady().then(() => {
  lockDownPreview();
  createWindow();
});
app.on('window-all-closed', () => app.quit());
