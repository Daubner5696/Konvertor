// Spoločné pomôcky: súbory, veľkosti, plátno, ukladanie, ZIP
export const $ = id => document.getElementById(id);
export const vendor = p => new URL('../vendor/' + p, import.meta.url).href;

const nf = n => n.toLocaleString('sk', {maximumFractionDigits: 1});
export const size = b => b < 1024 ? b + ' B' : b < 1048576 ? nf(b / 1024) + ' kB' : b < 1073741824 ? nf(b / 1048576) + ' MB' : nf(b / 1073741824) + ' GB';
export const plural = (n, one, few, many) => n + ' ' + (n === 1 ? one : n > 1 && n < 5 ? few : many);
export const base = name => name.replace(/\.[^.]+$/, '') || 'subor';

// element: el('button.p', {onclick}, 'text', dieťa…)
export function el(sel, props = {}, ...kids) {
  const [tag, ...cls] = sel.split('.'), e = document.createElement(tag);
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) k in e ? e[k] = v : e.setAttribute(k, v);
  e.append(...kids);
  return e;
}

// čo je to za súbor: 'img' | 'audio' | 'video' | 'pdf' | null
export function kindOf(f) {
  const x = (f.name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase(), t = f.type;
  if (x === 'pdf' || t === 'application/pdf') return 'pdf';
  if (/^(heic|heif|avif|jpe?g|jfif|png|webp|tiff?|gif|bmp|svg|ico)$/.test(x)) return 'img';
  if (/^(mp3|wav|m4a|m4b|m4r|aac|ogg|oga|opus|flac|wma|aiff?|amr|ac3|caf|weba)$/.test(x)) return 'audio';
  if (/^(mp4|m4v|mov|webm|mkv|avi|wmv|flv|mpe?g|3gp|3g2|ts|mts|m2ts|vob|ogv)$/.test(x)) return 'video';
  return t.startsWith('image/') ? 'img' : t.startsWith('audio/') ? 'audio' : t.startsWith('video/') ? 'video' : null;
}

const scripts = {};
export const script = url => scripts[url] ??= new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = url; s.onload = ok;
  s.onerror = () => { delete scripts[url]; s.remove(); no(new Error(OFFLINE)); };
  document.head.append(s);
});
export const OFFLINE = 'Nepodarilo sa načítať časť appky. Skontroluj pripojenie a skús znova.';
export const load = path => import(vendor(path)).catch(() => { throw new Error(OFFLINE); });

// Plátno. Niektoré mobily nad určitou veľkosťou potichu vrátia prázdne, preto sa overuje a prípadne zmenší.
export function makeCanvas(w, h) {
  let z = 1;
  for (let i = 0; i < 7; i++, z *= .7) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * z)); c.height = Math.max(1, Math.round(h * z));
    const x = c.getContext('2d', {willReadFrequently: true});
    try {
      x.fillRect(c.width - 1, c.height - 1, 1, 1);
      if (x.getImageData(c.width - 1, c.height - 1, 1, 1).data[3]) { x.clearRect(0, 0, c.width, c.height); return {c, x, z}; }
    } catch {}
    c.width = c.height = 1;
  }
  throw new Error('Obrázok je pre toto zariadenie príliš veľký.');
}
export const toBlob = (c, type, q) => new Promise((ok, no) => c.toBlob(b => b?.type === type ? ok(b) : no(new Error('Tento prehliadač nevie uložiť do zvoleného formátu.')), type, q));

export function save(name, blob) {
  const a = el('a', {href: URL.createObjectURL(blob), download: name});
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
}
export async function zip(files) { // [{name, blob}]
  await script(vendor('jszip.min.js'));
  const z = new JSZip(), used = new Set();
  for (const {name, blob} of files) z.file(unique(name, used), blob);
  return z.generateAsync({type: 'blob', compression: 'STORE'});
}
function unique(name, used) {
  const m = name.match(/^(.*?)(\.[^.]+)?$/); let n = name;
  for (let i = 2; used.has(n.toLowerCase()); i++) n = `${m[1]}-${i}${m[2] || ''}`;
  used.add(n.toLowerCase());
  return n;
}

// Na mobile ponúkne aj zdieľanie, na iPhone sa tak dá uložiť priamo do Fotiek
export function shareButton(name, blob) {
  if (!matchMedia('(pointer:coarse)').matches || !navigator.canShare) return null;
  const f = new File([blob], name, {type: blob.type});
  if (!navigator.canShare({files: [f]})) return null;
  return el('button', {onclick: () => navigator.share({files: [f]}).catch(() => {})}, 'Zdieľať');
}

// Počas dlhej práce nezhasínať displej a upozorniť pred zavretím stránky
let jobs = 0, lock;
export async function working(fn) {
  jobs++;
  try { lock ??= await navigator.wakeLock?.request('screen'); } catch {}
  try { return await fn(); }
  finally { if (!--jobs) { lock?.release().catch(() => {}); lock = null; } }
}
addEventListener('beforeunload', e => { if (jobs) e.preventDefault(); });

export function remember(key, def) {
  const s = {...def};
  try { Object.assign(s, JSON.parse(localStorage.getItem(key) || '{}')); } catch {}
  return {s, keep() { try { localStorage.setItem(key, JSON.stringify(s)); } catch {} }};
}

// skupina prepínačov ako tlačidlá
export function chips(box, name, opts, value, onchange) {
  box.replaceChildren(...Object.entries(opts).map(([v, label]) =>
    el('label', {}, el('input', {type: 'radio', name, id: name + '-' + v, value: v, checked: v === value}), label)));
  box.onchange = e => onchange(e.target.value);
}
