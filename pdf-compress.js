// PDF compression with Ghostscript. Plain Node module used by main.js.
// Windows: the copy bundled with the app. macOS / Linux: the one installed on the system
// (apps opened from the Dock or a launcher don't get the shell's PATH, so known locations are checked).
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SYSTEM_GS = ['/opt/homebrew/bin/gs', '/usr/local/bin/gs', '/usr/bin/gs', '/snap/bin/gs'];

let GS = null;
function setGhostscriptDir(dir) {
  if (process.platform === 'win32') {
    GS = path.join(dir, 'bin', 'gswin64c.exe');
    return;
  }
  GS = [path.join(dir, 'bin', 'gs'), ...SYSTEM_GS].find((p) => fs.existsSync(p)) || null;
}
function gsAvailable() {
  return !!GS && fs.existsSync(GS);
}

const PRESETS = {
  screen: { dpi: 72, quality: 50 },
  ebook: { dpi: 150, quality: 70 },
  printer: { dpi: 300, quality: 85 },
};

// JPEG quality 1..100 -> DCT QFactor (lower is better)
function qfactor(q) {
  return Math.max(0.05, Math.min(3, (100 - q) / 28)).toFixed(3);
}

function runGS(args, { onPage, signal } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(GS, args, { windowsHide: true });
    let out = '';
    let err = '';
    const onAbort = () => child.kill();
    if (signal) {
      if (signal.aborted) return reject(new Error('Cancelled'));
      signal.addEventListener('abort', onAbort, { once: true });
    }
    child.stdout.on('data', (d) => {
      const s = d.toString();
      out += s;
      if (onPage) {
        const re = /^Page (\d+)/gm;
        let m;
        while ((m = re.exec(s))) onPage(Number(m[1]));
      }
    });
    child.stderr.on('data', (d) => (err += d.toString()));
    child.on('error', reject);
    child.on('close', (code) => {
      if (signal) signal.removeEventListener('abort', onAbort);
      if (signal && signal.aborted) return reject(new Error('Cancelled'));
      if (code === 0) resolve(out);
      else reject(new Error(cleanError(err || out) || `Ghostscript failed (code ${code})`));
    });
  });
}

