const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { criarApp: criarAppReal } = require('../servidor/app');
const criarApp = (o) => { const a = criarAppReal(o); APPS.push(a); return a; };

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'escritorio-app-'));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function montar() {
  const dirAgentes = tmp();
  fs.mkdirSync(path.join(dirAgentes, 'teste'));
  fs.writeFileSync(path.join(dirAgentes, 'teste/agente.json'), JSON.stringify({ nome: 'Teste', setor: 'S', modelo: 'haiku', descricao: 'd', ordem: 1 }));
  const painel = tmp();
  fs.writeFileSync(path.join(painel, 'chat.html'), '<h1>chat</h1>');
  const log = path.join(tmp(), 'args.jsonl');
  process.env.FAKE_LOG = log;
  const app = criarApp({
    bin: path.join(__dirname, 'fake-claude.js'), dirEstado: tmp(), dirAgentes, painel, settings: '/x.json', max: 4,
  });
  return { app, log };
}

// Todo app criado nos testes entra sozinho como dono na 1ª chamada (cookie + token interno das ferramentas).
const APPS = [];
const COOKIES = new Map();
async function entrarComo(porta) {
  if (COOKIES.has(porta)) return COOKIES.get(porta);
  const app = APPS.find((a) => a.address() && a.address().port === porta);
  if (!app) return {};
  app.usuarios.criar({ nome: 'Dona Teste', email: 'dona@teste.com', papel: 'dono', senha: 'senha-forte-1' });
  const r = await cru(porta, 'POST', '/api/login', { email: 'dona@teste.com', senha: 'senha-forte-1' }, {});
  const h = { Cookie: r.headers['set-cookie'][0].split(';')[0], 'X-Escritorio-Token': app.tokenInterno };
  COOKIES.set(porta, h);
  return h;
}
async function chamar(porta, metodo, rota, corpo, headers = {}) {
  return cru(porta, metodo, rota, corpo, { ...(await entrarComo(porta)), ...headers });
}
function cru(porta, metodo, rota, corpo, headers = {}) {
  return new Promise((resolve, reject) => {
    const dados = corpo ? JSON.stringify(corpo) : null;
    const req = http.request({ host: '127.0.0.1', port: porta, method: metodo, path: rota,
      headers: { 'Content-Type': 'application/json', ...headers } }, (res) => {
      let t = '';
      res.on('data', (c) => (t += c));
      res.on('end', () => resolve({ headers: res.headers, status: res.statusCode, corpo: t ? JSON.parse(t.startsWith('<') ? '{}' : t) : null, texto: t }));
    });
    req.on('error', reject);
    if (dados) req.write(dados);
    req.end();
  });
}

function ouvir(porta) {
  const eventos = [];
  const req = http.get({ host: '127.0.0.1', port: porta, path: '/api/eventos', headers: { Cookie: (COOKIES.get(porta) || {}).Cookie || '' } }, (res) => {
    let buf = '';
    res.on('data', (c) => {
      buf += c;
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const bloco = buf.slice(0, i); buf = buf.slice(i + 2);
        const d = bloco.split('\n').find((l) => l.startsWith('data: '));
        if (d) eventos.push(JSON.parse(d.slice(6)));
      }
    });
  });
  return { eventos, fechar: () => req.destroy() };
}

async function ate(fn, ms = 5000) {
  const fim = Date.now() + ms;
  while (Date.now() < fim) { if (fn()) return; await espera(20); }
  throw new Error('tempo esgotado');
}

