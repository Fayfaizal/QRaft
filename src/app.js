/* QRaft - UI logic */
(function () {
  'use strict';

  const api = window.api || null;
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const PLATFORM = (api && api.platform) || 'win32';
  const MAC = PLATFORM === 'darwin';
  const modKey = (e) => (MAC ? e.metaKey : e.ctrlKey); // Cmd on macOS, Ctrl elsewhere

  const DEFAULTS = {
    contentMode: 'link',
    link: 'example.com',
    text: '',
    ecl: 'H',
    shape: 'rounded',
    moduleScale: 0.92,
    margin: 2,
    solidFinders: true,
    darkColor: '#1c1c24',
    lightColor: '#ffffff',
    pngSize: 2000,
    logo: { enabled: true, image: null, shape: 'rounded', size: 0.18 },
    tab: 'qr',
    theme: 'system',
    panelOpen: true,
    panelTab: 'preview',
    pdf: {
      target: 0,
      preset: 'ebook',
      dpi: 150,
      quality: 70,
      mode: 'standard',
      grayscale: false,
      stripMeta: true,
      outDir: null,
    },
  };

  let state = clone(DEFAULTS);
  let last = null;           // { svg, width, height, logoBox }
  let lastMat = null;
  let saveTimer = 0, checkTimer = 0, panelTimer = 0, renderQueued = false, checkSeq = 0;
  let noSave = false;

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function merge(base, over) {
    const out = clone(base);
    if (!over || typeof over !== 'object') return out;
    for (const k of Object.keys(base)) {
      if (!(k in over)) continue;
      if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) out[k] = merge(base[k], over[k]);
      else out[k] = over[k];
    }
    return out;
  }
  const getPath = (p) => p.split('.').reduce((o, k) => (o == null ? o : o[k]), state);
  function setPath(p, v) {
    const keys = p.split('.');
    let o = state;
    while (keys.length > 1) o = o[keys.shift()];
    o[keys[0]] = v;
  }
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(label, cls, onClick) {
    const b = el('button', 'btn small' + (cls ? ' ' + cls : ''), label);
    b.addEventListener('click', onClick);
    return b;
  }

  // settings the renderer actually uses: a logo always forces the highest error correction
  const renderSettings = () => ({ ...state, ecl: state.logo.enabled ? 'H' : state.ecl });

  // ---------------- content: link or text ----------------
  const hasScheme = (t) => /^[a-z][a-z0-9+.-]*:\/\//i.test(t) || /^(mailto|tel|sms|smsto):/i.test(t);
  const BARE_LINK = /^(https?:\/\/)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#]\S*)?$/i;

  // what actually goes into the QR code
  function linkValue() {
    const t = state.link.trim();
    if (!t) return '';
    return hasScheme(t) ? t : 'https://' + t;
  }
  function linkProblem(v) {
    if (/\s/.test(state.link.trim())) return 'A link cannot contain spaces';
    let u;
    try { u = new URL(v); } catch { return 'That does not look like a web address'; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return 'Link mode is for web pages (http or https). Use Text mode for anything else.';
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return 'That does not look like a web address';
    return null;
  }
  function content() {
    if (state.contentMode === 'link') {
      const v = linkValue();
      return v && !linkProblem(v) ? v : '';
    }
    return state.text;
  }

  const ECL_NOTES = {
    L: '7%: smallest code, but a smudge or a crease can stop it scanning.',
    M: '15%: a good balance for screens and clean prints.',
    Q: '25%: survives scratches and folds better; the code gets denser.',
    H: '30%: most robust, and needed when a logo covers the middle.',
  };

  // ---------------- images ----------------
  function readImage(file, maxSide) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) return reject(new Error('Not an image file'));
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, maxSide / Math.max(img.naturalWidth || maxSide, img.naturalHeight || maxSide));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round((img.naturalWidth || maxSide) * k));
        c.height = Math.max(1, Math.round((img.naturalHeight || maxSide) * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/png'));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('The image could not be read')); };
      img.src = url;
    });
  }

  async function setLogoFromFile(file) {
    try {
      state.logo.image = await readImage(file, 512);
      state.logo.enabled = true;
      changed();
    } catch (e) { toast(e.message); }
  }

  let builtinThumb = '';
  function builtinLogoThumb() {
    if (!builtinThumb) builtinThumb = 'data:image/svg+xml,' + encodeURIComponent(QRaft.markSVG('#1c1c24'));
    return builtinThumb;
  }

  // ---------------- controls ----------------
  function bindControls() {
    for (const e of $$('[data-bind]')) {
      const path = e.dataset.bind;
      if (e.classList.contains('seg')) {
        e.addEventListener('click', (ev) => {
          const b = ev.target.closest('button');
          if (!b || b.disabled) return;
          const raw = b.dataset.value;
          setPath(path, /^\d+$/.test(raw) ? Number(raw) : raw);
          onBound(path);
          changed();
        });
      } else if (e.type === 'checkbox') {
        e.addEventListener('change', () => { setPath(path, e.checked); onBound(path); changed(); });
      } else if (e.type === 'range') {
        e.addEventListener('input', () => { setPath(path, Number(e.value)); onBound(path); changed(); });
      } else {
        e.addEventListener('input', () => { setPath(path, e.value); onBound(path); changed(); });
      }
    }
  }

  const PDF_PRESETS = { screen: { dpi: 72, quality: 50 }, ebook: { dpi: 150, quality: 70 }, printer: { dpi: 300, quality: 85 } };
  const PRESET_NOTES = {
    printer: 'Basic: light compression. Images stay at 300 dpi, so it still prints sharply.',
    ebook: 'Moderate: images at 150 dpi. Sharp on screen and fine for everyday printing.',
    screen: 'Strong: images at 72 dpi. Smallest file, meant for reading on screen or sending in chat.',
    custom: 'Set the image resolution and JPEG quality yourself.',
  };
  const TARGET_NOTES = {
    0: 'Choose how hard to compress.',
    5: 'For email attachments and upload forms. QRaft starts at the best quality and steps down until each file is under 5 MB.',
    20: 'For larger email attachments. QRaft starts at the best quality and steps down until each file is under 20 MB.',
  };
  const MODE_NOTES = {
    standard: 'Text stays selectable and searchable. Images inside the PDF are shrunk.',
    raster: 'Every page becomes an image. Best for scanned PDFs; text can no longer be selected.',
  };

  function onBound(path) {
    if (path === 'pdf.preset' && PDF_PRESETS[state.pdf.preset]) Object.assign(state.pdf, PDF_PRESETS[state.pdf.preset]);
    if (path === 'pdf.dpi' || path === 'pdf.quality') state.pdf.preset = 'custom';
    if (path === 'theme' && api) api.setTheme(state.theme);
  }

  function fmtOut(path, v, step) {
    if (path === 'logo.size' || path === 'moduleScale') return Math.round(v * 100) + '%';
    if (path === 'pdf.dpi') return v + ' dpi';
    return Number(step) >= 1 ? String(v) : Number(v).toFixed(2);
  }

  function syncControls() {
    for (const e of $$('[data-bind]')) {
      const path = e.dataset.bind;
      const v = getPath(path);
      if (e.classList.contains('seg')) {
        e.querySelectorAll('button').forEach((b) => b.classList.toggle('on', String(v) === b.dataset.value));
      } else if (e.type === 'checkbox') {
        e.checked = !!v;
      } else if (e.type === 'range') {
        e.value = v;
        e.style.setProperty('--p', ((v - e.min) / (e.max - e.min)) * 100 + '%');
        const out = e.nextElementSibling;
        if (out && out.tagName === 'OUTPUT') out.textContent = fmtOut(path, v, e.step);
      } else if (document.activeElement !== e) {
        e.value = v ?? '';
      }
    }
    for (const e of $$('[data-show]')) {
      const [key, vals] = e.dataset.show.split(':');
      e.hidden = !vals.split('|').includes(String(getPath(key)));
    }
    // error correction is locked to H while a logo is shown
    const locked = state.logo.enabled;
    $$('#eclSeg button').forEach((b) => {
      b.disabled = locked;
      b.classList.toggle('on', b.dataset.value === (locked ? 'H' : state.ecl));
    });
    $('#eclNote').textContent = 'How much of the code can be covered or damaged and still scan. ' +
      'The Readable check only tests the clean image on screen. ' + ECL_NOTES[locked ? 'H' : state.ecl];
    $('#contentNote').textContent = state.contentMode === 'link'
      ? 'Phones offer to open this page right away when they scan the code.'
      : 'Phones show this text. Select words and press B or I to style them; it works in any scanner app.';
    syncContentHints();
    // tabs
    $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.value === state.tab));
    $$('[data-tab]').forEach((e) => (e.hidden = e.dataset.tab !== state.tab));
    $('#window').classList.toggle('panel-open', state.panelOpen && state.tab === 'qr');
    $('#panelBtn').classList.toggle('on', state.panelOpen);
    $$('#panelTabs button').forEach((b) => b.classList.toggle('on', b.dataset.value === state.panelTab));
    $('#panelPreview').hidden = state.panelTab !== 'preview';
    $('#panelScan').hidden = state.panelTab !== 'scan';
    // pdf
    $('#presetNote').textContent = PRESET_NOTES[state.pdf.preset] || '';
    $('#targetNote').textContent = TARGET_NOTES[state.pdf.target] || '';
    $('#modeNote').textContent = (MODE_NOTES[state.pdf.mode] || '') +
      (state.pdf.target && state.pdf.mode === 'standard' ? ' To reach a size goal, pages may be turned into images as a last resort.' : '');
    $$('#outMode button').forEach((b) => b.classList.toggle('on', b.dataset.value === (state.pdf.outDir ? 'custom' : 'same')));
    $('#outDirRow').hidden = !state.pdf.outDir;
    $('#outDirText').textContent = state.pdf.outDir || '';
    $('#outDirText').title = state.pdf.outDir || '';
    // logo
    const ld = $('#logoDrop');
    ld.classList.add('has');
    ld.classList.toggle('custom', !!state.logo.image);
    $('#logoThumb').src = state.logo.image || builtinLogoThumb();
    ld.querySelector('strong').textContent = state.logo.image ? 'Replace logo' : 'Choose logo';
    $('#logoSub').textContent = state.logo.image ? 'or drag another image here' : 'Built-in logo. Drag an image to replace it';
  }

  function syncContentHints() {
    const lh = $('#linkHint');
    const v = linkValue();
    const p = v ? linkProblem(v) : null;
    lh.className = 'hint' + (p ? ' bad' : '');
    lh.textContent = !v ? '' : p || 'Opens ' + v;
    const th = $('#textHint');
    const onlyLink = BARE_LINK.test(state.text.trim());
    th.className = 'hint' + (onlyLink ? ' warn' : '');
    th.textContent = onlyLink
      ? 'This is only a link, so phone cameras will still offer to open it. Add some words around it, or use Link mode.'
      : '';
  }

  function changed() {
    syncControls();
    queueRender();
    scheduleSave();
  }

  function scheduleSave() {
    if (!api || noSave) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => api.saveSettings(state).catch(() => {}), 500);
  }

  // ---------------- text formatting ----------------
  function applyFormat(fmt) {
    const ta = $('#textInput');
    const s = ta.selectionStart, e = ta.selectionEnd;
    if (s === e) return toast('Select some text first');
    const rep = UniFmt.apply(ta.value.slice(s, e), fmt);
    ta.focus();
    // insertText keeps Ctrl+Z working
    if (!document.execCommand('insertText', false, rep)) {
      ta.setRangeText(rep, s, e, 'select');
      ta.dispatchEvent(new Event('input'));
    }
    ta.setSelectionRange(s, s + rep.length);
  }

  function setupFormatting() {
    $('#fmtbar').addEventListener('mousedown', (e) => e.preventDefault()); // keep the textarea selection
    $('#fmtbar').addEventListener('click', (e) => {
      const b = e.target.closest('[data-fmt]');
      if (b) applyFormat(b.dataset.fmt);
    });
    $('#textInput').addEventListener('keydown', (e) => {
      if (!modKey(e) || e.shiftKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'b') { e.preventDefault(); applyFormat('bold'); }
      else if (k === 'i') { e.preventDefault(); applyFormat('italic'); }
    });
  }

  // ---------------- render ----------------
  function queueRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => { renderQueued = false; render(); });
  }

  // byte-mode capacity of the largest QR code (version 40) at each damage tolerance
  const MAX_BYTES = { L: 2953, M: 2331, Q: 1663, H: 1273 };
  const EASY_BYTES = 300; // past this the code gets dense and hard to scan from a distance

  function updateCapacity(text, ecl, version) {
    const max = MAX_BYTES[ecl];
    const bytes = new TextEncoder().encode(text).length;
    const chars = Array.from(text).length;
    const n = (v) => v.toLocaleString('en-US');
    const over = bytes > max;
    const pct = Math.min(100, (bytes / max) * 100);
    $('#capBar').style.width = pct + '%';
    $('#capRow').className = 'cap' + (over ? ' bad' : bytes > EASY_BYTES ? ' warn' : '');
    $('#capUsed').textContent = bytes === chars
      ? `${n(chars)} / ${n(max)} characters`
      : `${n(chars)} characters · ${n(bytes)} / ${n(max)} bytes`;
    $('#capVer').textContent = version ? `version ${version}` : '';
    let note;
    if (over) note = `Too long by ${n(bytes - max)} bytes.` + (state.logo.enabled ? ' Turn the logo off or shorten it.' : ' Lower the damage tolerance or shorten it.');
    else if (bytes > EASY_BYTES) note = 'Long codes get dense. Under ~300 scans easily, even from a distance.';
    else if (bytes !== chars) note = 'Accented, emoji and styled letters use 2–4 bytes each.';
    else note = `Room for about ${n(max - bytes)} more plain letters.`;
    $('#capNote').textContent = note;
  }

  function render() {
    const stage = $('#stage');
    const text = content();
    const rs = renderSettings();
    schedulePanel();
    updateCapacity(text, rs.ecl, null);
    if (!text) {
      last = null;
      stage.classList.add('is-empty');
      const badLink = state.contentMode === 'link' && state.link.trim();
      setStatus(badLink ? 'bad' : 'idle', badLink ? 'Invalid link' : 'Nothing to encode');
      setButtons(false);
      $('#info').textContent = '—';
      return;
    }
    try {
      lastMat = QRaft.makeMatrix(text, rs.ecl);
    } catch (e) {
      last = null;
      stage.classList.add('is-empty');
      setStatus('bad', 'Too long');
      setButtons(false);
      return;
    }
    stage.classList.remove('is-empty');
    updateCapacity(text, rs.ecl, lastMat.version);
    last = QRaft.buildSVG(rs, lastMat);
    $('#preview').innerHTML = last.svg;
    setButtons(true);
    $('#info').textContent = `Version ${lastMat.version} · ${lastMat.n}×${lastMat.n} modules · ECL ${rs.ecl} · PNG ${state.pngSize}×${state.pngSize} px`;
    setStatus('idle', 'Checking…');
    clearTimeout(checkTimer);
    checkTimer = setTimeout(checkReadable, 300);
  }

  function setButtons(on) {
    ['#copyBtn', '#svgBtn', '#pngBtn'].forEach((s) => ($(s).disabled = !on));
  }

  function setStatus(kind, text) {
    const e = $('#status');
    e.className = 'status' + (kind === 'ok' ? ' ok' : kind === 'bad' ? ' bad' : '');
    e.querySelector('span').textContent = text;
  }

  async function rasterize(svgOut, targetW) {
    const blob = new Blob([svgOut.svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const w = Math.round(targetW);
      const h = Math.round((targetW * svgOut.height) / svgOut.width);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      return c;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // Checked at two sizes to mimic a camera close up and further away.
  // No inversion: most phone scanners cannot read light-on-dark codes.
  async function decodeAt(svgOut, expected, w) {
    const c = await rasterize(svgOut, w);
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    const res = jsQR(d.data, d.width, d.height, { inversionAttempts: 'dontInvert' });
    return !!res && res.data === expected;
  }
  async function decode(svgOut, expected) {
    for (const w of [900, 520]) if (!(await decodeAt(svgOut, expected, w))) return false;
    return true;
  }

  async function checkReadable() {
    if (!last) return;
    const seq = ++checkSeq;
    const snapshot = last, expected = content();
    let ok = false;
    try { ok = await decode(snapshot, expected); } catch { ok = false; }
    if (seq !== checkSeq) return;
    if (ok) setStatus('ok', 'Readable');
    else setStatus('bad', state.logo.enabled ? 'Hard to read: make the logo smaller' : 'Hard to read: increase color contrast');
  }

  // ---------------- export ----------------
  async function pngBytes(width) {
    const c = await rasterize(last, width);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    return new Uint8Array(await blob.arrayBuffer());
  }

  function baseName() {
    try {
      const u = new URL(content().trim());
      if (/^https?:$/.test(u.protocol)) return (u.hostname.replace(/^www\./, '').replace(/[^a-z0-9]+/gi, '-') + '-qr').toLowerCase();
    } catch { /* not a link */ }
    return 'qr-code';
  }

  async function exportPNG() {
    if (!last) return;
    try {
      const data = await pngBytes(state.pngSize);
      await saveOut(`${baseName()}.png`, 'png', data, new Blob([data], { type: 'image/png' }));
    } catch (e) { toast('PNG export failed: ' + e.message); }
  }

  async function exportSVG() {
    if (!last) return;
    await saveOut(`${baseName()}.svg`, 'svg', last.svg, new Blob([last.svg], { type: 'image/svg+xml' }));
  }

  async function saveOut(name, kind, data, blob) {
    if (api) {
      const p = await api.saveFile({ defaultName: name, kind, data });
      if (p) toast('Saved: ' + p, 'Show', () => api.reveal(p));
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
  }

  async function copyPNG() {
    if (!last) return;
    try {
      const data = await pngBytes(Math.min(state.pngSize, 2000));
      if (api) await api.copyPNG(data);
      else await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([data], { type: 'image/png' }) })]);
      toast('PNG copied to clipboard');
    } catch (e) { toast('Copy failed: ' + e.message); }
  }

  async function copyText(t) {
    try {
      if (api) await api.copyText(t); else await navigator.clipboard.writeText(t);
      toast('Copied');
    } catch (e) { toast('Copy failed: ' + e.message); }
  }

  // ---------------- toast ----------------
  let toastTimer = 0;
  function toast(msg, actionLabel, action) {
    const t = $('#toast');
    t.innerHTML = '';
    t.appendChild(el('span', '', msg));
    if (actionLabel) {
      const b = el('button', '', actionLabel);
      b.addEventListener('click', action);
      t.appendChild(b);
    }
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 3800);
  }

  // ---------------- content: what a scanner shows ----------------
  function classify(text) {
    const t = text.trim();
    if (/^https?:\/\/\S+$/i.test(t)) {
      try {
        const u = new URL(t);
        if (u.protocol === 'http:' || u.protocol === 'https:') return { type: 'url', label: 'Opens a web page', url: u.href };
      } catch { /* fall through */ }
    }
    if (/^mailto:/i.test(t)) return { type: 'other', label: 'Writes an email' };
    if (/^tel:/i.test(t)) return { type: 'other', label: 'Calls a phone number' };
    if (/^smsto?:/i.test(t)) return { type: 'other', label: 'Sends a text message' };
    if (/^WIFI:/i.test(t)) return { type: 'other', label: 'Joins a Wi-Fi network' };
    if (/^BEGIN:VCARD/i.test(t)) return { type: 'other', label: 'Adds a contact' };
    if (/^[a-z][a-z0-9+.-]*:\S/i.test(t) && !/\s/.test(t)) return { type: 'other', label: 'Opens a link (not a web page)' };
    return { type: 'text', label: 'Shows text' };
  }

  const previewCache = new Map();
  function getPreview(url) {
    if (!api) return Promise.resolve({ ok: false, error: 'Preview is only available in the desktop app' });
    if (!previewCache.has(url)) {
      const p = api.linkPreview(url).then((r) => { if (!r.ok) previewCache.delete(url); return r; });
      previewCache.set(url, p);
    }
    return previewCache.get(url);
  }

  async function loadPreview(box, url) {
    box.innerHTML = '';
    if (!navigator.onLine) {
      box.appendChild(el('div', 'lp-msg', 'Offline. Connect to the internet to preview this page.'));
      return;
    }
    box.appendChild(el('div', 'lp-msg busy', 'Loading preview…'));
    const r = await getPreview(url);
    if (!box.isConnected) return;
    box.innerHTML = '';
    if (!r.ok) {
      box.appendChild(el('div', 'lp-msg', "Couldn't load a preview: " + r.error));
      return;
    }
    const card = el('div', 'lp-card');
    if (r.image) {
      const img = el('img', 'lp-img');
      img.alt = '';
      img.src = r.image;
      card.appendChild(img);
    }
    const meta = el('div', 'lp-meta');
    const site = el('div', 'lp-site');
    if (r.icon) {
      const ic = el('img', 'lp-icon');
      ic.alt = '';
      ic.src = r.icon;
      site.appendChild(ic);
    }
    let host = '';
    try { host = new URL(r.finalUrl || url).hostname; } catch { /* ignore */ }
    site.appendChild(el('span', '', r.site || host));
    meta.appendChild(site);
    meta.appendChild(el('div', 'lp-title', r.title || host || url));
    if (r.description) meta.appendChild(el('div', 'lp-desc', r.description));
    let origHost = '';
    try { origHost = new URL(url).hostname; } catch { /* ignore */ }
    if (host && origHost && host !== origHost) meta.appendChild(el('div', 'lp-redirect', 'Redirects to ' + host));
    card.appendChild(meta);
    box.appendChild(card);
  }

  function resultCard(text, opts) {
    const kind = classify(text);
    const wrap = el('div', 'result');
    wrap.appendChild(el('span', 'chip ' + kind.type, kind.label));
    const actions = el('div', 'result-actions');
    if (kind.type === 'url') {
      const lp = el('div', 'lp');
      wrap.appendChild(lp);
      wrap.appendChild(el('div', 'result-url', kind.url));
      actions.appendChild(button('Open in browser', 'primary', () => api && api.openExternal(kind.url)));
      actions.appendChild(button('Copy link', '', () => copyText(kind.url)));
      if (opts.autoPreview) loadPreview(lp, kind.url);
      else {
        // scanned links are not fetched until asked: loading a page tells its owner you scanned it
        const b = button('Load preview', '', () => loadPreview(lp, kind.url));
        lp.appendChild(b);
      }
    } else {
      wrap.appendChild(el('div', 'result-text', text));
      actions.appendChild(button('Copy text', kind.type === 'text' ? 'primary' : '', () => copyText(text)));
    }
    if (opts.scanned) {
      actions.appendChild(button('Use in generator', '', () => {
        if (kind.type === 'url') { state.contentMode = 'link'; state.link = kind.url; } else { state.contentMode = 'text'; state.text = text; }
        state.panelTab = 'preview';
        changed();
        toast('Loaded into the generator');
      }));
    }
    wrap.appendChild(actions);
    return wrap;
  }

  // ---------------- preview panel: mini browser ----------------
  const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
  const PHONE_WIDTH = 390;
  let mini = null;

  function buildMiniBrowser() {
    const root = el('div', 'mini');
    const bar = el('div', 'mini-bar');
    const iconBtn = (title, path, onClick) => {
      const b = el('button', 'icon-btn');
      b.title = title;
      b.innerHTML = `<svg viewBox="0 0 16 16"><path d="${path}"/></svg>`;
      b.addEventListener('click', onClick);
      return b;
    };
    const back = iconBtn('Back', 'M10 3.5 5.5 8l4.5 4.5', () => mini.view.canGoBack() && mini.view.goBack());
    const reload = iconBtn('Reload', 'M12.5 8a4.5 4.5 0 1 1-1.3-3.2M12.5 3v2.5H10', () => mini.view.reload());
    const url = el('div', 'mini-url');
    const ext = iconBtn('Open in browser', 'M9 3h4v4M13 3 7.5 8.5M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3', () => api && api.openExternal(mini.current || mini.target));
    bar.append(back, reload, url, ext);
    const frame = el('div', 'mini-frame');
    const progress = el('div', 'mini-progress');
    const overlay = el('div', 'mini-overlay');
    const view = document.createElement('webview');
    view.setAttribute('partition', 'qraft-preview');
    view.setAttribute('useragent', MOBILE_UA);
    view.setAttribute('src', 'about:blank');
    frame.append(view, progress, overlay);
    root.append(bar, frame);

    const fit = () => {
      try { view.setZoomFactor(Math.max(0.3, frame.clientWidth / PHONE_WIDTH)); } catch { /* not ready yet */ }
    };
    view.addEventListener('dom-ready', () => {
      fit();
      mini.ready = true;
      flushMini();
    });
    new ResizeObserver(fit).observe(frame);
    view.addEventListener('did-start-loading', () => { root.classList.add('loading'); overlay.hidden = true; });
    view.addEventListener('did-stop-loading', () => root.classList.remove('loading'));
    view.addEventListener('did-navigate', (e) => { mini.current = e.url; setUrl(e.url); });
    view.addEventListener('did-navigate-in-page', (e) => { if (e.isMainFrame) { mini.current = e.url; setUrl(e.url); } });
    view.addEventListener('did-fail-load', (e) => {
      if (!e.isMainFrame || e.errorCode === -3) return; // -3: superseded by another navigation
      overlay.hidden = false;
      overlay.textContent = navigator.onLine
        ? "Couldn't open this page (" + (e.errorDescription || 'error ' + e.errorCode) + ').'
        : 'Offline. Connect to the internet to preview this page.';
    });
    const setUrl = (u) => {
      let shown = u;
      try { const x = new URL(u); shown = x.host + (x.pathname === '/' ? '' : x.pathname); } catch { /* keep raw */ }
      url.textContent = shown;
      url.title = u;
    };
    mini = { root, view, overlay, setUrl, target: null, current: null, pending: null, ready: false };
    return mini;
  }

  // a <webview> only accepts loadURL once its guest page exists, so navigation waits for dom-ready
  function flushMini() {
    if (!mini || !mini.ready || !mini.pending) return;
    const target = mini.pending;
    mini.pending = null;
    mini.view.loadURL(target).catch(() => { /* reported through did-fail-load */ });
  }

  function showInMini(target) {
    if (!mini) buildMiniBrowser();
    mini.target = target;
    mini.current = null;
    mini.setUrl(target);
    if (!navigator.onLine) {
      mini.overlay.hidden = false;
      mini.overlay.textContent = 'Offline. Connect to the internet to preview this page.';
      return;
    }
    mini.overlay.hidden = true;
    mini.pending = target;
    flushMini();
  }

  let panelKey = null;
  function schedulePanel() {
    clearTimeout(panelTimer);
    panelTimer = setTimeout(renderSelfPanel, 600);
  }
  function renderSelfPanel() {
    const value = content();
    const key = state.contentMode + '|' + value;
    if (key === panelKey) return;
    panelKey = key;
    const box = $('#selfResult');
    const head = $('#selfHead');
    const isLink = state.contentMode === 'link' && !!value;
    // the mini browser stays attached: moving a <webview> in the DOM restarts it
    if (!mini) buildMiniBrowser();
    if (!mini.root.parentNode) box.appendChild(mini.root);
    mini.root.hidden = !isLink;
    Array.from(box.children).forEach((c) => { if (c !== mini.root) c.remove(); });
    if (!value) { head.textContent = 'When scanned'; box.appendChild(el('div', 'lp-msg', 'Nothing to scan yet.')); return; }
    if (isLink) {
      head.textContent = 'When scanned, phones open this page';
      const actions = el('div', 'result-actions');
      actions.appendChild(button('Open in browser', 'primary', () => api && api.openExternal(value)));
      actions.appendChild(button('Copy link', '', () => copyText(value)));
      box.appendChild(actions);
      showInMini(value);
      return;
    }
    head.textContent = 'When scanned, phones show this text';
    const wrap = el('div', 'result');
    wrap.appendChild(el('div', 'result-text phone-text', value));
    const actions = el('div', 'result-actions');
    actions.appendChild(button('Copy text', '', () => copyText(value)));
    wrap.appendChild(actions);
    box.appendChild(wrap);
  }
  window.addEventListener('online', () => { panelKey = null; renderSelfPanel(); });

  function openPanel(tab) {
    if (state.tab !== 'qr') state.tab = 'qr';
    state.panelOpen = true;
    if (tab) state.panelTab = tab;
    changed();
  }

  // ---------------- scanning ----------------
  function decodeBitmap(bmp) {
    const W = bmp.width, H = bmp.height;
    const big = Math.max(W, H);
    const scales = [];
    for (const target of [2000, 1200, 800, 500]) {
      const k = Math.min(1, target / big);
      if (!scales.some((s) => Math.abs(s - k) < 0.05)) scales.push(k);
    }
    for (const k of scales) {
      const w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
      // white border: screenshots often crop the QR right at its edge
      const pad = Math.round(Math.max(w, h) * 0.08) + 8;
      const c = document.createElement('canvas');
      c.width = w + 2 * pad; c.height = h + 2 * pad;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.imageSmoothingQuality = 'high';
      g.drawImage(bmp, pad, pad, w, h);
      const d = g.getImageData(0, 0, c.width, c.height);
      const res = jsQR(d.data, d.width, d.height, { inversionAttempts: 'attemptBoth' });
      if (res && (res.data || (res.binaryData && res.binaryData.length))) return res.data;
    }
    return null;
  }

  // newest first; kept in memory only, never saved to disk
  const scans = [];
  const MAX_SCANS = 20;

  function removeScan(entry) {
    const i = scans.indexOf(entry);
    if (i < 0) return;
    scans.splice(i, 1);
    URL.revokeObjectURL(entry.thumbUrl);
    entry.node.remove();
    renderScanTools();
  }

  function renderScanTools() {
    const tools = $('#scanTools');
    tools.innerHTML = '';
    if (!scans.length) return;
    const failed = scans.filter((s) => s.status === 'fail').length;
    tools.appendChild(el('span', '', `${scans.length} scan${scans.length > 1 ? 's' : ''}` + (failed ? ` · ${failed} failed` : '')));
    const right = el('div', 'scan-tools-btns');
    if (failed) right.appendChild(button('Clear failed', '', () => scans.filter((s) => s.status === 'fail').forEach(removeScan)));
    right.appendChild(button('Clear all', '', () => [...scans].forEach(removeScan)));
    tools.appendChild(right);
  }

  async function scanBlob(blob) {
    openPanel('scan');
    const entry = { status: 'busy', thumbUrl: URL.createObjectURL(blob), text: null };
    const node = el('div', 'scan-entry busy');
    const head = el('div', 'se-head');
    const thumb = el('img', 'se-thumb');
    thumb.alt = '';
    thumb.src = entry.thumbUrl;
    const meta = el('div', 'se-meta');
    const title = el('strong', '', 'Scanning…');
    const time = el('span', '', new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    meta.append(title, time);
    const x = el('button', 'icon-btn');
    x.title = 'Remove';
    x.innerHTML = '<svg viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
    x.addEventListener('click', () => removeScan(entry));
    head.append(thumb, meta, x);
    const body = el('div', 'se-body');
    node.append(head, body);
    entry.node = node;
    scans.unshift(entry);
    $('#scanResult').prepend(node);
    while (scans.length > MAX_SCANS) removeScan(scans[scans.length - 1]);
    renderScanTools();

    let text = null, error = null;
    try {
      const bmp = await createImageBitmap(blob);
      text = decodeBitmap(bmp);
      bmp.close();
      if (text == null) error = 'No QR code found. Try a sharper or larger screenshot that shows the whole code.';
    } catch {
      error = 'That file is not an image this app can read.';
    }
    if (!scans.includes(entry)) return text;
    entry.status = error ? 'fail' : 'ok';
    entry.text = text;
    node.className = 'scan-entry ' + entry.status;
    if (error) {
      title.textContent = 'Failed';
      body.appendChild(el('div', 'se-error', error));
    } else {
      title.textContent = classify(text).label;
      body.appendChild(resultCard(text, { autoPreview: false, scanned: true }));
    }
    renderScanTools();
    return text;
  }

  async function pasteFromClipboard() {
    if (!api) return;
    const bytes = await api.readClipboardImage();
    if (!bytes) return toast('The clipboard has no image. Take a screenshot with Win+Shift+S first.');
    scanBlob(new Blob([bytes], { type: 'image/png' }));
  }

  function setupScan() {
    $('#scanPasteBtn').addEventListener('click', pasteFromClipboard);
    const input = $('#scanInput');
    const openPicker = () => input.click();
    $('#scanOpenBtn').addEventListener('click', openPicker);
    $('#scanDrop').addEventListener('click', openPicker);
    $('#scanDrop').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPicker(); } });
    input.addEventListener('change', () => { if (input.files[0]) scanBlob(input.files[0]); input.value = ''; });

    window.addEventListener('paste', (e) => {
      const items = Array.from((e.clipboardData && e.clipboardData.items) || []);
      const item = items.find((i) => i.kind === 'file' && i.type.startsWith('image/'));
      if (!item) return;
      e.preventDefault();
      scanBlob(item.getAsFile());
    });

    $$('#panelTabs button').forEach((b) => b.addEventListener('click', () => { state.panelTab = b.dataset.value; changed(); }));
    $('#panelBtn').addEventListener('click', () => { state.panelOpen = !state.panelOpen; changed(); });
  }

  // ---------------- drag & drop ----------------
  const imageFiles = (e) => Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
  const pdfFilesOf = (e) => Array.from(e.dataTransfer.files).filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');

  function setupDrops() {
    const logoInput = $('#logoInput');
    const ld = $('#logoDrop');
    ld.addEventListener('click', (e) => { if (!e.target.closest('.x')) logoInput.click(); });
    ld.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ld.click(); } });
    $('#logoRemove').addEventListener('click', () => { state.logo.image = null; changed(); });
    logoInput.addEventListener('change', () => { if (logoInput.files[0]) setLogoFromFile(logoInput.files[0]); logoInput.value = ''; });
    ld.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); ld.classList.add('over'); });
    ld.addEventListener('dragleave', (e) => { if (!ld.contains(e.relatedTarget)) ld.classList.remove('over'); });
    ld.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation();
      ld.classList.remove('over');
      const f = imageFiles(e)[0];
      if (f) setLogoFromFile(f); else toast('Drop an image file (PNG, JPG, SVG, WebP)');
    });

    // highlight whichever area the file will land in
    const veil = (area) => {
      area.addEventListener('dragover', () => area.classList.add('over'));
      area.addEventListener('dragleave', (e) => { if (!area.contains(e.relatedTarget)) area.classList.remove('over'); });
      area.addEventListener('drop', () => area.classList.remove('over'));
    };
    veil($('#stage'));
    veil($('#pdfStage'));
    veil($('#scanDrop'));

    // anywhere else: PDFs go to the compressor, images get scanned
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      const pdfs = pdfFilesOf(e);
      if (pdfs.length) { state.tab = 'pdf'; changed(); addPdfFiles(pdfs); return; }
      const imgs = imageFiles(e);
      if (imgs.length) scanBlob(imgs[0]);
      else if (e.dataTransfer.files.length) toast('Drop an image to scan or a PDF to compress');
    });
  }

  function setupKeys() {
    window.addEventListener('keydown', (e) => {
      if (!modKey(e)) return;
      const k = e.key.toLowerCase();
      const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'range';
      if (k === 'o') {
        e.preventDefault();
        if (state.tab === 'pdf') pickPdfs(); else { openPanel('scan'); $('#scanInput').click(); }
        return;
      }
      if (state.tab === 'pdf') return;
      if (k === '.') { e.preventDefault(); state.panelOpen = !state.panelOpen; changed(); }
      else if (k === 's') { e.preventDefault(); e.shiftKey ? exportSVG() : exportPNG(); }
      else if (k === 'c' && !typing && !window.getSelection().toString()) { e.preventDefault(); copyPNG(); }
    });
  }

  // ---------------- PDF ----------------
  const pdfItems = [];
  let pdfSeq = 0, pdfRunning = false, pdfCurrent = null, pdfStopAll = false, gsOk = true;

  function fmtPct(part, whole) {
    const p = (100 * part) / whole;
    return p >= 99 || p < 1 ? p.toFixed(1) : String(Math.round(p));
  }

  function fmtSize(b) {
    if (b >= 1048576) return (b / 1048576).toFixed(b >= 104857600 ? 0 : 1) + ' MB';
    return Math.max(1, Math.round(b / 1024)) + ' KB';
  }

  async function addPdfFiles(files) {
    if (!api) return;
    const paths = files.map((f) => { try { return api.pathForFile(f); } catch { return null; } }).filter(Boolean);
    addPdfPaths(await api.pdfStat(paths));
  }

  function addPdfPaths(list) {
    let added = 0;
    for (const f of list) {
      if (pdfItems.some((i) => i.path === f.path)) continue;
      pdfItems.push({ id: ++pdfSeq, ...f, status: 'queued', page: 0, total: null });
      added++;
    }
    if (!added && list.length) toast('That file is already in the list');
    renderPdf();
  }

  async function pickPdfs() {
    if (!api) return;
    addPdfPaths(await api.pdfPick());
  }

  const ICONS = {
    x: '<svg viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>',
    folder: '<svg viewBox="0 0 16 16"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h3l1.5 1.5h4.5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z"/></svg>',
  };

  function rowHTML(it) {
    let sub = '', badge = '', bar = '', acts = '';
    const size = fmtSize(it.size);
    switch (it.status) {
      case 'queued': sub = `${size} · Waiting`; break;
      case 'working': {
        const a = it.attempt;
        const tryText = a ? ` · Try ${a.step}: ${a.dpi} dpi${a.mode === 'raster' ? ', as images' : ''}` : '';
        sub = (it.total ? `${size} · Page ${Math.min(it.page, it.total)} of ${it.total}` : `${size} · Working…`) + tryText;
        bar = it.total
          ? `<div class="bar"><i style="width:${Math.round((100 * Math.min(it.page, it.total)) / it.total)}%"></i></div>`
          : '<div class="bar indet"><i></i></div>';
        break;
      }
      case 'done': {
        const pct = fmtPct(it.inSize - it.outSize, it.inSize);
        sub = `${fmtSize(it.inSize)} → ${fmtSize(it.outSize)}`;
        if (it.targetMB && it.fits) sub += ` · under ${it.targetMB} MB` + (it.used ? ` at ${it.used.dpi} dpi${it.used.mode === 'raster' ? ', pages as images' : ''}` : '');
        if (it.targetMB && it.fits === false) sub += ` · still over ${it.targetMB} MB, this is the smallest it gets`;
        badge = it.targetMB && it.fits === false
          ? `<span class="badge warn">−${pct}%</span>`
          : `<span class="badge good">−${pct}%</span>`;
        acts = `<button class="icon-btn" data-act="reveal" title="Show in folder">${ICONS.folder}</button>`;
        break;
      }
      case 'skipped':
        sub = it.fits
          ? `${size} · Already under ${it.targetMB} MB, nothing to do.`
          : `Already optimal. The result was not smaller (${fmtSize(it.outSize)}), so it was not saved.`;
        badge = it.fits ? '<span class="badge good">Fits</span>' : '<span class="badge flat">0%</span>';
        break;
      case 'cancelled': sub = `${size} · Cancelled`; break;
      case 'error': sub = it.error || 'Failed'; badge = '<span class="badge bad">Failed</span>'; break;
    }
    const xTitle = it.status === 'working' ? 'Cancel' : 'Remove from list';
    acts += `<button class="icon-btn" data-act="${it.status === 'working' ? 'cancel' : 'remove'}" title="${xTitle}">${ICONS.x}</button>`;
    const div = document.createElement('div');
    div.textContent = it.name;
    const safeName = div.innerHTML;
    div.textContent = sub;
    const safeSub = div.innerHTML;
    return `<div class="pdf-row" data-id="${it.id}">
      <div class="ficon">PDF</div>
      <div class="meta"><div class="name" title="${safeName}">${safeName}</div>
        <div class="sub${it.status === 'error' ? ' err' : ''}" title="${safeSub}">${safeSub}</div>${bar}</div>
      ${badge || '<span></span>'}
      <div class="row-actions">${acts}</div></div>`;
  }

  function renderPdf() {
    const stage = $('#pdfStage');
    stage.classList.toggle('has-files', pdfItems.length > 0);
    const list = $('#pdfList');
    const kept = pdfItems.filter((i) => i.status === 'done');
    const saved = kept.reduce((s, i) => s + (i.inSize - i.outSize), 0);
    const inTotal = kept.reduce((s, i) => s + i.inSize, 0);
    list.innerHTML = pdfItems.length
      ? `<div class="pdf-card">${pdfItems.map(rowHTML).join('')}</div>
         <div class="pdf-summary"><span>${pdfItems.length} file${pdfItems.length > 1 ? 's' : ''}${kept.length ? ` · ${kept.length} done` : ''}</span>
         ${kept.length ? `<span>Saved <strong>${fmtSize(saved)}</strong> (${fmtPct(saved, inTotal)}%)</span>` : '<span></span>'}</div>`
      : '';

    const run = $('#pdfRunBtn');
    run.querySelector('span').textContent = pdfRunning ? 'Cancel' : 'Compress';
    run.classList.toggle('primary', !pdfRunning);
    run.disabled = !gsOk || (!pdfRunning && !pdfItems.length);
    $('#pdfClearBtn').disabled = pdfRunning || !pdfItems.length;

    const st = $('#pdfStatus');
    const doneCount = pdfItems.filter((i) => ['done', 'skipped', 'error', 'cancelled'].includes(i.status)).length;
    st.title = '';
    if (!gsOk) {
      st.className = 'status bad'; st.querySelector('span').textContent = 'Ghostscript not found';
      if (PLATFORM === 'darwin') st.title = 'Install it with Homebrew: brew install ghostscript, then restart QRaft';
      else if (PLATFORM === 'linux') st.title = 'Install it with your package manager, e.g. sudo apt install ghostscript, then restart QRaft';
    }
    else if (pdfRunning) { st.className = 'status busy'; st.querySelector('span').textContent = `Working ${Math.min(doneCount + 1, pdfItems.length)}/${pdfItems.length}`; }
    else if (kept.length) { st.className = 'status ok'; st.querySelector('span').textContent = 'Done'; }
    else { st.className = 'status'; st.querySelector('span').textContent = 'Ready'; }
    $('#pdfInfo').textContent = pdfItems.length
      ? `${pdfItems.length} file${pdfItems.length > 1 ? 's' : ''} · ${fmtSize(pdfItems.reduce((s, i) => s + i.size, 0))}`
      : 'No files yet';
  }

  async function runPdfQueue() {
    if (!api || !gsOk) return;
    if (pdfRunning) {
      pdfStopAll = true;
      if (pdfCurrent) api.pdfCancel(pdfCurrent.id);
      return;
    }
    let todo = pdfItems.filter((i) => i.status !== 'done' && i.status !== 'skipped');
    if (!todo.length) todo = [...pdfItems]; // everything finished: run again with the current settings
    todo.forEach((i) => { i.status = 'queued'; i.error = null; });
    pdfRunning = true;
    pdfStopAll = false;
    renderPdf();
    for (const it of todo) {
      if (pdfStopAll) break;
      if (!pdfItems.includes(it)) continue;
      Object.assign(it, { status: 'working', page: 0, total: null });
      pdfCurrent = it;
      renderPdf();
      const targetMB = state.pdf.target || 0;
      // decimal megabytes, the stricter reading of "5 MB" used by most upload limits
      const opts = { ...state.pdf, targetBytes: targetMB * 1000 * 1000 };
      it.attempt = null;
      const r = await api.pdfCompress({ id: it.id, file: it.path, opts });
      if (r.ok) Object.assign(it, { status: r.kept ? 'done' : 'skipped', inSize: r.inSize, outSize: r.outSize, output: r.output, targetMB, fits: r.fits, used: r.used });
      else Object.assign(it, { status: r.cancelled ? 'cancelled' : 'error', error: r.error });
      renderPdf();
    }
    pdfRunning = false;
    pdfCurrent = null;
    renderPdf();
    const ok = todo.filter((i) => i.status === 'done');
    if (pdfStopAll) toast('Compression stopped');
    else if (ok.length) {
      const saved = ok.reduce((s, i) => s + (i.inSize - i.outSize), 0);
      const dir = ok[0].output;
      toast(`${ok.length} PDF${ok.length > 1 ? 's' : ''} done · saved ${fmtSize(saved)}`, 'Show', () => api.reveal(dir));
    }
  }

  function setupPdf() {
    $$('#tabs button').forEach((b) => b.addEventListener('click', () => { state.tab = b.dataset.value; changed(); }));
    $('#pdfPickBtn').addEventListener('click', pickPdfs);
    $('#pdfAddBtn').addEventListener('click', pickPdfs);
    $('#pdfRunBtn').addEventListener('click', runPdfQueue);
    $('#pdfClearBtn').addEventListener('click', () => { if (!pdfRunning) { pdfItems.length = 0; renderPdf(); } });
    $('#pdfList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const id = Number(b.closest('.pdf-row').dataset.id);
      const it = pdfItems.find((i) => i.id === id);
      if (!it) return;
      if (b.dataset.act === 'reveal' && it.output) api.reveal(it.output);
      else if (b.dataset.act === 'cancel') api.pdfCancel(id);
      else if (b.dataset.act === 'remove') { pdfItems.splice(pdfItems.indexOf(it), 1); renderPdf(); }
    });
    const pickDir = async () => {
      const d = await api.pdfPickDir();
      if (d) { state.pdf.outDir = d; changed(); }
    };
    $('#outMode').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.value === 'same') { state.pdf.outDir = null; changed(); } else pickDir();
    });
    $('#outDirBtn').addEventListener('click', pickDir);
    if (api) {
      api.onPdfProgress((m) => {
        const it = pdfItems.find((i) => i.id === m.id);
        if (!it) return;
        if ('total' in m) it.total = m.total;
        if (m.attempt) { it.attempt = m.attempt; it.page = 0; }
        if (m.page) it.page = m.page;
        renderPdf();
      });
      api.pdfAvailable().then((ok) => { gsOk = ok; renderPdf(); });
    }
    renderPdf();
  }

  // ---------------- self-test (run from main.js --selftest) ----------------
  function sampleLogo(w = 256, h = 256) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#ff6a3d'); grad.addColorStop(1, '#c2185b');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.font = `bold ${Math.round(h * 0.6)}px Segoe UI`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('F', w / 2, h * 0.55);
    return c.toDataURL('image/png');
  }

  // fake desktop screenshot with a small QR somewhere in it
  async function fakeScreenshot(svgOut, qrPx) {
    const qr = await rasterize(svgOut, qrPx);
    const c = document.createElement('canvas');
    c.width = 1920; c.height = 1080;
    const g = c.getContext('2d');
    g.fillStyle = '#2b2d42'; g.fillRect(0, 0, 1920, 1080);
    g.fillStyle = '#edf2f4'; g.fillRect(200, 120, 1500, 840);
    g.fillStyle = '#8d99ae';
    for (let i = 0; i < 18; i++) g.fillRect(260, 180 + i * 40, 600 + ((i * 97) % 500), 14);
    g.drawImage(qr, 1180, 420);
    return new Promise((r) => c.toBlob(r, 'image/png'));
  }

  const waitFor = (fn, ms) => new Promise((resolve) => {
    const t0 = Date.now();
    const tick = () => (fn() || Date.now() - t0 > ms ? resolve(fn()) : setTimeout(tick, 100));
    tick();
  });

  window.__selfTest = async function () {
    await ready;
    noSave = true;
    const saved = clone(state);
    const logo = (o) => ({ logo: { ...saved.logo, enabled: true, ...o } });
    const asText = (t) => ({ contentMode: 'text', text: t });
    const cases = [
      { name: 'square-no-logo', shape: 'square', moduleScale: 1, logo: { ...saved.logo, enabled: false } },
      { name: 'dot-no-logo', shape: 'dot', moduleScale: 0.85, logo: { ...saved.logo, enabled: false } },
      { name: 'builtin-rounded-18', ...logo({ shape: 'rounded', size: 0.18 }) },
      { name: 'builtin-circle-18', ...logo({ shape: 'circle', size: 0.18 }) },
      { name: 'builtin-square-26', ...logo({ shape: 'square', size: 0.26 }) },
      { name: 'dot+circle-26', shape: 'dot', moduleScale: 0.85, ...logo({ shape: 'circle', size: 0.26 }) },
      { name: 'image-circle-22', ...logo({ shape: 'circle', size: 0.22, image: sampleLogo() }) },
      { name: 'image-rounded-26', ...logo({ shape: 'rounded', size: 0.26, image: sampleLogo() }) },
      { name: 'wide-image-square-26', ...logo({ shape: 'square', size: 0.26, image: sampleLogo(512, 180) }) },
      { name: 'dot+image-circle-26', shape: 'dot', moduleScale: 0.85, ...logo({ shape: 'circle', size: 0.26, image: sampleLogo() }) },
      { name: 'dot+builtin-circle-22', shape: 'dot', moduleScale: 0.85, ...logo({ shape: 'circle', size: 0.22 }) },
      { name: 'dot+builtin-rounded-26', shape: 'dot', moduleScale: 0.85, ...logo({ shape: 'rounded', size: 0.26 }) },
      { name: 'dot+image-square-22', shape: 'dot', moduleScale: 0.85, ...logo({ shape: 'square', size: 0.22, image: sampleLogo() }) },
      { name: 'link-no-scheme', contentMode: 'link', link: 'promptdirector.online', ...logo({}) },
      { name: 'long-url', contentMode: 'link', link: 'https://example.co.id/products/catalog?category=prints&color=red&size=large&ref=desktop-app-2026', ...logo({}) },
      { name: 'text-unicode', ...asText('Ünïcödé text ✓ — hello 你好'), ...logo({}) },
      { name: 'styled-text', ...asText(UniFmt.apply('Hello', 'heading') + '\n' + UniFmt.apply('Meeting at 10', 'bold') + ' in ' + UniFmt.apply('room B', 'italic')), ...logo({ shape: 'circle' }) },
    ];
    const results = [];
    for (const c of cases) {
      state = merge(saved, c);
      render();
      let ok;
      try {
        ok = { encoded: content(), w900: await decodeAt(last, content(), 900), w520: await decodeAt(last, content(), 520) };
      } catch (e) { ok = 'error: ' + e.message; }
      results.push({ case: c.name, version: lastMat && lastMat.version, readable: ok });
    }

    // link and text modes
    state = merge(saved, { contentMode: 'link', link: 'not a link' });
    changed(); render();
    results.push({ case: 'invalid-link', ok: content() === '' && $('#status').textContent === 'Invalid link', hint: $('#linkHint').textContent });
    state = merge(saved, asText('promptdirector.online'));
    changed(); render();
    results.push({ case: 'text-only-link-warns', ok: $('#textHint').classList.contains('warn') });

    const plainBack = UniFmt.apply(UniFmt.apply('Abc 123 xyz', 'bolditalic'), 'plain');
    results.push({ case: 'format-roundtrip', ok: plainBack === 'Abc 123 xyz' });

    // the built-in logo must never be decodable on its own, or scanners could pick it instead of the real code
    for (const shape of ['rounded', 'circle', 'square']) {
      state = merge(saved, logo({ shape, size: 0.18, image: null }));
      render();
      const big = await rasterize(last, 2000);
      const k = 2000 / last.width, b = last.logoBox;
      const side = Math.round(b.L * k * 1.25);
      const crop = document.createElement('canvas');
      crop.width = crop.height = side;
      crop.getContext('2d').drawImage(big, Math.round(b.cx * k - side / 2), Math.round(b.cy * k - side / 2), side, side, 0, 0, side, side);
      const d = crop.getContext('2d').getImageData(0, 0, side, side);
      const r = jsQR(d.data, side, side);
      results.push({ case: 'builtin-mark-not-decodable-' + shape, read: r ? r.data : null, ok: !r });
    }

    // scanner: a 260 px QR inside a 1920x1080 screenshot, then an image with no QR
    state = merge(saved, {});
    render();
    const shot = await fakeScreenshot(last, 260);
    const got = await scanBlob(shot);
    results.push({ case: 'scan-screenshot', ok: got === content(), got });
    const blank = document.createElement('canvas');
    blank.width = 400; blank.height = 300;
    blank.getContext('2d').fillRect(0, 0, 400, 300);
    await scanBlob(await new Promise((r) => blank.toBlob(r, 'image/png')));
    await scanBlob(new Blob(['not an image'], { type: 'image/png' }));
    const failedBefore = scans.filter((s) => s.status === 'fail').length;
    const clearBtn = Array.from($('#scanTools').querySelectorAll('button')).find((b) => b.textContent === 'Clear failed');
    if (clearBtn) clearBtn.click();
    results.push({ case: 'clear-failed', ok: failedBefore === 2 && scans.length === 1 && scans[0].status === 'ok', failedBefore, left: scans.length });

    if (api) {
      const p = await api.linkPreview('https://example.com');
      results.push({ case: 'link-preview-card', ok: p.ok, title: p.title, error: p.error });
    }

    state = saved;
    state.panelTab = 'preview';
    state.panelOpen = true;
    panelKey = null;
    changed();
    render();
    const png = await pngBytes(2000);
    results.push({ case: 'export-png-2000', bytes: png.length, svgBytes: last.svg.length });
    await checkReadable();
    renderSelfPanel();
    if (mini) {
      await waitFor(() => { try { return /^https?:/.test(mini.view.getURL()) && !mini.view.isLoading(); } catch { return false; } }, 15000);
      let title = null;
      try { title = mini.view.getTitle(); } catch (e) { title = 'error: ' + e.message; }
      results.push({ case: 'mini-browser', ok: /^https?:/.test(mini.current || '') && !/^error|about:blank/.test(title), title, url: mini.current });
    } else {
      results.push({ case: 'mini-browser', ok: false, note: 'not built' });
    }
    return results;
  };

  window.__selfTestScanShot = async function () {
    const keep = clone(state);
    state.link = 'https://github.com';
    render();
    const shot = await fakeScreenshot(last, 300);
    state = keep;
    render();
    const got = await scanBlob(shot);
    state.theme = 'light';
    onBound('theme');
    changed();
    return { got, panelTab: state.panelTab, scans: scans.length };
  };

  window.__selfTestPDF = async function (file) {
    await ready;
    noSave = true;
    state.tab = 'pdf';
    state.pdf.preset = 'ebook';
    state.pdf.target = 5;
    onBound('pdf.preset');
    changed();
    const dir = file.replace(/[\\/][^\\/]+$/, '');
    addPdfPaths(await api.pdfStat([file, dir + '\\rusak.pdf']));
    await runPdfQueue();
    return pdfItems.map((i) => ({ name: i.name, status: i.status, inSize: i.inSize, outSize: i.outSize, pages: i.total, fits: i.fits, used: i.used, error: i.error }));
  };

  // ---------------- init ----------------
  let markReady;
  const ready = new Promise((r) => (markReady = r));

  // macOS: show ⌘ instead of Ctrl+ in tooltips and hints
  function macShortcutLabels() {
    $$('[title*="Ctrl+"]').forEach((el) => { el.title = el.title.replace(/Ctrl\+/g, '⌘'); });
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.nodeValue.includes('Ctrl+')) n.nodeValue = n.nodeValue.replace(/Ctrl\+/g, '⌘');
    }
  }

  async function init() {
    document.body.classList.add('platform-' + PLATFORM);
    if (MAC) macShortcutLabels();
    bindControls();
    setupFormatting();
    setupDrops();
    setupScan();
    setupKeys();
    setupPdf();
    $('#pngBtn').addEventListener('click', exportPNG);
    $('#svgBtn').addEventListener('click', exportSVG);
    $('#copyBtn').addEventListener('click', copyPNG);
    $('#resetBtn').addEventListener('click', () => {
      const keep = { tab: state.tab, theme: state.theme, panelOpen: state.panelOpen, panelTab: state.panelTab, pdf: state.pdf };
      state = { ...clone(DEFAULTS), ...keep };
      changed();
      toast('Settings reset to defaults');
    });

    let saved = null;
    if (api) { try { saved = await api.loadSettings(); } catch { saved = null; } }
    state = merge(DEFAULTS, saved);
    // settings from before Link/Text modes only had one "text" field
    if (saved && !saved.contentMode && saved.text) {
      if (BARE_LINK.test(saved.text.trim())) { state.contentMode = 'link'; state.link = saved.text.trim(); state.text = ''; }
      else state.contentMode = 'text';
    }
    if (api) api.setTheme(state.theme);
    // logo tooltip shows the version from package.json
    if (api) api.appVersion().then((v) => { $('.brand').title = `Created by Fayfaizal · v${v}`; }).catch(() => {});
    syncControls();
    render();
    markReady();
  }

  init();
})();
