// Configuração do escritório. Tudo que muda de um computador pro outro vem de variável de ambiente
// ou do arquivo config/segredos.json (fora do git): chave da Anthropic, Gemini, porta.
const path = require('path');
const fs = require('fs');

const RAIZ = path.resolve(__dirname, '..');
const ARQ_SEGREDOS = process.env.ESCRITORIO_SEGREDOS || path.join(RAIZ, 'config/segredos.json');

function lerSegredos() {
  try { return JSON.parse(fs.readFileSync(ARQ_SEGREDOS, 'utf8')); } catch { return {}; }
}

// Acha o Claude Code no Mac ou no Windows: CLAUDE_BIN > instalador oficial (~/.local/bin) > extensão do VS Code > PATH.
// No Windows tem que ser o claude.exe (o claude.cmd do npm não abre sem shell).
function acharClaude() {
  if (process.env.CLAUDE_BIN) return process.env.CLAUDE_BIN;
  const os = require('os');
  const win = process.platform === 'win32';
  const exe = win ? 'claude.exe' : 'claude';
  const candidatos = [path.join(os.homedir(), '.local', 'bin', exe), path.join(os.homedir(), '.claude', 'local', exe)];
  if (!win) candidatos.push('/opt/homebrew/bin/claude', '/usr/local/bin/claude');
  for (const c of candidatos) if (fs.existsSync(c)) return c;
  for (const nome of ['.vscode', '.cursor', '.windsurf']) {
    const base = path.join(os.homedir(), nome, 'extensions');
    if (!fs.existsSync(base)) continue;
    const num = (n) => n.match(/claude-code-([\d.]+)/)[1].split('.').map(Number);
    const pastas = fs.readdirSync(base).filter((n) => /^anthropic\.claude-code-\d/.test(n))
      .sort((a, b) => { const x = num(a), y = num(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0); return 0; });
    for (const p of pastas) {
      const bin = path.join(base, p, 'resources', 'native-binary', exe);
      if (fs.existsSync(bin)) return bin;
    }
  }
  return exe;
}

const DIR_ESTADO = process.env.ESCRITORIO_ESTADO || path.join(RAIZ, 'estado');

module.exports = {
  RAIZ,
  NOME: process.env.ESCRITORIO_NOME || lerSegredos().nome || 'Escritório IA',
  PORTA: Number(process.env.ESCRITORIO_PORTA || 4747),
  HOST: process.env.ESCRITORIO_HOST || '127.0.0.1', // só este computador acessa
  MAX_PARALELO: Number(process.env.ESCRITORIO_MAX || 4),
  acharClaude,
  lerSegredos,
  ARQ_SEGREDOS,
  DIR_ESTADO,
  DIR_AGENTES: path.join(RAIZ, 'agentes'),
  // gerado a cada boot com o caminho certo da trava (Mac ou Windows)
  SETTINGS: path.join(DIR_ESTADO, 'claude-settings.json'),
  SETTINGS_BASE: path.join(RAIZ, 'config/claude-settings.json'),
  REGRAS: path.join(RAIZ, 'agentes/REGRAS-DO-ESCRITORIO.md'),
  PAINEL: path.join(RAIZ, 'painel'),
  EQUIPE: path.join(RAIZ, 'config/equipe.json'),
  MODELOS: ['haiku', 'sonnet', 'opus'],
};
