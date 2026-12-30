const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { criarEstado } = require('../servidor/estado');
const { listarAgentes } = require('../servidor/agentes');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'escritorio-'));

test('agente novo vem com o padrão', () => {
  const e = criarEstado(tmp());
  assert.deepStrictEqual(e.carregar('x'), {
    sessionId: null, modelo: null, status: 'parado', mensagens: [], contexto: { usados: 0, janela: null },
  });
});

test('guarda só as 300 últimas mensagens', () => {
  const e = criarEstado(tmp());
  for (let i = 0; i < 305; i++) e.adicionar('x', { de: 'dono', texto: 'm' + i });
  const m = e.carregar('x').mensagens;
  assert.strictEqual(m.length, 300);
  assert.strictEqual(m[0].texto, 'm5');
  assert.ok(m[0].quando);
});

test('recuperarInterrompidos devolve pra parado com aviso', () => {
  const e = criarEstado(tmp());
  e.salvar('a', { ...e.carregar('a'), status: 'trabalhando' });
  e.salvar('b', { ...e.carregar('b'), status: 'na fila' });
  e.recuperarInterrompidos(['a', 'b', 'c']);
  for (const id of ['a', 'b']) {
    const s = e.carregar(id);
    assert.strictEqual(s.status, 'parado');
    assert.match(s.mensagens.at(-1).texto, /Interrompido/);
    assert.strictEqual(s.mensagens.at(-1).de, 'aviso');
  }
  assert.strictEqual(e.carregar('c').mensagens.length, 0);
});

test('salvar não deixa .tmp e limites persistem', () => {
  const dir = tmp();
  const e = criarEstado(dir);
  e.salvar('a', e.carregar('a'));
  e.salvarLimites({ cincoHoras: { uso: 0.1 } });
  assert.deepStrictEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), []);
  assert.strictEqual(criarEstado(dir).limites().cincoHoras.uso, 0.1);
});

test('arquivo de estado corrompido volta pro padrão', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'a.json'), '{quebrado');
  assert.strictEqual(criarEstado(dir).carregar('a').status, 'parado');
});

test('listarAgentes lê agente.json e ordena', () => {
  const dir = tmp();
  for (const [id, ordem] of [['b', 2], ['a', 1]]) {
    fs.mkdirSync(path.join(dir, id));
    fs.writeFileSync(path.join(dir, id, 'agente.json'), JSON.stringify({ nome: id.toUpperCase(), setor: 'S', modelo: 'haiku', descricao: 'd', ordem }));
  }
  fs.mkdirSync(path.join(dir, 'sem-json'));
  const l = listarAgentes(dir);
  assert.deepStrictEqual(l.map((a) => a.id), ['a', 'b']);
  assert.strictEqual(l[0].nome, 'A');
});
