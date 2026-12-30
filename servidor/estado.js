// Estado de cada agente em estado/<id>.json e dos limites do plano em estado/limites.json.
const fs = require('fs');
const path = require('path');

const MAX_MENSAGENS = 300;

const padrao = () => ({
  sessionId: null, modelo: null, status: 'parado', mensagens: [], contexto: { usados: 0, janela: null },
});

function criarEstado(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const arquivo = (nome) => path.join(dir, nome + '.json');

  function lerJson(nome, base) {
    try { return { ...base, ...JSON.parse(fs.readFileSync(arquivo(nome), 'utf8')) }; } catch { return base; }
  }

  function gravarJson(nome, obj) {
    const tmp = arquivo(nome) + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 1));
    fs.renameSync(tmp, arquivo(nome));
  }

  const carregar = (id) => lerJson(id, padrao());
  const salvar = (id, obj) => gravarJson(id, obj);

  function atualizar(id, fn) {
    const s = carregar(id);
    fn(s);
    salvar(id, s);
    return s;
  }

  function adicionar(id, msg) {
    const completa = { ...msg, quando: msg.quando || new Date().toISOString() };
    atualizar(id, (s) => {
      s.mensagens.push(completa);
      if (s.mensagens.length > MAX_MENSAGENS) s.mensagens = s.mensagens.slice(-MAX_MENSAGENS);
    });
    return completa;
  }

  function recuperarInterrompidos(ids) {
    for (const id of ids) {
      const s = carregar(id);
      if (s.status === 'trabalhando' || s.status === 'na fila') {
        atualizar(id, (x) => { x.status = 'parado'; });
        adicionar(id, { de: 'aviso', texto: 'Interrompido: o escritório foi fechado no meio do trabalho.' });
      }
    }
  }

  return {
    carregar, salvar, atualizar, adicionar, recuperarInterrompidos,
    limites: () => lerJson('limites', {}),
    salvarLimites: (l) => gravarJson('limites', l),
    ler: (nome, base) => lerJson(nome, base),
    gravar: (nome, obj) => gravarJson(nome, obj),
  };
}

module.exports = { criarEstado };
