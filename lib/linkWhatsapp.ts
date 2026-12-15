/** Link do WhatsApp da marca (`links/{slug}`): `/w/<slug>` na bio e `/w/<slug>/<post>` para saber qual post trouxe. Puro. */

export interface LinkWhatsapp {
  slug: string;
  telefone: string;
  mensagem: string;
}

export const MAX_MENSAGEM_LINK = 300;

export function validarLink(l: LinkWhatsapp): { ok: true; link: LinkWhatsapp } | { ok: false; erro: string } {
  const slug = l.slug.trim().toLowerCase();
  const telefone = l.telefone.replace(/\D/g, '');
  const mensagem = l.mensagem.trim();
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/.test(slug)) return { ok: false, erro: 'Endereço: de 3 a 40 letras sem acento, números ou hífen.' };
  if (telefone.length < 12 || telefone.length > 13) return { ok: false, erro: 'WhatsApp com DDI e DDD: 12 ou 13 dígitos (ex.: 5521999998888).' };
  if (mensagem.length > MAX_MENSAGEM_LINK) return { ok: false, erro: `Mensagem com até ${MAX_MENSAGEM_LINK} letras.` };
  return { ok: true, link: { slug, telefone, mensagem } };
}

export const destinoWhatsapp = (l: Pick<LinkWhatsapp, 'telefone' | 'mensagem'>) => `https://wa.me/${l.telefone}${l.mensagem ? `?text=${encodeURIComponent(l.mensagem)}` : ''}`;

/** Prévia de link, buscador e monitor não são cliques de gente. */
export const ehRobo = (userAgent: string | null): boolean => !userAgent || /bot|crawl|spider|preview|facebookexternalhit|whatsapp\/|slack|telegram|curl|wget|python|headless|monitor/i.test(userAgent);
