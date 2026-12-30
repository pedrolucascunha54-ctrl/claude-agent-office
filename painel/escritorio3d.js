// Cena isométrica do escritório (Three.js). Nome do escritório vem de window.ESCRITORIO_NOME (via /api/eu).
// Os bonecos levantam, andam pelos corredores, vão tomar café, visitam colegas e levam
// as tarefas de mesa em mesa. Só renderiza quando algo se mexe.
import * as THREE from './vendor/three.module.min.js';
import { corAgente, corSetor, modelo, status as infoStatus } from './cores.js';

const PAREDE = 2.5;
const FPS_MAX = 30;
const LARANJA = 0xf0501e;
const PISO = 0x3a2c24;
const VELOCIDADE = 1.7;     // unidades do chão por segundo
const MAX_PASSEANDO = 2;    // quantos passeiam ao mesmo tempo sem tarefa
const FOLGA = 0.12;
const ZOOM_BASE = 1.18;     // visão inicial um pouco mais perto         // "largura do corpo" pra não raspar nos móveis

// Nome curto que aparece em cima do boneco (o nome completo fica no hover e na lista).
const CURTOS = {
  'editor-video': 'Editor', trafego: 'Tráfego', sites: 'Sites', automacao: 'Automação',
};
const FALAS_PAPO = [
  ['Bom dia!', 'Bom dia! ☀️'], ['Viu o gasto hoje?', 'Tá tranquilo'], ['Café?', 'Bora ☕'],
  ['Como tá aí?', 'Tudo rodando'], ['Fechou aquele?', 'Fechei!'], ['Precisa de algo?', 'Por enquanto não'],
  ['Tive uma ideia 💡', 'Me conta!'], ['Cliente novo vindo aí', 'Bora!'],
];
const FALAS_CAFE = ['☕', 'Pausa rápida', 'Recarregando ☕'];
const FALAS_MISSAO = { tarefa: ['📄 Tarefa pra você', 'Deixa comigo!'], resposta: ['✅ Tá pronto!', 'Valeu!'] };

