/** Login com Google (dono e admins): troca o ID token pelo cookie de sessão HttpOnly. DELETE = sair. */

import { NextResponse } from 'next/server';
import { authAdmin, dbAdmin, initializationError } from '@/lib/firebase/admin';
import { NOME_COOKIE_SESSAO, abrirSessao, permitidos } from '@/lib/firebase/sessao';
import { COOKIE_MARCA, COOKIE_VER_COMO } from '@/lib/contexto';
import { loginDeAdmin } from '@/lib/acesso';

export async function POST(req: Request) {
  if (initializationError) {
    return NextResponse.json({ erro: `Firebase Admin: ${initializationError}` }, { status: 500 });
  }
  const { token } = (await req.json().catch(() => ({}))) as { token?: unknown };
  if (typeof token !== 'string' || !token) {
    return NextResponse.json({ erro: 'Token ausente.' }, { status: 400 });
  }

  try {
    // Autenticado não é autorizado: confere antes de emitir o cookie.
    const claims = await authAdmin().verifyIdToken(token, true);
    const email = claims.email?.toLowerCase() ?? '';
    const pode = loginDeAdmin(claims) && (permitidos().includes(email) || (await dbAdmin().collection('admins').doc(email).get()).exists);
    if (!pode) return NextResponse.json({ erro: 'Este e-mail não tem acesso com o Google. Entre com e-mail e senha.' }, { status: 403 });
    await abrirSessao(token);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ erro: 'Login inválido ou expirado.' }, { status: 401 });
  }
}

export async function DELETE() {
  const resposta = NextResponse.json({ ok: true });
  for (const c of [NOME_COOKIE_SESSAO, COOKIE_MARCA, COOKIE_VER_COMO]) resposta.cookies.delete(c);
  return resposta;
}
