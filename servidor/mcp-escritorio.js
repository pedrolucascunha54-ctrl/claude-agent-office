#!/usr/bin/env node
// Servidor MCP (stdio) com as ferramentas do escritório, pra elas aparecerem como ferramentas nativas do agente.
const readline = require('readline');
const { chamar } = require('./ferramenta');

const path = require('path');
const { listarAgentes } = require('./agentes');

let IDS = '';
try { IDS = listarAgentes(path.join(__dirname, '..', 'agentes')).map((a) => a.id).join(', '); } catch { /* sem lista */ }
const FERRAMENTAS = [
  { name: 'passar_tarefa', description: 'Entrega uma tarefa a outro agente do escritório. A resposta final dele chega pra você como mensagem nova; depois de chamar, termine sua vez.',
    inputSchema: { type: 'object', properties: {
      para: { type: 'string', description: 'ID do agente: ' + IDS },
      texto: { type: 'string', description: 'Tarefa completa, com todo o contexto que o outro precisa.' },
      modelo: { type: 'string', enum: ['haiku', 'sonnet', 'opus'], description: 'Modelo só desta tarefa: o mais barato que entrega bem (haiku rotina, sonnet a maior parte, opus só o pesado de verdade). Sem isso, usa o padrão do agente.' },
      motivo: { type: 'string', description: 'Por que esse modelo, em poucas palavras (ex.: edição com receita pronta).' } }, required: ['para', 'texto'] } },
  { name: 'pedir_aprovacao', description: 'Abre um balão de aprovação pro Dono no painel (Aprovar ou Recusar com comentário). Use antes de qualquer coisa que saia pro mundo ou gaste dinheiro. Depois de chamar, termine sua vez; a decisão chega como mensagem nova.',
    inputSchema: { type: 'object', properties: {
      resumo: { type: 'string', description: 'Resumo curto do que precisa ser aprovado.' },
      detalhe: { type: 'string', description: 'O que vai acontecer, onde, quanto custa.' } }, required: ['resumo'] } },
  { name: 'avisar_dono', description: 'Deixa um recado pro Dono no painel (terminei algo importante, preciso de um arquivo, achei um problema).',
    inputSchema: { type: 'object', properties: { texto: { type: 'string', description: 'Recado curto.' } }, required: ['texto'] } },
  { name: 'criar_imagem', description: 'Gera 1 imagem com o Gemini (Nano Banana) e salva no escritório. Custa centavos e tem limite por dia; não precisa de aprovação. Pra fidelidade ao produto ou à pessoa, mande a foto real em referencias.',
    inputSchema: { type: 'object', properties: {
      prompt: { type: 'string', description: 'Descrição completa da imagem: produto, cena, luz, ângulo, fundo, estilo e o texto exato da arte (se tiver).' },
      proporcao: { type: 'string', enum: ['1:1', '4:5', '9:16', '16:9', '3:4', '4:3', '2:3', '3:2'], description: 'Feed 1:1 ou 4:5, Stories/Reels 9:16, banner 16:9.' },
      tamanho: { type: 'string', enum: ['1K', '2K', '4K'], description: 'Padrão 1K (mais barato). 2K pra anúncio final.' },
      referencias: { type: 'array', items: { type: 'string' }, description: 'Até 6: links https de fotos ou caminhos de imagens enviadas no painel / criativos já gerados.' } },
      required: ['prompt'] } },
];

const responder = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
const falhar = (id, message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32601, message } }) + '\n');

readline.createInterface({ input: process.stdin }).on('line', async (linha) => {
  let m;
  try { m = JSON.parse(linha); } catch { return; }
  if (m.id === undefined) return; // notificação
  if (m.method === 'initialize') {
    return responder(m.id, { protocolVersion: (m.params && m.params.protocolVersion) || '2024-11-05',
      capabilities: { tools: {} }, serverInfo: { name: 'escritorio', version: '1.0.0' } });
  }
  if (m.method === 'ping') return responder(m.id, {});
  if (m.method === 'tools/list') return responder(m.id, { tools: FERRAMENTAS });
  if (m.method === 'tools/call') {
    const nome = m.params && m.params.name;
    if (!FERRAMENTAS.some((f) => f.name === nome)) return falhar(m.id, 'Ferramenta não existe: ' + nome);
    const r = await chamar(nome, (m.params && m.params.arguments) || {});
    return responder(m.id, { content: [{ type: 'text', text: r.texto }], isError: !r.ok });
  }
  falhar(m.id, 'Método não suportado: ' + m.method);
});
