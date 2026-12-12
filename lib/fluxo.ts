/** Transições de status que o painel e o WhatsApp podem pedir. Puro. */

import type { Status } from './tipos.ts';

export type AcaoAprovacao = 'aprovar' | 'refazer';

/** Ao aprovar: no próximo horário livre da agenda (padrão), agora, ou numa data escolhida. */
export type ModoAprovacao = 'proximo' | 'agora' | 'data';
export const MODOS_APROVACAO: readonly ModoAprovacao[] = ['proximo', 'agora', 'data'];

/** Só item em PENDENTE_APROVACAO aceita decisão; devolve o status novo ou `null`. */
export function decidir(status: Status, acao: AcaoAprovacao): Status | null {
  if (status !== 'PENDENTE_APROVACAO') return null;
  return acao === 'aprovar' ? 'APROVADO' : 'REFAZER';
}

/**
 * Para onde vai o item aprovado. APROVADO = publicar já; AGENDADO com data = publica na hora;
 * AGENDADO sem data (`null`) = aprovado esperando horário (nenhuma agenda livre).
 */
export function destinoAprovado(
  modo: ModoAprovacao,
  quando: string | null,
  vagaLivre: string | null,
  agora: Date,
): { status: 'APROVADO' } | { status: 'AGENDADO'; agendadoPara: string | null } | { erro: string } {
  if (modo === 'agora') return { status: 'APROVADO' };
  if (modo === 'proximo') return { status: 'AGENDADO', agendadoPara: vagaLivre };
  const t = quando ? Date.parse(quando) : NaN;
  if (!Number.isFinite(t)) return { erro: 'Escolha a data e a hora.' };
  if (t <= agora.getTime()) return { erro: 'Essa data e hora já passaram.' };
  return { status: 'AGENDADO', agendadoPara: new Date(t).toISOString() };
}

/** Aprovado que ainda não começou a publicar: dá para reagendar ou voltar para a fila. */
export const aprovadoMovel = (status: Status) => status === 'AGENDADO' || status === 'APROVADO';
