'use server';

/** Direct: responder uma conversa e as regras "comente QUERO" (quem envia por comentário é o processador). */

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { lerLink } from '@/lib/contaPainel';
import { exigirAcao, type Contexto } from '@/lib/contexto';
import { acessoInstagram } from '@/lib/instagramPainel';
import { MAX_REGRAS, validarRegra, type RegraDm } from '@/lib/regrasDm';
import { enviarMensagem } from '@/processador/instagram';

type R = { ok: true; msg?: string } | { ok: false; erro: string };

const REGRAS = '/conversas?aba=regras';

/** Muda a lista numa transação e diz ao processador se ainda há regra ligada. */
async function mudarRegras(c: Contexto, muda: (l: RegraDm[]) => RegraDm[] | string): Promise<string | null> {
  const ref = c.db.doc('config/regrasDm');
  return c.db.runTransaction(async (t) => {
    const nova = muda(((await t.get(ref)).get('lista') as RegraDm[] | undefined) ?? []);
    if (typeof nova === 'string') return nova;
    t.set(ref, { lista: nova });
    t.set(c.db.doc('sistema/comentarios'), { regras: nova.some((r) => r.ativa) }, { merge: true });
    return null;
  });
}

export async function criarRegra(f: FormData): Promise<void> {
  const c = await exigirAcao('conversas');
  const t = (k: string) => String(f.get(k) ?? '');
  const falhar = (e: string): never => redirect(`${REGRAS}&erro=${encodeURIComponent(e)}`);
  const v = validarRegra({ palavras: t('palavras'), item: t('item'), texto: t('texto'), link: f.get('link') === 'on' });
  if (!v.ok) return falhar(v.erro);
  if (v.regra.link && !(await lerLink(c)).link) return falhar('Crie antes o link do WhatsApp em Configurações › WhatsApp, ou desmarque a opção do link.');
  const erro = await mudarRegras(c, (l) => (l.length >= MAX_REGRAS ? `São até ${MAX_REGRAS} regras. Apague uma antes.` : [...l, { ...v.regra, id: crypto.randomUUID().slice(0, 8), ativa: true, desde: new Date().toISOString() }]));
  if (erro) falhar(erro);
  redirect(`${REGRAS}&msg=${encodeURIComponent('Regra ligada. Vale para os comentários a partir de agora.')}`);
}

export async function ligarRegra({ id, ativa }: { id: string; ativa: boolean }): Promise<R> {
  const c = await exigirAcao('conversas');
  await mudarRegras(c, (l) => l.map((r) => (r.id === id ? { ...r, ativa: ativa === true, desde: ativa ? new Date().toISOString() : r.desde } : r)));
  revalidatePath('/conversas');
  return { ok: true, msg: ativa ? 'Regra ligada. Vale para os comentários a partir de agora.' : 'Regra desligada.' };
}

export async function apagarRegra(id: string): Promise<R> {
  const c = await exigirAcao('conversas');
  await mudarRegras(c, (l) => l.filter((r) => r.id !== id));
  revalidatePath('/conversas');
  return { ok: true, msg: 'Regra apagada.' };
}

/** Resposta no Direct. A Meta recusa fora das 24 horas: a mensagem dela volta para a tela. */
export async function responderConversa({ para, texto }: { para: string; texto: string }): Promise<R> {
  const c = await exigirAcao('conversas');
  const t = String(texto).trim();
  if (!t || new TextEncoder().encode(t).length > 1000) return { ok: false, erro: 'Escreva a mensagem, com até 1.000 letras.' };
  if (!/^\d{5,30}$/.test(String(para))) return { ok: false, erro: 'Conversa inválida.' };
  const a = await acessoInstagram(c);
  if (!a) return { ok: false, erro: 'Conecte o Instagram em Configurações.' };
  const r = await enviarMensagem(a.igUserId, a.token, { id: String(para) }, t);
  if (!r.ok) return r;
  revalidatePath('/conversas');
  return { ok: true, msg: 'Mensagem enviada.' };
}
