/** Hashtags da legenda: as do fim do texto viram etiquetas na aprovação. Puro. */

export const MAX_LEGENDA_IG = 2200;

/** Separa o bloco final de hashtags (linhas ou fim de linha só com #tags) do texto. */
export function separarHashtags(legenda: string): { texto: string; tags: string[] } {
  const m = legenda.match(/(?:\s*#[\p{L}\p{N}_]+)+\s*$/u);
  if (!m) return { texto: legenda.trimEnd(), tags: [] };
  return { texto: legenda.slice(0, m.index).trimEnd(), tags: [...m[0].matchAll(/#([\p{L}\p{N}_]+)/gu)].map((x) => x[1]!) };
}

/** Texto + etiquetas (sem repetir), com as hashtags numa linha no fim. */
export function juntarHashtags(texto: string, tags: string[]): string {
  const unicas = [...new Set(tags.map((t) => t.replace(/[#\s]/g, '')).filter(Boolean))];
  return unicas.length ? `${texto.trimEnd()}\n\n${unicas.map((t) => `#${t}`).join(' ')}` : texto.trimEnd();
}
