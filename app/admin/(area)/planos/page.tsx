import { exigirAdmin } from '@/lib/contexto';
import { lerConfigSaas } from '@/lib/gestaoClientes';
import { Cabecalho } from '../../../(painel)/ui';
import { salvarPlanos } from '../acoes';

const NOMES = { loja: 'Loja', agencia: 'Agência', teste: 'Teste grátis' } as const;

const Campo = ({ n, r, v, passo = 1 }: { n: string; r: string; v: number; passo?: number }) => (
  <label className="f">
    {r}
    <input type="number" name={n} defaultValue={v} min={0} step={passo} required />
  </label>
);

export default async function Planos() {
  const { db } = await exigirAdmin();
  const c = await lerConfigSaas(db);
  return (
    <main>
      <Cabecalho titulo="Planos" sub="Preços e limites usados nos próximos clientes. Quem já é cliente muda na página dele." />
      <form action={salvarPlanos} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {(['loja', 'agencia', 'teste'] as const).map((p) => (
          <section key={p} className="card pad" aria-label={NOMES[p]} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2>{NOMES[p]}</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 14 }}>
              {p !== 'teste' && <Campo n={`${p}.preco`} r="Preço por mês (R$)" v={c.planos[p].preco} passo={0.01} />}
              <Campo n={`${p}.posts`} r="Posts por marca" v={c.planos[p].posts} />
              <Campo n={`${p}.reels`} r="Reels por marca" v={c.planos[p].reels} />
              <Campo n={`${p}.refacoes`} r="Refações por post" v={c.planos[p].refacoes} />
              {p === 'agencia' && <Campo n={`${p}.marcas`} r="Marcas" v={c.planos[p].marcas} />}
              <Campo n={`${p}.tetoIa`} r="Teto de IA por marca (R$)" v={c.planos[p].tetoIa} passo={0.01} />
              {p === 'teste' && <Campo n="testeDias" r="Dias de teste" v={c.testeDias} />}
            </div>
            <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <input type="checkbox" name={`${p}.anuncios`} defaultChecked={c.planos[p].anuncios} />
              Inclui anúncios
            </label>
          </section>
        ))}
        <label className="card pad small" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <input type="checkbox" name="cadastroAberto" defaultChecked={c.cadastroAberto} />
          <span>
            <b>Cadastro aberto:</b> qualquer pessoa cria uma conta de loja em teste na página /criar-conta. Desligado, só entra quem você convidar.
          </span>
        </label>
        <div>
          <button className="btn">Salvar planos</button>
        </div>
      </form>
    </main>
  );
}
