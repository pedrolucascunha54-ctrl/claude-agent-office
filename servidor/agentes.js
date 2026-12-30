// Registro dos agentes: cada pasta agentes/<id>/ com agente.json é um agente ativo.
const fs = require('fs');
const path = require('path');

function listarAgentes(dir) {
  const lista = [];
  for (const id of fs.readdirSync(dir)) {
    const arq = path.join(dir, id, 'agente.json');
    if (!fs.existsSync(arq)) continue;
    try {
      lista.push({ id, ...JSON.parse(fs.readFileSync(arq, 'utf8')), pasta: path.join(dir, id) });
    } catch { /* agente.json quebrado: fica de fora */ }
  }
  return lista.sort((a, b) => (a.ordem ?? 99) - (b.ordem ?? 99));
}

module.exports = { listarAgentes };
