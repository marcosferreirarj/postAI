import Link from 'next/link';
import { redirect } from 'next/navigation';
import { loginDeAdmin } from '@/lib/acesso';
import { ehAdmin } from '@/lib/contexto';
import { lerSessao } from '@/lib/firebase/sessao';
import { Logo } from '../../(painel)/ui';
import { Sair } from '../../Sair';
import { BotaoGoogle } from './BotaoGoogle';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Administração · postAI' };

export default async function EntrarAdmin() {
  const claims = await lerSessao();
  if (claims && (await ehAdmin(claims))) redirect('/admin');
  return (
    <main style={{ margin: '0 auto', minHeight: '100dvh', maxWidth: 400, justifyContent: 'center' }}>
      <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <span className="logo" style={{ padding: 0 }}>
          <Logo l={160} />
        </span>
        <h1 style={{ fontSize: 18 }}>Administração</h1>
        {claims && (
          <p className="small" role="status" style={{ margin: 0, padding: 12, borderRadius: 10, background: 'var(--was)', color: 'var(--wa)' }}>
            {loginDeAdmin(claims) ? `${claims.email} não é administrador.` : 'Você entrou com senha. A administração só abre com o Google.'}
          </p>
        )}
        <BotaoGoogle />
        <nav className="small" style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
          <Link href={claims ? '/' : '/login'}>{claims ? 'Ir para o painel' : 'Entrar no painel'}</Link>
          {claims && <Sair para="/admin/entrar" />}
        </nav>
      </section>
    </main>
  );
}
