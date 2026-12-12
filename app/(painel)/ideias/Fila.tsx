/** Fila geral (próximos 7 dias, prevista pela regra do despacho) e "Já saiu". Sem estado: renderiza no servidor. */

import Link from 'next/link';
import { tituloDoItem, type VagaPrevista } from '@/lib/pauta';
import type { Item } from '@/lib/tipos';
import { ChipFormato, ChipStatus, fdata, titulo } from '../ui';

export function Fila({ vagas }: { vagas: VagaPrevista[] }) {
  return (
    <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2>Próximos 7 dias ({vagas.length})</h2>
      {vagas.length ? (
        vagas.map((v) => (
          <div key={v.chave} className="it" style={{ padding: 10, flexWrap: 'wrap', borderStyle: 'dashed' }}>
            <span className="small" style={{ minWidth: 130, fontWeight: 600 }}>
              {fdata(v.quando)}
            </span>
            <span className={`chip ${v.fila === 'post' ? 'c-brand' : 'c-warn'}`}>{v.fila === 'post' ? 'Post' : 'Reel'}</span>
            <div style={{ flex: '1 1 200px', display: 'flex', flexDirection: 'column', gap: 2 }}>
              {v.temaId ? (
                <>
                  <b className="small">{v.ideia ?? 'Modo livre (pauta vazia)'}</b>
                  <Link href={`/ideias/${v.temaId}`} className="xs mu">
                    {v.tema}
                  </Link>
                </>
              ) : (
                <b className="small" style={{ color: 'var(--bad)' }}>
                  Sem tema ativo nessa fila: a vaga será pulada
                </b>
              )}
            </div>
          </div>
        ))
      ) : (
        <p className="small mu" style={{ margin: 0 }}>
          Nenhuma vaga nos próximos 7 dias. Crie ou ligue uma agenda em <Link href="/agendas">Agendas</Link>.
        </p>
      )}
      <span className="xs mu">Previsão pela prioridade e pela pauta de cada tema. Remix, experimento e férias podem trocar uma vaga.</span>
    </section>
  );
}

/** Itens já criados, do mais novo para o mais velho; `nomes` (tema por id) mostra o tema de cada um. */
export function JaSaiu({ itens, nomes }: { itens: Item[]; nomes?: Record<string, string> }) {
  return (
    <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2>Já saiu ({itens.length})</h2>
      {itens.length ? (
        itens.map((i) => (
          <Link key={i.id} href={`/aprovacoes?item=${i.codigo}`} className="it" style={{ padding: 10, flexWrap: 'wrap', color: 'inherit', textDecoration: 'none' }}>
            <span className="small mu" style={{ minWidth: 44 }}>
              #{i.codigo}
            </span>
            <div style={{ flex: '1 1 200px', display: 'flex', flexDirection: 'column', gap: 2 }}>
              <b className="small">{tituloDoItem(i) || titulo(i)}</b>
              {nomes && i.temaId && <span className="xs mu">{nomes[i.temaId] ?? 'Tema apagado'}</span>}
            </div>
            <ChipFormato f={i.formato} />
            <ChipStatus i={i} />
            <span className="xs mu">{fdata(i.publicadoEm ?? i.criadoEm)}</span>
          </Link>
        ))
      ) : (
        <p className="small mu" style={{ margin: 0 }}>
          Nada ainda.
        </p>
      )}
    </section>
  );
}
