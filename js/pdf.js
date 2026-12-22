// Nástroje PDF: jedna pracovná plocha so stranami, z ktorej sa dá uložiť PDF, obrázky alebo text
import {$, el, size, plural, base, save, zip, shareButton, working, remember, chips, vendor, load, kindOf, makeCanvas, toBlob} from './util.js';
import {sniff, decode, paint} from './image-core.js';

const F = {pdf: 'PDF', jpg: 'JPG', png: 'PNG', txt: 'Text'};
const HOW = {one: 'Všetko do jedného PDF', file: 'Každý súbor zvlášť', page: 'Každá strana zvlášť'};
const {s: S, keep} = remember('konvertor-pdf', {dpi: '150', q: '85', paper: 'auto'});
Object.assign(S, {fmt: 'jpg', how: 'one', shrink: false});
let files = [], running = false, halt = false, seq = 0;
const word = n => plural(n, 'strana', 'strany', 'strán');

let lib;
const pdfjs = () => lib ??= load('pdfjs/pdf.min.mjs').then(m => { m.GlobalWorkerOptions.workerSrc = vendor('pdfjs/pdf.worker.min.mjs'); return m; }, e => { lib = null; throw e; });
const dirs = () => ({cMapUrl: vendor('pdfjs/cmaps/'), cMapPacked: true, standardFontDataUrl: vendor('pdfjs/standard_fonts/'), wasmUrl: vendor('pdfjs/wasm/'), iccUrl: vendor('pdfjs/iccs/')});

// ---------- vkladanie
export function addPdf(list) {
  clearResult();
  for (const file of list) {
    const f = {id: ++seq, file, img: kindOf(file) === 'img', mode: 'all', pages: [], msg: 'Otváram…', el: el('section.card.src')};
    files.push(f); $('p-list').append(f.el); draw(f); open(f);
  }
  bar();
}
async function open(f, password) {
  try {
    if (f.img) {
      f.kind = await sniff(f.file);
      const im = await decode(f.file, f.kind);
      const t = paint(im, 400, true); im.done();
      f.pages = [page(f, 1)]; f.pages[0].thumb = t.c;
    } else {
      const P = await pdfjs();
      try { f.doc = await P.getDocument({data: await f.file.arrayBuffer(), password, ...dirs()}).promise; }
      catch (e) {
        if (e?.name === 'PasswordException') { f.locked = password === undefined ? 'PDF je chránené heslom.' : 'Heslo nesedí, skús znova.'; f.msg = ''; draw(f); return; }
        throw new Error('PDF sa nedá otvoriť, asi je poškodené.');
      }
      f.password = password; f.locked = '';
      f.pages = Array.from({length: f.doc.numPages}, (_, i) => page(f, i + 1));
    }
    f.msg = '';
  } catch (e) { f.err = e?.message || 'Súbor sa nedá otvoriť.'; f.msg = ''; }
  draw(f); bar();
}
function page(f, n) {
  const p = {f, n, on: true, rot: 0};
  const go = (d, t) => el('button', {type: 'button', ariaLabel: t + ', strana ' + n, title: t, onclick() { d === 0 ? rotate(p) : shift(f.pages, p, d, f); }}, d === 0 ? '↻' : d < 0 ? '←' : '→');
  p.box = el('input', {type: 'checkbox', checked: true, ariaLabel: 'Strana ' + n, onchange() { p.on = p.box.checked; f.mode = 'pages'; sync(f); }});
  p.view = el('div.pv');
  p.el = el('div.pg', {draggable: true}, el('label', {}, p.box, p.view, el('span', {}, f.img ? 'Obrázok' : 'Strana ' + n)), el('div.a', {}, ...(f.img ? [] : [go(-1, 'Posunúť skôr')]), go(0, 'Otočiť'), ...(f.img ? [] : [go(1, 'Posunúť neskôr')])));
  p.el.page = p;
  p.el.ondragstart = e => { dragged = p; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); };
  p.el.ondragend = () => { dragged = null; };
  p.el.ondragover = e => {
    if (!dragged || dragged === p || dragged.f !== f) return; e.preventDefault();
    const a = f.pages, i = a.indexOf(dragged), j = a.indexOf(p); a.splice(i, 1); a.splice(j, 0, dragged);
    i < j ? p.el.after(dragged.el) : p.el.before(dragged.el); clearResult();
  };
  seen.observe(p.el);
  return p;
}
let dragged;
function shift(arr, x, d, f) {
  const i = arr.indexOf(x), j = i + d; if (j < 0 || j >= arr.length) return;
  arr.splice(i, 1); arr.splice(j, 0, x);
  d < 0 ? arr[j + 1].el.before(x.el) : arr[j - 1].el.after(x.el);
  document.activeElement?.focus(); clearResult(); if (!f) files.forEach(edge);
}
function rotate(p) { p.rot = (p.rot + 90) % 360; if (p.thumb) show(p); clearResult(); }

