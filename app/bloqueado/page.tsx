import Link from 'next/link';
import { redirect } from 'next/navigation';
import { exigirLogin } from '@/lib/contexto';
import { CONTATO } from '../(publico)/contato';
import { Logo } from '../(painel)/ui';
import { Sair } from '../Sair';

export const dynamic = 'force-dynamic';

const MOTIVO = {
  cobranca: ['Pagamento em atraso', 'O acesso volta assim que o pagamento for confirmado.'],
  teste: ['O teste grátis terminou', 'Assine um plano para continuar de onde parou.'],
  admin: ['Acesso pausado', 'Fale com o suporte para entender o motivo e voltar a usar.'],
} as const;

export default async function Bloqueado() {
  const c = await exigirLogin();
  if (c.cliente.status !== 'bloqueado') redirect('/');
  const [titulo, texto] = MOTIVO[c.cliente.motivoBloqueio ?? 'admin'];
  return (
    <main style={{ margin: '0 auto', minHeight: '100dvh', maxWidth: 480, justifyContent: 'center' }}>
      <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <span className="logo" style={{ padding: 0 }}>
          <Logo l={150} />
        </span>
        <h1 style={{ fontSize: 20 }}>{titulo}</h1>
        <p style={{ margin: 0 }}>
          {texto} Enquanto isso, nada é criado nem publicado. Seus posts e configurações continuam guardados.
        </p>
        {c.cliente.motivoBloqueio !== 'admin' && (
          <div>
            <Link className="btn" href="/assinatura">
              Ver o plano e pagar
            </Link>
          </div>
        )}
        <p style={{ margin: 0 }}>
          Suporte: <a href={`mailto:${CONTATO}`}>{CONTATO}</a>
        </p>
        <div className="xs mu" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          {c.email}
          <Sair />
        </div>
      </section>
    </main>
  );
}
