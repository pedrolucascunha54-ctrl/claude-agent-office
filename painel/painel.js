// Painel do escritório: eventos ao vivo, cartões, lista por setor, chat e a cena 3D.
import { criarEscritorio } from './escritorio3d.js';
import { corAgente, corSetor, modelo, status as infoStatus } from './cores.js';
import { escapar, markdown, hora, iniciais } from './texto.js';

const $ = (s) => document.querySelector(s);
const st = { agentes: [], equipe: { setores: [] }, limites: null, atual: null, mensagens: [], naoLidas: {}, aprovacoes: [], recados: [], modal: null, gasto: null, periodoGasto: 'hoje' };
const JANELA_PADRAO = 200000;

const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const ler = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

const cena = criarEscritorio($('#palco'), { aoClicarAgente: (id) => selecionar(id) });
window.escritorio = cena;

let timerAviso = 0;
function avisar(texto, ms = 3500) {
  const el = $('#aviso');
  el.textContent = texto;
  el.hidden = false;
  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => { el.hidden = true; }, ms);
}

const agente = (id) => st.agentes.find((a) => a.id === id);
const agenteAtual = () => agente(st.atual);
const pct = (x) => Math.max(0, Math.min(100, Math.round(x * 100)));

function renova(epoch, semana) {
  if (!epoch) return '';
  const d = new Date(epoch * 1000);
  const op = semana ? { weekday: 'short', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit' };
  return 'renova ' + d.toLocaleString('pt-BR', op).replace('.', '');
}

function barra(rotulo, p, texto, extra, classeExtra = '') {
  const nivel = p >= 90 ? ' perigo' : p >= 70 ? ' alerta' : '';
  return '<div class="barra-info ' + classeExtra + '"><div class="linha"><span>' + rotulo + '</span><b>' + escapar(texto) +
    (extra ? '<small>' + escapar(extra) + '</small>' : '') + '</b></div><div class="barra' + nivel + '"><i style="width:' + p + '%"></i></div></div>';
}

function infoContexto(c) {
  if (!c || !c.usados) return { p: 0, texto: 'sem dado ainda', sem: true };
  const janela = c.janela || JANELA_PADRAO;
  const p = pct(c.usados / janela);
  return { p, texto: p + '%', extra: Math.round(c.usados / 1000) + 'k de ' + Math.round(janela / 1000) + 'k', sem: false };
}

function barrasLimite() {
  const l = st.limites;
  const uma = (rot, j, semana) => (j && j.uso != null
    ? barra(rot, pct(j.uso), pct(j.uso) + '%', renova(j.renova, semana))
    : barra(rot, 0, 'sem dado ainda', '', 'sem'));
  // Com chave de API não existe janela de 5h/semana: só mostra se o Claude mandar.
  if (!l || (!l.cincoHoras && !l.semana)) return '';
  return uma('Janela de 5h', l && l.cincoHoras, false) + uma('Semana', l && l.semana, true);
}

function desenharCartoes() {
  const box = $('#cartoes');
  const limites = barrasLimite();
  box.innerHTML = st.agentes.map((a) => {
    const s = infoStatus(a.status);
    const md = modelo(a.modelo);
    const ctx = infoContexto(a.contexto);
    const n = st.naoLidas[a.id] || 0;
    const classeSt = a.status.replace(' ', '-');
    return '<button type="button" class="cartao ' + classeSt + (a.id === st.atual ? ' ativo' : '') + '" data-id="' + escapar(a.id) +
      '" style="--c:' + corAgente(a.id) + '">' +
      (n ? '<span class="naolidas">' + n + '</span>' : '') +
      '<div class="cab-cartao"><span class="avatar">' + escapar(iniciais(a.nome)) + '</span>' +
      '<div class="quem"><div class="nome">' + escapar(a.nome) + '</div><div class="sub">' + escapar(a.setor) + '</div></div>' +
      '<span class="etiqueta" style="--c:' + md.cor + '">' + escapar(md.nome) + '</span></div>' +
      '<div class="estado ' + classeSt + '" style="--sc:' + s.cor + '"><i></i>' + s.nome + gastoDoCartao(a.id) + '</div>' +
      barra('Contexto', ctx.p, ctx.texto, ctx.extra, ctx.sem ? 'sem' : '') + limites + '</button>';
  }).join('');
  $('#contAgentes').textContent = st.agentes.length + ' ativos';
}

function gastoDoCartao(id) {
  const g = st.gasto && st.gasto.hoje.porAgente[id];
  if (!g) return '';
  return '<span class="gasto-hoje" title="Tarefas de hoje e parte do gasto do escritório">hoje ' + g.tarefas + (g.tarefas === 1 ? ' tarefa' : ' tarefas') +
    ', ' + pct(g.peso) + '%</span>';
}

function desenharSetores() {
  const box = $('#setores');
  const setores = st.equipe.setores
    .map((setor) => ({ nome: setor.nome, ativos: setor.mesas.map((m) => m.agente && agente(m.agente)).filter(Boolean) }))
    .filter((s) => s.ativos.length);
  box.innerHTML = setores.map((setor) => {
    const itens = setor.ativos.map((a) => {
      const s = infoStatus(a.status);
      return '<li class="agente ' + a.status.replace(' ', '-') + (a.id === st.atual ? ' ativo' : '') + '" data-id="' + escapar(a.id) +
        '" style="--sc:' + s.cor + '"><i class="ponto"></i>' + escapar(a.nome) + '<span class="st">' + s.nome + '</span></li>';
    }).join('');
    const n = setor.ativos.length;
    return '<div class="setor" style="--c:' + corSetor(setor.nome) + '"><div class="setor-cab"><i></i>' + escapar(setor.nome) +
      '<small>' + n + (n === 1 ? ' agente' : ' agentes') + '</small></div><ul>' + itens + '</ul></div>';
  }).join('');
  $('#contVagas').textContent = setores.length + ' setores';
}

function desenharTopo() {
  const trab = st.agentes.filter((a) => a.status === 'trabalhando').length;
  const fila = st.agentes.filter((a) => a.status === 'na fila').length;
  $('#ocupacao').innerHTML = '<span class="pilula' + (trab ? ' on' : '') + '">' + trab + ' trabalhando</span>' +
    (fila ? '<span class="pilula">' + fila + ' na fila</span>' : '') + '<span>máximo 4 juntos</span>';
  const aguardando = st.agentes.reduce((s, a) => s + (Number(a.aguardando) || 0), 0);
  $('#nAguardando').textContent = aguardando;
  $('#aguardando').classList.toggle('zero', aguardando === 0);
  const naoLidas = Object.values(st.naoLidas).reduce((s, x) => s + x, 0);
  const total = aguardando + naoLidas;
  document.title = (total ? '(' + total + ') ' : '') + (st.eu ? st.eu.escritorio : 'Escritório');
}

function desenharTudo() { desenharCartoes(); desenharSetores(); desenharTopo(); desenharCabecalho(); }

/* Chat */
function desenharCabecalho() {
  const a = agenteAtual();
  if (!a) return;
  const av = $('#chatAvatar');
  av.textContent = iniciais(a.nome);
  av.style.setProperty('--c', corAgente(a.id));
  $('#chatNome').textContent = a.nome;
  $('#chatDesc').textContent = a.descricao || '';
  $('#modelo').value = a.modelo;
  $('#parar').disabled = a.status === 'parado';
  $('#nova').disabled = a.status !== 'parado';
  const ctx = infoContexto(a.contexto);
  $('#ctxTxt').textContent = ctx.sem ? '0%' : ctx.texto;
  const b = $('#ctxBar');
  b.firstElementChild.style.width = ctx.p + '%';
  b.classList.toggle('alerta', ctx.p >= 70 && ctx.p < 90);
  b.classList.toggle('perigo', ctx.p >= 90);
  $('#texto').placeholder = 'Escreva pro ' + a.nome + '... (Enter envia, Shift+Enter pula linha)';
}

function elementoMensagem(m) {
  const div = document.createElement('div');
  div.className = 'msg ' + m.de;
  if (m.de === 'agente') div.innerHTML = markdown(m.texto) + '<span class="hora">' + hora(m.quando) + '</span>';
  else if (m.de === 'bloqueado') div.innerHTML = '<b>Trava:</b> ' + escapar(m.texto);
  else if (m.de === 'dono') { div.textContent = m.texto; div.insertAdjacentHTML('beforeend', '<span class="hora">' + hora(m.quando) + '</span>'); }
  else div.textContent = m.texto;
  return div;
}

function desenharMensagens() {
  const box = $('#mensagens');
  box.innerHTML = '';
  if (!st.mensagens.length) {
    const a = agenteAtual();
    box.innerHTML = '<div class="vazio"><b>' + escapar(a ? a.nome : '') + '</b><br>' + escapar(a ? a.descricao : '') + '<br><br>Escreva embaixo pra começar.</div>';
  }
  for (const m of st.mensagens) box.appendChild(elementoMensagem(m));
  desenharDigitando();
  box.scrollTop = box.scrollHeight;
}

function desenharDigitando() {
  const box = $('#mensagens');
  const velho = box.querySelector('.digitando');
  if (velho) velho.remove();
  const a = agenteAtual();
  if (a && a.status !== 'parado') {
    box.insertAdjacentHTML('beforeend', '<div class="digitando"><i></i><i></i><i></i>' +
      (a.status === 'na fila' ? 'na fila, esperando vaga' : 'trabalhando') + '</div>');
  }
}

async function api(metodo, rota, corpo) {
  const r = await fetch(rota, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined });
  const dados = await r.json().catch(() => ({}));
  if (r.status === 401) { location.href = '/login.html'; throw new Error('Entre de novo.'); }
  if (!r.ok) throw new Error(dados.erro || 'Erro ' + r.status);
  return dados;
}

