#!/usr/bin/env node
// Login por pessoa. Papéis: "dono" (aprova, gerencia a equipe) e "equipe" (conversa com os agentes e pede).
// Arquivos em estado/: usuarios.json { usuarios: [{ id, nome, email, papel, sal, hash, criado }] }
//                      sessoes.json  { "<token>": { usuario, expira } }   (datas em ISO 8601)
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PAPEIS = ['dono', 'equipe'];
const VALIDADE_SESSAO = 30 * 86400000; // 30 dias
const MAX_FALHAS = 5;
const JANELA_FALHAS = 15 * 60000;

const gerarHash = (senha, sal) => crypto.scryptSync(String(senha), sal, 64).toString('hex');
const gerarSenha = () => crypto.randomBytes(9).toString('base64url'); // 12 caracteres
const publico = (u) => u && { id: u.id, nome: u.nome, email: u.email, papel: u.papel };

function criarUsuarios(dirEstado) {
  fs.mkdirSync(dirEstado, { recursive: true });
  const arqU = path.join(dirEstado, 'usuarios.json');
  const arqS = path.join(dirEstado, 'sessoes.json');
  const ler = (arq, padrao) => { try { return JSON.parse(fs.readFileSync(arq, 'utf8')); } catch { return padrao; } };
  const gravar = (arq, obj) => {
    const tmp = arq + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 1), { mode: 0o600 });
    fs.renameSync(tmp, arq);
  };
  const lista = () => ler(arqU, { usuarios: [] }).usuarios;
  const falhas = new Map(); // email -> [horários]

  function criar({ nome, email, papel, senha }) {
    email = String(email || '').trim().toLowerCase();
    nome = String(nome || '').trim();
    if (!nome) throw new Error('Falta o nome.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('E-mail inválido.');
    if (!PAPEIS.includes(papel)) throw new Error('Papel deve ser dono ou equipe.');
    const us = lista();
    if (us.some((u) => u.email === email)) throw new Error('Já existe alguém com esse e-mail.');
    const senhaFinal = senha || gerarSenha();
    if (senhaFinal.length < 8) throw new Error('Senha precisa de 8 caracteres ou mais.');
    const sal = crypto.randomBytes(16).toString('hex');
    const u = { id: crypto.randomUUID().slice(0, 8), nome, email, papel, sal, hash: gerarHash(senhaFinal, sal), criado: new Date().toISOString() };
    gravar(arqU, { usuarios: [...us, u] });
    return { usuario: publico(u), senha: senhaFinal };
  }

  const derrubarSessoes = (id) => {
    const ss = ler(arqS, {});
    for (const t of Object.keys(ss)) if (ss[t].usuario === id) delete ss[t];
    gravar(arqS, ss);
  };

  function trocarSenha(id, senha) {
    if (!senha || senha.length < 8) throw new Error('Senha precisa de 8 caracteres ou mais.');
    const us = lista();
    const u = us.find((x) => x.id === id);
    if (!u) throw new Error('Usuário não existe.');
    u.sal = crypto.randomBytes(16).toString('hex');
    u.hash = gerarHash(senha, u.sal);
    gravar(arqU, { usuarios: us });
    derrubarSessoes(id);
  }

  function remover(id) {
    const us = lista();
    const alvo = us.find((u) => u.id === id);
    if (!alvo) throw new Error('Usuário não existe.');
    if (alvo.papel === 'dono' && us.filter((u) => u.papel === 'dono').length === 1) throw new Error('Não dá pra remover o único dono.');
    gravar(arqU, { usuarios: us.filter((u) => u.id !== id) });
    derrubarSessoes(id);
  }

  // Devolve { token, usuario } ou lança erro com mensagem pro usuário.
  function entrar(email, senha, agora = Date.now()) {
    email = String(email || '').trim().toLowerCase();
    const recentes = (falhas.get(email) || []).filter((t) => agora - t < JANELA_FALHAS);
    if (recentes.length >= MAX_FALHAS) throw new Error('Muitas tentativas erradas. Espere 15 minutos.');
    const u = lista().find((x) => x.email === email);
    const hash = gerarHash(senha, u ? u.sal : 'sal-falso'); // mesmo tempo com ou sem usuário
    const ok = u && crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(u.hash, 'hex'));
    if (!ok) {
      falhas.set(email, [...recentes, agora]);
      throw new Error('E-mail ou senha errados.');
    }
    falhas.delete(email);
    const token = crypto.randomBytes(32).toString('hex');
    const ss = ler(arqS, {});
    for (const t of Object.keys(ss)) if (Date.parse(ss[t].expira) < agora) delete ss[t];
    ss[token] = { usuario: u.id, expira: new Date(agora + VALIDADE_SESSAO).toISOString() };
    gravar(arqS, ss);
    return { token, usuario: publico(u) };
  }

  function sessao(token, agora = Date.now()) {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
    const s = ler(arqS, {})[token];
    if (!s || Date.parse(s.expira) < agora) return null;
    return publico(lista().find((u) => u.id === s.usuario)) || null;
  }

  function sair(token) {
    const ss = ler(arqS, {});
    if (ss[token]) { delete ss[token]; gravar(arqS, ss); }
  }

  return { criar, trocarSenha, remover, entrar, sessao, sair, listar: () => lista().map(publico) };
}

module.exports = { criarUsuarios, PAPEIS };

// Linha de comando (no VPS, pra criar o primeiro dono):
//   node servidor/usuarios.js criar "Nome" email@x.com dono
//   node servidor/usuarios.js listar
//   node servidor/usuarios.js senha email@x.com      (gera senha nova)
if (require.main === module) {
  const { DIR_ESTADO } = require('./config');
  const u = criarUsuarios(DIR_ESTADO);
  const [cmd, ...a] = process.argv.slice(2);
  try {
    if (cmd === 'criar') {
      const r = u.criar({ nome: a[0], email: a[1], papel: a[2] || 'equipe' });
      console.log(`Criado: ${r.usuario.nome} (${r.usuario.papel})\nE-mail: ${r.usuario.email}\nSenha: ${r.senha}`);
    } else if (cmd === 'listar') {
      for (const x of u.listar()) console.log(`${x.id}  ${x.papel.padEnd(6)}  ${x.email}  ${x.nome}`);
    } else if (cmd === 'senha') {
      const x = u.listar().find((y) => y.email === String(a[0]).toLowerCase());
      if (!x) throw new Error('Não achei esse e-mail.');
      const nova = gerarSenha();
      u.trocarSenha(x.id, nova);
      console.log('Senha nova de ' + x.email + ': ' + nova);
    } else {
      console.log('Uso: criar "Nome" email dono|equipe | listar | senha email');
    }
  } catch (e) { console.error(e.message); process.exit(1); }
}
