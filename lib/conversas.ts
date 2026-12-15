/** Direct do Instagram lido na hora, na própria Meta: nada do que as pessoas escrevem é guardado no postAI. Puro. */

export interface Conversa {
  id: string;
  com: string;
  atualizada: string;
}
export interface Mensagem {
  id: string;
  em: string;
  minha: boolean;
  de: string;
  deId: string;
  texto: string;
}
export interface Eu {
  igUserId: string;
  username: string;
}

type Pessoa = { id?: string; username?: string };
const souEu = (p: Pessoa | undefined, eu: Eu) => p?.username === eu.username || String(p?.id ?? '') === eu.igUserId;
const lista = (x: unknown) => ((x as { data?: Record<string, unknown>[] } | undefined)?.data ?? []) as Record<string, unknown>[];
/** A Meta documenta `updated_time` em segundos e `created_time` em ISO: aceita os dois. */
const iso = (v: unknown) => {
  const d = new Date(typeof v === 'number' || /^\d+$/.test(String(v)) ? Number(v) * 1000 : String(v));
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
};

export const lerConversas = (json: unknown, eu: Eu): Conversa[] =>
  lista(json).map((c) => ({ id: String(c.id), com: (lista(c.participants) as Pessoa[]).find((p) => !souEu(p, eu))?.username ?? 'conta do Instagram', atualizada: iso(c.updated_time) }));

/** Da mais antiga para a mais nova. Mídia, reação e figurinha vêm sem texto. */
export const lerMensagens = (json: unknown, eu: Eu): Mensagem[] =>
  lista((json as { messages?: unknown }).messages)
    .map((m) => {
      const de = m.from as Pessoa | undefined;
      return { id: String(m.id), em: iso(m.created_time), minha: souEu(de, eu), de: de?.username ?? '', deId: String(de?.id ?? ''), texto: String(m.message ?? '') };
    })
    .sort((a, b) => a.em.localeCompare(b.em));

const JANELA_MS = 24 * 3_600_000;
/** A Meta só deixa responder até 24 horas depois da última mensagem da pessoa. Devolve até quando, e para quem. */
export function janela(mensagens: Mensagem[], agora = Date.now()): { para: string; ate: string } | null {
  const ultima = mensagens.filter((m) => !m.minha && m.deId).at(-1);
  if (!ultima) return null;
  const ate = Date.parse(ultima.em) + JANELA_MS;
  return ate > agora ? { para: ultima.deId, ate: new Date(ate).toISOString() } : null;
}