async function carregar() {
  const [d, equipe] = await Promise.all([api('GET', '/api/agentes'), api('GET', '/api/equipe')]);
  st.agentes = d.agentes;
  st.limites = d.limites;
  st.equipe = equipe;
  if (!st.atual || !agenteAtual()) st.atual = (agente(ler('agente')) || agente('assistente') || st.agentes[0] || {}).id;
  cena.montar(st.equipe, st.agentes);
  cena.selecionar(st.atual);
  desenharTudo();
}

let pedidoSel = 0;
async function selecionar(id) {
  if (!agente(id)) return;
  st.atual = id;
  st.naoLidas[id] = 0;
  guardar('agente', id);
  cena.selecionar(id);
  desenharTudo();
  if (document.querySelector('.centro').classList.contains('chat-recolhido')) alternarChat();
  const meu = ++pedidoSel;
  const msgs = await api('GET', '/api/agentes/' + encodeURIComponent(id) + '/mensagens');
  if (meu !== pedidoSel) return;
  st.mensagens = msgs;
  desenharMensagens();
  $('#texto').focus({ preventScroll: true });
}

function aoEvento(e) {
  if (e.tipo === 'limites') { st.limites = e.limites; desenharCartoes(); return; }
  if (e.tipo === 'recado') { aoRecado(e.recado); return; }
  if (e.tipo === 'gasto') { carregarGasto(); return; }
  if (e.tipo === 'conversa') { cena.conversa(e.de, e.para, e.motivo); return; }
  const id = typeof e.agente === 'string' ? e.agente : e.agente && e.agente.id;
  const a = agente(id);
  if (!a) return;
  if (e.tipo === 'agente') { Object.assign(a, e.agente); carregarAprovacoes(); }
  if (e.tipo === 'status') a.status = e.status;
  if (e.tipo === 'contexto') a.contexto = e.contexto;
  if (e.tipo === 'mensagem') {
    if (a.id === st.atual) {
      if (!st.mensagens.length) $('#mensagens').innerHTML = '';
      st.mensagens.push(e.mensagem);
      const box = $('#mensagens');
      const perto = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
      box.appendChild(elementoMensagem(e.mensagem));
      desenharDigitando();
      if (perto || e.mensagem.de === 'dono') box.scrollTop = box.scrollHeight;
      return;
    }
    if (!['agente', 'erro', 'aprovacao', 'resposta', 'recado'].includes(e.mensagem.de)) return;
    st.naoLidas[a.id] = (st.naoLidas[a.id] || 0) + 1;
  }
  cena.atualizar(a);
  desenharTudo();
  if (a.id === st.atual && e.tipo === 'status') desenharDigitando();
}

