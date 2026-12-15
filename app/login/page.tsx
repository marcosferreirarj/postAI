import Link from 'next/link';
import { redirect } from 'next/navigation';
import { lerContexto } from '@/lib/contexto';
import { Logo } from '../(painel)/ui';
import { FormSenha } from './FormSenha';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await lerContexto()) redirect('/');
  return (
    <main style={{ margin: '0 auto', minHeight: '100dvh', maxWidth: 400, justifyContent: 'center' }}>
      <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <span className="logo" style={{ padding: 0 }}>
          <Logo l={160} />
        </span>
        <p className="mu" style={{ margin: 0 }}>
          Criação, aprovação e publicação automática no Instagram. Entre com o e-mail do convite.
        </p>
        <FormSenha />
        <nav className="mu xs" style={{ display: 'flex', gap: 16 }}>
          <Link href="/criar-conta">Criar conta</Link>
          <Link href="/privacidade">Política de privacidade</Link>
          <Link href="/termos">Termos de uso</Link>
        </nav>
      </section>
    </main>
  );
}
