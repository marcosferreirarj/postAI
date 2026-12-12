/**
 * Teste de permutação da diferença das médias (bicaudal). Não supõe distribuição normal e funciona com amostras
 * pequenas: exato (todas as divisões) quando nA + nB ≤ 12; senão 10.000 sorteios com semente fixa (resultado repetível).
 */

/** Gerador pseudoaleatório pequeno e determinístico (mulberry32). */
export function sorteador(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const media = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);

/** Combinações de `k` índices entre `n` (para o teste exato). */
function* combinacoes(n: number, k: number, inicio = 0, atual: number[] = []): Generator<number[]> {
  if (atual.length === k) {
    yield atual;
    return;
  }
  for (let i = inicio; i <= n - (k - atual.length); i++) yield* combinacoes(n, k, i + 1, [...atual, i]);
}

export function testePermutacao(a: number[], b: number[], o: { sorteios?: number; semente?: number } = {}): { p: number; diferenca: number; exato: boolean } {
  const diferenca = media(a) - media(b);
  if (!a.length || !b.length) return { p: 1, diferenca, exato: true };
  const todos = [...a, ...b];
  const soma = todos.reduce((x, y) => x + y, 0);
  const alvo = Math.abs(diferenca) - 1e-12;
  const dif = (somaA: number) => Math.abs(somaA / a.length - (soma - somaA) / b.length);
  if (todos.length <= 12) {
    let extremos = 0;
    let total = 0;
    for (const c of combinacoes(todos.length, a.length)) {
      total++;
      if (dif(c.reduce((s, i) => s + todos[i]!, 0)) >= alvo) extremos++;
    }
    return { p: extremos / total, diferenca, exato: true };
  }
  const n = o.sorteios ?? 10_000;
  const rnd = sorteador(o.semente ?? 42);
  const v = [...todos];
  let extremos = 0;
  for (let s = 0; s < n; s++) {
    // Embaralha só as primeiras nA posições (Fisher–Yates parcial).
    for (let i = 0; i < a.length; i++) {
      const j = i + Math.floor(rnd() * (v.length - i));
      [v[i], v[j]] = [v[j]!, v[i]!];
    }
    let somaA = 0;
    for (let i = 0; i < a.length; i++) somaA += v[i]!;
    if (dif(somaA) >= alvo) extremos++;
  }
  return { p: (extremos + 1) / (n + 1), diferenca, exato: false };
}
