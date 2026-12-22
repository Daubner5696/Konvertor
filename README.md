# Konvertor súborov

Prevod obrázkov, zvuku, videa a PDF priamo v prehliadači. Súbory neopustia zariadenie.

Online: https://daubner5696.github.io/Konvertor/

Verzia pre Windows bez internetu, napríklad na USB: [Konvertor-1.2.exe](https://daubner5696.github.io/Konvertor/stiahnut/Konvertor-1.2.exe) (18 MB)

| Nástroj | Čo robí |
|---|---|
| Obrázky | HEIC, HEIF, AVIF, JPG, PNG, WebP, TIFF, GIF, BMP, SVG, ICO → JPG, PNG, WebP, TIFF, GIF, BMP, ICO |
| Zvuk | zvuk alebo video → MP3, M4A, WAV, FLAC, OGG, OPUS, vystrihnutie časti |
| Video | → MP4, WebM, MOV, MKV, GIF, rozlíšenie, kvalita, vystrihnutie, odstránenie zvuku |
| PDF | na JPG, PNG alebo text, obrázky do PDF, spájanie, rozdelenie, výber, otáčanie a radenie strán, zmenšenie |

## Kód

Nič sa nezostavuje. Na vyskúšanie v počítači stačí v priečinku spustiť `python3 -m http.server` a otvoriť http://localhost:8000.

- `index.html`, `style.css`: stránka
- `js/app.js`: menu a rozdeľovanie súborov, `js/images.js`, `js/media.js`, `js/pdf.js`: nástroje
- `vendor/`: knižnice uložené priamo tu, appka nič nenačítava z iných stránok

## Použité knižnice

Texty licencií sú vo `vendor/licencie/`.

| Knižnica | Verzia | Licencia |
|---|---|---|
| [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) | 0.12.15, jadro 0.12.10 | MIT, jadro [GPL-2.0-or-later](https://www.gnu.org/licenses/old-licenses/gpl-2.0.txt) |
| [Mediabunny](https://github.com/Vanilagy/mediabunny) | 1.66.5 | MPL-2.0 |
| [PDF.js](https://github.com/mozilla/pdf.js) | 6.5.438 | Apache-2.0 |
| [@cantoo/pdf-lib](https://github.com/cantoo-scribe/pdf-lib) | 2.11.1 | MIT |
| [heic-to](https://github.com/hoppergee/heic-to) | 1.6.7 | LGPL-3.0 |
| [UTIF](https://github.com/photopea/UTIF.js) | 4.1.0 | MIT |
| [pako](https://github.com/nodeca/pako) | 1.0.11 | MIT |
| [gifenc](https://github.com/mattdesl/gifenc) | 1.0.3 | MIT |
| [JSZip](https://github.com/Stuk/jszip) | 3.10.2 | MIT |
| [Figtree](https://github.com/erikdkennedy/figtree) | 5.3.1 | OFL-1.1 |