function conectar() {
  const fonte = new EventSource('/api/eventos');
  fonte.onopen = () => {
    document.body.classList.remove('desconectado');
    carregar().then(() => selecionar(st.atual)).catch((err) => console.error(err));
    carregarAprovacoes();
    carregarRecados();
    carregarGasto();
  };
  fonte.onerror = () => document.body.classList.add('desconectado');
  fonte.onmessage = (m) => { try { aoEvento(JSON.parse(m.data)); } catch (err) { console.error(err); } };
}

/* Aprovações e recados (etapa 3) */
async function carregarAprovacoes() {
  try { st.aprovacoes = await api('GET', '/api/aprovacoes'); } catch { return; }
  if (st.modal && st.modal.tipo === 'aprovacoes') desenharAprovacoes();
}

function abrirModal(tipo, titulo, filtro) {
  st.modal = { tipo, filtro };
  $('#modalTitulo').textContent = titulo;
  $('#modal').hidden = false;
  if (tipo === 'aprovacoes') desenharAprovacoes(); else if (tipo === 'gasto') desenharGasto(); else if (tipo === 'equipe') desenharEquipe(); else desenharRecados();
}
function fecharModal() { st.modal = null; $('#modal').hidden = true; }

function desenharAprovacoes() {
  const filtro = st.modal.filtro;
  const lista = st.aprovacoes.filter((ap) => !filtro || ap.agente === filtro);
  const corpo = $('#modalCorpo');
  if (!lista.length) { corpo.innerHTML = '<div class="vazio">Nada esperando você agora.</div>'; return; }
  const abertos = new Map([...corpo.querySelectorAll('.pedido')].map((el) => [el.dataset.aid, el.querySelector('textarea').value]));
  corpo.innerHTML = lista.map((ap) => '<div class="pedido" data-aid="' + escapar(ap.id) + '">' +
    '<div class="pedido-cab"><span class="avatar" style="--c:' + corAgente(ap.agente) + '">' + escapar(iniciais(ap.nomeAgente)) + '</span>' +
    '<b>' + escapar(ap.nomeAgente) + '</b><span class="tipo ' + (ap.tipo === 'comando' ? 'comando' : '') + '">' +
    (ap.tipo === 'comando' ? 'Comando barrado pela trava' : 'Pedido') + '</span><small>' + hora(ap.quando) + '</small></div>' +
    '<div class="pedido-resumo">' + escapar(ap.resumo) + '</div>' +
    (ap.detalhe ? '<pre>' + escapar(ap.detalhe) + '</pre>' : '') +
    (Array.isArray(ap.previa) ? '<div class="previas">' + ap.previa.map((u, i) => '<a href="' + escapar(u) + '" target="_blank" rel="noopener">' +
      (ap.previa.length > 1 ? 'Ver e-mail ' + 'AB'[i] : 'Ver o e-mail') + '</a>').join('') + '</div>' : '') +
    '<textarea rows="1" placeholder="Comentário pro agente (opcional; ajuda muito numa recusa)"></textarea>' +
    (souDono() ? '<div class="pedido-acoes"><button type="button" class="recusar">Recusar</button><button type="button" class="aprovar">Aprovar</button></div>' : '<div class="nota">Só o dono aprova. Ele já está vendo este pedido.</div>') + '</div>').join('');
  for (const el of corpo.querySelectorAll('.pedido')) if (abertos.has(el.dataset.aid)) el.querySelector('textarea').value = abertos.get(el.dataset.aid);
}

