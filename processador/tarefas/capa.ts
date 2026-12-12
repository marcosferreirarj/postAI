/**
 * Capa da IA dos Reels enviados prontos ("Enviar post pronto"): 1 por rodada, com trava. O `publicar` segura o
 * Instagram enquanto ela gera (a Meta só aceita a capa na criação do post); depois de 3 falhas, publica sem capa.
 */
import { MAX_TENTATIVAS } from '../../lib/pipeline.ts';
import { ESTIMATIVA_CAPA } from '../../lib/orcamento.ts';
import type { Item } from '../../lib/tipos.ts';
import { alertar } from '../alerta.ts';
import { gerarCapa } from '../capa.ts';
import { liberarReserva, reservarItem } from '../custos.ts';
import { agoraIso, db } from '../firestore.ts';
import { lerPerfil } from '../perfil.ts';

const TRAVA_MS = 10 * 60_000;
const col = () => db().collection('itens');

async function travar(id: string): Promise<Item | null> {
  return db().runTransaction(async (t) => {
    const ref = col().doc(id);
    const d = await t.get(ref);
    if (!d.exists) return null;
    const item = { ...(d.data() as Item), id };
    const vencida = !item.capaTravaAte || item.capaTravaAte < agoraIso();
    if (!(item.capaEstado === 'pendente' || (item.capaEstado === 'gerando' && vencida))) return null;
    t.update(ref, { capaEstado: 'gerando', capaTravaAte: new Date(Date.now() + TRAVA_MS).toISOString() });
    return item;
  });
}

export async function capa(): Promise<string> {
  const ids = (await col().where('capaEstado', 'in', ['pendente', 'gerando']).limit(20).get()).docs.map((d) => d.id);
  if (!ids.length) return 'nenhuma capa a gerar';
  const perfil = await lerPerfil();
  for (const id of ids) {
    const item = await travar(id);
    if (!item) continue;
    const r = await reservarItem(id, ESTIMATIVA_CAPA);
    if (!r.ok) {
      await col().doc(id).update({ capaEstado: 'erro', capaTravaAte: null });
      await alertar(`Item ${id}: capa da IA não gerada (${r.motivo}). Publica com o primeiro quadro.`, id);
      return `item ${id}: capa sem orçamento`;
    }
    try {
      const a = await gerarCapa(item, perfil);
      await col().doc(id).update({ arquivos: [...item.arquivos.filter((x) => x.tipo !== 'imagem'), a], capaEstado: 'pronta', capaTravaAte: null, capaTentativas: 0, atualizadoEm: agoraIso() });
      return `item ${id}: capa pronta`;
    } catch (e) {
      const erro = String(e instanceof Error ? e.message : e).slice(0, 300);
      const tentativas = (item.capaTentativas ?? 0) + 1;
      const final = tentativas >= MAX_TENTATIVAS;
      await col().doc(id).update({ capaEstado: final ? 'erro' : 'pendente', capaTravaAte: null, capaTentativas: tentativas });
      if (final) await alertar(`Item ${id}: a capa da IA falhou ${tentativas} vezes (${erro}). Publica com o primeiro quadro.`, id);
      return `item ${id}: capa falha ${tentativas}/${MAX_TENTATIVAS}: ${erro}`;
    } finally {
      await liberarReserva(id);
    }
  }
  return 'nenhuma capa a gerar';
}
