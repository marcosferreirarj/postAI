/**
 * Budget Guard — a decisão, sem banco. Quem a aplica numa transação sobre `custosMes/{competencia}` é o processador
 * (`processador/custos.ts`) e, para o gasto do painel e o "Tentar de novo", `lib/gastos.ts`.
 */

import { brl } from './catalogo.ts';
import type { Formato } from './tipos.ts';

/** Documento `config/orcamento`, editado no painel (Custos). */
export interface ConfigOrcamento {
  /** Teto mensal em R$. */
  teto: number;
  /** Percentuais do teto que avisam no WhatsApp (subconjunto de ALERTAS_PERCENTUAIS). */
  alertas: number[];
}

/** A geração nova pausa (recusa reserva) quando gasto real + reservas + estimativa passam de 95% do teto. */
export const PAUSA = 0.95;
/** Alertas do gasto real que o painel liga e desliga. O de 100% (passou do teto) sempre vale. */
export const ALERTAS_PERCENTUAIS = [50, 80, 95] as const;
export const ALERTA_TETO = 100;
export const ORCAMENTO_PADRAO: ConfigOrcamento = { teto: brl(10), alertas: [...ALERTAS_PERCENTUAIS] };

/** Valida o que vem do painel. */
export function validarOrcamento(teto: number, alertas: number[]): { ok: true; config: ConfigOrcamento } | { ok: false; erro: string } {
  if (!Number.isFinite(teto) || teto < 1 || teto > 6000) return { ok: false, erro: 'Teto mensal entre R$ 1 e R$ 6.000.' };
  return { ok: true, config: { teto: Math.round(teto * 100) / 100, alertas: ALERTAS_PERCENTUAIS.filter((p) => alertas.includes(p)) } };
}

/**
 * Estimativa por item em R$, com o preço de 2027 (ver o plano, "Custo estimado por item").
 * shortcut: valores fixos do plano; trocar pela soma do catálogo × uso médio real depois das primeiras semanas.
 */
export const ESTIMATIVA_POR_FORMATO: Record<Formato, number> = {
  imagem: brl(0.12),
  // Capa 2K + 4 fotos 1K, uma por lâmina.
  carrossel: brl(0.12) + 4 * brl(0.0336),
  reel_hibrido: brl(0.49),
  reel_omni: brl(1.11),
};

/** Capa 9:16 da IA (1 imagem 2K do nano-banana), somada à reserva do item que a pede. */
export const ESTIMATIVA_CAPA = brl(0.0504);
/** Referências do molde do vídeo: 2 imagens 2K (personagem; personagem no cenário). */
export const ESTIMATIVA_REFERENCIAS = 2 * ESTIMATIVA_CAPA;
/** Renarrar um Reel ao trocar de versão: TTS de novo (o clipe do Omni é reaproveitado). */
export const ESTIMATIVA_RENARRAR = 0.05;

/** O que se reserva para gerar o item: estimativa do formato + capa da IA, se pedida. */
export const estimativaItem = (i: { formato: Formato; capaIa?: boolean }) => ESTIMATIVA_POR_FORMATO[i.formato] + (i.capaIa ? ESTIMATIVA_CAPA : 0);

/** Status em que a geração terminou: o custo do item já está completo. */
const GERADO = ['PENDENTE_APROVACAO', 'APROVADO', 'PUBLICANDO', 'PUBLICADO'];

/** Custo médio real por formato (R$) e quantos itens entraram na média. Só itens com a geração terminada. */
export function mediaPorFormato(
  custos: { item: string; custo: number }[],
  itens: { id: string; formato: Formato; status: string }[],
): Partial<Record<Formato, { media: number; itens: number }>> {
  const porItem = new Map<string, number>();
  for (const c of custos) porItem.set(c.item, (porItem.get(c.item) ?? 0) + c.custo);
  const soma: Partial<Record<Formato, { total: number; n: number }>> = {};
  for (const i of itens) {
    if (!GERADO.includes(i.status) || !porItem.has(i.id)) continue;
    const s = (soma[i.formato] ??= { total: 0, n: 0 });
    s.total += porItem.get(i.id)!;
    s.n++;
  }
  return Object.fromEntries(Object.entries(soma).map(([f, s]) => [f, { media: s.total / s.n, itens: s.n }]));
}

export interface MesDeCusto {
  /** Custo real acumulado no mês, R$. */
  real: number;
  /** Reservas abertas (estimadas e ainda não baixadas), R$. */
  reservado: number;
  /** Percentuais de alerta já enviados neste mês. */
  alertasEnviados: number[];
  /** Filas com item esperando que não cabe no orçamento agora (recalculado a cada rodada do pipeline). */
  pausadas?: string[];
  /** Gasto avulso por categoria no mês, R$ (`respostas` = comentários; `painel` = ações do painel). */
  categorias?: Record<string, number>;
  /** Quanto o modo econômico (Flex e lote) economizou no mês, R$: preço normal − preço pago. */
  economiaLote?: number;
}

