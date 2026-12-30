const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { registrarGasto, lerGasto, resumirGasto, modeloCurto } = require('../servidor/gasto');

test('grava e lê linhas, ignorando linha quebrada', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gasto-'));
  registrarGasto(dir, { agente: 'a', quando: '2026-11-17T10:00:00Z' });
  fs.appendFileSync(path.join(dir, 'gasto.jsonl'), '{quebrada\n');
  registrarGasto(dir, { agente: 'b', quando: '2026-11-17T11:00:00Z' });
  assert.deepStrictEqual(lerGasto(dir).map((x) => x.agente), ['a', 'b']);
  assert.deepStrictEqual(lerGasto(path.join(dir, 'nao-existe')), []);
});

test('resumo soma por agente e modelo, filtra por data e calcula o peso', () => {
  const itens = [
    { agente: 'chefe', modelo: 'haiku', quando: '2026-11-16T10:00:00Z', uso: { entrada: 1000 }, custo: 9 },
    { agente: 'chefe', modelo: 'haiku', quando: '2026-11-17T10:00:00Z', uso: { entrada: 10, cacheCriado: 20, saida: 5, cacheLido: 999 }, custo: 1, duracaoMs: 4000 },
    { agente: 'editor-video', modelo: 'sonnet', quando: '2026-11-17T11:00:00Z', uso: { saida: 100 }, custo: 3 },
  ];
  const r = resumirGasto(itens, '2026-11-17T00:00:00Z');
  assert.strictEqual(r.total.tarefas, 2);
  assert.strictEqual(r.porAgente.chefe.tokens, 35);
  assert.strictEqual(r.porAgente.chefe.segundos, 4);
  assert.strictEqual(r.porAgente['editor-video'].peso, 0.75);
  assert.strictEqual(r.porModelo.haiku.peso, 0.25);
  assert.strictEqual(resumirGasto([]).total.tarefas, 0);
});

test('modelo curto a partir do id', () => {
  assert.strictEqual(modeloCurto('claude-sonnet-5-5'), 'sonnet');
  assert.strictEqual(modeloCurto('claude-haiku-5-5[1m]'), 'haiku');
  assert.strictEqual(modeloCurto(''), '');
});
