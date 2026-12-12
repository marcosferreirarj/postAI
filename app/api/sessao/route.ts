/** Troca o ID token do Google (cliente) pelo cookie de sessão HttpOnly. DELETE = sair. */

import { NextResponse } from 'next/server';
import { authAdmin, initializationError } from '@/lib/firebase/admin';
import { DURACAO_SESSAO_MS, NOME_COOKIE_SESSAO, permitidos } from '@/lib/firebase/sessao';
import { podeEntrar } from '@/lib/acesso';

export async function POST(req: Request) {
  if (initializationError) {
    return NextResponse.json({ erro: `Firebase Admin: ${initializationError}` }, { status: 500 });
  }
  const { token } = (await req.json().catch(() => ({}))) as { token?: unknown };
  if (typeof token !== 'string' || !token) {
    return NextResponse.json({ erro: 'Token ausente.' }, { status: 400 });
  }

  try {
    // Autenticado não é autorizado: confere a allowlist antes de emitir o cookie.
    const claims = await authAdmin().verifyIdToken(token, true);
    if (!podeEntrar(claims, permitidos())) {
      return NextResponse.json({ erro: 'Este e-mail não tem acesso.' }, { status: 403 });
    }
    const cookie = await authAdmin().createSessionCookie(token, { expiresIn: DURACAO_SESSAO_MS });
    const resposta = NextResponse.json({ ok: true });
    resposta.cookies.set(NOME_COOKIE_SESSAO, cookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: DURACAO_SESSAO_MS / 1000,
    });
    return resposta;
  } catch {
    return NextResponse.json({ erro: 'Login inválido ou expirado.' }, { status: 401 });
  }
}

export async function DELETE() {
  const resposta = NextResponse.json({ ok: true });
  resposta.cookies.delete(NOME_COOKIE_SESSAO);
  return resposta;
}
