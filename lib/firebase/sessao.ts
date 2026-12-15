/**
 * Quem está logado: decodifica o cookie no servidor. O que a pessoa pode ver (cliente, marca, admin) está em
 * lib/contexto.ts. Mesmo desenho de lib/firebase/serverAuth.ts do kina.
 */

import 'server-only';

import { cookies } from 'next/headers';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { authAdmin, initializationError } from '@/lib/firebase/admin';
import { COOKIE_BYPASS, bypassLocalValido, listaPermitida, loginValido } from '@/lib/acesso';

export const NOME_COOKIE_SESSAO = '__session';
export const DURACAO_SESSAO_MS = 5 * 24 * 60 * 60 * 1000;

/** E-mails do dono: entram no canal dark mesmo sem os documentos do SaaS. */
export const permitidos = () => listaPermitida(process.env.PAINEL_EMAILS);

export async function lerSessao(): Promise<DecodedIdToken | null> {
  if (initializationError) return null;
  const jar = await cookies();
  if (bypassLocalValido(process.env, jar.get(COOKIE_BYPASS)?.value)) {
    const email = permitidos()[0];
    // Teste local automatizado: age como o dono (primeiro e-mail da allowlist).
    if (email) return { uid: 'bypass-local', email, email_verified: true, firebase: { sign_in_provider: 'google.com' } } as unknown as DecodedIdToken;
  }
  const sessao = jar.get(NOME_COOKIE_SESSAO)?.value;
  if (!sessao) return null;
  try {
    // checkRevoked: sessão revogada perde o acesso na hora.
    const claims = await authAdmin().verifySessionCookie(sessao, true);
    return loginValido(claims) ? claims : null;
  } catch {
    return null;
  }
}

/** Troca o ID token pelo cookie HttpOnly. */
export async function abrirSessao(idToken: string): Promise<void> {
  const cookie = await authAdmin().createSessionCookie(idToken, { expiresIn: DURACAO_SESSAO_MS });
  (await cookies()).set(NOME_COOKIE_SESSAO, cookie, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: DURACAO_SESSAO_MS / 1000 });
}