/* Gasto (etapa 4) */
let timerGasto = 0;
function carregarGasto() {
  clearTimeout(timerGasto);
  timerGasto = setTimeout(async () => {
    try { st.gasto = await api('GET', '/api/gasto'); } catch { return; }
    desenharCartoes();
    if (st.modal && st.modal.tipo === 'gasto') desenharGasto();
  }, 300);
}
const milTokens = (n) => (n >= 1e6 ? (n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi' : Math.round(n / 1000) + ' mil');
function linhaGasto(cor, sigla, nome, g) {
  return '<div class="gasto-linha"><span class="avatar" style="--c:' + cor + '">' + escapar(sigla) + '</span>' +
    '<div class="gasto-quem"><b>' + escapar(nome) + '</b><small>' + g.tarefas + (g.tarefas === 1 ? ' tarefa' : ' tarefas') + ', ' +
    milTokens(g.tokens) + ' tokens, ' + Math.round(g.segundos / 60) + ' min</small></div>' +
    '<div class="gasto-peso"><div class="barra"><i style="width:' + pct(g.peso) + '%"></i></div><b>' + pct(g.peso) + '%</b></div></div>';
}
function desenharGasto() {
  const corpo = $('#modalCorpo');
  const per = st.periodoGasto;
  const abas = '<div class="abas">' + [['hoje', 'Hoje'], ['semana', 'Últimos 7 dias']].map(([k, t]) =>
    '<button type="button" data-periodo="' + k + '" class="' + (k === per ? 'on' : '') + '">' + t + '</button>').join('') + '</div>';
  const r = st.gasto && st.gasto[per];
  if (!r || !r.total.tarefas) { corpo.innerHTML = abas + '<div class="vazio">Nenhuma tarefa registrada ' + (per === 'hoje' ? 'hoje' : 'nesses dias') + ' ainda.</div>'; return; }
  const ag = Object.entries(r.porAgente).sort((a, b) => b[1].custo - a[1].custo)
    .map(([id, g]) => { const a = agente(id) || { nome: id }; return linhaGasto(corAgente(id), iniciais(a.nome), a.nome, g); }).join('');
  const md = ['haiku', 'sonnet', 'opus'].filter((m) => r.porModelo[m])
    .map((m) => { const x = modelo(m); return linhaGasto(x.cor, x.nome[0], x.nome, r.porModelo[m]); }).join('');
  corpo.innerHTML = abas +
    '<div class="gasto-total"><b>' + r.total.tarefas + '</b> ' + (r.total.tarefas === 1 ? 'tarefa' : 'tarefas') + '<span>·</span><b>' + milTokens(r.total.tokens) + '</b> tokens<span>·</span><b>' +
    Math.round(r.total.segundos / 60) + '</b> min trabalhando<span>·</span><b>US$ ' + r.total.custo.toFixed(2) + '</b></div>' +
    '<h3>Por agente</h3>' + ag + '<h3>Por modelo</h3>' + md +
    '<p class="nota">A porcentagem é a parte do gasto do escritório que ficou com cada um (Opus pesa bem mais que Haiku por token). ' +
    'O valor em dólar é o preço de tabela da Anthropic, cobrado na chave de API (no plano Claude não tem cobrança extra, só gasta o limite).</p>';
}
$('#modalCorpo').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-periodo]');
  if (!b) return;
  st.periodoGasto = b.dataset.periodo;
  desenharGasto();
});

