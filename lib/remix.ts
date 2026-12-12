/**
 * Remix dos campeões (plano §4.2), puro. Campeão = publicado há ≥ `idadeMinDias`, nos últimos 90 dias, no top 20% e
 * com ≥ 1,2 × a mediana pelo critério, com pelo menos 5 publicações na base. O remix é um item novo (mídia gerada de
 * novo) com a legenda do original proibida.
 */
import type { Autonomia } from './autonomia.ts';
import { DURACAO_ALVO } from './pipeline.ts';
import { FORMATOS_DA_FILA, itemNovo, type Fila, type Formato, type Item } from './tipos.ts';
import { similaridade } from './versoes.ts';

export const BASE_MINIMA = 5;
export const MAX_REMIX_POR_ORIGINAL = 2;
/** Acima disso a legenda do remix é cópia do original: a rubrica manda reescrever. */
export const SIMILARIDADE_REMIX = 0.5;
const JANELA_DIAS = 90;

export type Criterio = Autonomia['remix']['criterio'];
export interface Campeao {
  item: Item;
  pontos: number;
}

/** Pontos pelo critério (maior = melhor); null sem a métrica. */
export function pontuacao(i: Pick<Item, 'metricas' | 'custoTotal'>, criterio: Criterio): number | null {
  const m = i.metricas ?? {};
  const alcance = m.reach ?? 0;
  if (criterio === 'alcance') return alcance || null;
  if (criterio === 'salvamentos') return alcance ? ((m.saved ?? 0) / alcance) * 1000 : null;
  if (criterio === 'engajamento') return alcance ? (m.total_interactions ?? 0) / alcance : null;
  // Custo por resultado: menos R$ por salvamento é melhor; pontua salvamentos por real.
  return i.custoTotal && m.saved ? m.saved / i.custoTotal : null;
}

const mediana = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** Campeões do melhor para o pior. `base` < 5 → lista vazia e o painel explica. */
/** `rodando` = ids dos experimentos em curso: os posts deles ficam fora do remix até acabar. */
export function campeoes(itens: Item[], cfg: Autonomia['remix'], agora: Date, rodando: string[] = []): { base: number; campeoes: Campeao[] } {
  const ate = agora.getTime() - cfg.idadeMinDias * 86_400_000;
  const desde = agora.getTime() - JANELA_DIAS * 86_400_000;
  const base = itens
    .filter((i) => i.status === 'PUBLICADO' && i.publicadoEm && !(i.experimento && rodando.includes(i.experimento.id)))
    .filter((i) => {
      const t = Date.parse(i.publicadoEm!);
      return t <= ate && t >= desde;
    })
    .map((item) => ({ item, pontos: pontuacao(item, cfg.criterio) }))
    .filter((c): c is Campeao => c.pontos !== null);
  if (base.length < BASE_MINIMA) return { base: base.length, campeoes: [] };
  const corte = mediana(base.map((c) => c.pontos)) * 1.2;
  const topo = Math.max(1, Math.ceil(base.length * 0.2));
  return { base: base.length, campeoes: base.sort((a, b) => b.pontos - a.pontos).slice(0, topo).filter((c) => c.pontos >= corte) };
}

/** No máximo 2 remixes por original e 1 a cada `intervaloMinDias`. `remixes` = itens com `remixDe` = original. */
export function podeRemixar(remixes: Pick<Item, 'criadoEm'>[], intervaloMinDias: number, agora: Date): { ok: true } | { ok: false; motivo: string } {
  if (remixes.length >= MAX_REMIX_POR_ORIGINAL) return { ok: false, motivo: `já tem ${MAX_REMIX_POR_ORIGINAL} remixes` };
  const ultimo = Math.max(0, ...remixes.map((r) => Date.parse(r.criadoEm)));
  const libera = ultimo + intervaloMinDias * 86_400_000;
  if (libera > agora.getTime()) return { ok: false, motivo: `remixado há menos de ${intervaloMinDias} dias` };
  return { ok: true };
}

export const copiaDoOriginal = (legenda: string, base: string | undefined) => !!base && similaridade(legenda, base) > SIMILARIDADE_REMIX;

/** Briefing do remix: o ângulo que funcionou, com a legenda original como proibida. */
export function briefingRemix(o: Pick<Item, 'roteiro' | 'legenda' | 'briefing'>): string {
  return [
    `REMIX de um post que foi muito bem. Ângulo que funcionou: ${o.roteiro.slice(0, 1200)}`,
    'Escreva texto novo, com outro gancho e outras frases. Não repita frases da legenda original abaixo (ela é proibida):',
    `«${o.legenda.slice(0, 1500)}»`,
    o.briefing ? `Briefing do tema: ${o.briefing}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Item RASCUNHO do remix. O formato pode mudar (carrossel → Reel); a fila segue o formato. Arquivos nunca são copiados. */
export function itemRemix(o: Item, b: { codigo: number; formato?: Formato; origem: Item['origem']; instante: string }): Omit<Item, 'id'> {
  const formato = b.formato ?? o.formato;
  const fila: Fila = FORMATOS_DA_FILA.post.includes(formato) ? 'post' : 'video';
  const destinos = fila === 'video' ? (o.destinos ?? ['instagram']) : ['instagram' as const];
  return {
    ...itemNovo({ codigo: b.codigo, fila, formato, status: 'RASCUNHO', origem: b.origem, instante: b.instante, temaId: o.temaId, tema: o.tema, briefing: briefingRemix(o), destinos, prints: o.prints ?? [] }),
    duracaoAlvo: DURACAO_ALVO[formato],
    remixDe: o.id,
    remixBase: o.legenda,
  };
}
