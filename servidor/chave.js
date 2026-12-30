#!/usr/bin/env node
// apiKeyHelper do Claude Code: entrega a chave da Anthropic da loja (config/segredos.json ou ANTHROPIC_API_KEY do servidor).
// Assim a chave não fica no ambiente dos agentes, e o Claude nunca cai num login de assinatura que exista na máquina.
const { lerSegredos } = require('./config');
const k = lerSegredos().anthropicKey || process.env.ESCRITORIO_ANTHROPIC_KEY || '';
if (!k) { console.error('Sem chave da Anthropic em config/segredos.json'); process.exit(1); }
process.stdout.write(k + '\n');
