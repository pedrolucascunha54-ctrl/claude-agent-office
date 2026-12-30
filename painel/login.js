// Tela de login: manda e-mail e senha, o servidor devolve o cookie da sessão e a gente vai pro painel.
document.getElementById('form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const botao = document.getElementById('entrar');
  const erro = document.getElementById('erro');
  erro.textContent = '';
  botao.disabled = true;
  try {
    const dados = Object.fromEntries(new FormData(ev.target));
    const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Não deu pra entrar.');
    location.href = '/';
  } catch (e) {
    erro.textContent = e.message;
  } finally {
    botao.disabled = false;
  }
});
