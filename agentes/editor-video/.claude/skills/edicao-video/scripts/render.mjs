// Renderiza uma página HTML animada (GSAP pausado + window.__seek) quadro a quadro e monta o MP4.
// uso: node render.mjs pagina.html [--saida out/final.mp4] [--audio voz.mp3] [--musica trilha.wav] [--vol 0.14]
//                     [--fps 30] [--w 1080 --h 1920] [--preview] [--stills=1,5.5,12] [--transparente]
// A página precisa expor: window.__ready (Promise com a duração em s) e window.__seek(t) (pode ser async).
// --preview  → prev/contato.jpg (40 quadros numa folha)   --stills → prev/s-T.jpg
// --transparente → PNGs com alfa + .mov ProRes 4444 (para sobrepor depois no ffmpeg)
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { CHROME } from './chrome.mjs';

const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
const PAGE = path.resolve(a[0]);
const FPS = +opt('--fps', 30), W = +opt('--w', 1080), H = +opt('--h', 1920);
const ALPHA = a.includes('--transparente');
const SAIDA = path.resolve(opt('--saida', path.join('saida', path.basename(PAGE, '.html') + (ALPHA ? '.mov' : '.mp4'))));
const AUDIO = opt('--audio', null), MUS = opt('--musica', null), VOL = opt('--vol', '0.14');
const preview = a.includes('--preview');
const stills = (a.find((x) => x.startsWith('--stills=')) || '').slice(9).split(',').filter(Boolean).map(Number);

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
  args: ['--allow-file-access-from-files', '--hide-scrollbars', '--force-device-scale-factor=1', '--font-render-hinting=none',
    // WebGL/shader no headless: descomente se a tela sair preta
    // '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  ] });
const page = await browser.newPage();
page.on('console', (m) => { if (['warning', 'error'].includes(m.type())) console.log('  [página]', m.text()); });
page.on('pageerror', (e) => console.log('  [erro]', e.message));
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
await page.goto('file://' + PAGE, { waitUntil: 'networkidle0' });
const dur = await page.evaluate(() => window.__ready);
const seek = (t) => page.evaluate(async (x) => { await window.__seek(x); }, t);  // não devolve nada (evita travar)
const shot = (p) => page.screenshot({ path: p, type: ALPHA ? 'png' : 'jpeg', ...(ALPHA ? { omitBackground: true } : { quality: 92 }), optimizeForSpeed: true });
const ext = ALPHA ? 'png' : 'jpg';
fs.mkdirSync('prev', { recursive: true });
if (stills.length) {
  for (const t of stills) { await seek(t); await shot(`prev/s-${t}.${ext}`); }
  await browser.close(); console.log('ok prev/'); process.exit(0);
}
const dir = path.join('frames', path.basename(PAGE, '.html'));
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
const n = Math.round(dur * FPS);
const list = preview ? Array.from({ length: 40 }, (_, i) => Math.round((i + .5) * n / 40)) : [...Array(n).keys()];
const t0 = Date.now();
for (const [k, f] of list.entries()) {
  await seek(f / FPS);
  await shot(path.join(dir, String(preview ? k : f).padStart(5, '0') + '.' + ext));
  if (k % 150 === 0) process.stdout.write(`\r  ${k}/${list.length}`);
}
await browser.close();
console.log(`\r${dur.toFixed(1)}s, ${list.length} quadros em ${((Date.now() - t0) / 1000).toFixed(0)}s`);
if (preview) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '1', '-i', path.join(dir, `%05d.${ext}`), '-vf', 'scale=216:-1,tile=8x5', '-frames:v', '1', 'prev/contato.jpg']);
  console.log('ok prev/contato.jpg'); process.exit(0);
}
fs.mkdirSync(path.dirname(SAIDA), { recursive: true });
const ins = ['-framerate', String(FPS), '-i', path.join(dir, `%05d.${ext}`)];
const mix = []; let k = 1;
if (AUDIO) { ins.push('-i', AUDIO); mix.push(`[${k++}:a]adelay=150|150,volume=1.6[v]`); }
if (MUS) { ins.push('-stream_loop', '-1', '-i', MUS); mix.push(`[${k++}:a]volume=${VOL},afade=t=out:st=${Math.max(0, dur - 1.5).toFixed(2)}:d=1.5[m]`); }
const labels = (AUDIO ? '[v]' : '') + (MUS ? '[m]' : '');
const af = labels ? ['-filter_complex', mix.join(';') + `;${labels}amix=inputs=${(AUDIO ? 1 : 0) + (MUS ? 1 : 0)}:duration=longest:normalize=0,loudnorm=I=-14:TP=-1.5,aresample=48000[a]`, '-map', '0:v', '-map', '[a]', '-c:a', 'aac', '-b:a', '192k'] : [];
const vc = ALPHA ? ['-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le']
  : ['-vf', 'scale=in_range=pc:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
execFileSync('ffmpeg', ['-v', 'error', '-y', ...ins, ...af, '-t', dur.toFixed(3), ...vc, SAIDA]);
fs.rmSync(dir, { recursive: true, force: true });
console.log('ok', SAIDA);
