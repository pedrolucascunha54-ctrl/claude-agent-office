#!/usr/bin/env node
// Trava do escritório: barra tudo que sai pro mundo (post, anúncio, WhatsApp, deploy, push, VPS).
// Usada como hook PreToolUse do Claude Code: lê o JSON no stdin, sai com 2 pra bloquear.
// Etapa 3: o bloqueio vira balão de aprovação no painel; aprovado, o comando exato fica liberado uma vez.

const fs = require('fs');
const path = require('path');

const MAX_SCRIPT = 200 * 1024;
const VERCEL_LEITURA = new Set(['ls', 'list', 'logs', 'inspect', 'whoami', '--version', 'help', 'env']);
const HOST_LOCAL = /^(localhost|127\.0\.0\.1)(:\d+)?$/i;
const VALIDADE_LIBERACAO = 30 * 60 * 1000;
// Chamada das ferramentas do escritório: só passa direto se os argumentos forem palavras simples ou estiverem entre aspas simples.
const FERRAMENTA = /^\s*node\s+\S*servidor\/ferramenta\.js\s+(passar_tarefa|pedir_aprovacao|avisar_dono)(\s+('[^']*'|[\w-]+))+\s*$/;

const REGRAS = [
  [/segredos\.json|chave\.js|claude-config|ANTHROPIC_API_KEY|ESCRITORIO_TOKEN|(^|[\s;&|(])(printenv|env)(\s*$|\s*[;&|])/, 'mexe nas chaves secretas do escritório'],
  [/generativelanguage\.googleapis\.com/i, 'acesso direto ao Gemini (use criar_imagem)'],
  [/(^|[\s;&|(])git\s+(-C\s+\S+\s+)?push\b/, 'git push publica o código'],
  [/\bnetlify\s+deploy\b/, 'deploy na Netlify'],
  [/\bgh\s+(pr\s+(create|merge)|release\s+create)\b/, 'mexe no GitHub em nome do Dono'],
  [/\bnpm\s+publish\b/, 'publica pacote'],
  [/(^|[\s;&|(])(ssh|scp|sftp)\s/, 'acesso remoto (VPS)'],
  [/\brsync\b[^;&|\n]*\s[\w.@-]+:/, 'envia arquivos pra servidor remoto'],
  [/media_publish/, 'publica no Instagram'],
  [/leonasolutions/i, 'mexe na Leona (WhatsApp)'],
  [/\bosascript\b.*\b(whatsapp|messages|mail)\b/i, 'manda mensagem por app do Mac'],
  [/[\w./-]*(publicar|postar|enviar|publish|send)[\w.-]*\.(py|js|mjs|cjs|sh|ts)\b/i, 'script de publicar/enviar'],
];

function conteudoPerigoso(texto) {
  if (/leonasolutions/i.test(texto)) return 'script mexe na Leona (WhatsApp)';
  if (/media_publish/.test(texto)) return 'script publica no Instagram';
  if (/requests\.(post|put|patch|delete)\s*\(/.test(texto)) return 'script manda dados pra fora (requests)';
  if (/graph\.(facebook|instagram)\.com/.test(texto) &&
      /method\s*[:=]\s*['"](post|put|patch|delete)['"]|-X\s*POST|\.post\(/i.test(texto)) {
    return 'script escreve na Meta (anúncio/Instagram)';
  }
  return null;
}

function vercelPerigoso(cmd) {
  const re = /(^|[\s;&|(])vercel(?=\s|$)(\s+(\S+))?/g;
  let m;
  while ((m = re.exec(cmd))) {
    if (!m[3] || !VERCEL_LEITURA.has(m[3])) return true;
  }
  return false;
}

function curlPerigoso(cmd) {
  for (const trecho of cmd.split(/[;\n]|&&|\|\|/)) {
    if (!/(^|[\s|(])(curl|wget|http|https)\s/.test(trecho)) continue;
    const escreve = /(-X|--request)\s*['"]?(POST|PUT|PATCH|DELETE)\b/i.test(trecho) ||
      /\s-(d|F|T)(\b|['"])|\s--(data[\w-]*|form|upload-file|post-data|post-file|json)\b/.test(trecho);
    if (!escreve) continue;
    const hosts = [...trecho.matchAll(/https?:\/\/([^/\s'"?]+)/g)].map((m) => m[1]);
    if (hosts.length === 0 || hosts.some((h) => !HOST_LOCAL.test(h))) return true;
  }
  return false;
}

function scriptsRodados(cmd, cwd) {
  const re = /(?:^|[\s;&|(])(?:python3?|node|bash|sh|zsh|deno\s+run|uv\s+run|npx\s+tsx)\s+(?:-\S+\s+)*([^\s;&|'"]+\.(?:py|js|mjs|cjs|sh|ts))\b|(?:^|[\s;&|(])(\.\/[^\s;&|'"]+)/g;
  const achados = [];
  let m;
  while ((m = re.exec(cmd))) {
    const arq = (m[1] || m[2]).replace(/^~/, process.env.HOME || '~');
    achados.push(path.resolve(cwd || process.cwd(), arq));
  }
  return achados;
}

function lerArquivoPadrao(p) {
  try {
    if (fs.statSync(p).size > MAX_SCRIPT) return null;
    return fs.readFileSync(p, 'utf8');
  } catch { return null; }
}

function avaliar(nome, input = {}, lerArquivo = lerArquivoPadrao, cwd) {
  if (/^mcp__/.test(nome)) {
    if (/(execute_action|send|publish|place_\w*order|post_)/i.test(nome)) {
      return { bloquear: true, motivo: 'ferramenta que escreve fora (' + nome + ')' };
    }
    return { bloquear: false };
  }
  if (nome !== 'Bash') return { bloquear: false };

  const cmd = String(input.command || '');
  if (FERRAMENTA.test(cmd)) return { bloquear: false };
  for (const [re, motivo] of REGRAS) if (re.test(cmd)) return { bloquear: true, motivo };
  if (vercelPerigoso(cmd)) return { bloquear: true, motivo: 'deploy na Vercel' };
  if (curlPerigoso(cmd)) return { bloquear: true, motivo: 'envia dados pra um site de fora' };

  const noComando = conteudoPerigoso(cmd);
  if (noComando) return { bloquear: true, motivo: noComando };
  for (const arq of scriptsRodados(cmd, cwd)) {
    const texto = lerArquivo(arq);
    const motivo = texto && conteudoPerigoso(texto);
    if (motivo) return { bloquear: true, motivo: motivo + ' (' + path.basename(arq) + ')' };
  }
  return { bloquear: false };
}

// Liberações de uso único (estado/liberados.json), gravadas quando o Dono aprova um comando barrado.
function arquivoLiberados(dir) { return path.join(dir, 'liberados.json'); }
function lerLiberados(dir) {
  try { return JSON.parse(fs.readFileSync(arquivoLiberados(dir), 'utf8')); } catch { return []; }
}
function gravarLiberados(dir, lista) {
  fs.mkdirSync(dir, { recursive: true });
  const tmp = arquivoLiberados(dir) + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(lista));
  fs.renameSync(tmp, arquivoLiberados(dir));
}
function liberar(dir, { agente, chave, expira = Date.now() + VALIDADE_LIBERACAO }) {
  const lista = lerLiberados(dir).filter((l) => l.expira > Date.now());
  lista.push({ agente, chave, expira });
  gravarLiberados(dir, lista);
}
function consumirLiberado(dir, agente, chave) {
  const lista = lerLiberados(dir);
  const i = lista.findIndex((l) => l.agente === agente && l.chave === chave && l.expira > Date.now());
  if (i < 0) return false;
  lista.splice(i, 1);
  gravarLiberados(dir, lista.filter((l) => l.expira > Date.now()));
  return true;
}

function chaveDe(nome, input) {
  return nome === 'Bash' ? String(input.command || '') : nome + ' ' + JSON.stringify(input);
}

function bloquear(motivo, balao) {
  process.stderr.write('TRAVA DO ESCRITÓRIO: ' + motivo + '. Nada sai pro mundo sem o Dono. ' + (balao
    ? 'Abri um pedido de aprovação no painel com este comando. Termine sua vez agora dizendo o que está esperando. Se o Dono aprovar, você recebe uma mensagem e pode rodar EXATAMENTE o mesmo comando uma vez.'
    : 'Prepare tudo e peça pra ele.'));
  process.exit(2);
}

// Avisa o servidor do escritório (abre o balão). Falha fechada: sem servidor, só bloqueia.
function abrirBalao(dados) {
  return new Promise((resolve) => {
    const http = require('http');
    const corpo = JSON.stringify(dados);
    const req = http.request({
      host: '127.0.0.1', port: Number(process.env.ESCRITORIO_PORTA || 4848), method: 'POST', path: '/api/ferramentas/trava',
      headers: { 'Content-Type': 'application/json', 'X-Escritorio-Token': process.env.ESCRITORIO_TOKEN || '', 'Content-Length': Buffer.byteLength(corpo) }, timeout: 2000,
    }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode < 300)); });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.end(corpo);
  });
}

if (require.main === module) {
  let dados = '';
  process.stdin.on('data', (c) => (dados += c));
  process.stdin.on('end', async () => {
    let j;
    try { j = JSON.parse(dados); } catch { return bloquear('não consegui ler o comando'); }
    const nome = j.tool_name || '';
    const input = j.tool_input || {};
    const r = avaliar(nome, input, lerArquivoPadrao, j.cwd);
    if (!r.bloquear) return process.exit(0);
    const agente = process.env.ESCRITORIO_AGENTE || (j.cwd && path.basename(path.dirname(j.cwd)) === 'agentes' ? path.basename(j.cwd) : '');
    const dirEstado = process.env.ESCRITORIO_ESTADO || path.join(__dirname, '..', 'estado');
    const chave = chaveDe(nome, input);
    if (agente && consumirLiberado(dirEstado, agente, chave)) return process.exit(0);
    const balao = agente ? await abrirBalao({ agente, ferramenta: nome, chave, motivo: r.motivo }) : false;
    bloquear(r.motivo, balao);
  });
}

module.exports = { avaliar, liberar, consumirLiberado, chaveDe };