function cleanError(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    .filter((l) => !/^(GPL Ghostscript|Copyright|This software|see the file|Processing pages|Page \d)/.test(l));
  if (/password/i.test(text)) return 'This PDF is password protected';
  if (/No pages|could not be repaired|Couldn't find trailer|not a PDF/i.test(text)) return 'The PDF is damaged or invalid';
  return lines.slice(0, 3).join(' ').slice(0, 240);
}

const psString = (p) => '(' + p.replace(/\\/g, '/').replace(/([()\\])/g, '\\$1') + ')';
// Ghostscript treats % in the output file name as a format specifier
const outArg = (p) => p.replace(/%/g, '%%');

async function pageCount(file) {
  try {
    const out = await runGS(['-q', '-dNODISPLAY', '-dSAFER', `--permit-file-read=${file}`,
      '-c', `${psString(file)} (r) file runpdfbegin pdfpagecount = quit`]);
    const n = parseInt(out.trim().split(/\s+/).pop(), 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function uniqueOutPath(input, outDir) {
  const dir = outDir || path.dirname(input);
  const base = path.basename(input, path.extname(input));
  let p = path.join(dir, `${base}-compressed.pdf`);
  for (let i = 2; fs.existsSync(p); i++) p = path.join(dir, `${base}-compressed-${i}.pdf`);
  return p;
}

// ---- standard mode: pdfwrite (text stays text) ----
async function compressStandard(input, output, o, hooks) {
  const res = String(o.dpi);
  const args = [
    '-sDEVICE=pdfwrite', '-dCompatibilityLevel=1.5', `-dPDFSETTINGS=/${o.base}`,
    '-dNOPAUSE', '-dBATCH', '-dSAFER',
    '-dDetectDuplicateImages=true', '-dCompressFonts=true', '-dSubsetFonts=true',
    '-dDownsampleColorImages=true', '-dDownsampleGrayImages=true', '-dDownsampleMonoImages=true',
    '-dColorImageDownsampleType=/Bicubic', '-dGrayImageDownsampleType=/Bicubic',
    `-dColorImageResolution=${res}`, `-dGrayImageResolution=${res}`,
    `-dMonoImageResolution=${Math.max(o.dpi * 2, 200)}`,
    '-dColorImageDownsampleThreshold=1.1', '-dGrayImageDownsampleThreshold=1.1',
    '-dAutoFilterColorImages=false', '-dAutoFilterGrayImages=false',
    '-dColorImageFilter=/DCTEncode', '-dGrayImageFilter=/DCTEncode',
  ];
  if (o.grayscale) args.push('-sColorConversionStrategy=Gray', '-dProcessColorModel=/DeviceGray');
  if (o.stripMeta) args.push('-dOmitXMP', '-dOmitInfoDate', '-dOmitID');
  const q = qfactor(o.quality);
  const dict = `<< /QFactor ${q} /Blend 1 /HSamples [2 1 1 2] /VSamples [2 1 1 2] >>`;
  args.push(`-sOutputFile=${outArg(output)}`,
    '-c', `<< /ColorImageDict ${dict} /GrayImageDict ${dict} >> setdistillerparams`,
    '-f', input);
  if (o.stripMeta) {
    args.push('-c', '[ /Title () /Author () /Subject () /Keywords () /Creator () /DOCINFO pdfmark');
  }
  await runGS(args, hooks);
}

// ---- re-render mode: every page becomes a JPEG (good for scans) ----
function jpegSize(buf) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7), comps: buf[i + 9] };
    }
    i += 2 + len;
  }
  throw new Error('Invalid JPEG');
}

