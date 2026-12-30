// Equipe completa do escritório: junta os papéis previstos (config/equipe.json) com os agentes ativos.
const fs = require('fs');

function lerEquipe(arquivo) {
  try { return JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch { return { setores: [] }; }
}

function montarEquipe(equipe, agentes) {
  const ativos = new Map(agentes.map((a) => [a.id, a]));
  const usados = new Set();
  const setores = (equipe.setores || []).map((s) => ({
    nome: s.nome,
    mesas: (s.papeis || []).map((p) => {
      const ocupada = p.id && ativos.has(p.id);
      if (ocupada) usados.add(p.id);
      return { papel: p.papel, agente: ocupada ? p.id : null, balcao: Boolean(p.balcao), ...(p.sala ? { sala: true } : {}) };
    }),
  }));
  for (const a of agentes) {
    if (usados.has(a.id)) continue;
    let setor = setores.find((s) => s.nome === a.setor);
    if (!setor) { setor = { nome: a.setor || 'Outros', mesas: [] }; setores.push(setor); }
    setor.mesas.push({ papel: a.nome || a.id, agente: a.id, balcao: false });
  }
  return { setores };
}

module.exports = { lerEquipe, montarEquipe };