test('servidor completo com claude falso', async (t) => {
  const { app, log } = montar();
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const porta = app.address().port;
  t.after(() => { app.close(); app.pararTodos(); });

  assert.match((await chamar(porta, 'GET', '/')).texto, /chat/);
  const lista = (await chamar(porta, 'GET', '/api/agentes')).corpo;
  assert.strictEqual(lista.agentes[0].id, 'teste');
  assert.strictEqual(lista.agentes[0].status, 'parado');

  await chamar(porta, 'GET', '/api/eu');
  const sse = ouvir(porta);
  await espera(100);
  assert.strictEqual((await chamar(porta, 'POST', '/api/agentes/teste/mensagem', { texto: 'oi' })).status, 202);
  await ate(() => sse.eventos.some((e) => e.tipo === 'status' && e.status === 'parado' && sse.eventos.some((x) => x.status === 'trabalhando')));
  assert.ok(sse.eventos.some((e) => e.tipo === 'mensagem' && e.mensagem.de === 'agente' && /Teco/.test(e.mensagem.texto)));
  assert.ok(sse.eventos.some((e) => e.tipo === 'limites'));
  assert.ok(sse.eventos.some((e) => e.tipo === 'mensagem' && e.mensagem.de === 'bloqueado'));

  const msgs = (await chamar(porta, 'GET', '/api/agentes/teste/mensagens')).corpo;
  assert.strictEqual(msgs[0].de, 'dono');
  assert.ok(msgs.some((m) => m.de === 'agente'));

  // 2ª mensagem retoma a mesma sessão
  await chamar(porta, 'POST', '/api/agentes/teste/mensagem', { texto: 'de novo' });
  await ate(() => fs.readFileSync(log, 'utf8').trim().split('\n').length === 2 && app.fila.estado('teste') === 'parado');
  const [a1, a2] = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l).args);
  const id1 = a1[a1.indexOf('--session-id') + 1];
  assert.strictEqual(a2[a2.indexOf('--resume') + 1], id1);

  // erros de entrada
  assert.strictEqual((await chamar(porta, 'POST', '/api/agentes/teste/mensagem', { texto: '  ' })).status, 400);
  assert.strictEqual((await chamar(porta, 'POST', '/api/agentes/xyz/mensagem', { texto: 'a' })).status, 404);
  assert.strictEqual((await cru(porta, 'GET', '/api/agentes', null, {})).status, 401);
  assert.strictEqual((await cru(porta, 'POST', '/api/ferramentas/avisar_dono', { agente: 'teste', texto: 'x' }, {})).status, 403);
  assert.strictEqual((await chamar(porta, 'POST', '/api/agentes/teste/mensagem', { texto: 'a' }, { Origin: 'https://evil.com' })).status, 403);
  assert.strictEqual((await chamar(porta, 'POST', '/api/agentes/teste/modelo', { modelo: 'gpt' })).status, 400);
  assert.strictEqual((await chamar(porta, 'POST', '/api/agentes/teste/modelo', { modelo: 'opus' })).status, 200);
  assert.strictEqual((await chamar(porta, 'GET', '/api/agentes')).corpo.agentes[0].modelo, 'opus');

  // sessão perdida vira mensagem clara
  await chamar(porta, 'POST', '/api/agentes/teste/mensagem', { texto: 'FALHA' });
  await ate(() => sse.eventos.some((e) => e.tipo === 'mensagem' && e.mensagem.de === 'erro'));
  assert.match(sse.eventos.find((e) => e.mensagem && e.mensagem.de === 'erro').mensagem.texto, /Nova conversa/);

  // nova conversa zera a sessão
  await ate(() => app.fila.estado('teste') === 'parado');
  assert.strictEqual((await chamar(porta, 'POST', '/api/agentes/teste/nova-conversa')).status, 200);
  assert.strictEqual(app.estado.carregar('teste').sessionId, null);
  sse.fechar();
});

test('parar interrompe e nova conversa é recusada enquanto trabalha', async (t) => {
  const { app } = montar();
  process.env.FAKE_DEMORA = '4000';
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const porta = app.address().port;
  t.after(() => { delete process.env.FAKE_DEMORA; app.close(); app.pararTodos(); });

  await chamar(porta, 'POST', '/api/agentes/teste/mensagem', { texto: 'demora' });
  await ate(() => app.fila.estado('teste') === 'trabalhando');
  assert.strictEqual((await chamar(porta, 'POST', '/api/agentes/teste/nova-conversa')).status, 409);
  assert.strictEqual((await chamar(porta, 'POST', '/api/agentes/teste/parar')).status, 200);
  await ate(() => app.fila.estado('teste') === 'parado', 4000);
  assert.ok(app.estado.carregar('teste').mensagens.some((m) => /Parado/.test(m.texto)));
});

