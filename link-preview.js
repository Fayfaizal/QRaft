// Fetches title, description, image and icon of a web page for the preview panel.
const { net } = require('electron');

const MAX_HTML = 1.5 * 1024 * 1024;
const MAX_IMAGE = 3 * 1024 * 1024;
const MAX_ICON = 300 * 1024;

const isWeb = (u) => u.protocol === 'http:' || u.protocol === 'https:';

function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}
const clean = (s, max) => {
  if (!s) return '';
  const t = decodeEntities(s).replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
};

function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    out[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? '';
  }
  return out;
}

function parse(html) {
  const meta = {};
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const key = (a.property || a.name || '').toLowerCase();
    if (key && a.content != null && !(key in meta)) meta[key] = a.content;
  }
  const icons = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const rel = (a.rel || '').toLowerCase();
    if (a.href && /(^|\s)(icon|apple-touch-icon)(\s|$)/.test(rel)) icons.push({ href: a.href, apple: rel.includes('apple') });
  }
  const titleTag = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
  return {
    title: meta['og:title'] || meta['twitter:title'] || titleTag,
    description: meta['og:description'] || meta['twitter:description'] || meta.description,
    site: meta['og:site_name'],
    image: meta['og:image'] || meta['og:image:url'] || meta['twitter:image'] || meta['twitter:image:src'],
    icons: icons.sort((x, y) => Number(y.apple) - Number(x.apple)),
  };
}

async function readCapped(res, cap) {
  const len = Number(res.headers.get('content-length') || 0);
  if (len > cap) throw new Error('too large');
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > cap) { reader.cancel(); break; }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)));
}

async function fetchImage(href, base, cap, signal) {
  if (!href) return null;
  try {
    const u = new URL(href, base);
    if (!isWeb(u)) return null;
    const res = await net.fetch(u.href, { signal });
    const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!res.ok || !type.startsWith('image/')) return null;
    const buf = await readCapped(res, cap);
    if (!buf.length || buf.length >= cap) return null;
    return `data:${type};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

async function preview(raw) {
  let url;
  try { url = new URL(String(raw)); } catch { return { ok: false, error: 'not a valid link' }; }
  if (!isWeb(url)) return { ok: false, error: 'only http and https links can be previewed' };
  const signal = AbortSignal.timeout(10000);
  try {
    const res = await net.fetch(url.href, { signal, headers: { Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5' } });
    const finalUrl = res.url || url.href;
    if (!res.ok) return { ok: false, error: `the site answered ${res.status}` };
    const type = (res.headers.get('content-type') || '').toLowerCase();
    if (type.startsWith('image/')) {
      return { ok: true, finalUrl, title: new URL(finalUrl).pathname.split('/').pop() || finalUrl, image: await fetchImage(finalUrl, finalUrl, MAX_IMAGE, signal) };
    }
    if (!type.includes('html')) return { ok: true, finalUrl, title: new URL(finalUrl).hostname, description: `File (${type.split(';')[0] || 'unknown type'})` };
    const html = (await readCapped(res, MAX_HTML)).toString('utf8');
    const p = parse(html);
    const [image, icon] = await Promise.all([
      fetchImage(p.image, finalUrl, MAX_IMAGE, signal),
      (async () => {
        for (const i of p.icons) {
          const d = await fetchImage(i.href, finalUrl, MAX_ICON, signal);
          if (d) return d;
        }
        return fetchImage('/favicon.ico', finalUrl, MAX_ICON, signal);
      })(),
    ]);
    return {
      ok: true,
      finalUrl,
      title: clean(p.title, 160),
      description: clean(p.description, 300),
      site: clean(p.site, 60),
      image,
      icon,
    };
  } catch (err) {
    if (signal.aborted) return { ok: false, error: 'the site took too long to answer' };
    return { ok: false, error: /ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED/.test(String(err && err.message)) ? 'no connection, or the site does not exist' : 'the site could not be reached' };
  }
}

module.exports = { preview, isWeb };
