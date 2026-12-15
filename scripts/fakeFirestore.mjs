// Firestore em memória para testar as transações (só o que o código usa). Transação: lê o estado de antes e
// aplica as gravações no fim, como o Firestore; sem concorrência real.

let auto = 0;
const copia = (x) => (x === undefined ? undefined : structuredClone(x));

class Snap {
  constructor(ref, dados) {
    this.ref = ref;
    this.id = ref.id;
    this.exists = dados !== undefined;
    this._d = dados;
  }
  data() {
    return copia(this._d);
  }
  get(campo) {
    return copia(this._d?.[campo]);
  }
}

class Ref {
  constructor(db, caminho) {
    this.db = db;
    this.path = caminho;
    this.id = caminho.split('/').at(-1);
  }
  collection(nome) {
    return new Consulta(this.db, `${this.path}/${nome}`);
  }
  async get() {
    this.db.docsLidos++;
    return new Snap(this, copia(this.db.docs.get(this.path)));
  }
  async set(d, o) {
    this.db._set(this.path, d, o);
  }
  async update(d) {
    this.db._update(this.path, d);
  }
  async create(d) {
    this.db._create(this.path, d);
  }
  async delete() {
    this.db.docs.delete(this.path);
  }
}

const campo = (d, c) => c.split('.').reduce((x, k) => x?.[k], d);
const OPS = {
  '==': (a, b) => a === b,
  '<': (a, b) => a !== undefined && a !== null && a < b,
  '<=': (a, b) => a !== undefined && a !== null && a <= b,
  '>=': (a, b) => a !== undefined && a !== null && a >= b,
  in: (a, b) => b.includes(a),
};

class Consulta {
  constructor(db, colecao, filtros = [], lim = Infinity, ordem = null, grupo = false) {
    Object.assign(this, { db, colecao, filtros, lim, ordem, grupo });
  }
  doc(id = `auto${++auto}`) {
    return new Ref(this.db, `${this.colecao}/${id}`);
  }
  async add(d) {
    const r = this.doc();
    await r.set(d);
    return r;
  }
  where(campo, op, valor) {
    return new Consulta(this.db, this.colecao, [...this.filtros, [campo, op, valor]], this.lim, this.ordem, this.grupo);
  }
  limit(n) {
    return new Consulta(this.db, this.colecao, this.filtros, n, this.ordem, this.grupo);
  }
  orderBy(campo, dir = 'asc') {
    return new Consulta(this.db, this.colecao, this.filtros, this.lim, [campo, dir], this.grupo);
  }
  async get() {
    this.db.leituras++;
    let docs = [...this.db.docs.entries()]
      .filter(([p]) => (this.grupo ? p.split('/').at(-2) === this.colecao : p.startsWith(`${this.colecao}/`) && p.split('/').length === this.colecao.split('/').length + 1))
      .filter(([, d]) => this.filtros.every(([c, op, v]) => OPS[op](campo(d, c), v)))
      .map(([p, d]) => new Snap(new Ref(this.db, p), copia(d)));
    if (this.ordem) {
      const [c, dir] = this.ordem;
      docs.sort((a, b) => (a.get(c) < b.get(c) ? -1 : a.get(c) > b.get(c) ? 1 : 0) * (dir === 'desc' ? -1 : 1));
    }
    docs = docs.slice(0, this.lim);
    this.db.docsLidos += Math.max(1, docs.length);
    return { docs, empty: !docs.length, size: docs.length };
  }
  count() {
    return {
      get: async () => {
        const count = (await this.get()).size;
        return { data: () => ({ count }) };
      },
    };
  }
}

export class FakeFirestore {
  docs = new Map();
  leituras = 0;
  /** Leituras cobradas pelo Firestore: 1 por documento, no mínimo 1 por consulta. */
  docsLidos = 0;
  settings() {}
  collection(nome) {
    return new Consulta(this, nome);
  }
  collectionGroup(nome) {
    return new Consulta(this, nome, [], Infinity, null, true);
  }
  doc(caminho) {
    return new Ref(this, caminho);
  }
  /** Lê um documento direto (para os asserts). */
  ler(caminho) {
    return copia(this.docs.get(caminho));
  }
  /** Lista os documentos de uma coleção (para os asserts). */
  lista(colecao) {
    return [...this.docs.entries()].filter(([p]) => p.startsWith(`${colecao}/`)).map(([p, d]) => ({ id: p.split('/').at(-1), ...copia(d) }));
  }
  _set(p, d, o) {
    this.docs.set(p, o?.merge ? { ...this.docs.get(p), ...copia(d) } : copia(d));
  }
  _update(p, d) {
    if (!this.docs.has(p)) throw new Error(`NOT_FOUND: ${p}`);
    this.docs.set(p, { ...this.docs.get(p), ...copia(d) });
  }
  _create(p, d) {
    if (this.docs.has(p)) throw new Error(`ALREADY_EXISTS: ${p}`);
    this.docs.set(p, copia(d));
  }
  batch() {
    const gravacoes = [];
    const b = {
      set: (r, d, o) => (gravacoes.push(() => this._set(r.path, d, o)), b),
      update: (r, d) => (gravacoes.push(() => this._update(r.path, d)), b),
      delete: (r) => (gravacoes.push(() => this.docs.delete(r.path)), b),
      commit: async () => gravacoes.forEach((g) => g()),
    };
    return b;
  }
  async recursiveDelete(ref) {
    for (const p of [...this.docs.keys()]) if (p === ref.path || p.startsWith(`${ref.path}/`)) this.docs.delete(p);
  }
  async getAll(...refs) {
    return Promise.all(refs.map((r) => r.get()));
  }
  async runTransaction(fn) {
    const gravacoes = [];
    const t = {
      get: (alvo) => alvo.get(),
      set: (r, d, o) => (gravacoes.push(() => this._set(r.path, d, o)), t),
      update: (r, d) => (gravacoes.push(() => this._update(r.path, d)), t),
      create: (r, d) => (gravacoes.push(() => this._create(r.path, d)), t),
      delete: (r) => (gravacoes.push(() => this.docs.delete(r.path)), t),
    };
    const r = await fn(t);
    for (const g of gravacoes) g();
    return r;
  }
}
