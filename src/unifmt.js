/* Bold/italic text made of Unicode "Mathematical Sans-Serif" letters, so it survives as plain text inside a QR. */
(function () {
  'use strict';

  // [capital A, small a, digit 0] code points per style; null = no glyphs, keep the plain character
  const STYLES = {
    bold: [0x1D5D4, 0x1D5EE, 0x1D7EC],
    italic: [0x1D608, 0x1D622, null],
    bolditalic: [0x1D63C, 0x1D656, 0x1D7EC],
  };

  const toBase = new Map();
  for (const [A, a, zero] of Object.values(STYLES)) {
    for (let i = 0; i < 26; i++) {
      toBase.set(A + i, 65 + i);
      toBase.set(a + i, 97 + i);
    }
    if (zero) for (let i = 0; i < 10; i++) toBase.set(zero + i, 48 + i);
  }

  function plain(str) {
    let out = '';
    for (const ch of str) {
      const b = toBase.get(ch.codePointAt(0));
      out += b ? String.fromCodePoint(b) : ch;
    }
    return out;
  }

  function styled(str, style) {
    const [A, a, zero] = STYLES[style];
    let out = '';
    for (const ch of plain(str)) {
      const c = ch.codePointAt(0);
      if (c >= 65 && c <= 90) out += String.fromCodePoint(A + c - 65);
      else if (c >= 97 && c <= 122) out += String.fromCodePoint(a + c - 97);
      else if (zero && c >= 48 && c <= 57) out += String.fromCodePoint(zero + c - 48);
      else out += ch;
    }
    return out;
  }

  function apply(str, fmt) {
    if (fmt === 'plain') return plain(str);
    if (fmt === 'heading') return styled(plain(str).toUpperCase(), 'bold');
    const target = styled(str, fmt);
    // pressing the same button again removes the style
    return target === str ? plain(str) : target;
  }

  window.UniFmt = { apply, plain };
})();
