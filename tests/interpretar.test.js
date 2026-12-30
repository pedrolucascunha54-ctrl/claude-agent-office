const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { interpretar, resumirFerramenta } = require('../servidor/interpretar');

const linhas = fs.readFileSync(path.join(__dirname, 'fixtures/sessao.jsonl'), 'utf8').split('\n');
const eventos = linhas.flatMap(interpretar);
const deTipo = (t) => eventos.filter((e) => e.tipo === t);

test('fixture gera inicio com sessão e modelo', () => {
  const ini = deTipo('inicio');
  assert.strictEqual(ini.length, 1);
  assert.strictEqual(ini[0].sessionId, '11111111-2222-3333-4444-555555555555');
  assert.strictEqual(ini[0].modelo, 'claude-haiku-5-5');
});

test('fixture gera limites de 5h e semana', () => {
  const l = deTipo('limites')[0];
  assert.strictEqual(l.cincoHoras.uso, 0.08);
  assert.strictEqual(l.semana.uso, 0.24);
  assert.ok(l.cincoHoras.renova > 0);
});

test('fixture gera passos, bloqueio, texto e fim', () => {
  assert.strictEqual(deTipo('passo').length, 3);
  const b = deTipo('bloqueado');
  assert.strictEqual(b.length, 2);
  assert.match(b[0].texto, /BLOQUEADO/);
  assert.ok(deTipo('texto').some((e) => /Teco/.test(e.texto)));
  const fim = deTipo('fim')[0];
  assert.strictEqual(fim.ok, true);
  assert.strictEqual(fim.janela, 1000000);
  assert.strictEqual(fim.modelo, 'claude-haiku-5-5');
  assert.strictEqual(fim.custo, 0.00411888);
  assert.strictEqual(fim.duracaoMs, 5461);
  assert.deepStrictEqual(fim.uso, { entrada: 4, saida: 611, cacheLido: 53838, cacheCriado: 15208 });
});

test('contexto soma input + cache', () => {
  const c = deTipo('contexto');
  assert.ok(c.length > 0);
  assert.strictEqual(c[0].usados, 2 + 10130 + 21854);
});

test('linha vazia ou quebrada devolve []', () => {
  assert.deepStrictEqual(interpretar(''), []);
  assert.deepStrictEqual(interpretar('{quebrado'), []);
  assert.deepStrictEqual(interpretar('null'), []);
});

test('resumirFerramenta', () => {
  assert.strictEqual(resumirFerramenta('Bash', { command: 'ffmpeg -i a.mp4 b.mp4', description: 'Converte' }), 'Converte');
  assert.strictEqual(resumirFerramenta('Bash', { command: 'ffmpeg -i a.mp4 b.mp4' }), 'Bash: ffmpeg -i a.mp4 b.mp4');
  assert.ok(resumirFerramenta('Bash', { command: 'x'.repeat(500) }).length <= 120);
  assert.strictEqual(resumirFerramenta('Read', { file_path: '/a/b.md' }), 'Lendo /a/b.md');
});

test('modelo do fim é o que mais gastou, não o primeiro da lista', () => {
  const [fim] = interpretar(JSON.stringify({ type: 'result', modelUsage: {
    'claude-haiku-5-5': { costUSD: 0.01 }, 'claude-sonnet-5-5': { costUSD: 0.2, contextWindow: 200000 } } }));
  assert.strictEqual(fim.modelo, 'claude-sonnet-5-5');
});
