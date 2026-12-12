/** `config/autonomia` lido em cada decisão (sem cache: mudar no painel vale na decisão seguinte). Sem documento = Conferir tudo. */
import { normalizarAutonomia, type Autonomia } from '../lib/autonomia.ts';
import { agoraIso, db } from './firestore.ts';

export const lerAutonomia = async (): Promise<Autonomia> => normalizarAutonomia((await db().doc('config/autonomia').get()).data() as Partial<Autonomia> | undefined);

/** Registra uma ação automática que não tem desfazer próprio (escolha de versão pela IA). */
export async function registrarAcaoAuto(cfg: Autonomia, a: { tipo: string; alvo: string; regra: string; detalhe: string; nota?: number | null }): Promise<string> {
  const ref = db().collection('acoesAuto').doc();
  await ref.set({ ...a, nota: a.nota ?? null, preset: cfg.preset, versaoConfig: cfg.versao, em: agoraIso(), desfazivel: false, desfeitaEm: null, desfeitaPor: null });
  return ref.id;
}