const sortear = (lista) => lista[Math.floor(Math.random() * lista.length)];
const angulo = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function criarEscritorio(container, { aoClicarAgente = () => {} } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  } catch (e) {
    container.insertAdjacentHTML('beforeend', '<div class="sem3d">Este navegador não abriu o 3D. Use a lista ao lado ou o Chat simples.</div>');
    return { montar() {}, atualizar() {}, selecionar() {}, conversa() {}, quadros: () => 0 };
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = 'cena3d';
  container.appendChild(renderer.domElement);

  const camada = document.createElement('div');
  camada.className = 'rotulos';
  container.appendChild(camada);

  const cena = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 1, 400);
  // Câmera um pouco girada (dimétrica) pra grade encher a tela larga.
  const AZIMUTE = 0.6, ELEVACAO = 0.66;
  const DIRECAO = new THREE.Vector3(Math.sin(AZIMUTE) * Math.cos(ELEVACAO), Math.sin(ELEVACAO), Math.cos(AZIMUTE) * Math.cos(ELEVACAO));
  camera.position.copy(DIRECAO).multiplyScalar(150);
  camera.lookAt(0, 0, 0);

  // Luz quente de fim de tarde.
  cena.add(new THREE.HemisphereLight(0xfff1e6, 0x2a1a12, 1.8));
  const sol = new THREE.DirectionalLight(0xffe4cc, 1.75);
  sol.position.set(18, 40, 26);
  cena.add(sol);
  const contraluz = new THREE.DirectionalLight(0xff8a4d, 0.55);
  contraluz.position.set(-30, 20, -10);
  cena.add(contraluz);

  // Materiais e geometrias compartilhados (pouca memória, pouca troca de estado na GPU).
  const cacheMat = new Map();
  const mat = (cor, extra = {}) => {
    const chave = new THREE.Color(cor).getHexString() + JSON.stringify(extra);
    if (!cacheMat.has(chave)) cacheMat.set(chave, new THREE.MeshLambertMaterial({ color: cor, ...extra }));
    return cacheMat.get(chave);
  };
  const brilho = (cor, opacidade = 1) => {
    const chave = 'b' + new THREE.Color(cor).getHexString() + opacidade;
    if (!cacheMat.has(chave)) {
      cacheMat.set(chave, new THREE.MeshBasicMaterial({ color: cor, transparent: opacidade < 1, opacity: opacidade }));
    }
    return cacheMat.get(chave);
  };
  const misturar = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), k);
  const CUBO = new THREE.BoxGeometry(1, 1, 1);
  const ESFERA = new THREE.SphereGeometry(1, 20, 14);
  const CILINDRO = new THREE.CylinderGeometry(1, 1, 1, 18);
  const ICOSA = new THREE.IcosahedronGeometry(1, 0);
  const CIRCULO = new THREE.CircleGeometry(1, 32);
  const ANEL = new THREE.RingGeometry(0.78, 1, 40);
  const CAPSULA = new THREE.CapsuleGeometry(1, 1, 4, 12);
  const INVISIVEL = new THREE.MeshBasicMaterial({ visible: false });

  // Texturas desenhadas em canvas (piso de madeira e vista das janelas).
  function texturaCanvas(w, h, desenhar) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    desenhar(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  const TEX_PISO = texturaCanvas(512, 512, (g, w, h) => {
    const tons = ['#4a372c', '#45332a', '#4f3b2f', '#423128', '#4b382d'];
    for (let y = 0, i = 0; y < h; y += 64, i++) {
      const desloc = (i * 173) % 256;
      for (let x = -desloc; x < w; x += 256) {
        g.fillStyle = tons[(i + Math.abs(x)) % tons.length];
        g.fillRect(x, y, 256, 64);
        g.fillStyle = 'rgba(0,0,0,.35)';
        g.fillRect(x, y, 2, 64);
      }
      g.fillStyle = 'rgba(0,0,0,.4)';
      g.fillRect(0, y, w, 2);
    }
  });
  TEX_PISO.wrapS = TEX_PISO.wrapT = THREE.RepeatWrapping;
  const MAT_JANELA = new THREE.MeshBasicMaterial({ map: texturaCanvas(256, 128, (g, w, h) => {
    const ceu = g.createLinearGradient(0, 0, 0, h);
    ceu.addColorStop(0, '#ffb27a'); ceu.addColorStop(0.55, '#f0501e'); ceu.addColorStop(1, '#5a1f10');
    g.fillStyle = ceu; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,230,200,.85)';
    g.beginPath(); g.arc(190, 58, 16, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2a120a';
    for (let x = 0, k = 0; x < w; k++) { const bw = 18 + (k * 37) % 26; const bh = 22 + (k * 53) % 46; g.fillRect(x, h - bh, bw, bh); x += bw + 3; }
  }) });

  function caixa(pai, w, h, d, material, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(CUBO, material);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    pai.add(m);
    return m;
  }
  function peca(pai, geo, material, escala, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, material);
    if (typeof escala === 'number') m.scale.setScalar(escala); else m.scale.set(...escala);
    m.position.set(x, y, z);
    pai.add(m);
    return m;
  }
  function sombra(pai, raio, x = 0, z = 0, opacidade = 0.28) {
    const m = new THREE.Mesh(CIRCULO, brilho(0x000000, opacidade));
    m.rotation.x = -Math.PI / 2;
    m.scale.setScalar(raio);
    m.position.set(x, 0.006, z);
    pai.add(m);
    return m;
  }

  // Obstáculos no chão (retângulos x/z) usados pra montar os caminhos dos bonecos.
  let obstaculos = [];
  const bloquear = (x, z, w, d) => obstaculos.push({ l: x - w / 2 - FOLGA, r: x + w / 2 + FOLGA, t: z - d / 2 - FOLGA, b: z + d / 2 + FOLGA });

  function planta(pai, x, z, alta = false) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    sombra(g, 0.42);
    peca(g, CILINDRO, mat(0x2a2320), [0.26, 0.42, 0.26], 0, 0.21, 0);
    caixa(g, 0.54, 0.03, 0.03, brilho(LARANJA), 0, 0.36, 0.26);
    const folha = mat(0x3f9d6a, { flatShading: true });
    const folha2 = mat(0x2f7d55, { flatShading: true });
    peca(g, ICOSA, folha, alta ? [0.42, 0.7, 0.42] : 0.42, 0, alta ? 1.0 : 0.72, 0);
    peca(g, ICOSA, folha2, 0.3, 0.18, alta ? 1.45 : 1.0, -0.08);
    pai.add(g);
    bloquear(x, z, 0.6, 0.6);
  }

  // Salão em sala de aula: fileiras de ilhas com 2 mesas coladas, corredor entre as ilhas.
  const ILHA = { mesa: 2.0, corredor: 1.1, fileira: 3.3, porFileira: 4 };
  const CHEFE = { w: 5.2, d: 4.4 };
  const nomeCurto = (a) => CURTOS[a.id] || String(a.nome).split(/\s+/)[0];

  function posicoesFileira(n) {
    const xs = [];
    for (let c = 0; c < n; c++) xs.push(c * ILHA.mesa + Math.floor(c / 2) * ILHA.corredor);
    const meio = (xs[0] + xs[xs.length - 1]) / 2;
    return xs.map((x) => x - meio);
  }

  function telao(pai, x, y, z) {
    const tex = texturaCanvas(1024, 300, (g) => {
      const grad = g.createLinearGradient(0, 0, 1024, 300);
      grad.addColorStop(0, '#1a1412'); grad.addColorStop(1, '#2b140c');
      g.fillStyle = grad; g.fillRect(0, 0, 1024, 300);
      g.fillStyle = '#f0501e'; g.fillRect(70, 112, 18, 40); g.fillRect(96, 92, 18, 60); g.fillRect(122, 102, 18, 50);
      g.fillStyle = '#f4efe6'; g.font = '800 74px -apple-system, "Helvetica Neue", sans-serif'; g.textBaseline = 'middle';
      const nomeT = String(window.ESCRITORIO_NOME || 'Escritório IA');
      let tamT = 74;
      for (; tamT > 36; tamT -= 2) { g.font = '800 ' + tamT + 'px -apple-system, "Helvetica Neue", sans-serif'; if (g.measureText(nomeT).width < 800) break; }
      g.fillText(nomeT, 170, 125);
      g.fillStyle = '#a89c8f'; g.font = '500 34px -apple-system, "Helvetica Neue", sans-serif';
      g.fillText('agentes de IA trabalhando pra você', 172, 205);
      g.fillStyle = '#f0501e'; g.fillRect(0, 292, 1024, 8);
    });
    caixa(pai, 6.6, 2.1, 0.12, mat(0x0d0b0a), x, y, z);
    const tela = new THREE.Mesh(new THREE.PlaneGeometry(6.3, 1.85), new THREE.MeshBasicMaterial({ map: tex }));
    tela.position.set(x, y, z + 0.07);
    pai.add(tela);
  }

  function janela(pai, w, h, x, y, z, rotY = 0) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    pai.add(g);
    caixa(g, w + 0.14, h + 0.14, 0.04, mat(0x15110f), 0, 0, -0.01);
    const vidro = new THREE.Mesh(new THREE.PlaneGeometry(w, h), MAT_JANELA);
    vidro.position.z = 0.02;
    g.add(vidro);
    caixa(g, 0.05, h, 0.03, mat(0x15110f), 0, 0, 0.03);
  }

  // Paredes só em volta do salão (fundo e esquerda), com janelas, faixa de LED e o telão no fundo.
  function paredesDoSalao(pai, largura, fundo) {
    const parede = mat(0x241e1b);
    const rodape = mat(0x15110f);
    const zf = -fundo / 2 - 0.12;
    const xe = -largura / 2 - 0.12;
    caixa(pai, largura + 0.24, PAREDE, 0.24, parede, 0, PAREDE / 2, zf);
    caixa(pai, 0.24, PAREDE, fundo + 0.24, parede, xe, PAREDE / 2, 0);
    caixa(pai, largura + 0.24, 0.16, 0.26, rodape, 0, 0.08, zf);
    caixa(pai, 0.26, 0.16, fundo + 0.24, rodape, xe, 0.08, 0);
    caixa(pai, largura + 0.3, 0.07, 0.3, brilho(LARANJA), 0, PAREDE + 0.035, zf);
    caixa(pai, 0.3, 0.07, fundo + 0.3, brilho(LARANJA), xe, PAREDE + 0.035, 0);
    telao(pai, -largura / 2 + 4.6, 1.5, zf + 0.13);
    for (let x = -largura / 2 + 9.6; x < largura / 2 - 1.5; x += 3.6) janela(pai, 2.6, 1.2, x, 1.45, zf + 0.13);
    for (let z = -fundo / 2 + 2.4; z < fundo / 2 - 1; z += 3.8) janela(pai, 2.6, 1.2, xe + 0.13, 1.45, z, Math.PI / 2);
    obstaculos.push({ l: -1e3, r: 1e3, t: -1e3, b: -fundo / 2 + FOLGA });
    obstaculos.push({ l: -1e3, r: -largura / 2 + FOLGA, t: -1e3, b: 1e3 });
  }

  function decorSalao(pai, largura, fundo, temChefe) {
    planta(pai, -largura / 2 + 0.8, -fundo / 2 + 0.8, true);
    if (!temChefe) planta(pai, largura / 2 - 0.8, -fundo / 2 + 0.8, true);
    planta(pai, largura / 2 - 0.8, fundo / 2 - 0.8);
    // Estante na parede da esquerda.
    const e = new THREE.Group(); e.position.set(-largura / 2 + 0.45, 0, 0.4); pai.add(e);
    caixa(e, 0.6, 1.9, 1.8, mat(0x5a3f2e), 0, 0.95, 0);
    const cores = [LARANJA, 0xf4efe6, 0xc4300f, 0x2a2320, 0xff9a5c];
    for (let p = 0; p < 3; p++) for (let i = 0; i < 5; i++)
      caixa(e, 0.36, 0.42, 0.16, mat(cores[(i + p) % 5]), 0.18, 0.4 + p * 0.58, -0.66 + i * 0.33);
    bloquear(-largura / 2 + 0.45, 0.4, 0.6, 1.8);
    // Sofá laranja de espera ao lado da recepção.
    const sx = -largura / 2 + 2.2, sz = fundo / 2 - 1.3;
    const s = new THREE.Group(); s.position.set(sx, 0, sz); pai.add(s);
    sombra(s, 1.2);
    caixa(s, 2.2, 0.42, 0.8, mat(LARANJA), 0, 0.3, 0);
    caixa(s, 2.2, 0.5, 0.2, mat(0xc4300f), 0, 0.72, -0.32);
    caixa(s, 0.9, 0.3, 0.6, mat(0xf2ede4), 0, 0.15, 0.9);
    bloquear(sx, sz + 0.35, 2.3, 1.9);
  }

  // Copa com café e galão d'água, no lado direito: destino dos passeios.
  function copa(pai, x, z) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    pai.add(g);
    sombra(g, 1.0, 0, 0.2);
    caixa(g, 0.6, 0.9, 1.8, mat(0x2a2320), 0, 0.45, 0);
    caixa(g, 0.68, 0.05, 1.88, mat(0xf2ede4), 0, 0.925, 0);
    caixa(g, 0.02, 0.05, 1.8, brilho(LARANJA), -0.31, 0.12, 0);
    caixa(g, 0.4, 0.52, 0.38, mat(0x1c1816), 0.06, 1.21, -0.45);
    caixa(g, 0.02, 0.08, 0.08, brilho(LARANJA), -0.15, 1.33, -0.45);
    caixa(g, 0.08, 0.09, 0.08, mat(0xffffff), -0.14, 1.0, 0.05);
    caixa(g, 0.08, 0.09, 0.08, mat(LARANJA), -0.12, 1.0, 0.25);
    const galao = new THREE.Group(); galao.position.set(0, 0, 1.3); g.add(galao);
    sombra(galao, 0.35);
    caixa(galao, 0.4, 1.0, 0.4, mat(0xe9e4dc), 0, 0.5, 0);
    peca(galao, CILINDRO, new THREE.MeshLambertMaterial({ color: 0x7cc4ff, transparent: true, opacity: 0.7 }), [0.17, 0.45, 0.17], 0, 1.24, 0);
    bloquear(x, z + 0.25, 0.7, 2.6);
  }

  // Logo da agência pintada no chão (painel/logo.png, se existir) + nome do escritório.
  function logoNoChao(pai, x, z, largura) {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 1100;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const desenhar = (img) => {
      const g = c.getContext('2d');
      g.clearRect(0, 0, c.width, c.height);
      // Logo bem grande em cima, nome embaixo (última palavra em laranja).
      const nomeL = String(window.ESCRITORIO_NOME || 'Escritório IA').trim();
      const corte = nomeL.lastIndexOf(' ');
      const p1 = corte > 0 ? nomeL.slice(0, corte + 1) : '', p2 = corte > 0 ? nomeL.slice(corte + 1) : nomeL;
      if (img) { g.imageSmoothingQuality = 'high'; g.drawImage(img, 32, -20, 960, 960); }
      g.textBaseline = 'alphabetic';
      g.textAlign = 'left';
      // Letra no maior tamanho que cabe com folga na largura.
      let tam = 170, w1 = 0, w2 = 0;
      for (; tam > 60; tam -= 4) {
        g.font = '800 ' + tam + 'px -apple-system, "Helvetica Neue", Arial, sans-serif';
        w1 = g.measureText(p1).width; w2 = g.measureText(p2).width;
        if (w1 + w2 <= c.width - 70) break;
      }
      const x0 = (c.width - w1 - w2) / 2;
      g.fillStyle = '#f4efe6'; g.fillText(p1, x0, 1000);
      g.fillStyle = '#f0501e'; g.fillText(p2, x0 + w1, 1000);
      g.fillStyle = '#f0501e';
      g.fillRect(x0, 1045, w1 + w2, 16);
      tex.needsUpdate = true;
      pedirRender();
    };
    desenhar(null);
    const img = new Image();
    img.onload = () => desenhar(img);
    img.src = 'logo.png';
    const m = new THREE.Mesh(new THREE.PlaneGeometry(largura, largura * 1.074),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 1, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.047, z);
    pai.add(m);
  }

  function mesa(pai, x, z, { balcao, corSetorHex, vaga }) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    pai.add(g);
    const larg = balcao ? 2.6 : 1.9;
    sombra(g, balcao ? 1.7 : 1.3, 0, 0.2);
    const tampo = mat(0xf2ede4);
    const pe = mat(0x2a2320);
    caixa(g, larg, 0.08, 0.9, tampo, 0, 0.78, 0.55);
    caixa(g, 0.06, 0.74, 0.8, pe, -larg / 2 + 0.06, 0.37, 0.55);
    caixa(g, 0.06, 0.74, 0.8, pe, larg / 2 - 0.06, 0.37, 0.55);
    if (balcao) {
      caixa(g, larg + 0.3, 1.0, 0.14, mat(0x2a2320), 0, 0.5, 1.12);
      caixa(g, larg + 0.4, 0.06, 0.4, tampo, 0, 1.03, 1.1);
      caixa(g, larg + 0.3, 0.06, 0.02, brilho(LARANJA), 0, 0.15, 1.2);
      caixa(g, larg + 0.3, 0.04, 0.02, brilho(corSetorHex), 0, 0.85, 1.2);
    } else {
      caixa(g, larg - 0.15, 0.42, 0.03, mat(0x2a2320), 0, 0.5, 0.94);
      caixa(g, larg - 0.15, 0.03, 0.035, brilho(corSetorHex, 0.9), 0, 0.72, 0.95);
    }
    // Notebook: base + tampa (a parte de trás da tampa tem a luz de status).
    caixa(g, 0.62, 0.03, 0.42, mat(0xb9b2aa), 0.15, 0.835, 0.45);
    const tampa = new THREE.Group();
    tampa.position.set(0.15, 0.85, 0.66);
    g.add(tampa);
    tampa.rotation.x = vaga ? -Math.PI / 2 + 0.02 : 0.22;
    caixa(tampa, 0.62, 0.42, 0.025, mat(0xcfc8c0), 0, 0.21, 0);
    const luz = caixa(tampa, 0.14, 0.14, 0.01, brilho(0x6b7280), 0, 0.22, 0.016);
    const tela = caixa(tampa, 0.56, 0.36, 0.01, brilho(0x1a1412), 0, 0.21, -0.016);
    caixa(g, 0.1, 0.12, 0.1, mat(LARANJA), -0.6, 0.88, 0.5);
    caixa(g, 0.36, 0.015, 0.26, mat(0xfbf8f3), -0.35, 0.83, 0.75);
    // Cadeira.
    const cadeira = new THREE.Group();
    cadeira.position.set(0, 0, -0.35);
    g.add(cadeira);
    const estofado = mat(0x3a2f2a);
    caixa(cadeira, 0.5, 0.04, 0.5, mat(0x15110f), 0, 0.04, 0);
    caixa(cadeira, 0.06, 0.42, 0.06, mat(0x15110f), 0, 0.25, 0);
    caixa(cadeira, 0.58, 0.09, 0.56, estofado, 0, 0.5, 0);
    caixa(cadeira, 0.56, 0.62, 0.09, estofado, 0, 0.86, -0.28);
    caixa(cadeira, 0.56, 0.05, 0.1, brilho(LARANJA, 0.9), 0, 1.18, -0.28);
    bloquear(x, z + (balcao ? 0.3 : 0.18), balcao ? larg + 0.4 : larg, balcao ? 2.0 : 1.75);
    return { grupo: g, tampa, luz, tela };
  }

  // Boneco com pernas: sentado (pernas pra frente) ou em pé andando.
  function boneco(pai, cor) {
    const g = new THREE.Group();
    g.scale.setScalar(1.3);
    pai.add(g);
    const roupa = mat(cor);
    const pele = mat(0xf2c9a5);
    const calca = mat(0x2a2320);
    const sapato = mat(0x15110f);
    caixa(g, 0.42, 0.14, 0.26, calca, 0, 0.62, 0);
    const pernas = [-1, 1].map((lado) => {
      const q = new THREE.Group();
      q.position.set(lado * 0.11, 0.6, 0.02);
      g.add(q);
      peca(q, CAPSULA, calca, [0.085, 0.19, 0.085], 0, -0.29, 0);
      peca(q, ESFERA, sapato, [0.08, 0.05, 0.12], 0, -0.57, 0.04);
      return q;
    });
    const tronco = new THREE.Group();
    tronco.position.set(0, 0.62, 0);
    g.add(tronco);
    peca(tronco, CAPSULA, roupa, [0.27, 0.22, 0.22], 0, 0.36, 0);
    const cabeca = new THREE.Group();
    cabeca.position.set(0, 0.86, 0);
    tronco.add(cabeca);
    peca(cabeca, ESFERA, pele, 0.23, 0, 0, 0);
    peca(cabeca, ESFERA, mat(0x2b2220), [0.245, 0.2, 0.245], 0, 0.08, -0.03);
    peca(cabeca, ESFERA, mat(0x15181f), 0.032, -0.08, 0.0, 0.21);
    peca(cabeca, ESFERA, mat(0x15181f), 0.032, 0.08, 0.0, 0.21);
    const bracos = [-1, 1].map((lado) => {
      const ombro = new THREE.Group();
      ombro.position.set(lado * 0.31, 0.52, 0.02);
      tronco.add(ombro);
      peca(ombro, CAPSULA, roupa, [0.075, 0.2, 0.075], 0, -0.2, 0);
      peca(ombro, ESFERA, pele, 0.07, 0, -0.4, 0);
      ombro.rotation.z = lado * 0.12;
      return ombro;
    });
    // Pasta laranja que aparece na mão quando leva uma tarefa.
    const pasta = caixa(bracos[1], 0.04, 0.26, 0.2, mat(LARANJA), 0.02, -0.44, 0.08);
    pasta.visible = false;
    const anel = new THREE.Mesh(ANEL, new THREE.MeshBasicMaterial({ color: 0x6b7280, transparent: true, opacity: 0.85 }));
    anel.rotation.x = -Math.PI / 2;
    anel.scale.setScalar(0.62);
    anel.position.set(0, 0.014, 0);
    g.add(anel);
    const alvo = caixa(g, 0.7, 1.8, 0.7, INVISIVEL, 0, 0.9, 0);
    return { grupo: g, tronco, cabeca, bracos, pernas, pasta, anel, alvo };
  }

  // Estado da cena.
  let mundo = null;
  let assinatura = '';
  const bonecos = new Map();
  const alvos = [];
  const rotulos = [];
  let rede = [];
  let noCopa = -1;
  let selecionado = null;
  let quadrosFeitos = 0;
  let raf = 0;
  let ultimo = 0;
  let rotulosSujos = true;
  const ajuste = { cx: 0, cy: 0, meiaL: 10, meiaA: 10 };
  const vista = { zoom: ZOOM_BASE, px: 0, py: 0 };

  function limpar() {
    if (mundo) cena.remove(mundo);
    for (const b of bonecos.values()) clearTimeout(b.falaT);
    camada.innerHTML = '';
    bonecos.clear();
    alvos.length = 0;
    rotulos.length = 0;
    obstaculos = [];
    rede = [];
    noCopa = -1;
  }

  function criarRotulo(ancora, html, classe, aoClicar, ancoraBaixo = null) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'rotulo ' + classe;
    el.innerHTML = html;
    el.addEventListener('click', (ev) => { ev.stopPropagation(); aoClicar(); });
    camada.appendChild(el);
    const r = { el, ancora, ancoraBaixo };
    rotulos.push(r);
    return r;
  }

  // Sala de vidro do Chefe, no canto do fundo (porta no canto direito da frente).
  function salaDoChefe(cx, cz) {
    const { w, d } = CHEFE;
    caixa(mundo, w, 0.035, d, mat(misturar(PISO, LARANJA, 0.28)), cx, 0.05, cz);
    const vidro = brilho(0xffd2b8, 0.13);
    const quadro = mat(0x15110f);
    const H = 2.2;
    caixa(mundo, w - 1.3, H, 0.04, vidro, cx - 0.65, H / 2, cz + d / 2);
    caixa(mundo, 0.04, H, d, vidro, cx - w / 2, H / 2, cz);
    caixa(mundo, w, 0.07, 0.09, brilho(LARANJA), cx, H, cz + d / 2);
    caixa(mundo, 0.09, 0.07, d, brilho(LARANJA), cx - w / 2, H, cz);
    for (const x of [cx - w / 2, cx + w / 2 - 1.3, cx + w / 2]) caixa(mundo, 0.07, H, 0.07, quadro, x, H / 2, cz + d / 2);
    caixa(mundo, 0.07, H, 0.07, quadro, cx - w / 2, H / 2, cz - d / 2);
    caixa(mundo, w - 1.3, 0.025, 0.05, brilho(LARANJA, 0.9), cx - 0.65, 0.07, cz + d / 2 + 0.05);
    bloquear(cx - 0.65, cz + d / 2, w - 1.3, 0.1);
    bloquear(cx - w / 2, cz, 0.1, d);
    // Poltrona de visita e planta.
    const px = cx - w / 2 + 0.9, pz = cz + d / 2 - 0.8;
    const p = new THREE.Group(); p.position.set(px, 0, pz); mundo.add(p);
    sombra(p, 0.55);
    caixa(p, 0.8, 0.4, 0.75, mat(LARANJA), 0, 0.3, 0);
    caixa(p, 0.8, 0.5, 0.16, mat(0xc4300f), 0, 0.7, -0.3);
    bloquear(px, pz, 0.8, 0.8);
    planta(mundo, cx - w / 2 + 0.6, cz - d / 2 + 0.6);
  }

  // ---------- Caminhos: grade de corredores livres + menor caminho ----------
  const pontoLivre = (x, z) => !obstaculos.some((o) => x > o.l && x < o.r && z > o.t && z < o.b);
  function trechoLivre(a, b) {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1);
    for (let i = 1; i < n; i++) {
      const k = i / n;
      if (!pontoLivre(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k)) return false;
    }
    return true;
  }
  const unicos = (lista) => lista.slice().sort((a, b) => a - b).filter((v, i, s) => i === 0 || v - s[i - 1] > 0.05);

  function montarRede(xs, zs) {
    rede = [];
    for (const z of unicos(zs)) for (const x of unicos(xs)) if (pontoLivre(x, z)) rede.push({ x, z, viz: [] });
    const ligar = (lista) => {
      for (let i = 1; i < lista.length; i++) {
        const a = lista[i - 1], b = lista[i];
        if (trechoLivre(rede[a], rede[b])) { rede[a].viz.push(b); rede[b].viz.push(a); }
      }
    };
    for (const z of unicos(zs)) ligar(rede.map((n, i) => i).filter((i) => Math.abs(rede[i].z - z) < 0.01).sort((a, b) => rede[a].x - rede[b].x));
    for (const x of unicos(xs)) ligar(rede.map((n, i) => i).filter((i) => Math.abs(rede[i].x - x) < 0.01).sort((a, b) => rede[a].z - rede[b].z));
  }
  const noEm = (x, z) => rede.findIndex((n) => Math.abs(n.x - x) < 0.06 && Math.abs(n.z - z) < 0.06);
  function noPerto(x, z) {
    let melhor = -1, dm = Infinity;
    rede.forEach((n, i) => { const d = Math.hypot(n.x - x, n.z - z); if (d < dm && n.viz.length) { dm = d; melhor = i; } });
    return melhor;
  }
  function rota(de, para) {
    if (de < 0 || para < 0) return null;
    const n = rede.length;
    const dist = new Array(n).fill(Infinity), ant = new Array(n).fill(-1), feito = new Array(n).fill(false);
    dist[de] = 0;
    for (;;) {
      let u = -1;
      for (let i = 0; i < n; i++) if (!feito[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0 || u === para) break;
      feito[u] = true;
      for (const v of rede[u].viz) {
        const d = dist[u] + Math.hypot(rede[u].x - rede[v].x, rede[u].z - rede[v].z);
        if (d < dist[v]) { dist[v] = d; ant[v] = u; }
      }
    }
    if (dist[para] === Infinity) return null;
    const c = [];
    for (let u = para; u >= 0; u = ant[u]) c.unshift({ x: rede[u].x, z: rede[u].z });
    return c;
  }

  function montar(equipe, agentes) {
    const porId = new Map(agentes.map((a) => [a.id, a]));
    // Só mesas de agentes ativos, na ordem dos setores; o balcão (Assistente) vai na frente.
    const ativos = [];
    for (const setor of equipe.setores) for (const m of setor.mesas) {
      if (m.agente && porId.has(m.agente)) ativos.push({ id: m.agente, setor: setor.nome, balcao: m.balcao, sala: Boolean(m.sala) });
    }
    const nova = JSON.stringify(ativos);
    if (nova === assinatura) { agentes.forEach(atualizar); return; }
    assinatura = nova;
    limpar();
    mundo = new THREE.Group();
    cena.add(mundo);

    const balcao = ativos.find((m) => m.balcao);
    const chefe = ativos.find((m) => m.sala);
    const alunos = ativos.filter((m) => !m.balcao && !m.sala);
    const fileiras = [];
    for (let k = 0; k < alunos.length; k += ILHA.porFileira) fileiras.push(alunos.slice(k, k + ILHA.porFileira));
    const larguraFila = posicoesFileira(Math.min(ILHA.porFileira, Math.max(alunos.length, 2))).at(-1) * 2 + 2;
    const largura = Math.max(13, 2.0 + larguraFila + 1.0 + (chefe ? CHEFE.w + 0.4 : 1.5));
    const fundo = Math.max(Math.max(1, fileiras.length) * ILHA.fileira + 5.6, chefe ? CHEFE.d + 5.4 : 0);
    const xFilas = -largura / 2 + 2.0 + larguraFila / 2;
    const xDir = largura / 2 - 0.85;  // corredor da direita (passa na porta do Chefe e na copa)
    const xEsq = -largura / 2 + 1.5;  // corredor da esquerda

    caixa(mundo, largura + 0.6, 0.6, fundo + 0.6, mat(0x15110f), 0, -0.3, 0);
    const piso = new THREE.MeshLambertMaterial({ map: TEX_PISO.clone() });
    piso.map.repeat.set(largura / 4, fundo / 4);
    piso.map.needsUpdate = true;
    caixa(mundo, largura, 0.04, fundo, piso, 0, 0.02, 0);
    caixa(mundo, largura, 0.03, 0.07, brilho(LARANJA), 0, 0.05, fundo / 2);
    caixa(mundo, 0.07, 0.03, fundo, brilho(LARANJA), largura / 2, 0.05, 0);
    paredesDoSalao(mundo, largura, fundo);
    decorSalao(mundo, largura, fundo, Boolean(chefe));

    const xs = [xEsq, xDir];
    const zs = [];
    const corredoresMeio = posicoesFileira(ILHA.porFileira);
    for (let c = 1; c + 1 < corredoresMeio.length; c += 2) xs.push(xFilas + (corredoresMeio[c] + corredoresMeio[c + 1]) / 2);

    const colocar = (m, x, z, recuo = 1.45) => {
      const a = porId.get(m.id);
      const corS = corSetor(m.setor);
      // Tapete na cor do setor: mesas vizinhas do mesmo setor viram uma ilha da mesma cor.
      caixa(mundo, m.balcao ? 3.4 : ILHA.mesa, 0.03, 2.5, mat(misturar(PISO, corS, 0.3)), x, 0.05, z + 0.1);
      const pecas = mesa(mundo, x, z, { balcao: m.balcao, corSetorHex: corS, vaga: false });
      const alvo = caixa(pecas.grupo, m.balcao ? 2.8 : 1.9, 2.0, 2.2, INVISIVEL, 0, 1.0, 0.2);
      const b = boneco(mundo, corAgente(a.id));
      const casa = { x, z: z - 0.3, ax: x, az: z - recuo };
      b.grupo.position.set(casa.x, 0, casa.z);
      xs.push(x); zs.push(casa.az);
      const topo = new THREE.Vector3(casa.x, 2.5, casa.z);
      const r = criarRotulo(topo,
        '<span class="balao" hidden></span><i class="ponto"></i><b></b><em></em><s class="ini"></s>', 'agente', () => aoClicarAgente(a.id),
        new THREE.Vector3(x, 0.1, z + (m.balcao ? 1.45 : 1.15)));
      const el = r.el;
      el.dataset.id = a.id;
      el.style.setProperty('--sc', corS);
      const fala = document.createElement('div');
      fala.className = 'fala';
      fala.hidden = true;
      camada.appendChild(fala);
      alvo.userData = { agente: a.id };
      b.alvo.userData = { agente: a.id };
      alvos.push(alvo, b.alvo);
      const dados = {
        ...b, mesaGrupo: pecas.grupo, tampa: pecas.tampa, luz: pecas.luz, tela: pecas.tela, id: a.id, el, fala, topo, casa, aprox: -1, status: 'parado', semente: Math.random() * 6,
        s: 1, emCasa: true, fila: [], aoChegar: null, espera: 0, depois: null, andando: false, passo: 0,
        rumo: 0, rumoAlvo: 0, giro: 0, giroAlvo: 0, passeio: false, voltando: false, carregando: false, pressa: false,
        missoes: [], falando: false, falaT: 0, proxPasseio: performance.now() + 6000 + Math.random() * 40000,
      };
      r.b = dados;
      bonecos.set(a.id, dados);
      atualizar(a);
    };

    fileiras.forEach((fila, r) => {
      const z = -fundo / 2 + 2.3 + r * ILHA.fileira;
      posicoesFileira(fila.length).forEach((x, c) => colocar(fila[c], xFilas + x, z));
    });
    if (fileiras.length) zs.push(-fundo / 2 + 2.3 + (fileiras.length - 1) * ILHA.fileira + 1.85);
    if (chefe) {
      const cx = largura / 2 - 0.2 - CHEFE.w / 2;
      const cz = -fundo / 2 + 0.2 + CHEFE.d / 2;
      salaDoChefe(cx, cz);
      colocar(chefe, cx + 0.4, cz - 0.7, 1.2);
      zs.push(cz + CHEFE.d / 2 + 0.5);
    }
    if (balcao) {
      const zb = fundo / 2 - 1.9;
      colocar(balcao, xFilas, zb);
      copa(mundo, largura / 2 - 0.35, zb - 1.45);
    }

    {
      // Espaço livre da frente: à direita da recepção, entre a última fileira e a beira do salão.
      const xA = balcao ? xFilas + 1.9 : xFilas - larguraFila / 2, xB = xDir - 1.1;
      const zUlt = -fundo / 2 + 2.3 + (Math.max(1, fileiras.length) - 1) * ILHA.fileira;
      const zA = Math.max(zUlt + 1.15, chefe ? -fundo / 2 + 0.2 + CHEFE.d + 0.4 : -1e3), zB = fundo / 2 - 0.25;
      const larg = Math.min(xB - xA, (zB - zA) / 1.074);
      if (larg > 2.5) logoNoChao(mundo, (xA + xB) / 2, (zA + zB) / 2, larg);
    }
    montarRede(xs, zs);
    if (balcao) noCopa = noEm(xDir, fundo / 2 - 1.9 - 1.45);
    for (const b of bonecos.values()) b.aprox = noEm(b.casa.ax, b.casa.az);
    enquadrar();
    pedirRender();
  }

  function atualizar(a) {
    const b = bonecos.get(a.id);
    if (!b) return;
    const st = infoStatus(a.status);
    b.status = a.status;
    b.anel.material.color.set(st.cor);
    b.anel.material.opacity = a.status === 'parado' ? 0.55 : 0.95;
    b.luz.material = brilho(a.status === 'trabalhando' ? 0x3ecf8e : a.status === 'na fila' ? 0xf5b83d : 0x6b7280);
    b.tela.material = brilho(a.status === 'trabalhando' ? 0x9fd8ff : 0x1a1412);
    // Quem foi chamado pra trabalhar larga o passeio e volta pra mesa.
    if (a.status !== 'parado' && b.passeio && !b.voltando && !b.carregando) voltarPraMesa(b);
    const md = modelo(a.modelo);
    const curto = nomeCurto(a);
    b.el.querySelector('b').textContent = curto;
    b.el.querySelector('.ini').textContent = curto.slice(0, 2).toUpperCase();
    const rr = rotulos.find((r) => r.el === b.el);
    if (rr) rr.larg = 0;
    rotulosSujos = true;
    const em = b.el.querySelector('em');
    em.textContent = md.nome;
    em.style.setProperty('--c', md.cor);
    b.el.querySelector('.ponto').style.background = st.cor;
    b.el.classList.toggle('trabalhando', a.status === 'trabalhando');
    b.el.classList.toggle('na-fila', a.status === 'na fila');
    b.el.title = a.nome + ': ' + st.nome;
    const balao = b.el.querySelector('.balao');
    const n = Number(a.aguardando) || 0;
    balao.hidden = n === 0;
    balao.textContent = n > 0 ? String(n) : '';
    pedirRender();
  }

  function selecionar(id) {
    selecionado = id;
    for (const [bid, b] of bonecos) {
      b.el.classList.toggle('selecionado', bid === id);
      rotulosSujos = true;
    }
    pedirRender();
  }

  // ---------- Comportamento: passeios, visitas e tarefas levadas de mesa em mesa ----------
  function falar(b, texto, ms = 2600) {
    b.fala.textContent = texto;
    b.fala.hidden = false;
    b.falando = true;
    clearTimeout(b.falaT);
    b.falaT = setTimeout(() => { b.fala.hidden = true; b.falando = false; rotulosSujos = true; pedirRender(); }, ms);
    rotulosSujos = true;
    pedirRender();
  }

  function partir(b, pontos, aoChegar) {
    b.emCasa = false;
    b.fila = pontos;
    b.aoChegar = aoChegar;
    b.espera = 0;
    b.depois = null;
    pedirRender();
  }

  function caminhoAte(b, destino) {
    const ini = b.emCasa ? b.aprox : noPerto(b.grupo.position.x, b.grupo.position.z);
    return rota(ini, destino);
  }

  function voltarPraMesa(b) {
    if (b.emCasa && !b.fila.length) return;
    const pontos = rota(noPerto(b.grupo.position.x, b.grupo.position.z), b.aprox) || [];
    pontos.push({ x: b.casa.x, z: b.casa.z });
    b.voltando = true;
    partir(b, pontos, () => {
      b.emCasa = true;
      b.voltando = false;
      b.passeio = false;
      b.carregando = false;
      b.pressa = false;
      b.rumoAlvo = 0;
      b.proxPasseio = performance.now() + 45000 + Math.random() * 90000;
      if (b.missoes.length) proximo(b);
    });
  }

  function proximo(b) {
    while (b.missoes.length) {
      const m = b.missoes.shift();
      if (visitar(b, m.o, FALAS_MISSAO[m.motivo] || FALAS_MISSAO.tarefa, true)) return;
    }
    voltarPraMesa(b);
  }

  function visitar(b, o, [f1, f2], missao = false) {
    if (o.aprox < 0 || b.aprox < 0) return false;
    const pontos = caminhoAte(b, o.aprox);
    if (!pontos) return false;
    b.passeio = !missao;
    b.carregando = missao;
    b.pressa = missao;
    b.voltando = false;
    partir(b, pontos, () => {
      const dx = o.casa.x - b.grupo.position.x, dz = o.casa.z - b.grupo.position.z;
      b.rumoAlvo = Math.atan2(dx, dz);
      // O colega vira a cadeira pro visitante (se não estiver digitando).
      if (o.emCasa && o.status !== 'trabalhando') o.giroAlvo = angulo(Math.atan2(-dx, -dz));
      falar(b, f1, 2600);
      setTimeout(() => falar(o, f2, 2400), 1300);
      b.espera = missao ? 3.8 : 4.6;
      b.depois = () => { o.giroAlvo = 0; b.carregando = false; proximo(b); };
    });
    return true;
  }

  function irCafe(b) {
    if (noCopa < 0 || b.aprox < 0) return false;
    const pontos = caminhoAte(b, noCopa);
    if (!pontos) return false;
    b.passeio = true;
    partir(b, pontos, () => {
      b.rumoAlvo = Math.PI / 2;
      falar(b, sortear(FALAS_CAFE), 2400);
      b.espera = 4 + Math.random() * 3;
      b.depois = () => proximo(b);
    });
    return true;
  }

  // Um agente passou tarefa (ou devolveu a resposta) pra outro: ele leva a pasta até a mesa.
  function conversa(de, para, motivo = 'tarefa') {
    const a = bonecos.get(de), o = bonecos.get(para);
    if (!a || !o || a === o) return;
    a.missoes.push({ o, motivo });
    if (a.emCasa && !a.fila.length) proximo(a);
    else if (a.passeio && !a.carregando) { a.espera = 0; a.depois = null; proximo(a); }
  }

  // De tempos em tempos alguém parado levanta pra tomar café ou dar um oi num colega.
  setInterval(() => {
    if (document.hidden || !mundo) return;
    const todos = [...bonecos.values()];
    if (todos.filter((b) => b.passeio).length >= MAX_PASSEANDO) return;
    const agora = performance.now();
    const livres = todos.filter((b) => b.status === 'parado' && b.emCasa && b.s >= 1 && !b.fila.length && !b.missoes.length && agora > b.proxPasseio && b.aprox >= 0);
    if (!livres.length) return;
    const b = sortear(livres);
    b.proxPasseio = agora + 45000 + Math.random() * 90000;
    const outros = todos.filter((o) => o !== b && o.emCasa && o.aprox >= 0);
    const foi = outros.length && Math.random() < 0.6 ? visitar(b, sortear(outros), sortear(FALAS_PAPO)) : false;
    if (!foi) irCafe(b);
  }, 1500);

  // Move o boneco um passo. Devolve true se algo mudou na tela.
  function andar(b, dt) {
    let mexeu = false;
    if (Math.abs(b.giro - b.giroAlvo) > 0.005) { b.giro += (b.giroAlvo - b.giro) * Math.min(1, dt * 6); mexeu = true; }
    if (b.fila.length) {
      mexeu = true;
      if (b.s > 0) b.s = Math.max(0, b.s - dt / 0.35);
      else {
        const alvo = b.fila[0];
        const p = b.grupo.position;
        const dx = alvo.x - p.x, dz = alvo.z - p.z, d = Math.hypot(dx, dz);
        const v = VELOCIDADE * dt * (b.pressa ? 1.35 : 1);
        if (d <= v) {
          p.x = alvo.x; p.z = alvo.z;
          b.fila.shift();
          if (!b.fila.length) { b.andando = false; const f = b.aoChegar; b.aoChegar = null; if (f) f(); }
        } else {
          p.x += (dx / d) * v; p.z += (dz / d) * v;
          b.rumoAlvo = Math.atan2(dx, dz);
          b.andando = true;
        }
        b.topo.set(p.x, 2.5, p.z);
      }
    } else if (b.espera > 0) {
      b.espera -= dt;
      if (b.espera <= 0) { b.espera = 0; const f = b.depois; b.depois = null; if (f) f(); }
    } else if (b.emCasa && b.s < 1) { b.s = Math.min(1, b.s + dt / 0.35); mexeu = true; }
    const dif = angulo(b.rumoAlvo - b.rumo);
    if (Math.abs(dif) > 0.002) { b.rumo += dif * Math.min(1, dt * 10); mexeu = true; }
    return mexeu;
  }

  // Pose: sentado (digitando se trabalha) ou em pé (andando, falando, segurando a pasta).
  function pose(b, t, dt) {
    const s = b.s;
    const pe = 1 - s;
    if (b.andando) b.passo += dt * 9 * (b.pressa ? 1.3 : 1);
    const balanco = b.andando ? Math.sin(b.passo) : 0;
    b.grupo.rotation.y = b.rumo + b.giro;
    b.grupo.position.y = b.andando ? Math.abs(Math.sin(b.passo)) * 0.035 : 0;
    b.pernas[0].rotation.x = (-Math.PI / 2) * s + balanco * 0.55 * pe;
    b.pernas[1].rotation.x = (-Math.PI / 2) * s - balanco * 0.55 * pe;
    let b0 = -1.15 * s - balanco * 0.5 * pe;
    let b1 = -1.15 * s + balanco * 0.5 * pe;
    if (b.carregando) b1 = -1.15 * s - 0.75 * pe;
    b.pasta.visible = b.carregando;
    b.cabeca.rotation.set(0, 0, 0);
    b.tronco.rotation.set(0, 0, 0);
    const sel = b.el.classList.contains('selecionado') ? 0.16 : 0;
    let anel = 0.62 + sel;
    const digitando = b.status === 'trabalhando' && b.emCasa && s > 0.99 && !b.fila.length;
    const f = t + b.semente;
    if (digitando) {
      b0 = -1.2 + Math.sin(f * 17) * 0.13;
      b1 = -1.2 + Math.sin(f * 17 + 2.1) * 0.13;
      b.cabeca.rotation.x = 0.12 + Math.sin(f * 2.2) * 0.05;
      b.cabeca.rotation.y = Math.sin(f * 0.9) * 0.18;
      b.tronco.rotation.x = 0.06 + Math.sin(f * 2.2) * 0.02;
      anel += (Math.sin(f * 4) + 1) * 0.06;
      b.tela.material = brilho(Math.sin(f * 9) > 0.6 ? 0xc8ecff : 0x9fd8ff);
    } else if (b.falando) {
      b.cabeca.rotation.x = Math.sin(f * 7) * 0.08;
      if (!b.carregando) b1 = -0.5 * pe - 1.15 * s + Math.sin(f * 5) * 0.2;
    }
    b.bracos[0].rotation.x = b0;
    b.bracos[1].rotation.x = b1;
    b.anel.scale.setScalar(anel);
  }

  function alguemAnimando() {
    for (const b of bonecos.values()) {
      if (b.status === 'trabalhando' || b.fila.length || b.espera > 0 || b.falando || (b.emCasa && b.s < 1)) return true;
      if (Math.abs(b.giro - b.giroAlvo) > 0.005 || Math.abs(angulo(b.rumoAlvo - b.rumo)) > 0.002) return true;
    }
    return false;
  }

  // Render sob demanda.
  function pedirRender() {
    if (raf || document.hidden) return;
    raf = requestAnimationFrame(quadro);
  }
  function quadro(t) {
    raf = 0;
    const animando = alguemAnimando();
    if (animando && t - ultimo < 1000 / FPS_MAX - 2) { pedirRender(); return; }
    const dt = Math.min(0.1, Math.max(0.001, (t - ultimo) / 1000));
    ultimo = t;
    for (const b of bonecos.values()) {
      if (andar(b, dt)) rotulosSujos = true;
      pose(b, t / 1000, dt);
    }
    renderer.render(cena, camera);
    quadrosFeitos++;
    if (rotulosSujos) posicionarRotulos();
    if (animando || alguemAnimando()) pedirRender();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else pedirRender();
  });

  // Câmera: enquadra a cena inteira e aplica zoom e deslocamento.
  function enquadrar() {
    if (!mundo) return;
    camera.updateMatrixWorld();
    const caixaMundo = new THREE.Box3().setFromObject(mundo);
    caixaMundo.max.y += 1.2;
    const min = new THREE.Vector2(Infinity, Infinity);
    const max = new THREE.Vector2(-Infinity, -Infinity);
    for (let i = 0; i < 8; i++) {
      const v = new THREE.Vector3(
        i & 1 ? caixaMundo.max.x : caixaMundo.min.x,
        i & 2 ? caixaMundo.max.y : caixaMundo.min.y,
        i & 4 ? caixaMundo.max.z : caixaMundo.min.z,
      ).applyMatrix4(camera.matrixWorldInverse);
      min.min(new THREE.Vector2(v.x, v.y));
      max.max(new THREE.Vector2(v.x, v.y));
    }
    ajuste.cx = (min.x + max.x) / 2;
    ajuste.cy = (min.y + max.y) / 2;
    ajuste.meiaL = ((max.x - min.x) / 2) * 1.0;
    ajuste.meiaA = ((max.y - min.y) / 2) * 1.02;
    projetar();
  }
  function projetar() {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    const aspecto = w / h;
    let meiaL = ajuste.meiaL;
    let meiaA = ajuste.meiaA;
    if (meiaL / meiaA > aspecto) meiaA = meiaL / aspecto; else meiaL = meiaA * aspecto;
    camera.left = ajuste.cx - meiaL + vista.px;
    camera.right = ajuste.cx + meiaL + vista.px;
    camera.top = ajuste.cy + meiaA + vista.py;
    camera.bottom = ajuste.cy - meiaA + vista.py;
    camera.zoom = vista.zoom;
    camera.updateProjectionMatrix();
    rotulosSujos = true;
    pedirRender();
  }

  const tmp = new THREE.Vector3();
  // Posiciona os rótulos: cada um fica em cima da cabeça ou na frente da mesa, o que estiver livre.
  // Quem está andando leva o rótulo junto (só em cima da cabeça).
  function posicionarRotulos() {
    rotulosSujos = false;
    const w = container.clientWidth;
    const h = container.clientHeight;
    const proj = (v) => { tmp.copy(v).project(camera); return [(tmp.x + 1) / 2 * w, (1 - tmp.y) / 2 * h]; };
    const lista = rotulos.map((r) => {
      if (!r.larg) { const c = r.el.classList.contains('compacto'); r.el.classList.remove('compacto'); r.larg = r.el.offsetWidth; r.alt = r.el.offsetHeight; if (c) r.el.classList.add('compacto'); }
      const [x, y] = proj(r.ancora);
      const c = r.el.classList;
      const fora = r.b && !r.b.emCasa;
      const prioridade = c.contains('selecionado') ? 3 : fora ? 2 : c.contains('trabalhando') || c.contains('na-fila') ? 1 : 0;
      return { r, x, y, prioridade, baixo: r.ancoraBaixo && !fora ? proj(r.ancoraBaixo) : null };
    }).sort((a, b) => b.prioridade - a.prioridade || b.y - a.y);
    const postos = [];
    const caixaDe = (x, y, emb, W, H) => (emb ? { l: x - W / 2, r: x + W / 2, t: y, b: y + H } : { l: x - W / 2, r: x + W / 2, t: y - H, b: y });
    const livre = (c) => !postos.some((o) => c.l < o.r + 4 && c.r > o.l - 4 && c.t < o.b + 3 && c.b > o.t - 3);
    for (const it of lista) {
      const W = it.r.larg;
      const H = it.r.alt;
      const opcoes = [{ x: it.x, y: it.y, emb: false }];
      if (it.baixo) opcoes.push({ x: it.baixo[0], y: it.baixo[1], emb: true });
      let esc = opcoes.find((o) => livre(caixaDe(o.x, o.y, o.emb, W, H)));
      // Não coube inteira: vira bolinha com as iniciais em cima da cabeça (nome completo ao passar o mouse).
      const compacto = !esc;
      if (compacto) esc = { x: it.x, y: it.y, emb: false };
      postos.push(compacto ? caixaDe(esc.x, esc.y, false, 34, H) : caixaDe(esc.x, esc.y, esc.emb, W, H));
      const el = it.r.el;
      el.classList.toggle('compacto', compacto);
      el.classList.toggle('embaixo', esc.emb);
      el.style.transform = 'translate(' + esc.x.toFixed(1) + 'px,' + esc.y.toFixed(1) + 'px) translate(-50%,' + (esc.emb ? '0' : '-100%') + ')';
      el.style.visibility = esc.x < -40 || esc.x > w + 40 || esc.y < -10 || esc.y > h + 60 ? 'hidden' : '';
      // Balão de fala: acima do rótulo quando ele está na cabeça.
      const b = it.r.b;
      if (b && !b.fala.hidden) {
        // Quem visita fala do lado esquerdo e quem está sentado responde do direito (não se cobrem).
        const sobe = esc.emb ? 8 : H + 12;
        const lado = b.emCasa ? 'translate(-15%,-100%)' : 'translate(-85%,-100%)';
        b.fala.classList.toggle('visita', !b.emCasa);
        b.fala.style.transform = 'translate(' + it.x.toFixed(1) + 'px,' + (it.y - sobe).toFixed(1) + 'px) ' + lado;
      }
    }
  }

  function redimensionar() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    projetar();
  }
  new ResizeObserver(redimensionar).observe(container);
  redimensionar();

  // Mouse: clicar, arrastar, roda pra zoom, duplo clique volta ao normal.
  const raio = new THREE.Raycaster();
  const ponteiro = new THREE.Vector2();
  let arrasto = null;
  function acertar(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    ponteiro.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    raio.setFromCamera(ponteiro, camera);
    const hit = raio.intersectObjects(alvos, false)[0];
    return hit ? hit.object.userData : null;
  }
  const tela = renderer.domElement;
  tela.addEventListener('pointerdown', (ev) => {
    arrasto = { x: ev.clientX, y: ev.clientY, px: vista.px, py: vista.py, moveu: false };
    tela.setPointerCapture(ev.pointerId);
  });
  tela.addEventListener('pointermove', (ev) => {
    if (arrasto) {
      const dx = ev.clientX - arrasto.x;
      const dy = ev.clientY - arrasto.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) arrasto.moveu = true;
      if (arrasto.moveu) {
        const escala = (camera.right - camera.left) / camera.zoom / (container.clientWidth || 1);
        vista.px = arrasto.px - dx * escala;
        vista.py = arrasto.py + dy * escala;
        tela.style.cursor = 'grabbing';
        projetar();
      }
      return;
    }
    const u = acertar(ev);
    tela.style.cursor = u ? 'pointer' : 'grab';
    for (const r of rotulos) r.el.classList.toggle('sobre', Boolean(u && u.agente && r.el.dataset.id === u.agente));
  });
  tela.addEventListener('pointerup', (ev) => {
    const a = arrasto;
    arrasto = null;
    tela.style.cursor = 'grab';
    if (a && !a.moveu) {
      const u = acertar(ev);
      if (u && u.agente) aoClicarAgente(u.agente);
    }
  });
  tela.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    vista.zoom = Math.min(3, Math.max(0.9, vista.zoom * (ev.deltaY > 0 ? 0.9 : 1.1)));
    if (vista.zoom <= 1) { vista.px = 0; vista.py = 0; }
    projetar();
  }, { passive: false });
  tela.addEventListener('dblclick', () => { vista.zoom = ZOOM_BASE; vista.px = 0; vista.py = 0; projetar(); });

  // Pra testar e pra ver a rede de caminhos no console.
  const depurar = { rede: () => rede, copa: () => noCopa, bonecos: () => [...bonecos.values()].map((b) => ({ id: b.id, aprox: b.aprox, emCasa: b.emCasa, fila: b.fila.length })) };
  return { montar, atualizar, selecionar, conversa, depurar, quadros: () => quadrosFeitos, selecionado: () => selecionado };
}
