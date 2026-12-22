// Čítanie všetkých typov obrázkov a zápis do výstupných formátov
import {load, script, vendor, makeCanvas, toBlob} from './util.js';

const utif = async () => { await script(vendor('pako.min.js')); await script(vendor('utif.js')); return UTIF; };

// typ sa určuje podľa obsahu, nie podľa prípony
export async function sniff(file) {
  const a = String.fromCharCode(...new Uint8Array(await file.slice(0, 512).arrayBuffer()));
  if (a.slice(4, 8) === 'ftyp') return /avif|avis/.test(a.slice(8, 40)) ? 'AVIF' : /hei|hev|mif1|msf1/.test(a.slice(8, 40)) ? 'HEIC' : '?';
  if (a.startsWith('II*\0') || a.startsWith('MM\0*')) return 'TIFF';
  if (a.startsWith('\xff\xd8')) return 'JPG';
  if (a.startsWith('\x89PNG')) return 'PNG';
  if (a.startsWith('GIF8')) return 'GIF';
  if (a.startsWith('RIFF') && a.slice(8, 12) === 'WEBP') return 'WebP';
  if (a.startsWith('BM')) return 'BMP';
  if (a.startsWith('\0\0\x01\0')) return 'ICO';
  if (/<svg|<\?xml/i.test(a) || /\.svg$/i.test(file.name)) return 'SVG';
  return '?';
}
const viaImg = blob => new Promise((ok, no) => {
  const u = URL.createObjectURL(blob), i = new Image();
  i.onload = () => ok({src: i, w: i.naturalWidth, h: i.naturalHeight, done() { URL.revokeObjectURL(u); }});
  i.onerror = () => { URL.revokeObjectURL(u); no(new Error('Súbor sa nedá prečítať, asi je poškodený.')); };
  i.src = u;
});
const wrap = b => ({src: b, w: b.width, h: b.height, done() { b.close?.(); }});

export async function decode(f, kind, step = () => {}) {
  if (kind === '?') throw new Error('Toto nie je podporovaný obrázok.');
  if (kind === 'HEIC') {
    try { return wrap(await createImageBitmap(f)); } catch {}
    step('Načítavam HEIC…');
    const m = await load('heic-to.js');
    step('Prevádzam…');
    try { return wrap(await m.heicTo({blob: f, type: 'bitmap'})); } catch { throw new Error('Súbor HEIC sa nedá prečítať, asi je poškodený.'); }
  }
  if (kind === 'TIFF') {
    const U = await utif(), buf = await f.arrayBuffer();
    try {
      const p = U.decode(buf).filter(x => x.t256).sort((a, b) => b.t256[0] * b.t257[0] - a.t256[0] * a.t257[0])[0];
      U.decodeImage(buf, p);
      return wrap(await createImageBitmap(new ImageData(new Uint8ClampedArray(U.toRGBA8(p).buffer), p.width, p.height)));
    } catch { throw new Error('Tento typ TIFF sa nedá prečítať.'); }
  }
  if (kind === 'SVG') {
    const d = new DOMParser().parseFromString(await f.text(), 'image/svg+xml'), r = d.documentElement;
    if (r.nodeName !== 'svg') throw new Error('Súbor SVG je poškodený.');
    const vb = (r.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    const n = a => /%/.test(r.getAttribute(a) || '') ? 0 : parseFloat(r.getAttribute(a)) || 0;
    let w = n('width') || vb[2] || 300, h = n('height') || vb[3] || 150;
    if (!r.hasAttribute('viewBox')) r.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const z = Math.max(1, 1600 / Math.max(w, h)); w = Math.round(w * z); h = Math.round(h * z);
    r.setAttribute('width', w); r.setAttribute('height', h);
    return {...await viaImg(new Blob([new XMLSerializer().serializeToString(d)], {type: 'image/svg+xml'})), w, h};
  }
  return viaImg(f); // prehliadač tu sám otočí fotku podľa EXIF
}

export function paint(im, max, flat) {
  const k = max ? Math.min(1, max / Math.max(im.w, im.h)) : 1, {c, x, z} = makeCanvas(im.w * k, im.h * k);
  if (flat) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
  x.imageSmoothingQuality = 'high';
  x.drawImage(im.src, 0, 0, c.width, c.height);
  return {c, x, cut: z < 1};
}

function bmp(c, x) {
  const w = c.width, h = c.height, row = (w * 3 + 3) & ~3, b = new Uint8Array(54 + row * h), v = new DataView(b.buffer), d = x.getImageData(0, 0, w, h).data;
  b[0] = 66; b[1] = 77; v.setUint32(2, b.length, true); v.setUint32(10, 54, true); v.setUint32(14, 40, true);
  v.setInt32(18, w, true); v.setInt32(22, h, true); v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, row * h, true);
  for (let y = 0; y < h; y++) { let o = 54 + (h - 1 - y) * row, i = y * w * 4; for (let k = 0; k < w; k++, i += 4) { b[o++] = d[i + 2]; b[o++] = d[i + 1]; b[o++] = d[i]; } }
  return new Blob([b], {type: 'image/bmp'});
}
async function ico(c) {
  const p = await toBlob(c, 'image/png'), h = new DataView(new ArrayBuffer(22));
  h.setUint16(2, 1, true); h.setUint16(4, 1, true); h.setUint8(6, c.width & 255); h.setUint8(7, c.height & 255);
  h.setUint16(10, 1, true); h.setUint16(12, 32, true); h.setUint32(14, p.size, true); h.setUint32(18, 22, true);
  return new Blob([h.buffer, p], {type: 'image/x-icon'});
}
async function gif(c, x) {
  const g = await load('gifenc.js'), d = x.getImageData(0, 0, c.width, c.height).data;
  let tr = false; for (let i = 3; i < d.length; i += 4) if (d[i] < 128) { tr = true; break; }
  const f = tr ? 'rgba4444' : 'rgb565', p = g.quantize(d, 256, {format: f, oneBitAlpha: tr}), ix = g.applyPalette(d, p, f), e = g.GIFEncoder(), ti = tr ? p.findIndex(a => a[3] === 0) : -1;
  e.writeFrame(ix, c.width, c.height, {palette: p, transparent: ti >= 0, transparentIndex: Math.max(0, ti)}); e.finish();
  return new Blob([e.bytes()], {type: 'image/gif'});
}
export async function encode(c, x, fmt, q) {
  if (fmt === 'jpg') return toBlob(c, 'image/jpeg', q);
  if (fmt === 'png') return toBlob(c, 'image/png');
  if (fmt === 'webp') return toBlob(c, 'image/webp', q);
  if (fmt === 'gif') return gif(c, x);
  if (fmt === 'bmp') return bmp(c, x);
  if (fmt === 'ico') return ico(c);
  const U = await utif();
  return new Blob([U.encodeImage(x.getImageData(0, 0, c.width, c.height).data.buffer, c.width, c.height, {t338: [2]})], {type: 'image/tiff'});
}
export const canWebp = (() => { const c = document.createElement('canvas'); c.width = c.height = 1; return c.toDataURL('image/webp').startsWith('data:image/webp'); })();
