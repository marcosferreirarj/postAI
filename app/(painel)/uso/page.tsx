import Link from 'next/link';
import { NOME_TIPO } from '@/lib/clientes';
import { usoPorMarca } from '@/lib/contaPainel';
import { exigirContexto } from '@/lib/contexto';
import { Cabecalho } from '../ui';

const dia = (d: string) => d.split('-').reverse().join('/');

function Barra({ nome, usados, total }: { nome: string; usados: number; total: number }) {
  const cheio = usados >= total;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
        <span>{nome}</span>
        <b style={cheio ? { color: 'var(--wa)' } : undefined}>{total ? `${usados} de ${total}` : 'não incluído'}</b>
      </div>
      <div className="bar" role="progressbar" aria-label={nome} aria-valuenow={usados} aria-valuemin={0} aria-valuemax={total}>
        <i style={{ width: `${total ? Math.min(100, (usados / total) * 100) : 0}%` }} />
      </div>
    </div>
  );
}

export default async function Uso() {
  const c = await exigirContexto('uso');
  const l = c.cliente.limites!;
  const marcas = await usoPorMarca(c);
  const mes = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', month: 'long', year: 'numeric' }).format(new Date());
  return (
    <main>
      <Cabecalho titulo="Uso do plano" sub={`${mes} · o limite volta no dia 1º`} />
      <div className="row">
        {marcas.map((m) => (
          <section key={m.id} className="card pad" style={{ flex: '1 1 320px', maxWidth: 520, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <h2>{m.nome}</h2>
            <Barra nome="Posts" usados={m.uso.post} total={l.posts} />
            <Barra nome="Reels" usados={m.uso.video} total={l.reels} />
          </section>
        ))}
        <section className="card pad" style={{ flex: '1 1 320px', maxWidth: 520, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2>Seu plano</h2>
          <div className="box" style={{ flex: 'none' }}>
            <div>
              <span>Tipo</span>
              <b>{NOME_TIPO[c.cliente.tipo]}</b>
            </div>
            <div>
              <span>{marcas.length > 1 ? 'Por marca, por mês' : 'Por mês'}</span>
              <b>
                {l.posts} posts e {l.reels} Reels
              </b>
            </div>
            <div>
              <span>Refações por post</span>
              <b>{l.refacoes}</b>
            </div>
            {c.cliente.tipo === 'agencia' && (
              <div>
                <span>Marcas</span>
                <b>
                  {marcas.length} de {l.marcas}
                </b>
              </div>
            )}
            {c.cliente.status === 'teste' && c.cliente.testeAte && (
              <div>
                <span>Teste grátis até</span>
                <b>{dia(c.cliente.testeAte)}</b>
              </div>
            )}
            {c.cliente.pagoAte && (
              <div>
                <span>Pago até</span>
                <b>{dia(c.cliente.pagoAte)}</b>
              </div>
            )}
          </div>
          <p className="small mu" style={{ margin: 0 }}>
            Um post conta quando começa a ser criado. Se a criação falhar por erro nosso, ele volta para o seu limite. Editar a legenda à mão, agendar e publicar um post seu não contam.
          </p>
          {!c.leitura && (
            <Link href="/assinatura" className="small">
              {c.cliente.assinatura?.status === 'authorized' ? 'Ver a assinatura' : 'Assinar o plano'}
            </Link>
          )}
        </section>
      </div>
    </main>
  );
}