// ---------- náhľady sa kreslia, až keď stranu vidno
const seen = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { seen.unobserve(e.target); jobs.push(e.target.page); pump(); } }, {rootMargin: '300px'});
const jobs = []; let pumping = false;
async function pump() {
  if (pumping) return; pumping = true;
  for (let p; p = jobs.shift();) {
    try { p.thumb ??= (await render(p, {px: 300})).c; show(p); } catch { p.view.textContent = 'Bez náhľadu'; }
  }
  pumping = false;
}
function show(p) {
  const t = p.thumb, side = p.rot % 180, k = side ? Math.min(1, t.width / t.height, t.height / t.width) : 1;
  t.style.transform = `rotate(${p.rot}deg) scale(${k})`; p.view.replaceChildren(t);
}
// strana na plátno: px = dlhšia strana v bodoch, alebo dpi
async function render(p, {px, dpi, rot = 0}) {
  if (p.f.img) {
    const im = await decode(p.f.file, p.f.kind);
    try { return turn(paint(im, px || 0, true), rot); } finally { im.done(); }
  }
  const pg = await p.f.doc.getPage(p.n), r = (pg.rotate + rot) % 360, v1 = pg.getViewport({scale: 1, rotation: r});
  const k = px ? px / Math.max(v1.width, v1.height) : dpi / 72, {c, x, z} = makeCanvas(v1.width * k, v1.height * k);
  await pg.render({canvas: c, viewport: pg.getViewport({scale: k * z, rotation: r}), background: '#fff'}).promise;
  pg.cleanup();
  return {c, x, pt: [v1.width, v1.height]};
}
function turn({c}, rot) {
  if (!rot) return {c};
  const s = rot % 180, {c: o, x} = makeCanvas(s ? c.height : c.width, s ? c.width : c.height), z = o.width / (s ? c.height : c.width);
  x.translate(o.width / 2, o.height / 2); x.rotate(rot * Math.PI / 180); x.scale(z, z); x.drawImage(c, -c.width / 2, -c.height / 2);
  c.width = c.height = 1;
  return {c: o};
}

