/**
 * "Comente QUERO": quem comenta a palavra recebe uma mensagem no Direct. Regras da marca em `config/regrasDm`. A Meta
 * aceita uma mensagem por comentário, em até 7 dias. Puro.
 */

export interface RegraDm {
  id: string;
  palavras: string[];
  /** Código do post, ou `null` = todos. */
  item: string | null;
  texto: string;
  /** Põe no fim o link do WhatsApp com o código do post: é o que conta qual post trouxe a conversa. */
  link: boolean;
  ativa: boolean;
  /** Só vale para comentários depois disto: ligar a regra não manda mensagem para quem comentou antes. */
  desde: string;
}

export const MAX_REGRAS = 20;
export const MAX_TEXTO_DM = 600;
/** A Meta recusa texto com mais de 1.000 bytes. */
const MAX_BYTES = 1000;
/** Espaço para o link (`https://…/w/<40>/<9>`). */
const BYTES_LINK = 140;

const normal = (s: string) => ` ${s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
const bytes = (s: string) => new TextEncoder().encode(s).length;

export function validarRegra(d: { palavras: string; item: string; texto: string; link: boolean }): { ok: true; regra: Omit<RegraDm, 'id' | 'ativa' | 'desde'> } | { ok: false; erro: string } {
  const palavras = [...new Set(d.palavras.split(/[,;\n]/).map((p) => p.trim()).filter(Boolean))];
  if (!palavras.length || palavras.length > 10) return { ok: false, erro: 'Informe de 1 a 10 palavras, separadas por vírgula.' };
  if (palavras.some((p) => normal(p).trim().length < 2 || p.length > 40)) return { ok: false, erro: 'Cada palavra precisa ter de 2 a 40 letras ou números.' };
  const texto = d.texto.trim();
  if (!texto || texto.length > MAX_TEXTO_DM || bytes(texto) + (d.link ? BYTES_LINK : 0) > MAX_BYTES) return { ok: false, erro: `Escreva a mensagem, com até ${MAX_TEXTO_DM} letras.` };
  if (d.item && !/^\d{1,9}$/.test(d.item)) return { ok: false, erro: 'Post inválido.' };
  return { ok: true, regra: { palavras, item: d.item || null, texto, link: d.link } };
}

/** A regra que vale para o comentário: palavra inteira, sem ligar para acento; a do post vence a de todos. */
export function acharRegra(regras: RegraDm[], c: { texto: string; item: string; em: string }): RegraDm | null {
  const t = normal(c.texto);
  const servem = regras.filter((r) => r.ativa && c.em >= r.desde && (!r.item || r.item === c.item) && r.palavras.some((p) => t.includes(normal(p))));
  return servem.find((r) => r.item) ?? servem[0] ?? null;
}
