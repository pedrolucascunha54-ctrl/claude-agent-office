// Narração neural grátis (vozes da Microsoft Edge). uso: node tts.mjs VOZ roteiro.txt saida.mp3 [velocidade=+8%]
// Vozes pt-BR boas: pt-BR-AntonioNeural (masc.), pt-BR-ThalitaMultilingualNeural (fem.), pt-BR-FranciscaNeural (fem.)
// O servidor às vezes responde 429 (muitos pedidos): o script espera e tenta de novo sozinho.
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import fs from 'node:fs';
const [voice, txt, out, rate = '+8%'] = process.argv.slice(2);
const texto = fs.readFileSync(txt, 'utf8').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let tent = 1; ; tent++) {
  try {
    const tts = new MsEdgeTTS();
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(texto, { rate });
    const ws = fs.createWriteStream(out);
    audioStream.pipe(ws);
    await new Promise((r, j) => { ws.on('finish', r); audioStream.on('error', j); });
    tts.close();
    if (fs.statSync(out).size < 1000) throw new Error('áudio vazio');
    break;
  } catch (e) {
    if (tent >= 6) { console.error('falhou:', e.message); process.exit(1); }
    console.log(`  tentativa ${tent} falhou (${e.message.slice(0, 60)}), esperando ${tent * 10}s...`);
    await sleep(tent * 10000);
  }
}
console.log('ok', out);