// ---------- výber strán
export function parseRange(t, max) { // "1-3, 5, 8-" → Set
  const out = new Set();
  for (const part of t.split(/[,;\s]+(?![-–])/).map(x => x.replace(/\s/g, '')).filter(Boolean)) {
    const m = part.match(/^(\d*)([-–]?)(\d*)$/); if (!m || !m[1] && !m[3]) return null;
    let a = +(m[1] || 1), b = m[2] ? +(m[3] || max) : a;
    if (a > b) [a, b] = [b, a];
    if (a < 1 || b > max) return null;
    for (; a <= b; a++) out.add(a);
  }
  return out;
}
function rangeText(f) {
  const n = f.pages.filter(p => p.on).map(p => p.n).sort((a, b) => a - b), out = [];
  for (let i = 0; i < n.length; i++) { const a = n[i]; while (n[i + 1] === n[i] + 1) i++; out.push(a === n[i] ? a : a + '-' + n[i]); }
  return out.join(', ');
}
function sync(f, keepText) {
  for (const p of f.pages) { p.box.checked = p.on; p.el.classList.toggle('off', !p.on); }
  if (f.range && !keepText) { f.range.value = f.mode === 'pages' ? rangeText(f) : ''; f.bad.textContent = ''; }
  f.el.querySelectorAll('.seg input').forEach(r => r.checked = r.value === f.mode);
  if (f.tools) f.tools.hidden = f.mode === 'all';
  if (f.count) f.count.textContent = `${size(f.file.size)}, ${word(f.pages.length)}` + (f.mode === 'pages' ? `, vybrané: ${f.pages.filter(p => p.on).length}` : '');
  clearResult(); bar();
}
function draw(f) {
  const up = el('button', {type: 'button', title: 'Súbor vyššie', ariaLabel: 'Súbor vyššie: ' + f.file.name, onclick: () => shift(files, f, -1)}, '↑'), down = el('button', {type: 'button', title: 'Súbor nižšie', ariaLabel: 'Súbor nižšie: ' + f.file.name, onclick: () => shift(files, f, 1)}, '↓');
  f.up = up; f.down = down;
  f.count = el(f.err ? 'p.e' : 'p', {}, f.err || f.msg || f.locked || '');
  const kids = [el('div.hd', {}, el('div', {}, el('b', {title: f.file.name}, f.file.name), f.count), up, down,
    el('button', {type: 'button', ariaLabel: 'Odobrať ' + f.file.name, onclick() { files = files.filter(x => x !== f); f.el.remove(); f.doc?.loadingTask?.destroy(); clearResult(); bar(); }}, 'Odobrať'))];
  if (f.locked) {
    const i = el('input', {type: 'password', id: 'pw-' + f.id, autocomplete: 'off', ariaLabel: 'Heslo k PDF', placeholder: 'Heslo'});
    kids.push(el('form.lock', {onsubmit(e) { e.preventDefault(); f.locked = ''; f.msg = 'Otváram…'; const v = i.value; draw(f); open(f, v); }}, i, el('button.p', {}, 'Odomknúť')));
  }
  f.range = f.tools = null;
  if (f.pages.length > 1) {
    const set = fn => () => { f.pages.forEach(p => p.on = fn(p)); f.mode = 'pages'; sync(f); }, b = (t, fn) => el('button', {type: 'button', onclick: set(fn)}, t);
    const seg = el('div.seg', {role: 'radiogroup', ariaLabel: 'Čo použiť zo súboru'}, ...[['all', 'Celý súbor'], ['pages', 'Len vybrané strany']].map(([v, t]) => el('label', {}, el('input', {type: 'radio', name: 'm-' + f.id, value: v, checked: f.mode === v, onchange() { f.mode = v; f.pages.forEach(p => p.on = v === 'all'); sync(f); if (v === 'pages') f.range.focus(); }}), t)));
    f.range = el('input', {type: 'text', id: 'r-' + f.id, placeholder: 'napr. 1-3, 5, 8-', ariaLabel: 'Čísla strán', autocomplete: 'off', oninput() {
      const r = parseRange(f.range.value, f.pages.length); f.bad.textContent = r ? '' : `Zadaj čísla od 1 do ${f.pages.length}, napríklad 1-3, 5.`;
      if (r) { f.pages.forEach(p => p.on = r.has(p.n)); sync(f, true); }
    }});
    f.bad = el('p.e');
    f.tools = el('div.tools', {}, f.range, b('Všetky', () => true), b('Žiadna', () => false), b('Nepárne', p => p.n % 2), b('Párne', p => !(p.n % 2)), b('Opačne', p => !p.on), f.bad);
    kids.push(seg, f.tools);
  }
  if (f.pages.length) kids.push(el('div.pgs', {}, ...f.pages.map(p => p.el)));
  f.el.replaceChildren(...kids);
  if (f.pages.length) sync(f); else edge(f);
}
function edge(f) { const i = files.indexOf(f); if (f.up) { f.up.disabled = i <= 0; f.down.disabled = i === files.length - 1; f.up.hidden = f.down.hidden = files.length < 2; } }

// ---------- tvorba výsledku
const chosen = () => files.flatMap(f => f.pages.filter(p => p.on));
const PAGE = p => p.f.img ? base(p.f.file.name) : `${base(p.f.file.name)}-strana-${String(p.n).padStart(String(p.f.pages.length).length, '0')}`;