async function carregarRecados() {
  try { st.recados = await api('GET', '/api/recados'); } catch { return; }
  desenharContRecados();
}
function desenharContRecados() {
  const visto = ler('recadosVistos') || '';
  const n = st.recados.filter((r) => r.quando > visto).length;
  const b = $('#nRecados');
  b.textContent = n;
  b.hidden = n === 0;
}
function desenharRecados() {
  const corpo = $('#modalCorpo');
  corpo.innerHTML = st.recados.length
    ? st.recados.map((r) => '<div class="recado-item"><small>' + escapar(r.nomeAgente) + ', ' + hora(r.quando) + '</small>' + escapar(r.texto) + '</div>').join('')
    : '<div class="vazio">Nenhum recado ainda.</div>';
  if (st.recados[0]) guardar('recadosVistos', st.recados[0].quando);
  desenharContRecados();
}
function aoRecado(recado) {
  st.recados.unshift(recado);
  avisar(recado.nomeAgente + ': ' + recado.texto, 7000);
  if (st.modal && st.modal.tipo === 'recados') desenharRecados(); else desenharContRecados();
}

$('#aguardando').addEventListener('click', () => abrirModal('aprovacoes', 'Esperando seu clique'));
$('#gastoBtn').addEventListener('click', () => abrirModal('gasto', 'Gasto do escritório'));
$('#recadosBtn').addEventListener('click', () => abrirModal('recados', 'Recados dos agentes'));
$('#fecharModal').addEventListener('click', fecharModal);
$('#modal').addEventListener('click', (ev) => { if (ev.target.id === 'modal') fecharModal(); });
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && st.modal) fecharModal(); });
$('#palco').addEventListener('click', (ev) => {
  const balao = ev.target.closest('.balao');
  if (!balao) return;
  ev.stopPropagation();
  const id = balao.closest('[data-id]').dataset.id;
  abrirModal('aprovacoes', 'Pedidos do ' + (agente(id) || {}).nome, id);
}, true);
$('#mensagens').addEventListener('click', (ev) => {
  if (ev.target.closest('.msg.aprovacao')) abrirModal('aprovacoes', 'Pedidos do ' + (agenteAtual() || {}).nome, st.atual);
});
$('#modalCorpo').addEventListener('click', async (ev) => {
  const botao = ev.target.closest('.aprovar, .recusar');
  if (!botao) return;
  const card = botao.closest('.pedido');
  const decisao = botao.classList.contains('aprovar') ? 'aprovar' : 'recusar';
  card.querySelectorAll('button').forEach((b) => (b.disabled = true));
  try {
    await api('POST', '/api/aprovacoes/' + encodeURIComponent(card.dataset.aid), { decisao, comentario: card.querySelector('textarea').value.trim() });
    avisar(decisao === 'aprovar' ? 'Aprovado. O agente já recebeu.' : 'Recusado. O agente já recebeu.');
    await carregarAprovacoes();
    if (!st.aprovacoes.some((ap) => !st.modal.filtro || ap.agente === st.modal.filtro)) fecharModal();
  } catch (err) {
    card.querySelectorAll('button').forEach((b) => (b.disabled = false));
    avisar(err.message);
  }
});

