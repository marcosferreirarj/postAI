/** Duas versões de texto (A/B): regras puras de escolha, cópia e narração. */
import type { Letra, Versao } from './tipos.ts';
export type { Letra, Versao };

/** Acima disso as duas legendas contam como a mesma versão (trigramas de caracteres, Jaccard). */
export const SIMILARIDADE_MAX = 0.6;

const trigramas = (s: string) => {
  const t = ` ${s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const r = new Set<string>();
  for (let i = 0; i + 3 <= t.length; i++) r.add(t.slice(i, i + 3));
  return r;
};

export function similaridade(a: string, b: string): number {
  const x = trigramas(a);
  const y = trigramas(b);
  if (!x.size && !y.size) return 1;
  let comum = 0;
  for (const g of x) if (y.has(g)) comum++;
  return comum / (x.size + y.size - comum);
}

/** A de maior nota (empate fica com a A). */
export const melhorVersao = (vs: Versao[]): Versao => vs.reduce((m, v) => ((v.nota ?? -1) > (m.nota ?? -1) ? v : m));

/** O que o TTS fala: o gancho da versão narrada antes do roteiro (o roteiro vem sem a abertura quando há versões). */
export function textoNarracao(item: { roteiro: string; versoes?: Versao[]; versaoEscolhida?: { letra: Letra } | null }): { texto: string; letra: Letra | null } {
  if (!item.versoes?.length) return { texto: item.roteiro, letra: null };
  const letra = item.versaoEscolhida?.letra ?? 'A';
  const v = item.versoes.find((x) => x.letra === letra) ?? item.versoes[0]!;
  return { texto: `${v.gancho.trim()} ${item.roteiro.trim()}`, letra: v.letra };
}