test('painel: arquivos estáticos, equipe e aguardando', async (t) => {
  const { app } = montar();
  const painel = app.painel;
  fs.writeFileSync(path.join(painel, 'index.html'), '<h1>painel novo</h1>');
  fs.mkdirSync(path.join(painel, 'vendor'));
  fs.writeFileSync(path.join(painel, 'vendor/x.js'), 'export const x = 1;');
  fs.writeFileSync(path.join(path.dirname(painel), 'segredo.txt'), 'nao');
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const porta = app.address().port;
  t.after(() => { app.close(); app.pararTodos(); });

  assert.match((await chamar(porta, 'GET', '/')).texto, /painel novo/);
  assert.match((await chamar(porta, 'GET', '/chat.html')).texto, /chat/);
  const js = await new Promise((resolve) => http.get({ host: '127.0.0.1', port: porta, path: '/vendor/x.js', headers: { Cookie: COOKIES.get(porta).Cookie } }, resolve));
  assert.strictEqual(js.statusCode, 200);
  assert.match(js.headers['content-type'], /text\/javascript/);
  js.resume();
  for (const rota of ['/../segredo.txt', '/%2e%2e/segredo.txt', '/vendor/../../segredo.txt', '/nada.js']) {
    assert.strictEqual((await chamar(porta, 'GET', rota)).status, 404, rota);
  }
  const equipe = (await chamar(porta, 'GET', '/api/equipe')).corpo;
  assert.ok(Array.isArray(equipe.setores));
  assert.strictEqual(equipe.setores[0].mesas[0].agente, 'teste');
  const lista = (await chamar(porta, 'GET', '/api/agentes')).corpo;
  assert.strictEqual(lista.agentes[0].aguardando, 0);
});

