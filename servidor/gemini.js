// Geração de imagem pelo Gemini ("Nano Banana"). A chave fica só aqui no servidor e é do escritório (Google AI Studio
// com faturamento). Cada imagem custa centavos de dólar, então há um teto por dia (limiteDia) em vez de pedir
// aprovação a cada imagem: passou do teto, só amanhã ou o Dono aumenta no segredos.json.
//
// Configuração (config/segredos.json → "gemini"):
//   { "chave": "AIza...", "modelo": "gemini-3.1-flash-image", "limiteDia": 30 }
// Modelos atuais: gemini-3.1-flash-image (Nano Banana 2), gemini-nano-banana-2.1 (mais novo),
// gemini-3.1-flash-lite-image (mais barato), gemini-3-pro-image (Pro, mais caro).

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BASE = 'https://generativelanguage.googleapis.com';
const MODELO_PADRAO = 'gemini-3.1-flash-image';
const PROPORCOES = ['1:1', '4:5', '9:16', '16:9', '3:4', '4:3', '2:3', '3:2'];
const TAMANHOS = ['1K', '2K', '4K'];
const MAX_REF = 6;
const MAX_REF_BYTES = 8 * 1024 * 1024;
// Foto de referência só do próprio escritório (imagem enviada no painel ou criativo já gerado): nada baixado da internet.
const HOSTS_REF = /^$/;
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' };

const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

