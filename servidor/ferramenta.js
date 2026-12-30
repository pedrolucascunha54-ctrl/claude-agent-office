#!/usr/bin/env node
// Ferramentas do escritório pros agentes (rodadas pelo Bash):
//   node servidor/ferramenta.js passar_tarefa <id-do-agente> [haiku|sonnet|opus] '<tarefa>'
//   node servidor/ferramenta.js pedir_aprovacao '<resumo>' '<detalhe>'
//   node servidor/ferramenta.js avisar_dono '<recado>'
const http = require('http');
const path = require('path');

// Chama a ferramenta no servidor do escritório. Devolve { ok, texto }.
function chamar(nome, dados, agente = agenteAtual()) {
  return new Promise((resolve) => {
    if (!agente) return resolve({ ok: false, texto: 'Não sei qual agente está chamando.' });
    const corpo = JSON.stringify({ agente, ...dados });
    const req = http.request({
      host: '127.0.0.1', port: Number(process.env.ESCRITORIO_PORTA || 4848), method: 'POST', path: '/api/ferramentas/' + nome,
      headers: { 'Content-Type': 'application/json', 'X-Escritorio-Token': process.env.ESCRITORIO_TOKEN || '', 'Content-Length': Buffer.byteLength(corpo) },
    }, (res) => {
      let t = '';
      res.on('data', (c) => (t += c));
      res.on('end', () => {
        let j = {};
        try { j = JSON.parse(t); } catch { /* vazio */ }
        resolve(res.statusCode < 300 ? { ok: true, texto: j.mensagem || 'ok' } : { ok: false, texto: 'Não deu: ' + (j.erro || res.statusCode) });
      });
    });
    req.on('error', () => resolve({ ok: false, texto: 'O escritório está desligado.' }));
    req.end(corpo);
  });
}

function agenteAtual() {
  return process.env.ESCRITORIO_AGENTE ||
    (path.basename(path.dirname(process.cwd())) === 'agentes' ? path.basename(process.cwd()) : '');
}

module.exports = { chamar };

if (require.main === module) {
  const [nome, ...args] = process.argv.slice(2);
  const montar = {
    passar_tarefa: ([para, ...texto]) => {
      const m = /^(haiku|sonnet|opus)$/.test(texto[0] || '') && texto.length > 1 ? texto.shift() : '';
      return { para, texto: texto.join(' '), ...(m ? { modelo: m } : {}) };
    },
    pedir_aprovacao: ([resumo, ...detalhe]) => ({ resumo, detalhe: detalhe.join(' ') }),
    avisar_dono: (texto) => ({ texto: texto.join(' ') }),
  };
  if (!montar[nome]) {
    console.error("Uso: passar_tarefa <id> '<tarefa>' | pedir_aprovacao '<resumo>' '<detalhe>' | avisar_dono '<recado>'");
    process.exit(1);
  }
  chamar(nome, montar[nome](args)).then((r) => { (r.ok ? console.log : console.error)(r.texto); process.exit(r.ok ? 0 : 1); });
}
