/** Experimento em curso: lido pelo despacho (1 leitura) e fechado pela tarefa `insights` quando a duração acaba. */
import { calcularResultado, terminou, valorMetrica, varianteDoItem, type Experimento } from '../lib/experimentos.ts';
import { notificar, semanaIso } from '../lib/notificacoes.ts';
import type { Item } from '../lib/tipos.ts';
import { agoraIso, db } from './firestore.ts';

export async function experimentoRodando(): Promise<Experimento | null> {
  const s = await db().collection('experimentos').where('estado', '==', 'rodando').limit(1).get();
  const d = s.docs[0];
  return d ? { ...(d.data() as Experimento), id: d.id } : null;
}

/** Fecha o experimento que terminou (resultado + notificação) e avisa o que está sem itens há 2 semanas. */
export async function fecharExperimento(agora = new Date()): Promise<string> {
  const e = await experimentoRodando();
  if (!e) return 'sem experimento';
  const itens = (await db().collection('itens').where('experimento.id', '==', e.id).get()).docs.map((d) => d.data() as Item);
  const medidos = itens.filter((i) => varianteDoItem(e, i) && valorMetrica(i.metricas72h, e.metrica) !== null).length;
  if (!terminou(e, medidos, agora)) {
    const desde = e.ultimoItemEm ?? e.inicio;
    if (agora.getTime() - Date.parse(desde) > 14 * 86_400_000)
      await notificar(db(), { tipo: 'esperando', titulo: 'Experimento sem posts há 2 semanas', texto: `Nenhum post novo entrou no experimento de ${e.variavel}. Confira se a agenda da fila ${e.fila} está ativa.`, link: '/experimentos', chave: `experimento_parado_${e.id}_${semanaIso(agora)}` }, agora);
    return `experimento ${e.id}: ${medidos} medido(s)`;
  }
  const resultado = calcularResultado(e, itens);
  await db().collection('experimentos').doc(e.id).update({ estado: 'concluido', fim: agoraIso(), resultado });
  await notificar(db(), { tipo: 'resumo', titulo: `Experimento de ${e.variavel} concluído`, texto: resultado.explicacao, link: '/experimentos', chave: `experimento_${e.id}` }, agora);
  return `experimento ${e.id} concluído`;
}
