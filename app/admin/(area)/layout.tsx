import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { exigirAdmin } from '@/lib/contexto';
import { Toasts } from '../../(painel)/Avisos';
import { Logo } from '../../(painel)/ui';
import { Sair } from '../../Sair';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Administração · postAI' };

export default async function LayoutAdmin({ children }: { children: ReactNode }) {
  const { email } = await exigirAdmin();
  return (
    <>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16, padding: '12px clamp(16px,3vw,36px)', background: 'var(--sf)', borderBottom: '1px solid var(--ln)' }}>
        <Link href="/admin" className="logo" style={{ padding: 0 }} aria-label="Administração do postAI">
          <Logo l={110} />
        </Link>
        <nav aria-label="Administração" style={{ display: 'flex', gap: 4 }}>
          <Link className="nv" href="/admin">Clientes</Link>
          <Link className="nv" href="/admin/planos">Planos</Link>
          <Link className="nv" href="/admin/integracoes">Integrações</Link>
          <Link className="nv" href="/">Meu painel</Link>
        </nav>
        <span className="xs mu" style={{ marginLeft: 'auto' }}>{email}</span>
        <Sair para="/admin/entrar" />
      </header>
      {children}
      <Suspense>
        <Toasts />
      </Suspense>
    </>
  );
}
