// Fila do escritório: no máximo `max` agentes rodando ao mesmo tempo e só 1 tarefa por agente.
class Fila {
  constructor(max, aoMudar = () => {}) {
    this.max = max;
    this.aoMudar = aoMudar;
    this.rodando = new Set();
    this.pendentes = [];
  }

  estado(id) {
    if (this.rodando.has(id)) return 'trabalhando';
    if (this.pendentes.some((p) => p.id === id)) return 'na fila';
    return 'parado';
  }

  pedir(id, tarefa) {
    return new Promise((resolve, reject) => {
      this.pendentes.push({ id, tarefa, resolve, reject });
      this.aoMudar(id, this.estado(id));
      this.bombear();
    });
  }

  cancelar(id) {
    const fora = this.pendentes.filter((p) => p.id === id);
    this.pendentes = this.pendentes.filter((p) => p.id !== id);
    fora.forEach((p) => p.reject(new Error('cancelado')));
    if (fora.length) this.aoMudar(id, this.estado(id));
    return fora.length;
  }

  bombear() {
    for (let i = 0; i < this.pendentes.length && this.rodando.size < this.max; ) {
      const p = this.pendentes[i];
      if (this.rodando.has(p.id)) { i++; continue; }
      this.pendentes.splice(i, 1);
      this.rodando.add(p.id);
      this.aoMudar(p.id, 'trabalhando');
      Promise.resolve()
        .then(p.tarefa)
        .then(p.resolve, p.reject)
        .finally(() => {
          this.rodando.delete(p.id);
          this.aoMudar(p.id, this.estado(p.id));
          this.bombear();
        });
    }
  }
}

module.exports = { Fila };
