#!/usr/bin/env node
// Claude de mentira pros testes: repete a fixture real trocando o session_id.
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const valor = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : null; };
const sessao = valor('--session-id') || valor('--resume');
const texto = valor('-p') || '';

if (process.env.FAKE_LOG) fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ args, cwd: process.cwd(), env: { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || null, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR || null } }) + '\n');

if (texto.includes('FALHA')) {
  process.stderr.write('No conversation found with session ID: ' + sessao);
  process.exit(1);
}

const linhas = fs.readFileSync(path.join(__dirname, 'fixtures/sessao.jsonl'), 'utf8').trim().split('\n');
const demora = Number(process.env.FAKE_DEMORA || 0);
let i = 0;
(function proxima() {
  if (i >= linhas.length) return process.exit(0);
  const e = JSON.parse(linhas[i++]);
  if (e.session_id) e.session_id = sessao;
  process.stdout.write(JSON.stringify(e) + '\n');
  setTimeout(proxima, demora / linhas.length);
})();
