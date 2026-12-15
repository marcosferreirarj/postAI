import Link from 'next/link';
import { LEITURAS_DIA, NOME_STATUS, NOME_TIPO, PRINCIPAL, STATUS_CLIENTE, TIPOS_CLIENTE, type StatusCliente, type TipoCliente } from '@/lib/clientes';
import { exigirAdmin } from '@/lib/contexto';
import { listarClientes, type MarcaAdmin } from '@/lib/painelAdmin';
import { Cabecalho, dinheiro } from '../../(painel)/ui';
import { COR_STATUS } from './status';

const PLURAL: Record<StatusCliente, string> = { ativo: 'Ativos', teste: 'Em teste', bloqueado: 'Bloqueados' };

/** Resumo do Instagram das marcas do cliente: o problema mais urgente primeiro. */
function instagram(marcas: MarcaAdmin[]): { texto: string; ruim: boolean } {
  const sem = marcas.filter((m) => !m.instagram).length;
  if (sem) return { texto: marcas.length === 1 ? 'não conectado' : `${sem} ${sem === 1 ? 'marca sem' : 'marcas sem'} conta`, ruim: true };
  const dias = Math.min(...marcas.map((m) => m.diasToken ?? Infinity));
  return Number.isFinite(dias) ? { texto: dias < 0 ? 'token vencido' : `vence em ${dias} dias`, ruim: dias < 10 } : { texto: 'conectado', ruim: false };
}

export default async function ListaClientes({ searchParams }: { searchParams: Promise<{ status?: string; tipo?: string; q?: string }> }) {
  const { db } = await exigirAdmin();
  const { status, tipo, q = '' } = await searchParams;
  const { clientes, leiturasDia } = await listarClientes(db);
  const busca = q.trim().toLowerCase();
  const lista = clientes.filter(
    ({ cliente: c }) =>
      (!STATUS_CLIENTE.includes(status as StatusCliente) || c.status === status) &&
      (!TIPOS_CLIENTE.includes(tipo as TipoCliente) || c.tipo === tipo) &&
      (!busca || `${c.nome} ${c.email}`.toLowerCase().includes(busca)),
  );
  const filtro = (s?: string) => `/admin?${new URLSearchParams({ ...(s ? { status: s } : {}), ...(tipo ? { tipo } : {}), ...(q ? { q } : {}) })}`;
  return (
    <main>
      <Cabecalho
        titulo="Clientes"
        sub={`Estimativa de leituras do banco: ${leiturasDia.toLocaleString('pt-BR')} por dia com tudo parado, de ${LEITURAS_DIA.cota.toLocaleString('pt-BR')} grátis`}
      >
        <Link href="/admin/clientes/novo" className="btn" style={{ textDecoration: 'none' }}>
          + Novo cliente
        </Link>
      </Cabecalho>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <Link href={filtro()} className={`pill${!status ? ' on' : ''}`} style={{ textDecoration: 'none' }}>
          Todos {clientes.length}
        </Link>
        {STATUS_CLIENTE.map((s) => (
          <Link key={s} href={filtro(s)} className={`pill${status === s ? ' on' : ''}`} style={{ textDecoration: 'none' }}>
            {PLURAL[s]} {clientes.filter((c) => c.cliente.status === s).length}
          </Link>
        ))}
        <form style={{ display: 'flex', gap: 8, marginLeft: 'auto', flexWrap: 'wrap' }}>
          {status && <input type="hidden" name="status" value={status} />}
          <select name="tipo" defaultValue={tipo ?? ''} aria-label="Tipo" style={{ width: 'auto' }}>
            <option value="">Todos os tipos</option>
            {TIPOS_CLIENTE.map((t) => (
              <option key={t} value={t}>
                {NOME_TIPO[t]}
              </option>
            ))}
          </select>
          <input type="search" name="q" defaultValue={q} placeholder="Nome ou e-mail" aria-label="Buscar cliente" style={{ width: 200 }} />
          <button className="btn2">Filtrar</button>
        </form>
      </div>
      <section className="card pad">
        <div className="scroll">
          <table style={{ minWidth: 860 }}>
            <thead>
              <tr>
                <th scope="col">Nome</th>
                <th scope="col">Tipo</th>
                <th scope="col">Situação</th>
                <th scope="col" className="num">Marcas</th>
                <th scope="col" className="num">Posts no mês</th>
                <th scope="col" className="num">IA no mês</th>
                <th scope="col">Instagram</th>
              </tr>
            </thead>
            <tbody>
              {lista.map(({ cliente: c, marcas }) => {
                const ig = instagram(marcas);
                const l = c.limites;
                return (
                  <tr key={c.id}>
                    <th scope="row" style={{ fontWeight: 600 }}>
                      {c.id === PRINCIPAL ? c.nome : <Link href={`/admin/clientes/${c.id}`}>{c.nome}</Link>}
                    </th>
                    <td>{NOME_TIPO[c.tipo]}</td>
                    <td>
                      <span className={`chip ${COR_STATUS[c.status]}`}>{c.exclusao ? 'Excluindo' : NOME_STATUS[c.status]}</span>
                    </td>
                    <td className="num">{marcas.length}</td>
                    <td className="num">{l ? `${marcas.reduce((n, m) => n + m.uso.post + m.uso.video, 0)} de ${(l.posts + l.reels) * marcas.length}` : 'sem limite'}</td>
                    <td className="num">{dinheiro(marcas.reduce((n, m) => n + m.ia, 0))}</td>
                    <td style={ig.ruim ? { color: 'var(--wa)', fontWeight: 600 } : undefined}>{ig.texto}</td>
                  </tr>
                );
              })}
              {!lista.length && (
                <tr>
                  <td colSpan={7} className="mu">
                    Nenhum cliente neste filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
