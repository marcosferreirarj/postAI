/** "Esqueci a senha": manda o link por e-mail. A resposta é sempre a mesma, para não contar quem tem conta. */
import { NextResponse } from 'next/server';
import { emailId } from '@/lib/clientes';
import { clienteDoEmail } from '@/lib/contexto';
import { mandarLinkDeSenha } from '@/lib/firebase/senha';
import { cliqueHumano } from '@/lib/turnstile';

export async function POST(req: Request) {
  const c = (await req.json().catch(() => ({}))) as { email?: unknown; turnstile?: unknown };
  if (!(await cliqueHumano(c.turnstile))) return NextResponse.json({ erro: 'A verificação expirou. Tente de novo.' }, { status: 400 });
  const email = emailId(typeof c.email === 'string' ? c.email : '');
  if (!email) return NextResponse.json({ erro: 'Informe um e-mail válido.' }, { status: 400 });
  if (await clienteDoEmail(email)) await mandarLinkDeSenha(email);
  return NextResponse.json({ ok: true });
}
