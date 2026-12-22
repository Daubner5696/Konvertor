// Nástroj: prevod obrázkov
import {$, el, size, plural, base, save, zip, shareButton, working, remember, chips} from './util.js';
import {sniff, decode, paint, encode, canWebp} from './image-core.js';

const F = {
  jpg: {n: 'JPG', q: 1, flat: 1, t: 'Funguje všade. Priehľadné miesta budú biele.'},
  png: {n: 'PNG', t: 'Bez straty kvality, zachová priehľadnosť. Súbory sú väčšie.'},
  webp: {n: 'WebP', q: 1, t: 'Menšie súbory, vhodné na web.'},
  tiff: {n: 'TIFF', t: 'Bez kompresie, pre tlač a archív. Veľké súbory.'},
  gif: {n: 'GIF', t: 'Najviac 256 farieb, vhodné na jednoduchú grafiku.'},
  bmp: {n: 'BMP', flat: 1, t: 'Bez kompresie, pre staršie programy.'},
  ico: {n: 'ICO', t: 'Ikona najviac 256 × 256 px.'}};
const {s: S, keep} = remember('konvertor', {fmt: 'jpg', q: '90', size: '0'});
if (!F[S.fmt] || S.fmt === 'webp' && !canWebp) S.fmt = 'jpg';
let items = [], gen = 0, busy = false, timer;

async function convert(it, s) {
  it.kind ??= await sniff(it.file);
  const im = await decode(it.file, it.kind, t => { it.step = t; draw(it); });
  let p;
  try {
    p = paint(im, s.fmt === 'ico' ? 256 : +s.size, F[s.fmt].flat);
    if (!it.thumb) {
      const t = paint({src: p.c, w: p.c.width, h: p.c.height}, 480);
      it.thumb = t.c.toDataURL(F[s.fmt].flat ? 'image/jpeg' : 'image/png', .8);
    }
    return {blob: await encode(p.c, p.x, s.fmt, s.q / 100), w: p.c.width, h: p.c.height, cut: p.cut, ext: s.fmt};
  } finally { im.done(); if (p) p.c.width = p.c.height = 1; }
}
async function run() {
  if (busy) return;
  busy = true;
  await working(async () => {
    for (let it; it = items.find(i => i.gen !== gen);) {
      const s = {...S}; it.out = it.err = null; it.step = 'Prevádzam…'; it.gen = gen; draw(it); bar();
      let out, err;
      try { out = await convert(it, s); } catch (e) { err = e?.message || 'Prevod sa nepodaril.'; }
      if (it.gen === gen) { it.out = out; it.err = err; it.step = ''; }
      draw(it); bar();
      await new Promise(r => setTimeout(r));
    }
  });
  busy = false; bar();
}
function again() {
  gen++;
  for (const i of items) { i.out = i.err = null; i.step = 'Čaká…'; draw(i); }
  bar(); clearTimeout(timer); timer = setTimeout(run, 150);
}
export function addImages(files) {
  for (const file of files) {
    const it = {file, step: 'Čaká…', gen: -1};
    it.li = el('li.card'); items.push(it); $('i-list').append(it.li); draw(it);
  }
  bar(); run();
}
const nameOf = it => base(it.file.name) + '.' + it.out.ext;
function draw(it) {
  const o = it.out, name = o ? nameOf(it) : it.file.name, th = el('div.th', {}, it.thumb ? '' : it.err ? 'Bez náhľadu' : it.step);
  if (it.thumb) th.style.backgroundImage = `url(${it.thumb})`;
  const text = it.err || (o ? `${it.kind} ${size(it.file.size)} → ${F[o.ext].n} ${size(o.blob.size)}, ${o.w} × ${o.h} px${o.cut ? '. Zmenšené, zariadenie nezvládlo plné rozmery.' : ''}` : it.step);
  const share = o && shareButton(name, o.blob);
  it.li.replaceChildren(th, el('b', {title: name}, name), el(it.err ? 'p.e' : 'p', {}, text), el('div.a', {},
    el('button.p', {disabled: !o, onclick: () => save(name, o.blob), ariaLabel: 'Stiahnuť ' + name}, 'Stiahnuť'), ...(share ? [share] : []),
    el('button', {onclick() { items = items.filter(i => i !== it); it.li.remove(); bar(); }, ariaLabel: 'Odobrať ' + it.file.name}, 'Odobrať')));
}
function bar() {
  const n = items.length, ok = items.filter(i => i.out).length, bad = items.filter(i => i.err).length, wait = n - ok - bad;
  $('i-bar').hidden = !n;
  $('i-sum').textContent = wait ? `Prevádzam, hotové ${ok + bad} z ${n}` : 'Hotové: ' + plural(ok, 'obrázok', 'obrázky', 'obrázkov') + (bad ? `, nepodarilo sa: ${bad}` : '');
  $('i-all').disabled = !ok || wait > 0; $('i-all').hidden = n < 2;
}
function ui() { $('i-note').textContent = F[S.fmt].t; $('i-qbox').hidden = !F[S.fmt].q; $('i-qo').textContent = S.q + ' %'; keep(); }

export function initImages(toPdf) {
  chips($('i-fmt'), 'i-f', Object.fromEntries(Object.entries(F).map(([k, f]) => [k, f.n])), S.fmt, v => { S.fmt = v; ui(); again(); });
  $('i-fmt').append(el('button', {type: 'button', onclick() { toPdf(items.map(i => i.file)); }}, 'PDF'));
  if (!canWebp) { $('i-f-webp').disabled = true; $('i-f-webp').parentNode.title = 'Tento prehliadač nevie ukladať WebP'; }
  $('i-q').value = S.q; $('i-size').value = S.size;
  $('i-q').oninput = () => $('i-qo').textContent = $('i-q').value + ' %';
  $('i-q').onchange = () => { S.q = $('i-q').value; ui(); again(); };
  $('i-size').onchange = () => { S.size = $('i-size').value; ui(); again(); };
  $('i-clear').onclick = () => { items = []; $('i-list').replaceChildren(); bar(); };
  $('i-all').onclick = async () => {
    const b = $('i-all'), t = b.textContent; b.disabled = true; b.textContent = 'Balím…';
    try { save('obrazky-' + S.fmt + '.zip', await zip(items.filter(i => i.out).map(i => ({name: nameOf(i), blob: i.out.blob})))); }
    catch (e) { $('i-sum').textContent = 'ZIP sa nepodaril: ' + (e?.message || 'málo pamäte'); }
    b.textContent = t; b.disabled = false;
  };
  ui(); bar();
}