/* Interações */
const clicarLista = (ev) => {
  const el = ev.target.closest('[data-id]');
  if (el) selecionar(el.dataset.id);
};
$('#cartoes').addEventListener('click', clicarLista);
$('#setores').addEventListener('click', clicarLista);

/* Anexos: cola (Cmd+V) ou escolhe imagem; no envio sobe pro servidor e a mensagem leva o caminho do arquivo. */
const anexos = []; // { dados: 'data:image/...', nome }
function mostrarAnexos() {
  const el = $('#anexos');
  el.innerHTML = anexos.map((a, i) => '<span class="anexo"><img src="' + a.dados + '" alt=""><button type="button" data-i="' + i + '" title="Tirar">×</button></span>').join('');
}
function lerImagem(file) {
  if (!file || !/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return;
  if (file.size > 8 * 1024 * 1024) return avisar('Imagem maior que 8 MB.');
  const leitor = new FileReader();
  leitor.onload = () => { anexos.push({ dados: leitor.result, nome: file.name }); mostrarAnexos(); };
  leitor.readAsDataURL(file);
}
$('#texto').addEventListener('paste', (ev) => {
  const imagens = [...(ev.clipboardData?.items || [])].filter((i) => i.type.startsWith('image/')).map((i) => i.getAsFile());
  if (!imagens.length) return;
  ev.preventDefault();
  imagens.forEach(lerImagem);
});
$('#anexar').addEventListener('click', () => $('#arquivo').click());
$('#arquivo').addEventListener('change', (ev) => { [...ev.target.files].forEach(lerImagem); ev.target.value = ''; });
$('#anexos').addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-i]');
  if (b) { anexos.splice(Number(b.dataset.i), 1); mostrarAnexos(); }
});

$('#form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const campo = $('#texto');
  const original = campo.value.trim();
  if ((!original && !anexos.length) || !st.atual) return;
  const guardados = anexos.splice(0);
  campo.value = '';
  ajustarAltura();
  mostrarAnexos();
  try {
    const caminhos = [];
    for (const a of guardados) caminhos.push((await api('POST', '/api/imagens', { dados: a.dados })).caminho);
    const texto = (original || 'Veja a imagem anexada.') + (caminhos.length
      ? '\n\n[Imagem anexada por ' + (st.eu ? st.eu.usuario.nome : 'alguém da equipe') + '. Abra com a ferramenta Read: ' + caminhos.join(' , ') + ']' : '');
    await api('POST', '/api/agentes/' + encodeURIComponent(st.atual) + '/mensagem', { texto });
  } catch (err) { campo.value = original; anexos.push(...guardados); mostrarAnexos(); avisar(err.message); }
});
$('#texto').addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); $('#form').requestSubmit(); }
});
function ajustarAltura() { const t = $('#texto'); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 160) + 'px'; }
$('#texto').addEventListener('input', ajustarAltura);

$('#parar').addEventListener('click', () => api('POST', '/api/agentes/' + encodeURIComponent(st.atual) + '/parar').catch((e) => avisar(e.message)));
$('#nova').addEventListener('click', () => {
  if (!confirm('Começar uma conversa nova com este agente? Ele esquece esta conversa (o histórico continua na tela).')) return;
  api('POST', '/api/agentes/' + encodeURIComponent(st.atual) + '/nova-conversa').catch((e) => avisar(e.message));
});
$('#modelo').addEventListener('change', (ev) =>
  api('POST', '/api/agentes/' + encodeURIComponent(st.atual) + '/modelo', { modelo: ev.target.value }).catch((e) => avisar(e.message)));

