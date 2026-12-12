import { custosDosItens, listarItens } from '@/lib/dados';
import { linksDoItem } from '@/lib/midiaPainel';
import { Aprovacoes, type ItemTela } from './Aprovacoes';

export default async function PaginaAprovacoes({ searchParams }: { searchParams: Promise<{ item?: string }> }) {
  const [itens, { item }] = await Promise.all([listarItens(100), searchParams]);
  // Custo real só dos 30 mais recentes que não estão gerando (limite do `in` do Firestore).
  const [custos, midias] = await Promise.all([custosDosItens(itens.filter((i) => i.nota !== null).slice(0, 30).map((i) => i.id)), Promise.all(itens.map((i) => linksDoItem(i.arquivos)))]);
  const lista: ItemTela[] = itens.map((i, k) => ({ ...i, midias: midias[k]!, custo: custos[i.id] ?? 0 }));
  return <Aprovacoes itens={lista} inicial={Number(item) || null} />;
}
