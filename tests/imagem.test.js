// Gemini (imagem com teto diário). Tudo com servidores falsos, sem gasto.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { criarGemini } = require('../servidor/gemini');
const { criarApp } = require('../servidor/app');
const { avaliar } = require('../servidor/trava');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'esc-etapa3-'));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

function servidorFalso(responder) {
  const pedidos = [];
  const srv = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => (corpo += c));
    req.on('end', () => { pedidos.push({ metodo: req.method, url: req.url, headers: req.headers, corpo: corpo ? JSON.parse(corpo) : null }); responder(req, res, corpo); });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, pedidos, base: 'http://127.0.0.1:' + srv.address().port })));
}

const geminiFalso = (semImagem = false) => servidorFalso((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.headers['x-goog-api-key'] !== 'chave-gm') { res.statusCode = 403; return res.end('{"error":{"message":"bad key"}}'); }
  if (req.url.startsWith('/v1/')) { res.statusCode = 404; return res.end('{"error":{"message":"models/x is not found for API version v1"}}'); }
  if (semImagem) return res.end(JSON.stringify({ candidates: [{ finishReason: 'IMAGE_SAFETY', content: { parts: [{ text: 'não posso' }] } }] }));
  res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'pensando', thought: true }, { text: 'Aqui está.' },
    { inlineData: { mimeType: 'image/png', data: PNG.toString('base64') } }] } }] }));
});

test('gemini: gera imagem (cai pro v1beta), salva, conta o limite e recusa referência de fora do escritório', async (t) => {
  const { srv, pedidos, base } = await geminiFalso();
  t.after(() => srv.close());
  const dir = tmp();
  const g = criarGemini({ chave: 'chave-gm', limiteDia: 2 }, { base, dirEstado: dir });
  fs.mkdirSync(path.join(dir, 'imagens'));
  const ref = path.join(dir, 'imagens/produto.png');
  fs.writeFileSync(ref, PNG);
  const r = await g.gerar({ prompt: 'Garrafa térmica preta numa mesa de madeira, luz da manhã', proporcao: '4:5', referencias: [ref] });
  assert.ok(fs.readFileSync(r.arquivo).equals(PNG));
  assert.strictEqual(r.texto, 'Aqui está.', 'ignora o texto de raciocínio');
  const ok = pedidos.find((p) => p.url.startsWith('/v1beta/'));
  assert.match(ok.url, /models\/gemini-3\.1-flash-image:generateContent$/);
  assert.deepStrictEqual(ok.corpo.generationConfig, { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: '4:5', imageSize: '1K' } });
  assert.strictEqual(ok.corpo.contents[0].parts[1].inline_data.mime_type, 'image/png');
  assert.strictEqual(g.usadasHoje(), 1);

  await assert.rejects(g.gerar({ prompt: 'uma imagem qualquer aqui', referencias: ['/etc/passwd'] }), /fora das pastas/);
  await assert.rejects(g.gerar({ prompt: 'uma imagem qualquer aqui', referencias: ['https://concorrente.com/foto.jpg'] }), /próprio escritório/);
  await assert.rejects(g.gerar({ prompt: 'uma imagem qualquer aqui', proporcao: '7:3' }), /Proporção/);
  await g.gerar({ prompt: 'segunda imagem do dia aqui' });
  await assert.rejects(g.gerar({ prompt: 'terceira imagem do dia aqui' }), /Limite de 2 imagens/);
  await assert.rejects(criarGemini({}, { dirEstado: dir }).gerar({ prompt: 'qualquer coisa aqui' }), /ainda não foi conectado/);
});

test('gemini: explica quando não vem imagem', async (t) => {
  const { srv, base } = await geminiFalso(true);
  t.after(() => srv.close());
  const g = criarGemini({ chave: 'chave-gm' }, { base, dirEstado: tmp() });
  await assert.rejects(g.gerar({ prompt: 'algo que o filtro barra' }), /IMAGE_SAFETY.*não posso/);
  assert.strictEqual(g.usadasHoje(), 0, 'falha não conta no limite');
});

test('trava barra acesso direto à API do Gemini', () => {
  assert.ok(avaliar('Bash', { command: 'curl https://generativelanguage.googleapis.com/v1/models' }).bloquear);
  assert.ok(!avaliar('mcp__escritorio__criar_imagem', {}).bloquear);
});

function chamar(porta, metodo, rota, corpo, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: porta, method: metodo, path: rota, headers: { 'Content-Type': 'application/json', ...headers } }, (res) => {
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => { const buf = Buffer.concat(partes); let j = null; try { j = JSON.parse(buf); } catch { /* binário */ } resolve({ status: res.statusCode, headers: res.headers, corpo: j, buf }); });
    });
    req.on('error', reject);
    req.end(corpo ? JSON.stringify(corpo) : undefined);
  });
}

test('servidor: imagem aparece só pra quem está logado', async (t) => {
  const gm = await geminiFalso();
  t.after(() => gm.srv.close());
  const dirAgentes = tmp();
  for (const id of ['copywriter']) {
    fs.mkdirSync(path.join(dirAgentes, id));
    fs.writeFileSync(path.join(dirAgentes, id, 'agente.json'), JSON.stringify({ nome: id, setor: 'Marketing', modelo: 'sonnet', descricao: 'd', ordem: 1 }));
  }
  const painel = tmp();
  fs.writeFileSync(path.join(painel, 'index.html'), '<h1>painel</h1>');
  process.env.FAKE_LOG = path.join(tmp(), 'args.jsonl');
  const app = criarApp({ bin: path.join(__dirname, 'fake-claude.js'), dirEstado: tmp(), dirAgentes, painel, settings: '/x.json',
    segredos: () => ({ gemini: { chave: 'chave-gm' } }), baseGemini: gm.base });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  t.after(() => { app.close(); app.pararTodos(); });
  const porta = app.address().port;
  const ferr = (agente, nome, corpo) => chamar(porta, 'POST', '/api/ferramentas/' + nome, { agente, ...corpo }, { 'X-Escritorio-Token': app.tokenInterno });
  app.usuarios.criar({ nome: 'Dona', email: 'dona@x.com', papel: 'dono', senha: 'senha-dona-1' });
  const login = await chamar(porta, 'POST', '/api/login', { email: 'dona@x.com', senha: 'senha-dona-1' });
  const dona = { Cookie: login.headers['set-cookie'][0].split(';')[0] };
  const eu = (await chamar(porta, 'GET', '/api/eu', null, dona)).corpo;
  assert.strictEqual(eu.gemini, true);

  // imagem: gera, devolve o caminho do painel e só abre logado
  const img = await ferr('copywriter', 'criar_imagem', { prompt: 'Garrafa térmica preta em fundo branco, foto de estúdio', proporcao: '1:1' });
  assert.strictEqual(img.status, 200);
  const rota = img.corpo.mensagem.match(/\/api\/criativos\/[\w-]+\.png/)[0];
  assert.strictEqual((await chamar(porta, 'GET', rota)).status, 401);
  const arq = await chamar(porta, 'GET', rota, null, dona);
  assert.strictEqual(arq.headers['content-type'], 'image/png');
  assert.ok(arq.buf.equals(PNG));
  assert.strictEqual((await chamar(porta, 'GET', '/api/criativos/..%2F..%2Fsegredos.png', null, dona)).status, 404);
  assert.strictEqual((await chamar(porta, 'GET', '/api/previas/x.png', null, dona)).status, 404);
});
