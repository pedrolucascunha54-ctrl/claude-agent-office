const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { montarEquipe, lerEquipe } = require('../servidor/equipe');
const { listarAgentes } = require('../servidor/agentes');

const EQUIPE = { setores: [
  { nome: 'A', papeis: [{ papel: 'Ativo', id: 'ativo', balcao: true }, { papel: 'Desligado', id: 'desligado' }, { papel: 'Sem id' }] },
] };

test('papel com agente ativo vira mesa ocupada, o resto vira vaga', () => {
  const r = montarEquipe(EQUIPE, [{ id: 'ativo', setor: 'A' }]);
  assert.deepStrictEqual(r.setores[0].mesas, [
    { papel: 'Ativo', agente: 'ativo', balcao: true },
    { papel: 'Desligado', agente: null, balcao: false },
    { papel: 'Sem id', agente: null, balcao: false },
  ]);
});

test('agente fora da equipe entra no setor dele, criado no fim se preciso', () => {
  const r = montarEquipe(EQUIPE, [{ id: 'novo', nome: 'Novo', setor: 'Financeiro X' }, { id: 'extra', nome: 'Extra', setor: 'A' }]);
  assert.strictEqual(r.setores.length, 2);
  assert.deepStrictEqual(r.setores[0].mesas[3], { papel: 'Extra', agente: 'extra', balcao: false });
  assert.deepStrictEqual(r.setores[1], { nome: 'Financeiro X', mesas: [{ papel: 'Novo', agente: 'novo', balcao: false }] });
});

test('equipe real: 6 setores na ordem e Chefe na sala da Recepção', () => {
  const raiz = path.join(__dirname, '..');
  const r = montarEquipe(lerEquipe(path.join(raiz, 'config/equipe.json')), listarAgentes(path.join(raiz, 'agentes')));
  assert.deepStrictEqual(r.setores.map((s) => s.nome),
    ['Recepção', 'Conteúdo', 'Tráfego', 'Comercial', 'Sites e Google', 'Automação']);
  assert.deepStrictEqual(r.setores[0].mesas[0], { papel: 'Chefe', agente: 'chefe', balcao: false, sala: true });
  const ocupadas = r.setores.flatMap((s) => s.mesas).filter((m) => m.agente).length;
  assert.strictEqual(ocupadas, 7);
});

test('arquivo de equipe ausente devolve equipe vazia', () => {
  assert.deepStrictEqual(lerEquipe('/nao/existe.json'), { setores: [] });
});
