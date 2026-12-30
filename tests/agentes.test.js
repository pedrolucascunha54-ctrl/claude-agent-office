const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const config = require('../servidor/config');
const { listarAgentes } = require('../servidor/agentes');

const agentes = listarAgentes(config.DIR_AGENTES);

test('os 7 agentes da agência na ordem certa, com modelos válidos', () => {
  assert.deepStrictEqual(agentes.map((a) => a.id), ['chefe', 'copywriter', 'editor-video', 'trafego', 'sdr', 'sites', 'automacao']);
  for (const a of agentes) {
    assert.ok(config.MODELOS.includes(a.modelo), a.id);
    assert.ok(a.nome && a.setor && a.descricao, a.id);
  }
});

test('todo agente tem CLAUDE.md que puxa as regras do escritório', () => {
  for (const a of agentes) {
    const md = fs.readFileSync(path.join(a.pasta, 'CLAUDE.md'), 'utf8');
    assert.match(md, /REGRAS-DO-ESCRITORIO\.md/, a.id);
  }
});

test('todo caminho absoluto citado existe no disco', () => {
  const arquivos = [path.join(config.DIR_AGENTES, 'REGRAS-DO-ESCRITORIO.md'), ...agentes.map((a) => path.join(a.pasta, 'CLAUDE.md'))];
  for (const arq of arquivos) {
    const texto = fs.readFileSync(arq, 'utf8');
    const caminhos = [...texto.matchAll(/`((?:\/Users\/[^/`]+|~)\/[^`*]+?)`/g)].map((m) => m[1].replace(/^~/, os.homedir()));
    for (const c of caminhos) assert.ok(fs.existsSync(c), `${path.basename(path.dirname(arq))}: ${c}`);
  }
});

test('texto dos agentes sem travessão', () => {
  for (const a of agentes) {
    const md = fs.readFileSync(path.join(a.pasta, 'CLAUDE.md'), 'utf8') + JSON.stringify(a);
    assert.doesNotMatch(md, /[—–]/, a.id);
  }
});

test('settings base é válido e não traz caminho do Mac (o hook é gerado no boot)', () => {
  const texto = fs.readFileSync(config.SETTINGS_BASE, 'utf8');
  const s = JSON.parse(texto);
  assert.ok(s.permissions.allow.includes('mcp__escritorio'));
  assert.doesNotMatch(texto, /\/Users\//);
});

test('nenhum agente depende de coisa do Mac', () => {
  for (const arq of [path.join(config.DIR_AGENTES, 'REGRAS-DO-ESCRITORIO.md'), ...agentes.map((a) => path.join(a.pasta, 'CLAUDE.md'))]) {
    assert.doesNotMatch(fs.readFileSync(arq, 'utf8'), /pbcopy|\/Users\//, arq);
  }
});

test('regras e Chefe conhecem todos os agentes, e as skills ligadas existem', () => {
  const regras = fs.readFileSync(path.join(config.DIR_AGENTES, 'REGRAS-DO-ESCRITORIO.md'), 'utf8');
  const lista = regras.match(/IDs dos agentes: ([^\n]+)\./)[1].split(', ');
  assert.deepStrictEqual([...lista].sort(), agentes.map((a) => a.id).sort());
  const chefe = fs.readFileSync(path.join(config.DIR_AGENTES, 'chefe', 'CLAUDE.md'), 'utf8');
  for (const a of agentes) if (a.id !== 'chefe') assert.match(chefe, new RegExp('\\(' + a.id + '\\)'), a.id);
  for (const a of agentes) {
    const dir = path.join(a.pasta, '.claude', 'skills');
    if (!fs.existsSync(dir)) continue;
    for (const sk of fs.readdirSync(dir)) assert.ok(fs.existsSync(path.join(dir, sk, 'SKILL.md')), a.id + ': ' + sk);
  }
});
