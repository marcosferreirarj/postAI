/** Comandos de aprovação pelo WhatsApp. Puro: o processador interpreta, o Worker só repassa. */

export type Comando =
  | { acao: 'aprovar'; codigo: number; motivo: ''; letra?: 'A' | 'B' }
  | { acao: 'refazer'; codigo: number; motivo: string }
  | { acao: 'vetar'; codigo: number; motivo: '' };

/** "A 123" aprova ("A 123 B" aprova com a versão B); "R 123 motivo" pede refação; "V 123" veta a aprovação automática. */
export function lerComando(texto: string): Comando | null {
  const m = /^\s*([arv])\s*(\d+)\s*(.*?)\s*$/i.exec(texto);
  if (!m) return null;
  const codigo = Number(m[2]);
  if (!Number.isSafeInteger(codigo) || codigo < 1) return null;
  const letra = m[1]!.toLowerCase();
  const resto = m[3] ?? '';
  if (letra === 'v') return resto ? null : { acao: 'vetar', codigo, motivo: '' };
  if (letra === 'r') return resto ? { acao: 'refazer', codigo, motivo: resto } : null;
  if (!resto) return { acao: 'aprovar', codigo, motivo: '' };
  return /^[ab]$/i.test(resto) ? { acao: 'aprovar', codigo, motivo: '', letra: resto.toUpperCase() as 'A' | 'B' } : null;
}

/** Dígitos de "5521…@s.whatsapp.net"; vazio para grupo, @lid e o resto. */
export function numeroDoJid(jid: string): string {
  const m = /^(\d+)@s\.whatsapp\.net$/.exec(jid);
  return m?.[1] ?? '';
}
