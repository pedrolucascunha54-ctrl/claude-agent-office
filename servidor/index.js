// Liga o escritório: node servidor/index.js  (ou dois cliques em "Abrir Escritorio" .command no Mac / .bat no Windows)
// Abre em http://127.0.0.1:4747
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { criarApp } = require('./app');

fs.mkdirSync(config.DIR_ESTADO, { recursive: true });

// Settings do Claude Code gerado com o caminho certo da trava (muda de computador pra computador).
// No Windows o Claude Code roda os ganchos pelo Git Bash: caminho com barra normal funciona lá e no Windows.
const barra = (c) => (process.platform === 'win32' ? c.replace(/\\/g, '/') : c);
const base = JSON.parse(fs.readFileSync(config.SETTINGS_BASE, 'utf8'));
const trava = path.join(__dirname, 'trava.js');
base.hooks = { PreToolUse: [{ matcher: 'Bash|mcp__.*', hooks: [{ type: 'command', command: `"${barra(process.execPath)}" "${barra(trava)}" || exit 2` }] }] };
// Dois jeitos de pagar o Claude:
//  - com chave de API (anthropicKey no segredos.json): entra pelo apiKeyHelper, com configuração do Claude só do escritório;
//  - sem chave: usa o login do plano Claude feito nesta máquina (`claude` → /login).
const comChave = Boolean(config.lerSegredos().anthropicKey || process.env.ESCRITORIO_ANTHROPIC_KEY);
let configClaude = null;
if (comChave) {
  base.apiKeyHelper = `"${barra(process.execPath)}" "${barra(path.join(__dirname, 'chave.js'))}"`;
  configClaude = path.join(config.DIR_ESTADO, 'claude-config');
  fs.mkdirSync(configClaude, { recursive: true });
  console.log('Claude: chave de API do escritório.');
} else {
  console.log('Claude: login do plano feito nesta máquina (sem anthropicKey no segredos.json).');
}
fs.writeFileSync(config.SETTINGS, JSON.stringify(base, null, 2));

const app = criarApp({
  bin: config.acharClaude,
  dirEstado: config.DIR_ESTADO,
  dirAgentes: config.DIR_AGENTES,
  painel: config.PAINEL,
  settings: config.SETTINGS,
  regras: config.REGRAS,
  equipe: config.EQUIPE,
  max: config.MAX_PARALELO,
  nome: config.NOME,
  segredos: config.lerSegredos,
  cookieSeguro: process.env.COOKIE_SEGURO === '1',
  configClaude,
});

app.recuperar();

// Acessos combinados com o cliente (config/usuarios-iniciais.json): criados no 1º boot, senha gerada aqui no servidor.
// As senhas ficam em estado/senhas-iniciais.txt (só o dono do servidor lê) pra mandar a cada pessoa.
try {
  const iniciais = JSON.parse(fs.readFileSync(path.join(config.RAIZ, 'config/usuarios-iniciais.json'), 'utf8'));
  const existentes = new Set(app.usuarios.listar().map((u) => u.email));
  const novas = [];
  for (const u of iniciais) {
    if (existentes.has(String(u.email).toLowerCase())) continue;
    const r = app.usuarios.criar(u);
    novas.push(`${r.usuario.nome} (${r.usuario.papel})  e-mail: ${r.usuario.email}  senha: ${r.senha}`);
  }
  if (novas.length) {
    fs.appendFileSync(path.join(config.DIR_ESTADO, 'senhas-iniciais.txt'), novas.join('\n') + '\n', { mode: 0o600 });
    console.log('Acessos criados (' + novas.length + '). Senhas em estado/senhas-iniciais.txt');
  }
} catch (e) { if (e.code !== 'ENOENT') console.error('usuarios-iniciais:', e.message); }

if (app.usuarios.listar().length === 0) {
  console.warn('Nenhum usuário ainda. Crie o dono: node servidor/usuarios.js criar "Nome" email@agencia.com dono');
}

app.listen(config.PORTA, config.HOST, () => {
  console.log(config.NOME + ' aberto em http://' + config.HOST + ':' + config.PORTA);
});

function fechar() {
  console.log('Fechando o escritório...');
  app.pararTodos();
  setTimeout(() => process.exit(0), 500);
}
process.on('SIGINT', fechar);
process.on('SIGTERM', fechar);