function criarGemini(cfg = {}, { fetch: f = globalThis.fetch, base = BASE, dirEstado } = {}) {
  const chave = String(cfg.chave || '').trim();
  const modelo = String(cfg.modelo || MODELO_PADRAO).trim();
  const limiteDia = Math.max(0, Number(cfg.limiteDia) || 30);
  const dirCriativos = path.join(dirEstado, 'criativos');
  const dirsLocais = [path.join(dirEstado, 'imagens'), dirCriativos].map((d) => path.resolve(d) + path.sep);
  const arqContagem = path.join(dirCriativos, '.contagem.json');

  const configurada = () => Boolean(chave);

  function contagem() {
    try { const c = JSON.parse(fs.readFileSync(arqContagem, 'utf8')); if (c.dia === hoje()) return c; } catch { /* novo dia */ }
    return { dia: hoje(), n: 0 };
  }
  const usadasHoje = () => contagem().n;

  async function lerReferencia(ref) {
    const r = String(ref || '').trim();
    if (/^https:\/\//i.test(r)) {
      let u;
      try { u = new URL(r); } catch { throw new Error('Link de referência inválido: ' + r); }
      if (!HOSTS_REF.test(u.hostname)) throw new Error('Referência só de imagem do próprio escritório: peça pro Dono enviar a foto pelo painel (link da internet não vale).');
      const resp = await f(r);
      if (!resp.ok) throw new Error('Não consegui baixar a referência (' + resp.status + '): ' + r);
      const tipo = String(resp.headers.get('content-type') || '').split(';')[0];
      if (!EXT[tipo]) throw new Error('Referência não é png, jpg ou webp: ' + r);
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length > MAX_REF_BYTES) throw new Error('Referência maior que 8 MB: ' + r);
      return { mime_type: tipo, data: buf.toString('base64') };
    }
    const abs = path.resolve(r);
    if (!dirsLocais.some((d) => abs.startsWith(d))) throw new Error('Arquivo de referência fora das pastas do escritório (imagens enviadas no painel ou criativos já gerados).');
    const mime = MIME[path.extname(abs).toLowerCase()];
    if (!mime || !fs.existsSync(abs)) throw new Error('Referência não encontrada ou tipo não aceito: ' + r);
    const buf = fs.readFileSync(abs);
    if (buf.length > MAX_REF_BYTES) throw new Error('Referência maior que 8 MB.');
    return { mime_type: mime, data: buf.toString('base64') };
  }

  async function chamar(corpo) {
    // A doc atual mostra v1; versões antigas da API só tinham v1beta. Tenta v1 e cai pro v1beta se o modelo não existir lá.
    let ultimo;
    for (const v of ['v1', 'v1beta']) {
      const r = await f(base + '/' + v + '/models/' + encodeURIComponent(modelo) + ':generateContent', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chave }, body: JSON.stringify(corpo),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok) return j;
      ultimo = { status: r.status, j };
      if (r.status !== 404 && r.status !== 400) break;
      if (r.status === 400 && !/not found|unknown name|invalid json payload/i.test(JSON.stringify(j))) break;
    }
    const msg = (ultimo.j.error && ultimo.j.error.message) || JSON.stringify(ultimo.j).slice(0, 300);
    const dica = ultimo.status === 403 || ultimo.status === 401 ? ' (confira a chave do Google AI Studio)'
      : ultimo.status === 429 ? ' (limite ou cota do Google: veja o faturamento no AI Studio)' : '';
    throw new Error('Gemini respondeu ' + ultimo.status + ': ' + msg + dica);
  }

  // Gera 1 imagem. Devolve { arquivo, nome, texto }.
  async function gerar({ prompt, proporcao = '1:1', tamanho = '1K', referencias = [] } = {}) {
    if (!configurada()) throw new Error('O Gemini ainda não foi conectado (falta a chave em config/segredos.json).');
    const texto = String(prompt || '').trim();
    if (texto.length < 10) throw new Error('Descreva a imagem (prompt) com mais detalhe.');
    if (texto.length > 8000) throw new Error('Prompt grande demais.');
    if (!PROPORCOES.includes(proporcao)) throw new Error('Proporção deve ser uma destas: ' + PROPORCOES.join(', '));
    if (!TAMANHOS.includes(tamanho)) throw new Error('Tamanho deve ser 1K, 2K ou 4K.');
    const refs = Array.isArray(referencias) ? referencias.filter(Boolean) : [];
    if (refs.length > MAX_REF) throw new Error('No máximo ' + MAX_REF + ' imagens de referência.');
    const c = contagem();
    if (c.n >= limiteDia) throw new Error('Limite de ' + limiteDia + ' imagens por dia atingido. Volta amanhã, ou o Dono aumenta o limiteDia do Gemini.');

    const partes = [{ text: texto }];
    for (const ref of refs) partes.push({ inline_data: await lerReferencia(ref) });
    const resposta = await chamar({ contents: [{ parts: partes }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: proporcao, imageSize: tamanho } } });

    const cand = (resposta.candidates || [])[0] || {};
    const parts = (cand.content && cand.content.parts) || [];
    const img = parts.find((p) => !p.thought && (p.inlineData || p.inline_data));
    const textoVolta = parts.filter((p) => p.text && !p.thought).map((p) => p.text).join(' ').trim();
    if (!img) {
      const motivo = cand.finishReason || (resposta.promptFeedback && resposta.promptFeedback.blockReason) || 'sem imagem';
      throw new Error('O Gemini não devolveu imagem (' + motivo + ')' + (textoVolta ? ': ' + textoVolta.slice(0, 300) : '') + '. Ajuste o prompt.');
    }
    const dado = img.inlineData || img.inline_data;
    const mime = dado.mimeType || dado.mime_type || 'image/png';
    fs.mkdirSync(dirCriativos, { recursive: true });
    const nome = Date.now() + '-' + crypto.randomBytes(3).toString('hex') + (EXT[mime] || '.png');
    const arquivo = path.join(dirCriativos, nome);
    fs.writeFileSync(arquivo, Buffer.from(dado.data, 'base64'));
    fs.writeFileSync(arqContagem, JSON.stringify({ dia: c.dia, n: c.n + 1 }));
    return { arquivo, nome, texto: textoVolta };
  }

  return { configurada, gerar, usadasHoje, limiteDia, modelo, dirCriativos };
}

module.exports = { criarGemini, PROPORCOES, TAMANHOS, MODELO_PADRAO };
