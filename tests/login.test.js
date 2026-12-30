const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { criarUsuarios } = require('../servidor/usuarios');
const { criarApp } = require('../servidor/app');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'esc-login-'));

test('usuários: cria, entra, trava depois de 5 erros, remove e não apaga o único dono', () => {
  const u = criarUsuarios(tmp());
  const { senha } = u.criar({ nome: 'Ana', email: 'Ana@Agencia.com', papel: 'dono' });
  assert.ok(senha.length >= 12);
  assert.throws(() => u.criar({ nome: 'X', email: 'ana@agencia.com', papel: 'equipe' }), /Já existe/);
  assert.throws(() => u.criar({ nome: 'X', email: 'x@y.com', papel: 'chefe' }), /Papel/);
  const r = u.entrar('ana@agencia.com', senha);
  assert.strictEqual(u.sessao(r.token).nome, 'Ana');
  assert.strictEqual(u.sessao('a'.repeat(64)), null);
  const t0 = Date.now();
  for (let i = 0; i < 5; i++) assert.throws(() => u.entrar('ana@agencia.com', 'errada', t0), /errados/);
  assert.throws(() => u.entrar('ana@agencia.com', senha, t0), /Muitas tentativas/);
  assert.ok(u.entrar('ana@agencia.com', senha, t0 + 16 * 60000).token);
  const ana = u.listar()[0];
  assert.throws(() => u.remover(ana.id), /único dono/);
  u.trocarSenha(ana.id, 'nova-senha-123');
  assert.strictEqual(u.sessao(r.token), null, 'trocar senha derruba as sessões');
  assert.ok(!JSON.stringify(u.listar()).includes('hash'));
});

function chamar(porta, metodo, rota, corpo, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: porta, method: metodo, path: rota,
      headers: { 'Content-Type': 'application/json', ...headers } }, (res) => {
      let t = '';
      res.on('data', (c) => (t += c));
      res.on('end', () => { let j = null; try { j = JSON.parse(t); } catch { /* html */ } resolve({ status: res.statusCode, headers: res.headers, corpo: j }); });
    });
    req.on('error', reject);
    req.end(corpo ? JSON.stringify(corpo) : undefined);
  });
}

test('servidor: login, papéis (equipe não aprova) e pedido de aprovação só o dono decide', async (t) => {
  const dirAgentes = tmp();
  fs.mkdirSync(path.join(dirAgentes, 'sites'));
  fs.writeFileSync(path.join(dirAgentes, 'sites/agente.json'), JSON.stringify({ nome: 'Sites', setor: 'Sites', modelo: 'haiku', descricao: 'd', ordem: 1 }));
  const painel = tmp();
  fs.writeFileSync(path.join(painel, 'index.html'), '<h1>painel</h1>');
  fs.writeFileSync(path.join(painel, 'login.html'), '<h1>login</h1>');
  process.env.FAKE_LOG = path.join(tmp(), 'args.jsonl');
  const app = criarApp({ bin: path.join(__dirname, 'fake-claude.js'), dirEstado: tmp(), dirAgentes, painel, settings: '/x.json',
    nome: 'Agência X', segredos: () => ({ anthropicKey: 'sk-teste' }), configClaude: '/tmp/x/claude-config' });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  t.after(() => { app.close(); app.pararTodos(); });
  const porta = app.address().port;
  const ferr = (nome, corpo) => chamar(porta, 'POST', '/api/ferramentas/' + nome, { agente: 'sites', ...corpo }, { 'X-Escritorio-Token': app.tokenInterno });

  // sem login: página manda pro login, API recusa
  assert.strictEqual((await chamar(porta, 'GET', '/')).headers.location, '/login.html');
  assert.strictEqual((await chamar(porta, 'GET', '/login.html')).status, 200);
  assert.strictEqual((await chamar(porta, 'GET', '/api/agentes')).status, 401);

  app.usuarios.criar({ nome: 'Dona', email: 'dona@x.com', papel: 'dono', senha: 'senha-dona-1' });
  assert.strictEqual((await chamar(porta, 'POST', '/api/login', { email: 'dona@x.com', senha: 'errada' })).status, 401);
  const login = await chamar(porta, 'POST', '/api/login', { email: 'dona@x.com', senha: 'senha-dona-1' });
  assert.match(login.headers['set-cookie'][0], /HttpOnly; SameSite=Strict/);
  const dona = { Cookie: login.headers['set-cookie'][0].split(';')[0] };
  const eu = (await chamar(porta, 'GET', '/api/eu', null, dona)).corpo;
  assert.deepStrictEqual([eu.usuario.papel, eu.escritorio], ['dono', 'Agência X']);

  // dono cria alguém da equipe
  const novo = await chamar(porta, 'POST', '/api/usuarios', { nome: 'Beto', email: 'beto@x.com' }, dona);
  assert.strictEqual(novo.status, 201);
  const lb = await chamar(porta, 'POST', '/api/login', { email: 'beto@x.com', senha: novo.corpo.senha });
  const beto = { Cookie: lb.headers['set-cookie'][0].split(';')[0] };
  assert.strictEqual((await chamar(porta, 'GET', '/api/usuarios', null, beto)).status, 403);

  // equipe conversa: a mensagem chega no agente dizendo quem mandou; a chave NÃO vai no ambiente e o Claude usa config isolada
  assert.strictEqual((await chamar(porta, 'POST', '/api/agentes/sites/mensagem', { texto: 'oi' }, beto)).status, 202);
  await new Promise((r) => setTimeout(r, 600));
  const exec = JSON.parse(fs.readFileSync(process.env.FAKE_LOG, 'utf8').trim().split('\n')[0]);
  assert.match(exec.args[exec.args.indexOf('-p') + 1], /\[Mensagem de Beto, da equipe\]/);
  assert.strictEqual(exec.env.ANTHROPIC_API_KEY, null);
  assert.match(exec.env.CLAUDE_CONFIG_DIR, /claude-config$/);
  const msgs = (await chamar(porta, 'GET', '/api/agentes/sites/mensagens', null, beto)).corpo;
  assert.strictEqual(msgs[0].autor, 'Beto');

  // ferramenta sem token interno é recusada; com token abre o balão. Equipe não aprova, dono aprova e o agente recebe a decisão.
  assert.strictEqual((await chamar(porta, 'POST', '/api/ferramentas/pedir_aprovacao', { agente: 'sites', resumo: 'x' }, dona)).status, 403);
  const alt = await ferr('pedir_aprovacao', { resumo: 'Publicar site do cliente', detalhe: 'git push' });
  assert.strictEqual(alt.status, 200);
  const [ap] = (await chamar(porta, 'GET', '/api/aprovacoes', null, beto)).corpo;
  assert.strictEqual(ap.tipo, 'pedido');
  assert.strictEqual((await chamar(porta, 'POST', '/api/aprovacoes/' + ap.id, { decisao: 'aprovar' }, beto)).status, 403);
  assert.strictEqual((await chamar(porta, 'POST', '/api/aprovacoes/' + ap.id, { decisao: 'aprovar' }, dona)).status, 200);
  await new Promise((r) => setTimeout(r, 600));
  const ultimas = fs.readFileSync(process.env.FAKE_LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(ultimas.some((e) => /\[Decisão do Dono\] APROVADO: Publicar site/.test(e.args[e.args.indexOf('-p') + 1])));

  // sair derruba a sessão
  await chamar(porta, 'POST', '/api/sair', null, beto);
  assert.strictEqual((await chamar(porta, 'GET', '/api/eu', null, beto)).status, 401);
});
