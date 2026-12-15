import { lerChaves } from '@/lib/chavesPainel';
import { finalDe } from '@/lib/chaves';
import { enderecoDoPainel, exigirAdmin } from '@/lib/contexto';
import { Copiar } from '../../../(painel)/ajuda/Copiar';
import { Cabecalho } from '../../../(painel)/ui';
import { removerIntegracao, salvarInstagramApp, salvarMercadoPago } from '../acoes';

function Titulo({ t, final }: { t: string; final: string | null }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <h2>{t}</h2>
      <span className={`chip ${final ? 'c-ok' : 'c-mu'}`} style={{ marginLeft: 'auto' }}>
        {final ? `Ligado ${final}` : 'Desligado'}
      </span>
    </div>
  );
}

const Desligar = ({ qual }: { qual: 'mercadoPago' | 'instagram' }) => (
  <form action={removerIntegracao}>
    <input type="hidden" name="qual" value={qual} />
    <button className="btn2 sm">Desligar</button>
  </form>
);

export default async function Integracoes() {
  const { db } = await exigirAdmin();
  const [c, processador] = await Promise.all([lerChaves(), db.doc('sistema/processador').get()]);
  const retorno = await enderecoDoPainel('/configuracoes/instagram');
  return (
    <main>
      <Cabecalho titulo="Integrações" sub="Valem para todos os clientes. As chaves são guardadas cifradas e nunca voltam para a tela." />
      <section className="card pad" style={{ maxWidth: 720, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Titulo t="Mercado Pago (assinaturas)" final={c.mercadoPago ? finalDe(c.mercadoPago.token) : null} />
        <p className="small mu" style={{ margin: 0 }}>
          Liga o botão “Ir para o pagamento” na página de assinatura dos clientes. Em Suas integrações, abra a aplicação e copie o Access Token de produção. Sem ele, a cobrança segue por Pix, com a data “Pago até” posta à mão.
        </p>
        <form action={salvarMercadoPago} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input type="password" name="token" required autoComplete="off" aria-label="Access Token do Mercado Pago" placeholder="APP_USR-…" style={{ flex: '1 1 260px' }} />
          <button className="btn">Testar e guardar</button>
        </form>
        {c.mercadoPago && <Desligar qual="mercadoPago" />}
      </section>
      <section className="card pad" style={{ maxWidth: 720, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Titulo t="App único da Meta" final={c.instagram ? finalDe(c.instagram.id) : null} />
        <p className="small mu" style={{ margin: 0 }}>
          Liga o botão “Conectar com o Instagram” para os clientes. Só guarde aqui depois que a Meta aprovar a análise do app e verificar a empresa: antes disso, o botão falha para quem não é testador. Até lá, cada cliente cola o próprio token.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: 12, borderRadius: 10, background: 'var(--sf2)' }}>
          <span className="small">Endereço de retorno, para cadastrar no app:</span>
          <code style={{ overflowWrap: 'anywhere' }}>{retorno}</code>
          <Copiar texto={retorno} />
        </div>
        <form action={salvarInstagramApp} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 12 }}>
          <label className="f">
            ID do app do Instagram
            <input type="text" name="id" required inputMode="numeric" pattern="\d{6,30}" defaultValue={c.instagram?.id ?? ''} autoComplete="off" />
          </label>
          <label className="f">
            Chave secreta do app do Instagram
            <input type="password" name="segredo" required autoComplete="off" />
          </label>
          <div>
            <button className="btn">Guardar</button>
          </div>
        </form>
        {c.instagram && <Desligar qual="instagram" />}
      </section>
      <section className="card pad" style={{ maxWidth: 720, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Titulo t="E-mail (Resend)" final={processador.get('emailLigado') ? 'no processador' : null} />
        <p className="small mu" style={{ margin: 0 }}>
          Envia por e-mail os avisos do sino, para você e para os clientes. A chave fica no servidor: preencha <code>RESEND_API_KEY</code> e <code>RESEND_FROM</code> no processador. Sem ela, os avisos continuam no sino.
        </p>
      </section>
    </main>
  );
}