test('etapa 3: aprovação, repasse de tarefa, trava virando balão e recados', async (t) => {
  const dirAgentes = tmp();
  for (const [id, nome, ordem] of [['teste', 'Teste', 1], ['outro', 'Outro', 2]]) {
    fs.mkdirSync(path.join(dirAgentes, id));
    fs.writeFileSync(path.join(dirAgentes, id, 'agente.json'), JSON.stringify({ nome, setor: 'S', modelo: 'haiku', descricao: 'd', ordem }));
  }
  const painel = tmp();
  fs.writeFileSync(path.join(painel, 'chat.html'), '<h1>chat</h1>');
  const log = path.join(tmp(), 'args.jsonl');
  process.env.FAKE_LOG = log;
  const dirEstado = tmp();
  const app = criarApp({ bin: path.join(__dirname, 'fake-claude.js'), dirEstado, dirAgentes, painel, settings: '/x.json', max: 4 });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const porta = app.address().port;
  t.after(() => { app.close(); app.pararTodos(); });
  const execucoes = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [])
    .map((e) => ({ texto: e.args[e.args.indexOf('-p') + 1], agente: path.basename(e.cwd) }));
  await chamar(porta, 'GET', '/api/eu');
  const sse = ouvir(porta);
  t.after(() => sse.fechar());
  await espera(50);

  // Pedido de aprovação recusado com comentário: o agente recebe a decisão.
  const ped = await chamar(porta, 'POST', '/api/ferramentas/pedir_aprovacao', { agente: 'teste', resumo: 'Postar o reels', detalhe: 'legenda x' });
  assert.strictEqual(ped.status, 200);
  assert.strictEqual((await chamar(porta, 'GET', '/api/agentes')).corpo.agentes[0].aguardando, 1);
  const lista = (await chamar(porta, 'GET', '/api/aprovacoes')).corpo;
  assert.strictEqual(lista.length, 1);
  assert.strictEqual(lista[0].agente, 'teste');
  assert.strictEqual((await chamar(porta, 'POST', '/api/aprovacoes/' + lista[0].id, { decisao: 'talvez' })).status, 400);
  assert.strictEqual((await chamar(porta, 'POST', '/api/aprovacoes/' + lista[0].id, { decisao: 'recusar', comentario: 'agora não' })).status, 200);
  assert.strictEqual((await chamar(porta, 'GET', '/api/agentes')).corpo.agentes[0].aguardando, 0);
  await ate(() => execucoes().some((e) => e.agente === 'teste' && /RECUSADO/.test(e.texto) && /agora não/.test(e.texto)));
  assert.strictEqual((await chamar(porta, 'POST', '/api/aprovacoes/' + lista[0].id, { decisao: 'aprovar' })).status, 404);

  // Repasse: teste passa tarefa pro outro e a resposta volta sozinha.
  assert.strictEqual((await chamar(porta, 'POST', '/api/ferramentas/passar_tarefa', { agente: 'teste', para: 'teste', texto: 'x' })).status, 400);
  assert.strictEqual((await chamar(porta, 'POST', '/api/ferramentas/passar_tarefa', { agente: 'teste', para: 'xyz', texto: 'x' })).status, 404);
  assert.strictEqual((await chamar(porta, 'POST', '/api/ferramentas/passar_tarefa', { agente: 'teste', para: 'outro', texto: 'x', modelo: 'gpt' })).status, 400);
  assert.strictEqual((await chamar(porta, 'POST', '/api/ferramentas/passar_tarefa', { agente: 'teste', para: 'outro', texto: 'resuma a pauta', modelo: 'Opus', motivo: 'decisão difícil' })).status, 202);
  await ate(() => execucoes().some((e) => e.agente === 'outro' && /resuma a pauta/.test(e.texto)));
  const execOutro = JSON.parse(fs.readFileSync(log, 'utf8').trim().split('\n').find((l) => /resuma a pauta/.test(l)));
  assert.strictEqual(execOutro.args[execOutro.args.indexOf('--model') + 1], 'opus');
  await ate(() => execucoes().some((e) => e.agente === 'teste' && /Resposta do Outro/.test(e.texto) && /Teco/.test(e.texto)));
  const msgsOutro = (await chamar(porta, 'GET', '/api/agentes/outro/mensagens')).corpo;
  assert.ok(msgsOutro.some((m) => m.de === 'tarefa' && /Teste/.test(m.texto)));
  assert.ok(msgsOutro.some((m) => m.de === 'tarefa' && /\(Opus: decisão difícil\)/.test(m.texto)));
  // Gasto: cada execução vira uma linha e aparece no resumo do dia.
  await ate(() => sse.eventos.some((e) => e.tipo === 'gasto' && e.agente === 'outro'));
  const gasto = (await chamar(porta, 'GET', '/api/gasto')).corpo;
  assert.ok(gasto.hoje.porAgente.outro.tarefas >= 1);
  assert.ok(gasto.hoje.porAgente.outro.tokens > 0);
  assert.ok(gasto.semana.total.tarefas >= gasto.hoje.total.tarefas);

  // Trava: o mesmo comando barrado duas vezes abre um balão só; aprovado, libera uma vez.
  const trava = { agente: 'teste', ferramenta: 'Bash', chave: 'git push origin main', motivo: 'git push publica o código' };
  await chamar(porta, 'POST', '/api/ferramentas/trava', trava);
  await chamar(porta, 'POST', '/api/ferramentas/trava', trava);
  const balões = (await chamar(porta, 'GET', '/api/aprovacoes')).corpo;
  assert.strictEqual(balões.length, 1);
  assert.strictEqual(balões[0].tipo, 'comando');
  await chamar(porta, 'POST', '/api/aprovacoes/' + balões[0].id, { decisao: 'aprovar' });
  const { consumirLiberado } = require('../servidor/trava');
  assert.strictEqual(consumirLiberado(dirEstado, 'teste', 'git push origin main'), true);
  await ate(() => execucoes().some((e) => e.agente === 'teste' && /APROVADO/.test(e.texto) && /EXATAMENTE/.test(e.texto)));

  // Hook de verdade: bloqueia e abre o balão no servidor.
  const { spawn } = require('child_process');
  const filho = spawn('node', [path.join(__dirname, '../servidor/trava.js')], {
    env: { ...process.env, ESCRITORIO_PORTA: String(porta), ESCRITORIO_AGENTE: 'outro', ESCRITORIO_ESTADO: dirEstado, ESCRITORIO_TOKEN: app.tokenInterno },
  });
  let erro = '';
  filho.stderr.on('data', (c) => (erro += c));
  filho.stdin.end(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'npx vercel deploy --prod' } }));
  const codigo = await new Promise((r) => filho.on('close', r));
  assert.strictEqual(codigo, 2);
  assert.match(erro, /Abri um pedido de aprovação/);
  assert.ok((await chamar(porta, 'GET', '/api/aprovacoes')).corpo.some((a) => a.agente === 'outro' && a.tipo === 'comando'));

  // Recado pro Dono.
  assert.strictEqual((await chamar(porta, 'POST', '/api/ferramentas/avisar_dono', { agente: 'outro', texto: 'terminei o corte' })).status, 200);
  await ate(() => sse.eventos.some((e) => e.tipo === 'recado' && e.recado.texto === 'terminei o corte'));
  assert.strictEqual((await chamar(porta, 'GET', '/api/recados')).corpo[0].agente, 'outro');
});

