// Transforma cada linha do `claude -p --output-format stream-json` em eventos do escritório.

const MAX_RESUMO = 120;

function cortar(texto, max = MAX_RESUMO) {
  const t = String(texto).replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

function resumirFerramenta(nome, input = {}) {
  if (input.description) return cortar(input.description);
  switch (nome) {
    case 'Bash': return cortar('Bash: ' + (input.command || ''));
    case 'Read': return cortar('Lendo ' + (input.file_path || ''));
    case 'Write': return cortar('Criando ' + (input.file_path || ''));
    case 'Edit': return cortar('Editando ' + (input.file_path || ''));
    case 'Glob':
    case 'Grep': return cortar('Procurando ' + (input.pattern || ''));
    case 'WebFetch': return cortar('Abrindo ' + (input.url || ''));
    case 'WebSearch': return cortar('Pesquisando ' + (input.query || ''));
    case 'TodoWrite': return 'Atualizando a lista de tarefas';
    default: return cortar(nome);
  }
}

function textoDoResultado(conteudo) {
  if (typeof conteudo === 'string') return conteudo;
  if (Array.isArray(conteudo)) return conteudo.map((c) => (c && c.text) || '').join(' ');
  return '';
}

const PADRAO_BLOQUEIO = /hook error|TRAVA DO ESCRIT|has been denied|permission.*denied/i;

function janela(modelUsage) {
  if (!modelUsage) return null;
  const valores = Object.values(modelUsage).map((m) => m.contextWindow).filter(Boolean);
  return valores.length ? Math.max(...valores) : null;
}

// O modelo que mais gastou na vez (o Claude usa o Haiku por baixo pra tarefas auxiliares).
function modeloPrincipal(modelUsage) {
  const lista = Object.entries(modelUsage || {});
  if (!lista.length) return '';
  return lista.sort((a, b) => (b[1].costUSD || 0) - (a[1].costUSD || 0))[0][0];
}

function interpretar(linha) {
  let e;
  try { e = JSON.parse(linha); } catch { return []; }
  if (!e || typeof e !== 'object') return [];

  if (e.type === 'system' && e.subtype === 'init') {
    return [{ tipo: 'inicio', sessionId: e.session_id, modelo: e.model }];
  }

  if (e.type === 'rate_limit_event') {
    const w = (e.rate_limit_info && e.rate_limit_info.unifiedWindows) || {};
    const pega = (j) => (j ? { uso: j.utilization, renova: j.resetsAt } : null);
    return [{ tipo: 'limites', cincoHoras: pega(w.five_hour), semana: pega(w.seven_day) }];
  }

  if (e.type === 'assistant' && e.message) {
    const saida = [];
    for (const c of e.message.content || []) {
      if (c.type === 'text' && c.text && c.text.trim()) saida.push({ tipo: 'texto', texto: c.text });
      if (c.type === 'tool_use') saida.push({ tipo: 'passo', texto: resumirFerramenta(c.name, c.input) });
    }
    const u = e.message.usage;
    if (u) {
      const usados = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
      saida.push({ tipo: 'contexto', usados });
    }
    return saida;
  }

  if (e.type === 'user' && e.message && Array.isArray(e.message.content)) {
    return e.message.content
      .filter((c) => c.type === 'tool_result' && c.is_error)
      .map((c) => textoDoResultado(c.content))
      .filter((t) => PADRAO_BLOQUEIO.test(t))
      .map((t) => ({ tipo: 'bloqueado', texto: cortar(t.replace(/^.*?\]:\s*/, ''), 400) }));
  }

  if (e.type === 'result') {
    const u = e.usage || {};
    return [{ tipo: 'fim', ok: !e.is_error, resultado: e.result || '', janela: janela(e.modelUsage),
      modelo: modeloPrincipal(e.modelUsage), custo: e.total_cost_usd || 0, duracaoMs: e.duration_ms || 0,
      uso: { entrada: u.input_tokens || 0, saida: u.output_tokens || 0, cacheLido: u.cache_read_input_tokens || 0,
        cacheCriado: u.cache_creation_input_tokens || 0 } }];
  }

  return [];
}

module.exports = { interpretar, resumirFerramenta };
