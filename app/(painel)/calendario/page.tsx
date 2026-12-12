import { listarAgendas, listarItens } from '@/lib/dados';
import { linksDoItem } from '@/lib/midiaPainel';
import { Calendario } from './Calendario';

export default async function PaginaCalendario() {
  const [itens, agendas] = await Promise.all([listarItens(100), listarAgendas()]);
  const visiveis = itens.filter((i) => i.agendadoPara || i.publicadoEm || i.status === 'AGENDADO' || i.status === 'PENDENTE_APROVACAO' || ['RASCUNHO', 'GERANDO', 'REFAZER'].includes(i.status));
  const midias = await Promise.all(visiveis.map((i) => linksDoItem(i.arquivos.slice(0, 1))));
  return <Calendario itens={visiveis.map((i, k) => ({ ...i, thumb: midias[k]![0] ?? null }))} agendas={agendas} />;
}