test('servidor MCP lista as 3 ferramentas e chama o escritório', async (t) => {
  const { app } = montar();
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const porta = app.address().port;
  t.after(() => { app.close(); app.pararTodos(); });
  const { spawn } = require('child_process');
  const filho = spawn('node', [path.join(__dirname, '../servidor/mcp-escritorio.js')],
    { env: { ...process.env, ESCRITORIO_PORTA: String(porta), ESCRITORIO_AGENTE: 'teste', ESCRITORIO_TOKEN: app.tokenInterno } });
  t.after(() => filho.kill());
  const respostas = [];
  require('readline').createInterface({ input: filho.stdout }).on('line', (l) => respostas.push(JSON.parse(l)));
  const enviar = (m) => filho.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
  enviar({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  enviar({ method: 'notifications/initialized' });
  enviar({ id: 2, method: 'tools/list' });
  enviar({ id: 3, method: 'tools/call', params: { name: 'pedir_aprovacao', arguments: { resumo: 'Pelo MCP', detalhe: 'd' } } });
  await ate(() => respostas.length >= 3);
  assert.strictEqual(respostas.find((r) => r.id === 1).result.serverInfo.name, 'escritorio');
  assert.deepStrictEqual(respostas.find((r) => r.id === 2).result.tools.map((f) => f.name), ['passar_tarefa', 'pedir_aprovacao', 'avisar_dono', 'criar_imagem']);
  assert.strictEqual(respostas.find((r) => r.id === 3).result.isError, false);
  assert.ok((await chamar(porta, 'GET', '/api/aprovacoes')).corpo.some((a) => a.resumo === 'Pelo MCP'));
});

test('anexo de imagem: grava o arquivo e devolve o caminho; rejeita o que não é imagem', async () => {
  const { app } = montar();
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const porta = app.address().port;
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcAQAAAABJRU5ErkJggg==';
  const ok = await chamar(porta, 'POST', '/api/imagens', { dados: png });
  assert.strictEqual(ok.status, 200);
  assert.ok(fs.existsSync(ok.corpo.caminho) && ok.corpo.caminho.endsWith('.png'));
  const ruim = await chamar(porta, 'POST', '/api/imagens', { dados: 'data:text/html;base64,PGgxPg==' });
  assert.strictEqual(ruim.status, 400);
  app.close();
});
