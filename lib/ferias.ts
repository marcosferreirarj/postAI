/**
 * Modo férias (plano §4.7), puro. As vagas das férias substituem as agendas no período; a previsão de custo sai por
 * competência (mês), e ativar fica bloqueado se algum mês não couber em 95% do teto.
 */
import { dataSp, instanteSp, somarDias } from './agenda.ts';
import { FAIXAS } from './metricas.ts';
import { ESTIMATIVA_POR_FORMATO, PAUSA, competencia } from './orcamento.ts';
import type { Agenda, Fila, Formato, Tema } from './tipos.ts';

export interface VagaFerias {
  fila: Fila;
  quando: string;
  chave: string;
}

export interface Ferias {
  id: string;
  ativo: boolean;
  inicio: string;
  fim: string;
  posts: number;
  videos: number;
  modo: 'A' | 'B';
  notaMinima: number;
  vagas: VagaFerias[];
  previsao: { porMes: Record<string, number> };
  criadoEm: string;
  encerrarEm: string | null;
  encerradoEm: string | null;
}

/** Versão B do texto: ≈ R$ 0,012 a mais por item quando ligada (plano §4.1). */
export const EXTRA_VERSAO_B = 0.012;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

export function validarFerias(f: Pick<Ferias, 'inicio' | 'fim' | 'posts' | 'videos' | 'modo' | 'notaMinima'>, hoje: string): string[] {
  const e: string[] = [];
  if (!DATA.test(f.inicio) || !DATA.test(f.fim)) e.push('Datas no formato AAAA-MM-DD.');
  else {
    if (f.fim < f.inicio) e.push('A data de fim vem antes do início.');
    if (f.inicio < hoje) e.push('O início não pode ser no passado.');
    if (somarDias(f.inicio, 60) < f.fim) e.push('Férias de no máximo 60 dias.');
  }
  if (!Number.isInteger(f.posts) || !Number.isInteger(f.videos) || f.posts < 0 || f.videos < 0 || f.posts + f.videos < 1 || f.posts + f.videos > 120) e.push('Entre 1 e 120 publicações no total.');
  if (!['A', 'B'].includes(f.modo)) e.push('Modo inválido.');
  if (!(f.notaMinima >= 7 && f.notaMinima <= 10)) e.push('Nota mínima de 7 a 10.');
  return e;
}

/** Horários das férias: os 2 melhores do público (grade dia × faixa), senão os das agendas, senão 12:00 e 18:00. */
export function horariosDeFerias(agendas: Pick<Agenda, 'fila' | 'horarios' | 'ativo'>[], grade?: number[][] | null): Record<Fila, string[]> {
  if (grade?.length) {
    const soma = FAIXAS.map((_, f) => grade.reduce((s, l) => s + (l[f] ?? 0), 0));
    const top = FAIXAS.map((h, f) => ({ h, v: soma[f]! })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 2).map((x) => `${String(x.h).padStart(2, '0')}:00`);
    if (top.length) return { post: top, video: top };
  }
  const de = (fila: Fila) => [...new Set(agendas.filter((a) => a.ativo && a.fila === fila).flatMap((a) => a.horarios))].sort();
  const post = de('post');
  const video = de('video');
  return { post: post.length ? post : ['12:00'], video: video.length ? video : ['18:00'] };
}

/** Distribui N posts e M vídeos por igual entre os dias do período (inclusive). */
export function distribuirVagas(inicio: string, fim: string, qtd: Record<Fila, number>, horarios: Record<Fila, string[]>): VagaFerias[] {
  const dias: string[] = [];
  for (let d = inicio; d <= fim; d = somarDias(d, 1)) dias.push(d);
  const vagas: VagaFerias[] = [];
  for (const fila of ['post', 'video'] as Fila[]) {
    const n = qtd[fila];
    for (let k = 0; k < n; k++) {
      const dia = dias[Math.floor((k * dias.length) / n)]!;
      const hora = horarios[fila][k % horarios[fila].length]!;
      vagas.push({ fila, quando: instanteSp(dia, hora).toISOString(), chave: `ferias_${fila}_${dia}_${hora.replace(':', '')}_${k}` });
    }
  }
  return vagas.sort((a, b) => a.quando.localeCompare(b.quando));
}

/** Estimativa por item da fila: o formato mais caro entre os temas ativos (conservador), + versão B se ligada. */
export function estimativaFila(temas: Pick<Tema, 'fila' | 'formatoPadrao' | 'ativo'>[], fila: Fila, duasVersoes: boolean): number {
  const formatos = temas.filter((t) => t.ativo && t.fila === fila).map((t) => t.formatoPadrao);
  const padrao: Formato = fila === 'post' ? 'carrossel' : 'reel_hibrido';
  return Math.max(...(formatos.length ? formatos : [padrao]).map((f) => ESTIMATIVA_POR_FORMATO[f])) + (duasVersoes ? EXTRA_VERSAO_B : 0);
}

/** Previsão por competência (o item reserva no mês em que é gerado ≈ o mês da vaga). */
export function previsaoPorMes(vagas: VagaFerias[], estimativa: Record<Fila, number>): Record<string, number> {
  const m: Record<string, number> = {};
  for (const v of vagas) {
    const c = competencia(new Date(v.quando));
    m[c] = Math.round(((m[c] ?? 0) + estimativa[v.fila]) * 1e4) / 1e4;
  }
  return m;
}

/** Meses em que o já comprometido + a previsão passa de 95% do teto. */
export const mesesQueNaoCabem = (porMes: Record<string, number>, comprometido: Record<string, number>, teto: number) =>
  Object.keys(porMes)
    .sort()
    .filter((c) => (comprometido[c] ?? 0) + porMes[c]! > teto * PAUSA + 1e-9);

/** Vagas das férias que o despacho cria agora (mesma regra das agendas: hora de publicar em (ate − janela, ate]). */
export const vagasDaLista = (lista: VagaFerias[], ate: Date, janelaMin: number) =>
  lista.filter((v) => {
    const t = Date.parse(v.quando);
    return t > ate.getTime() - janelaMin * 60_000 && t <= ate.getTime();
  });

/** Acabou: "Encerrar agora" ou o dia de hoje (SP) passou do fim. */
export const feriasTerminaram = (f: Pick<Ferias, 'ativo' | 'encerrarEm' | 'fim'>, agora: Date) => f.ativo && (!!f.encerrarEm || dataSp(agora) > f.fim);
