import Link from 'next/link';
import { dataSp } from '@/lib/agenda';
import { pode } from '@/lib/clientes';
import { exigirContexto } from '@/lib/contexto';
import { lerAutonomiaCache, lerFeriasCache, lerMesCache, lerOrcamentoCache, listarAgendas, listarItensDasFerias } from '@/lib/dados';
import { Cabecalho } from '../ui';
import { ListaAgendas, NovaAgenda } from './Agendas';
import { Ferias } from './Ferias';

export default async function Agendas({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const aba = (await searchParams).aba === 'ferias' ? 'ferias' : 'agendas';
  const abas = (
    <nav className="tabs" aria-label="Agendas e férias">
      {(
        [
          ['agendas', 'Agendas'],
          ['ferias', 'Férias'],
        ] as const
      ).map(([k, l]) => (
        <Link key={k} href={`/agendas?aba=${k}`} className={aba === k ? 'on' : ''} aria-current={aba === k ? 'page' : undefined}>
          {l}
        </Link>
      ))}
    </nav>
  );
  if (aba === 'ferias') {
    const [f, auto] = await Promise.all([lerFeriasCache(), lerAutonomiaCache()]);
    const itens = f?.ativo ? await listarItensDasFerias(f.id) : [];
    return (
      <main>
        <Cabecalho titulo="Agendas e férias" sub="Quando publicar · horário de São Paulo">
          {abas}
        </Cabecalho>
        <Ferias ativa={f?.ativo ? f : null} itens={itens} hoje={dataSp(new Date())} avisoComentarios={auto.respostas.modo === 'sugerir'} />
      </main>
    );
  }
  const custos = pode((await exigirContexto()).cliente, 'custos');
  const [agendas, { mes }, orc] = await Promise.all([listarAgendas(), lerMesCache(), lerOrcamentoCache()]);
  return (
    <main>
      <Cabecalho titulo="Agendas e férias" sub="Quando publicar · horário de São Paulo">
        {abas}
        {custos && (
          <Link href="/custos" className="btn2">
            Teto e custos
          </Link>
        )}
      </Cabecalho>
      <div className="row">
        <div style={{ flex: '999 1 560px', display: 'flex', flexDirection: 'column', gap: 22 }}>
          <NovaAgenda gasto={custos ? mes.real : 0} teto={custos ? orc.teto : 0} />
          <ListaAgendas agendas={agendas} />
        </div>
      </div>
    </main>
  );
}