async function buildPdf(pages, tick) {
  const L = await load('pdf-lib.js'), out = await L.PDFDocument.create();
  for (const p of pages) {
    if (halt) throw 0;
    if (p.f.img || S.shrink) {
      const {c, pt} = await render(p, {dpi: +S.dpi, px: p.f.img && S.shrink ? Math.round(+S.dpi * 11.7) : 0, rot: p.rot});
      const j = await out.embedJpg(await (await toBlob(c, 'image/jpeg', S.shrink ? S.q / 100 : .92)).arrayBuffer());
      let w = c.width, h = c.height; c.width = c.height = 1;
      if (pt) out.addPage(pt).drawImage(j, {x: 0, y: 0, width: pt[0], height: pt[1]});
      else {
        const A = w > h ? [841.89, 595.28] : [595.28, 841.89], m = S.paper === 'a4' ? 28 : 0, k = Math.min((A[0] - 2 * m) / w, (A[1] - 2 * m) / h); w *= k; h *= k;
        const s = S.paper === 'a4' ? A : [w, h]; out.addPage(s).drawImage(j, {x: (s[0] - w) / 2, y: (s[1] - h) / 2, width: w, height: h});
      }
    } else {
      try { p.f.lib ??= await L.PDFDocument.load(await p.f.file.arrayBuffer(), p.f.password === undefined ? {} : {password: p.f.password}); }
      catch { throw new Error(`Zo súboru ${p.f.file.name} sa strany nedajú skopírovať, je zabezpečený alebo poškodený. Zapni „Zmenšiť súbor“, vtedy sa strany uložia ako obrázky.`); }
      const [cp] = await out.copyPages(p.f.lib, [p.n - 1]);
      if (p.rot) cp.setRotation(L.degrees((cp.getRotation().angle + p.rot) % 360));
      out.addPage(cp);
    }
    await tick();
  }
  return new Blob([await out.save()], {type: 'application/pdf'});
}
async function text(p) {
  if (p.f.img) return '';
  const c = await (await p.f.doc.getPage(p.n)).getTextContent();
  return c.items.map(i => i.str + (i.hasEOL ? '\n' : '')).join('').trim();
}
async function run() {
  if (running) return;
  const pages = chosen(); if (!pages.length) return;
  clearResult(); running = true; halt = false; bar(); $('p-set').disabled = true; $('p-list').inert = true;
  let done = 0; const pr = $('p-prog'); pr.hidden = false; pr.value = 0;
  const tick = async () => { pr.value = ++done / pages.length; $('p-sum').textContent = `Spracúvam, ${done} z ${pages.length}`; await new Promise(r => setTimeout(r)); };
  let res = [], note = '';
  try {
    await working(async () => {
      if (S.fmt === 'pdf') {
        const groups = S.how === 'one' ? [[pages, files.length === 1 ? base(files[0].file.name) + '-upravene' : 'spojene']] : S.how === 'page' ? pages.map(p => [[p], PAGE(p)])
          : files.map(f => [f.pages.filter(p => p.on), base(f.file.name) + '-upravene']).filter(g => g[0].length);
        for (const [g, n] of groups) res.push({name: n + '.pdf', blob: await buildPdf(g, tick)});
        const a = [...new Set(pages.map(p => p.f))].reduce((t, f) => t + f.file.size, 0), b = res.reduce((t, r) => t + r.blob.size, 0);
        if (S.shrink) note = b < a ? `Pôvodne ${size(a)}, teraz ${size(b)}.` : `Zmenšenie nepomohlo: pôvodne ${size(a)}, teraz ${size(b)}. Skús nižšie rozlíšenie alebo si nechaj originál.`;
      } else if (S.fmt === 'txt') {
        let empty = 0;
        for (const f of files) {
          const mine = f.pages.filter(p => p.on), t = []; if (!mine.length) continue;
          for (const p of mine) { if (halt) throw 0; const s = await text(p); if (!s) empty++; t.push(s); await tick(); }
          if (t.some(Boolean)) res.push({name: base(f.file.name) + '.txt', blob: new Blob(['\ufeff' + t.join('\n\n')], {type: 'text/plain'})});
        }
        if (empty) note = `Bez textu: ${word(empty)}. Zrejme ide o sken alebo obrázok a rozpoznávanie písma appka nemá.`;
      } else for (const p of pages) {
        if (halt) throw 0;
        const {c} = await render(p, {dpi: +S.dpi, rot: p.rot});
        res.push({name: PAGE(p) + '.' + S.fmt, blob: await toBlob(c, S.fmt === 'jpg' ? 'image/jpeg' : 'image/png', S.q / 100)});
        c.width = c.height = 1; await tick();
      }
    });
    result(res, note);
  } catch (e) { $('p-err').textContent = halt ? 'Zastavené.' : e?.message || 'Nepodarilo sa to. Možno došla pamäť, skús menej strán alebo nižšie rozlíšenie.'; }
  running = false; pr.hidden = true; $('p-set').disabled = false; $('p-list').inert = false; bar();
}
let urls = [];
function clearResult() { $('p-res').replaceChildren(); $('p-err').textContent = ''; urls.forEach(u => URL.revokeObjectURL(u)); urls = []; }
function result(res, note) {
  if (!res.length) { $('p-err').textContent = note || 'Nič nevzniklo.'; return; }
  const total = res.reduce((t, r) => t + r.blob.size, 0), zipName = (files.length === 1 ? base(files[0].file.name) : 'subory') + '-' + S.fmt + '.zip';
  const img = r => { if (!/^image/.test(r.blob.type)) return []; const u = URL.createObjectURL(r.blob); urls.push(u); return [el('img', {src: u, alt: '', loading: 'lazy'})]; };
  const main = res.length === 1 ? el('button.p', {onclick: () => save(res[0].name, res[0].blob)}, 'Stiahnuť') : el('button.p', {async onclick() {
    this.disabled = true; try { save(zipName, await zip(res)); } catch { $('p-err').textContent = 'ZIP sa nepodaril, stiahni súbory po jednom.'; } this.disabled = false; }}, 'Stiahnuť všetko (ZIP)');
  const share = res.length === 1 && shareButton(res[0].name, res[0].blob);
  $('p-res').append(el('div.card.done', {}, el('div.hd', {}, el('div', {}, el('b', {}, res.length === 1 ? res[0].name : 'Hotovo: ' + plural(res.length, 'súbor', 'súbory', 'súborov')), el('p', {}, size(total) + (note ? '. ' + note : ''))), ...(share ? [share] : []), main),
    ...(res.length > 1 ? [el('ul.out', {}, ...res.map(r => el('li', {}, ...img(r), el('span', {title: r.name}, r.name), el('button', {onclick: () => save(r.name, r.blob), ariaLabel: 'Stiahnuť ' + r.name}, 'Stiahnuť'))))] : [])));
  $('p-res').scrollIntoView({block: 'nearest'});
}
function bar() {
  const n = chosen().length, go = $('p-go');
  $('p-bar').hidden = !files.length; files.forEach(edge);
  if (!running) $('p-sum').textContent = files.some(f => f.msg) ? 'Otváram…' : n ? 'Použije sa ' + word(n) : 'Nie je vybraná žiadna strana';
  go.disabled = !n; go.hidden = running; $('p-stop').hidden = !running; $('p-clear').hidden = running;
  go.textContent = S.fmt === 'pdf' ? 'Vytvoriť PDF' : S.fmt === 'txt' ? 'Vybrať text' : `Previesť na ${F[S.fmt]}`;
}
function ui() {
  const pdf = S.fmt === 'pdf', pic = S.fmt === 'jpg' || S.fmt === 'png';
  $('p-howbox').hidden = $('p-shrinkbox').hidden = $('p-paperbox').hidden = !pdf;
  $('p-dpibox').hidden = !(pic || pdf && S.shrink); $('p-qbox').hidden = !(S.fmt === 'jpg' || pdf && S.shrink);
  $('p-note').textContent = {pdf: 'Strany sa skopírujú bez straty kvality.', jpg: 'Každá vybraná strana bude jeden obrázok.', png: 'Každá vybraná strana bude jeden obrázok, ostrejší text, väčšie súbory.', txt: 'Vytiahne text do súboru TXT. Skeny text neobsahujú.'}[S.fmt];
  if (pdf && S.shrink) $('p-note').textContent = 'Strany sa uložia ako obrázky. Pomáha hlavne pri skenoch a fotkách, text sa potom nedá označiť.';
  $('p-qo').textContent = S.q + ' %'; $('p-shrink').checked = S.shrink; $('p-how').value = S.how; $('p-f-' + S.fmt).checked = true;
  keep(); clearResult(); bar();
}
export function usePdf(preset) { if (running) return; Object.assign(S, {shrink: false, how: 'one'}, preset); ui(); }
export function initPdf() {
  chips($('p-fmt'), 'p-f', F, S.fmt, v => { S.fmt = v; ui(); });
  $('p-how').replaceChildren(...Object.entries(HOW).map(([v, t]) => el('option', {value: v}, t)));
  for (const k of ['how', 'dpi', 'paper', 'q']) { $('p-' + k).value = S[k]; $('p-' + k).onchange = () => { S[k] = $('p-' + k).value; ui(); }; }
  $('p-q').oninput = () => $('p-qo').textContent = $('p-q').value + ' %';
  $('p-shrink').onchange = () => { S.shrink = $('p-shrink').checked; ui(); };
  $('p-go').onclick = run; $('p-stop').onclick = () => { halt = true; };
  $('p-clear').onclick = () => { files.forEach(f => f.doc?.loadingTask?.destroy()); files = []; $('p-list').replaceChildren(); clearResult(); bar(); };
  ui();
}
