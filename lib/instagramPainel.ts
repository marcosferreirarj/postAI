/** Guarda a conta do Instagram da marca. Um perfil só pode estar em uma marca: `perfisIg/{igUserId}` diz em qual. */
import 'server-only';

import { PRINCIPAL } from '@/lib/clientes';
import type { Contexto } from '@/lib/contexto';
import { cifrar, decifrar } from '@/lib/cripto';
import { dbAdmin } from '@/lib/firebase/admin';
import { lerUsuarioIg } from '@/lib/perfil';
import type { Perfil } from '@/lib/tipos';

const OCUPADO = 'Este perfil do Instagram já está conectado em outra marca do postAI. Desconecte lá antes.';

/** Confere o token na Meta e devolve de quem é. */
export async function usuarioDoToken(token: string): Promise<{ ok: true; usuario: { igUserId: string; username: string } } | { ok: false; erro: string }> {
  try {
    const r = await fetch(`https://graph.instagram.com/v27.0/me?fields=user_id,username&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(15_000), cache: 'no-store' });
    const j = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
    const usuario = r.ok ? lerUsuarioIg(j) : null;
    return usuario ? { ok: true, usuario } : { ok: false, erro: `A Meta recusou o token: ${j?.error?.message ?? `HTTP ${r.status}`}` };
  } catch {
    return { ok: false, erro: 'A Meta recusou o token: sem resposta da Meta' };
  }
}

export async function gravarInstagram(c: Contexto, usuario: { igUserId: string; username: string }, token: string, expiraEmMs: number): Promise<string | null> {
  const chave = process.env.POSTAI_CHAVE_CRIPTO;
  if (!chave) return 'POSTAI_CHAVE_CRIPTO não configurada no servidor.';
  const g = dbAdmin();
  const dono = g.collection('perfisIg').doc(usuario.igUserId);
  const perfilRef = c.db.doc('config/perfil');
  const agora = new Date();
  return g.runTransaction(async (t) => {
    const [d, atual, principal] = await Promise.all([t.get(dono), t.get(perfilRef), c.marca.id === PRINCIPAL ? null : t.get(g.doc('config/perfil'))]);
    // A conta do canal dark pode ser de antes do índice: confere também no perfil dele.
    if ((d.exists && d.get('marca') !== c.marca.id) || (principal?.get('tokenCifrado') && principal.get('igUserId') === usuario.igUserId)) return OCUPADO;
    const antigo = atual.get('igUserId') as string | undefined;
    const doAntigo = antigo && antigo !== usuario.igUserId ? await t.get(g.collection('perfisIg').doc(antigo)) : null;
    if (doAntigo?.get('marca') === c.marca.id) t.delete(doAntigo.ref);
    t.set(dono, { marca: c.marca.id, usuario: usuario.username, em: agora.toISOString() });
    t.set(perfilRef, { ...usuario, tokenCifrado: cifrar(token, chave), tokenExpiraEm: new Date(agora.getTime() + expiraEmMs).toISOString(), tokenRenovadoEm: agora.toISOString() } satisfies Partial<Perfil>, { merge: true });
    return null;
  });
}

/** Conta e token da marca aberta, para ler e responder o Direct na hora. `null` = não conectada. */
export async function acessoInstagram(c: Contexto): Promise<{ igUserId: string; username: string; token: string } | null> {
  const chave = process.env.POSTAI_CHAVE_CRIPTO;
  const p = (await c.db.doc('config/perfil').get()).data() as Partial<Perfil> | undefined;
  return chave && p?.tokenCifrado ? { igUserId: String(p.igUserId ?? ''), username: p.username ?? '', token: decifrar(p.tokenCifrado, chave) } : null;
}

export async function soltarInstagram(c: Contexto): Promise<void> {
  const g = dbAdmin();
  const perfil = c.db.doc('config/perfil');
  await g.runTransaction(async (t) => {
    const id = (await t.get(perfil)).get('igUserId') as string | undefined;
    const dono = id ? await t.get(g.collection('perfisIg').doc(id)) : null;
    if (dono?.get('marca') === c.marca.id) t.delete(dono.ref);
    t.set(perfil, { tokenCifrado: '', tokenExpiraEm: null, tokenRenovadoEm: null }, { merge: true });
  });
}
