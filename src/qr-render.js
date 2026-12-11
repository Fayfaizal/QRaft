/* QRaft render engine: QR matrix -> SVG. No DOM access. */
(function () {
  'use strict';

  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const f = (n) => +n.toFixed(3);

  const CREDIT = 'Created by Fayfaizal - 2026';

  function makeMatrix(text, ecl) {
    qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
    const qr = qrcode(0, ecl || 'H');
    qr.addData(text, 'Byte');
    qr.make();
    const n = qr.getModuleCount();
    const dark = [];
    for (let r = 0; r < n; r++) {
      const row = [];
      for (let c = 0; c < n; c++) row.push(qr.isDark(r, c));
      dark.push(row);
    }
    return { n, dark, version: (n - 17) / 4 };
  }

  const isFinder = (r, c, n) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);

  // Alignment pattern centres per version (ISO/IEC 18004)
  const ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
    [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82],
    [6, 30, 58, 86], [6, 34, 62, 90], [6, 28, 50, 72, 94], [6, 26, 50, 74, 98], [6, 30, 54, 78, 102], [6, 28, 54, 80, 106],
    [6, 32, 58, 84, 110], [6, 30, 58, 86, 114], [6, 34, 62, 90, 118], [6, 26, 50, 74, 98, 122], [6, 30, 54, 78, 102, 126],
    [6, 26, 52, 78, 104, 130], [6, 30, 56, 82, 108, 134], [6, 34, 60, 86, 112, 138], [6, 30, 58, 86, 114, 142],
    [6, 34, 62, 90, 118, 146], [6, 30, 54, 78, 102, 126, 150], [6, 24, 50, 76, 102, 128, 154], [6, 28, 54, 80, 106, 132, 158],
    [6, 32, 58, 84, 110, 136, 162], [6, 26, 54, 82, 110, 138, 166], [6, 30, 58, 86, 114, 142, 170]];

  function alignCenters(version, n) {
    const pos = ALIGN[version] || [];
    const out = [];
    for (const r of pos) for (const c of pos) {
      if (isFinder(r, c, n) || isFinder(r - 2, c - 2, n) || isFinder(r + 2, c + 2, n) ||
          isFinder(r - 2, c + 2, n) || isFinder(r + 2, c - 2, n)) continue;
      out.push([r, c]);
    }
    return out;
  }
  const inAlign = (r, c, centers) => centers.some(([ar, ac]) => Math.abs(r - ar) <= 2 && Math.abs(c - ac) <= 2);

  function rrect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    if (r <= 0) return `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}z`;
    return `M${f(x + r)} ${f(y)}h${f(w - 2 * r)}a${f(r)} ${f(r)} 0 0 1 ${f(r)} ${f(r)}v${f(h - 2 * r)}` +
      `a${f(r)} ${f(r)} 0 0 1 ${f(-r)} ${f(r)}h${f(-(w - 2 * r))}a${f(r)} ${f(r)} 0 0 1 ${f(-r)} ${f(-r)}` +
      `v${f(-(h - 2 * r))}a${f(r)} ${f(r)} 0 0 1 ${f(r)} ${f(-r)}z`;
  }

  // One path for many modules: no hairline seams when rasterised.
  function modulePath(cells, ox, oy, m, shape, scale) {
    const s = m * scale;
    const off = (m - s) / 2;
    let d = '';
    for (const [r, c] of cells) {
      const x = ox + c * m + off;
      const y = oy + r * m + off;
      if (shape === 'dot') {
        const rad = s / 2;
        d += `M${f(x)} ${f(y + rad)}a${f(rad)} ${f(rad)} 0 1 0 ${f(s)} 0a${f(rad)} ${f(rad)} 0 1 0 ${f(-s)} 0z`;
      } else if (shape === 'rounded') {
        d += rrect(x, y, s, s, s * 0.32);
      } else {
        d += `M${f(x)} ${f(y)}h${f(s)}v${f(s)}h${f(-s)}z`;
      }
    }
    return d;
  }

  function finderPaths(n, ox, oy, m, shape) {
    const k = shape === 'square' ? 0 : 1;
    const out = [];
    for (const [fr, fc] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
      const x = ox + fc * m;
      const y = oy + fr * m;
      const ring = rrect(x, y, 7 * m, 7 * m, k * 2.1 * m) + rrect(x + m, y + m, 5 * m, 5 * m, k * 1.4 * m);
      const eye = rrect(x + 2 * m, y + 2 * m, 3 * m, 3 * m, shape === 'dot' ? 1.5 * m : k * 0.9 * m);
      const r0 = Math.max(0, fr - 1), r1 = Math.min(n, fr + 8);
      const c0 = Math.max(0, fc - 1), c1 = Math.min(n, fc + 8);
      const bg = { x: ox + c0 * m, y: oy + r0 * m, w: (c1 - c0) * m, h: (r1 - r0) * m };
      out.push({ ring, eye, bg });
    }
    return out;
  }

  // Built-in logo: a solid tile with a scan glyph. A mini QR or a dot pattern here made
  // decoders misread the real code, so the glyph uses open corner brackets, never nested squares.
  function qrMark(x, y, size, dark, light) {
    const u = size / 100;
    const L = (x0, y0) => `${f(x + x0 * u)} ${f(y + y0 * u)}`;
    const d =
      `M${L(24, 40)}L${L(24, 30)}Q${L(24, 24)} ${L(30, 24)}L${L(40, 24)}` +
      `M${L(60, 24)}L${L(70, 24)}Q${L(76, 24)} ${L(76, 30)}L${L(76, 40)}` +
      `M${L(76, 60)}L${L(76, 70)}Q${L(76, 76)} ${L(70, 76)}L${L(60, 76)}` +
      `M${L(40, 76)}L${L(30, 76)}Q${L(24, 76)} ${L(24, 70)}L${L(24, 60)}` +
      `M${L(34, 50)}L${L(66, 50)}`;
    return `<rect x="${f(x)}" y="${f(y)}" width="${f(size)}" height="${f(size)}" fill="${esc(dark)}"/>` +
      `<path d="${d}" fill="none" stroke="${esc(light)}" stroke-width="${f(7 * u)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  function logoZone(s, ox, oy, code, m) {
    const lg = s.logo;
    if (!lg || !lg.enabled) return null;
    const L = Math.max(0.06, Math.min(0.3, lg.size)) * code;
    const cx = ox + code / 2, cy = oy + code / 2;
    const pad = Math.max(0.5 * m, 0.04 * L);
    return { shape: lg.shape, L, cx, cy, half: L / 2 + pad, radius: lg.shape === 'rounded' ? 0.2 * (L + 2 * pad) : 0 };
  }

  // True when the module cell touches the clear area around the logo.
  function hitsZone(z, x, y, m) {
    if (z.shape === 'circle') {
      const nx = Math.max(x, Math.min(z.cx, x + m));
      const ny = Math.max(y, Math.min(z.cy, y + m));
      return Math.hypot(nx - z.cx, ny - z.cy) < z.half;
    }
    return x < z.cx + z.half && x + m > z.cx - z.half && y < z.cy + z.half && y + m > z.cy - z.half;
  }

  function shapePath(shape, cx, cy, half, radius) {
    if (shape === 'circle') {
      return `M${f(cx - half)} ${f(cy)}a${f(half)} ${f(half)} 0 1 0 ${f(2 * half)} 0a${f(half)} ${f(half)} 0 1 0 ${f(-2 * half)} 0z`;
    }
    return rrect(cx - half, cy - half, 2 * half, 2 * half, shape === 'rounded' ? radius : 0);
  }

  function drawLogo(s, z, defs) {
    const light = esc(s.lightColor);
    const out = [];
    out.push(`<path d="${shapePath(z.shape, z.cx, z.cy, z.half, z.radius)}" fill="${light}"/>`);
    const h = z.L / 2;
    const innerR = z.shape === 'rounded' ? 0.2 * z.L : 0;
    defs.push(`<clipPath id="sq-logo"><path d="${shapePath(z.shape, z.cx, z.cy, h, innerR)}"/></clipPath>`);
    let content;
    if (s.logo.image) {
      content = `<image href="${s.logo.image}" x="${f(z.cx - h)}" y="${f(z.cy - h)}" width="${f(z.L)}" height="${f(z.L)}" preserveAspectRatio="xMidYMid slice"/>`;
    } else {
      content = qrMark(z.cx - h, z.cy - h, z.L, s.darkColor, s.lightColor);
    }
    out.push(`<g clip-path="url(#sq-logo)">${content}</g>`);
    return out.join('');
  }

  /**
   * s: settings object (see DEFAULTS in app.js), mat: result of makeMatrix
   * returns { svg, width, height }
   */
  function buildSVG(s, mat) {
    const Q = 800;
    const defs = [];
    const n = mat.n;
    const m = Q / (n + 2 * s.margin);
    const ox = s.margin * m;
    const oy = s.margin * m;
    const code = n * m;
    const shape = s.shape;
    const dark = esc(s.darkColor);
    const light = esc(s.lightColor);
    const zone = logoZone(s, ox, oy, code, m);
    const out = [];

    const aligns = s.solidFinders ? alignCenters(mat.version, n) : [];
    const cells = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!mat.dark[r][c]) continue;
        if (s.solidFinders && (isFinder(r, c, n) || inAlign(r, c, aligns))) continue;
        if (zone && hitsZone(zone, ox + c * m, oy + r * m, m)) continue;
        cells.push([r, c]);
      }
    }

    out.push(`<rect x="0" y="0" width="${Q}" height="${Q}" fill="${light}"/>`);
    out.push(`<path d="${modulePath(cells, ox, oy, m, shape, s.moduleScale)}" fill="${dark}"/>`);

    if (s.solidFinders) {
      for (const fp of finderPaths(n, ox, oy, m, shape)) {
        out.push(`<rect x="${f(fp.bg.x)}" y="${f(fp.bg.y)}" width="${f(fp.bg.w)}" height="${f(fp.bg.h)}" fill="${light}"/>`);
        out.push(`<path d="${fp.ring}" fill="${dark}" fill-rule="evenodd"/><path d="${fp.eye}" fill="${dark}"/>`);
      }
      // solid alignment patterns help the camera straighten the code
      const k = shape === 'square' ? 0 : 1;
      for (const [ar, ac] of aligns) {
        const x = ox + (ac - 2) * m, y = oy + (ar - 2) * m;
        if (zone && hitsZone(zone, x, y, 5 * m)) continue;
        out.push(`<rect x="${f(x)}" y="${f(y)}" width="${f(5 * m)}" height="${f(5 * m)}" fill="${light}"/>`);
        out.push(`<path d="${rrect(x, y, 5 * m, 5 * m, k * 1.5 * m)}${rrect(x + m, y + m, 3 * m, 3 * m, k * 0.9 * m)}" fill="${dark}" fill-rule="evenodd"/>`);
        out.push(`<path d="${rrect(x + 2 * m, y + 2 * m, m, m, shape === 'dot' ? 0.5 * m : k * 0.3 * m)}" fill="${dark}"/>`);
      }
    }

    if (zone) out.push(drawLogo(s, zone, defs));

    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${Q}" height="${Q}" viewBox="0 0 ${Q} ${Q}">` +
      (defs.length ? `<defs>${defs.join('')}</defs>` : '') +
      out.join('') +
      `</svg>`;
    return { svg, width: Q, height: Q, logoBox: zone ? { cx: zone.cx, cy: zone.cy, L: zone.L } : null };
  }

  const markSVG = (dark) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><defs><clipPath id="c"><rect width="100" height="100" rx="20"/></clipPath></defs><g clip-path="url(#c)">${qrMark(0, 0, 100, dark, '#fff')}</g></svg>`;

  window.QRaft = { makeMatrix, buildSVG, markSVG, CREDIT };
})();
