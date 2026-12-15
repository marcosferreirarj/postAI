/**
 * Quantidade de posts do plano, contada em `usoMes/{AAAA-MM}` na mesma transação que cria o item. Sem limites (canal
 * dark) não lê nem grava nada. Falha nossa devolve a vaga (`devolverVaga`).
 */
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { limitesDe } from './bancoMarca.ts';
import type { Limites } from './clientes.ts';
import { competencia } from './orcamento.ts';
import type { Fila, Item } from './tipos.ts';

export interface UsoMes {
  post: number;
  video: number;
}
export const USO_VAZIO: UsoMes = { post: 0, video: 0 };
export const limiteDaFila = (l: Limites, fila: Fila) => (fila === 'post' ? l.posts : l.reels);
const NOME = { post: 'posts', video: 'Reels' } as const;

type Vaga = { ok: true; campos: Partial<Item>; gravar: () => void } | { ok: false; erro: string };

/** Confere e separa a vaga. Chame `gravar()` depois de todas as leituras da transação e ponha `campos` no item. */
export async function ocuparVaga(db: Firestore, t: Transaction, fila: Fila, quantos = 1, agora = new Date()): Promise<Vaga> {
  const l = limitesDe(db);
  if (!l) return { ok: true, campos: {}, gravar: () => {} };
  const mes = competencia(agora);
  const ref = db.doc(`usoMes/${mes}`);
  const uso: UsoMes = { ...USO_VAZIO, ...((await t.get(ref)).data() as Partial<UsoMes> | undefined) };
  const max = limiteDaFila(l, fila);
  if (uso[fila] + quantos > max) return { ok: false, erro: max ? `O plano tem ${max} ${NOME[fila]} por mês e ${uso[fila]} já foram usados. O limite volta na virada do mês.` : `O seu plano não inclui ${NOME[fila]}.` };
  return { ok: true, campos: { vagaMes: mes }, gravar: () => void t.set(ref, { [fila]: uso[fila] + quantos }, { merge: true }) };
}

/** O item não ficou pronto por falha nossa: a vaga volta para o mês em que foi contada (uma vez só). */
export async function devolverVaga(db: Firestore, id: string): Promise<void> {
  if (!limitesDe(db)) return;
  await db.runTransaction(async (t) => {
    const ref = db.collection('itens').doc(id);
    const d = await t.get(ref);
    const mes = d.get('vagaMes') as string | null | undefined;
    if (!d.exists || !mes) return;
    const usoRef = db.doc(`usoMes/${mes}`);
    const fila = d.get('fila') as Fila;
    const usados = Number((await t.get(usoRef)).get(fila) ?? 0);
    t.set(usoRef, { [fila]: Math.max(0, usados - 1) }, { merge: true });
    t.update(ref, { vagaMes: null });
  });
}

/** Refação além do plano: a mensagem de bloqueio, ou `null`. Editar a legenda à mão continua livre. */
export function refacaoBloqueada(l: Limites | null, feitas: number): string | null {
  if (!l || feitas < l.refacoes) return null;
  return l.refacoes ? `Este post já usou ${l.refacoes === 1 ? 'a refação' : `as ${l.refacoes} refações`} do plano. Você ainda pode editar a legenda à mão.` : 'O seu plano não inclui refação. Você pode editar a legenda à mão.';
}
