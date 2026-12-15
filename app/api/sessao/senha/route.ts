/** Login por e-mail e senha. Turnstile antes de tudo: sem ele, nem chega ao Firebase. */
import { NextResponse } from 'next/server';
import { emailId } from '@/lib/clientes';
import { clienteDoEmail } from '@/lib/contexto';
import { authAdmin, initializationError } from '@/lib/firebase/admin';
import { conferirSenha } from '@/lib/firebase/senha';
import { abrirSessao } from '@/lib/firebase/sessao';
import { cliqueHumano } from '@/lib/turnstile';

const recusa = (erro: string, status: number) => NextResponse.json({ erro }, { status });

export async function POST(req: Request) {
  if (initializationError) return recusa('O login está fora do ar. Tente daqui a pouco.', 500);
  const c = (await req.json().catch(() => ({}))) as { email?: unknown; senha?: unknown; turnstile?: unknown };
  if (!(await cliqueHumano(c.turnstile))) return recusa('A verificação expirou. Tente de novo.', 400);
  const email = emailId(typeof c.email === 'string' ? c.email : '');
  if (!email || typeof c.senha !== 'string' || !c.senha || c.senha.length > 200) return recusa('Informe o e-mail e a senha.', 400);

  const r = await conferirSenha(email, c.senha);
  if ('erro' in r) {
    if (r.erro === 'muitas') return recusa('Muitas tentativas. Espere alguns minutos ou use "Esqueci a senha".', 429);
    return r.erro === 'senha' ? recusa('E-mail ou senha incorretos.', 401) : recusa('O login está fora do ar. Tente daqui a pouco.', 502);
  }
  const claims = await authAdmin().verifyIdToken(r.token);
  // E-mail confirmado só por quem abriu o link do convite: conta criada por fora com o e-mail de outra pessoa não entra.
  if (!claims.email_verified) return recusa('Crie a sua senha pelo link que mandamos por e-mail. Não achou? Use "Esqueci a senha".', 403);
  if (!(await clienteDoEmail(email))) return recusa('E-mail ou senha incorretos.', 401);
  await abrirSessao(r.token);
  return NextResponse.json({ ok: true });
}
