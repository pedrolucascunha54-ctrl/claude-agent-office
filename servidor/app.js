// Servidor do escritório: rotas do chat + eventos ao vivo (SSE) + execução dos agentes.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { criarEstado } = require('./estado');
const { listarAgentes } = require('./agentes');
const { Fila } = require('./fila');
const { lerEquipe, montarEquipe } = require('./equipe');
const { montarArgs, rodar } = require('./claude');
const { liberar } = require('./trava');
const { registrarGasto, lerGasto, resumirGasto, modeloCurto } = require('./gasto');
const { criarUsuarios } = require('./usuarios');
const { criarGemini } = require('./gemini');

const MODELOS = ['haiku', 'sonnet', 'opus'];
const MAX_CORPO = 100 * 1024;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const MAX_REPASSES = 3;
const MAX_RECADOS = 50;
const MSG_SESSAO_PERDIDA = 'Não achei a conversa anterior deste agente. Clique em Nova conversa.';

// segredos: função que devolve { anthropicKey, gemini } (lida de novo a cada uso: trocar a chave não exige reiniciar)
// fetchGemini/baseGemini: só nos testes
function criarApp({ bin, dirEstado, dirAgentes, painel, settings, regras, equipe, max = 4, nome = 'Escritório IA',
  segredos = () => ({}), cookieSeguro = false, configClaude = null,
  fetchGemini, baseGemini }) {
  const estado = criarEstado(dirEstado);
  const usuarios = criarUsuarios(dirEstado);
  // Token que só os processos dos agentes recebem: as ferramentas não passam pelo login de pessoa.
  const tokenInterno = crypto.randomBytes(24).toString('hex');
  // Gemini: relê o segredos.json e só recria o cliente quando a config muda.
  const cacheado = (secao, criar) => {
    let c = { chave: null, cliente: null };
    return () => {
      const cfg = segredos()[secao] || {};
      const chave = JSON.stringify(cfg);
      if (c.chave !== chave) c = { chave, cliente: criar(cfg) };
      return c.cliente;
    };
  };
  const gemini = cacheado('gemini', (cfg) => criarGemini(cfg, { fetch: fetchGemini, base: baseGemini, dirEstado }));
  const dirPrevias = path.join(dirEstado, 'previas');
  // Config do servidor MCP das ferramentas (caminho absoluto do node, que o agente pode não ter no PATH).
  const mcp = path.join(dirEstado, 'mcp-escritorio.json');
  fs.writeFileSync(mcp, JSON.stringify({ mcpServers: { escritorio: {
    command: process.execPath, args: [path.join(__dirname, 'mcp-escritorio.js')] } } }, null, 1));
  const clientes = new Set();
  const processos = new Map();
  const emTarefa = new Map(); // id -> profundidade do repasse que está rodando

  const transmitir = (evento) => {
    const linha = 'data: ' + JSON.stringify(evento) + '\n\n';
    for (const res of clientes) res.write(linha);
  };

  const fila = new Fila(max, (id, status) => {
    estado.atualizar(id, (s) => { s.status = status; });
    transmitir({ tipo: 'status', agente: id, status });
  });

  const agentes = () => listarAgentes(dirAgentes);
  const acharAgente = (id) => agentes().find((a) => a.id === id);

  function registrar(id, de, texto, autor) {
    const mensagem = estado.adicionar(id, autor ? { de, texto, autor } : { de, texto });
    transmitir({ tipo: 'mensagem', agente: id, mensagem });
  }

  // Põe uma mensagem na fila do agente (usado por repasse e decisão do Dono).
  function enviar(id, texto, opts = {}) {
    const agente = acharAgente(id);
    if (!agente) return;
    fila.pedir(id, () => executar(agente, texto, opts)).catch((e) => {
      if (e.message !== 'cancelado') registrar(id, 'erro', 'Falha interna: ' + e.message);
    });
  }

  // A resposta final de quem recebeu a tarefa volta sozinha pra quem passou.
  function devolver(agente, opts, resposta) {
    transmitir({ tipo: 'conversa', de: agente.id, para: opts.origem, motivo: 'resposta' });
    registrar(opts.origem, 'resposta', 'Resposta do ' + agente.nome + ': ' + resposta);
    enviar(opts.origem, '[Resposta do ' + agente.nome + ' à tarefa que você passou]\n\n' + resposta,
      { profundidade: Math.max(0, opts.profundidade - 1) });
  }

  const novoId = () => crypto.randomUUID().slice(0, 8);
  const atualizarPainel = (agente) => transmitir({ tipo: 'agente', agente: resumoAgente(agente) });

  function abrirAprovacao(agente, dados) {
    const ap = { id: novoId(), quando: new Date().toISOString(), ...dados };
    estado.atualizar(agente.id, (s) => { s.aprovacoes = [...(s.aprovacoes || []), ap]; });
    registrar(agente.id, 'aprovacao', (ap.tipo === 'comando' ? 'Trava barrou e pediu sua aprovação: ' : 'Pediu sua aprovação: ') + ap.resumo);
    atualizarPainel(agente);
    return ap;
  }

  function listarAprovacoes() {
    return agentes().flatMap((a) => (estado.carregar(a.id).aprovacoes || []).map(({ pedido, ...ap }) => ({ ...ap, agente: a.id, nomeAgente: a.nome })));
  }

  async function decidir(aid, decisao, comentario, quem) {
    for (const a of agentes()) {
      const ap = (estado.carregar(a.id).aprovacoes || []).find((x) => x.id === aid);
      if (!ap) continue;
      estado.atualizar(a.id, (s) => { s.aprovacoes = (s.aprovacoes || []).filter((x) => x.id !== aid); });
      const dono = quem ? quem.nome : 'Dono';
      const coment = comentario ? ' Comentário de ' + dono + ': ' + comentario : '';
      let texto;
      if (decisao === 'recusar') {
        texto = '[Decisão do Dono] RECUSADO: ' + ap.resumo + '.' + (coment || ' Sem comentário.') + ' Não faça isso. Ajuste e diga o que fez.';
      } else if (ap.tipo === 'comando') {
        liberar(dirEstado, { agente: a.id, chave: ap.chave });
        texto = '[Decisão do Dono] APROVADO o comando que a trava barrou (' + ap.resumo + '). Ele está liberado uma vez nos próximos 30 minutos: rode EXATAMENTE o mesmo comando de novo, sem mudar nada.' + coment;
      } else {
        texto = '[Decisão do Dono] APROVADO: ' + ap.resumo + '.' + coment + ' Pode seguir.';
      }
      registrar(a.id, 'decisao', dono + (decisao === 'recusar' ? ' recusou: ' : ' aprovou: ') + ap.resumo + (comentario ? ' (' + comentario + ')' : ''));
      atualizarPainel(a);
      enviar(a.id, texto);
      return true;
    }
    return false;
  }

  async function ferramenta(req, res, nome) {
    let corpo;
    try { corpo = await lerCorpo(req); } catch (e) { return json(res, 400, { erro: e.message }); }
    const agente = acharAgente(String(corpo.agente || ''));
    if (!agente) return json(res, 404, { erro: 'Agente que chamou não existe.' });
    const texto = (k) => String(corpo[k] || '').trim();

    if (nome === 'passar_tarefa') {
      const alvo = acharAgente(texto('para'));
      if (!alvo) return json(res, 404, { erro: 'Não existe agente "' + texto('para') + '". Use um destes: ' + agentes().map((a) => a.id).join(', ') });
      if (alvo.id === agente.id) return json(res, 400, { erro: 'Você não pode passar tarefa pra você mesmo.' });
      if (!texto('texto')) return json(res, 400, { erro: 'Tarefa vazia.' });
      const modelo = texto('modelo').toLowerCase();
      if (modelo && !MODELOS.includes(modelo)) return json(res, 400, { erro: 'Modelo deve ser haiku, sonnet ou opus.' });
      const profundidade = (emTarefa.get(agente.id) || 0) + 1;
      if (profundidade > MAX_REPASSES) {
        return json(res, 409, { erro: 'Limite de repasses (' + MAX_REPASSES + ') atingido. Resolva você mesmo ou devolva pro Dono.' });
      }
      const etiqueta = modelo ? ' (' + modelo[0].toUpperCase() + modelo.slice(1) + (texto('motivo') ? ': ' + texto('motivo') : '') + ')' : '';
      transmitir({ tipo: 'conversa', de: agente.id, para: alvo.id, motivo: 'tarefa' });
      registrar(alvo.id, 'tarefa', 'Tarefa do ' + agente.nome + etiqueta + ': ' + texto('texto'));
      enviar(alvo.id, '[Tarefa passada pelo ' + agente.nome + '. Sua resposta final volta sozinha pra ele quando você terminar.]\n\n' + texto('texto'),
        { origem: agente.id, profundidade, modelo: modelo || undefined, motivo: texto('motivo') || undefined });
      return json(res, 202, { ok: true, mensagem: 'Tarefa entregue ao ' + alvo.nome + '. A resposta chega pra você como mensagem nova quando ele terminar. Termine sua vez agora.' });
    }
    if (nome === 'pedir_aprovacao') {
      if (!texto('resumo')) return json(res, 400, { erro: 'Falta o resumo do pedido.' });
      const ap = abrirAprovacao(agente, { tipo: 'pedido', resumo: texto('resumo'), detalhe: texto('detalhe') });
      return json(res, 200, { ok: true, id: ap.id, mensagem: 'Pedido aberto no painel. Termine sua vez agora dizendo o que está esperando. A decisão do Dono chega como mensagem nova.' });
    }
    if (nome === 'avisar_dono') {
      if (!texto('texto')) return json(res, 400, { erro: 'Recado vazio.' });
      const recado = { agente: agente.id, nomeAgente: agente.nome, texto: texto('texto'), quando: new Date().toISOString() };
      const r = estado.ler('recados', { lista: [] });
      estado.gravar('recados', { lista: [recado, ...r.lista].slice(0, MAX_RECADOS) });
      registrar(agente.id, 'recado', texto('texto'));
      transmitir({ tipo: 'recado', recado });
      return json(res, 200, { ok: true, mensagem: 'Recado entregue ao Dono.' });
    }
    if (nome === 'criar_imagem') {
      const g = gemini();
      try {
        const r = await g.gerar({ prompt: texto('prompt'), proporcao: texto('proporcao') || '1:1', tamanho: texto('tamanho') || '1K',
          referencias: Array.isArray(corpo.referencias) ? corpo.referencias.map(String) : [] });
        transmitir({ tipo: 'criativo', agente: agente.id, nome: r.nome });
        return json(res, 200, { ok: true, mensagem: 'Imagem pronta.\nArquivo: ' + r.arquivo + '\nNo painel: /api/criativos/' + r.nome +
          '\n(Coloque a linha /api/criativos/' + r.nome + ' na sua resposta pro Dono ver a imagem.)' +
          '\nUsadas hoje: ' + g.usadasHoje() + ' de ' + g.limiteDia + (r.texto ? '\nObservação do Gemini: ' + r.texto : '') });
      } catch (e) { return json(res, 400, { erro: e.message }); }
    }
    if (nome === 'trava') {
      const chave = String(corpo.chave || '');
      const pendente = (estado.carregar(agente.id).aprovacoes || []).find((x) => x.tipo === 'comando' && x.chave === chave);
      if (pendente) return json(res, 200, { ok: true, id: pendente.id });
      const ap = abrirAprovacao(agente, { tipo: 'comando', resumo: texto('motivo') || 'comando barrado', detalhe: chave, chave, ferramenta: texto('ferramenta') });
      return json(res, 200, { ok: true, id: ap.id });
    }
    return json(res, 404, { erro: 'Ferramenta não existe.' });
  }

  async function executar(agente, texto, opts = {}) {
    const id = agente.id;
    let ultimoTexto = '';
    emTarefa.set(id, opts.profundidade || 0);
    const s = estado.carregar(id);
    // avulsa = rotina automática: conversa nova e descartável, não mistura com o chat da equipe
    const nova = opts.avulsa || !s.sessionId;
    const sessionId = (!opts.avulsa && s.sessionId) || crypto.randomUUID();
    let terminou = false;
    const modeloUsado = opts.modelo || s.modelo || agente.modelo;
    const cincoAntes = ((estado.limites() || {}).cincoHoras || {}).uso ?? null;

    const aoEvento = (e) => {
      switch (e.tipo) {
        case 'inicio':
          if (!opts.avulsa) estado.atualizar(id, (x) => { x.sessionId = e.sessionId || sessionId; });
          break;
        case 'texto': ultimoTexto = e.texto; registrar(id, 'agente', e.texto); break;
        case 'passo': registrar(id, 'passo', e.texto); break;
        case 'bloqueado': registrar(id, 'bloqueado', e.texto); break;
        case 'contexto': {
          const x = estado.atualizar(id, (y) => { y.contexto.usados = e.usados; });
          transmitir({ tipo: 'contexto', agente: id, contexto: x.contexto });
          break;
        }
        case 'limites': {
          const limites = { cincoHoras: e.cincoHoras, semana: e.semana, quando: new Date().toISOString() };
          estado.salvarLimites(limites);
          transmitir({ tipo: 'limites', limites });
          break;
        }
        case 'fim': {
          terminou = true;
          const x = estado.atualizar(id, (y) => { if (e.janela) y.contexto.janela = e.janela; });
          transmitir({ tipo: 'contexto', agente: id, contexto: x.contexto });
          if (!e.ok) registrar(id, 'erro', e.resultado || 'O agente terminou com erro.');
          try {
            registrarGasto(dirEstado, { quando: new Date().toISOString(), agente: id, modelo: modeloCurto(e.modelo) || modeloUsado,
              motivo: opts.motivo || null, repasse: Boolean(opts.origem), ok: e.ok, uso: e.uso, custo: e.custo, duracaoMs: e.duracaoMs,
              cincoHorasAntes: cincoAntes });
            transmitir({ tipo: 'gasto', agente: id });
          } catch (err) { console.error('gasto:', err.message); }
          break;
        }
      }
    };

    const exec = rodar({
      bin, cwd: agente.pasta, aoEvento,
      envExtra: { ESCRITORIO_AGENTE: id, ESCRITORIO_PORTA: String(servidor.address().port), ESCRITORIO_ESTADO: dirEstado,
        ESCRITORIO_TOKEN: tokenInterno,
        // modo chave de API: configuração do Claude só do escritório (a chave vem do apiKeyHelper do settings)
        ...(configClaude ? { CLAUDE_CONFIG_DIR: configClaude } : {}) },
      args: montarArgs({ texto, modelo: modeloUsado, sessionId, nova, settings, regras, mcp }),
    });
    processos.set(id, exec);
    const r = await exec.promessa;
    processos.delete(id);
    emTarefa.delete(id);
    if (opts.origem) devolver(agente, opts, r.parado ? '(parado pelo Dono antes de terminar)' : ultimoTexto || '(terminou sem resposta em texto)');

    if (r.parado) return registrar(id, 'aviso', 'Parado por você.');
    if (r.codigo !== 0 && !terminou) {
      if (/No conversation found/i.test(r.erro)) return registrar(id, 'erro', MSG_SESSAO_PERDIDA);
      registrar(id, 'erro', 'O agente deu erro: ' + (r.erro || 'código ' + r.codigo).slice(-500));
    }
    return ultimoTexto;
  }

  function recadoDoServidor(agenteId, texto) {
    const agente = acharAgente(agenteId);
    const recado = { agente: agenteId, nomeAgente: agente ? agente.nome : agenteId, texto, quando: new Date().toISOString() };
    const r = estado.ler('recados', { lista: [] });
    estado.gravar('recados', { lista: [recado, ...r.lista].slice(0, MAX_RECADOS) });
    registrar(agenteId, 'recado', texto);
    transmitir({ tipo: 'recado', recado });
  }

  function resumoAgente(a) {
    const s = estado.carregar(a.id);
    return { id: a.id, nome: a.nome, setor: a.setor, descricao: a.descricao, modeloPadrao: a.modelo,
      modelo: s.modelo || a.modelo, status: fila.estado(a.id), contexto: s.contexto,
      aguardando: Array.isArray(s.aprovacoes) ? s.aprovacoes.length : 0 };
  }

  function lerCorpo(req, limite = MAX_CORPO) {
    return new Promise((resolve, reject) => {
      let t = '';
      req.on('data', (c) => { t += c; if (t.length > limite) { reject(new Error('grande demais')); req.destroy(); } });
      req.on('end', () => { try { resolve(t ? JSON.parse(t) : {}); } catch { reject(new Error('JSON inválido')); } });
    });
  }

  const json = (res, status, obj) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(obj));
  };

  // Contra pedido forjado vindo de outro site: se o navegador mandar Origin, tem que ser o mesmo endereço.
  function origemPermitida(req) {
    const origem = req.headers.origin;
    if (!origem) return true;
    try { return new URL(origem).host === req.headers.host; } catch { return false; }
  }

  const lerCookie = (req, nomeC) => {
    const m = (req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + nomeC + '=([^;]+)'));
    return m ? m[1] : null;
  };
  const cookieSessao = (valor, idade) => 'sessao=' + valor + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + idade + (cookieSeguro ? '; Secure' : '');
  // Arquivos que abrem sem login (a própria tela de login).
  const LIVRES = new Set(['/login.html', '/login.js', '/painel.css', '/logo.png']);

  // Arquivos do painel: só de dentro da pasta painel/ e só tipos conhecidos.
  function servirArquivo(res, p) {
    let rel;
    try { rel = decodeURIComponent(p); } catch { return json(res, 404, { erro: 'Não encontrado.' }); }
    if (rel === '/') rel = fs.existsSync(path.join(painel, 'index.html')) ? '/index.html' : '/chat.html';
    const base = path.resolve(painel);
    const arquivo = path.resolve(base, '.' + rel);
    const tipo = TIPOS[path.extname(arquivo).toLowerCase()];
    if (!tipo || !arquivo.startsWith(base + path.sep) || !fs.existsSync(arquivo) || !fs.statSync(arquivo).isFile()) {
      return json(res, 404, { erro: 'Não encontrado.' });
    }
    const cache = arquivo.includes(path.sep + 'vendor' + path.sep) ? 'max-age=86400' : 'no-store';
    res.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': cache });
    fs.createReadStream(arquivo).pipe(res);
  }

  async function rotear(req, res) {
    if (!origemPermitida(req)) return json(res, 403, { erro: 'Origem não permitida.' });
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;

    // Ferramentas dos agentes: só com o token interno, que só os processos dos agentes recebem.
    if (p.startsWith('/api/ferramentas/')) {
      const t = String(req.headers['x-escritorio-token'] || '');
      if (t.length !== tokenInterno.length || !crypto.timingSafeEqual(Buffer.from(t), Buffer.from(tokenInterno))) {
        return json(res, 403, { erro: 'Só os agentes do escritório usam isto.' });
      }
      if (req.method !== 'POST') return json(res, 405, { erro: 'Método não permitido.' });
      return ferramenta(req, res, p.slice('/api/ferramentas/'.length));
    }

    if (req.method === 'POST' && p === '/api/login') {
      let corpo;
      try { corpo = await lerCorpo(req); } catch (e) { return json(res, 400, { erro: e.message }); }
      try {
        const r = usuarios.entrar(corpo.email, corpo.senha);
        res.setHeader('Set-Cookie', cookieSessao(r.token, 30 * 86400));
        return json(res, 200, { ok: true, usuario: r.usuario });
      } catch (e) { return json(res, 401, { erro: e.message }); }
    }

    const token = lerCookie(req, 'sessao');
    const eu = usuarios.sessao(token);
    if (!eu) {
      if (req.method === 'GET' && LIVRES.has(p)) return servirArquivo(res, p);
      if (req.method === 'GET' && !p.startsWith('/api/')) { res.writeHead(302, { Location: '/login.html' }); return res.end(); }
      return json(res, 401, { erro: 'Entre de novo.' });
    }

    if (req.method === 'GET' && !p.startsWith('/api/')) return servirArquivo(res, p);

    if (req.method === 'POST' && p === '/api/sair') {
      usuarios.sair(token);
      res.setHeader('Set-Cookie', cookieSessao('', 0));
      return json(res, 200, { ok: true });
    }
    if (req.method === 'GET' && p === '/api/eu') {
      return json(res, 200, { usuario: eu, escritorio: nome, gemini: gemini().configurada() });
    }
    if (req.method === 'POST' && p === '/api/eu/senha') {
      let corpo;
      try { corpo = await lerCorpo(req); } catch (e) { return json(res, 400, { erro: e.message }); }
      try { usuarios.entrar(eu.email, corpo.atual); } catch { return json(res, 400, { erro: 'Senha atual errada.' }); }
      try { usuarios.trocarSenha(eu.id, String(corpo.nova || '')); } catch (e) { return json(res, 400, { erro: e.message }); }
      return json(res, 200, { ok: true, mensagem: 'Senha trocada. Entre de novo.' });
    }

    // Equipe: só o dono vê e mexe.
    if (p === '/api/usuarios' || p.startsWith('/api/usuarios/')) {
      if (eu.papel !== 'dono') return json(res, 403, { erro: 'Só o dono gerencia a equipe.' });
      if (req.method === 'GET' && p === '/api/usuarios') return json(res, 200, usuarios.listar());
      if (req.method === 'POST' && p === '/api/usuarios') {
        let corpo;
        try { corpo = await lerCorpo(req); } catch (e) { return json(res, 400, { erro: e.message }); }
        try { return json(res, 201, usuarios.criar({ nome: corpo.nome, email: corpo.email, papel: corpo.papel || 'equipe' })); }
        catch (e) { return json(res, 400, { erro: e.message }); }
      }
      const mU = p.match(/^\/api\/usuarios\/([\w-]+)$/);
      if (mU && req.method === 'DELETE') {
        if (mU[1] === eu.id) return json(res, 400, { erro: 'Você não pode remover você mesmo.' });
        try { usuarios.remover(mU[1]); return json(res, 200, { ok: true }); } catch (e) { return json(res, 400, { erro: e.message }); }
      }
      return json(res, 404, { erro: 'Não encontrado.' });
    }

    if (req.method === 'GET' && p === '/api/eventos') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write(': ok\n\n');
      clientes.add(res);
      const ping = setInterval(() => res.write(': ping\n\n'), 25000);
      req.on('close', () => { clearInterval(ping); clientes.delete(res); });
      return;
    }

    if (req.method === 'GET' && p === '/api/equipe') {
      return json(res, 200, montarEquipe(equipe ? lerEquipe(equipe) : { setores: [] }, agentes()));
    }

    if (req.method === 'GET' && p === '/api/agentes') {
      return json(res, 200, { agentes: agentes().map(resumoAgente), limites: estado.limites() });
    }

    // Anexo de imagem do chat: guarda em estado/imagens e devolve o caminho pro agente abrir com Read.
    if (req.method === 'POST' && p === '/api/imagens') {
      let corpo;
      try { corpo = await lerCorpo(req, 12 * 1024 * 1024); } catch (e) { return json(res, 400, { erro: e.message }); }
      const m = String(corpo.dados || '').match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
      if (!m) return json(res, 400, { erro: 'Só aceito imagem png, jpg, webp ou gif.' });
      const buf = Buffer.from(m[2], 'base64');
      if (buf.length > 8 * 1024 * 1024) return json(res, 413, { erro: 'Imagem maior que 8 MB.' });
      const dir = path.join(dirEstado, 'imagens');
      fs.mkdirSync(dir, { recursive: true });
      const arq = path.join(dir, Date.now() + '-' + novoId() + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]));
      fs.writeFileSync(arq, buf);
      return json(res, 200, { caminho: arq });
    }
    // Imagens geradas pelo Gemini e prévias de e-mail: só pra quem está logado, só arquivo da pasta certa.
    const mArq = p.match(/^\/api\/(criativos|previas)\/([\w-]+\.(png|jpg|webp|html))$/);
    if (req.method === 'GET' && mArq) {
      const ehPrevia = mArq[1] === 'previas';
      if (ehPrevia !== (mArq[3] === 'html')) return json(res, 404, { erro: 'Não encontrado.' });
      const arquivo = path.join(dirEstado, mArq[1], mArq[2]);
      if (!fs.existsSync(arquivo)) return json(res, 404, { erro: 'Não encontrado.' });
      res.writeHead(200, ehPrevia
        // HTML escrito por agente: abre em sandbox (sem script, sem acesso ao painel), só imagens externas
        ? { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
          'Content-Security-Policy': "sandbox; default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src https:" }
        : { 'Content-Type': TIPOS['.' + mArq[3]], 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
      return fs.createReadStream(arquivo).pipe(res);
    }
    if (req.method === 'GET' && p === '/api/aprovacoes') return json(res, 200, listarAprovacoes());
    if (req.method === 'GET' && p === '/api/gasto') {
      const itens = lerGasto(dirEstado);
      const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
      const semana = new Date(hoje.getTime() - 6 * 86400000);
      return json(res, 200, { hoje: resumirGasto(itens, hoje.toISOString()), semana: resumirGasto(itens, semana.toISOString()) });
    }
    if (req.method === 'GET' && p === '/api/recados') return json(res, 200, estado.ler('recados', { lista: [] }).lista);
    const mAp = p.match(/^\/api\/aprovacoes\/([\w-]+)$/);
    if (mAp && req.method === 'POST') {
      let corpo;
      try { corpo = await lerCorpo(req); } catch (e) { return json(res, 400, { erro: e.message }); }
      if (eu.papel !== 'dono') return json(res, 403, { erro: 'Só o dono aprova. Avise o dono pelo painel.' });
      if (!['aprovar', 'recusar'].includes(corpo.decisao)) return json(res, 400, { erro: 'Decisão deve ser aprovar ou recusar.' });
      if (!(await decidir(mAp[1], corpo.decisao, String(corpo.comentario || '').trim(), eu))) return json(res, 404, { erro: 'Pedido não encontrado (já decidido?).' });
      return json(res, 200, { ok: true });
    }

    const m = p.match(/^\/api\/agentes\/([\w-]+)\/(mensagens|mensagem|parar|nova-conversa|modelo)$/);
    if (!m) return json(res, 404, { erro: 'Não encontrado.' });
    const agente = acharAgente(m[1]);
    if (!agente) return json(res, 404, { erro: 'Agente não existe.' });
    const id = agente.id;
    const acao = m[2];

    if (req.method === 'GET' && acao === 'mensagens') return json(res, 200, estado.carregar(id).mensagens);
    if (req.method !== 'POST') return json(res, 405, { erro: 'Método não permitido.' });

    let corpo;
    try { corpo = await lerCorpo(req); } catch (e) { return json(res, 400, { erro: e.message }); }

    if (acao === 'mensagem') {
      const texto = String(corpo.texto || '').trim();
      if (!texto) return json(res, 400, { erro: 'Mensagem vazia.' });
      registrar(id, 'dono', texto, eu.nome);
      const quem = '[Mensagem de ' + eu.nome + (eu.papel === 'dono' ? ', dono da agência' : ', da equipe') + ']\n\n';
      fila.pedir(id, () => executar(agente, quem + texto)).catch((e) => {
        if (e.message !== 'cancelado') registrar(id, 'erro', 'Falha interna: ' + e.message);
      });
      return json(res, 202, { ok: true, status: fila.estado(id) });
    }

    if (acao === 'parar') {
      const naFila = fila.cancelar(id);
      const exec = processos.get(id);
      if (exec) exec.parar();
      else if (naFila) registrar(id, 'aviso', 'Mensagens na fila canceladas.');
      return json(res, 200, { ok: true });
    }

    if (acao === 'nova-conversa') {
      if (fila.estado(id) !== 'parado') return json(res, 409, { erro: 'Espere o agente terminar ou clique em Parar.' });
      estado.atualizar(id, (s) => { s.sessionId = null; s.contexto = { usados: 0, janela: null }; });
      registrar(id, 'aviso', 'Conversa nova começada.');
      transmitir({ tipo: 'contexto', agente: id, contexto: { usados: 0, janela: null } });
      return json(res, 200, { ok: true });
    }

    if (acao === 'modelo') {
      if (!MODELOS.includes(corpo.modelo)) return json(res, 400, { erro: 'Modelo deve ser haiku, sonnet ou opus.' });
      estado.atualizar(id, (s) => { s.modelo = corpo.modelo; });
      transmitir({ tipo: 'agente', agente: resumoAgente(agente) });
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { erro: 'Não encontrado.' });
  }

  const servidor = http.createServer((req, res) => {
    rotear(req, res).catch((e) => { console.error(e); if (!res.headersSent) json(res, 500, { erro: 'Erro interno.' }); });
  });

  servidor.fila = fila;
  servidor.gemini = gemini;
  servidor.usuarios = usuarios;
  servidor.tokenInterno = tokenInterno; // os testes usam pra chamar as ferramentas
  servidor.pedirAgente = (id, texto, opts = {}) => {
    const agente = acharAgente(id);
    if (!agente) return Promise.reject(new Error('agente ' + id + ' não existe'));
    registrar(id, 'tarefa', 'Rotina automática' + (opts.motivo ? ' (' + opts.motivo + ')' : '') + '.');
    return fila.pedir(id, () => executar(agente, texto, opts));
  };
  servidor.recado = recadoDoServidor;
  // Status no painel para trabalho que não passa pela fila (rotinas da agenda). Se a fila estiver rodando o agente, ela manda.
  servidor.marcarStatus = (id, status) => {
    if (fila.estado(id) !== 'parado') return;
    estado.atualizar(id, (s) => { s.status = status; });
    transmitir({ tipo: 'status', agente: id, status });
  };
  servidor.avisar = (id, texto) => registrar(id, 'aviso', texto);
  servidor.painel = painel;
  servidor.estado = estado;
  servidor.recuperar = () => estado.recuperarInterrompidos(agentes().map((a) => a.id));
  servidor.pararTodos = () => {
    for (const exec of processos.values()) exec.parar();
    for (const res of clientes) res.end();
  };
  return servidor;
}

module.exports = { criarApp };
