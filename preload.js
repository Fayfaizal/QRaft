const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,
  appVersion: () => ipcRenderer.invoke('app:version'),
  loadSettings: () => ipcRenderer.invoke('settings:load'),
  saveSettings: (obj) => ipcRenderer.invoke('settings:save', obj),
  saveFile: (opts) => ipcRenderer.invoke('file:save', opts),
  reveal: (p) => ipcRenderer.invoke('file:reveal', p),
  copyPNG: (bytes) => ipcRenderer.invoke('clipboard:png', bytes),
  copyText: (text) => ipcRenderer.invoke('clipboard:text', text),
  readClipboardImage: () => ipcRenderer.invoke('clipboard:readImage'),
  setTheme: (t) => ipcRenderer.send('theme:set', t),
  linkPreview: (url) => ipcRenderer.invoke('link:preview', url),
  openExternal: (url) => ipcRenderer.invoke('link:open', url),

  // PDF
  pathForFile: (file) => webUtils.getPathForFile(file),
  pdfAvailable: () => ipcRenderer.invoke('pdf:available'),
  pdfPick: () => ipcRenderer.invoke('pdf:pick'),
  pdfStat: (paths) => ipcRenderer.invoke('pdf:stat', paths),
  pdfPickDir: () => ipcRenderer.invoke('pdf:pickDir'),
  pdfCompress: (job) => ipcRenderer.invoke('pdf:compress', job),
  pdfCancel: (id) => ipcRenderer.send('pdf:cancel', id),
  onPdfProgress: (cb) => ipcRenderer.on('pdf:progress', (_e, m) => cb(m)),
});