export const MES_VAZIO: MesDeCusto = { real: 0, reservado: 0, alertasEnviados: [] };

export type DecisaoReserva =
  | { ok: true; mes: MesDeCusto }
  | { ok: false; motivo: string; comprometido: number };

/** "12,34": valor em reais com vírgula, sem o símbolo. */
export const reais = (n: number) => (Math.round(n * 100) / 100).toFixed(2).replace('.', ',');

/** Aceita a reserva se real + reservas + estimativa não passar de 95% do teto. */
/** Parte do sublimite de respostas ainda não gasta: fica fora do alcance da geração. `null` = sem sublimite. */
export const separadoRespostas = (mes: MesDeCusto, sublimite: number | null): number => (sublimite === null ? 0 : Math.max(0, sublimite - (mes.categorias?.respostas ?? 0)));

/**
 * Reserva da geração: limite = 95% do teto − o que sobra do sublimite de respostas (plano §4.3). As respostas reservam
 * com `sublimite` null (só o limite geral; o sublimite delas é conferido em `podeResponderSozinho`).
 */
export function reservar(mes: MesDeCusto, estimativa: number, teto = ORCAMENTO_PADRAO.teto, sublimite: number | null = null): DecisaoReserva {
  if (!(estimativa > 0)) return { ok: false, motivo: 'Estimativa inválida.', comprometido: mes.real + mes.reservado };
  const comprometido = mes.real + mes.reservado + estimativa;
  const separado = separadoRespostas(mes, sublimite);
  const limite = teto * PAUSA - separado;
  if (comprometido > limite + 1e-9) {
    return {
      ok: false,
      motivo: `Orçamento: R$ ${reais(comprometido)} passaria do limite de R$ ${reais(limite)} (95% do teto${separado ? ` menos R$ ${reais(separado)} guardados para respostas` : ''}).`,
      comprometido,
    };
  }
  return { ok: true, mes: { ...mes, reservado: mes.reservado + estimativa } };
}

/** Fim de uma etapa: baixa a reserva (nunca abaixo de zero) e soma o custo real. */
export function baixar(mes: MesDeCusto, reservaBaixada: number, custoReal: number): MesDeCusto {
  return { ...mes, real: mes.real + custoReal, reservado: Math.max(0, mes.reservado - reservaBaixada) };
}

/** Alertas ligados (+ o de 100%) que o gasto real já cruzou e ainda não foram enviados. */
export function alertasPendentes(mes: MesDeCusto, cfg: ConfigOrcamento = ORCAMENTO_PADRAO): number[] {
  const percentual = (mes.real / cfg.teto) * 100;
  const ligados = [...new Set([...cfg.alertas, ALERTA_TETO])].sort((a, b) => a - b);
  return ligados.filter((p) => percentual >= p && !mes.alertasEnviados.includes(p));
}

/** Texto do alerta de `p`% do teto. */
export function textoAlerta(p: number, real: number, teto: number): string {
  if (p >= ALERTA_TETO) return `O gasto do mês passou do teto: R$ ${reais(real)} de R$ ${reais(teto)}. Nada novo começa a gerar até a virada do mês ou até você aumentar o teto.`;
  const pausa = p >= PAUSA * 100 ? ' A geração nova pausa quando gasto + reservas passam de 95%.' : '';
  return `O gasto do mês chegou a ${p}% do teto (R$ ${reais(real)} de R$ ${reais(teto)}).${pausa}`;
}

/**
 * Qual item começa a gerar: o mais antigo que cabe no orçamento. Um Reel caro que não cabe não trava os posts.
 * `pausadas` = filas com item esperando e nenhum que caiba (o painel mostra; volta sozinho quando couber).
 */
export function escolherCandidato<T extends { fila: string; formato: Formato; capaIa?: boolean; atualizadoEm: string }>(
  candidatos: T[],
  mes: MesDeCusto,
  teto: number,
): { proximo: T | null; pausadas: string[] } {
  const cabem = candidatos.filter((i) => reservar(mes, estimativaItem(i), teto).ok);
  const pausadas = [...new Set(candidatos.map((i) => i.fila))].filter((f) => !cabem.some((i) => i.fila === f)).sort();
  const proximo = [...cabem].sort((a, b) => a.atualizadoEm.localeCompare(b.atualizadoEm))[0] ?? null;
  return { proximo, pausadas };
}

/** "AAAA-MM" no fuso de São Paulo. */
export function competencia(instante: Date): string {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).formatToParts(instante);
  const valor = (t: string) => partes.find((p) => p.type === t)?.value ?? '';
  return `${valor('year')}-${valor('month')}`;
}
