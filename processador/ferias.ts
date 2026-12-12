/** `config/ferias` no processador: leitura, fim (agendas voltam) e o resumo, que sai uma vez só (chave fixa). */
import type { Ferias } from '../lib/ferias.ts';
import { notificar } from '../lib/notificacoes.ts';
import type { Item } from '../lib/tipos.ts';
import { agoraIso, db } from './firestore.ts';

export async function lerFerias(): Promise<Ferias | null> {
  const d = await db().doc('config/ferias').get();
  return d.exists ? (d.data() as Ferias) : null;
}

export async function encerrarFerias(f: Ferias, agora = new Date()): Promise<string> {
  await db().doc('config/ferias').update({ ativo: false, encerradoEm: agoraIso() });
  const itens = (await db().collection('itens').where('ferias', '==', f.id).get()).docs.map((d) => d.data() as Item);
  const conta = (s: string) => itens.filter((i) => i.status === s).length;
  const custo = itens.reduce((s, i) => s + (i.custoTotal ?? 0), 0);
  const comentarios = (await db().collection('comentarios').where('em', '>=', new Date(`${f.inicio}T03:00:00Z`).toISOString()).count().get()).data().count;
  const parados = itens.filter((i) => !['PUBLICADO', 'DESCARTADO', 'AGENDADO', 'APROVADO', 'PUBLICANDO'].includes(i.status)).length;
  const texto = `${conta('PUBLICADO')} publicado(s), ${conta('AGENDADO')} agendado(s), ${conta('DESCARTADO')} descartado(s)${parados ? `, ${parados} sem aprovação (parados)` : ''}; custo R$ ${custo.toFixed(2).replace('.', ',')}; ${comentarios} comentário(s) no período. As agendas voltaram.`;
  await notificar(db(), { tipo: 'resumo', titulo: 'Fim das férias', texto, link: '/agendas?aba=ferias', chave: `ferias_resumo_${f.id}` }, agora);
  return `férias encerradas: ${texto}`;
}
