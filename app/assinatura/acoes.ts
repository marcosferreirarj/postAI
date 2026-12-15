'use server';

/** Assinar e cancelar. Valem também para quem está bloqueado por falta de pagamento: por isso só exigem o login. */

import { redirect } from 'next/navigation';
import { emailId } from '@/lib/clientes';
import { assinarPlano, cancelarPlano } from '@/lib/contaPainel';
import { enderecoDoPainel, exigirLogin } from '@/lib/contexto';

const falhar = (erro: string): never => redirect('/assinatura?erro=' + encodeURIComponent(erro));

export async function assinar(f: FormData): Promise<void> {
  const c = await exigirLogin();
  const email = emailId(String(f.get('email') ?? ''));
  if (!email) return falhar('Informe um e-mail válido.');
  const r = await assinarPlano(c, email, await enderecoDoPainel('/assinatura?volta=1'));
  if (!r.ok) return falhar(r.erro);
  redirect(r.url);
}

export async function cancelar(): Promise<void> {
  const c = await exigirLogin();
  const erro = await cancelarPlano(c);
  if (erro) falhar(erro);
  redirect('/assinatura?msg=' + encodeURIComponent('Assinatura cancelada. Não haverá novas cobranças.'));
}
