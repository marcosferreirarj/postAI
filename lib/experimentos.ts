/**
 * Experimentos A/B (plano §4.8), puro. Um por vez. O despacho alterna A e B equilibrando a contagem; o resultado usa as
 * métricas das primeiras 72 h de cada post (`metricas72h`) e o teste de permutação de `lib/estatistica.ts`.
 */
import { media, testePermutacao } from './estatistica.ts';
import { FORMATOS_DA_FILA, type Fila, type Formato, type Item, type NoItem } from './tipos.ts';

export type { NoItem };

export const VARIAVEIS = { horario: 'Horário', formato: 'Formato', gancho: 'Estilo de gancho', cta: 'Chamada para ação', hashtags: 'Hashtags' } as const;
export type Variavel = keyof typeof VARIAVEIS;
export const METRICAS = { salvamentos: 'salvamentos', alcance: 'alcance', engajamento: 'engajamento' } as const;
export type Metrica = keyof typeof METRICAS;
export type Variante = 'A' | 'B';
export const MIN_POR_VARIANTE = 5;
export const P_CONCLUSIVO = 0.1;

export interface Resultado {
  vencedor: Variante | null;
  diferencaPct: number | null;
  mediaA: number;
  mediaB: number;
  nA: number;
  nB: number;
  p: number;
  conclusivo: boolean;
  explicacao: string;
  aplicadoEm: string | null;
}

export interface Experimento {
  id: string;
  variavel: Variavel;
  fila: Fila;
  A: string;
  B: string;
  metrica: Metrica;
  duracao: { tipo: 'semanas' | 'publicacoes'; valor: number };
  janelaH: 72;
  estado: 'rodando' | 'concluido' | 'encerrado';
  inicio: string;
  fim: string | null;
  contagem: Record<Variante, number>;
  ultimoItemEm: string | null;
  resultado: Resultado | null;
}


const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validarExperimento(e: Pick<Experimento, 'variavel' | 'fila' | 'A' | 'B' | 'metrica' | 'duracao'>): string[] {
  const erros: string[] = [];
  if (!(e.variavel in VARIAVEIS)) erros.push('Variável inválida.');
  if (!(e.metrica in METRICAS)) erros.push('Métrica inválida.');
  if (!['post', 'video'].includes(e.fila)) erros.push('Fila inválida.');
  const a = String(e.A ?? '').trim();
  const b = String(e.B ?? '').trim();
  if (!a || !b) erros.push('Preencha A e B.');
  if (a && a === b) erros.push('A e B precisam ser diferentes.');
  if (e.variavel === 'horario' && ![a, b].every((x) => HHMM.test(x))) erros.push('Horário no formato HH:MM.');
  if (e.variavel === 'formato' && ![a, b].every((x) => (FORMATOS_DA_FILA[e.fila] as readonly string[]).includes(x))) erros.push('Os dois formatos precisam ser da mesma fila.');
  if (e.variavel === 'hashtags' && ![a, b].every((x) => /^\d+$/.test(x) && Number(x) <= 30)) erros.push('Hashtags: um número de 0 a 30.');
  if ((e.variavel === 'gancho' || e.variavel === 'cta') && [a, b].some((x) => x.length > 200)) erros.push('Texto de até 200 caracteres.');
  const { tipo, valor } = e.duracao ?? {};
  if (tipo === 'semanas' ? !(valor >= 1 && valor <= 12) : tipo === 'publicacoes' ? !(valor >= 4 && valor <= 60) : true) erros.push('Duração: 1 a 12 semanas ou 4 a 60 publicações.');
  return erros;
}

/** A variante com menos itens vai primeiro; empate → sorteio. */
export const escolherVariante = (c: Record<Variante, number>, rnd: () => number = Math.random): Variante => (c.A === c.B ? (rnd() < 0.5 ? 'A' : 'B') : c.A < c.B ? 'A' : 'B');

/** Marca do experimento no item novo. Horário: a variante sai da hora em que o post for publicado. */
export function noItem(e: Experimento, variante: Variante): NoItem {
  if (e.variavel === 'horario') return { id: e.id, variavel: e.variavel, variante: null, valor: `${e.A} × ${e.B}` };
  return { id: e.id, variavel: e.variavel, variante, valor: variante === 'A' ? e.A : e.B };
}

const horaSp = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(new Date(iso));

/** Variante de um post do experimento (horário: pela hora da publicação; outra hora fica fora). */
export function varianteDoItem(e: Pick<Experimento, 'variavel' | 'A' | 'B'>, i: Pick<Item, 'experimento' | 'publicadoEm'>): Variante | null {
  if (e.variavel !== 'horario') return i.experimento?.variante ?? null;
  if (!i.publicadoEm) return null;
  const h = horaSp(i.publicadoEm);
  return h === e.A.slice(0, 2) ? 'A' : h === e.B.slice(0, 2) ? 'B' : null;
}