function alternarChat() {
  const c = document.querySelector('.centro');
  c.classList.toggle('chat-recolhido');
  guardar('chatRecolhido', c.classList.contains('chat-recolhido') ? '1' : '0');
}
$('#recolher').addEventListener('click', alternarChat);
if (ler('chatRecolhido') === '1') document.querySelector('.centro').classList.add('chat-recolhido');

$('#mensagens').addEventListener('click', async (ev) => {
  const b = ev.target.closest('button.copiar');
  if (!b) return;
  try { await navigator.clipboard.writeText(b.nextElementSibling.textContent); b.textContent = 'Copiado'; setTimeout(() => (b.textContent = 'Copiar'), 1500); }
  catch { b.textContent = 'Não deu'; }
});

function relogio() {
  $('#relogio').textContent = new Date().toLocaleString('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit' }).replace('.', '');
}
relogio();
setInterval(relogio, 30000);

iniciar();

/* Conta: quem entrou, equipe (só dono) e sair */
const souDono = () => Boolean(st.eu && st.eu.usuario.papel === 'dono');

async function iniciar() {
  try { st.eu = await api('GET', '/api/eu'); } catch { return; }
  window.ESCRITORIO_NOME = st.eu.escritorio;
  $('#nomeLoja').textContent = st.eu.escritorio;
  $('#quem').textContent = st.eu.usuario.nome.split(' ')[0];
  $('#quem').title = st.eu.usuario.nome + (souDono() ? ' (dono)' : ' (equipe)');
  $('#equipeBtn').hidden = !souDono();
  desenharTopo();
  conectar();
}

async function desenharEquipe() {
  const corpo = $('#modalCorpo');
  let lista = [];
  try { lista = await api('GET', '/api/usuarios'); } catch (e) { corpo.innerHTML = '<div class="vazio">' + escapar(e.message) + '</div>'; return; }
  corpo.innerHTML = '<div class="equipe-lista">' + lista.map((u) => '<div class="equipe-linha">' +
      '<span class="avatar" style="--c:#f0501e">' + escapar(iniciais(u.nome)) + '</span>' +
      '<div><b>' + escapar(u.nome) + '</b><small>' + escapar(u.email) + ' · ' + (u.papel === 'dono' ? 'dono (aprova)' : 'equipe (pede)') + '</small></div>' +
      (u.id === st.eu.usuario.id ? '<small>você</small>' : '<button type="button" class="botao remover-u" data-uid="' + escapar(u.id) + '">Remover</button>') +
    '</div>').join('') + '</div>' +
    '<h3>Dar acesso a alguém</h3><form class="equipe-form" id="formEquipe">' +
    '<input name="nome" placeholder="Nome" required autocomplete="off"><input name="email" type="email" placeholder="E-mail" required autocomplete="off">' +
    '<select name="papel"><option value="equipe">Equipe (conversa e pede)</option><option value="dono">Dono (também aprova)</option></select>' +
    '<button type="submit" class="botao primario">Criar acesso</button></form><div id="senhaNova"></div>' +
    '<p class="nota">A senha é criada na hora e aparece uma vez só. Mande pra pessoa por mensagem privada; ela pode trocar depois.</p>';
}

$('#modalCorpo').addEventListener('submit', async (ev) => {
  if (ev.target.id !== 'formEquipe') return;
  ev.preventDefault();
  const d = Object.fromEntries(new FormData(ev.target));
  try {
    const r = await api('POST', '/api/usuarios', d);
    await desenharEquipe();
    $('#senhaNova').innerHTML = '<div class="senha-nova">Acesso criado pra <b>' + escapar(r.usuario.nome) + '</b>.<br>E-mail: <code>' +
      escapar(r.usuario.email) + '</code><br>Senha: <code>' + escapar(r.senha) + '</code><br>Endereço: <code>' + escapar(location.origin) + '</code></div>';
  } catch (e) { avisar(e.message); }
});
$('#modalCorpo').addEventListener('click', async (ev) => {
  const b = ev.target.closest('.remover-u');
  if (!b || !confirm('Tirar o acesso dessa pessoa?')) return;
  try { await api('DELETE', '/api/usuarios/' + encodeURIComponent(b.dataset.uid)); desenharEquipe(); } catch (e) { avisar(e.message); }
});
$('#equipeBtn').addEventListener('click', () => abrirModal('equipe', 'Equipe do escritório'));
$('#sairBtn').addEventListener('click', async () => { try { await api('POST', '/api/sair'); } catch { /* já saiu */ } location.href = '/login.html'; });

