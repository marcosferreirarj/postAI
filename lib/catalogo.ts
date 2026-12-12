/**
 * Catálogo de preços com vigência por data, e o custo de uma chamada a partir
 * do `usageMetadata`. Puro: o painel mostra, o Worker cobra.
 */

export interface PrecoModelo {
  id?: string;
  modelo: string;
  etapa: string;
  /** R$ por 1 milhão de tokens de entrada (texto ou áudio/vídeo de entrada). */
  entradaPorMilhao: number;
  /** R$ por 1 milhão de tokens de saída (texto, áudio ou vídeo). */
  saidaPorMilhao: number;
  /** R$ por unidade (imagem). */
  porUnidade: number;
  /** AAAA-MM-DD, inclusive. */
  validoDe: string;
  /** AAAA-MM-DD, inclusive; `null` = sem fim. */
  validoAte: string | null;
}

/** O preço que vale para `modelo` + `etapa` no dia (AAAA-MM-DD). `null` se nenhum. */
export function precoVigente(catalogo: PrecoModelo[], modelo: string, etapa: string, dia: string): PrecoModelo | null {
  return (
    catalogo.find(
      (p) => p.modelo === modelo && p.etapa === etapa && p.validoDe <= dia && (p.validoAte === null || dia <= p.validoAte),
    ) ?? null
  );
}

export interface Uso {
  tokensEntrada?: number;
  tokensSaida?: number;
  unidades?: number;
}

export function custoDoUso(preco: PrecoModelo, uso: Uso): number {
  return (
    ((uso.tokensEntrada ?? 0) * preco.entradaPorMilhao) / 1e6 +
    ((uso.tokensSaida ?? 0) * preco.saidaPorMilhao) / 1e6 +
    (uso.unidades ?? 0) * preco.porUnidade
  );
}

/**
 * Reais por dólar: comercial de 10/12/2026 (R$ 5,7816) + IOF de 3,5% do cartão internacional.
 * O Google cobra em US$; tudo no projeto (catálogo, estimativas, teto, custos) é gravado em R$.
 * Quando o câmbio mudar, edite os preços em "Preços por modelo" no painel.
 */
export const COTACAO = 5.98;
/** Preço oficial em US$ → R$, com 4 casas. */
export const brl = (usd: number) => Math.round(usd * COTACAO * 1e4) / 1e4;

const ATE_2026 = { validoDe: '2026-12-01', validoAte: '2026-12-31' };
const DESDE_2027 = { validoDe: '2027-01-01', validoAte: null };

/**
 * Preços oficiais em US$ conferidos em 10/12/2026 (ver o plano, seção FinOps), convertidos por `brl`. Conferir de novo
 * antes de semear: os modelos mudaram muito em 2026.
 */
export const CATALOGO_PADRAO: PrecoModelo[] = [
  ...(['roteiro', 'legenda', 'rubrica'] as const).flatMap((etapa) => [
    { modelo: 'gemini-3.8-flash', etapa, entradaPorMilhao: brl(0.75), saidaPorMilhao: brl(3.75), porUnidade: 0, ...ATE_2026 },
    { modelo: 'gemini-3.8-flash', etapa, entradaPorMilhao: brl(1.5), saidaPorMilhao: brl(7.5), porUnidade: 0, ...DESDE_2027 },
  ]),
  { modelo: 'gemini-nano-banana-2.1', etapa: 'imagem_1k', entradaPorMilhao: 0, saidaPorMilhao: 0, porUnidade: brl(0.0336), validoDe: '2026-12-01', validoAte: null },
  { modelo: 'gemini-nano-banana-2.1', etapa: 'imagem_2k', entradaPorMilhao: 0, saidaPorMilhao: 0, porUnidade: brl(0.0504), validoDe: '2026-12-01', validoAte: null },
  { modelo: 'gemini-3.8-flash-tts', etapa: 'tts', entradaPorMilhao: brl(0.5), saidaPorMilhao: brl(9), porUnidade: 0, ...ATE_2026 },
  { modelo: 'gemini-3.8-flash-tts', etapa: 'tts', entradaPorMilhao: brl(1), saidaPorMilhao: brl(18), porUnidade: 0, ...DESDE_2027 },
  { modelo: 'gemini-omni-1.2-flash', etapa: 'video', entradaPorMilhao: 0, saidaPorMilhao: brl(12), porUnidade: 0, validoDe: '2026-12-01', validoAte: null },
];