export function valorMetrica(m: Record<string, number> | undefined, metrica: Metrica): number | null {
  if (!m) return null;
  if (metrica === 'alcance') return m.reach ?? null;
  if (metrica === 'salvamentos') return m.saved ?? null;
  return m.reach ? (m.total_interactions ?? 0) / m.reach : null;
}

const pctBr = (v: number) => `${Math.round(Math.abs(v) * 100)}%`;
const pBr = (p: number) => `${Math.max(1, Math.round(p * 100))}%`;

/** Resultado com explicação em linguagem leiga. Só entram posts com `metricas72h`. */
export function calcularResultado(e: Experimento, itens: Pick<Item, 'experimento' | 'publicadoEm' | 'metricas72h'>[]): Resultado {
  const val: Record<Variante, number[]> = { A: [], B: [] };
  for (const i of itens) {
    const v = varianteDoItem(e, i);
    const x = valorMetrica(i.metricas72h, e.metrica);
    if (v && x !== null) val[v].push(x);
  }
  const { p } = testePermutacao(val.A, val.B);
  const [mA, mB] = [media(val.A), media(val.B)];
  const nA = val.A.length;
  const nB = val.B.length;
  const vencedor: Variante | null = nA && nB && mA !== mB ? (mA > mB ? 'A' : 'B') : null;
  const perdedor = vencedor === 'A' ? mB : mA;
  const diferencaPct = vencedor && perdedor ? (Math.max(mA, mB) - perdedor) / perdedor : null;
  const conclusivo = !!vencedor && p < P_CONCLUSIVO && nA >= MIN_POR_VARIANTE && nB >= MIN_POR_VARIANTE;
  const nome = (v: Variante) => `${v} (${v === 'A' ? e.A : e.B})`;
  const quanto = diferencaPct !== null ? `${pctBr(diferencaPct)} melhor` : 'melhor';
  let explicacao: string;
  if (!nA || !nB) explicacao = `Ainda sem dados nas 72 h dos dois lados (A: ${nA}, B: ${nB}).`;
  else if (!vencedor) explicacao = `A e B empataram em ${METRICAS[e.metrica]} (${nA} × ${nB} posts).`;
  else if (nA < MIN_POR_VARIANTE || nB < MIN_POR_VARIANTE) explicacao = `Amostra pequena: ${nome(vencedor)} foi ${quanto} em ${METRICAS[e.metrica]}, mas pode ser sorte (${nA} × ${nB} posts; o mínimo é ${MIN_POR_VARIANTE} de cada).`;
  else
    explicacao = `${nome(vencedor)} foi ${quanto} em ${METRICAS[e.metrica]} (${nA} × ${nB} posts). Embaralhamos os resultados entre A e B milhares de vezes: em só ${pBr(p)} dos embaralhamentos a diferença foi tão grande quanto a real, ${conclusivo ? 'então é pouco provável que seja sorte.' : 'o que ainda pode ser sorte (precisa ficar abaixo de 10%).'}`;
  return { vencedor, diferencaPct, mediaA: mA, mediaB: mB, nA, nB, p, conclusivo, explicacao, aplicadoEm: null };
}

/** Acabou? Semanas: passou o prazo. Publicações: N posts medidos no total. */
export function terminou(e: Pick<Experimento, 'duracao' | 'inicio'>, medidos: number, agora: Date): boolean {
  return e.duracao.tipo === 'semanas' ? agora.getTime() >= Date.parse(e.inicio) + e.duracao.valor * 7 * 86_400_000 : medidos >= e.duracao.valor;
}

/** Linha para o roteiro ("o que funcionou"). */
export const textoAprendizado = (e: Experimento) =>
  e.resultado?.conclusivo && e.resultado.vencedor
    ? `${VARIAVEIS[e.variavel]} "${e.resultado.vencedor === 'A' ? e.A : e.B}": +${pctBr(e.resultado.diferencaPct ?? 0)} de ${METRICAS[e.metrica]} sobre "${e.resultado.vencedor === 'A' ? e.B : e.A}" (${e.resultado.nA} × ${e.resultado.nB} posts)`
    : null;

/** Formato do item: o do experimento de formato, se houver. */
export const formatoDoExperimento = (x: NoItem | null | undefined, padrao: Formato): Formato => (x?.variavel === 'formato' ? (x.valor as Formato) : padrao);

/** Corta as hashtags além de `n` (as primeiras ficam). */
export function limitarHashtags(legenda: string, n: number): string {
  let vistas = 0;
  return legenda
    .replace(/(^|\s)#[\p{L}\p{N}_]+/gu, (m) => (++vistas <= n ? m : ''))
    .replace(/[ \t]+$/gm, '')
    .trimEnd();
}
