const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { avaliar } = require('../servidor/trava');

const bash = (command, arquivos = {}) => avaliar('Bash', { command }, (p) => arquivos[path.basename(p)] ?? null);

const BLOQUEIA = [
  'git push origin main',
  'cd site && git push',
  'npx -y vercel deploy --prod',
  'vercel --prod',
  'netlify deploy --prod',
  'gh pr create --fill',
  'npm publish',
  'curl -X POST https://graph.facebook.com/v21.0/act_1/campaigns -d x=1',
  'curl -s https://graph.facebook.com/v21.0/123/media_publish?creation_id=1',
  'curl -F file=@a.mp4 https://x.com/up',
  'curl --data \'{"a":1}\' https://api.exemplo.com/enviar',
  'wget --post-data=a=1 https://x.com',
  'ssh root@203.0.113.10 docker restart robo',
  'scp a.txt root@203.0.113.10:/tmp/',
  'rsync -az dist/ root@203.0.113.10:/srv/site/',
  'python3 enviar_whatsapp.py',
  'node publicar-reels.mjs',
  'osascript -e \'tell application "WhatsApp" to activate\'',
  'python3 mcp.py chamar --acao enviar',
];

const LIBERA = [
  'ffmpeg -i a.mov b.mp4',
  'curl -s "https://graph.facebook.com/v21.0/act_1/insights?access_token=x"',
  'curl -X POST http://127.0.0.1:4747/api/x -d a=1',
  'curl -X POST http://localhost:4747/api/x',
  'vercel ls',
  'git status && git diff',
  'rsync -a pasta/ outra/',
  'ls ~/Documents',
];

for (const c of BLOQUEIA) {
  test('bloqueia: ' + c, () => {
    const r = bash(c, { 'mcp.py': 'URL="https://apiaws.leonasolutions.io/mcp"' });
    assert.strictEqual(r.bloquear, true, c);
    assert.ok(r.motivo);
  });
}

for (const c of LIBERA) {
  test('libera: ' + c, () => assert.strictEqual(bash(c).bloquear, false, c));
}

test('lê o script e bloqueia POST escondido', () => {
  const r = bash('python3 rel.py', { 'rel.py': 'import requests\nrequests.post("https://graph.facebook.com/v21.0/x", data={})' });
  assert.strictEqual(r.bloquear, true);
  const r2 = bash('node x.js', { 'x.js': 'fetch("https://graph.facebook.com/v21/x",{method:"POST"})' });
  assert.strictEqual(r2.bloquear, true);
});

test('script que só lê passa', () => {
  const r = bash('python3 rel.py', { 'rel.py': 'import requests\nrequests.get("https://graph.facebook.com/v21.0/x/insights")' });
  assert.strictEqual(r.bloquear, false);
});

test('MCP que escreve é bloqueado, leitura passa', () => {
  assert.strictEqual(avaliar('mcp__claude_ai_Windsor_ai__execute_action', {}).bloquear, true);
  assert.strictEqual(avaliar('mcp__alpaca__place_stock_order', {}).bloquear, true);
  assert.strictEqual(avaliar('mcp__claude_ai_Windsor_ai__get_data', {}).bloquear, false);
  assert.strictEqual(avaliar('Read', { file_path: '/a' }).bloquear, false);
});

test('modo hook sai com código 2 e mensagem', () => {
  const trava = path.join(__dirname, '../servidor/trava.js');
  const r = spawnSync('node', [trava], { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git push' } }) });
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr.toString(), /TRAVA DO ESCRITÓRIO/);
  const ok = spawnSync('node', [trava], { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'ls' } }) });
  assert.strictEqual(ok.status, 0);
});

test('modo hook com JSON quebrado bloqueia (falha fechada)', () => {
  const r = spawnSync('node', [path.join(__dirname, '../servidor/trava.js')], { input: 'lixo' });
  assert.strictEqual(r.status, 2);
});

const { consumirLiberado, liberar } = require('../servidor/trava');

test('ferramenta do escritório com texto entre aspas simples não é barrada', () => {
  const base = 'node /home/usuario/escritorio/servidor/ferramenta.js ';
  assert.strictEqual(avaliar('Bash', { command: base + "passar_tarefa secretario 'não faça git push nem ssh'" }).bloquear, false);
  assert.strictEqual(avaliar('Bash', { command: base + "pedir_aprovacao 'Postar o reels' 'vai usar media_publish'" }).bloquear, false);
  assert.strictEqual(avaliar('Bash', { command: base + "avisar_dono 'ok'; git push" }).bloquear, true);
  assert.strictEqual(avaliar('Bash', { command: base + 'avisar_dono "$(git push)"' }).bloquear, true);
});

test('liberação vale uma vez, só pro agente e comando exatos, e vence', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'escritorio-lib-'));
  liberar(dir, { agente: 'a', chave: 'git push origin main' });
  assert.strictEqual(consumirLiberado(dir, 'b', 'git push origin main'), false);
  assert.strictEqual(consumirLiberado(dir, 'a', 'git push origin main --force'), false);
  assert.strictEqual(consumirLiberado(dir, 'a', 'git push origin main'), true);
  assert.strictEqual(consumirLiberado(dir, 'a', 'git push origin main'), false);
  liberar(dir, { agente: 'a', chave: 'x', expira: Date.now() - 1000 });
  assert.strictEqual(consumirLiberado(dir, 'a', 'x'), false);
});

test('a trava não barra o próprio arquivo das ferramentas', () => {
  const cmd = "node " + path.join(__dirname, '../servidor/ferramenta.js') + " avisar_dono 'ok'";
  assert.strictEqual(avaliar('Bash', { command: cmd }).bloquear, false);
  assert.strictEqual(avaliar('Bash', { command: cmd + ' && git push' }).bloquear, true);
});

test('gancho falha fechado: se a trava não roda, o comando é bloqueado', () => {
  const r = spawnSync('sh', ['-c', 'node /caminho/que/nao/existe/trava.js || exit 2'], { input: '{}' });
  assert.strictEqual(r.status, 2);
});
