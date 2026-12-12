import Link from 'next/link';
import { redirect } from 'next/navigation';
import { lerSessao } from '@/lib/firebase/sessao';
import { Logo } from '../(painel)/ui';
import { BotaoGoogle } from './BotaoGoogle';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await lerSessao()) redirect('/');
  return (
    <main style={{ margin: '0 auto', minHeight: '100dvh', maxWidth: 400, justifyContent: 'center' }}>
      <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <span className="logo" style={{ padding: 0 }}>
          <Logo l={160} />
        </span>
        <p className="mu" style={{ margin: 0 }}>
          Painel de criação, aprovação e publicação automática no Instagram, no YouTube Shorts e no TikTok. Acesso restrito.
        </p>
        <BotaoGoogle />
        <nav className="mu xs" style={{ display: 'flex', gap: 16 }}>
          <Link href="/privacidade">Política de privacidade</Link>
          <Link href="/termos">Termos de uso</Link>
        </nav>
      </section>
    </main>
  );
}
