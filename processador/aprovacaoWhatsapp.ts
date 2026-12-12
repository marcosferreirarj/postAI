/** Regra pura da aprovação pelo WhatsApp: quem pode mandar e o que a mensagem pede. */

import { lerComando, numeroDoJid, type Comando } from '../lib/whatsappComando.ts';

/** Igualdade de números com DDI; no Brasil aceita o JID antigo sem o nono dígito do celular. */
export function mesmoNumero(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const semNove = (n: string) => (/^55\d{2}9\d{8}$/.test(n) ? n.slice(0, 4) + n.slice(5) : n);
  return semNove(a) === semNove(b);
}

export type Entrada = { tipo: 'ignorar' } | { tipo: 'invalido' } | { tipo: 'comando'; comando: Comando };

export function interpretarEntrada(entrada: { jid: string; texto: string }, numeroPermitido: string): Entrada {
  if (!mesmoNumero(numeroDoJid(entrada.jid), numeroPermitido)) return { tipo: 'ignorar' };
  const comando = lerComando(entrada.texto);
  return comando ? { tipo: 'comando', comando } : { tipo: 'invalido' };
}
