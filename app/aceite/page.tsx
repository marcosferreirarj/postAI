import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PRINCIPAL } from '@/lib/clientes';
import { exigirLogin } from '@/lib/contexto';
import { VERSAO_TERMOS } from '@/lib/termos';
import { Logo } from '../(painel)/ui';
import { Sair } from '../Sair';
import { aceitar } from './acoes';

export const dynamic = 'force-dynamic';

export default async function Aceite() {
  const c = await exigirLogin();
  if (c.cliente.id === PRINCIPAL || c.cliente.aceite?.versao === VERSAO_TERMOS) redirect('/');
  return (
    <main style={{ margin: '0 auto', minHeight: '100dvh', maxWidth: 520, justifyContent: 'center' }}>
      <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <span className="logo" style={{ padding: 0 }}>
          <Logo l={150} />
        </span>
        <h1 style={{ fontSize: 20 }}>{c.cliente.aceite ? 'Os termos mudaram' : `Olá, ${c.cliente.nome}`}</h1>
        <p className="mu" style={{ margin: 0 }}>
          Antes de {c.cliente.aceite ? 'continuar' : 'começar'}, leia os{' '}
          <Link href="/termos" target="_blank">
            termos de uso
          </Link>{' '}
          e a{' '}
          <Link href="/privacidade" target="_blank">
            política de privacidade
          </Link>
          .
        </p>
        <form action={aceitar} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <input type="checkbox" name="li" required style={{ marginTop: 3, flex: 'none' }} />
            Li e aceito os termos de uso e a política de privacidade, em nome de {c.cliente.nome}.
          </label>
          <button className="btn" style={{ minHeight: 46 }}>
            Aceitar e continuar
          </button>
        </form>
        <div className="xs mu" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          {c.email}
          <Sair />
        </div>
      </section>
    </main>
  );
}
