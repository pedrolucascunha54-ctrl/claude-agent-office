const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { Fila } = require('../servidor/fila');
const { montarArgs, rodar } = require('../servidor/claude');

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

test('nunca mais de 4 ao mesmo tempo', async () => {
  const fila = new Fila(4);
  let agora = 0, pico = 0;
  const tarefa = async () => { agora++; pico = Math.max(pico, agora); await espera(30); agora--; };
  await Promise.all(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => fila.pedir(id, tarefa)));
  assert.strictEqual(pico, 4);
});

test('mesmo agente roda em sequência e status muda', async () => {
  const mudancas = [];
  const fila = new Fila(4, (id, s) => mudancas.push(s));
  const ordem = [];
  const p1 = fila.pedir('a', async () => { ordem.push('1 começa'); await espera(30); ordem.push('1 termina'); });
  const p2 = fila.pedir('a', async () => { ordem.push('2 começa'); });
  assert.strictEqual(fila.estado('a'), 'trabalhando');
  await Promise.all([p1, p2]);
  assert.deepStrictEqual(ordem, ['1 começa', '1 termina', '2 começa']);
  assert.strictEqual(fila.estado('a'), 'parado');
  assert.strictEqual(mudancas.at(-1), 'parado');
});

test('agente esperando vaga fica "na fila"', async () => {
  const fila = new Fila(1);
  const p1 = fila.pedir('a', () => espera(30));
  const p2 = fila.pedir('b', () => espera(1));
  assert.strictEqual(fila.estado('b'), 'na fila');
  await Promise.all([p1, p2]);
});

test('erro numa tarefa não trava as próximas', async () => {
  const fila = new Fila(1);
  const p1 = fila.pedir('a', async () => { throw new Error('x'); });
  await assert.rejects(p1);
  let rodou = false;
  await fila.pedir('a', async () => { rodou = true; });
  assert.ok(rodou);
});

test('cancelar tira da fila o que não começou', async () => {
  const fila = new Fila(1);
  const p1 = fila.pedir('a', () => espera(30));
  const p2 = fila.pedir('b', async () => { throw new Error('não devia rodar'); });
  assert.strictEqual(fila.cancelar('b'), 1);
  await assert.rejects(p2, /cancelad/);
  await p1;
  assert.strictEqual(fila.estado('b'), 'parado');
});

test('montarArgs nova e retomada', () => {
  const base = { texto: 'oi', modelo: 'haiku', sessionId: 'abc', settings: '/s.json' };
  const nova = montarArgs({ ...base, nova: true });
  assert.deepStrictEqual(nova.slice(0, 4), ['-p', 'oi', '--model', 'haiku']);
  assert.deepStrictEqual(nova.slice(-2), ['--session-id', 'abc']);
  assert.ok(nova.includes('project,local') && nova.includes('/s.json') && nova.includes('stream-json'));
  assert.deepStrictEqual(montarArgs({ ...base, nova: false }).slice(-2), ['--resume', 'abc']);
  const comRegras = montarArgs({ ...base, nova: true, regras: '/r.md' });
  assert.strictEqual(comRegras[comRegras.indexOf('--append-system-prompt-file') + 1], '/r.md');
  assert.ok(!nova.includes('--append-system-prompt-file'));
});

const FAKE = path.join(__dirname, 'fake-claude.js');

test('rodar com claude falso entrega eventos', async () => {
  const eventos = [];
  const { promessa } = rodar({ bin: FAKE, cwd: __dirname, args: montarArgs({ texto: 'oi', modelo: 'haiku', sessionId: 's1', nova: true, settings: 'x' }), aoEvento: (e) => eventos.push(e) });
  const r = await promessa;
  assert.strictEqual(r.codigo, 0);
  assert.strictEqual(eventos.find((e) => e.tipo === 'inicio').sessionId, 's1');
  assert.ok(eventos.some((e) => e.tipo === 'texto'));
  assert.ok(eventos.some((e) => e.tipo === 'fim'));
});

test('rodar devolve o erro do stderr', async () => {
  const { promessa } = rodar({ bin: FAKE, cwd: __dirname, args: montarArgs({ texto: 'FALHA', modelo: 'haiku', sessionId: 's1', nova: false, settings: 'x' }), aoEvento: () => {} });
  const r = await promessa;
  assert.strictEqual(r.codigo, 1);
  assert.match(r.erro, /No conversation found/);
});

test('parar mata o processo', async () => {
  process.env.FAKE_DEMORA = '5000';
  const { promessa, parar } = rodar({ bin: FAKE, cwd: __dirname, args: montarArgs({ texto: 'oi', modelo: 'haiku', sessionId: 's1', nova: true, settings: 'x' }), aoEvento: () => {} });
  delete process.env.FAKE_DEMORA;
  setTimeout(parar, 100);
  const inicio = Date.now();
  const r = await promessa;
  assert.ok(Date.now() - inicio < 3000);
  assert.strictEqual(r.parado, true);
});
