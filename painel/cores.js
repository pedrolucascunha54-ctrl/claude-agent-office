// Cores fixas do escritório: setores, agentes e modelos.
export const SETORES = {
  'Recepção': '#ff8a4d', 'Conteúdo': '#ff7a90', 'Tráfego': '#3ecf8e', 'Automação': '#5aa9ff',
  'Sites e Google': '#22d3ee', 'Comercial': '#fb923c', 'Escritório': '#b48cff', 'AURA': '#e879f9',
};

const AGENTES = {
  chefe: '#f0501e', assistente: '#5aa9ff', secretario: '#b48cff', 'editor-video': '#ff7a90', 'gestor-anuncios': '#3ecf8e',
};
const EXTRAS = ['#22d3ee', '#fb923c', '#e879f9', '#a3e635', '#f472b6', '#60a5fa', '#facc15'];

function hash(t) { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }

export const corAgente = (id) => AGENTES[id] || EXTRAS[hash(id) % EXTRAS.length];
export const corSetor = (nome) => SETORES[nome] || '#94a3b8';

export const MODELOS = {
  haiku: { nome: 'Haiku', cor: '#7dd3fc' },
  sonnet: { nome: 'Sonnet', cor: '#fbbf24' },
  opus: { nome: 'Opus', cor: '#c084fc' },
};
export const modelo = (m) => MODELOS[m] || { nome: m || '?', cor: '#94a3b8' };

export const STATUS = {
  parado: { nome: 'Parado', cor: '#6b7280' },
  'na fila': { nome: 'Na fila', cor: '#f5b83d' },
  trabalhando: { nome: 'Trabalhando', cor: '#3ecf8e' },
};
export const status = (s) => STATUS[s] || STATUS.parado;
