import { exigirContexto } from '@/lib/contexto';
import { calcularResultado, type Experimento } from '@/lib/experimentos';
import type { Item } from '@/lib/tipos';
import { Cabecalho } from '../ui';
import { Experimentos } from './Experimentos';

export default async function PaginaExperimentos() {
  const { db } = await exigirContexto('experimentos');
  const lista = (await db.collection('experimentos').orderBy('inicio', 'desc').limit(20).get()).docs.map((d) => ({ ...(d.data() as Experimento), id: d.id }));
  // O que está rodando mostra a parcial (mesma conta do fechamento).
  const rodando = lista.find((e) => e.estado === 'rodando');
  if (rodando) {
    const itens = (await db.collection('itens').where('experimento.id', '==', rodando.id).get()).docs.map((d) => d.data() as Item);
    rodando.resultado = calcularResultado(rodando, itens);
  }
  return (
    <main>
      <Cabecalho titulo="Experimentos" sub="Teste A/B de uma coisa por vez, medido nas primeiras 72 h de cada post" />
      <Experimentos lista={lista} />
    </main>
  );
}
