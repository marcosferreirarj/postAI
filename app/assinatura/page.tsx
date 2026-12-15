/** Assinatura do plano. Fica fora do painel para abrir também para quem está bloqueado. */

import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { PRINCIPAL } from '@/lib/clientes';
import { assinaturaDaSessao } from '@/lib/contaPainel';
import { exigirLogin } from '@/lib/contexto';
import { CONTATO } from '../(publico)/contato';
import { Toasts } from '../(painel)/Avisos';
import { Logo, dinheiro } from '../(painel)/ui';
import { Sair } from '../Sair';
import { assinar, cancelar } from './acoes';

export const dynamic = 'force-dynamic';

const dia = (d: string) => d.split('-').reverse().join('/');

export default async function Assinatura({ searchParams }: { searchParams: Promise<{ volta?: string }> }) {
  const c = await exigirLogin();
  if (c.cliente.id === PRINCIPAL) redirect('/');
  const { volta } = await searchParams;
  const { cliente, preco, plano, ligada, erro } = await assinaturaDaSessao(c);
  const a = cliente.assinatura;
  const ativa = a?.status === 'authorized';
  const esperando = a?.status === 'pending' && !!volta;
  return (
    <main style={{ margin: '0 auto', minHeight: '100dvh', maxWidth: 520, justifyContent: 'center' }}>
      <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <span className="logo" style={{ padding: 0 }}>
          <Logo l={150} />
        </span>
        <h1 style={{ fontSize: 20 }}>{ativa ? 'Sua assinatura' : 'Assinar o postAI'}</h1>
        {erro && (
          <p role="alert" className="small" style={{ margin: 0, color: 'var(--bad)' }}>
            Não deu para conferir o pagamento agora. Recarregue em alguns minutos.
          </p>
        )}
        {esperando && !erro && (
          <p role="status" className="small" style={{ margin: 0 }}>
            Ainda não recebemos a confirmação. Se você já pagou, ela pode levar alguns minutos: recarregue esta página.
          </p>
        )}
        <div className="box" style={{ flex: 'none' }}>
          <div>
            <span>Plano</span>
            <b>{cliente.tipo === 'agencia' ? 'Agência' : 'Loja'}</b>
          </div>
          <div>
            <span>{plano.marcas > 1 ? 'Por marca, por mês' : 'Por mês'}</span>
            <b>
              {plano.posts} posts e {plano.reels} Reels
            </b>
          </div>
          {plano.marcas > 1 && (
            <div>
              <span>Marcas</span>
              <b>até {plano.marcas}</b>
            </div>
          )}
          <div>
            <span>Mensalidade</span>
            <b>{dinheiro(ativa ? a.valor : preco)}</b>
          </div>
          {cliente.pagoAte && (
            <div>
              <span>Pago até</span>
              <b>{dia(cliente.pagoAte)}</b>
            </div>
          )}
        </div>
        {ativa ? (
          <details>
            <summary className="small" style={{ cursor: 'pointer' }}>
              Cancelar a assinatura
            </summary>
            <form action={cancelar} style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 10 }}>
              <p className="small" style={{ margin: 0 }}>
                As cobranças param agora. {cliente.pagoAte ? `O uso continua até ${dia(cliente.pagoAte)}.` : ''} Seus posts e configurações ficam guardados.
              </p>
              <div>
                <button className="btn2">Confirmar o cancelamento</button>
              </div>
            </form>
          </details>
        ) : ligada ? (
          <form action={assinar} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label className="f">
              E-mail da sua conta no Mercado Pago
              <input type="email" name="email" required maxLength={200} defaultValue={c.email} autoComplete="email" />
              <span className="xs mu">Use o mesmo e-mail com que você entra no Mercado Pago: com outro, o pagamento é recusado.</span>
            </label>
            <button className="btn" style={{ minHeight: 46 }}>
              Ir para o pagamento
            </button>
            <p className="xs mu" style={{ margin: 0 }}>
              Cobrança todo mês pelo Mercado Pago, no cartão de crédito ou no saldo. Não vemos os dados do seu cartão. Cancele quando quiser, por esta página.
            </p>
          </form>
        ) : (
          <p style={{ margin: 0 }}>
            O pagamento é combinado com o suporte: <a href={`mailto:${CONTATO}`}>{CONTATO}</a>
          </p>
        )}
        <div className="xs mu" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          {cliente.status === 'bloqueado' ? c.email : <Link href="/uso">Voltar ao painel</Link>}
          <Sair />
        </div>
      </section>
      <Suspense>
        <Toasts />
      </Suspense>
    </main>
  );
}
