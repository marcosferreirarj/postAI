/**
 * A autorização de verdade do painel: decodifica o cookie no servidor e
 * confere a allowlist. Mesmo desenho de lib/firebase/serverAuth.ts do kina.
 */

import 'server-only';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { authAdmin, initializationError } from '@/lib/firebase/admin';
import { COOKIE_BYPASS, bypassLocalValido, listaPermitida, podeEntrar } from '@/lib/acesso';

export const NOME_COOKIE_SESSAO = '__session';
export const DURACAO_SESSAO_MS = 5 * 24 * 60 * 60 * 1000;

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
    return podeEntrar(claims, permitidos()) ? claims : null;
  } catch {
    return null;
  }
}

/** Primeira linha de toda página e Server Action do painel. */
export async function exigirSessao(): Promise<DecodedIdToken> {
  const claims = await lerSessao();
  if (!claims) redirect('/login');
  return claims;
}
