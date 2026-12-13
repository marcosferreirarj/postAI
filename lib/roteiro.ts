/** Regras de duração do roteiro narrado. Puro. */

/** ~2,7 palavras por segundo de narração em português. */
export const orcamentoDePalavras = (duracaoS: number): number => Math.round(2.7 * duracaoS);

/**
 * Fator do `atempo` do FFmpeg para caber no alvo: até o alvo, 1; até 15% acima,
 * acelera na razão; acima disso, null (o roteiro precisa ser reescrito mais curto).
 */
export function fatorAtempo(duracaoAudioS: number, alvoS: number): number | null {
  if (duracaoAudioS <= alvoS) return 1;
  if (duracaoAudioS <= alvoS * 1.15) return duracaoAudioS / alvoS;
  return null;
}

/** Sem acento, caixa nem pontuação. */
export const normal = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** A narração termina com a frase fixa da marca; se a IA esqueceu, ela entra no fim. */
export function garantirAssinatura(roteiro: string, assinatura?: string): string {
  const a = assinatura?.trim();
  if (!a || normal(roteiro).endsWith(normal(a))) return roteiro;
  const r = roteiro.trim();
  return `${r}${/[.!?]$/.test(r) ? '' : '.'} ${a}`;
}
