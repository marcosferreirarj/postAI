import Link from 'next/link';
import { planosDoSite } from '@/lib/contaPainel';
import { CONTATO } from '../(publico)/contato';
import { Logo } from '../(painel)/ui';
import { FormCadastro } from './FormCadastro';

export const metadata = { title: 'Criar conta · postAI' };
// O admin liga e desliga o cadastro: até 5 minutos para valer aqui, sem uma leitura no banco por visita.
export const revalidate = 300;

export default async function CriarConta() {
  const { cadastroAberto, testeDias, planos } = await planosDoSite();
  return (
    <main style={{ margin: '0 auto', minHeight: '100dvh', maxWidth: 440, justifyContent: 'center' }}>
      <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <span className="logo" style={{ padding: 0 }}>
          <Logo l={160} />
        </span>
        {cadastroAberto ? (
          <>
            <div>
              <h1 style={{ fontSize: 20 }}>Teste grátis por {testeDias} dias</h1>
              <p className="mu" style={{ margin: '6px 0 0' }}>
                {planos.teste.posts} posts{planos.teste.reels ? ` e ${planos.teste.reels} Reels` : ''} prontos para o seu Instagram, sem cartão. Você aprova cada um antes de sair.
              </p>
            </div>
            <FormCadastro />
          </>
        ) : (
          <p style={{ margin: 0 }}>
            As contas novas são por convite. Para pedir o seu, escreva para <a href={`mailto:${CONTATO}`}>{CONTATO}</a>.
          </p>
        )}
        <nav className="mu xs" style={{ display: 'flex', gap: 16 }}>
          <Link href="/login">Já tenho conta</Link>
          <Link href="/privacidade">Política de privacidade</Link>
          <Link href="/termos">Termos de uso</Link>
        </nav>
      </section>
    </main>
  );
}
