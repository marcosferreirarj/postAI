import { notFound } from 'next/navigation';
import { NOME_STATUS, NOME_TIPO } from '@/lib/clientes';
import { exigirAdmin } from '@/lib/contexto';
import { lerConfigSaas } from '@/lib/gestaoClientes';
import { detalheCliente } from '@/lib/painelAdmin';
import { Cabecalho, dinheiro } from '../../../../(painel)/ui';
import { cancelarAssinaturaDoCliente, excluirCliente, novaMarcaDoCliente, verComo } from '../../acoes';
import { COR_STATUS } from '../../status';
import { Convite } from '../Convite';
import { FormCliente } from '../FormCliente';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

const ASSINATURA: Record<string, string> = { authorized: 'Ativa', pending: 'Esperando o pagamento', paused: 'Pausada', cancelled: 'Cancelada' };

export default async function DetalheCliente({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await exigirAdmin();
  const [r, config] = await Promise.all([detalheCliente(db, (await params).id), lerConfigSaas(db)]);
  if (!r) notFound();
  const { cliente: c, marcas, historico, erros } = r;
  const l = c.limites!;
  return (
    <main>
      <Cabecalho
        titulo={c.nome}
        sub={
          <>
            {NOME_TIPO[c.tipo]} · <span className={`chip ${COR_STATUS[c.status]}`}>{c.exclusao ? 'Excluindo' : NOME_STATUS[c.status]}</span>{' '}
            {c.aceite ? `· termos aceitos em ${quando(c.aceite.em)}` : '· ainda não aceitou os termos'}
          </>
        }
      >
        {!c.exclusao && (
          <>
            <Convite id={c.id} />
            <form action={verComo}>
              <input type="hidden" name="id" value={c.id} />
              <button className="btn">Ver como o cliente</button>
            </form>
          </>
        )}
      </Cabecalho>

      <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2>Marcas e uso do mês</h2>
        <div className="scroll">
          <table style={{ minWidth: 680 }}>
            <thead>
              <tr>
                <th scope="col">Marca</th>
                <th scope="col" className="num">Posts</th>
                <th scope="col" className="num">Reels</th>
                <th scope="col" className="num">IA no mês</th>
                <th scope="col">Instagram</th>
              </tr>
            </thead>
            <tbody>
              {marcas.map((m) => (
                <tr key={m.id}>
                  <th scope="row">{m.nome}</th>
                  <td className="num">
                    {m.uso.post} de {l.posts}
                  </td>
                  <td className="num">
                    {m.uso.video} de {l.reels}
                  </td>
                  <td className="num">
                    {dinheiro(m.ia)} de {dinheiro(l.tetoIa)}
                  </td>
                  <td>{m.instagram ? `@${m.instagram}${m.diasToken === null ? '' : m.diasToken < 0 ? ' · token vencido' : ` · vence em ${m.diasToken} dias`}` : 'não conectado'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {c.tipo === 'agencia' && marcas.length < l.marcas && !c.exclusao && (
          <form action={novaMarcaDoCliente} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input type="hidden" name="id" value={c.id} />
            <input type="text" name="marca" required maxLength={80} placeholder="Nome da nova marca" aria-label="Nome da nova marca" style={{ width: 260 }} />
            <button className="btn2">Criar marca</button>
          </form>
        )}
      </section>

      {!c.exclusao && <FormCliente key={historico[0]?.em} cliente={c} config={config} />}

      {c.assinatura && (
        <section className="card pad" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, maxWidth: 860 }}>
          <h2>Assinatura no Mercado Pago</h2>
          <span className={`chip ${c.assinatura.status === 'authorized' ? 'c-ok' : 'c-mu'}`}>{ASSINATURA[c.assinatura.status] ?? c.assinatura.status}</span>
          <span className="small mu">{dinheiro(c.assinatura.valor)} por mês</span>
          {c.assinatura.status !== 'cancelled' && (
            <form action={cancelarAssinaturaDoCliente} style={{ marginLeft: 'auto' }}>
              <input type="hidden" name="id" value={c.id} />
              <button className="btn2">Cancelar assinatura</button>
            </form>
          )}
        </section>
      )}

      <div className="row">
        <section className="card pad" style={{ flex: '1 1 380px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2>Últimos erros</h2>
          {erros.length ? (
            erros.map((e, i) => (
              <div key={i} className="small" style={{ borderTop: i ? '1px solid var(--ln)' : undefined, paddingTop: i ? 10 : 0 }}>
                <b>{e.titulo}</b>
                <div className="mu">
                  {marcas.length > 1 ? `${e.marca} · ` : ''}
                  {quando(e.em)}
                  {e.texto && ` · ${e.texto}`}
                </div>
              </div>
            ))
          ) : (
            <span className="small mu">Nenhum erro recente.</span>
          )}
        </section>
        <section className="card pad" style={{ flex: '1 1 380px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2>Histórico</h2>
          {historico.map((h, i) => (
            <div key={i} className="small">
              {h.texto}
              <div className="xs mu">
                {quando(h.em)} · {h.por}
              </div>
            </div>
          ))}
        </section>
      </div>

      {c.status === 'bloqueado' && !c.exclusao && (
        <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12, borderColor: 'var(--bad)', maxWidth: 860 }}>
          <h2>Excluir cliente</h2>
          <p className="small" style={{ margin: 0 }}>
            Apaga o acesso, as marcas, os posts, as imagens e os vídeos deste cliente. Não dá para desfazer. As cópias de segurança vencem em 14 dias. O que já saiu no Instagram continua lá.
          </p>
          <form action={excluirCliente} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <input type="hidden" name="id" value={c.id} />
            <label className="f" style={{ flex: '1 1 260px' }}>
              Digite “{c.nome}” para confirmar
              <input type="text" name="confirma" required autoComplete="off" />
            </label>
            <button className="btn" style={{ background: 'var(--bad)' }}>
              Excluir tudo
            </button>
          </form>
        </section>
      )}
    </main>
  );
}
