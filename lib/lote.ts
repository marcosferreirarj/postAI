/**
 * Modo econômico (plano §4.5), puro. Só os itens da agenda: roteiro, rubrica e TTS em Flex; a imagem pelo lote noturno
 * (Batch) até o prazo de segurança. "Gerar agora", refação, renarração, respostas e painel ficam sempre no modo normal.
 */
import type { Autonomia } from './autonomia.ts';
import type { Item } from './tipos.ts';

// shortcut: desconto fixo de 50% sobre o preço normal do catálogo (Flex e Batch hoje); se o Google mudar, criar etapas `_flex`/`_lote` no catálogo.
export const DESCONTO = 0.5;
/** Itens por job (a entrada inline aceita até 20 MB; logo + print + prompt ficam bem abaixo; as fotos das lâminas são só texto). */
export const MAX_POR_JOB = 10;

/** Este item usa Flex nas etapas de texto e fala? */
export const economico = (i: Pick<Item, 'origem' | 'renarrar' | 'comentarioRefazer'>, cfg: Autonomia) => cfg.lote.ligado && i.origem === 'agenda' && !i.renarrar && !i.comentarioRefazer;

/** A imagem deste item espera o lote? Só com prazo no futuro e sem ter caído no modo normal. */
export const esperaLote = (i: Pick<Item, 'origem' | 'renarrar' | 'comentarioRefazer' | 'lotePrazo' | 'loteEstado'>, cfg: Autonomia, agora: Date) =>
  economico(i, cfg) && !!i.lotePrazo && Date.parse(i.lotePrazo) > agora.getTime() && i.loteEstado !== 'cancelado';

/** Prazo de segurança: hora de publicar − 6 h (antecedência do despacho) − margem. */
export const prazoLote = (quando: string, margemH: number) => new Date(Date.parse(quando) - (6 + margemH) * 3_600_000).toISOString();

/** Item parado esperando o lote: fora da seleção do pipeline, para não travar a fila. */
export const parado = (i: Pick<Item, 'loteEstado'>) => i.loteEstado === 'esperando' || i.loteEstado === 'enviado';

export type EstadoLote = 'rodando' | 'pronto' | 'falhou';

/** A documentação usa `JOB_STATE_*` e `BATCH_STATE_*`; aceita os dois. */
export function estadoDoLote(json: unknown): EstadoLote {
  const j = json as { metadata?: { state?: string }; state?: string; done?: boolean } | null;
  const s = String(j?.metadata?.state ?? j?.state ?? '').replace(/^(JOB|BATCH)_STATE_/, '');
  if (s === 'SUCCEEDED') return 'pronto';
  if (['FAILED', 'CANCELLED', 'EXPIRED'].includes(s)) return 'falhou';
  return 'rodando';
}

/** Respostas inline do job, por chave. Aceita `response.inlinedResponses(.inlinedResponses)` e `metadata.output`/`dest`. */
export function respostasDoLote(json: unknown): Map<string, { resposta: unknown; erro: string | null }> {
  const j = json as Record<string, any> | null;
  const caixa = j?.response ?? j?.metadata?.output ?? j?.dest ?? {};
  const bruto = caixa?.inlinedResponses?.inlinedResponses ?? caixa?.inlinedResponses ?? [];
  const m = new Map<string, { resposta: unknown; erro: string | null }>();
  for (const r of Array.isArray(bruto) ? bruto : []) {
    const chave = String(r?.metadata?.key ?? r?.key ?? '');
    if (chave) m.set(chave, { resposta: r?.response ?? null, erro: r?.error ? String(r.error.message ?? JSON.stringify(r.error)).slice(0, 300) : null });
  }
  return m;
}
