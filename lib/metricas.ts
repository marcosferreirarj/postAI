/** Cálculo da tela de Métricas: funções puras sobre o que a tarefa `insights` gravou. */
import type { Formato } from './tipos.ts';

export type Periodo = 7 | 30;

/** Documento `insightsConta/atual`, regravado pela tarefa `insights` uma vez por dia. */
export interface Conta {
  coletadoEm: string;
  /** Alcance da conta por dia de São Paulo (últimos 30 dias). */
  alcanceDia: Record<string, number>;
  /** Seguidores novos por dia; ausente quando a Meta não entrega (conta com menos de 100 seguidores). */
  seguidoresDia?: Record<string, number>;
  /** 168 posições (dia da semana × 24 + hora de São Paulo): média de seguidores online. */
  online?: number[];
  /** Alcance único (não soma de dias) das janelas que terminam hoje e das anteriores de mesmo tamanho. */
  alcanceJanela: Partial<Record<'7' | '7ant' | '30' | '30ant', number>>;
}

export interface PostMetrica {
  id: string;
  formato: Formato;
  legenda: string;
  publicadoEm: string;
  metricas: Record<string, number>;
  custo: number;
  tema?: string;
  codigo?: number;
  remixDe?: string | null;
  metricas72h?: Record<string, number>;
}

const DIA_MS = 86_400_000;
const DN = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const FAIXAS = [6, 9, 12, 15, 18, 21];

export const diaSp = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);
const soma = (ps: PostMetrica[], m: string) => ps.reduce((s, p) => s + (p.metricas[m] ?? 0), 0);
const razao = (a: number, b: number) => (b > 0 ? a / b : null);
/** Interações ÷ alcance somados: post de alcance pequeno não pesa igual a um grande. */
export const engajamento = (ps: PostMetrica[]) => razao(soma(ps, 'total_interactions'), soma(ps, 'reach'));

export function kpis(posts: PostMetrica[], conta: Conta | null, p: Periodo, agora = new Date()) {
  const ini = new Date(agora.getTime() - p * DIA_MS).toISOString();
  const iniAnt = new Date(agora.getTime() - 2 * p * DIA_MS).toISOString();
  const atual = posts.filter((x) => x.publicadoEm >= ini);
  const ant = posts.filter((x) => x.publicadoEm >= iniAnt && x.publicadoEm < ini);
  const alcance = conta?.alcanceJanela[`${p}`] ?? null;
  const alcanceAnt = conta?.alcanceJanela[`${p}ant`] ?? null;
  const diasDoPeriodo = new Set(Array.from({ length: p }, (_, k) => diaSp(new Date(agora.getTime() - k * DIA_MS))));
  const seguidores = conta?.seguidoresDia
    ? Object.entries(conta.seguidoresDia).reduce((s, [d, v]) => s + (diasDoPeriodo.has(d) ? v : 0), 0)
    : null;
  const custo = atual.reduce((s, x) => s + x.custo, 0);
  return {
    posts: atual,
    alcance,
    alcanceVar: alcance !== null && alcanceAnt ? alcance / alcanceAnt - 1 : null,
    engajamento: engajamento(atual),
    engajamentoAnt: engajamento(ant),
    salvos: soma(atual, 'saved'),
    salvosAnt: ant.length ? soma(ant, 'saved') : null,
    seguidores,
    custoPorSeguidor: seguidores ? custo / seguidores : null,
  };
}

/** Um ponto por dia de São Paulo, do mais antigo a hoje; dia sem dado vale 0. */
export function serieAlcance(conta: Pick<Conta, 'alcanceDia'>, p: Periodo, agora = new Date()) {
  return Array.from({ length: p }, (_, k) => {
    const dia = diaSp(new Date(agora.getTime() - (p - 1 - k) * DIA_MS));
    return { dia, valor: conta.alcanceDia[dia] ?? 0 };
  });
}

/** [dia da semana][faixa de 3 h em FAIXAS], de 0 a 1 (1 = faixa com mais seguidores online). */
export function gradeHorarios(online: number[]): number[][] {
  const g = DN.map((_, d) => FAIXAS.map((h) => [0, 1, 2].reduce((s, k) => s + (online[d * 24 + h + k] ?? 0), 0)));
  const max = Math.max(...g.flat());
  return max > 0 ? g.map((l) => l.map((v) => v / max)) : g;
}

export function melhoresHorarios(grade: number[][], n = 3): string[] {
  return grade
    .flatMap((l, d) => l.map((v, f) => ({ v, rotulo: `${DN[d]} ${FAIXAS[f]}h` })))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v)
    .slice(0, n)
    .map((x) => x.rotulo);
}

/** Formatos (com 2+ posts) cujo engajamento difere 20% ou mais do perfil, do melhor ao pior. */
export function aprendizados(posts: PostMetrica[]): { formato: Formato; razao: number }[] {
  const geral = engajamento(posts);
  if (!geral) return [];
  const porFormato = new Map<Formato, PostMetrica[]>();
  for (const p of posts) porFormato.set(p.formato, [...(porFormato.get(p.formato) ?? []), p]);
  return [...porFormato]
    .filter(([, ps]) => ps.length >= 2)
    .map(([formato, ps]) => ({ formato, razao: (engajamento(ps) ?? 0) / geral }))
    .filter((x) => x.razao >= 1.2 || x.razao <= 0.8)
    .sort((a, b) => b.razao - a.razao);
}

/** Soma os custos registrados por item e por etapa (migração e itens sem `custoTotal`). */
export function somarCustos(custos: { item: string; etapa: string; custo: number }[]): Map<string, { total: number; porEtapa: Record<string, number> }> {
  const m = new Map<string, { total: number; porEtapa: Record<string, number> }>();
  for (const c of custos) {
    const x = m.get(c.item) ?? { total: 0, porEtapa: {} };
    x.total += c.custo;
    x.porEtapa[c.etapa] = (x.porEtapa[c.etapa] ?? 0) + c.custo;
    m.set(c.item, x);
  }
  return m;
}

export interface CustoPorResultado {
  custo: number;
  /** R$ por mil contas alcançadas; `null` sem alcance. */
  porMil: number | null;
  porSalvamento: number | null;
  porInteracao: number | null;
  porSeguidor: number | null;
}

/** Soma dos custos ÷ soma dos resultados (nunca a média das razões). Sem resultado: `null`, sem dividir por zero. */
export function custoPorResultado(ps: PostMetrica[]): CustoPorResultado {
  const custo = ps.reduce((s, p) => s + p.custo, 0);
  const alcance = soma(ps, 'reach');
  return {
    custo,
    porMil: alcance > 0 ? (custo / alcance) * 1000 : null,
    porSalvamento: razao(custo, soma(ps, 'saved')),
    porInteracao: razao(custo, soma(ps, 'total_interactions')),
    porSeguidor: razao(custo, soma(ps, 'follows')),
  };
}

/** Custo por resultado agrupado (formato, tema…), do menor custo por mil ao maior; sem alcance vai para o fim. */
export function custoPorGrupo(ps: PostMetrica[], chave: (p: PostMetrica) => string): { grupo: string; n: number; r: CustoPorResultado }[] {
  const g = new Map<string, PostMetrica[]>();
  for (const p of ps) g.set(chave(p), [...(g.get(chave(p)) ?? []), p]);
  return [...g]
    .map(([grupo, xs]) => ({ grupo, n: xs.length, r: custoPorResultado(xs) }))
    .sort((a, b) => (a.r.porMil ?? Infinity) - (b.r.porMil ?? Infinity));
}
