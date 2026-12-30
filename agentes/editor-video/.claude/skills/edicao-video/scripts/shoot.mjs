// Lê PASTA/states.json [{t,c,file}] e tira um PNG transparente de cada estado da legenda.
// uso: node shoot.mjs PASTA [cap.html]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { CHROME } from './chrome.mjs';
const OUT = path.resolve(process.argv[2]);
const HTML = path.resolve(process.argv[3] || path.join(path.dirname(new URL(import.meta.url).pathname), 'cap.html'));
const ST = JSON.parse(fs.readFileSync(path.join(OUT, 'states.json')));
const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
  args: ['--allow-file-access-from-files', '--hide-scrollbars', '--force-device-scale-factor=1', '--font-render-hinting=none'] });
const page = await browser.newPage();
await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
await page.goto('file://' + HTML, { waitUntil: 'networkidle0' });
await page.evaluate(() => document.fonts.ready);
fs.mkdirSync(path.join(OUT, 'caps'), { recursive: true });
for (const s of ST) {
  await page.evaluate((t, c) => window.show(t, c), s.t, s.c);
  await page.screenshot({ path: path.join(OUT, 'caps', s.file), omitBackground: true });
}
await browser.close();
console.log('ok', ST.length, 'PNGs');
