// Gasto de cada tarefa em estado/gasto.jsonl (uma linha por vez que um agente rodou) e o resumo pro painel.
const fs = require('fs');
const path = require('path');

const arquivo = (dir) => path.join(dir, 'gasto.jsonl');

function registrarGasto(dir, item) {
  fs.appendFileSync(arquivo(dir), JSON.stringify(item) + '\n');
}

function lerGasto(dir) {
  if (!fs.existsSync(arquivo(dir))) return [];
  return fs.readFileSync(arquivo(dir), 'utf8').split('\n').flatMap((l) => {
    try { return l ? [JSON.parse(l)] : []; } catch { return []; }
  });
}

// Tokens que pesam no plano: entrada + cache criado + saída (cache lido é barato e fica de fora).
const tokensDe = (u = {}) => (u.entrada || 0) + (u.cacheCriado || 0) + (u.saida || 0);
const vazio = () => ({ tarefas: 0, tokens: 0, custo: 0, segundos: 0 });
function somar(alvo, item) {
  alvo.tarefas += 1;
  alvo.tokens += tokensDe(item.uso);
  alvo.custo += item.custo || 0;
  alvo.segundos += Math.round((item.duracaoMs || 0) / 1000);
}

// Resumo desde uma data (ISO). `peso` = parte do gasto do escritório (0..1), pelo custo de tabela.
function resumirGasto(itens, desde = '') {
  const total = vazio();
  const porAgente = {};
  const porModelo = {};
  for (const item of itens) {
    if (!item || (item.quando || '') < desde) continue;
    somar(total, item);
    somar((porAgente[item.agente] ||= vazio()), item);
    somar((porModelo[item.modelo || '?'] ||= vazio()), item);
  }
  for (const grupo of [porAgente, porModelo]) {
    for (const v of Object.values(grupo)) v.peso = total.custo ? v.custo / total.custo : 0;
  }
  return { total, porAgente, porModelo };
}

// Nome curto do modelo a partir do id completo (claude-sonnet-5-5 -> sonnet).
function modeloCurto(id = '') {
  const m = String(id).match(/haiku|sonnet|opus/i);
  return m ? m[0].toLowerCase() : String(id);
}

module.exports = { registrarGasto, lerGasto, resumirGasto, modeloCurto, tokensDe };
