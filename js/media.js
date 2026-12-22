// Nástroje: zvuk a video. Video ide najprv cez hardvér zariadenia (WebCodecs), inak cez FFmpeg.
import {$, el, size, plural, base, save, zip, shareButton, working, remember, chips, vendor, load, OFFLINE} from './util.js';

const MIME = {mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska', gif: 'image/gif'};
class Stop extends Error {}

// ---------- FFmpeg
let ff, ffLoading, wasm, logs = [], onLog = null;
async function ffmpeg(step) {
  if (ff) return ff;
  return ffLoading ??= (async () => {
    try {
      const {FFmpeg} = await load('ffmpeg/index.js');
      if (!wasm) { // 31 MB sa v tejto karte sťahuje len raz
      const r = await fetch(vendor('ffmpeg/ffmpeg-core.wasm')).catch(() => null);
      if (!r?.ok) throw new Error(OFFLINE);
      const parts = []; let got = 0;
      for (const rd = r.body.getReader();;) {
        const {done, value} = await rd.read().catch(() => { throw new Error(OFFLINE); }); if (done) break;
        parts.push(value); got += value.length; step(`Načítavam prevodník, ${Math.round(got / 1048576)} z 31 MB (len prvýkrát)`);
      }
      wasm = URL.createObjectURL(new Blob(parts, {type: 'application/wasm'}));
      }
      const f = new FFmpeg();
      f.on('log', ({message}) => { logs.push(message); if (logs.length > 300) logs.shift(); onLog?.(message); });
      await f.load({coreURL: vendor('ffmpeg/ffmpeg-core.js'), wasmURL: wasm});
      return ff = f;
    } finally { ffLoading = null; }
  })();
}
function ffKill() { ff?.terminate(); ff = null; }
const secs = t => { const [h, m, s] = t.split(':').map(Number); return h * 3600 + m * 60 + s; };

async function viaFfmpeg(it, s, args, ext) {
  it.say('Pripravujem…');
  const f = await ffmpeg(it.say); if (it.stop) throw new Stop();
  const src = 'in.' + (it.file.name.match(/\.(\w+)$/)?.[1] || 'bin').toLowerCase(), out = 'out.' + ext;
  let total = 0; logs = [];
  onLog = m => {
    const d = m.match(/Duration: (\d+:\d+:[\d.]+)/), t = m.match(/time=(\d+:\d+:[\d.]+)/);
    if (d && !total) total = Math.max(.1, Math.min(s.to || 1 / 0, secs(d[1])) - (s.from || 0));
    if (t && total) it.progress(secs(t[1]) / total);
  };
  it.kill = ffKill;
  let mounted;
  try {
    await f.createDir('/in').catch(() => {});
    await f.mount('WORKERFS', {blobs: [{name: src, data: it.file}]}, '/in'); mounted = true;
    const cut = [...(s.from ? ['-ss', String(s.from)] : []), '-i', '/in/' + src, ...(s.to ? ['-t', String(s.to - (s.from || 0))] : [])];
    const code = await f.exec(['-hide_banner', '-y', ...cut, ...args, out]);
    if (code) { const m = why(); ffKill(); mounted = false; throw new Error(m); } // po chybe v ňom ostáva neporiadok, ďalší súbor dostane čistý
    const data = await f.readFile(out);
    if (data.length < 100) throw new Error('Výsledok je prázdny. Skontroluj začiatok a koniec strihu.');
    return new Blob([data], {type: MIME[ext]});
  } catch (e) {
    if (it.stop) throw new Stop();
    if (!(e instanceof Error) || /memory|abort|unreachable|FS error/i.test(e.message)) { const m = why(); ffKill(); mounted = false; throw new Error(m); }
    throw e;
  } finally {
    onLog = null; it.kill = null;
    if (ff) { await f.deleteFile(out).catch(() => {}); if (mounted) await f.unmount('/in').catch(() => {}); }
  }
}
function why() {
  const l = logs.join('\n');
  if (/matches no streams|does not contain any stream/i.test(l)) return 'V súbore nie je stopa, ktorú treba previesť (napríklad video bez zvuku).';
  if (/Invalid data found|Invalid argument|misdetection|moov atom not found|could not find codec/i.test(l)) return 'Súbor sa nedá prečítať, je poškodený alebo chránený.';
  if (/Output file is empty|nothing was encoded/i.test(l)) return 'Výsledok je prázdny. Skontroluj začiatok a koniec strihu.';
  return 'Prevod sa nepodaril. Pri veľkom súbore mohla dôjsť pamäť, skús nižšie rozlíšenie alebo kratší úsek.';
}

function audioArgs(s) {
  const k = s.rate + 'k';
  return ['-map', '0:a:0', '-vn', ...{mp3: ['-c:a', 'libmp3lame', '-b:a', k], m4a: ['-c:a', 'aac', '-b:a', k, '-movflags', '+faststart'], wav: ['-c:a', 'pcm_s16le'],
    ogg: ['-c:a', 'libvorbis', '-b:a', k], opus: ['-ar', '48000', '-c:a', 'libopus', '-b:a', Math.min(256, s.rate) + 'k'], flac: ['-c:a', 'flac']}[s.fmt]];
}
function videoArgs(s) {
  const h = +s.res, q = {max: 0, mid: 1, small: 2}[s.q];
  // rozlíšenie sa počíta z kratšej strany, takže sedí aj video na výšku
  const fit = n => `scale=w='if(gte(iw,ih),-2,2*trunc(min(iw,${n})/2))':h='if(gte(iw,ih),2*trunc(min(ih,${n})/2),-2)':flags=bilinear`;
  if (s.fmt === 'gif') return ['-an', '-filter_complex', `[0:v:0]fps=${[15, 12, 8][q]},${fit(h || 360)},split[a][b];[a]palettegen=max_colors=${[256, 192, 96][q]}[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`, '-loop', '0'];
  const v = ['-map', '0:v:0', ...(s.mute ? ['-an'] : ['-map', '0:a:0?']), '-sn', '-dn', '-vf', fit(h || 99999), '-pix_fmt', 'yuv420p'], ab = [160, 128, 96][q] + 'k';
  if (s.fmt === 'webm') return [...v, '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '6', '-crf', String([8, 18, 32][q]), '-b:v', ['5M', '2M', '800k'][q], ...(s.mute ? [] : ['-c:a', 'libvorbis', '-b:a', ab])];
  return [...v, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String([20, 26, 32][q]), ...(s.mute ? [] : ['-c:a', 'aac', '-b:a', ab]), ...(s.fmt === 'mkv' ? [] : ['-movflags', '+faststart'])];
}

// ---------- WebCodecs. Vráti null, keď to prehliadač alebo súbor nedovolí.
async function viaHardware(it, s) {
  if (!self.VideoEncoder || s.fmt === 'gif') return null;
  let input, conv;
  try {
    const M = await load('mediabunny.js');
    input = new M.Input({source: new M.BlobSource(it.file), formats: M.ALL_FORMATS});
    const v = await input.getPrimaryVideoTrack(); if (!v) return null;
    const dur = await input.computeDuration();
    if (s.from >= dur) throw new RangeError('Začiatok strihu je až za koncom videa.');
    const w = await v.getDisplayWidth(), h = await v.getDisplayHeight(), short = Math.min(w, h), res = +s.res && +s.res < short ? +s.res : 0;
    const target = new M.BufferTarget(), Format = {mp4: M.Mp4OutputFormat, mov: M.MovOutputFormat, mkv: M.MkvOutputFormat, webm: M.WebMOutputFormat}[s.fmt];
    const vc = s.fmt === 'webm' ? 'vp9' : 'avc', ac = s.fmt === 'webm' ? 'opus' : 'aac', level = {max: 'high', mid: 'medium', small: 'low'}[s.q];
    const same = await v.getCodec() === vc;
    conv = await M.Conversion.init({
      input, output: new M.Output({format: new Format(), target}), tracks: 'primary', showWarnings: false,
      video: {codec: vc, ...(res ? w >= h ? {height: res} : {width: res} : {}), ...(same && s.q === 'max' ? {} : {quality: new M.Quality(level)})},
      audio: s.mute ? {discard: true} : {codec: ac},
      ...(s.from || s.to ? {trim: {start: s.from || 0, end: Math.min(s.to || dur, dur)}} : {})});
    if (!conv.isValid || conv.discardedTracks.some(d => d.reason !== 'discarded_by_user')) return null;
    if (it.stop) throw new Stop();
    it.kill = () => conv.cancel();
    it.say('Prevádzam…');
    conv.onProgress = p => it.progress(p);
    await conv.execute();
    return new Blob([target.buffer], {type: MIME[s.fmt]});
  } catch (e) {
    if (it.stop) throw new Stop();
    if (e instanceof RangeError && /strihu/.test(e.message)) throw e;
    console.info('WebCodecs nešlo, skúšam FFmpeg:', e);
    return null;
  } finally { it.kill = null; try { input?.dispose(); } catch {} }
}

// ---------- spoločné rozhranie pre obe karty
export function parseTime(t) { // "90", "1:30", "0:01:30,5" → sekundy, prázdne → 0, chyba → NaN
  t = t.trim().replace(',', '.'); if (!t) return 0;
  return /^(\d+:){0,2}\d+(\.\d+)?$/.test(t) ? t.split(':').reduce((a, b) => a * 60 + +b, 0) : NaN;
}
let queue = Promise.resolve(); // FFmpeg zvládne naraz len jednu úlohu

function tool(p, {formats, notes, defs, controls, args, hardware, words}) {
  const {s: S, keep} = remember('konvertor-' + p, defs), id = x => $(p + '-' + x);
  if (!formats[S.fmt]) S.fmt = defs.fmt;
  let items = [], running = false;

  function draw(it) {
    const o = it.out, name = o ? base(it.file.name) + '.' + o.ext : it.file.name;
    it.li.className = 'row card' + (it.busy ? ' busy' : '');
    const share = o && shareButton(name, o.blob);
    it.text = el(it.err ? 'p.e' : 'p', {}, it.err || (o ? `${size(it.file.size)} → ${o.ext.toUpperCase()} ${size(o.blob.size)}` : it.step || size(it.file.size)));
    it.bar = el('progress', {max: 1, ariaLabel: 'Priebeh prevodu'}); it.bar.hidden = !it.busy;
    if (o && !o.url) o.url = URL.createObjectURL(o.blob);
    const view = !o ? [] : o.ext === 'gif' ? [el('img', {src: o.url, alt: 'Výsledný GIF'})] : [el(p === 'v' ? 'video' : 'audio', {src: o.url, controls: true, preload: 'metadata', playsInline: true, onerror() { this.replaceWith(el('p', {}, 'Tento formát tu prehliadač neprehrá, stiahnuť sa však dá.')); }})];
    it.li.replaceChildren(el('b', {title: name}, name), it.text, it.bar, ...view, el('div.a', {},
      ...(o ? [el('button.p', {onclick: () => save(name, o.blob), ariaLabel: 'Stiahnuť ' + name}, 'Stiahnuť')] : []), ...(share ? [share] : []),
      it.busy ? el('button', {onclick: () => stop(it)}, 'Zastaviť')
        : el('button', {ariaLabel: 'Odobrať ' + it.file.name, onclick() { drop(it); items = items.filter(i => i !== it); it.li.remove(); bar(); }}, 'Odobrať')));
  }
  const drop = it => { if (it.out?.url) URL.revokeObjectURL(it.out.url); it.out = null; };
  const stop = it => { it.stop = true; it.kill?.(); it.say('Zastavujem…'); };
  const pending = () => items.filter(i => !i.out && !i.err);
  function bar() {
    const n = items.length, ok = items.filter(i => i.out).length, wait = pending().length;
    id('bar').hidden = !n;
    id('sum').textContent = running ? `Prevádzam, hotové ${n - wait} z ${n}` : ok ? 'Hotové: ' + plural(ok, ...words) : plural(n, ...words);
    id('go').hidden = running || !wait; id('go').textContent = `Previesť na ${formats[S.fmt]}`;
    id('all').hidden = running || ok < 2; id('clear').hidden = running;
    id('stop').hidden = !running;
  }
  function changed() { // nové nastavenie: hotové výsledky už neplatia
    id('note').textContent = notes[S.fmt] || ''; controls(S, id); keep();
    if (!running) for (const i of items) { drop(i); i.err = null; i.step = ''; draw(i); }
    bar();
  }
  async function go() {
    const from = parseTime(id('from').value), to = parseTime(id('to').value);
    const bad = isNaN(from) || isNaN(to) ? 'Čas napíš ako 1:30 alebo 90 (sekundy).' : to && to <= from ? 'Koniec strihu musí byť neskôr ako začiatok.' : '';
    id('err').textContent = bad; if (bad || running) return;
    running = true; let halt = false; id('stop').onclick = () => { halt = true; items.filter(i => i.busy).forEach(stop); };
    id('set').disabled = true; bar();
    const s = {...S, from, to};
    await working(async () => {
      for (let it; !halt && (it = pending().find(i => !i.halted));) {
        it.busy = true; it.stop = false; it.step = 'Čaká na dokončenie iného prevodu…'; draw(it); bar();
        it.say = t => { it.step = t; it.text.textContent = t; };
        it.progress = x => { x = Math.max(0, Math.min(1, x)); it.bar.value = x; it.say(`Prevádzam, ${Math.floor(x * 100)} %`); };
        const job = queue.then(async () => {
          if (it.stop) throw new Stop();
          it.say('Pripravujem…');
          const blob = hardware && await viaHardware(it, s) || await viaFfmpeg(it, s, args(s), s.fmt);
          return {blob, ext: s.fmt};
        });
        queue = job.catch(() => {});
        try { it.out = await job; }
        catch (e) { if (e instanceof Stop) it.halted = true; else it.err = e?.message || 'Prevod sa nepodaril.'; }
        it.busy = false; it.step = it.halted ? 'Zastavené.' : ''; draw(it); bar();
      }
    });
    running = false; id('set').disabled = false; bar();
  }
  chips(id('fmt'), p + '-f', formats, S.fmt, v => { S.fmt = v; changed(); });
  for (const k of ['rate', 'res', 'q']) if (id(k)) { id(k).value = S[k]; id(k).onchange = () => { S[k] = id(k).value; changed(); }; }
  if (id('mute')) { id('mute').checked = S.mute; id('mute').onchange = () => { S.mute = id('mute').checked; changed(); }; }
  id('from').onchange = id('to').onchange = () => { id('err').textContent = ''; changed(); };
  id('go').onclick = () => { for (const i of items) i.halted = false; go(); };
  id('clear').onclick = () => { items.forEach(drop); items = []; id('list').replaceChildren(); bar(); };
  id('all').onclick = async () => {
    const b = id('all'); b.disabled = true;
    try { save(p === 'v' ? 'video.zip' : 'zvuk.zip', await zip(items.filter(i => i.out).map(i => ({name: base(i.file.name) + '.' + i.out.ext, blob: i.out.blob})))); }
    catch { id('sum').textContent = 'ZIP sa nepodaril, stiahni súbory po jednom.'; }
    b.disabled = false;
  };
  changed();
  return files => {
    for (const file of files) { const it = {file, li: el('li')}; items.push(it); id('list').append(it.li); draw(it); }
    bar();
  };
}

export let addAudio, addVideo;
export function initMedia() {
  addAudio = tool('a', {
    formats: {mp3: 'MP3', m4a: 'M4A', wav: 'WAV', flac: 'FLAC', ogg: 'OGG', opus: 'OPUS'}, words: ['súbor', 'súbory', 'súborov'],
    notes: {mp3: 'Prehrá ho takmer každé zariadenie.', m4a: 'Formát AAC, vhodný pre iPhone a iTunes.', wav: 'Bez kompresie, na úpravu zvuku. Veľké súbory.', flac: 'Menší než WAV, bez straty kvality.', ogg: 'Otvorený formát, napríklad pre hry a web.', opus: 'Najmenšie súbory, výborný na reč.'},
    defs: {fmt: 'mp3', rate: '192'}, args: audioArgs,
    controls: (S, id) => { id('rbox').hidden = /wav|flac/.test(S.fmt); }});
  addVideo = tool('v', {
    formats: {mp4: 'MP4', webm: 'WebM', mov: 'MOV', mkv: 'MKV', gif: 'GIF'}, words: ['video', 'videá', 'videí'],
    notes: {mp4: 'Prehrá ho takmer každé zariadenie.', webm: 'Vhodný na web.', mov: 'Pre programy od Apple.', mkv: 'Pre prehrávače ako VLC.', gif: 'Animácia bez zvuku. Vhodná na pár sekúnd, dlhé GIF-y sú obrovské.'},
    defs: {fmt: 'mp4', res: '0', q: 'max', mute: false}, args: videoArgs, hardware: true,
    controls: (S, id) => { id('mbox').hidden = S.fmt === 'gif'; id('res').options[0].textContent = S.fmt === 'gif' ? 'Pre GIF (360p)' : 'Pôvodné'; }});
}
