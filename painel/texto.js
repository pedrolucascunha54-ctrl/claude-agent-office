// Texto seguro: escapa tudo primeiro e só depois aplica a formatação mínima (igual ao chat.html).
export function escapar(t) {
  return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function inline(t) {
  return t
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    // imagem criada pelo Gemini: mostra no chat (só caminho do próprio escritório)
    .replace(/(^|[\s(])(\/api\/criativos\/[\w-]+\.(?:png|jpg|webp))/g, '$1<a class="criativo" href="$2" target="_blank" rel="noopener"><img src="$2" alt="Imagem criada" loading="lazy"></a>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
}

export function markdown(texto) {
  const blocos = [];
  const t = escapar(texto).replace(/```[\w-]*\n?([\s\S]*?)```/g, (_, codigo) => {
    blocos.push(codigo.replace(/\n$/, ''));
    return '\u0000' + (blocos.length - 1) + '\u0000';
  });
  const saida = [];
  let lista = null;
  const fecharLista = () => { if (lista) { saida.push('</' + lista + '>'); lista = null; } };
  for (const linha of t.split('\n')) {
    const ul = linha.match(/^\s*[-*]\s+(.*)/);
    const ol = linha.match(/^\s*\d+[.)]\s+(.*)/);
    if (ul || ol) {
      const tipo = ul ? 'ul' : 'ol';
      if (lista !== tipo) { fecharLista(); saida.push('<' + tipo + '>'); lista = tipo; }
      saida.push('<li>' + inline((ul || ol)[1]) + '</li>');
      continue;
    }
    fecharLista();
    const h = linha.match(/^#{1,6}\s+(.*)/);
    if (h) saida.push('<h3>' + inline(h[1]) + '</h3>');
    else if (linha.trim() !== '') saida.push('<p>' + inline(linha) + '</p>');
  }
  fecharLista();
  return saida.join('').replace(/\u0000(\d+)\u0000/g, (_, i) =>
    '<pre><button class="copiar" type="button">Copiar</button><code>' + blocos[i] + '</code></pre>');
}

export function hora(iso) {
  try { return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); } catch { return ''; }
}

export function iniciais(nome) {
  const p = String(nome).split(/\s+/).filter((x) => x.length > 2 || /^[A-Z]/.test(x));
  return ((p[0] || '?')[0] + (p[1] ? p[1][0] : (p[0] || '')[1] || '')).toUpperCase();
}
