import { custosDosItens, listarItens } from '@/lib/dados';
import { linksDoItem } from '@/lib/midiaPainel';
import { AgendarPost } from './AgendarPost';
import { Biblioteca } from './Biblioteca';

export default async function PaginaBiblioteca() {
  const itens = await listarItens(100);
  const [midias, custos] = await Promise.all([Promise.all(itens.map((i) => linksDoItem(i.arquivos))), custosDosItens(itens.filter((i) => i.nota !== null).slice(0, 30).map((i) => i.id))]);
  return (
    <Biblioteca itens={itens.map((i, k) => ({ ...i, midias: midias[k]!, custo: custos[i.id] ?? 0 }))}>
      <AgendarPost />
    </Biblioteca>
  );
}
