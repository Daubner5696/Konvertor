// Hlavné menu, prepínanie nástrojov a rozdeľovanie vložených súborov
import {$, el, kindOf} from './util.js';
import {initImages, addImages} from './images.js';
import {initMedia, addAudio, addVideo} from './media.js';
import {initPdf, addPdf, usePdf} from './pdf.js';

const IMG = '.heic,.heif,.avif,.tif,.tiff,.bmp,.ico,.svg,.jfif', AUD = '.mp3,.m4a,.wav,.ogg,.opus,.flac,.aac,.wma,.aiff,.amr,.caf', VID = '.mov,.mp4,.mkv,.avi,.wmv,.flv,.webm,.3gp,.mts,.m2ts,.mpg,.mpeg,.m4v';
const T = { // adresa → nástroj
  obrazky: {s: 'img', t: 'Obrázky', d: 'HEIC, PNG, WebP, TIFF a ďalšie na formát, ktorý potrebuješ.', takes: ['img'], accept: 'image/*,' + IMG, add: addImages, pick: 'Vyber alebo presuň obrázky'},
  zvuk: {s: 'aud', t: 'Zvuk', d: 'Prevod nahrávok a hudby. Vložiť môžeš aj video, vytiahne sa z neho zvuk.', takes: ['audio', 'video'], accept: 'audio/*,video/*,' + AUD + ',' + VID, add: f => addAudio(f), pick: 'Vyber alebo presuň zvuk či video'},
  video: {s: 'vid', t: 'Video', d: 'Prevod, zmenšenie a strihanie videa, alebo GIF.', takes: ['video'], accept: 'video/*,' + VID, add: f => addVideo(f), pick: 'Vyber alebo presuň video'},
  'pdf-obrazky': {t: 'PDF na obrázky', d: 'Celé PDF alebo len vybrané strany na JPG či PNG.', set: {fmt: 'jpg'}},
  'obrazky-pdf': {t: 'Obrázky do PDF', d: 'Fotky a skeny do jedného PDF v poradí, aké si určíš.', set: {fmt: 'pdf'}, pick: 'Vyber alebo presuň obrázky', accept: 'image/*,' + IMG + ',.pdf'},
  'pdf-spojit': {t: 'Spojiť PDF', d: 'Viac PDF do jedného, celé súbory alebo len ich časti.', set: {fmt: 'pdf'}},
  'pdf-strany': {t: 'Rozdeliť a upraviť PDF', d: 'Vyber, vyhoď, otoč a preusporiadaj strany.', set: {fmt: 'pdf'}},
  'pdf-zmensit': {t: 'Zmenšiť PDF', d: 'Menší súbor na poslanie e-mailom, hlavne zo skenov.', set: {fmt: 'pdf', shrink: true}},
  'pdf-text': {t: 'Text z PDF', d: 'Vytiahne text z celého PDF alebo z vybraných strán.', set: {fmt: 'txt'}}};
for (const t of Object.values(T)) if (t.set) Object.assign(t, {s: 'pdf', takes: ['pdf', 'img'], add: addPdf}, {accept: t.accept || '.pdf,application/pdf,image/*,' + IMG, pick: t.pick || 'Vyber alebo presuň PDF'});

initImages(files => { location.hash = 'obrazky-pdf'; if (files.length) addPdf(files); });
initMedia(); initPdf();

let now = null;
function route(first) {
  const k = location.hash.slice(1); now = T[k] || null;
  $('home').hidden = !!now; $('tool').hidden = !now;
  document.title = now ? now.t + ' | Konvertor' : 'Konvertor súborov';
  if (now) {
    $('t-h').textContent = now.t; $('t-d').textContent = now.d; $('t-pick').textContent = now.pick;
    $('file').accept = now.accept;
    for (const s of ['img', 'aud', 'vid', 'pdf']) document.querySelectorAll('.for-' + s).forEach(e => e.hidden = s !== now.s);
    $('t-art').replaceChildren(document.querySelector(`#home a[href="#${k}"] svg`).cloneNode(true));
    if (now.set) usePdf(now.set);
  }
  if (!first) { scrollTo(0, 0); (now ? $('t-h') : $('h-h')).focus({preventScroll: true}); }
}
addEventListener('hashchange', () => route());

const say = t => { $('msg').textContent = t; $('msg').hidden = !t; };
function take(list) {
  const g = {img: [], audio: [], video: [], pdf: []}, bad = [];
  for (const f of list) (g[kindOf(f)] || bad).push(f);
  const all = [...list].filter(kindOf); say('');
  if (bad.length) say('Tento typ súboru neviem previesť: ' + bad.map(f => f.name).join(', '));
  if (!all.length) return;
  if (now && all.every(f => now.takes.includes(kindOf(f)))) { now.add(all); return seeList(now); }
  // súbory pre iný nástroj: otvorí sa ten správny
  const to = g.pdf.length ? 'pdf-strany' : g.video.length ? 'video' : g.audio.length ? 'zvuk' : 'obrazky', mine = all.filter(f => T[to].takes.includes(kindOf(f)));
  const rest = all.length - mine.length;
  if (rest) say(`Naraz sa dá pracovať s jedným druhom súborov. Nevložené: ${all.filter(f => !mine.includes(f)).map(f => f.name).join(', ')}`);
  if (location.hash !== '#' + to) location.hash = to;
  T[to].add(mine);
  setTimeout(() => seeList(T[to]), 50); // až po prepnutí nástroja
}
// na mobile je zoznam pod nastaveniami, preto sa naň posunie
function seeList(t) {
  const b = $({img: 'i', aud: 'a', vid: 'v', pdf: 'p'}[t.s] + '-bar');
  if (b.getBoundingClientRect().top > innerHeight - 200) b.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth'});
}
for (const i of [$('file'), $('any')]) i.onchange = () => { const f = [...i.files]; i.value = ''; take(f); };
const isFiles = e => e.dataTransfer?.types.includes('Files');
addEventListener('dragover', e => { if (isFiles(e)) { e.preventDefault(); document.body.classList.add('over'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('over'); });
addEventListener('drop', e => { if (isFiles(e)) { e.preventDefault(); document.body.classList.remove('over'); take([...e.dataTransfer.files]); } });
addEventListener('paste', e => { if (e.clipboardData.files.length) take([...e.clipboardData.files]); });
route(true);
document.documentElement.classList.add('ready');
