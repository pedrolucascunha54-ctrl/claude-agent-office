// Roda uma mensagem num agente: um `claude -p` sem janela, na pasta do agente.
const { spawn } = require('child_process');
const fs = require('fs');
const readline = require('readline');
const { interpretar } = require('./interpretar');

const MAX_STDERR = 2000;

function montarArgs({ texto, modelo, sessionId, nova, settings, regras, mcp }) {
  return [
    '-p', texto,
    '--model', modelo,
    '--output-format', 'stream-json', '--verbose',
    '--setting-sources', 'project,local',
    '--settings', settings,
    // o @import de fora da pasta não carrega no modo -p: as regras gerais vão direto no prompt
    ...(regras ? ['--append-system-prompt-file', regras] : []),
    ...(mcp ? ['--mcp-config', mcp] : []),
    nova ? '--session-id' : '--resume', sessionId,
  ];
}

function rodar({ bin, cwd, args, aoEvento, envExtra = {} }) {
  const env = { ...process.env, ...envExtra };
  // A chave entra pelo apiKeyHelper do settings, não pelo ambiente (o agente não enxerga a chave).
  delete env.ANTHROPIC_API_KEY;
  delete env.ESCRITORIO_ANTHROPIC_KEY;
  delete env.CLAUDECODE;

  const exe = typeof bin === 'function' ? bin() : bin; // função = procura a versão atual da extensão
  const win = process.platform === 'win32';
  // Mac: grupo de processos próprio (pra parar tudo junto). Windows: sem janela preta, e o taskkill /T para a árvore.
  const filho = spawn(exe, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], detached: !win, windowsHide: true });
  let stderr = '';
  let parado = false;

  if (filho.pid && fs.existsSync('/usr/bin/caffeinate')) {
    // o Mac dorme em 1 minuto: segura acordado enquanto o agente trabalha
    spawn('/usr/bin/caffeinate', ['-i', '-w', String(filho.pid)], { stdio: 'ignore', detached: true }).unref();
  }

  readline.createInterface({ input: filho.stdout }).on('line', (linha) => {
    for (const e of interpretar(linha)) {
      try { aoEvento(e); } catch (err) { console.error('erro ao tratar evento', err); }
    }
  });
  filho.stderr.on('data', (c) => { stderr = (stderr + c).slice(-MAX_STDERR); });

  const promessa = new Promise((resolve) => {
    filho.on('error', (err) => resolve({ codigo: -1, erro: err.message, parado }));
    filho.on('close', (codigo) => resolve({ codigo, erro: stderr.trim(), parado }));
  });

  function parar() {
    parado = true;
    if (win) {
      if (filho.pid) spawn('taskkill', ['/pid', String(filho.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      return;
    }
    const matar = (sinal) => { try { process.kill(-filho.pid, sinal); } catch { /* já saiu */ } };
    matar('SIGTERM');
    setTimeout(() => matar('SIGKILL'), 3000).unref();
  }

  return { promessa, parar, pid: filho.pid };
}

module.exports = { montarArgs, rodar };