function buildImagePDF(jpegs, dpi) {
  const chunks = [];
  const offsets = [];
  let pos = 0;
  const push = (b) => { const buf = Buffer.isBuffer(b) ? b : Buffer.from(b, 'latin1'); chunks.push(buf); pos += buf.length; };
  const obj = (id, body, stream) => {
    offsets[id] = pos;
    push(`${id} 0 obj\n${body}\n`);
    if (stream) { push('stream\n'); push(stream); push('\nendstream\n'); }
    push('endobj\n');
  };
  push('%PDF-1.5\n%\xe2\xe3\xcf\xd3\n');
  const n = jpegs.length;
  const pageIds = jpegs.map((_, i) => 3 + i * 3);
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${n} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`);
  jpegs.forEach((buf, i) => {
    const { w, h, comps } = jpegSize(buf);
    const pw = ((w / dpi) * 72).toFixed(2);
    const ph = ((h / dpi) * 72).toFixed(2);
    const id = pageIds[i];
    const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
    obj(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`);
    obj(id + 1, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /${comps === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${buf.length} >>`, buf);
    obj(id + 2, `<< /Length ${content.length} >>`, Buffer.from(content, 'latin1'));
  });
  const total = 3 + n * 3;
  const xref = pos;
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let id = 1; id < total; id++) x += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  push(x);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return Buffer.concat(chunks);
}

async function compressRaster(input, output, o, hooks) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qraft-pdf-'));
  try {
    await runGS([
      `-sDEVICE=${o.grayscale ? 'jpeggray' : 'jpeg'}`, `-r${o.dpi}`, `-dJPEGQ=${o.quality}`,
      '-dTextAlphaBits=4', '-dGraphicsAlphaBits=4', '-dNOPAUSE', '-dBATCH', '-dSAFER',
      `-sOutputFile=${path.join(tmp, 'p%05d.jpg')}`, input,
    ], hooks);
    const files = fs.readdirSync(tmp).filter((f) => f.endsWith('.jpg')).sort();
    if (!files.length) throw new Error('No pages could be rendered');
    const pdf = buildImagePDF(files.map((f) => fs.readFileSync(path.join(tmp, f))), o.dpi);
    await fs.promises.writeFile(output, pdf);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// Settings tried in order when aiming for a size limit: best quality first.
// The last steps turn pages into images, which costs selectable text but always shrinks scans.
const LADDER = [
  { dpi: 300, quality: 85, mode: 'standard' },
  { dpi: 250, quality: 82, mode: 'standard' },
  { dpi: 200, quality: 80, mode: 'standard' },
  { dpi: 150, quality: 70, mode: 'standard' },
  { dpi: 110, quality: 60, mode: 'standard' },
  { dpi: 72, quality: 50, mode: 'standard' },
  { dpi: 60, quality: 35, mode: 'standard' },
  { dpi: 150, quality: 60, mode: 'raster' },
  { dpi: 110, quality: 45, mode: 'raster' },
  { dpi: 72, quality: 35, mode: 'raster' },
];

async function checkInput(input) {
  if (!gsAvailable()) throw new Error('Ghostscript not found');
  const st = await fs.promises.stat(input);
  const fh = await fs.promises.open(input, 'r');
  const head = Buffer.alloc(1024);
  try { await fh.read(head, 0, 1024, 0); } finally { await fh.close(); }
  if (!head.includes('%PDF')) throw new Error('Not a valid PDF file');
  return st.size;
}

async function runOnce(input, work, o, hooks) {
  const s = { ...o, base: o.dpi <= 96 ? 'screen' : o.dpi <= 200 ? 'ebook' : 'printer' };
  if (s.mode === 'raster') await compressRaster(input, work, s, hooks);
  else await compressStandard(input, work, s, hooks);
  return (await fs.promises.stat(work)).size;
}

/**
 * opts: { preset, dpi, quality, mode: 'standard'|'raster', grayscale, stripMeta, outDir, targetBytes }
 * hooks: { onTotal(n), onPage(n), onAttempt({ step, steps, dpi, quality, mode }), signal }
 * With targetBytes, settings from LADDER are tried until the result fits.
 */
async function compress(input, opts, hooks = {}) {
  const inSize = await checkInput(input);
  const o = { ...opts };
  if (PRESETS[o.preset]) Object.assign(o, PRESETS[o.preset]);
  const total = await pageCount(input);
  if (hooks.onTotal) hooks.onTotal(total);
  const target = o.targetBytes > 0 ? o.targetBytes : 0;
  if (target && inSize <= target) return { kept: false, fits: true, inSize, outSize: inSize, output: null, pages: total };

  const output = uniqueOutPath(input, o.outDir);
  const work = output + '.part';
  const best = output + '.best';
  const steps = target ? LADDER.filter((l) => o.mode !== 'raster' || l.mode === 'raster') : [{ dpi: o.dpi, quality: o.quality, mode: o.mode }];
  let bestSize = Infinity, bestStep = null;
  try {
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      if (hooks.onAttempt && target) hooks.onAttempt({ step: i + 1, steps: steps.length, ...step });
      const size = await runOnce(input, work, { ...o, ...step }, hooks);
      if (size < bestSize) {
        bestSize = size;
        bestStep = step;
        await fs.promises.rename(work, best);
      } else {
        await fs.promises.rm(work, { force: true });
      }
      if (!target || bestSize <= target) break;
    }
    if (bestSize >= inSize) {
      await fs.promises.rm(best, { force: true });
      return { kept: false, inSize, outSize: bestSize, output: null, pages: total };
    }
    await fs.promises.rename(best, output);
    return {
      kept: true, inSize, outSize: bestSize, output, pages: total,
      fits: target ? bestSize <= target : undefined,
      used: target ? bestStep : undefined,
    };
  } catch (e) {
    await fs.promises.rm(work, { force: true }).catch(() => {});
    await fs.promises.rm(best, { force: true }).catch(() => {});
    throw e;
  }
}

module.exports = { setGhostscriptDir, gsAvailable, compress, pageCount, PRESETS, LADDER };
